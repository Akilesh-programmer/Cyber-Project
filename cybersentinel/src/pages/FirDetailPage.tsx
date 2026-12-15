import { useEffect, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  Download,
  Edit3,
  Upload,
  ShieldCheck,
  Share2,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import { apiDownloadBlob, apiFetch } from '../api/client';
import {
  CRIME_CATEGORIES,
  ENTITY_TYPE_LABELS,
  type AuthUser,
  type CrossCaseMatch,
  type EntityRecord,
  type EvidenceRecord,
  type FirRecord,
  type PageId,
} from '../types';

interface FirDetailPageProps {
  user: AuthUser;
  firId: number;
  onNavigate: (page: PageId, firId?: number) => void;
  onFirLoaded?: (firNumber: string) => void;
}

export function FirDetailPage({ user, firId, onNavigate, onFirLoaded }: FirDetailPageProps) {
  const [fir, setFir] = useState<FirRecord | null>(null);
  const [evidence, setEvidence] = useState<EvidenceRecord[]>([]);
  const [entities, setEntities] = useState<EntityRecord[]>([]);
  const [matches, setMatches] = useState<CrossCaseMatch[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [editing, setEditing] = useState(false);
  const [editStatus, setEditStatus] = useState('');
  const [editPriority, setEditPriority] = useState('');
  const [editCategory, setEditCategory] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editSuspect, setEditSuspect] = useState('');

  const [uploading, setUploading] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);

  const loadDetail = () => {
    setLoading(true);
    setError('');
    apiFetch<{
      fir: FirRecord;
      evidence: EvidenceRecord[];
      entities: EntityRecord[];
      matches: CrossCaseMatch[];
    }>(`/api/firs/${firId}`)
      .then((res) => {
        setFir(res.fir);
        setEvidence(res.evidence);
        setEntities(res.entities);
        setMatches(res.matches);
        setEditStatus(res.fir.status);
        setEditPriority(res.fir.priority);
        setEditCategory(res.fir.crime_category);
        setEditDescription(res.fir.crime_description);
        setEditSuspect(res.fir.suspect_details);
        onFirLoaded?.(res.fir.fir_number);
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load FIR details'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadDetail();
  }, [firId]);

  const canEdit = user.role === 'ADMINISTRATOR' || user.role === 'INVESTIGATION_OFFICER';

  const handleSaveEdit = async (e: FormEvent) => {
    e.preventDefault();
    if (!fir) return;
    try {
      await apiFetch(`/api/firs/${fir.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          status: editStatus,
          priority: editPriority,
          crime_category: editCategory,
          crime_description: editDescription,
          suspect_details: editSuspect,
        }),
      });
      setEditing(false);
      setNotice('FIR record updated successfully.');
      loadDetail();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Update failed.');
    }
  };

  const handleQuickUpload = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedFile || !fir) return;
    setUploading(true);
    setError('');
    setNotice('');
    try {
      const form = new FormData();
      form.append('fir_id', String(fir.id));
      form.append('file', selectedFile);
      const res = await apiFetch<{
        evidence: EvidenceRecord;
        extraction: { totalEntities: number };
        cross_case_matches: { newMatchesCount: number };
      }>('/api/evidence/upload', {
        method: 'POST',
        body: form,
      });
      setSelectedFile(null);
      setNotice(
        `Uploaded ${res.evidence.evidence_code} (${res.evidence.original_filename}). Extracted ${res.extraction.totalEntities} entities; detected ${res.cross_case_matches.newMatchesCount} new cross-case links.`
      );
      loadDetail();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Evidence upload failed.');
    } finally {
      setUploading(false);
    }
  };

  const handleExportPdf = async () => {
    if (!fir) return;
    try {
      await apiDownloadBlob(`/api/reports/${fir.id}/pdf`, `${fir.fir_number}_Report.pdf`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'PDF generation failed.');
    }
  };

  if (loading && !fir) {
    return <div className="h-64 rounded-xl bg-[#0B1220] border border-slate-800/80 animate-pulse" />;
  }

  if (!fir) {
    return (
      <div className="p-6 rounded-xl bg-[#0B1220] border border-red-500/30 text-sm text-red-200">
        {error || 'FIR not found.'}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header Bar */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <button
            type="button"
            onClick={() => onNavigate('firs')}
            className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-white mb-2"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back to FIR Registry</span>
          </button>
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="font-display text-2xl font-semibold text-white font-mono">
              {fir.fir_number}
            </h2>
            <span className="text-sm text-slate-400">·</span>
            <span className="text-sm font-medium text-emerald-400">{fir.crime_category}</span>
            <span className="text-sm text-slate-400">·</span>
            <span className="text-xs font-mono text-cyan-300">{fir.status.replace(/_/g, ' ')}</span>
          </div>
          <p className="text-xs text-slate-400 mt-1">
            {fir.incident_location} · Incident Date: <span className="font-mono">{fir.incident_date}</span> · Assigned to {fir.investigation_officer}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {canEdit && (
            <button
              type="button"
              onClick={() => setEditing(!editing)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-800 text-slate-200 text-xs font-medium hover:bg-slate-700"
            >
              <Edit3 className="h-3.5 w-3.5" />
              <span>{editing ? 'Close Editor' : 'Edit Case'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => onNavigate('graph')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-800 text-cyan-300 text-xs font-medium hover:bg-slate-700"
          >
            <Share2 className="h-3.5 w-3.5" />
            <span>View Graph</span>
          </button>
          <button
            type="button"
            onClick={handleExportPdf}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-500 text-slate-950 text-xs font-semibold hover:bg-emerald-400"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Download PDF Report</span>
          </button>
        </div>
      </div>

      {notice && (
        <div className="flex items-start gap-2.5 p-3.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-200">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400 mt-0.5" />
          <span>{notice}</span>
        </div>
      )}

      {error && (
        <div className="flex items-start gap-2.5 p-3.5 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-red-200">
          <AlertCircle className="h-4 w-4 shrink-0 text-red-400 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {/* Inline Edit Panel */}
      {editing && (
        <form
          onSubmit={handleSaveEdit}
          className="p-5 rounded-xl bg-[#0B1220] border border-cyan-500/30 space-y-4"
        >
          <h3 className="font-display text-sm font-semibold text-white">Update FIR Case Record</h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs text-slate-400 mb-1">Category</label>
              <select
                value={editCategory}
                onChange={(e) => setEditCategory(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-[#060B14] border border-slate-700 text-xs text-slate-100"
              >
                {CRIME_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Priority</label>
              <select
                value={editPriority}
                onChange={(e) => setEditPriority(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-[#060B14] border border-slate-700 text-xs text-slate-100"
              >
                <option value="LOW">LOW</option>
                <option value="MEDIUM">MEDIUM</option>
                <option value="HIGH">HIGH</option>
                <option value="CRITICAL">CRITICAL</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Status</label>
              <select
                value={editStatus}
                onChange={(e) => setEditStatus(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-[#060B14] border border-slate-700 text-xs text-slate-100"
              >
                <option value="OPEN">OPEN</option>
                <option value="UNDER_INVESTIGATION">UNDER INVESTIGATION</option>
                <option value="EVIDENCE_ANALYSIS">EVIDENCE ANALYSIS</option>
                <option value="CHARGESHEET_FILED">CHARGESHEET FILED</option>
                <option value="CLOSED">CLOSED</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs text-slate-400 mb-1">Crime Description</label>
            <textarea
              rows={3}
              value={editDescription}
              onChange={(e) => setEditDescription(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-[#060B14] border border-slate-700 text-xs text-slate-100"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-400 mb-1">Suspect Details</label>
            <textarea
              rows={2}
              value={editSuspect}
              onChange={(e) => setEditSuspect(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-[#060B14] border border-slate-700 text-xs text-slate-100"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setEditing(false)}
              className="px-3 py-1.5 rounded-lg bg-slate-800 text-xs text-slate-300"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-1.5 rounded-lg bg-cyan-500 text-slate-950 text-xs font-semibold hover:bg-cyan-400"
            >
              Save Changes
            </button>
          </div>
        </form>
      )}

      {/* Case Narrative & Parties */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 p-5 rounded-xl bg-[#0B1220] border border-slate-800/80 space-y-4">
          <h3 className="font-display text-sm font-semibold text-white">Crime Narrative</h3>
          <p className="text-sm text-slate-300 leading-relaxed">{fir.crime_description}</p>
          <div className="pt-3 border-t border-slate-800/80">
            <p className="text-xs font-medium text-slate-400 mb-1">Suspect & Technical Details</p>
            <p className="text-xs text-slate-300 leading-relaxed">{fir.suspect_details}</p>
          </div>
        </div>

        <div className="p-5 rounded-xl bg-[#0B1220] border border-slate-800/80 space-y-3 text-xs">
          <h3 className="font-display text-sm font-semibold text-white mb-2">Case Metadata</h3>
          <div className="flex justify-between py-1.5 border-b border-slate-800/60">
            <span className="text-slate-400">Priority</span>
            <span className="font-mono text-slate-100">{fir.priority}</span>
          </div>
          <div className="flex justify-between py-1.5 border-b border-slate-800/60">
            <span className="text-slate-400">Victim Name</span>
            <span className="text-slate-200">{fir.victim_name}</span>
          </div>
          <div className="flex justify-between py-1.5 border-b border-slate-800/60">
            <span className="text-slate-400">Victim Contact</span>
            <span className="font-mono text-slate-200">{fir.victim_phone}</span>
          </div>
          <div className="flex justify-between py-1.5 border-b border-slate-800/60">
            <span className="text-slate-400">Evidence Exhibits</span>
            <span className="font-mono text-cyan-400 tabular-nums">{evidence.length}</span>
          </div>
          <div className="flex justify-between py-1.5 border-b border-slate-800/60">
            <span className="text-slate-400">Extracted Entities</span>
            <span className="font-mono text-emerald-400 tabular-nums">{entities.length}</span>
          </div>
          <div className="flex justify-between py-1.5">
            <span className="text-slate-400">Cross-Case Matches</span>
            <span className="font-mono text-amber-400 tabular-nums">{matches.length}</span>
          </div>
        </div>
      </div>

      {/* Quick Evidence Upload (Officer / Admin) */}
      {canEdit && (
        <form
          onSubmit={handleQuickUpload}
          className="p-5 rounded-xl bg-[#0B1220] border border-slate-800/80 flex flex-wrap items-center justify-between gap-4"
        >
          <div>
            <h3 className="font-display text-sm font-semibold text-white">
              Attach Digital Evidence to {fir.fir_number}
            </h3>
            <p className="text-xs text-slate-400">
              Accepted: PDF, TXT, CSV, PNG, JPG (max 10 MB). Automatically computes SHA-256, runs OCR/extraction, and updates matches.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <input
              type="file"
              accept=".pdf,.txt,.csv,.png,.jpg,.jpeg"
              onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
              className="text-xs text-slate-300 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:bg-slate-800 file:text-slate-200 hover:file:bg-slate-700"
            />
            <button
              type="submit"
              disabled={!selectedFile || uploading}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-cyan-500 text-slate-950 text-xs font-semibold hover:bg-cyan-400 disabled:opacity-50"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>{uploading ? 'Processing...' : 'Upload & Analyze'}</span>
            </button>
          </div>
        </form>
      )}

      {/* Evidence Exhibits & Extracted Entities */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="p-5 rounded-xl bg-[#0B1220] border border-slate-800/80">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-display text-sm font-semibold text-white">
              Attached Evidence Exhibits ({evidence.length})
            </h3>
            <button
              type="button"
              onClick={() => onNavigate('evidence-verify')}
              className="inline-flex items-center gap-1 text-xs text-emerald-400 hover:text-emerald-300"
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              <span>Verify Integrity</span>
            </button>
          </div>
          <div className="space-y-3">
            {evidence.map((ev) => (
              <div
                key={ev.id}
                className="p-3.5 rounded-lg bg-[#060B14] border border-slate-800/80 space-y-1.5 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-semibold text-cyan-400">
                    {ev.evidence_code} · {ev.original_filename}
                  </span>
                  <span className="text-slate-400">{ev.processing_status}</span>
                </div>
                <p className="font-mono text-[11px] text-slate-500 break-all">
                  SHA-256: {ev.sha256_hash}
                </p>
              </div>
            ))}
          </div>
        </div>

        <div className="p-5 rounded-xl bg-[#0B1220] border border-slate-800/80">
          <h3 className="font-display text-sm font-semibold text-white mb-4">
            Extracted Forensic Entities ({entities.length})
          </h3>
          <div className="max-h-72 overflow-y-auto divide-y divide-slate-800/60 text-xs">
            {entities.map((ent) => (
              <div key={ent.id} className="py-2 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-slate-400">
                    {ENTITY_TYPE_LABELS[ent.entity_type] || ent.entity_type} ·{' '}
                    <span className="text-slate-500">{ent.extraction_stage}</span>
                  </p>
                  <p className="font-mono text-slate-100 truncate">{ent.normalized_value}</p>
                </div>
                <span className="font-mono text-emerald-400 tabular-nums shrink-0">
                  {Math.round(ent.confidence * 100)}%
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Cross-Case Matches */}
      <div className="p-5 rounded-xl bg-[#0B1220] border border-slate-800/80">
        <h3 className="font-display text-sm font-semibold text-white mb-1">
          Cross-Case Investigative Leads ({matches.length})
        </h3>
        <p className="text-xs text-slate-400 mb-4">
          Exact normalized entity matches shared with other FIR dossiers. Shared identifiers represent investigative leads only and never automatically establish criminal responsibility.
        </p>
        {matches.length === 0 ? (
          <p className="text-xs text-slate-500">No cross-case links recorded for this FIR yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400">
                  <th className="py-2 pr-4 font-medium">Alert</th>
                  <th className="py-2 pr-4 font-medium">Entity Type</th>
                  <th className="py-2 pr-4 font-medium">Matched Identifier</th>
                  <th className="py-2 pr-4 font-medium">Linked FIRs</th>
                  <th className="py-2 font-medium">Review Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {matches.map((m) => (
                  <tr key={m.id}>
                    <td className="py-2.5 pr-4 font-mono text-cyan-400">{m.alert_code || '—'}</td>
                    <td className="py-2.5 pr-4 text-slate-300">{m.entity_type}</td>
                    <td className="py-2.5 pr-4 font-mono text-slate-100">{m.normalized_value}</td>
                    <td className="py-2.5 pr-4 font-mono text-emerald-400">
                      {m.first_fir_number} ↔ {m.related_fir_number}
                    </td>
                    <td className="py-2.5 text-slate-300">{m.alert_status || 'NEW'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
