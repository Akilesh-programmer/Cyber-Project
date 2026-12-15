import express from 'express';
import db from '../db.ts';
import { requireAuth, requireRole, logAudit, type AuthenticatedRequest } from '../auth.ts';
import { configuredProviders, isAiConfigured, GEMINI_MODELS, GROQ_MODELS } from '../services/llm.ts';

const router = express.Router();
router.use(requireAuth);

router.get('/dashboard', (_req, res) => {
  const totalFirs = (db.prepare('SELECT COUNT(*) as c FROM firs WHERE is_archived = 0').get() as { c: number }).c;
  const totalEvidence = (db.prepare('SELECT COUNT(*) as c FROM evidence').get() as { c: number }).c;
  const totalEntities = (db.prepare('SELECT COUNT(*) as c FROM entities').get() as { c: number }).c;
  const totalMatches = (db.prepare('SELECT COUNT(*) as c FROM cross_case_matches').get() as { c: number }).c;

  const pendingAlerts = (
    db.prepare("SELECT COUNT(*) as c FROM alerts WHERE status IN ('NEW', 'REVIEWING')").get() as { c: number }
  ).c;
  const confirmedLinks = (
    db.prepare("SELECT COUNT(*) as c FROM alerts WHERE status = 'CONFIRMED_LINK'").get() as { c: number }
  ).c;
  const dismissedAlerts = (
    db.prepare("SELECT COUNT(*) as c FROM alerts WHERE status = 'DISMISSED'").get() as { c: number }
  ).c;

  const categoryDist = db
    .prepare(
      `SELECT crime_category as category, COUNT(*) as count
       FROM firs WHERE is_archived = 0
       GROUP BY crime_category
       ORDER BY count DESC`
    )
    .all();

  const statusDist = db
    .prepare(
      `SELECT status, COUNT(*) as count
       FROM firs WHERE is_archived = 0
       GROUP BY status
       ORDER BY count DESC`
    )
    .all();

  const recentFirs = db
    .prepare(
      `SELECT id, fir_number, crime_category, incident_date, incident_location, priority, status, investigation_officer
       FROM firs WHERE is_archived = 0
       ORDER BY id DESC LIMIT 8`
    )
    .all();

  const recentAlerts = db
    .prepare(
      `SELECT id, alert_code, entity_type, matched_entity, first_fir_number, related_fir_number, status, confidence, created_at
       FROM alerts
       ORDER BY CASE status WHEN 'NEW' THEN 1 WHEN 'REVIEWING' THEN 2 ELSE 3 END, id DESC
       LIMIT 6`
    )
    .all();

  const recentActivity = db
    .prepare(
      `SELECT id, user_email, user_role, action, resource_type, resource_id, details, created_at
       FROM audit_logs
       ORDER BY id DESC LIMIT 10`
    )
    .all();

  res.json({
    metrics: {
      totalFirs,
      totalEvidence,
      totalEntities,
      totalMatches,
      pendingAlerts,
      confirmedLinks,
      dismissedAlerts,
    },
    categoryDist,
    statusDist,
    recentFirs,
    recentAlerts,
    recentActivity,
  });
});

router.get('/audit-logs', requireRole('ADMINISTRATOR', 'SUPERVISOR'), (req, res) => {
  const { action = '', q = '', limit = '200' } = req.query as Record<string, string>;
  const conditions: string[] = [];
  const params: (string | number)[] = [];

  if (action.trim()) {
    conditions.push('action = ?');
    params.push(action.trim());
  }
  if (q.trim()) {
    const like = `%${q.trim()}%`;
    conditions.push('(user_email LIKE ? OR resource_id LIKE ? OR details LIKE ? OR action LIKE ?)');
    params.push(like, like, like, like);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const maxRows = Math.min(500, Math.max(10, Number(limit) || 200));
  params.push(maxRows);

  const logs = db
    .prepare(`SELECT * FROM audit_logs ${whereClause} ORDER BY id DESC LIMIT ?`)
    .all(...params);

  res.json({ logs });
});

router.get('/settings', (_req, res) => {
  const rows = db.prepare('SELECT key, value, updated_at FROM system_settings').all() as {
    key: string;
    value: string;
    updated_at: string;
  }[];
  const settings: Record<string, string> = {};
  for (const r of rows) settings[r.key] = r.value;

  const providers = configuredProviders();
  const geminiConfigured = isAiConfigured();

  res.json({
    settings,
    integrations: {
      databaseEngine: 'SQLite (WAL Mode — Local Persistence)',
      geminiConfigured,
      geminiModel: providers.length ? providers.map((p) => (p === 'gemini' ? `Gemini (${GEMINI_MODELS.primary})` : `Groq (${GROQ_MODELS.primary})`)).join(' -> fallback -> ') : 'not configured',
      ocrEngine: 'Tesseract.js (eng)',
      pdfEngine: 'PDFKit + pdf-parse',
      hashAlgorithm: 'SHA-256 (node:crypto)',
    },
  });
});

router.put('/settings', requireRole('ADMINISTRATOR'), (req: AuthenticatedRequest, res) => {
  const updates = req.body as Record<string, string>;
  const allowedKeys = new Set([
    'max_upload_mb',
    'exact_matching_only',
    'rag_temperature',
    'ocr_language',
    'retention_days',
  ]);
  const nowIso = new Date().toISOString();
  const stmt = db.prepare(
    `INSERT INTO system_settings (key, value, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
  );

  const changed: string[] = [];
  for (const [k, v] of Object.entries(updates)) {
    if (allowedKeys.has(k) && typeof v === 'string') {
      stmt.run(k, v.trim(), nowIso);
      changed.push(`${k}=${v.trim()}`);
    }
  }

  if (changed.length > 0) {
    logAudit(
      req.user!.id,
      req.user!.email,
      req.user!.role,
      'SETTINGS_UPDATED',
      'SYSTEM',
      'CONFIG',
      `Updated system configuration: ${changed.join(', ')}`,
      req.ip || '127.0.0.1'
    );
  }

  res.json({ ok: true });
});

export default router;
