import { useEffect, useState } from 'react';
import { CheckCircle2, AlertCircle } from 'lucide-react';
import { apiFetch } from '../api/client';
import { ENTITY_TYPE_LABELS, type AlertRecord, type PageId } from '../types';

interface AlertsPageProps {
  onNavigate: (page: PageId, firId?: number) => void;
}

const STATUS_TABS = [
  { id: '', label: 'All Alerts' },
  { id: 'NEW', label: 'New' },
  { id: 'REVIEWING', label: 'Reviewing' },
  { id: 'CONFIRMED_LINK', label: 'Confirmed Link' },
  { id: 'DISMISSED', label: 'Dismissed' },
];

export function AlertsPage({ onNavigate }: AlertsPageProps) {
  const [alerts, setAlerts] = useState<AlertRecord[]>([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [reviewingAlert, setReviewingAlert] = useState<AlertRecord | null>(null);
  const [nextStatus, setNextStatus] = useState<AlertRecord['status']>('REVIEWING');
  const [reviewNotes, setReviewNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const loadAlerts = () => {
    setLoading(true);
    const params = new URLSearchParams();
    if (statusFilter) params.set('status', statusFilter);

    apiFetch<{ alerts: AlertRecord[] }>(`/api/alerts?${params.toString()}`)
      .then((res) => setAlerts(res.alerts))
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load alerts'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadAlerts();
  }, [statusFilter]);

  const openReview = (alert: AlertRecord) => {
    setReviewingAlert(alert);
    setNextStatus(alert.status);
    setReviewNotes(alert.review_notes || '');
    setNotice('');
    setError('');
  };

  const handleSaveReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewingAlert) return;
    setSaving(true);
    try {
      await apiFetch(`/api/alerts/${reviewingAlert.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus, review_notes: reviewNotes }),
      });
      setNotice(`Alert ${reviewingAlert.alert_code} updated to ${nextStatus.replace('_', ' ')}.`);
      setReviewingAlert(null);
      loadAlerts();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save review');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-xl font-semibold text-white">Investigation Alerts Queue</h2>
        <p className="text-sm text-slate-400">
          Manually review automated cross-case entity alerts and record analyst disposition notes
        </p>
      </div>

      {/* Segmented Status Tabs */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-[#0B1220] border border-slate-800 rounded-lg w-fit">
        {STATUS_TABS.map((tab) => (
          <button
            key={tab.id || 'ALL'}
            type="button"
            onClick={() => setStatusFilter(tab.id)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              statusFilter === tab.id
                ? 'bg-emerald-500 text-slate-950'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            {tab.label}
          </button>
        ))}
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

      {/* Review Disposition Form */}
      {reviewingAlert && (
        <form
          onSubmit={handleSaveReview}
          className="p-5 rounded-xl bg-[#0B1220] border border-cyan-500/40 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-display text-sm font-semibold text-white">
              Review Disposition — {reviewingAlert.alert_code} ({reviewingAlert.first_fir_number} ↔{' '}
              {reviewingAlert.related_fir_number})
            </h3>
            <span className="font-mono text-xs text-cyan-400">
              {reviewingAlert.entity_type}: {reviewingAlert.matched_entity}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs text-slate-400 mb-1.5">Alert Status</label>
              <select
                value={nextStatus}
                onChange={(e) => setNextStatus(e.target.value as AlertRecord['status'])}
                className="w-full px-3 py-2 rounded-lg bg-[#060B14] border border-slate-700 text-xs text-slate-100"
              >
                <option value="NEW">NEW</option>
                <option value="REVIEWING">REVIEWING</option>
                <option value="CONFIRMED_LINK">CONFIRMED LINK</option>
                <option value="DISMISSED">DISMISSED</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs text-slate-400 mb-1.5">Analyst Review Notes</label>
              <input
                type="text"
                value={reviewNotes}
                onChange={(e) => setReviewNotes(e.target.value)}
                placeholder="Document corroboration findings or dismissal rationale..."
                className="w-full px-3 py-2 rounded-lg bg-[#060B14] border border-slate-700 text-xs text-slate-100"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setReviewingAlert(null)}
              className="px-3 py-1.5 rounded-lg bg-slate-800 text-xs text-slate-300"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-1.5 rounded-lg bg-emerald-500 text-slate-950 text-xs font-semibold hover:bg-emerald-400"
            >
              {saving ? 'Saving...' : 'Record Disposition'}
            </button>
          </div>
        </form>
      )}

      {/* Alerts Table */}
      <div className="rounded-xl bg-[#0B1220] border border-slate-800/80 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[#080E1A] border-b border-slate-800 text-slate-400">
                <th className="py-3 px-4 font-medium">Alert ID</th>
                <th className="py-3 px-4 font-medium">Entity Type</th>
                <th className="py-3 px-4 font-medium">Matched Entity</th>
                <th className="py-3 px-4 font-medium">Connected FIRs</th>
                <th className="py-3 px-4 font-medium">Status</th>
                <th className="py-3 px-4 font-medium">Reviewer / Notes</th>
                <th className="py-3 px-4 font-medium text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {loading ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-400">
                    Loading investigation alerts...
                  </td>
                </tr>
              ) : (
                alerts.map((a) => (
                  <tr key={a.id} className="hover:bg-slate-800/35">
                    <td className="py-3 px-4 font-mono font-semibold text-cyan-400 whitespace-nowrap">
                      {a.alert_code}
                    </td>
                    <td className="py-3 px-4 text-slate-300 whitespace-nowrap">
                      {ENTITY_TYPE_LABELS[a.entity_type] || a.entity_type}
                    </td>
                    <td className="py-3 px-4 font-mono text-slate-100 max-w-[200px] truncate">
                      {a.matched_entity}
                    </td>
                    <td className="py-3 px-4 font-mono whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => a.first_fir_id && onNavigate('fir-detail', a.first_fir_id)}
                        className="text-emerald-400 hover:underline"
                      >
                        {a.first_fir_number}
                      </button>
                      <span className="text-slate-500 mx-1.5">↔</span>
                      <button
                        type="button"
                        onClick={() => a.related_fir_id && onNavigate('fir-detail', a.related_fir_id)}
                        className="text-emerald-400 hover:underline"
                      >
                        {a.related_fir_number}
                      </button>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap font-medium">
                      <span
                        className={
                          a.status === 'CONFIRMED_LINK'
                            ? 'text-emerald-400'
                            : a.status === 'NEW'
                              ? 'text-amber-400'
                              : a.status === 'REVIEWING'
                                ? 'text-cyan-400'
                                : 'text-slate-500'
                        }
                      >
                        {a.status.replace('_', ' ')}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-slate-400 max-w-[240px] truncate">
                      {a.reviewed_by ? `${a.reviewed_by}: ${a.review_notes || 'Reviewed'}` : 'Awaiting analyst review'}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => openReview(a)}
                        className="px-3 py-1.5 rounded-lg bg-slate-800 text-slate-200 hover:bg-slate-700 font-medium"
                      >
                        Review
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
