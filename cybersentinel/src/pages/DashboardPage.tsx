import { useEffect, useState } from 'react';
import { ArrowRight, RefreshCw } from 'lucide-react';
import { apiFetch } from '../api/client';
import type { DashboardData, PageId } from '../types';

interface DashboardPageProps {
  onNavigate: (page: PageId, firId?: number) => void;
}

export function DashboardPage({ onNavigate }: DashboardPageProps) {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadDashboard = () => {
    setLoading(true);
    setError('');
    apiFetch<DashboardData>('/api/dashboard')
      .then(setData)
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load dashboard'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadDashboard();
  }, []);

  if (loading && !data) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-7 gap-4">
          {Array.from({ length: 7 }).map((_, i) => (
            <div key={i} className="h-24 rounded-xl bg-[#0B1220] border border-slate-800/80 animate-pulse" />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="h-72 rounded-xl bg-[#0B1220] border border-slate-800/80 animate-pulse" />
          <div className="h-72 rounded-xl bg-[#0B1220] border border-slate-800/80 animate-pulse" />
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="p-6 rounded-xl bg-[#0B1220] border border-red-500/30 text-sm text-red-200 flex items-center justify-between">
        <span>{error || 'Dashboard data unavailable.'}</span>
        <button
          type="button"
          onClick={loadDashboard}
          className="px-3 py-1.5 rounded-lg bg-slate-800 text-slate-200 hover:bg-slate-700 text-xs font-medium"
        >
          Retry
        </button>
      </div>
    );
  }

  const { metrics, categoryDist, statusDist, recentFirs, recentAlerts, recentActivity } = data;
  const maxCategoryCount = Math.max(1, ...categoryDist.map((c) => c.count));
  const totalStatusCount = Math.max(1, statusDist.reduce((acc, s) => acc + s.count, 0));

  const kpis = [
    { label: 'Total FIRs Registered', value: metrics.totalFirs, accent: 'text-white', onClick: () => onNavigate('firs') },
    { label: 'Evidence Files', value: metrics.totalEvidence, accent: 'text-cyan-400', onClick: () => onNavigate('evidence') },
    { label: 'Entities Extracted', value: metrics.totalEntities, accent: 'text-emerald-400', onClick: () => onNavigate('entities') },
    { label: 'Cross-Case Matches', value: metrics.totalMatches, accent: 'text-cyan-300', onClick: () => onNavigate('cross-case') },
    { label: 'Pending Alerts', value: metrics.pendingAlerts, accent: 'text-amber-400', onClick: () => onNavigate('alerts') },
    { label: 'Confirmed Links', value: metrics.confirmedLinks, accent: 'text-emerald-400', onClick: () => onNavigate('alerts') },
    { label: 'Dismissed Alerts', value: metrics.dismissedAlerts, accent: 'text-slate-400', onClick: () => onNavigate('alerts') },
  ];

  const statusColorBar: Record<string, string> = {
    OPEN: 'bg-cyan-400',
    UNDER_INVESTIGATION: 'bg-emerald-400',
    EVIDENCE_ANALYSIS: 'bg-amber-400',
    CHARGESHEET_FILED: 'bg-sky-400',
    CLOSED: 'bg-slate-500',
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-semibold text-white">
            Operational Intelligence Overview
          </h2>
          <p className="text-sm text-slate-400">
            Real-time metrics across FIR dossiers, digital evidence exhibits, and cross-case alerts
          </p>
        </div>
        <button
          type="button"
          onClick={loadDashboard}
          className="inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-[#0B1220] border border-slate-800 text-xs font-medium text-slate-300 hover:text-white hover:border-slate-700 transition-colors"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {/* 7 Core KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-7 gap-3">
        {kpis.map((kpi) => (
          <button
            key={kpi.label}
            type="button"
            onClick={kpi.onClick}
            className="text-left p-4 rounded-xl bg-[#0B1220] border border-slate-800/80 hover:border-slate-700 transition-colors"
          >
            <p className="text-xs text-slate-400 mb-2 truncate">{kpi.label}</p>
            <p className={`font-mono text-2xl font-semibold tabular-nums ${kpi.accent}`}>
              {kpi.value.toLocaleString()}
            </p>
          </button>
        ))}
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Crime Category Distribution */}
        <div className="lg:col-span-7 p-5 rounded-xl bg-[#0B1220] border border-slate-800/80">
          <div className="flex items-center justify-between mb-5">
            <h3 className="font-display text-sm font-semibold text-white">
              Crime Category Distribution
            </h3>
            <span className="text-xs text-slate-400 tabular-nums">
              {metrics.totalFirs} active cases
            </span>
          </div>
          <div className="space-y-3.5">
            {categoryDist.map((item) => {
              const pct = Math.round((item.count / maxCategoryCount) * 100);
              return (
                <div key={item.category} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-200 font-medium">{item.category}</span>
                    <span className="font-mono text-slate-400 tabular-nums">{item.count} FIRs</span>
                  </div>
                  <div className="h-2 rounded-full bg-[#060B14] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-cyan-400"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* FIR Status Breakdown */}
        <div className="lg:col-span-5 p-5 rounded-xl bg-[#0B1220] border border-slate-800/80 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-5">
              <h3 className="font-display text-sm font-semibold text-white">
                FIR Status Breakdown
              </h3>
              <span className="text-xs text-slate-400">Workflow stages</span>
            </div>

            {/* Stacked proportion bar */}
            <div className="h-3 w-full rounded-full overflow-hidden flex bg-[#060B14] mb-6">
              {statusDist.map((s) => (
                <div
                  key={s.status}
                  style={{ width: `${(s.count / totalStatusCount) * 100}%` }}
                  className={statusColorBar[s.status] || 'bg-slate-600'}
                  title={`${s.status}: ${s.count}`}
                />
              ))}
            </div>

            <div className="space-y-3">
              {statusDist.map((s) => {
                const pct = Math.round((s.count / totalStatusCount) * 100);
                return (
                  <div
                    key={s.status}
                    className="flex items-center justify-between py-1.5 border-b border-slate-800/60 last:border-0 text-xs"
                  >
                    <div className="flex items-center gap-2.5">
                      <span
                        className={`h-2.5 w-2.5 rounded-xs ${
                          statusColorBar[s.status] || 'bg-slate-500'
                        }`}
                      />
                      <span className="text-slate-200">{s.status.replace(/_/g, ' ')}</span>
                    </div>
                    <div className="font-mono tabular-nums text-slate-400">
                      {s.count} <span className="text-slate-500">({pct}%)</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="pt-4 mt-4 border-t border-slate-800/80 flex items-center justify-between text-xs">
            <span className="text-slate-400">Explore network links</span>
            <button
              type="button"
              onClick={() => onNavigate('graph')}
              className="inline-flex items-center gap-1.5 text-cyan-400 hover:text-cyan-300 font-medium"
            >
              <span>Open Relationship Graph</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Bottom Grid: Recent FIRs + Recent Alerts + Timeline */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Recent FIRs Table */}
        <div className="xl:col-span-7 p-5 rounded-xl bg-[#0B1220] border border-slate-800/80">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-display text-sm font-semibold text-white">Recent FIR Records</h3>
            <button
              type="button"
              onClick={() => onNavigate('firs')}
              className="text-xs font-medium text-emerald-400 hover:text-emerald-300"
            >
              View All FIRs
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400">
                  <th className="py-2.5 pr-3 font-medium">FIR No.</th>
                  <th className="py-2.5 pr-3 font-medium">Category</th>
                  <th className="py-2.5 pr-3 font-medium">Priority</th>
                  <th className="py-2.5 pr-3 font-medium">Status</th>
                  <th className="py-2.5 text-right font-medium">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {recentFirs.map((f) => (
                  <tr
                    key={f.id}
                    onClick={() => onNavigate('fir-detail', f.id)}
                    className="hover:bg-slate-800/40 cursor-pointer transition-colors"
                  >
                    <td className="py-2.5 pr-3 font-mono font-medium text-emerald-400 whitespace-nowrap">
                      {f.fir_number}
                    </td>
                    <td className="py-2.5 pr-3 text-slate-200 max-w-[180px] truncate">
                      {f.crime_category}
                    </td>
                    <td className="py-2.5 pr-3 text-slate-300 whitespace-nowrap">{f.priority}</td>
                    <td className="py-2.5 pr-3 text-slate-400 whitespace-nowrap">
                      {f.status.replace(/_/g, ' ')}
                    </td>
                    <td className="py-2.5 text-right font-mono text-slate-400 tabular-nums whitespace-nowrap">
                      {f.incident_date}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Recent Alerts & Activity Timeline */}
        <div className="xl:col-span-5 space-y-6">
          <div className="p-5 rounded-xl bg-[#0B1220] border border-slate-800/80">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-display text-sm font-semibold text-white">
                Recent Cross-Case Alerts
              </h3>
              <button
                type="button"
                onClick={() => onNavigate('alerts')}
                className="text-xs font-medium text-cyan-400 hover:text-cyan-300"
              >
                Review Queue
              </button>
            </div>
            <div className="space-y-3">
              {recentAlerts.map((a) => (
                <div
                  key={a.id}
                  onClick={() => onNavigate('alerts')}
                  className="py-2 border-b border-slate-800/60 last:border-0 cursor-pointer hover:bg-slate-800/30 rounded px-2 -mx-2 transition-colors"
                >
                  <div className="flex items-center justify-between text-xs mb-1">
                    <span className="font-mono font-medium text-slate-200">
                      {a.alert_code} · {a.first_fir_number} ↔ {a.related_fir_number}
                    </span>
                    <span
                      className={`font-medium ${
                        a.status === 'CONFIRMED_LINK'
                          ? 'text-emerald-400'
                          : a.status === 'NEW'
                            ? 'text-amber-400'
                            : a.status === 'REVIEWING'
                              ? 'text-cyan-400'
                              : 'text-slate-500'
                      }`}
                    >
                      {a.status.replace('_', ' ')}
                    </span>
                  </div>
                  <p className="text-xs text-slate-400 font-mono truncate">
                    {a.entity_type}: {a.matched_entity}
                  </p>
                </div>
              ))}
            </div>
          </div>

          <div className="p-5 rounded-xl bg-[#0B1220] border border-slate-800/80">
            <h3 className="font-display text-sm font-semibold text-white mb-4">
              Investigation Activity Timeline
            </h3>
            <div className="space-y-3 max-h-60 overflow-y-auto pr-1">
              {recentActivity.map((act) => (
                <div
                  key={act.id}
                  className="text-xs pb-2.5 border-b border-slate-800/60 last:border-0"
                >
                  <div className="flex items-center justify-between text-slate-400 mb-0.5">
                    <span className="font-medium text-slate-200">{act.action.replace(/_/g, ' ')}</span>
                    <span className="font-mono tabular-nums">
                      {act.created_at.slice(0, 16).replace('T', ' ')}
                    </span>
                  </div>
                  <p className="text-slate-400 leading-relaxed">{act.details}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
