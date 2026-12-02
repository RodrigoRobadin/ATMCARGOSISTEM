import { Router } from 'express';
import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import multer from 'multer';
import { pool } from '../services/db.js';
import { requireAuth, requireAnyRole } from '../middlewares/auth.js';
import { detectDoorAttachment, nextDoorAttachmentSlot } from '../services/doorTechnicalFiles.js';

const router = Router();
const filesRoot = fileURLToPath(new URL('../../private_uploads/service-doors/', import.meta.url));
const access = [requireAuth, requireAnyRole('admin', 'service')];
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } }).single('file');
let schemaPromise;

function ensureSchema() {
  if (!schemaPromise) {
    schemaPromise = (async () => {
      await pool.query(`CREATE TABLE IF NOT EXISTS service_door_technical_sheets (
        door_id INT NOT NULL PRIMARY KEY,
        sheet_type VARCHAR(30) NOT NULL,
        data_json LONGTEXT NOT NULL,
        updated_by INT NULL,
        updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        FOREIGN KEY (door_id) REFERENCES client_doors(id) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
      await pool.query(`CREATE TABLE IF NOT EXISTS service_door_attachments (
        id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
        door_id INT NOT NULL,
        kind VARCHAR(20) NOT NULL,
        slot TINYINT UNSIGNED NOT NULL,
        original_name VARCHAR(255) NOT NULL,
        stored_name VARCHAR(80) NOT NULL,
        mime_type VARCHAR(40) NOT NULL,
        uploaded_by INT NULL,
        created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        UNIQUE KEY uq_door_attachment_slot (door_id, kind, slot),
        INDEX idx_door_attachment_door (door_id),
        FOREIGN KEY (door_id) REFERENCES client_doors(id) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
    })().catch((error) => { schemaPromise = null; throw error; });
  }
  return schemaPromise;
}

function doorId(req) {
  const id = Number(req.params.doorId);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

async function existingDoor(id, conn = pool) {
  const [[row]] = await conn.query('SELECT id FROM client_doors WHERE id = ?', [id]);
  return Boolean(row);
}

router.get('/:doorId/technical', ...access, async (req, res) => {
  const id = doorId(req);
  if (!id) return res.status(400).json({ error: 'Equipo inválido' });
  try {
    await ensureSchema();
    if (!await existingDoor(id)) return res.status(404).json({ error: 'Equipo no encontrado' });
    const [[sheet]] = await pool.query('SELECT sheet_type, data_json, updated_at FROM service_door_technical_sheets WHERE door_id = ?', [id]);
    const [attachments] = await pool.query(
      'SELECT id, kind, slot, original_name, mime_type, created_at FROM service_door_attachments WHERE door_id = ? ORDER BY kind, slot', [id]
    );
    res.json({ sheet: sheet ? { type: sheet.sheet_type, data: JSON.parse(sheet.data_json), updated_at: sheet.updated_at } : null, attachments });
  } catch (error) {
    console.error('[service:door-technical:get]', error);
    res.status(500).json({ error: 'No se pudo cargar la ficha técnica' });
  }
});

router.put('/:doorId/technical', ...access, async (req, res) => {
  const id = doorId(req);
  if (!id) return res.status(400).json({ error: 'Equipo inválido' });
  const data = req.body?.data;
  if (req.body?.type !== 'RP' || !data || typeof data !== 'object' || Array.isArray(data)) {
    return res.status(400).json({ error: 'Ficha RP inválida' });
  }
  const entries = Object.entries(data);
  if (entries.length > 80 || entries.some(([key, value]) =>
    !/^[a-z][a-z0-9_]{0,60}$/.test(key) ||
    !['string', 'boolean', 'number'].includes(typeof value) ||
    String(value).length > 2000
  )) return res.status(400).json({ error: 'La ficha contiene datos inválidos o demasiado extensos' });
  try {
    await ensureSchema();
    if (!await existingDoor(id)) return res.status(404).json({ error: 'Equipo no encontrado' });
    await pool.query(
      `INSERT INTO service_door_technical_sheets (door_id, sheet_type, data_json, updated_by)
       VALUES (?, 'RP', ?, ?)
       ON DUPLICATE KEY UPDATE data_json = VALUES(data_json), updated_by = VALUES(updated_by), updated_at = CURRENT_TIMESTAMP`,
      [id, JSON.stringify(data), req.user?.id || null]
    );
    res.json({ ok: true });
  } catch (error) {
    console.error('[service:door-technical:save]', error);
    res.status(500).json({ error: 'No se pudo guardar la ficha técnica' });
  }
});

router.delete('/:doorId/technical', ...access, async (req, res) => {
  const id = doorId(req);
  if (!id) return res.status(400).json({ error: 'Equipo inválido' });
  try {
    await ensureSchema();
    await pool.query('DELETE FROM service_door_technical_sheets WHERE door_id = ?', [id]);
    res.json({ ok: true });
  } catch (error) {
    console.error('[service:door-technical:clear]', error);
    res.status(500).json({ error: 'No se pudo borrar la ficha escrita' });
  }
});

router.post('/:doorId/technical/attachments', ...access, (req, res, next) => {
  upload(req, res, (error) => {
    if (error) return res.status(error.code === 'LIMIT_FILE_SIZE' ? 413 : 400).json({ error: 'El archivo supera los 10 MB o no es válido' });
    next();
  });
}, async (req, res) => {
  const id = doorId(req);
  const kind = req.body?.kind;
  if (!id || !['technical_sheet', 'photo'].includes(kind)) return res.status(400).json({ error: 'Adjunto inválido' });
  const format = detectDoorAttachment(kind, req.file?.buffer);
  if (!format || (kind === 'photo' && req.file.size > 5 * 1024 * 1024)) {
    return res.status(400).json({ error: kind === 'photo' ? 'Usá JPG, PNG o WebP de hasta 5 MB' : 'Adjuntá un PDF válido de hasta 10 MB' });
  }
  let conn;
  let savedPath;
  try {
    await ensureSchema();
    conn = await pool.getConnection();
    await conn.beginTransaction();
    const [[door]] = await conn.query('SELECT id FROM client_doors WHERE id = ? FOR UPDATE', [id]);
    if (!door) { await conn.rollback(); return res.status(404).json({ error: 'Equipo no encontrado' }); }
    const [occupied] = await conn.query('SELECT slot FROM service_door_attachments WHERE door_id = ? AND kind = ?', [id, kind]);
    const slot = nextDoorAttachmentSlot(kind, occupied);
    if (!slot) { await conn.rollback(); return res.status(409).json({ error: kind === 'photo' ? 'El equipo ya tiene dos fotos' : 'El equipo ya tiene una ficha técnica adjunta' }); }
    const storedName = `${randomUUID()}${format.extension}`;
    const folder = path.join(filesRoot, String(id));
    await mkdir(folder, { recursive: true });
    savedPath = path.join(folder, storedName);
    await writeFile(savedPath, req.file.buffer, { flag: 'wx' });
    const [result] = await conn.query(
      'INSERT INTO service_door_attachments (door_id, kind, slot, original_name, stored_name, mime_type, uploaded_by) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [id, kind, slot, path.basename(req.file.originalname || 'archivo').slice(0, 255), storedName, format.mime, req.user?.id || null]
    );
    await conn.commit();
    res.status(201).json({ id: result.insertId, kind, slot, original_name: req.file.originalname, mime_type: format.mime });
  } catch (error) {
    if (conn) await conn.rollback();
    if (savedPath) await unlink(savedPath).catch(() => {});
    console.error('[service:door-technical:upload]', error);
    res.status(500).json({ error: 'No se pudo adjuntar el archivo' });
  } finally {
    conn?.release();
  }
});

router.get('/:doorId/technical/attachments/:attachmentId', ...access, async (req, res) => {
  const id = doorId(req);
  const attachmentId = Number(req.params.attachmentId);
  if (!id || !Number.isSafeInteger(attachmentId) || attachmentId <= 0) return res.status(400).json({ error: 'Adjunto inválido' });
  try {
    await ensureSchema();
    const [[row]] = await pool.query('SELECT stored_name, mime_type, original_name FROM service_door_attachments WHERE id = ? AND door_id = ?', [attachmentId, id]);
    if (!row) return res.status(404).json({ error: 'Adjunto no encontrado' });
    const data = await readFile(path.join(filesRoot, String(id), path.basename(row.stored_name)));
    res.set('Content-Type', row.mime_type);
    res.set('X-Content-Type-Options', 'nosniff');
    res.set('Cache-Control', 'private, no-store');
    res.send(data);
  } catch (error) {
    console.error('[service:door-technical:file]', error);
    res.status(500).json({ error: 'No se pudo abrir el adjunto' });
  }
});

router.delete('/:doorId/technical/attachments/:attachmentId', ...access, async (req, res) => {
  const id = doorId(req);
  const attachmentId = Number(req.params.attachmentId);
  if (!id || !Number.isSafeInteger(attachmentId) || attachmentId <= 0) return res.status(400).json({ error: 'Adjunto inválido' });
  try {
    await ensureSchema();
    const [[row]] = await pool.query('SELECT stored_name FROM service_door_attachments WHERE id = ? AND door_id = ?', [attachmentId, id]);
    if (!row) return res.status(404).json({ error: 'Adjunto no encontrado' });
    await pool.query('DELETE FROM service_door_attachments WHERE id = ? AND door_id = ?', [attachmentId, id]);
    await unlink(path.join(filesRoot, String(id), path.basename(row.stored_name))).catch(() => {});
    res.json({ ok: true });
  } catch (error) {
    console.error('[service:door-technical:delete]', error);
    res.status(500).json({ error: 'No se pudo quitar el adjunto' });
  }
});

export default router;
