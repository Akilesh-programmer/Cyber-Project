import express from 'express';
import db from '../db.ts';
import { requireAuth, requireRole, logAudit, type AuthenticatedRequest } from '../auth.ts';
import { runHybridEntityExtraction } from '../services/entityExtractor.ts';
import { runCrossCaseMatchingForFir } from '../services/matchingEngine.ts';

const router = express.Router();
router.use(requireAuth);

router.get('/entities', (req, res) => {
  const { entity_type = '', fir_id = '', q = '', stage = '' } = req.query as Record<string, string>;
  const conditions: string[] = [];
  const params: (string | number)[] = [];

  if (entity_type.trim()) {
    conditions.push('en.entity_type = ?');
    params.push(entity_type.trim());
  }
  if (fir_id.trim()) {
    conditions.push('en.fir_id = ?');
    params.push(Number(fir_id));
  }
  if (stage.trim()) {
    conditions.push('en.extraction_stage = ?');
    params.push(stage.trim());
  }
  if (q.trim()) {
    const like = `%${q.trim()}%`;
    conditions.push('(en.normalized_value LIKE ? OR en.original_value LIKE ? OR f.fir_number LIKE ?)');
    params.push(like, like, like);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const entities = db
    .prepare(
      `SELECT en.*, f.fir_number, f.crime_category, ev.evidence_code, ev.original_filename
       FROM entities en
       JOIN firs f ON f.id = en.fir_id
       LEFT JOIN evidence ev ON ev.id = en.evidence_id
       ${whereClause}
       ORDER BY en.id DESC
       LIMIT 500`
    )
    .all(...params);

  const summary = db
    .prepare(
      `SELECT entity_type, COUNT(*) as count, COUNT(DISTINCT normalized_value) as unique_count
       FROM entities
       GROUP BY entity_type
       ORDER BY count DESC`
    )
    .all();

  res.json({ entities, summary });
});

router.post(
  '/entities/extract/:evidenceId',
  requireRole('ADMINISTRATOR', 'INVESTIGATION_OFFICER'),
  async (req: AuthenticatedRequest, res) => {
    const evidenceId = Number(req.params.evidenceId);
    const ev = db
      .prepare(
        `SELECT e.*, f.fir_number FROM evidence e JOIN firs f ON f.id = e.fir_id WHERE e.id = ?`
      )
      .get(evidenceId) as
      | { id: number; fir_id: number; fir_number: string; evidence_code: string; extracted_text: string }
      | undefined;

    if (!ev) {
      res.status(404).json({ error: 'Evidence record not found.' });
      return;
    }

    const hybrid = await runHybridEntityExtraction(ev.extracted_text);
    const nowIso = new Date().toISOString();

    db.prepare('DELETE FROM entities WHERE evidence_id = ?').run(evidenceId);
    const insertEntity = db.prepare(
      `INSERT INTO entities (
        fir_id, evidence_id, entity_type, original_value, normalized_value,
        confidence, extraction_stage, extracted_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    );

    for (const ent of hybrid.entities) {
      insertEntity.run(
        ev.fir_id,
        evidenceId,
        ent.entity_type,
        ent.original_value,
        ent.normalized_value,
        ent.confidence,
        ent.extraction_stage,
        nowIso
      );
    }

    const matchSummary = runCrossCaseMatchingForFir(ev.fir_id);

    logAudit(
      req.user!.id,
      req.user!.email,
      req.user!.role,
      'ENTITY_EXTRACTED',
      'EVIDENCE',
      ev.evidence_code,
      `Re-ran Hybrid NER on ${ev.evidence_code} (${ev.fir_number}): ${hybrid.entities.length} entities (${hybrid.stage1Count} Regex, ${hybrid.stage2Count} Gemini NER), ${matchSummary.newMatchesCount} new links.`,
      req.ip || '127.0.0.1'
    );

    res.json({
      evidence_code: ev.evidence_code,
      fir_number: ev.fir_number,
      extracted_count: hybrid.entities.length,
      stage1Count: hybrid.stage1Count,
      stage2Count: hybrid.stage2Count,
      geminiUsed: hybrid.geminiUsed,
      geminiNote: hybrid.geminiNote,
      cross_case_matches: matchSummary,
    });
  }
);

router.get('/matches', (req, res) => {
  const { entity_type = '', q = '' } = req.query as Record<string, string>;
  const conditions: string[] = [];
  const params: string[] = [];

  if (entity_type.trim()) {
    conditions.push('m.entity_type = ?');
    params.push(entity_type.trim());
  }
  if (q.trim()) {
    const like = `%${q.trim()}%`;
    conditions.push('(m.normalized_value LIKE ? OR m.first_fir_number LIKE ? OR m.related_fir_number LIKE ?)');
    params.push(like, like, like);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  const matches = db
    .prepare(
      `SELECT m.*,
        f1.crime_category as first_category, f1.status as first_status,
        f2.crime_category as related_category, f2.status as related_status,
        a.alert_code, a.status as alert_status, a.id as alert_id
       FROM cross_case_matches m
       JOIN firs f1 ON f1.id = m.first_fir_id
       JOIN firs f2 ON f2.id = m.related_fir_id
       LEFT JOIN alerts a ON a.match_id = m.id
       ${whereClause}
       ORDER BY m.id DESC`
    )
    .all(...params);

  res.json({ matches });
});

router.get('/alerts', (req, res) => {
  const { status = '', entity_type = '', q = '' } = req.query as Record<string, string>;
  const conditions: string[] = [];
  const params: string[] = [];

  if (status.trim()) {
    conditions.push('a.status = ?');
    params.push(status.trim());
  }
  if (entity_type.trim()) {
    conditions.push('a.entity_type = ?');
    params.push(entity_type.trim());
  }
  if (q.trim()) {
    const like = `%${q.trim()}%`;
    conditions.push('(a.alert_code LIKE ? OR a.matched_entity LIKE ? OR a.first_fir_number LIKE ? OR a.related_fir_number LIKE ?)');
    params.push(like, like, like, like);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  const alerts = db
    .prepare(
      `SELECT a.*, m.first_fir_id, m.related_fir_id
       FROM alerts a
       JOIN cross_case_matches m ON m.id = a.match_id
       ${whereClause}
       ORDER BY CASE a.status WHEN 'NEW' THEN 1 WHEN 'REVIEWING' THEN 2 WHEN 'CONFIRMED_LINK' THEN 3 ELSE 4 END, a.id DESC`
    )
    .all(...params);

  res.json({ alerts });
});

router.patch('/alerts/:id', (req: AuthenticatedRequest, res) => {
  const alertId = Number(req.params.id);
  const { status, review_notes } = req.body as { status?: string; review_notes?: string };

  if (!status || !['NEW', 'REVIEWING', 'CONFIRMED_LINK', 'DISMISSED'].includes(status)) {
    res.status(400).json({ error: 'Valid status is required (NEW, REVIEWING, CONFIRMED_LINK, DISMISSED).' });
    return;
  }

  const existing = db.prepare('SELECT * FROM alerts WHERE id = ?').get(alertId) as
    | { id: number; alert_code: string; status: string }
    | undefined;

  if (!existing) {
    res.status(404).json({ error: 'Alert not found.' });
    return;
  }

  const nowIso = new Date().toISOString();
  db.prepare(
    `UPDATE alerts SET status = ?, review_notes = ?, reviewed_by = ?, reviewed_at = ? WHERE id = ?`
  ).run(status, (review_notes || '').trim(), req.user!.full_name, nowIso, alertId);

  logAudit(
    req.user!.id,
    req.user!.email,
    req.user!.role,
    'ALERT_REVIEWED',
    'ALERT',
    existing.alert_code,
    `Changed alert ${existing.alert_code} status from ${existing.status} to ${status}. Notes: ${(review_notes || 'None').trim()}`,
    req.ip || '127.0.0.1'
  );

  const updated = db.prepare('SELECT * FROM alerts WHERE id = ?').get(alertId);
  res.json({ alert: updated });
});

export default router;
