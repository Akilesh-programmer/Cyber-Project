import db from '../db.ts';

export interface CrossCaseMatchResult {
  newMatchesCount: number;
  newAlertsCount: number;
  matches: {
    id: number;
    entity_type: string;
    normalized_value: string;
    first_fir_number: string;
    related_fir_number: string;
    alert_code: string;
  }[];
}

export function runCrossCaseMatchingForFir(firId: number): CrossCaseMatchResult {
  const fir = db
    .prepare('SELECT id, fir_number FROM firs WHERE id = ?')
    .get(firId) as { id: number; fir_number: string } | undefined;

  if (!fir) {
    return { newMatchesCount: 0, newAlertsCount: 0, matches: [] };
  }

  const firEntities = db
    .prepare(
      `SELECT DISTINCT entity_type, normalized_value, MAX(confidence) as max_conf
       FROM entities
       WHERE fir_id = ?
       GROUP BY entity_type, normalized_value`
    )
    .all(firId) as { entity_type: string; normalized_value: string; max_conf: number }[];

  const nowIso = new Date().toISOString();
  const findOtherFirs = db.prepare(
    `SELECT DISTINCT e.fir_id, f.fir_number, MAX(e.confidence) as max_conf
     FROM entities e
     JOIN firs f ON f.id = e.fir_id
     WHERE e.entity_type = ? AND e.normalized_value = ? AND e.fir_id != ? AND f.is_archived = 0
     GROUP BY e.fir_id, f.fir_number`
  );

  const insertMatch = db.prepare(
    `INSERT OR IGNORE INTO cross_case_matches (
      entity_type, normalized_value, first_fir_id, related_fir_id,
      first_fir_number, related_fir_number, confidence, matched_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  );

  const getMaxAlertSeq = db.prepare(
    `SELECT COALESCE(MAX(CAST(REPLACE(alert_code, 'ALT-', '') AS INTEGER)), 0) as max_seq FROM alerts`
  );

  const insertAlert = db.prepare(
    `INSERT INTO alerts (
      alert_code, match_id, entity_type, matched_entity, first_fir_number,
      related_fir_number, status, confidence, review_notes, reviewed_by, reviewed_at, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, 'NEW', ?, '', NULL, NULL, ?)`
  );

  let newMatchesCount = 0;
  let newAlertsCount = 0;
  const createdMatches: CrossCaseMatchResult['matches'] = [];

  for (const ent of firEntities) {
    const others = findOtherFirs.all(ent.entity_type, ent.normalized_value, firId) as {
      fir_id: number;
      fir_number: string;
      max_conf: number;
    }[];

    for (const other of others) {
      // Canonical order by FIR ID so (A, B) is never duplicated as (B, A)
      const firstId = Math.min(fir.id, other.fir_id);
      const relatedId = Math.max(fir.id, other.fir_id);
      const firstNum = fir.id < other.fir_id ? fir.fir_number : other.fir_number;
      const relatedNum = fir.id < other.fir_id ? other.fir_number : fir.fir_number;
      const confidence = Number(Math.min(0.99, (ent.max_conf + other.max_conf) / 2).toFixed(2));

      const res = insertMatch.run(
        ent.entity_type,
        ent.normalized_value,
        firstId,
        relatedId,
        firstNum,
        relatedNum,
        confidence,
        nowIso
      );

      const matchId = Number(res.lastInsertRowid);
      if (res.changes > 0 && matchId > 0) {
        newMatchesCount++;
        const nextSeq = (getMaxAlertSeq.get() as { max_seq: number }).max_seq + 1;
        const alertCode = `ALT-${String(nextSeq).padStart(4, '0')}`;

        insertAlert.run(
          alertCode,
          matchId,
          ent.entity_type,
          ent.normalized_value,
          firstNum,
          relatedNum,
          confidence,
          nowIso
        );
        newAlertsCount++;

        createdMatches.push({
          id: matchId,
          entity_type: ent.entity_type,
          normalized_value: ent.normalized_value,
          first_fir_number: firstNum,
          related_fir_number: relatedNum,
          alert_code: alertCode,
        });
      }
    }
  }

  return { newMatchesCount, newAlertsCount, matches: createdMatches };
}
