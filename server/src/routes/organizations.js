// server/src/routes/organizations.js
import { Router } from 'express';
import db from '../services/db.js';

import { requireAuth, requireRole } from '../middlewares/auth.js';
import { logAudit, auditedRowMutation, auditSnapshot, recordAuditChange } from '../services/audit.js';
import { ensureRoutePlanningSchema, normalizeCityName } from '../services/routePlanning.js';
import { createProspectWithActivity, ensureProspectSchema } from '../services/prospects.js';

const router = Router();
async function resolveCitySelection(cityId, cityName, required = false) {
  await ensureRoutePlanningSchema();
  let row = null;
  if (Number(cityId || 0)) {
    [[row]] = await db.query(
      'SELECT id, name, department FROM cities WHERE id = ? AND active = 1 LIMIT 1',
      [Number(cityId)]
    );
  } else if (String(cityName || '').trim()) {
    [[row]] = await db.query(
      'SELECT id, name, department FROM cities WHERE country_code = ? AND normalized_name = ? AND active = 1 LIMIT 1',
      ['PY', normalizeCityName(cityName)]
    );
  }
  if (!row && required) {
    const error = new Error('Debe seleccionar una ciudad valida del catalogo.');
    error.statusCode = 400;
    throw error;
  }
  return row;
}
const toNull = (v) => (v === '' || typeof v === 'undefined' ? null : v);
const toUpperText = (v) =>
  v === null || typeof v === 'undefined' ? v : String(v).trim().toUpperCase();

/* ========= Auto-migración: asegurar columna hoja_ruta ========= */
(async () => {
  try {
    const [cols] = await db.query(`
      SELECT COLUMN_NAME
      FROM INFORMATION_SCHEMA.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'organizations'
    `);
    const have = new Set(cols.map((c) => c.COLUMN_NAME));

    if (!have.has('hoja_ruta')) {
      await db.query(`
        ALTER TABLE organizations
        ADD COLUMN hoja_ruta TEXT NULL AFTER operacion
      `);
      console.log('[organizations] Columna hoja_ruta agregada');
    }

    if (!have.has('created_by_user_id')) {
      await db.query(`
        ALTER TABLE organizations
        ADD COLUMN created_by_user_id BIGINT NULL AFTER owner_user_id
      `);
      console.log('[organizations] Columna created_by_user_id agregada');
    }

    if (!have.has('advisor_user_id')) {
      await db.query(`
        ALTER TABLE organizations
        ADD COLUMN advisor_user_id BIGINT NULL AFTER owner_user_id
      `);
      console.log('[organizations] Columna advisor_user_id agregada');
    }

    if (!have.has('default_customs_broker_org_id')) {
      await db.query(`
        ALTER TABLE organizations
        ADD COLUMN default_customs_broker_org_id INT NULL AFTER hoja_ruta
      `);
      console.log('[organizations] Columna default_customs_broker_org_id agregada');
    }

    const supplierBankColumns = [
      ['supplier_bank_name', "ADD COLUMN supplier_bank_name VARCHAR(160) NULL AFTER default_customs_broker_org_id"],
      ['supplier_bank_account', "ADD COLUMN supplier_bank_account VARCHAR(160) NULL AFTER supplier_bank_name"],
      ['supplier_bank_currency', "ADD COLUMN supplier_bank_currency VARCHAR(8) NULL AFTER supplier_bank_account"],
      ['supplier_bank_account_type', "ADD COLUMN supplier_bank_account_type VARCHAR(80) NULL AFTER supplier_bank_currency"],
      ['supplier_bank_holder', "ADD COLUMN supplier_bank_holder VARCHAR(160) NULL AFTER supplier_bank_account_type"],
      ['supplier_bank_holder_ruc', "ADD COLUMN supplier_bank_holder_ruc VARCHAR(32) NULL AFTER supplier_bank_holder"],
      ['supplier_bank_cci_iban', "ADD COLUMN supplier_bank_cci_iban VARCHAR(160) NULL AFTER supplier_bank_holder_ruc"],
      ['supplier_bank_swift', "ADD COLUMN supplier_bank_swift VARCHAR(80) NULL AFTER supplier_bank_cci_iban"],
      ['supplier_bank_notes', "ADD COLUMN supplier_bank_notes TEXT NULL AFTER supplier_bank_swift"],
    ];
    for (const [column, ddl] of supplierBankColumns) {
      if (!have.has(column)) {
        await db.query(`ALTER TABLE organizations ${ddl}`);
      }
    }
  } catch (e) {
    console.error('[organizations] No se pudo asegurar columna hoja_ruta:', e?.message || e);
  }
})();

