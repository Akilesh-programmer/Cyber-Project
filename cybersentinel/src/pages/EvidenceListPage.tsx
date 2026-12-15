import { useEffect, useState, type FormEvent } from 'react';
import { Upload, Download, Eye, Cpu, Trash2, Search, CheckCircle2, AlertCircle, X } from 'lucide-react';
import { apiDownloadBlob, apiFetch } from '../api/client';
import type { AuthUser, EvidenceRecord, FirRecord, PageId } from '../types';

interface EvidenceListPageProps {
  user: AuthUser;
  onNavigate: (page: PageId, firId?: number) => void;
}

export function EvidenceListPage({ user, onNavigate }: EvidenceListPageProps) {
  const [evidence, setEvidence] = useState<EvidenceRecord[]>([]);
  const [firs, setFirs] = useState<FirRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [q, setQ] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [selectedFirId, setSelectedFirId] = useState<string>('');
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);

  const [inspectItem, setInspectItem] = useState<EvidenceRecord | null>(null);
  const [extractingId, setExtractingId] = useState<number | null>(null);

  const loadData = () => {
    setLoading(true);
    const params = new URLSearchParams();
    if (q.trim()) params.set('q', q.trim());
    if (statusFilter) params.set('status', statusFilter);

    Promise.all([
      apiFetch<{ evidence: EvidenceRecord[] }>(`/api/evidence?${params.toString()}`),
      apiFetch<{ firs: FirRecord[] }>('/api/firs'),
    ])
      .then(([evRes, firRes]) => {
        setEvidence(evRes.evidence);
        setFirs(firRes.firs);
        if (!selectedFirId && firRes.firs.length > 0) {
          setSelectedFirId(String(firRes.firs[0].id));
        }
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load evidence vault'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadData();
  }, [statusFilter]);

  const canUpload = user.role === 'ADMINISTRATOR' || user.role === 'INVESTIGATION_OFFICER';
  const canDelete = user.role === 'ADMINISTRATOR';

  const handleUpload = async (e: FormEvent) => {
    e.preventDefault();
    if (!file || !selectedFirId) return;
    setError('');
    setNotice('');

    if (file.size > 10 * 1024 * 1024) {
      setError('File exceeds the 10 MB maximum upload limit.');
      return;
    }

    setUploading(true);
    try {
      const form = new FormData();
      form.append('fir_id', selectedFirId);
      form.append('file', file);

      const res = await apiFetch<{
        evidence: EvidenceRecord;
        extraction: { totalEntities: number; geminiNote: string };
        cross_case_matches: { newMatchesCount: number };
      }>('/api/evidence/upload', {
        method: 'POST',
        body: form,
      });

      setFile(null);
      setNotice(
        `Exhibit ${res.evidence.evidence_code} uploaded & hashed. Extracted ${res.extraction.totalEntities} entities (${res.cross_case_matches.newMatchesCount} new cross-case links). ${res.extraction.geminiNote}`
      );
      loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setUploading(false);
    }
  };

  const handleReExtract = async (ev: EvidenceRecord) => {
    setExtractingId(ev.id);
    setError('');
    setNotice('');
    try {
      const res = await apiFetch<{
        evidence_code: string;
        extracted_count: number;
        geminiNote: string;
        cross_case_matches: { newMatchesCount: number };
      }>(`/api/entities/extract/${ev.id}`, { method: 'POST' });

      setNotice(
        `Re-extracted ${res.extracted_count} entities from ${res.evidence_code}. ${res.geminiNote}`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Entity extraction failed.');
    } finally {
      setExtractingId(null);
    }
  };

  const handleDelete = async (ev: EvidenceRecord) => {
    try {
      await apiFetch(`/api/evidence/${ev.id}`, { method: 'DELETE' });
      setNotice(`Removed exhibit ${ev.evidence_code}.`);
      loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Delete failed.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-semibold text-white">Digital Evidence Vault</h2>
          <p className="text-sm text-slate-400">
            Ingest PDF, TXT, CSV, PNG, and JPG exhibits (max 10 MB) with automated SHA-256 hashing and OCR extraction
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('evidence-verify')}
          className="px-4 py-2 rounded-lg bg-slate-800 text-emerald-400 border border-slate-700 text-xs font-medium hover:bg-slate-700"
        >
          Open SHA-256 Verification Console
        </button>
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

      {/* Upload Form */}
      {canUpload && (
        <form
          onSubmit={handleUpload}
          className="p-5 rounded-xl bg-[#0B1220] border border-slate-800/80 grid grid-cols-1 md:grid-cols-12 gap-4 items-end"
        >
          <div className="md:col-span-4">
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Associate With FIR
            </label>
            <select
              value={selectedFirId}
              onChange={(e) => setSelectedFirId(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-[#060B14] border border-slate-700/80 text-xs text-slate-100"
            >
              {firs.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.fir_number} — {f.crime_category}
                </option>
              ))}
            </select>
          </div>
          <div className="md:col-span-5">
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Select Evidence File (PDF, TXT, CSV, PNG, JPG · Max 10 MB)
            </label>
            <input
              type="file"
              accept=".pdf,.txt,.csv,.png,.jpg,.jpeg"
              onChange={(e) => setFile(e.target.files?.[0] || null)}
              className="w-full text-xs text-slate-300 file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border-0 file:bg-slate-800 file:text-slate-200 hover:file:bg-slate-700"
            />
          </div>
          <div className="md:col-span-3">
            <button
              type="submit"
              disabled={!file || uploading}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-emerald-500 text-slate-950 text-xs font-semibold hover:bg-emerald-400 disabled:opacity-50"
            >
              <Upload className="h-4 w-4" />
              <span>{uploading ? 'Extracting & Hashing...' : 'Upload & Process'}</span>
            </button>
          </div>
        </form>
      )}

      {/* Search & Filter */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[240px]">
          <Search className="h-4 w-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && loadData()}
            placeholder="Search exhibit code, filename, FIR number, or SHA-256 hash..."
            className="w-full pl-9 pr-3 py-2 rounded-lg bg-[#0B1220] border border-slate-800 text-xs text-slate-100 placeholder:text-slate-500"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3 py-2 rounded-lg bg-[#0B1220] border border-slate-800 text-xs text-slate-200"
        >
          <option value="">All Processing States</option>
          <option value="PROCESSED">PROCESSED</option>
          <option value="OCR_PROCESSED">OCR PROCESSED</option>
          <option value="FAILED">FAILED</option>
        </select>
        <button
          type="button"
          onClick={loadData}
          className="px-4 py-2 rounded-lg bg-cyan-500 text-slate-950 text-xs font-semibold hover:bg-cyan-400"
        >
          Filter
        </button>
      </div>

      {/* Transcript Inspection Panel */}
      {inspectItem && (
        <div className="p-5 rounded-xl bg-[#0B1220] border border-cyan-500/40 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-display text-sm font-semibold text-white">
                Extracted Text & Metadata — {inspectItem.evidence_code} ({inspectItem.original_filename})
              </h3>
              <p className="font-mono text-[11px] text-slate-400 mt-0.5">
                SHA-256: {inspectItem.sha256_hash}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setInspectItem(null)}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <pre className="p-4 rounded-lg bg-[#060B14] border border-slate-800 text-xs text-slate-200 whitespace-pre-wrap max-h-64 overflow-y-auto">
            {inspectItem.extracted_text || 'No extracted text available.'}
          </pre>
        </div>
      )}

      {/* Evidence Table */}
      <div className="rounded-xl bg-[#0B1220] border border-slate-800/80 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[#080E1A] border-b border-slate-800 text-slate-400">
                <th className="py-3 px-4 font-medium">Exhibit</th>
                <th className="py-3 px-4 font-medium">FIR</th>
                <th className="py-3 px-4 font-medium">Filename</th>
                <th className="py-3 px-4 font-medium">SHA-256 Digest</th>
                <th className="py-3 px-4 font-medium">Status</th>
                <th className="py-3 px-4 font-medium text-right">Size</th>
                <th className="py-3 px-4 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {loading ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-400">
                    Loading evidence exhibits...
                  </td>
                </tr>
              ) : (
                evidence.map((ev) => (
                  <tr key={ev.id} className="hover:bg-slate-800/35">
                    <td className="py-3 px-4 font-mono font-semibold text-cyan-400 whitespace-nowrap">
                      {ev.evidence_code}
                    </td>
                    <td className="py-3 px-4 font-mono text-emerald-400 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onNavigate('fir-detail', ev.fir_id)}
                        className="hover:underline"
                      >
                        {ev.fir_number}
                      </button>
                    </td>
                    <td className="py-3 px-4 text-slate-200 max-w-[220px] truncate">
                      {ev.original_filename}
                    </td>
                    <td className="py-3 px-4 font-mono text-slate-400 whitespace-nowrap">
                      {ev.sha256_hash.slice(0, 16)}…
                    </td>
                    <td className="py-3 px-4 text-slate-300 whitespace-nowrap">
                      {ev.processing_status}
                      {ev.ocr_applied === 1 ? ' (OCR)' : ''}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-400 whitespace-nowrap">
                      {(ev.file_size / 1024).toFixed(1)} KB
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setInspectItem(ev)}
                          title="Inspect Extracted Text"
                          className="p-1.5 rounded bg-slate-800 text-slate-200 hover:bg-slate-700"
                        >
                          <Eye className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => apiDownloadBlob(`/api/evidence/${ev.id}/download`, ev.original_filename)}
                          title="Download Original File"
                          className="p-1.5 rounded bg-slate-800 text-cyan-300 hover:bg-slate-700"
                        >
                          <Download className="h-3.5 w-3.5" />
                        </button>
                        {canUpload && (
                          <button
                            type="button"
                            disabled={extractingId === ev.id}
                            onClick={() => handleReExtract(ev)}
                            title="Re-run Hybrid Entity Extraction"
                            className="p-1.5 rounded bg-slate-800 text-emerald-400 hover:bg-slate-700 disabled:opacity-50"
                          >
                            <Cpu className="h-3.5 w-3.5" />
                          </button>
                        )}
                        {canDelete && (
                          <button
                            type="button"
                            onClick={() => handleDelete(ev)}
                            title="Delete Exhibit"
                            className="p-1.5 rounded bg-slate-800 text-red-400 hover:bg-slate-700"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
