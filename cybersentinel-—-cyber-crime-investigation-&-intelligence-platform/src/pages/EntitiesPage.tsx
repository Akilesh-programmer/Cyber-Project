import { useEffect, useState } from 'react';
import { Search } from 'lucide-react';
import { apiFetch } from '../api/client';
import { ENTITY_TYPE_LABELS, type EntityRecord, type PageId } from '../types';

interface EntitiesPageProps {
  onNavigate: (page: PageId, firId?: number) => void;
}

export function EntitiesPage({ onNavigate }: EntitiesPageProps) {
  const [entities, setEntities] = useState<EntityRecord[]>([]);
  const [summary, setSummary] = useState<{ entity_type: string; count: number; unique_count: number }[]>([]);
  const [entityType, setEntityType] = useState('');
  const [stage, setStage] = useState('');
  const [q, setQ] = useState('');
  const [loading, setLoading] = useState(true);

  const loadEntities = () => {
    setLoading(true);
    const params = new URLSearchParams();
    if (entityType) params.set('entity_type', entityType);
    if (stage) params.set('stage', stage);
    if (q.trim()) params.set('q', q.trim());

    apiFetch<{
      entities: EntityRecord[];
      summary: { entity_type: string; count: number; unique_count: number }[];
    }>(`/api/entities?${params.toString()}`)
      .then((res) => {
        setEntities(res.entities);
        setSummary(res.summary);
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadEntities();
  }, [entityType, stage]);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-xl font-semibold text-white">
          Hybrid Entity Extraction Results
        </h2>
        <p className="text-sm text-slate-400">
          Validated and normalized indicators across Stage 1 Regex and Stage 2 Gemini NER (9 forensic entity classes)
        </p>
      </div>

      {/* 9-Type Summary Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 xl:grid-cols-9 gap-3">
        {Object.keys(ENTITY_TYPE_LABELS).map((type) => {
          const item = summary.find((s) => s.entity_type === type);
          const active = entityType === type;
          return (
            <button
              key={type}
              type="button"
              onClick={() => setEntityType(active ? '' : type)}
              className={`text-left p-3 rounded-xl border transition-colors ${
                active
                  ? 'bg-emerald-500/12 border-emerald-500/40'
                  : 'bg-[#0B1220] border-slate-800/80 hover:border-slate-700'
              }`}
            >
              <p className="text-[11px] text-slate-400 truncate">{ENTITY_TYPE_LABELS[type]}</p>
              <p className="font-mono text-lg font-semibold text-white tabular-nums mt-1">
                {item?.count ?? 0}
              </p>
              <p className="font-mono text-[10px] text-cyan-400 tabular-nums">
                {item?.unique_count ?? 0} unique
              </p>
            </button>
          );
        })}
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[240px]">
          <Search className="h-4 w-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && loadEntities()}
            placeholder="Search normalized value, original artifact, or FIR number..."
            className="w-full pl-9 pr-3 py-2 rounded-lg bg-[#0B1220] border border-slate-800 text-xs text-slate-100"
          />
        </div>
        <select
          value={stage}
          onChange={(e) => setStage(e.target.value)}
          className="px-3 py-2 rounded-lg bg-[#0B1220] border border-slate-800 text-xs text-slate-200"
        >
          <option value="">All Extraction Stages</option>
          <option value="HYBRID_MERGED">HYBRID MERGED</option>
          <option value="REGEX">REGEX (Stage 1)</option>
          <option value="GEMINI_NER">GEMINI NER (Stage 2)</option>
        </select>
        <button
          type="button"
          onClick={loadEntities}
          className="px-4 py-2 rounded-lg bg-cyan-500 text-slate-950 text-xs font-semibold hover:bg-cyan-400"
        >
          Search
        </button>
      </div>

      {/* Entities Table */}
      <div className="rounded-xl bg-[#0B1220] border border-slate-800/80 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[#080E1A] border-b border-slate-800 text-slate-400">
                <th className="py-3 px-4 font-medium">Entity Type</th>
                <th className="py-3 px-4 font-medium">Normalized Value</th>
                <th className="py-3 px-4 font-medium">Original Value</th>
                <th className="py-3 px-4 font-medium">FIR</th>
                <th className="py-3 px-4 font-medium">Source Evidence</th>
                <th className="py-3 px-4 font-medium">Stage</th>
                <th className="py-3 px-4 font-medium text-right">Confidence</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {loading ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-400">
                    Loading extracted entities...
                  </td>
                </tr>
              ) : entities.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-400">
                    No entities match the selected filter.
                  </td>
                </tr>
              ) : (
                entities.map((ent) => (
                  <tr key={ent.id} className="hover:bg-slate-800/35">
                    <td className="py-2.5 px-4 text-slate-300 whitespace-nowrap">
                      {ENTITY_TYPE_LABELS[ent.entity_type] || ent.entity_type}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-emerald-300 max-w-[240px] truncate">
                      {ent.normalized_value}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-slate-400 max-w-[200px] truncate">
                      {ent.original_value}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-cyan-400 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onNavigate('fir-detail', ent.fir_id)}
                        className="hover:underline"
                      >
                        {ent.fir_number}
                      </button>
                    </td>
                    <td className="py-2.5 px-4 text-slate-400 whitespace-nowrap">
                      {ent.evidence_code || 'FIR Narrative'}
                    </td>
                    <td className="py-2.5 px-4 text-slate-300 whitespace-nowrap">
                      {ent.extraction_stage}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-emerald-400 whitespace-nowrap">
                      {Math.round(ent.confidence * 100)}%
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
