import { useEffect, useState } from 'react';
import { Search, Info } from 'lucide-react';
import { apiFetch } from '../api/client';
import { ENTITY_TYPE_LABELS, type CrossCaseMatch, type PageId } from '../types';

interface CrossCasePageProps {
  onNavigate: (page: PageId, firId?: number) => void;
}

export function CrossCasePage({ onNavigate }: CrossCasePageProps) {
  const [matches, setMatches] = useState<CrossCaseMatch[]>([]);
  const [entityType, setEntityType] = useState('');
  const [q, setQ] = useState('');
  const [loading, setLoading] = useState(true);

  const loadMatches = () => {
    setLoading(true);
    const params = new URLSearchParams();
    if (entityType) params.set('entity_type', entityType);
    if (q.trim()) params.set('q', q.trim());

    apiFetch<{ matches: CrossCaseMatch[] }>(`/api/matches?${params.toString()}`)
      .then((res) => setMatches(res.matches))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadMatches();
  }, [entityType]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-semibold text-white">
            Cross-Case Link Analysis
          </h2>
          <p className="text-sm text-slate-400">
            Exact normalized identifier matches linking distinct cybercrime FIRs across jurisdictions
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('graph')}
          className="px-4 py-2 rounded-lg bg-cyan-500 text-slate-950 text-xs font-semibold hover:bg-cyan-400"
        >
          Visualize in Relationship Graph
        </button>
      </div>

      <div className="p-4 rounded-xl bg-[#0B1220] border border-slate-800/80 flex items-start gap-3 text-xs text-slate-300 leading-relaxed">
        <Info className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
        <p>
          <strong>Investigative Lead Policy:</strong> A shared phone number, UPI ID, bank account,
          IMEI, or IP address is strictly an investigative lead requiring human analyst corroboration.
          It never automatically establishes criminal responsibility. Matching uses exact comparison on
          normalized values (no fuzzy heuristics).
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[240px]">
          <Search className="h-4 w-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && loadMatches()}
            placeholder="Search matched identifier or FIR number..."
            className="w-full pl-9 pr-3 py-2 rounded-lg bg-[#0B1220] border border-slate-800 text-xs text-slate-100"
          />
        </div>
        <select
          value={entityType}
          onChange={(e) => setEntityType(e.target.value)}
          className="px-3 py-2 rounded-lg bg-[#0B1220] border border-slate-800 text-xs text-slate-200"
        >
          <option value="">All Entity Types</option>
          {Object.entries(ENTITY_TYPE_LABELS).map(([k, label]) => (
            <option key={k} value={k}>
              {label}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={loadMatches}
          className="px-4 py-2 rounded-lg bg-emerald-500 text-slate-950 text-xs font-semibold hover:bg-emerald-400"
        >
          Apply
        </button>
      </div>

      <div className="rounded-xl bg-[#0B1220] border border-slate-800/80 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[#080E1A] border-b border-slate-800 text-slate-400">
                <th className="py-3 px-4 font-medium">Alert ID</th>
                <th className="py-3 px-4 font-medium">Entity Type</th>
                <th className="py-3 px-4 font-medium">Matched Identifier</th>
                <th className="py-3 px-4 font-medium">First FIR</th>
                <th className="py-3 px-4 font-medium">Related FIR</th>
                <th className="py-3 px-4 font-medium">Status</th>
                <th className="py-3 px-4 font-medium text-right">Confidence</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {loading ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-400">
                    Analyzing cross-case relationships...
                  </td>
                </tr>
              ) : (
                matches.map((m) => (
                  <tr key={m.id} className="hover:bg-slate-800/35">
                    <td className="py-3 px-4 font-mono text-cyan-400 whitespace-nowrap">
                      {m.alert_code || `M-${m.id}`}
                    </td>
                    <td className="py-3 px-4 text-slate-300 whitespace-nowrap">
                      {ENTITY_TYPE_LABELS[m.entity_type] || m.entity_type}
                    </td>
                    <td className="py-3 px-4 font-mono text-slate-100 max-w-[230px] truncate">
                      {m.normalized_value}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onNavigate('fir-detail', m.first_fir_id)}
                        className="font-mono text-emerald-400 hover:underline"
                      >
                        {m.first_fir_number}
                      </button>
                      <span className="text-slate-500 ml-1.5">{m.first_category}</span>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onNavigate('fir-detail', m.related_fir_id)}
                        className="font-mono text-emerald-400 hover:underline"
                      >
                        {m.related_fir_number}
                      </button>
                      <span className="text-slate-500 ml-1.5">{m.related_category}</span>
                    </td>
                    <td className="py-3 px-4 text-slate-300 whitespace-nowrap">
                      {(m.alert_status || 'NEW').replace(/_/g, ' ')}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-emerald-400 whitespace-nowrap">
                      {Math.round(m.confidence * 100)}%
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
