import express from 'express';
import db from '../db.ts';
import { requireAuth } from '../auth.ts';

const router = express.Router();
router.use(requireAuth);

router.get('/', (req, res) => {
  const { entity_type = '', fir_number = '', q = '', limit = '28' } = req.query as Record<string, string>;
  const maxFirs = Math.min(50, Math.max(5, Number(limit) || 28));

  let firRows: { id: number; fir_number: string; crime_category: string; priority: string; status: string; incident_location: string }[];

  if (fir_number.trim()) {
    const focal = db
      .prepare('SELECT id, fir_number, crime_category, priority, status, incident_location FROM firs WHERE fir_number = ? AND is_archived = 0')
      .get(fir_number.trim().toUpperCase()) as
      | { id: number; fir_number: string; crime_category: string; priority: string; status: string; incident_location: string }
      | undefined;

    if (!focal) {
      res.json({ nodes: [], edges: [], stats: { firs: 0, evidence: 0, entities: 0, links: 0 } });
      return;
    }

    // Include focal FIR + all cross-case related FIRs
    const relatedIds = db
      .prepare(
        `SELECT DISTINCT CASE WHEN first_fir_id = ? THEN related_fir_id ELSE first_fir_id END as other_id
         FROM cross_case_matches WHERE first_fir_id = ? OR related_fir_id = ?`
      )
      .all(focal.id, focal.id, focal.id) as { other_id: number }[];

    const ids = [focal.id, ...relatedIds.map((r) => r.other_id)];
    const placeholders = ids.map(() => '?').join(',');
    firRows = db
      .prepare(`SELECT id, fir_number, crime_category, priority, status, incident_location FROM firs WHERE id IN (${placeholders}) AND is_archived = 0`)
      .all(...ids) as typeof firRows;
  } else if (q.trim()) {
    const like = `%${q.trim()}%`;
    firRows = db
      .prepare(
        `SELECT DISTINCT f.id, f.fir_number, f.crime_category, f.priority, f.status, f.incident_location
         FROM firs f
         LEFT JOIN entities en ON en.fir_id = f.id
         WHERE f.is_archived = 0 AND (f.fir_number LIKE ? OR f.crime_category LIKE ? OR en.normalized_value LIKE ?)
         ORDER BY f.id ASC
         LIMIT ?`
      )
      .all(like, like, like, maxFirs) as typeof firRows;
  } else {
    // Prioritize FIRs that participate in cross-case matches so the graph showcases connected clusters
    firRows = db
      .prepare(
        `SELECT f.id, f.fir_number, f.crime_category, f.priority, f.status, f.incident_location,
          (SELECT COUNT(*) FROM cross_case_matches m WHERE m.first_fir_id = f.id OR m.related_fir_id = f.id) as mcount
         FROM firs f
         WHERE f.is_archived = 0
         ORDER BY mcount DESC, f.id ASC
         LIMIT ?`
      )
      .all(maxFirs) as typeof firRows;
  }

  if (firRows.length === 0) {
    res.json({ nodes: [], edges: [], stats: { firs: 0, evidence: 0, entities: 0, links: 0 } });
    return;
  }

  const firIds = firRows.map((f) => f.id);
  const ph = firIds.map(() => '?').join(',');

  const evidenceRows = db
    .prepare(
      `SELECT id, fir_id, evidence_code, original_filename, processing_status, sha256_hash
       FROM evidence WHERE fir_id IN (${ph})`
    )
    .all(...firIds) as {
    id: number;
    fir_id: number;
    evidence_code: string;
    original_filename: string;
    processing_status: string;
    sha256_hash: string;
  }[];

  const entityCond = entity_type.trim() ? 'AND entity_type = ?' : '';
  const entityParams = entity_type.trim() ? [...firIds, entity_type.trim()] : firIds;
  const entityRows = db
    .prepare(
      `SELECT id, fir_id, evidence_id, entity_type, normalized_value, confidence, extraction_stage
       FROM entities WHERE fir_id IN (${ph}) ${entityCond}`
    )
    .all(...entityParams) as {
    id: number;
    fir_id: number;
    evidence_id: number | null;
    entity_type: string;
    normalized_value: string;
    confidence: number;
    extraction_stage: string;
  }[];

  const nodes: { data: Record<string, unknown> }[] = [];
  const edges: { data: Record<string, unknown> }[] = [];
  const addedNodes = new Set<string>();
  const addedEdges = new Set<string>();

  for (const f of firRows) {
    const nodeId = `FIR-${f.id}`;
    if (!addedNodes.has(nodeId)) {
      addedNodes.add(nodeId);
      nodes.push({
        data: {
          id: nodeId,
          label: f.fir_number,
          nodeType: 'FIR',
          subType: f.crime_category,
          firNumber: f.fir_number,
          priority: f.priority,
          status: f.status,
          location: f.incident_location,
        },
      });
    }
  }

  for (const ev of evidenceRows) {
    const evNodeId = `EV-${ev.id}`;
    const firNodeId = `FIR-${ev.fir_id}`;
    if (!addedNodes.has(evNodeId)) {
      addedNodes.add(evNodeId);
      nodes.push({
        data: {
          id: evNodeId,
          label: ev.evidence_code,
          nodeType: 'EVIDENCE',
          subType: ev.processing_status,
          filename: ev.original_filename,
          sha256: ev.sha256_hash,
          firId: ev.fir_id,
        },
      });
    }
    const edgeId = `${firNodeId}->${evNodeId}`;
    if (!addedEdges.has(edgeId)) {
      addedEdges.add(edgeId);
      edges.push({
        data: {
          id: edgeId,
          source: firNodeId,
          target: evNodeId,
          label: 'HAS_EVIDENCE',
        },
      });
    }
  }

  // Track shared entity nodes by (entity_type, normalized_value) so multiple FIRs/Evidence connect cleanly!
  const entityOccurrenceCount = new Map<string, number>();
  for (const en of entityRows) {
    const key = `ENT::${en.entity_type}::${en.normalized_value}`;
    entityOccurrenceCount.set(key, (entityOccurrenceCount.get(key) || 0) + 1);
  }

  let entityNodeCount = 0;
  for (const en of entityRows) {
    const entNodeId = `ENT::${en.entity_type}::${en.normalized_value}`;
    if (!addedNodes.has(entNodeId)) {
      addedNodes.add(entNodeId);
      entityNodeCount++;
      nodes.push({
        data: {
          id: entNodeId,
          label: en.normalized_value.length > 22 ? `${en.normalized_value.slice(0, 20)}…` : en.normalized_value,
          fullValue: en.normalized_value,
          nodeType: 'ENTITY',
          entityType: en.entity_type,
          confidence: en.confidence,
          stage: en.extraction_stage,
          sharedCount: entityOccurrenceCount.get(entNodeId) || 1,
        },
      });
    }

    const sourceId = en.evidence_id ? `EV-${en.evidence_id}` : `FIR-${en.fir_id}`;
    if (addedNodes.has(sourceId)) {
      const edgeId = `${sourceId}->${entNodeId}`;
      if (!addedEdges.has(edgeId)) {
        addedEdges.add(edgeId);
        edges.push({
          data: {
            id: edgeId,
            source: sourceId,
            target: entNodeId,
            label: en.entity_type,
          },
        });
      }
    }
  }

  res.json({
    nodes,
    edges,
    stats: {
      firs: firRows.length,
      evidence: evidenceRows.length,
      entities: entityNodeCount,
      links: edges.length,
    },
  });
});

export default router;
