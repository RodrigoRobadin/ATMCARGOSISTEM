import express from 'express';
import pool from '../services/db.js';
import { requireAuth } from '../middlewares/auth.js';
import { addDealSearchStatuses } from '../services/searchDealStatus.js';

const router = express.Router();
const RESULT_LIMIT = 30;

function cleanQuery(value) {
  return String(value || '').trim().slice(0, 120);
}

async function safeQuery(source, sql, params, warnings) {
  try {
    const [rows] = await pool.query(sql, params);
    return rows || [];
  } catch (error) {
    if (['ER_NO_SUCH_TABLE', 'ER_BAD_FIELD_ERROR'].includes(error?.code)) {
      warnings.push(`${source}: fuente no disponible`);
      return [];
    }
    throw error;
  }
}

router.get('/', requireAuth, async (req, res) => {
  const q = cleanQuery(req.query.q);
  if (!q) {
    return res.json({
      people: [],
      organizations: [],
      branches: [],
      equipment: [],
      invoices: [],
      activities: [],
      deals: [],
      files: [],
      prospects: [],
      products: [],
      warnings: [],
    });
  }

  const like = `%${q}%`;
  const warnings = [];

  try {
    const [people, organizations, activities, deals, serviceDeals, files, prospects, products, branches, equipment, invoices] = await Promise.all([
      safeQuery(
        'Personas',
        `SELECT c.id, c.name, c.email, c.phone, c.title, c.label,
                c.org_id, o.name AS org_name, c.created_at
           FROM contacts c
           LEFT JOIN organizations o ON o.id = c.org_id
          WHERE c.deleted_at IS NULL
            AND (c.name LIKE ? OR c.email LIKE ? OR c.phone LIKE ? OR c.title LIKE ?
                 OR c.label LIKE ? OR o.name LIKE ?)
          ORDER BY c.id DESC
          LIMIT ?`,
        [like, like, like, like, like, like, RESULT_LIMIT],
        warnings
      ),
      safeQuery(
        'Organizaciones',
        `SELECT o.id, o.name, o.razon_social, o.ruc, o.email, o.phone,
                o.address, o.city, o.industry, o.created_at
           FROM organizations o
          WHERE o.deleted_at IS NULL
            AND (o.name LIKE ? OR o.razon_social LIKE ? OR o.ruc LIKE ?
                 OR o.email LIKE ? OR o.phone LIKE ? OR o.address LIKE ?
                 OR o.city LIKE ? OR o.industry LIKE ?)
          ORDER BY o.id DESC
          LIMIT ?`,
        [like, like, like, like, like, like, like, like, RESULT_LIMIT],
        warnings
      ),
      safeQuery(
        'Actividades',
        `SELECT a.id, a.type, a.subject, a.notes, a.due_date, a.done,
                a.deal_id, d.reference AS deal_reference,
                a.org_id, o.name AS org_name,
                a.person_id AS contact_id, c.name AS contact_name,
                a.created_at
           FROM activities a
           LEFT JOIN deals d ON d.id = a.deal_id
           LEFT JOIN organizations o ON o.id = a.org_id
           LEFT JOIN contacts c ON c.id = a.person_id
          WHERE a.subject LIKE ? OR a.notes LIKE ? OR a.type LIKE ?
             OR d.reference LIKE ? OR d.title LIKE ? OR o.name LIKE ? OR c.name LIKE ?
          ORDER BY a.id DESC
          LIMIT ?`,
        [like, like, like, like, like, like, like, RESULT_LIMIT],
        warnings
      ),
      safeQuery(
        'Operaciones',
        `SELECT d.id, d.reference, d.title, d.value, d.status_ops,
                d.transport_type, d.created_at,
                o.name AS org_name, c.name AS contact_name,
                c.email AS contact_email, c.phone AS contact_phone,
                s.name AS stage_name, bu.name AS business_unit_name,
                cf_merc.value AS mercaderia,
                cf_tipo.value AS tipo_carga,
                cf_modalidad.value AS modalidad_carga,
                cf_origen.value AS origen_pto,
                cf_destino.value AS destino_pto,
                cf_incoterm.value AS incoterm
           FROM deals d
           LEFT JOIN organizations o ON o.id = d.org_id
           LEFT JOIN contacts c ON c.id = d.contact_id
           LEFT JOIN stages s ON s.id = d.stage_id
           LEFT JOIN business_units bu ON bu.id = d.business_unit_id
           LEFT JOIN deal_custom_fields cf_merc ON cf_merc.deal_id = d.id AND cf_merc.\`key\` = 'mercaderia'
           LEFT JOIN deal_custom_fields cf_tipo ON cf_tipo.deal_id = d.id AND cf_tipo.\`key\` = 'tipo_carga'
           LEFT JOIN deal_custom_fields cf_modalidad ON cf_modalidad.deal_id = d.id AND cf_modalidad.\`key\` = 'modalidad_carga'
           LEFT JOIN deal_custom_fields cf_origen ON cf_origen.deal_id = d.id AND cf_origen.\`key\` = 'origen_pto'
           LEFT JOIN deal_custom_fields cf_destino ON cf_destino.deal_id = d.id AND cf_destino.\`key\` = 'destino_pto'
           LEFT JOIN deal_custom_fields cf_incoterm ON cf_incoterm.deal_id = d.id AND cf_incoterm.\`key\` = 'incoterm'
          WHERE LOWER(COALESCE(s.name, '')) NOT LIKE '%prospect%'
            AND (d.reference LIKE ? OR d.title LIKE ? OR o.name LIKE ?
                 OR c.name LIKE ? OR c.email LIKE ? OR c.phone LIKE ?
                 OR s.name LIKE ? OR bu.name LIKE ? OR cf_merc.value LIKE ?
                 OR cf_tipo.value LIKE ? OR cf_modalidad.value LIKE ?
                 OR cf_origen.value LIKE ? OR cf_destino.value LIKE ?
                 OR cf_incoterm.value LIKE ?)
          ORDER BY d.id DESC
          LIMIT ?`,
        Array(14).fill(like).concat(RESULT_LIMIT),
        warnings
      ),
      safeQuery(
        'Operaciones de Servicio',
        `SELECT sc.id, sc.reference,
                CONCAT_WS(' · ', NULLIF(d.placa_id, ''), NULLIF(d.nombre, ''), NULLIF(d.marca, ''), NULLIF(d.modelo, '')) AS title,
                NULL AS value, sc.status AS status_ops, sc.created_at,
                o.name AS org_name, NULL AS contact_name,
                NULL AS contact_email, NULL AS contact_phone,
                s.name AS stage_name, 'Servicio y Mantenimiento' AS business_unit_name,
                COALESCE(NULLIF(d.nombre, ''), NULLIF(d.placa_id, ''), NULLIF(d.modelo, '')) AS mercaderia,
                NULL AS tipo_carga, NULL AS modalidad_carga,
                ob.city AS origen_pto, NULL AS destino_pto, NULL AS incoterm,
                'service' AS operation_kind
           FROM service_cases sc
           LEFT JOIN organizations o ON o.id = sc.org_id
           LEFT JOIN client_doors d ON d.id = sc.door_id
           LEFT JOIN org_branches ob ON ob.id = sc.org_branch_id
           LEFT JOIN service_stages s ON s.id = sc.stage_id
          WHERE sc.reference LIKE ? OR sc.status LIKE ?
             OR o.name LIKE ? OR o.razon_social LIKE ? OR o.ruc LIKE ?
             OR d.placa_id LIKE ? OR d.nombre LIKE ? OR d.sector LIKE ?
             OR d.marca LIKE ? OR d.modelo LIKE ? OR s.name LIKE ?
          ORDER BY sc.id DESC
          LIMIT ?`,
        Array(11).fill(like).concat(RESULT_LIMIT),
        warnings
      ),
      safeQuery(
        'Archivos',
        `SELECT f.id, f.deal_id, f.type, f.filename, f.url, f.created_at,
                d.reference AS deal_reference, d.title AS deal_title,
                o.name AS org_name
           FROM deal_files f
           INNER JOIN deals d ON d.id = f.deal_id
           LEFT JOIN organizations o ON o.id = d.org_id
          WHERE f.filename LIKE ? OR f.type LIKE ? OR d.reference LIKE ?
             OR d.title LIKE ? OR o.name LIKE ?
          ORDER BY f.id DESC
          LIMIT ?`,
        [like, like, like, like, like, RESULT_LIMIT],
        warnings
      ),
      safeQuery(
        'Prospectos',
        `SELECT d.id, d.reference, d.title, d.value, d.created_at,
                o.id AS org_id, o.name AS org_name,
                c.id AS contact_id, c.name AS contact_name,
                c.email AS contact_email, c.phone AS contact_phone,
                s.name AS stage_name, bu.name AS business_unit_name
           FROM deals d
           INNER JOIN stages s ON s.id = d.stage_id
           LEFT JOIN organizations o ON o.id = d.org_id
           LEFT JOIN contacts c ON c.id = d.contact_id
           LEFT JOIN business_units bu ON bu.id = d.business_unit_id
          WHERE LOWER(COALESCE(s.name, '')) LIKE '%prospect%'
            AND (d.reference LIKE ? OR d.title LIKE ? OR o.name LIKE ?
                 OR c.name LIKE ? OR c.email LIKE ? OR c.phone LIKE ?
                 OR bu.name LIKE ?)
          ORDER BY d.id DESC
          LIMIT ?`,
        [like, like, like, like, like, like, like, RESULT_LIMIT],
        warnings
      ),
      safeQuery(
        'Productos y servicios',
        `SELECT id, sku, name, brand, category, description, unit,
                currency, price, active, created_at, updated_at
           FROM catalog_items
          WHERE active = 1
            AND (sku LIKE ? OR name LIKE ? OR brand LIKE ?
                 OR category LIKE ? OR description LIKE ?)
          ORDER BY active DESC, id DESC
          LIMIT ?`,
        [like, like, like, like, like, RESULT_LIMIT],
        warnings
      ),
      safeQuery('Sucursales',
        `SELECT b.id, b.org_id, b.name, b.address, b.city, b.expedition_point,
                o.name AS org_name, o.razon_social, o.ruc
           FROM org_branches b JOIN organizations o ON o.id = b.org_id
          WHERE o.deleted_at IS NULL AND (b.name LIKE ? OR b.address LIKE ? OR b.city LIKE ?
             OR b.expedition_point LIKE ? OR o.name LIKE ? OR o.razon_social LIKE ? OR o.ruc LIKE ?
             OR EXISTS (SELECT 1 FROM org_branch_contacts bc JOIN contacts c ON c.id = bc.contact_id
                         WHERE bc.branch_id = b.id AND c.deleted_at IS NULL
                           AND (c.name LIKE ? OR c.email LIKE ? OR c.phone LIKE ?)))
          ORDER BY b.id DESC LIMIT ?`, Array(10).fill(like).concat(RESULT_LIMIT), warnings),
      safeQuery('Equipos',
        `SELECT d.id, d.org_id, d.org_branch_id, d.placa_id, d.ref_int, d.nro_serie,
                d.nombre, d.sector, d.marca, d.modelo, o.name AS org_name, b.name AS branch_name
           FROM client_doors d LEFT JOIN organizations o ON o.id = d.org_id
           LEFT JOIN org_branches b ON b.id = d.org_branch_id
          WHERE d.placa_id LIKE ? OR d.ref_int LIKE ? OR d.nro_serie LIKE ? OR d.nombre LIKE ?
             OR d.sector LIKE ? OR d.marca LIKE ? OR d.modelo LIKE ? OR o.name LIKE ? OR b.name LIKE ?
          ORDER BY d.id DESC LIMIT ?`, Array(9).fill(like).concat(RESULT_LIMIT), warnings),
      safeQuery('Facturas',
        `SELECT i.id, i.invoice_number, i.status, i.currency_code, i.total_amount,
                o.name AS org_name, b.name AS branch_name, d.reference AS deal_reference,
                sc.reference AS service_reference
           FROM invoices i LEFT JOIN organizations o ON o.id = i.organization_id
           LEFT JOIN org_branches b ON b.id = i.org_branch_id
           LEFT JOIN deals d ON d.id = i.deal_id
           LEFT JOIN service_cases sc ON sc.id = i.service_case_id
          WHERE i.invoice_number LIKE ? OR o.name LIKE ? OR o.razon_social LIKE ?
             OR b.name LIKE ? OR d.reference LIKE ? OR sc.reference LIKE ?
          ORDER BY i.id DESC LIMIT ?`, Array(6).fill(like).concat(RESULT_LIMIT), warnings),
    ]);

    let dealsWithStatuses = deals;
    if (deals.length) {
      const ids = deals.map((deal) => Number(deal.id));
      const placeholders = ids.map(() => '?').join(',');
      const [fields, invoices] = await Promise.all([
        safeQuery(
          'Confirmaciones',
          `SELECT deal_id, \`key\`, \`value\` FROM deal_custom_fields
            WHERE deal_id IN (${placeholders}) AND \`key\` IN ('f_confirm', 'confirm_file_id')
            ORDER BY id DESC`,
          ids,
          warnings
        ),
        safeQuery(
          'Facturas',
          `SELECT deal_id, status, issue_date FROM invoices WHERE deal_id IN (${placeholders})`,
          ids,
          warnings
        ),
      ]);
      const fileIds = [...new Set(fields.filter((field) => field.key === 'confirm_file_id')
        .map((field) => Number(field.value)).filter((id) => Number.isInteger(id) && id > 0))];
      const confirmationFiles = fileIds.length ? await safeQuery(
        'Comprobantes de confirmación',
        `SELECT id, deal_id FROM deal_files WHERE id IN (${fileIds.map(() => '?').join(',')}) AND type = 'customer_confirmation'`,
        fileIds,
        warnings
      ) : [];
      dealsWithStatuses = addDealSearchStatuses(deals, fields, confirmationFiles, invoices);
    }

    return res.json({
      people,
      organizations,
      branches,
      equipment,
      invoices,
      activities,
      deals: [...dealsWithStatuses, ...serviceDeals]
        .sort((a, b) => Number(b.id || 0) - Number(a.id || 0))
        .slice(0, RESULT_LIMIT),
      files,
      prospects,
      products,
      warnings,
    });
  } catch (error) {
    console.error('[search] error', error);
    return res.status(500).json({ error: 'No se pudo completar la búsqueda global.' });
  }
});

export default router;
