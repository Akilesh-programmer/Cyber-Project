import { useEffect, useState } from 'react';
import { Download, Search, FileText, AlertCircle } from 'lucide-react';
import { apiDownloadBlob, apiFetch } from '../api/client';
import type { AuthUser, FirRecord } from '../types';

interface ReportsPageProps {
  user: AuthUser;
}

export function ReportsPage({ user }: ReportsPageProps) {
  const [firs, setFirs] = useState<FirRecord[]>([]);
  const [q, setQ] = useState('');
  const [loading, setLoading] = useState(true);
  const [downloadingId, setDownloadingId] = useState<number | null>(null);
  const [error, setError] = useState('');

  const loadFirs = () => {
    setLoading(true);
    const params = new URLSearchParams();
    if (q.trim()) params.set('q', q.trim());
    apiFetch<{ firs: FirRecord[] }>(`/api/firs?${params.toString()}`)
      .then((res) => setFirs(res.firs))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadFirs();
  }, []);

  const handleDownload = async (fir: FirRecord) => {
    setDownloadingId(fir.id);
    setError('');
    try {
      await apiDownloadBlob(`/api/reports/${fir.id}/pdf`, `${fir.fir_number}_Investigation_Report.pdf`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'PDF download failed.');
    } finally {
      setDownloadingId(null);
    }
  };

  const piiPolicy =
    user.role === 'SUPERVISOR'
      ? 'Supervisor Scope: Victim personal identifiers are automatically redacted in exported PDF dossiers.'
      : 'Full Forensic Scope: Includes victim, suspect, SHA-256 hashes, extracted entities, cross-case links, and audit timeline.';

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-xl font-semibold text-white">
          Forensic PDF Investigation Reports
        </h2>
        <p className="text-sm text-slate-400">
          Generate structured, audit-logged PDF dossiers containing FIR metadata, SHA-256 digests, extracted entities, and cross-case match analysis
        </p>
      </div>

      <div className="p-4 rounded-xl bg-[#0B1220] border border-slate-800/80 text-xs text-slate-300 flex items-center justify-between flex-wrap gap-2">
        <span>{piiPolicy}</span>
        <span className="font-mono text-cyan-400">Role: {user.role}</span>
      </div>

      {error && (
        <div className="flex items-center gap-2 p-3.5 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-red-200">
          <AlertCircle className="h-4 w-4 text-red-400" />
          <span>{error}</span>
        </div>
      )}

      <div className="flex items-center gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="h-4 w-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && loadFirs()}
            placeholder="Search FIR number or category..."
            className="w-full pl-9 pr-3 py-2 rounded-lg bg-[#0B1220] border border-slate-800 text-xs text-slate-100"
          />
        </div>
        <button
          type="button"
          onClick={loadFirs}
          className="px-4 py-2 rounded-lg bg-cyan-500 text-slate-950 text-xs font-semibold hover:bg-cyan-400"
        >
          Filter
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {loading ? (
          Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-36 rounded-xl bg-[#0B1220] border border-slate-800 animate-pulse" />
          ))
        ) : (
          firs.map((f) => (
            <div
              key={f.id}
              className="p-5 rounded-xl bg-[#0B1220] border border-slate-800/80 flex flex-col justify-between gap-4"
            >
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <span className="font-mono text-sm font-semibold text-emerald-400 flex items-center gap-1.5">
                    <FileText className="h-4 w-4" />
                    {f.fir_number}
                  </span>
                  <span className="font-mono text-xs text-slate-400">{f.incident_date}</span>
                </div>
                <p className="text-sm font-medium text-white">{f.crime_category}</p>
                <p className="text-xs text-slate-400 mt-1 line-clamp-2">{f.crime_description}</p>
              </div>

              <div className="pt-3 border-t border-slate-800/70 flex items-center justify-between text-xs">
                <span className="font-mono text-slate-400 tabular-nums">
                  {f.evidence_count ?? 0} exhibits · {f.entity_count ?? 0} entities
                </span>
                <button
                  type="button"
                  disabled={downloadingId === f.id}
                  onClick={() => handleDownload(f)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500 text-slate-950 font-semibold hover:bg-emerald-400 disabled:opacity-50"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>{downloadingId === f.id ? 'Generating...' : 'Download PDF'}</span>
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
