import { useEffect, useState } from 'react';
import { Search } from 'lucide-react';
import { apiFetch } from '../api/client';
import type { AuditLogRecord } from '../types';

const ACTION_TYPES = [
  '',
  'USER_LOGIN',
  'USER_LOGOUT',
  'LOGIN_FAILED',
  'FIR_CREATED',
  'FIR_UPDATED',
  'FIR_ARCHIVED',
  'FIR_DELETED',
  'EVIDENCE_UPLOADED',
  'EVIDENCE_VERIFIED',
  'EVIDENCE_DOWNLOADED',
  'ENTITY_EXTRACTED',
  'ALERT_REVIEWED',
  'AI_RAG_QUERY',
  'REPORT_GENERATED',
];

export function AuditLogsPage() {
  const [logs, setLogs] = useState<AuditLogRecord[]>([]);
  const [actionFilter, setActionFilter] = useState('');
  const [q, setQ] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadLogs = () => {
    setLoading(true);
    setError('');
    const params = new URLSearchParams();
    if (actionFilter) params.set('action', actionFilter);
    if (q.trim()) params.set('q', q.trim());

    apiFetch<{ logs: AuditLogRecord[] }>(`/api/audit-logs?${params.toString()}`)
      .then((res) => setLogs(res.logs))
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load audit logs'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadLogs();
  }, [actionFilter]);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-xl font-semibold text-white">
          Security & Investigation Audit Logs
        </h2>
        <p className="text-sm text-slate-400">
          Immutable operational trail of logins, FIR mutations, evidence verifications, alert dispositions, and report exports
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[240px]">
          <Search className="h-4 w-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && loadLogs()}
            placeholder="Search user email, resource ID, or event details..."
            className="w-full pl-9 pr-3 py-2 rounded-lg bg-[#0B1220] border border-slate-800 text-xs text-slate-100"
          />
        </div>
        <select
          value={actionFilter}
          onChange={(e) => setActionFilter(e.target.value)}
          className="px-3 py-2 rounded-lg bg-[#0B1220] border border-slate-800 text-xs text-slate-200"
        >
          <option value="">All Action Types</option>
          {ACTION_TYPES.filter(Boolean).map((act) => (
            <option key={act} value={act}>
              {act}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={loadLogs}
          className="px-4 py-2 rounded-lg bg-cyan-500 text-slate-950 text-xs font-semibold hover:bg-cyan-400"
        >
          Filter
        </button>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-200">
          {error}
        </div>
      )}

      <div className="rounded-xl bg-[#0B1220] border border-slate-800/80 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[#080E1A] border-b border-slate-800 text-slate-400">
                <th className="py-3 px-4 font-medium">Timestamp (UTC)</th>
                <th className="py-3 px-4 font-medium">Actor</th>
                <th className="py-3 px-4 font-medium">Role</th>
                <th className="py-3 px-4 font-medium">Action</th>
                <th className="py-3 px-4 font-medium">Resource</th>
                <th className="py-3 px-4 font-medium">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {loading ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-400">
                    Loading audit logs...
                  </td>
                </tr>
              ) : (
                logs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-800/35">
                    <td className="py-2.5 px-4 font-mono tabular-nums text-slate-400 whitespace-nowrap">
                      {log.created_at.slice(0, 19).replace('T', ' ')}
                    </td>
                    <td className="py-2.5 px-4 text-slate-200 whitespace-nowrap">
                      {log.user_email}
                    </td>
                    <td className="py-2.5 px-4 text-slate-400 whitespace-nowrap">
                      {log.user_role}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-cyan-400 whitespace-nowrap">
                      {log.action}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-emerald-400 whitespace-nowrap">
                      {log.resource_type}:{log.resource_id}
                    </td>
                    <td className="py-2.5 px-4 text-slate-300 max-w-md">{log.details}</td>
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
