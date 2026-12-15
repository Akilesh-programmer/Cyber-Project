import { useEffect, useState } from 'react';
import { Search, Plus, Eye, Archive, Trash2 } from 'lucide-react';
import { apiFetch } from '../api/client';
import { CRIME_CATEGORIES, type AuthUser, type FirRecord, type PageId } from '../types';

interface FirListPageProps {
  user: AuthUser;
  onNavigate: (page: PageId, firId?: number) => void;
}

export function FirListPage({ user, onNavigate }: FirListPageProps) {
  const [firs, setFirs] = useState<FirRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [q, setQ] = useState('');
  const [category, setCategory] = useState('');
  const [status, setStatus] = useState('');
  const [priority, setPriority] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const loadFirs = () => {
    setLoading(true);
    setError('');
    const params = new URLSearchParams();
    if (q.trim()) params.set('q', q.trim());
    if (category) params.set('category', category);
    if (status) params.set('status', status);
    if (priority) params.set('priority', priority);
    if (dateFrom) params.set('date_from', dateFrom);
    if (dateTo) params.set('date_to', dateTo);

    apiFetch<{ firs: FirRecord[] }>(`/api/firs?${params.toString()}`)
      .then((res) => setFirs(res.firs))
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load FIRs'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadFirs();
  }, [category, status, priority, dateFrom, dateTo]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    loadFirs();
  };

  const handleArchive = async (fir: FirRecord) => {
    try {
      await apiFetch(`/api/firs/${fir.id}/archive`, { method: 'POST' });
      loadFirs();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to archive FIR');
    }
  };

  const handleDelete = async (fir: FirRecord) => {
    try {
      await apiFetch(`/api/firs/${fir.id}`, { method: 'DELETE' });
      loadFirs();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete FIR');
    }
  };

  const canCreate = user.role === 'ADMINISTRATOR' || user.role === 'INVESTIGATION_OFFICER';
  const canArchive = user.role === 'ADMINISTRATOR' || user.role === 'SUPERVISOR';
  const canDelete = user.role === 'ADMINISTRATOR';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-semibold text-white">FIR Management Registry</h2>
          <p className="text-sm text-slate-400">
            Search, filter, and inspect First Information Reports across cybercrime units
          </p>
        </div>
        {canCreate && (
          <button
            type="button"
            onClick={() => onNavigate('fir-create')}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-500 text-slate-950 text-xs font-semibold hover:bg-emerald-400 transition-colors"
          >
            <Plus className="h-4 w-4" />
            <span>Register New FIR</span>
          </button>
        )}
      </div>

      {/* Search & Multi-Field Filter Bar */}
      <form
        onSubmit={handleSearchSubmit}
        className="p-4 rounded-xl bg-[#0B1220] border border-slate-800/80 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3"
      >
        <div className="lg:col-span-2 relative">
          <Search className="h-4 w-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search FIR number, victim, officer, description..."
            className="w-full pl-9 pr-3 py-2 rounded-lg bg-[#060B14] border border-slate-700/80 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
          />
        </div>

        <select
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          className="px-3 py-2 rounded-lg bg-[#060B14] border border-slate-700/80 text-xs text-slate-200 focus:outline-none focus:border-emerald-500"
        >
          <option value="">All Crime Categories</option>
          {CRIME_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>

        <select
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          className="px-3 py-2 rounded-lg bg-[#060B14] border border-slate-700/80 text-xs text-slate-200 focus:outline-none focus:border-emerald-500"
        >
          <option value="">All Statuses</option>
          <option value="OPEN">OPEN</option>
          <option value="UNDER_INVESTIGATION">UNDER INVESTIGATION</option>
          <option value="EVIDENCE_ANALYSIS">EVIDENCE ANALYSIS</option>
          <option value="CHARGESHEET_FILED">CHARGESHEET FILED</option>
          <option value="CLOSED">CLOSED</option>
        </select>

        <select
          value={priority}
          onChange={(e) => setPriority(e.target.value)}
          className="px-3 py-2 rounded-lg bg-[#060B14] border border-slate-700/80 text-xs text-slate-200 focus:outline-none focus:border-emerald-500"
        >
          <option value="">All Priorities</option>
          <option value="CRITICAL">CRITICAL</option>
          <option value="HIGH">HIGH</option>
          <option value="MEDIUM">MEDIUM</option>
          <option value="LOW">LOW</option>
        </select>

        <div className="flex items-center gap-2">
          <button
            type="submit"
            className="flex-1 px-3 py-2 rounded-lg bg-cyan-500 text-slate-950 text-xs font-semibold hover:bg-cyan-400 transition-colors"
          >
            Apply
          </button>
          <button
            type="button"
            onClick={() => {
              setQ('');
              setCategory('');
              setStatus('');
              setPriority('');
              setDateFrom('');
              setDateTo('');
              setTimeout(loadFirs, 0);
            }}
            className="px-3 py-2 rounded-lg bg-slate-800 text-slate-300 text-xs hover:bg-slate-700"
          >
            Reset
          </button>
        </div>

        <div className="sm:col-span-2 lg:col-span-6 flex flex-wrap items-center gap-3 pt-1 text-xs text-slate-400">
          <span>Incident Date Range:</span>
          <input
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className="px-2.5 py-1 rounded bg-[#060B14] border border-slate-700/80 text-slate-200"
          />
          <span>to</span>
          <input
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            className="px-2.5 py-1 rounded bg-[#060B14] border border-slate-700/80 text-slate-200"
          />
          <span className="ml-auto font-mono tabular-nums text-slate-400">
            Showing {firs.length} records
          </span>
        </div>
      </form>

      {error && (
        <div className="p-4 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-200">
          {error}
        </div>
      )}

      {/* Data Table */}
      <div className="rounded-xl bg-[#0B1220] border border-slate-800/80 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[#080E1A] border-b border-slate-800 text-slate-400">
                <th className="py-3 px-4 font-medium">FIR No.</th>
                <th className="py-3 px-4 font-medium">Category</th>
                <th className="py-3 px-4 font-medium">Location</th>
                <th className="py-3 px-4 font-medium">Officer</th>
                <th className="py-3 px-4 font-medium">Priority</th>
                <th className="py-3 px-4 font-medium">Status</th>
                <th className="py-3 px-4 font-medium text-right">Evidence / Links</th>
                <th className="py-3 px-4 font-medium text-right">Date</th>
                <th className="py-3 px-4 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {loading ? (
                Array.from({ length: 6 }).map((_, idx) => (
                  <tr key={idx}>
                    <td colSpan={9} className="py-3 px-4">
                      <div className="h-5 bg-slate-800/50 rounded animate-pulse" />
                    </td>
                  </tr>
                ))
              ) : firs.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-10 text-center text-slate-400">
                    No FIR records match the selected filters.
                  </td>
                </tr>
              ) : (
                firs.map((f) => (
                  <tr key={f.id} className="hover:bg-slate-800/35 transition-colors">
                    <td className="py-3 px-4 font-mono font-semibold text-emerald-400 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onNavigate('fir-detail', f.id)}
                        className="hover:underline"
                      >
                        {f.fir_number}
                      </button>
                    </td>
                    <td className="py-3 px-4 text-slate-200">{f.crime_category}</td>
                    <td className="py-3 px-4 text-slate-400 max-w-[190px] truncate">
                      {f.incident_location}
                    </td>
                    <td className="py-3 px-4 text-slate-300 max-w-[180px] truncate">
                      {f.investigation_officer}
                    </td>
                    <td className="py-3 px-4 font-medium whitespace-nowrap">
                      <span
                        className={
                          f.priority === 'CRITICAL'
                            ? 'text-red-400'
                            : f.priority === 'HIGH'
                              ? 'text-amber-400'
                              : f.priority === 'MEDIUM'
                                ? 'text-cyan-400'
                                : 'text-slate-400'
                        }
                      >
                        {f.priority}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-slate-300 whitespace-nowrap">
                      {f.status.replace(/_/g, ' ')}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-400 whitespace-nowrap">
                      {f.evidence_count ?? 0} ev · {f.match_count ?? 0} links
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-400 whitespace-nowrap">
                      {f.incident_date}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onNavigate('fir-detail', f.id)}
                          title="View FIR Dossier"
                          className="p-1.5 rounded bg-slate-800/80 text-slate-200 hover:bg-slate-700"
                        >
                          <Eye className="h-3.5 w-3.5" />
                        </button>
                        {canArchive && (
                          <button
                            type="button"
                            onClick={() => handleArchive(f)}
                            title="Archive FIR"
                            className="p-1.5 rounded bg-slate-800/80 text-amber-300 hover:bg-slate-700"
                          >
                            <Archive className="h-3.5 w-3.5" />
                          </button>
                        )}
                        {canDelete && (
                          <button
                            type="button"
                            onClick={() => handleDelete(f)}
                            title="Delete FIR"
                            className="p-1.5 rounded bg-slate-800/80 text-red-400 hover:bg-slate-700"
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
