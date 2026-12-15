import { useEffect, useState } from 'react';
import { ShieldCheck, ShieldAlert, Search, Info } from 'lucide-react';
import { apiFetch } from '../api/client';
import type { EvidenceRecord } from '../types';

interface VerifyResponse {
  evidence_id: number;
  evidence_code: string;
  fir_number: string;
  status: 'VERIFIED' | 'TAMPERED';
  original_hash: string;
  current_hash: string;
  verified_at: string;
  forensic_note: string;
}

export function EvidenceVerifyPage() {
  const [evidence, setEvidence] = useState<EvidenceRecord[]>([]);
  const [q, setQ] = useState('');
  const [loading, setLoading] = useState(true);
  const [verifyingId, setVerifyingId] = useState<number | null>(null);
  const [lastVerification, setLastVerification] = useState<VerifyResponse | null>(null);
  const [error, setError] = useState('');

  const loadEvidence = () => {
    setLoading(true);
    const params = new URLSearchParams();
    if (q.trim()) params.set('q', q.trim());
    apiFetch<{ evidence: EvidenceRecord[] }>(`/api/evidence?${params.toString()}`)
      .then((res) => setEvidence(res.evidence))
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load evidence'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadEvidence();
  }, []);

  const handleVerify = async (ev: EvidenceRecord) => {
    setVerifyingId(ev.id);
    setError('');
    try {
      const res = await apiFetch<VerifyResponse>(`/api/evidence/${ev.id}/verify`, {
        method: 'POST',
      });
      setLastVerification(res);
      loadEvidence();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verification request failed.');
    } finally {
      setVerifyingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-xl font-semibold text-white">
          SHA-256 Evidence Integrity Verification
        </h2>
        <p className="text-sm text-slate-400">
          Recalculate live cryptographic SHA-256 digests from storage and compare against the original intake digest
        </p>
      </div>

      {/* Forensic Methodology Advisory */}
      <div className="p-4 rounded-xl bg-[#0B1220] border border-slate-800/80 flex items-start gap-3 text-xs text-slate-300 leading-relaxed">
        <Info className="h-4 w-4 text-cyan-400 shrink-0 mt-0.5" />
        <p>
          <strong>Forensic Scope Notice:</strong> A matching SHA-256 digest confirms cryptographic{' '}
          <em>content integrity relative to the stored original file digest</em> at the time of
          evidence intake. It does not independently certify external provenance or authenticity
          prior to acquisition. Every verification check is recorded in the audit log.
        </p>
      </div>

      {/* Verification Result Banner */}
      {lastVerification && (
        <div
          className={`p-5 rounded-xl border space-y-3 ${
            lastVerification.status === 'VERIFIED'
              ? 'bg-emerald-500/8 border-emerald-500/35'
              : 'bg-red-500/10 border-red-500/40'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              {lastVerification.status === 'VERIFIED' ? (
                <ShieldCheck className="h-5 w-5 text-emerald-400" />
              ) : (
                <ShieldAlert className="h-5 w-5 text-red-400" />
              )}
              <span
                className={`font-display text-base font-semibold ${
                  lastVerification.status === 'VERIFIED' ? 'text-emerald-300' : 'text-red-300'
                }`}
              >
                {lastVerification.status} — {lastVerification.evidence_code} ({lastVerification.fir_number})
              </span>
            </div>
            <span className="font-mono text-xs text-slate-400">
              Verified at {lastVerification.verified_at}
            </span>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 text-xs">
            <div className="p-3 rounded-lg bg-[#060B14] border border-slate-800">
              <p className="text-slate-400 mb-1">Original Stored SHA-256 Digest</p>
              <p className="font-mono text-slate-100 break-all">{lastVerification.original_hash}</p>
            </div>
            <div className="p-3 rounded-lg bg-[#060B14] border border-slate-800">
              <p className="text-slate-400 mb-1">Recalculated Current SHA-256 Digest</p>
              <p className="font-mono text-slate-100 break-all">{lastVerification.current_hash}</p>
            </div>
          </div>

          <p className="text-xs text-slate-300 leading-relaxed">{lastVerification.forensic_note}</p>
        </div>
      )}

      {error && (
        <div className="p-3.5 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-red-200">
          {error}
        </div>
      )}

      <div className="flex items-center gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="h-4 w-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && loadEvidence()}
            placeholder="Filter by exhibit code, FIR number, or SHA-256..."
            className="w-full pl-9 pr-3 py-2 rounded-lg bg-[#0B1220] border border-slate-800 text-xs text-slate-100"
          />
        </div>
        <button
          type="button"
          onClick={loadEvidence}
          className="px-4 py-2 rounded-lg bg-cyan-500 text-slate-950 text-xs font-semibold hover:bg-cyan-400"
        >
          Search
        </button>
      </div>

      <div className="rounded-xl bg-[#0B1220] border border-slate-800/80 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[#080E1A] border-b border-slate-800 text-slate-400">
                <th className="py-3 px-4 font-medium">Exhibit</th>
                <th className="py-3 px-4 font-medium">FIR</th>
                <th className="py-3 px-4 font-medium">Filename</th>
                <th className="py-3 px-4 font-medium">Stored SHA-256</th>
                <th className="py-3 px-4 font-medium">Last Result</th>
                <th className="py-3 px-4 font-medium text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {loading ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-400">
                    Loading evidence inventory...
                  </td>
                </tr>
              ) : (
                evidence.map((ev) => (
                  <tr key={ev.id} className="hover:bg-slate-800/35">
                    <td className="py-3 px-4 font-mono font-semibold text-cyan-400 whitespace-nowrap">
                      {ev.evidence_code}
                    </td>
                    <td className="py-3 px-4 font-mono text-emerald-400 whitespace-nowrap">
                      {ev.fir_number}
                    </td>
                    <td className="py-3 px-4 text-slate-200 max-w-[200px] truncate">
                      {ev.original_filename}
                    </td>
                    <td className="py-3 px-4 font-mono text-slate-400 whitespace-nowrap">
                      {ev.sha256_hash.slice(0, 24)}…
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      {ev.last_verify_result === 'VERIFIED' ? (
                        <span className="text-emerald-400 font-medium">VERIFIED</span>
                      ) : ev.last_verify_result === 'TAMPERED' ? (
                        <span className="text-red-400 font-medium">TAMPERED</span>
                      ) : (
                        <span className="text-slate-500">Not Checked</span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        disabled={verifyingId === ev.id}
                        onClick={() => handleVerify(ev)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500 text-slate-950 font-semibold hover:bg-emerald-400 disabled:opacity-50"
                      >
                        <ShieldCheck className="h-3.5 w-3.5" />
                        <span>{verifyingId === ev.id ? 'Checking...' : 'Verify Integrity'}</span>
                      </button>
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