/* ========= Auto-migración: asegurar tabla org_branches ========= */
(async () => {
  try {
    await db.query(`
      CREATE TABLE IF NOT EXISTS org_branches (
        id INT AUTO_INCREMENT PRIMARY KEY,
        org_id INT NOT NULL,
        name VARCHAR(120) NULL,
        address VARCHAR(255) NULL,
        city VARCHAR(120) NULL,
        country VARCHAR(120) NULL,
        phone VARCHAR(120) NULL,
        email VARCHAR(180) NULL,
        latitude DECIMAL(10,7) NULL,
        longitude DECIMAL(10,7) NULL,
        maps_url VARCHAR(500) NULL,
        is_default TINYINT(1) NOT NULL DEFAULT 0,
        created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX idx_org_branches_org (org_id),
        CONSTRAINT fk_org_branches_org
          FOREIGN KEY (org_id) REFERENCES organizations(id)
          ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);
    for (const ddl of ['ADD COLUMN latitude DECIMAL(10,7) NULL','ADD COLUMN longitude DECIMAL(10,7) NULL','ADD COLUMN maps_url VARCHAR(500) NULL']) {
      try { await db.query(`ALTER TABLE org_branches ${ddl}`); } catch (_) {}
    }
    try { await db.query('ALTER TABLE org_branches ADD COLUMN expedition_point VARCHAR(3) NULL'); } catch (_) {}
    try { await db.query('ALTER TABLE org_branches ADD UNIQUE KEY uq_org_branch_expedition (org_id, expedition_point)'); } catch (_) {}
    await db.query(`CREATE TABLE IF NOT EXISTS org_branch_contacts (
      branch_id INT NOT NULL,
      contact_id INT NOT NULL,
      PRIMARY KEY (branch_id, contact_id),
      FOREIGN KEY (branch_id) REFERENCES org_branches(id) ON DELETE CASCADE,
      FOREIGN KEY (contact_id) REFERENCES contacts(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
  } catch (e) {
    console.error('[organizations] No se pudo asegurar tabla org_branches:', e?.message || e);
  }
})();

/* ===================== LISTAR ===================== */
router.get('/', requireAuth, async (req, res) => {
  try {
    // Sin límite práctico por defecto (pero con tope alto para evitar abusos)
    const limit = Math.min(Number(req.query.limit) || 10000, 10000);
    const offset = Number(req.query.offset) || 0;
    const includeTotal = String(req.query.include_total || '') === '1';
    const q = (req.query.q || '').trim();
    const tipoOrg = (req.query.tipo_org || '').trim();
    const ownerUserId = req.query.owner_user_id ? Number(req.query.owner_user_id) : null;
    const archived = String(req.query.archived || '') === '1';
    if (archived && String(req.user?.role || '').toLowerCase() !== 'admin') {
      return res.status(403).json({ error: 'Permiso denegado' });
    }

    const where = [archived ? 'o.deleted_at IS NOT NULL' : 'o.deleted_at IS NULL'];
    const params = [];
    if (q) {
      const like = `%${q}%`;
      where.push('(o.name LIKE ? OR o.razon_social LIKE ? OR o.ruc LIKE ? OR o.industry LIKE ?)');
      params.push(like, like, like, like);
    }
    if (tipoOrg) {
      where.push('LOWER(COALESCE(o.tipo_org, \'\')) = LOWER(?)');
      params.push(tipoOrg);
    }
    if (Number.isFinite(ownerUserId) && ownerUserId > 0) {
      where.push(`
        (
          o.owner_user_id = ?
          OR o.advisor_user_id = ?
          OR o.created_by_user_id = ?
          OR EXISTS (
            SELECT 1
            FROM deals d
            LEFT JOIN contacts dc ON dc.id = d.contact_id
            WHERE (d.org_id = o.id OR dc.org_id = o.id)
              AND d.advisor_user_id = ?
          )
        )
      `);
      params.push(ownerUserId, ownerUserId, ownerUserId, ownerUserId);
    }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';

    const [rows] = await db.query(
      `
      SELECT
        o.id,
        o.razon_social,
        o.name,
        o.industry, o.phone, o.website, o.ruc, o.address, o.city, o.city_id, o.country,
        o.label, o.owner_user_id, o.advisor_user_id, o.created_by_user_id, o.visibility, o.notes,
        o.is_agent, o.modalities_supported,
        o.email, o.rubro, o.tipo_org, o.operacion, o.hoja_ruta, o.default_customs_broker_org_id,
        o.supplier_bank_name, o.supplier_bank_account, o.supplier_bank_currency,
        o.supplier_bank_account_type, o.supplier_bank_holder, o.supplier_bank_holder_ruc,
        o.supplier_bank_cci_iban, o.supplier_bank_swift, o.supplier_bank_notes,
        o.zone_id, o.department,
        o.latitude, o.longitude, o.maps_url,
        o.created_at, o.updated_at, o.deleted_at,
        o.budget_status,
        o.budget_profit AS budget_profit_value,
        u.name AS owner_user_name,
        u.email AS owner_user_email,
        broker.name AS default_customs_broker_name,
        broker.razon_social AS default_customs_broker_razon_social,
        broker.ruc AS default_customs_broker_ruc,
        NULL AS advisor_name
      FROM organizations o
      LEFT JOIN users u ON u.id = o.owner_user_id
      LEFT JOIN organizations broker ON broker.id = o.default_customs_broker_org_id
      ${whereSql}
      ORDER BY o.name ASC
      LIMIT ? OFFSET ?
      `,
      [...params, limit, offset]
    );

    if (includeTotal) {
      const [[countRow]] = await db.query(
        `SELECT COUNT(*) AS total FROM organizations o ${whereSql}`,
        params
      );
      const total = Number(countRow?.total || 0);
      return res.json({ items: rows, total });
    }

    res.json(rows);
  } catch (e) {
    console.error('[organizations:list]', e);
    res.status(500).json({ error: 'List failed' });
  }
});

/* ===================== CREAR ===================== */
router.post('/', requireAuth, async (req, res) => {
  try {
    const {
      razon_social, // requerido (o se toma name)
      name,
      industry = null,
      phone = null,
      website = null,
      ruc = null,
      address = null,
      city = null,
      city_id = null,
      country = null,
      maps_url = null,
      notes = null,
      // legacy (compat)
      label = null,
      owner_user_id = null,
      created_by_user_id = null,
      visibility = 'company',
      is_agent = 0,
      modalities_supported = null,
      // nuevos
      email = null,
      contact_name = null,
      rubro = null,
      tipo_org = null,
      operacion = null,
      hoja_ruta = null,
      default_customs_broker_org_id = null,
      supplier_bank_name = null,
      supplier_bank_account = null,
      supplier_bank_currency = null,
      supplier_bank_account_type = null,
      supplier_bank_holder = null,
      supplier_bank_holder_ruc = null,
      supplier_bank_cci_iban = null,
      supplier_bank_swift = null,
      supplier_bank_notes = null,
      branches = null,
      skip_prospect = false,
      allow_missing_email = false,
    } = req.body || {};

    const rs =
      toUpperText(razon_social || '') || toUpperText(name || '');
    const commercialName = toUpperText(name || '') || rs;
    if (!rs) return res.status(400).json({ error: 'razon_social es requerido' });
    const normalizedRuc = String(ruc || '').trim();
    const normalizedEmail = String(email || '').trim().toLowerCase();
    const normalizedContactName = String(contact_name || '').trim();
    if (!normalizedRuc) return res.status(400).json({ error: 'ruc es requerido' });
    if (!normalizedContactName) return res.status(400).json({ error: 'contact_name es requerido' });
    if (!normalizedEmail && !(skip_prospect === true && allow_missing_email === true)) {
      return res.status(400).json({ error: 'email es requerido' });
    }
    if (normalizedEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      return res.status(400).json({ error: 'email no es válido' });
    }

    const selectedCity = await resolveCitySelection(city_id, city, true);
    const branchList = Array.isArray(branches) ? branches.filter(Boolean) : [];
    if (!branchList.length) {
      return res.status(400).json({ error: 'Debe cargar una sucursal o casa matriz' });
    }
    const preparedBranches = [];
    const usedPoints = new Set();
    for (let index = 0; index < branchList.length; index += 1) {
      const branch = branchList[index];
      const branchName = String(branch?.name || '').trim();
      if (!branchName) return res.status(400).json({ error: 'El nombre de la sucursal o matriz es requerido' });
      const branchCity = await resolveCitySelection(
        branch?.city_id || selectedCity.id,
        branch?.city || selectedCity.name,
        true
      );
      const point = branchPoint(branch?.expedition_point);
      if (point && usedPoints.has(point)) return res.status(400).json({ error: 'El punto de sucursal se repite dentro de la organización' });
      if (point) usedPoints.add(point);
      preparedBranches.push({
        ...branch,
        expedition_point: point,
        name: branchName,
        address: toNull(branch?.address) || toNull(address),
        city_id: branchCity.id,
        city: branchCity.name,
        country: toNull(branch?.country) || toNull(country),
        is_default: branch?.is_default ? 1 : 0,
      });
    }
    if (!preparedBranches.some((branch) => branch.is_default)) {
      preparedBranches[0].is_default = 1;
    }
    let defaultFound = false;
    preparedBranches.forEach((branch) => {
      if (branch.is_default && !defaultFound) defaultFound = true;
      else branch.is_default = 0;
    });

    await ensureProspectSchema();
    const conn = await db.getConnection();
    let row;
    try {
      await conn.beginTransaction();
      const [ins] = await conn.query(
      `
      INSERT INTO organizations
        (razon_social, name, industry, phone, website, ruc, address, city, city_id, country, maps_url, notes,
         label, owner_user_id, created_by_user_id, visibility, is_agent, modalities_supported,
         email, rubro, tipo_org, operacion, hoja_ruta, default_customs_broker_org_id,
         supplier_bank_name, supplier_bank_account, supplier_bank_currency,
         supplier_bank_account_type, supplier_bank_holder, supplier_bank_holder_ruc,
         supplier_bank_cci_iban, supplier_bank_swift, supplier_bank_notes,
         budget_status, budget_profit, created_at, updated_at)
      VALUES
        (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
         ?, ?, ?, ?, ?, ?,
         ?, ?, ?, ?, ?, ?,
         ?, ?, ?, ?, ?, ?, ?, ?, ?,
         'borrador', NULL, NOW(), NOW())
      `,
      [
        rs,
        commercialName,
        industry,
        phone,
        website,
        normalizedRuc,
        address,
        selectedCity.name,
        selectedCity.id,
        country,
        maps_url,
        notes,
        label,
        owner_user_id,
        created_by_user_id ?? (req.user ? Number(req.user.id) : null),
        visibility,
        is_agent ? 1 : 0,
        modalities_supported,
        normalizedEmail || null,
        rubro,
        tipo_org,
        operacion,
        hoja_ruta,
        toNull(default_customs_broker_org_id),
        supplier_bank_name,
        supplier_bank_account,
        supplier_bank_currency,
        supplier_bank_account_type,
        supplier_bank_holder,
        supplier_bank_holder_ruc,
        supplier_bank_cci_iban,
        supplier_bank_swift,
        supplier_bank_notes,
      ]
    );

      [[row]] = await conn.query(
      `
      SELECT
        o.id,
        o.razon_social, o.name,
        o.industry, o.phone, o.website, o.ruc, o.address, o.city, o.city_id, o.country,
        o.label, o.owner_user_id, o.advisor_user_id, o.created_by_user_id, o.visibility, o.notes,
        o.is_agent, o.modalities_supported,
        o.email, o.rubro, o.tipo_org, o.operacion, o.hoja_ruta, o.default_customs_broker_org_id,
        o.supplier_bank_name, o.supplier_bank_account, o.supplier_bank_currency,
        o.supplier_bank_account_type, o.supplier_bank_holder, o.supplier_bank_holder_ruc,
        o.supplier_bank_cci_iban, o.supplier_bank_swift, o.supplier_bank_notes,
        o.created_at, o.updated_at, o.deleted_at,
        o.budget_status, o.budget_profit AS budget_profit_value,
        u.name AS owner_user_name,
        u.email AS owner_user_email,
        broker.name AS default_customs_broker_name,
        broker.razon_social AS default_customs_broker_razon_social,
        broker.ruc AS default_customs_broker_ruc,
        NULL AS advisor_name
      FROM organizations o
      LEFT JOIN users u ON u.id = o.owner_user_id
      LEFT JOIN organizations broker ON broker.id = o.default_customs_broker_org_id
      WHERE o.id = ?
      `,
      [ins.insertId]
    );

      const list = preparedBranches;
      if (list.length) {
        const values = list.map((b) => [
          row.id,
          toNull(b?.name),
          toNull(b?.address),
          toNull(b?.city),
          toNull(b?.city_id),
          toNull(b?.country),
          toNull(b?.phone),
          toNull(b?.email),
          b?.expedition_point || null,
          b?.is_default ? 1 : 0,
        ]);
        await conn.query(
          `
          INSERT INTO org_branches
            (org_id, name, address, city, city_id, country, phone, email, expedition_point, is_default)
          VALUES ?
          `,
          [values]
        );
      }
      const [contactResult] = await conn.query(
        `INSERT INTO contacts(name, email, phone, org_id, visibility)
         VALUES (?, ?, ?, ?, 'company')`,
        [normalizedContactName, normalizedEmail || null, toNull(phone), row.id]
      );
      const [[primaryBranch]] = await conn.query(
        'SELECT id FROM org_branches WHERE org_id = ? ORDER BY is_default DESC, id ASC LIMIT 1', [row.id]
      );
      if (primaryBranch) await conn.query(
        'INSERT INTO org_branch_contacts (branch_id, contact_id) VALUES (?, ?)',
        [primaryBranch.id, contactResult.insertId]
      );

      const orgTypeLc = String(tipo_org || '').trim().toLowerCase();
      const shouldCreateProspect = !skip_prospect && !['despachante', 'proveedor', 'flete'].includes(orgTypeLc);
      if (shouldCreateProspect) {
        const [[businessUnit]] = await conn.query(
          "SELECT id FROM business_units WHERE key_slug = 'atm-industrial' LIMIT 1"
        );
        const [[prospectStage]] = await conn.query(
          "SELECT id, pipeline_id FROM stages WHERE pipeline_id = 1 AND LOWER(TRIM(name)) = 'prospecto' ORDER BY id LIMIT 1"
        );
        if (!businessUnit || !prospectStage) {
          throw Object.assign(new Error('No está configurada la etapa Prospecto de ATM Industrial'), { statusCode: 500 });
        }
        const [[defaultBranch]] = await conn.query(
          'SELECT id FROM org_branches WHERE org_id = ? ORDER BY is_default DESC, id ASC LIMIT 1',
          [row.id]
        );
        const advisorId = Number(owner_user_id || row.owner_user_id || row.created_by_user_id || req.user?.id || 0) || null;
        const created = await createProspectWithActivity(conn, {
          orgId: row.id,
          contactId: contactResult.insertId,
          branchId: defaultBranch?.id || null,
          advisorUserId: advisorId,
          createdByUserId: Number(req.user?.id || row.created_by_user_id || 0) || null,
          businessUnitId: businessUnit.id,
          pipelineId: prospectStage.pipeline_id,
          stageId: prospectStage.id,
          title: `Prospección - ${row.name || row.razon_social}`,
          source: 'Alta de organización',
        });
        row.prospect = created;
      }
      await recordAuditChange(conn, {
        req, action: 'create', entity: 'organization', entityId: row.id,
        after: await auditSnapshot(conn, 'organization', row.id),
        description: `Creó organización ${row.name}`,
      });
      const [createdBranches] = await conn.query('SELECT * FROM org_branches WHERE org_id = ?', [row.id]);
      for (const branch of createdBranches) {
        await recordAuditChange(conn, {
          req, action: 'create', entity: 'branch', entityId: branch.id,
          rootEntity: 'organization', rootEntityId: row.id, after: branch,
          description: 'Creó sucursal',
        });
      }
      await recordAuditChange(conn, {
        req, action: 'create', entity: 'contact', entityId: contactResult.insertId,
        after: await auditSnapshot(conn, 'contact', contactResult.insertId),
        description: 'Creó contacto principal',
      });
      if (row.prospect?.id) {
        await recordAuditChange(conn, {
          req, action: 'create', entity: 'deal', entityId: row.prospect.id,
          after: await auditSnapshot(conn, 'deal', row.prospect.id),
          description: 'Creó prospecto automático',
        });
      }
      await conn.commit();
    } catch (error) {
      await conn.rollback();
      throw error;
    } finally {
      conn.release();
    }

    res.status(201).json(row);
  } catch (e) {
    console.error('[organizations:post]', e);
    res.status(400).json({ error: e?.message || 'No se pudo crear la organización' });
  }
});

/* ===================== SUCURSALES ===================== */
function branchPoint(value) {
  const point = String(value ?? '').trim();
  if (!point) return null;
  if (!/^\d{3}$/.test(point) || point === '000') {
    throw Object.assign(new Error('El punto de expedición debe tener tres dígitos (001 a 999)'), { statusCode: 400 });
  }
  return point;
}

async function validateBranchContacts(conn, orgId, ids) {
  if (!Array.isArray(ids)) throw Object.assign(new Error('Contactos inválidos'), { statusCode: 400 });
  const unique = [...new Set(ids.map(Number))];
  if (unique.some((value) => !Number.isSafeInteger(value) || value <= 0)) {
    throw Object.assign(new Error('Contactos inválidos'), { statusCode: 400 });
  }
  if (!unique.length) return unique;
  const [rows] = await conn.query(
    `SELECT id FROM contacts WHERE org_id = ? AND deleted_at IS NULL AND id IN (${unique.map(() => '?').join(',')})`,
    [orgId, ...unique]
  );
  if (rows.length !== unique.length) throw Object.assign(new Error('Todos los contactos deben pertenecer a esta organización'), { statusCode: 400 });
  return unique;
}

router.get('/:id/branches', requireAuth, async (req, res) => {
  const id = Number(req.params.id || 0);
  if (!id) return res.status(400).json({ error: 'id invalido' });
  try {
    const [rows] = await db.query(
      `
      SELECT id, org_id, name, address, city, city_id, country, phone, email, latitude, longitude, maps_url, expedition_point, is_default, created_at, updated_at
      FROM org_branches
      WHERE org_id = ?
      ORDER BY is_default DESC, name ASC, id ASC
      `,
      [id]
    );
    const [links] = await db.query(
      'SELECT bc.branch_id, bc.contact_id FROM org_branch_contacts bc JOIN org_branches b ON b.id = bc.branch_id WHERE b.org_id = ?', [id]
    );
    const contactsByBranch = new Map();
    for (const link of links) {
      if (!contactsByBranch.has(link.branch_id)) contactsByBranch.set(link.branch_id, []);
      contactsByBranch.get(link.branch_id).push(link.contact_id);
    }
    res.json(rows.map((row) => ({ ...row, contact_ids: contactsByBranch.get(row.id) || [] })));
  } catch (e) {
    console.error('[organizations:branches:list]', e);
    res.status(500).json({ error: 'No se pudieron listar sucursales' });
  }
});

router.post('/:id/branches', requireAuth, async (req, res) => {
  const id = Number(req.params.id || 0);
  if (!id) return res.status(400).json({ error: 'id invalido' });
  const {
    name = null,
    address = null,
    city = null,
    city_id = null,
    country = null,
    phone = null,
    email = null,
    latitude = null,
    longitude = null,
    maps_url = null,
    expedition_point = null,
    contact_ids = [],
    is_default = 0,
  } = req.body || {};
  if (!address && !name) {
    return res.status(400).json({ error: 'name o address requerido' });
  }
  try {
    const point = branchPoint(expedition_point);
    const selectedCity = await resolveCitySelection(city_id, city, true);
    const { after: row } = await auditedRowMutation(db, {
      req, action: 'create', entity: 'branch', rootEntity: 'organization', rootEntityId: id,
      description: 'Creó sucursal',
      run: async (conn) => {
        const contacts = await validateBranchContacts(conn, id, contact_ids);
        const [insert] = await conn.query(
      `
      INSERT INTO org_branches
        (org_id, name, address, city, city_id, country, phone, email, latitude, longitude, maps_url, expedition_point, is_default)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `,
      [
        id,
        name,
        address,
        selectedCity.name,
        selectedCity.id,
        country,
        phone,
        email,
        Number.isFinite(Number(latitude)) ? Number(latitude) : null,
        Number.isFinite(Number(longitude)) ? Number(longitude) : null,
        maps_url,
        point,
        is_default ? 1 : 0,
      ]
        );
        if (contacts.length) await conn.query('INSERT INTO org_branch_contacts (branch_id, contact_id) VALUES ?', [contacts.map((contactId) => [insert.insertId, contactId])]);
        return insert;
      },
    });
    res.status(201).json(row);
  } catch (e) {
    console.error('[organizations:branches:create]', e);
    res.status(e.statusCode || (e.code === 'ER_DUP_ENTRY' ? 409 : 500)).json({ error: e.code === 'ER_DUP_ENTRY' ? 'Ese punto de expedición ya se usa en otra sucursal de la organización' : e.message || 'No se pudo crear sucursal' });
  }
});

router.put('/:id/branches/:branchId', requireAuth, async (req, res) => {
  const id = Number(req.params.id || 0);
  const branchId = Number(req.params.branchId || 0);
  if (!id || !branchId) return res.status(400).json({ error: 'id invalido' });
  const {
    name = undefined,
    address = undefined,
    city = undefined,
    city_id = undefined,
    country = undefined,
    phone = undefined,
    email = undefined,
    latitude = undefined,
    longitude = undefined,
    maps_url = undefined,
    expedition_point = undefined,
    contact_ids = undefined,
    is_default = undefined,
  } = req.body || {};
  try {
    const sets = [];
    const params = [];
    if (name !== undefined) { sets.push('name = ?'); params.push(name); }
    if (address !== undefined) { sets.push('address = ?'); params.push(address); }
    if (city !== undefined || city_id !== undefined) {
      const selectedCity = await resolveCitySelection(city_id, city, true);
      sets.push('city = ?', 'city_id = ?');
      params.push(selectedCity.name, selectedCity.id);
    }
    if (country !== undefined) { sets.push('country = ?'); params.push(country); }
    if (phone !== undefined) { sets.push('phone = ?'); params.push(phone); }
    if (email !== undefined) { sets.push('email = ?'); params.push(email); }
    if (latitude !== undefined) { sets.push('latitude = ?'); params.push(Number.isFinite(Number(latitude)) ? Number(latitude) : null); }
    if (longitude !== undefined) { sets.push('longitude = ?'); params.push(Number.isFinite(Number(longitude)) ? Number(longitude) : null); }
    if (maps_url !== undefined) { sets.push('maps_url = ?'); params.push(maps_url || null); }
    if (expedition_point !== undefined) { sets.push('expedition_point = ?'); params.push(branchPoint(expedition_point)); }
    if (is_default !== undefined) { sets.push('is_default = ?'); params.push(is_default ? 1 : 0); }
    if (!sets.length && contact_ids === undefined) return res.status(400).json({ error: 'Sin cambios' });

    const { after: row } = await auditedRowMutation(db, {
      req, action: 'update', entity: 'branch', entityId: branchId,
      rootEntity: 'organization', rootEntityId: id, description: 'Actualizó sucursal',
      run: async (conn, before) => {
        if (!before || Number(before.org_id) !== id) throw Object.assign(new Error('No encontrado'), { statusCode: 404 });
        if (sets.length) await conn.query(`UPDATE org_branches SET ${sets.join(', ')} WHERE id = ? AND org_id = ?`, [...params, branchId, id]);
        if (contact_ids !== undefined) {
          const contacts = await validateBranchContacts(conn, id, contact_ids);
          await conn.query('DELETE FROM org_branch_contacts WHERE branch_id = ?', [branchId]);
          if (contacts.length) await conn.query('INSERT INTO org_branch_contacts (branch_id, contact_id) VALUES ?', [contacts.map((contactId) => [branchId, contactId])]);
        }
      },
    });
    res.json(row || null);
  } catch (e) {
    console.error('[organizations:branches:update]', e);
    res.status(e.statusCode || (e.code === 'ER_DUP_ENTRY' ? 409 : 500)).json({ error: e.code === 'ER_DUP_ENTRY' ? 'Ese punto de expedición ya se usa en otra sucursal de la organización' : e.message || 'No se pudo actualizar sucursal' });
  }
});

router.delete('/:id/branches/:branchId', requireAuth, async (req, res) => {
  const id = Number(req.params.id || 0);
  const branchId = Number(req.params.branchId || 0);
  if (!id || !branchId) return res.status(400).json({ error: 'id invalido' });
  try {
    await auditedRowMutation(db, {
      req, action: 'delete', entity: 'branch', entityId: branchId,
      rootEntity: 'organization', rootEntityId: id, description: 'Eliminó sucursal',
      run: async (conn, before) => {
        if (!before || Number(before.org_id) !== id) throw Object.assign(new Error('No encontrado'), { statusCode: 404 });
        const references = [
          ['invoices', 'org_branch_id'], ['deals', 'org_branch_id'],
          ['service_cases', 'org_branch_id'], ['client_doors', 'org_branch_id'],
        ];
        for (const [table, column] of references) {
          const [[row]] = await conn.query(`SELECT COUNT(*) AS total FROM ${table} WHERE ${column} = ?`, [branchId]);
          if (Number(row.total) > 0) throw Object.assign(new Error('Esta sucursal tiene documentos, operaciones o equipos vinculados y no se puede eliminar.'), { statusCode: 409 });
        }
        await conn.query('DELETE FROM org_branches WHERE id = ? AND org_id = ?', [branchId, id]);
      },
    });
    res.json({ ok: true });
  } catch (e) {
    console.error('[organizations:branches:delete]', e);
    res.status(e.statusCode || 500).json({ error: e.statusCode ? e.message : 'No se pudo eliminar sucursal' });
  }
});

/* ===================== FLETE: BÚSQUEDA DE PROVEEDORES ===================== */
// GET /organizations/search-flete-providers?modalidad=aereo&origin=XXX&destination=YYY
router.get('/search-flete-providers', requireAuth, async (req, res) => {
  try {
    let { modalidad, origin, destination, origin_country, destination_country } = req.query || {};
    modalidad = (modalidad || '').toLowerCase().trim();
    origin = (origin || '').trim();
    destination = (destination || '').trim();
    origin_country = (origin_country || '').trim();
    destination_country = (destination_country || '').trim();

    if (!modalidad) {
      return res
        .status(400)
        .json({ error: 'modalidad es requerida (aereo/maritimo/terrestre)' });
    }

    const params = [];
    let sql = `
      SELECT
        o.id             AS org_id,
        o.razon_social,
        o.name,
        o.email,
        o.phone,
        o.country,
        o.city,
        r.id             AS route_id,
        r.modality,
        r.origin,
        r.destination,
        r.origin_country,
        r.destination_country,
        r.notes,
        r.created_at,
        r.updated_at
      FROM org_flete_routes r
      JOIN organizations o ON o.id = r.org_id
      WHERE (o.deleted_at IS NULL OR o.deleted_at IS NULL)
        AND (o.rubro = 'flete' OR o.tipo_org = 'flete' OR o.operacion = 'flete' OR o.rubro LIKE '%FLETE%')
        AND r.modality = ?
    `;
    params.push(modalidad);

    if (origin) {
      sql += `
        AND (
          r.origin IS NULL
          OR r.origin = ''
          OR r.origin LIKE CONCAT('%', ?, '%')
          OR (r.origin_country IS NOT NULL AND r.origin_country LIKE CONCAT('%', ?, '%'))
        )
      `;
      params.push(origin, origin);
    }

    if (destination) {
      sql += `
        AND (
          r.destination IS NULL
          OR r.destination = ''
          OR r.destination LIKE CONCAT('%', ?, '%')
          OR (r.destination_country IS NOT NULL AND r.destination_country LIKE CONCAT('%', ?, '%'))
        )
      `;
      params.push(destination, destination);
    }

    sql += ` ORDER BY o.name ASC, r.origin ASC, r.destination ASC`;

    const [rows] = await db.query(sql, params);
    res.json(rows);
  } catch (e) {
    console.error('[organizations:search-flete-providers]', e);
    res.status(500).json({ error: 'Search flete providers failed' });
  }
});

/* ===================== FLETE: RUTAS POR ORGANIZACIÓN ===================== */
// GET /organizations/:id/flete-routes
router.get('/:id/flete-routes', requireAuth, async (req, res) => {
  try {
    const { id } = req.params;
    const [rows] = await db.query(
      `
      SELECT
        id,
        org_id,
        modality,
        origin,
        destination,
        origin_country,
        destination_country,
        notes,
        created_at,
        updated_at
      FROM org_flete_routes
      WHERE org_id = ?
      ORDER BY modality ASC, origin ASC, destination ASC
      `,
      [id]
    );
    res.json(rows);
  } catch (e) {
    console.error('[organizations:flete-routes:list]', e);
    res.status(500).json({ error: 'List flete routes failed' });
  }
});

// POST /organizations/:id/flete-routes
router.post('/:id/flete-routes', requireAuth, async (req, res) => {
  try {
    const { id } = req.params;
    let {
      modality,
      origin = null,
      destination = null,
      origin_country = null,
      destination_country = null,
      notes = null,
    } = req.body || {};

    modality = (modality || '').toLowerCase().trim();
    if (!['aereo', 'maritimo', 'terrestre'].includes(modality)) {
      return res
        .status(400)
        .json({ error: 'modality debe ser aereo, maritimo o terrestre' });
    }

    const [orgRows] = await db.query(
      `SELECT id, name FROM organizations WHERE id = ? LIMIT 1`,
      [id]
    );
    if (!orgRows.length)
      return res.status(404).json({ error: 'Organización no encontrada' });

    const [ins] = await db.query(
      `
      INSERT INTO org_flete_routes
        (org_id, modality, origin, destination, origin_country, destination_country, notes, created_at, updated_at)
      VALUES
        (?, ?, ?, ?, ?, ?, ?, NOW(), NOW())
      `,
      [
        id,
        modality,
        origin || null,
        destination || null,
        origin_country || null,
        destination_country || null,
        notes || null,
      ]
    );

    const [[row]] = await db.query(
      `SELECT id, org_id, modality, origin, destination, origin_country, destination_country, notes, created_at, updated_at
       FROM org_flete_routes WHERE id = ?`,
      [ins.insertId]
    );

    await logAudit({
      req,
      action: 'create',
      entity: 'org_flete_route',
      entityId: row.id,
      description: `Creó ruta de flete para org #${id}`,
      meta: { payload: req.body },
    });

    res.status(201).json(row);
  } catch (e) {
    console.error('[organizations:flete-routes:post]', e);
    res.status(400).json({ error: 'Create flete route failed' });
  }
});

// DELETE /organizations/:id/flete-routes/:routeId
router.delete('/:id/flete-routes/:routeId', requireAuth, async (req, res) => {
  try {
    const { id, routeId } = req.params;
    const [r] = await db.query(
      `DELETE FROM org_flete_routes WHERE id = ? AND org_id = ?`,
      [routeId, id]
    );
    if (r.affectedRows === 0)
      return res.status(404).json({ error: 'Ruta no encontrada' });

    await logAudit({
      req,
      action: 'delete',
      entity: 'org_flete_route',
      entityId: Number(routeId),
      description: `Eliminó ruta de flete de org #${id}`,
    });

    res.json({ ok: true });
  } catch (e) {
    console.error('[organizations:flete-routes:delete]', e);
    res.status(400).json({ error: 'Delete flete route failed' });
  }
});

/* ===================== CONTACTOS POR ORGANIZACIÓN (para NewOperationModal) ===================== */
// GET /organizations/:id/contacts
router.get('/:id/contacts', requireAuth, async (req, res) => {
  try {
    const { id } = req.params;

    const [rows] = await db.query(
      `SELECT id, name, email, phone, title
       FROM contacts
       WHERE org_id = ?
       ORDER BY name ASC`,
      [id]
    );

    // Devolvemos siempre 200 con lista (vacía o con datos)
    res.json(rows || []);
  } catch (e) {
    console.error('[organizations:contacts:list]', e?.message || e);
    res
      .status(500)
      .json({ error: 'No se pudieron obtener los contactos de la organización' });
  }
});

/* ===================== DETALLE ===================== */
router.get('/:id', requireAuth, async (req, res) => {
  try {
    const { id } = req.params;

    const [[org]] = await db.query(
      `
      SELECT
        o.id,
        o.razon_social, o.name,
        o.industry, o.phone, o.website, o.ruc, o.address, o.city, o.city_id, o.country,
        o.label, o.owner_user_id, o.advisor_user_id, o.created_by_user_id, o.visibility, o.notes,
        o.is_agent, o.modalities_supported,
        o.email, o.rubro, o.tipo_org, o.operacion, o.hoja_ruta, o.default_customs_broker_org_id,
        o.supplier_bank_name, o.supplier_bank_account, o.supplier_bank_currency,
        o.supplier_bank_account_type, o.supplier_bank_holder, o.supplier_bank_holder_ruc,
        o.supplier_bank_cci_iban, o.supplier_bank_swift, o.supplier_bank_notes,
        o.zone_id, o.department,
        o.latitude, o.longitude, o.maps_url,
        o.created_at, o.updated_at, o.deleted_at,
        o.budget_status, o.budget_profit AS budget_profit_value,
        u.name AS owner_user_name,
        u.email AS owner_user_email,
        broker.name AS default_customs_broker_name,
        broker.razon_social AS default_customs_broker_razon_social,
        broker.ruc AS default_customs_broker_ruc,
        advisor.name AS advisor_name
      FROM organizations o
      LEFT JOIN users u ON u.id = o.owner_user_id
      LEFT JOIN users advisor ON advisor.id = o.advisor_user_id
      LEFT JOIN organizations broker ON broker.id = o.default_customs_broker_org_id
      WHERE o.id = ?
      LIMIT 1
      `,
      [id]
    );
    if (!org)
      return res.status(404).json({ error: 'Organización no encontrada' });

    const [contacts] = await db.query(
      `SELECT id, name, email, phone, title FROM contacts WHERE org_id = ? AND deleted_at IS NULL ORDER BY name`,
      [id]
    );

    res.json({ ...org, contacts });
  } catch (e) {
    console.error('[organizations:get]', e);
    res.status(500).json({ error: 'Get failed' });
  }
});

/* ===================== ACTUALIZAR ===================== */
router.patch('/:id', requireAuth, async (req, res) => {
  try {
    const { id } = req.params;
    const allowed = [
      'razon_social',
      'name',
      'industry',
      'phone',
      'website',
      'ruc',
      'address',
      'city',
      'city_id',
      'maps_url',
      'country',
      'label',
      'owner_user_id',
      'advisor_user_id',
      'created_by_user_id',
      'visibility',
      'notes',
      'is_agent',
      'modalities_supported',
      'email',
      'rubro',
      'tipo_org',
      'operacion',
      'hoja_ruta',
      'default_customs_broker_org_id',
      'supplier_bank_name',
      'supplier_bank_account',
      'supplier_bank_currency',
      'supplier_bank_account_type',
      'supplier_bank_holder',
      'supplier_bank_holder_ruc',
      'supplier_bank_cci_iban',
      'supplier_bank_swift',
      'supplier_bank_notes',
      'zone_id',
      'department',
      'latitude',
      'longitude',
    ];

    if (
      Object.prototype.hasOwnProperty.call(req.body, 'owner_user_id') &&
      !Object.prototype.hasOwnProperty.call(req.body, 'advisor_user_id')
    ) {
      req.body.advisor_user_id = req.body.owner_user_id;
    }

    if (
      Object.prototype.hasOwnProperty.call(req.body, 'city_id') ||
      Object.prototype.hasOwnProperty.call(req.body, 'city')
    ) {
      const selectedCity = await resolveCitySelection(req.body.city_id, req.body.city, true);
      req.body.city_id = selectedCity.id;
      req.body.city = selectedCity.name;
    }
    const sets = [];
    const params = [];
    for (const k of allowed) {
      if (Object.prototype.hasOwnProperty.call(req.body, k)) {
        sets.push(`\`${k}\` = ?`);
        let value = req.body[k];
        if (k === 'name' || k === 'razon_social') value = toUpperText(value);
        params.push(toNull(value));
      }
    }
    if (!sets.length) return res.status(400).json({ error: 'Nada para actualizar' });

    sets.push('updated_at = NOW()');
    params.push(id);

    await auditedRowMutation(db, {
      req, action: 'update', entity: 'organization', entityId: Number(id),
      description: 'Actualizó organización',
      run: async (conn, before) => {
        if (!before) throw Object.assign(new Error('No encontrado'), { statusCode: 404 });
        if (before.deleted_at) throw Object.assign(new Error('La organización está dada de baja'), { statusCode: 409 });
        await conn.query(`UPDATE organizations SET ${sets.join(', ')} WHERE id = ?`, params);
      },
    });

    const [[row]] = await db.query(
      `
      SELECT
        o.id,
        o.razon_social, o.name,
        o.industry, o.phone, o.website, o.ruc, o.address, o.city, o.city_id, o.country,
        o.label, o.owner_user_id, o.advisor_user_id, o.created_by_user_id, o.visibility, o.notes,
        o.is_agent, o.modalities_supported,
        o.email, o.rubro, o.tipo_org, o.operacion, o.hoja_ruta, o.default_customs_broker_org_id,
        o.supplier_bank_name, o.supplier_bank_account, o.supplier_bank_currency,
        o.supplier_bank_account_type, o.supplier_bank_holder, o.supplier_bank_holder_ruc,
        o.supplier_bank_cci_iban, o.supplier_bank_swift, o.supplier_bank_notes,
        o.zone_id, o.department,
        o.latitude, o.longitude, o.maps_url,
        o.created_at, o.updated_at, o.deleted_at,
        o.budget_status, o.budget_profit AS budget_profit_value,
        u.name AS owner_user_name,
        u.email AS owner_user_email,
        broker.name AS default_customs_broker_name,
        broker.razon_social AS default_customs_broker_razon_social,
        broker.ruc AS default_customs_broker_ruc,
        NULL AS advisor_name
      FROM organizations o
      LEFT JOIN users u ON u.id = o.owner_user_id
      LEFT JOIN organizations broker ON broker.id = o.default_customs_broker_org_id
      WHERE o.id = ?
      `,
      [id]
    );

    res.json(row);
  } catch (e) {
    console.error('[organizations:patch]', e);
    res.status(e.statusCode || 400).json({ error: e.message || 'Update failed' });
  }
});

/* ===================== BAJA REVERSIBLE ===================== */
router.delete('/:id', requireAuth, requireRole('admin'), async (req, res) => {
  try {
    const { id } = req.params;
    await auditedRowMutation(db, {
      req, action: 'delete', entity: 'organization', entityId: Number(id),
      description: 'Dio de baja organización',
      run: async (conn, before) => {
        if (!before) throw Object.assign(new Error('No encontrado'), { statusCode: 404 });
        if (before.deleted_at) throw Object.assign(new Error('La organización ya está dada de baja'), { statusCode: 409 });
        await conn.query('UPDATE organizations SET deleted_at = NOW(), updated_at = NOW() WHERE id = ?', [id]);
      },
    });

    res.json({ ok: true });
  } catch (e) {
    console.error('[organizations:archive]', e);
    res.status(e.statusCode || 500).json({ error: e.message || 'No se pudo dar de baja la organización' });
  }
});

router.post('/:id/restore', requireAuth, requireRole('admin'), async (req, res) => {
  try {
    const { id } = req.params;
    await auditedRowMutation(db, {
      req, action: 'restore', entity: 'organization', entityId: Number(id),
      description: 'Restauró organización',
      run: async (conn, before) => {
        if (!before) throw Object.assign(new Error('No encontrado'), { statusCode: 404 });
        if (!before.deleted_at) throw Object.assign(new Error('La organización ya está activa'), { statusCode: 409 });
        await conn.query('UPDATE organizations SET deleted_at = NULL, updated_at = NOW() WHERE id = ?', [id]);
      },
    });
    res.json({ ok: true });
  } catch (e) {
    console.error('[organizations:restore]', e);
    res.status(e.statusCode || 500).json({ error: e.message || 'No se pudo restaurar la organización' });
  }
});

/* ===================== PRESUPUESTO ===================== */
router.get('/:id/budget', requireAuth, async (req, res) => {
  try {
    const { id } = req.params;
    const [[org]] = await db.query(
      `SELECT id, budget_status, budget_profit FROM organizations WHERE id = ? LIMIT 1`,
      [id]
    );
    if (!org)
      return res.status(404).json({ error: 'Organización no encontrada' });
    res.json({
      id: org.id,
      budget_status: org.budget_status,
      budget_profit: org.budget_profit,
    });
  } catch (e) {
    console.error('[organizations:budget:get]', e);
    res.status(500).json({ error: 'Get budget failed' });
  }
});

router.post('/:id/budget/lock', requireAuth, async (req, res) => {
  try {
    const { id } = req.params;

    const [[org]] = await db.query(
      `SELECT id, budget_status FROM organizations WHERE id = ? LIMIT 1`,
      [id]
    );
    if (!org)
      return res.status(404).json({ error: 'Organización no encontrada' });
    if (org.budget_status === 'confirmado') {
      return res.status(409).json({ error: 'Ya confirmado' });
    }

    await db.query(
      `UPDATE organizations
          SET budget_status = 'bloqueado',
              budget_updated_by = ?,
              budget_updated_at = NOW(),
              updated_at = NOW()
        WHERE id = ?`,
      [req.user.id, id]
    );

    await logAudit({
      req,
      action: 'update',
      entity: 'organization',
      entityId: Number(id),
      description: 'Bloqueó presupuesto',
    });

    res.json({ ok: true, budget_status: 'bloqueado' });
  } catch (e) {
    console.error('[organizations:budget:lock]', e);
    res.status(400).json({ error: 'Lock budget failed' });
  }
});

router.post('/:id/budget/confirm', requireAuth, async (req, res) => {
  try {
    const { id } = req.params;
    const { profit_value } = req.body || {};

    const [[org]] = await db.query(
      `SELECT id, budget_status FROM organizations WHERE id = ? LIMIT 1`,
      [id]
    );
    if (!org)
      return res.status(404).json({ error: 'Organización no encontrada' });

    if (org.budget_status === 'confirmado') {
      return res.json({ ok: true, budget_status: 'confirmado' });
    }

    await db.query(
      `UPDATE organizations
          SET budget_status = 'confirmado',
              budget_profit = ?,
              budget_updated_by = ?,
              budget_updated_at = NOW(),
              updated_at = NOW()
        WHERE id = ?`,
      [profit_value ?? null, req.user.id, id]
    );

    await logAudit({
      req,
      action: 'update',
      entity: 'organization',
      entityId: Number(id),
      description: 'Confirmó presupuesto',
      meta: { profit_value },
    });

    res.json({
      ok: true,
      budget_status: 'confirmado',
      budget_profit: profit_value ?? null,
    });
  } catch (e) {
    console.error('[organizations:budget:confirm]', e);
    res.status(400).json({ error: 'Confirm budget failed' });
  }
});

router.post('/:id/budget/reopen', requireAuth, requireRole('admin'), async (req, res) => {
  try {
    const { id } = req.params;

    const [[org]] = await db.query(
      `SELECT id FROM organizations WHERE id = ? LIMIT 1`,
      [id]
    );
    if (!org)
      return res.status(404).json({ error: 'Organización no encontrada' });

    await db.query(
      `UPDATE organizations
          SET budget_status = 'borrador',
              budget_updated_by = ?,
              budget_updated_at = NOW(),
              updated_at = NOW()
        WHERE id = ?`,
      [req.user.id, id]
    );

    await logAudit({
      req,
      action: 'update',
      entity: 'organization',
      entityId: Number(id),
      description: 'Reabrió presupuesto',
    });

    res.json({ ok: true, budget_status: 'borrador' });
  } catch (e) {
    console.error('[organizations:budget:reopen]', e);
    res.status(400).json({ error: 'Reopen budget failed' });
  }
});

// Stub de custom fields (para compatibilidad con UI)
router.get('/:id/custom-fields', requireAuth, async (_req, res) => {
  res.json([]);
});

export default router;
