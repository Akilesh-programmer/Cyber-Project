import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import express from 'express';
import multer from 'multer';
import db, { EVIDENCE_DIR } from '../db.ts';
import { requireAuth, requireRole, logAudit, type AuthenticatedRequest } from '../auth.ts';
import {
  ALLOWED_EXTENSIONS,
  ALLOWED_MIME_TYPES,
  MAX_FILE_SIZE_BYTES,
  computeSha256Buffer,
  computeSha256File,
  extractTextFromEvidenceFile,
  resolveSafeEvidencePath,
} from '../services/evidenceProcessor.ts';
import { runHybridEntityExtraction } from '../services/entityExtractor.ts';
import { runCrossCaseMatchingForFir } from '../services/matchingEngine.ts';

const router = express.Router();
router.use(requireAuth);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_FILE_SIZE_BYTES },
});

router.get('/', (req, res) => {
  const { fir_id = '', q = '', status = '' } = req.query as Record<string, string>;
  const conditions: string[] = [];
  const params: (string | number)[] = [];

  if (fir_id) {
    conditions.push('e.fir_id = ?');
    params.push(Number(fir_id));
  }
  if (q.trim()) {
    const like = `%${q.trim()}%`;
    conditions.push('(e.evidence_code LIKE ? OR e.original_filename LIKE ? OR f.fir_number LIKE ? OR e.sha256_hash LIKE ?)');
    params.push(like, like, like, like);
  }
  if (status.trim()) {
    conditions.push('e.processing_status = ?');
    params.push(status.trim());
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const items = db
    .prepare(
      `SELECT e.*, f.fir_number, f.crime_category
       FROM evidence e
       JOIN firs f ON f.id = e.fir_id
       ${whereClause}
       ORDER BY e.id DESC`
    )
    .all(...params);

  res.json({ evidence: items });
});

router.post(
  '/upload',
  requireRole('ADMINISTRATOR', 'INVESTIGATION_OFFICER'),
  (req, res, next) => {
    upload.single('file')(req, res, (err) => {
      if (err) {
        if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') {
          res.status(400).json({ error: 'File exceeds maximum allowed size of 10 MB.' });
          return;
        }
        res.status(400).json({ error: err.message || 'Upload failed.' });
        return;
      }
      next();
    });
  },
  async (req: AuthenticatedRequest, res) => {
    const file = req.file;
    const firId = Number(req.body.fir_id);

    if (!file) {
      res.status(400).json({ error: 'No evidence file provided.' });
      return;
    }

    if (!firId) {
      res.status(400).json({ error: 'Target FIR ID is required.' });
      return;
    }

    const fir = db.prepare('SELECT id, fir_number FROM firs WHERE id = ?').get(firId) as
      | { id: number; fir_number: string }
      | undefined;

    if (!fir) {
      res.status(404).json({ error: 'Associated FIR record does not exist.' });
      return;
    }

    const ext = path.extname(file.originalname).toLowerCase();
    if (!ALLOWED_EXTENSIONS.has(ext)) {
      res.status(400).json({
        error: 'Unsupported file type. Allowed formats: PDF, TXT, CSV, PNG, JPG.',
      });
      return;
    }

    if (!ALLOWED_MIME_TYPES.has(file.mimetype)) {
      res.status(400).json({
        error: `Unsupported MIME type (${file.mimetype}). Allowed formats: PDF, TXT, CSV, PNG, JPG.`,
      });
      return;
    }

    const sha256Hash = computeSha256Buffer(file.buffer);
    const storedFilename = `ev_${crypto.randomUUID()}${ext}`;
    const absPath = path.resolve(EVIDENCE_DIR, storedFilename);
    if (!absPath.startsWith(EVIDENCE_DIR + path.sep)) {
      res.status(400).json({ error: 'Invalid file destination.' });
      return;
    }

    fs.writeFileSync(absPath, file.buffer);

    const maxEvSeq = (
      db.prepare("SELECT COALESCE(MAX(CAST(REPLACE(evidence_code, 'EV-', '') AS INTEGER)), 0) as m FROM evidence").get() as {
        m: number;
      }
    ).m;
    const evidenceCode = `EV-${String(maxEvSeq + 1).padStart(4, '0')}`;
    const nowIso = new Date().toISOString();

    const extraction = await extractTextFromEvidenceFile(absPath, ext);

    const insertRes = db
      .prepare(
        `INSERT INTO evidence (
          fir_id, evidence_code, original_filename, stored_filename, mime_type, file_size,
          sha256_hash, extracted_text, processing_status, ocr_applied, last_verified_at,
          last_verify_result, uploaded_by, uploaded_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'VERIFIED', ?, ?)`
      )
      .run(
        fir.id,
        evidenceCode,
        path.basename(file.originalname),
        storedFilename,
        file.mimetype,
        file.size,
        sha256Hash,
        extraction.text,
        extraction.status,
        extraction.ocrApplied ? 1 : 0,
        nowIso,
        req.user!.full_name,
        nowIso
      );

    const evidenceId = Number(insertRes.lastInsertRowid);

    // Hybrid entity extraction on extracted evidence text
    const hybrid = await runHybridEntityExtraction(extraction.text);
    const insertEntity = db.prepare(
      `INSERT INTO entities (
        fir_id, evidence_id, entity_type, original_value, normalized_value,
        confidence, extraction_stage, extracted_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    );

    for (const ent of hybrid.entities) {
      insertEntity.run(
        fir.id,
        evidenceId,
        ent.entity_type,
        ent.original_value,
        ent.normalized_value,
        ent.confidence,
        ent.extraction_stage,
        nowIso
      );
    }

    const matchSummary = runCrossCaseMatchingForFir(fir.id);

    logAudit(
      req.user!.id,
      req.user!.email,
      req.user!.role,
      'EVIDENCE_UPLOADED',
      'EVIDENCE',
      evidenceCode,
      `Uploaded ${path.basename(file.originalname)} (${file.size} bytes) to ${fir.fir_number}. SHA-256: ${sha256Hash}. Extracted ${hybrid.entities.length} entities; ${matchSummary.newMatchesCount} new cross-case links.`,
      req.ip || '127.0.0.1'
    );

    const created = db
      .prepare(
        `SELECT e.*, f.fir_number, f.crime_category
         FROM evidence e JOIN firs f ON f.id = e.fir_id WHERE e.id = ?`
      )
      .get(evidenceId);

    res.status(201).json({
      evidence: created,
      extraction: {
        stage1Count: hybrid.stage1Count,
        stage2Count: hybrid.stage2Count,
        totalEntities: hybrid.entities.length,
        geminiUsed: hybrid.geminiUsed,
        geminiNote: hybrid.geminiNote,
      },
      cross_case_matches: matchSummary,
    });
  }
);

router.post('/:id/verify', (req: AuthenticatedRequest, res) => {
  const evidenceId = Number(req.params.id);
  const row = db
    .prepare(
      `SELECT e.*, f.fir_number FROM evidence e JOIN firs f ON f.id = e.fir_id WHERE e.id = ?`
    )
    .get(evidenceId) as
    | {
        id: number;
        evidence_code: string;
        stored_filename: string;
        sha256_hash: string;
        fir_number: string;
      }
    | undefined;

  if (!row) {
    res.status(404).json({ error: 'Evidence record not found.' });
    return;
  }

  let currentHash = '';
  let result: 'VERIFIED' | 'TAMPERED' = 'TAMPERED';
  let errorDetail = '';

  try {
    currentHash = computeSha256File(row.stored_filename);
    result = currentHash === row.sha256_hash ? 'VERIFIED' : 'TAMPERED';
  } catch (err) {
    currentHash = 'FILE_UNAVAILABLE';
    result = 'TAMPERED';
    errorDetail = err instanceof Error ? err.message : 'Unable to read stored file';
  }

  const nowIso = new Date().toISOString();
  db.prepare('UPDATE evidence SET last_verified_at = ?, last_verify_result = ? WHERE id = ?').run(
    nowIso,
    result,
    evidenceId
  );

  logAudit(
    req.user!.id,
    req.user!.email,
    req.user!.role,
    'EVIDENCE_VERIFIED',
    'EVIDENCE',
    row.evidence_code,
    `SHA-256 verification for ${row.evidence_code} (${row.fir_number}): ${result}. Stored=${row.sha256_hash.slice(0, 12)}..., Current=${currentHash.slice(0, 12)}...`,
    req.ip || '127.0.0.1'
  );

  res.json({
    evidence_id: row.id,
    evidence_code: row.evidence_code,
    fir_number: row.fir_number,
    status: result,
    original_hash: row.sha256_hash,
    current_hash: currentHash,
    verified_at: nowIso,
    forensic_note:
      result === 'VERIFIED'
        ? 'The recalculated SHA-256 digest matches the stored original digest. This confirms content integrity relative to the stored original file digest; it does not by itself establish the external authenticity or truthfulness of the file before acquisition.'
        : `Integrity mismatch detected (${errorDetail || 'file bytes differ from the stored original SHA-256 digest'}). Treat exhibit as potentially altered or corrupted.`,
  });
});

router.get('/:id/download', (req: AuthenticatedRequest, res) => {
  const evidenceId = Number(req.params.id);
  const row = db
    .prepare('SELECT id, evidence_code, original_filename, stored_filename, mime_type FROM evidence WHERE id = ?')
    .get(evidenceId) as
    | { id: number; evidence_code: string; original_filename: string; stored_filename: string; mime_type: string }
    | undefined;

  if (!row) {
    res.status(404).json({ error: 'Evidence record not found.' });
    return;
  }

  try {
    const absPath = resolveSafeEvidencePath(row.stored_filename);
    if (!fs.existsSync(absPath)) {
      res.status(404).json({ error: 'Evidence file not found on storage volume.' });
      return;
    }

    logAudit(
      req.user!.id,
      req.user!.email,
      req.user!.role,
      'EVIDENCE_DOWNLOADED',
      'EVIDENCE',
      row.evidence_code,
      `Downloaded exhibit ${row.original_filename}.`,
      req.ip || '127.0.0.1'
    );

    res.setHeader('Content-Type', row.mime_type);
    res.setHeader('Content-Disposition', `attachment; filename="${row.original_filename.replace(/"/g, '')}"`);
    res.sendFile(absPath);
  } catch {
    res.status(400).json({ error: 'Invalid file path.' });
  }
});

router.delete('/:id', requireRole('ADMINISTRATOR'), (req: AuthenticatedRequest, res) => {
  const evidenceId = Number(req.params.id);
  const row = db
    .prepare('SELECT id, evidence_code, stored_filename FROM evidence WHERE id = ?')
    .get(evidenceId) as { id: number; evidence_code: string; stored_filename: string } | undefined;

  if (!row) {
    res.status(404).json({ error: 'Evidence record not found.' });
    return;
  }

  try {
    const absPath = resolveSafeEvidencePath(row.stored_filename);
    if (fs.existsSync(absPath)) {
      fs.unlinkSync(absPath);
    }
  } catch {
    // Proceed with metadata cleanup
  }

  db.prepare('DELETE FROM evidence WHERE id = ?').run(evidenceId);

  logAudit(
    req.user!.id,
    req.user!.email,
    req.user!.role,
    'EVIDENCE_DELETED',
    'EVIDENCE',
    row.evidence_code,
    `Administrator deleted evidence exhibit ${row.evidence_code}.`,
    req.ip || '127.0.0.1'
  );

  res.json({ ok: true });
});

export default router;
