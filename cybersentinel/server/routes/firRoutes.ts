import express from 'express';
import db from '../db.ts';
import { requireAuth, requireRole, logAudit, type AuthenticatedRequest } from '../auth.ts';
import { runHybridEntityExtraction } from '../services/entityExtractor.ts';
import { runCrossCaseMatchingForFir } from '../services/matchingEngine.ts';

const router = express.Router();

router.use(requireAuth);

function generateNextFirNumber(): string {
  const row = db
    .prepare(
      `SELECT COALESCE(MAX(CAST(REPLACE(fir_number, 'FIR-', '') AS INTEGER)), 1000) as max_num FROM firs`
    )
    .get() as { max_num: number };
  return `FIR-${row.max_num + 1}`;
}

router.get('/next-number', (_req, res) => {
  res.json({ next_fir_number: generateNextFirNumber() });
});

router.get('/', (req, res) => {
  const {
    q = '',
    category = '',
    status = '',
    priority = '',
    date_from = '',
    date_to = '',
    include_archived = 'false',
  } = req.query as Record<string, string>;

  const conditions: string[] = [];
  const params: (string | number)[] = [];

  if (include_archived !== 'true') {
    conditions.push('f.is_archived = 0');
  }
  if (q.trim()) {
    const like = `%${q.trim()}%`;
    conditions.push(
      '(f.fir_number LIKE ? OR f.crime_description LIKE ? OR f.victim_name LIKE ? OR f.incident_location LIKE ? OR f.investigation_officer LIKE ?)'
    );
    params.push(like, like, like, like, like);
  }
  if (category.trim()) {
    conditions.push('f.crime_category = ?');
    params.push(category.trim());
  }
  if (status.trim()) {
    conditions.push('f.status = ?');
    params.push(status.trim());
  }
  if (priority.trim()) {
    conditions.push('f.priority = ?');
    params.push(priority.trim());
  }
  if (date_from.trim()) {
    conditions.push('f.incident_date >= ?');
    params.push(date_from.trim());
  }
  if (date_to.trim()) {
    conditions.push('f.incident_date <= ?');
    params.push(date_to.trim());
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  const firs = db
    .prepare(
      `SELECT f.*,
        (SELECT COUNT(*) FROM evidence e WHERE e.fir_id = f.id) as evidence_count,
        (SELECT COUNT(*) FROM entities en WHERE en.fir_id = f.id) as entity_count,
        (SELECT COUNT(*) FROM cross_case_matches m WHERE m.first_fir_id = f.id OR m.related_fir_id = f.id) as match_count
       FROM firs f
       ${whereClause}
       ORDER BY f.id DESC`
    )
    .all(...params);

  res.json({ firs });
});

router.get('/:id', (req, res) => {
  const idParam = req.params.id;
  const fir = db
    .prepare(
      idParam.startsWith('FIR-')
        ? 'SELECT * FROM firs WHERE fir_number = ?'
        : 'SELECT * FROM firs WHERE id = ?'
    )
    .get(idParam.startsWith('FIR-') ? idParam : Number(idParam)) as
    | { id: number; fir_number: string; [k: string]: unknown }
    | undefined;

  if (!fir) {
    res.status(404).json({ error: 'FIR record not found.' });
    return;
  }

  const evidence = db
    .prepare('SELECT * FROM evidence WHERE fir_id = ? ORDER BY id DESC')
    .all(fir.id);

  const entities = db
    .prepare(
      `SELECT en.*, ev.evidence_code, ev.original_filename
       FROM entities en
       LEFT JOIN evidence ev ON ev.id = en.evidence_id
       WHERE en.fir_id = ?
       ORDER BY en.id DESC`
    )
    .all(fir.id);

  const matches = db
    .prepare(
      `SELECT m.*, a.alert_code, a.status as alert_status, a.review_notes
       FROM cross_case_matches m
       LEFT JOIN alerts a ON a.match_id = m.id
       WHERE m.first_fir_id = ? OR m.related_fir_id = ?
       ORDER BY m.id DESC`
    )
    .all(fir.id, fir.id);

  res.json({ fir, evidence, entities, matches });
});

router.post(
  '/',
  requireRole('ADMINISTRATOR', 'INVESTIGATION_OFFICER'),
  async (req: AuthenticatedRequest, res) => {
    const {
      crime_category,
      crime_description,
      incident_date,
      incident_location,
      victim_name,
      victim_phone,
      suspect_details,
      investigation_officer,
      priority,
      status,
    } = req.body as Record<string, string>;

    if (
      !crime_category?.trim() ||
      !crime_description?.trim() ||
      !incident_date?.trim() ||
      !incident_location?.trim() ||
      !victim_name?.trim() ||
      !victim_phone?.trim()
    ) {
      res.status(400).json({ error: 'Required FIR fields are missing.' });
      return;
    }

    const validPriority = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'].includes(priority) ? priority : 'MEDIUM';
    const validStatus = [
      'OPEN',
      'UNDER_INVESTIGATION',
      'EVIDENCE_ANALYSIS',
      'CHARGESHEET_FILED',
      'CLOSED',
    ].includes(status)
      ? status
      : 'OPEN';

    const firNumber = generateNextFirNumber();
    const nowIso = new Date().toISOString();
    const officer = investigation_officer?.trim() || req.user!.full_name;

    const result = db
      .prepare(
        `INSERT INTO firs (
          fir_number, crime_category, crime_description, incident_date, incident_location,
          victim_name, victim_phone, suspect_details, investigation_officer, priority, status,
          is_archived, created_by, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)`
      )
      .run(
        firNumber,
        crime_category.trim(),
        crime_description.trim(),
        incident_date.trim(),
        incident_location.trim(),
        victim_name.trim(),
        victim_phone.trim(),
        (suspect_details || 'Not yet identified').trim(),
        officer,
        validPriority,
        validStatus,
        req.user!.id,
        nowIso,
        nowIso
      );

    const firId = Number(result.lastInsertRowid);

    // Run automated hybrid entity extraction on narrative + suspect details
    const narrativeText = `${crime_description}\n${suspect_details || ''}`;
    const extraction = await runHybridEntityExtraction(narrativeText);
    const insertEntity = db.prepare(
      `INSERT INTO entities (
        fir_id, evidence_id, entity_type, original_value, normalized_value,
        confidence, extraction_stage, extracted_at
      ) VALUES (?, NULL, ?, ?, ?, ?, ?, ?)`
    );

    for (const ent of extraction.entities) {
      insertEntity.run(
        firId,
        ent.entity_type,
        ent.original_value,
        ent.normalized_value,
        ent.confidence,
        ent.extraction_stage,
        nowIso
      );
    }

    const matchSummary = runCrossCaseMatchingForFir(firId);

    logAudit(
      req.user!.id,
      req.user!.email,
      req.user!.role,
      'FIR_CREATED',
      'FIR',
      firNumber,
      `Registered ${crime_category} case (${validPriority} priority). Extracted ${extraction.entities.length} entities; detected ${matchSummary.newMatchesCount} cross-case links.`,
      req.ip || '127.0.0.1'
    );

    const created = db.prepare('SELECT * FROM firs WHERE id = ?').get(firId);
    res.status(201).json({
      fir: created,
      extracted_count: extraction.entities.length,
      cross_case_matches: matchSummary,
    });
  }
);

router.put(
  '/:id',
  requireRole('ADMINISTRATOR', 'INVESTIGATION_OFFICER'),
  (req: AuthenticatedRequest, res) => {
    const firId = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM firs WHERE id = ?').get(firId) as
      | { id: number; fir_number: string; [k: string]: string | number }
      | undefined;

    if (!existing) {
      res.status(404).json({ error: 'FIR record not found.' });
      return;
    }

    const {
      crime_category,
      crime_description,
      incident_date,
      incident_location,
      victim_name,
      victim_phone,
      suspect_details,
      investigation_officer,
      priority,
      status,
    } = req.body as Record<string, string>;

    const nowIso = new Date().toISOString();
    db.prepare(
      `UPDATE firs SET
        crime_category = ?,
        crime_description = ?,
        incident_date = ?,
        incident_location = ?,
        victim_name = ?,
        victim_phone = ?,
        suspect_details = ?,
        investigation_officer = ?,
        priority = ?,
        status = ?,
        updated_at = ?
      WHERE id = ?`
    ).run(
      crime_category?.trim() || existing.crime_category,
      crime_description?.trim() || existing.crime_description,
      incident_date?.trim() || existing.incident_date,
      incident_location?.trim() || existing.incident_location,
      victim_name?.trim() || existing.victim_name,
      victim_phone?.trim() || existing.victim_phone,
      suspect_details?.trim() ?? existing.suspect_details,
      investigation_officer?.trim() || existing.investigation_officer,
      ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'].includes(priority) ? priority : existing.priority,
      [
        'OPEN',
        'UNDER_INVESTIGATION',
        'EVIDENCE_ANALYSIS',
        'CHARGESHEET_FILED',
        'CLOSED',
        'ARCHIVED',
      ].includes(status)
        ? status
        : existing.status,
      nowIso,
      firId
    );

    logAudit(
      req.user!.id,
      req.user!.email,
      req.user!.role,
      'FIR_UPDATED',
      'FIR',
      String(existing.fir_number),
      `Updated FIR ${existing.fir_number} status/metadata.`,
      req.ip || '127.0.0.1'
    );

    const updated = db.prepare('SELECT * FROM firs WHERE id = ?').get(firId);
    res.json({ fir: updated });
  }
);

router.post(
  '/:id/archive',
  requireRole('ADMINISTRATOR', 'SUPERVISOR'),
  (req: AuthenticatedRequest, res) => {
    const firId = Number(req.params.id);
    const existing = db.prepare('SELECT id, fir_number, is_archived FROM firs WHERE id = ?').get(firId) as
      | { id: number; fir_number: string; is_archived: number }
      | undefined;

    if (!existing) {
      res.status(404).json({ error: 'FIR record not found.' });
      return;
    }

    const nowIso = new Date().toISOString();
    db.prepare("UPDATE firs SET is_archived = 1, status = 'ARCHIVED', updated_at = ? WHERE id = ?").run(
      nowIso,
      firId
    );

    logAudit(
      req.user!.id,
      req.user!.email,
      req.user!.role,
      'FIR_ARCHIVED',
      'FIR',
      existing.fir_number,
      `Archived FIR ${existing.fir_number}.`,
      req.ip || '127.0.0.1'
    );

    res.json({ ok: true });
  }
);

router.delete('/:id', requireRole('ADMINISTRATOR'), (req: AuthenticatedRequest, res) => {
  const firId = Number(req.params.id);
  const existing = db.prepare('SELECT id, fir_number FROM firs WHERE id = ?').get(firId) as
    | { id: number; fir_number: string }
    | undefined;

  if (!existing) {
    res.status(404).json({ error: 'FIR record not found.' });
    return;
  }

  db.prepare('DELETE FROM firs WHERE id = ?').run(firId);

  logAudit(
    req.user!.id,
    req.user!.email,
    req.user!.role,
    'FIR_DELETED',
    'FIR',
    existing.fir_number,
    `Permanently deleted FIR ${existing.fir_number} and associated records.`,
    req.ip || '127.0.0.1'
  );

  res.json({ ok: true });
});

export default router;
