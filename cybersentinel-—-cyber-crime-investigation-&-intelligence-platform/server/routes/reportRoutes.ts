import express from 'express';
import PDFDocument from 'pdfkit';
import db from '../db.ts';
import { requireAuth, logAudit, type AuthenticatedRequest } from '../auth.ts';

const router = express.Router();
router.use(requireAuth);

router.get('/:firId/pdf', (req: AuthenticatedRequest, res) => {
  const idParam = req.params.firId;
  const fir = db
    .prepare(
      idParam.startsWith('FIR-')
        ? 'SELECT * FROM firs WHERE fir_number = ?'
        : 'SELECT * FROM firs WHERE id = ?'
    )
    .get(idParam.startsWith('FIR-') ? idParam : Number(idParam)) as
    | Record<string, string | number>
    | undefined;

  if (!fir) {
    res.status(404).json({ error: 'FIR record not found.' });
    return;
  }

  const evidence = db
    .prepare('SELECT * FROM evidence WHERE fir_id = ? ORDER BY id ASC')
    .all(fir.id) as Record<string, string | number>[];

  const entities = db
    .prepare(
      `SELECT DISTINCT entity_type, normalized_value, original_value, confidence, extraction_stage
       FROM entities WHERE fir_id = ? ORDER BY entity_type ASC`
    )
    .all(fir.id) as Record<string, string | number>[];

  const matches = db
    .prepare(
      `SELECT m.*, a.alert_code, a.status as alert_status, a.review_notes, a.reviewed_by
       FROM cross_case_matches m
       LEFT JOIN alerts a ON a.match_id = m.id
       WHERE m.first_fir_id = ? OR m.related_fir_id = ?
       ORDER BY m.id ASC`
    )
    .all(fir.id, fir.id) as Record<string, string | number>[];

  const timeline = db
    .prepare(
      `SELECT action, user_email, details, created_at
       FROM audit_logs
       WHERE resource_id = ? OR details LIKE ?
       ORDER BY id DESC LIMIT 15`
    )
    .all(String(fir.fir_number), `%${fir.fir_number}%`) as Record<string, string>[];

  const canViewSensitiveVictimPii =
    req.user!.role === 'ADMINISTRATOR' || req.user!.role === 'INVESTIGATION_OFFICER';

  const generatedAt = new Date().toISOString();

  logAudit(
    req.user!.id,
    req.user!.email,
    req.user!.role,
    'REPORT_GENERATED',
    'FIR',
    String(fir.fir_number),
    `Generated downloadable PDF investigation dossier for ${fir.fir_number}.`,
    req.ip || '127.0.0.1'
  );

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="${String(fir.fir_number)}_Investigation_Report.pdf"`
  );

  const doc = new PDFDocument({ margin: 48, size: 'A4' });
  doc.pipe(res);

  // Header
  doc.fontSize(10).fillColor('#0F766E').text('CYBERSENTINEL — CYBER CRIME INVESTIGATION & INTELLIGENCE PLATFORM');
  doc.moveDown(0.3);
  doc.fontSize(18).fillColor('#0F172A').text(`Investigation Dossier: ${fir.fir_number}`);
  doc.fontSize(9.5).fillColor('#475569').text(
    `Generated: ${generatedAt}  |  Prepared By: ${req.user!.full_name} (${req.user!.badge_number}, ${req.user!.role})`
  );
  doc.moveDown(0.6);
  doc.moveTo(48, doc.y).lineTo(547, doc.y).strokeColor('#CBD5E1').stroke();
  doc.moveDown(0.8);

  const sectionHeader = (title: string) => {
    doc.moveDown(0.5);
    doc.fontSize(12).fillColor('#0F172A').text(title);
    doc.moveDown(0.2);
  };

  sectionHeader('1. FIR Case Metadata');
  doc.fontSize(10).fillColor('#1E293B');
  doc.text(`FIR Number: ${fir.fir_number}   |   Category: ${fir.crime_category}`);
  doc.text(`Priority: ${fir.priority}   |   Status: ${fir.status}`);
  doc.text(`Incident Date: ${fir.incident_date}   |   Location: ${fir.incident_location}`);
  doc.text(`Assigned Officer: ${fir.investigation_officer}`);

  sectionHeader('2. Victim & Suspect Information (Role-Scoped)');
  if (canViewSensitiveVictimPii) {
    doc.text(`Victim Name: ${fir.victim_name}`);
    doc.text(`Victim Phone: ${fir.victim_phone}`);
  } else {
    doc.text('Victim Name / Contact: [Redacted per Supervisor Access Policy]');
  }
  doc.text(`Suspect Details: ${fir.suspect_details}`);

  sectionHeader('3. Crime Description');
  doc.text(String(fir.crime_description), { align: 'left' });

  sectionHeader(`4. Digital Evidence & SHA-256 Integrity Inventory (${evidence.length})`);
  if (evidence.length === 0) {
    doc.text('No digital evidence exhibits attached.');
  } else {
    for (const ev of evidence) {
      doc.fontSize(9.5).fillColor('#0F172A').text(`${ev.evidence_code} — ${ev.original_filename}`);
      doc.fontSize(8.5).fillColor('#475569').text(
        `Status: ${ev.processing_status} | OCR: ${ev.ocr_applied ? 'Yes' : 'No'} | Last Verification: ${ev.last_verify_result || 'Pending'}`
      );
      doc.fontSize(8).fillColor('#334155').text(`SHA-256: ${ev.sha256_hash}`);
      doc.moveDown(0.3);
    }
  }

  sectionHeader(`5. Extracted & Normalized Entities (${entities.length})`);
  if (entities.length === 0) {
    doc.fontSize(9.5).fillColor('#475569').text('No entities extracted.');
  } else {
    for (const ent of entities) {
      doc.fontSize(9).fillColor('#1E293B').text(
        `• [${ent.entity_type}] ${ent.normalized_value} (Stage: ${ent.extraction_stage}, Confidence: ${Math.round(Number(ent.confidence) * 100)}%)`
      );
    }
  }

  sectionHeader(`6. Cross-Case Link & Alert Analysis (${matches.length})`);
  doc.fontSize(8.5).fillColor('#64748B').text(
    'Note: Shared identifiers constitute investigative leads only and do not independently establish criminal responsibility.'
  );
  doc.moveDown(0.2);
  if (matches.length === 0) {
    doc.fontSize(9.5).fillColor('#1E293B').text('No cross-case matches identified for this FIR.');
  } else {
    for (const m of matches) {
      doc.fontSize(9).fillColor('#1E293B').text(
        `• ${m.alert_code || 'MATCH'}: [${m.entity_type}] ${m.normalized_value} links ${m.first_fir_number} <-> ${m.related_fir_number} | Status: ${m.alert_status || 'NEW'}`
      );
      if (m.review_notes) {
        doc.fontSize(8.5).fillColor('#475569').text(`  Review Notes: ${m.review_notes}`);
      }
    }
  }

  sectionHeader('7. Investigation Activity Timeline');
  if (timeline.length === 0) {
    doc.fontSize(9).fillColor('#475569').text('No timeline events logged yet.');
  } else {
    for (const t of timeline) {
      doc.fontSize(8.5).fillColor('#334155').text(`[${t.created_at}] ${t.action} — ${t.details}`);
    }
  }

  doc.end();
});

export default router;
