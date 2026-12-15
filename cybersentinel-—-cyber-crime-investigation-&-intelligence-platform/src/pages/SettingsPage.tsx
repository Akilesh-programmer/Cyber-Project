import { useEffect, useState, type FormEvent } from 'react';
import { CheckCircle2, AlertCircle } from 'lucide-react';
import { apiFetch } from '../api/client';
import type { AuthUser } from '../types';

interface SettingsPageProps {
  user: AuthUser;
}

interface SettingsResponse {
  settings: Record<string, string>;
  integrations: {
    databaseEngine: string;
    geminiConfigured: boolean;
    geminiModel: string;
    ocrEngine: string;
    pdfEngine: string;
    hashAlgorithm: string;
  };
}

export function SettingsPage({ user }: SettingsPageProps) {
  const [data, setData] = useState<SettingsResponse | null>(null);
  const [maxUploadMb, setMaxUploadMb] = useState('10');
  const [exactMatching, setExactMatching] = useState('true');
  const [retentionDays, setRetentionDays] = useState('365');
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    apiFetch<SettingsResponse>('/api/settings')
      .then((res) => {
        setData(res);
        setMaxUploadMb(res.settings.max_upload_mb || '10');
        setExactMatching(res.settings.exact_matching_only || 'true');
        setRetentionDays(res.settings.retention_days || '365');
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load settings'));
  }, []);

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setNotice('');
    setError('');
    try {
      await apiFetch('/api/settings', {
        method: 'PUT',
        body: JSON.stringify({
          max_upload_mb: maxUploadMb,
          exact_matching_only: exactMatching,
          retention_days: retentionDays,
        }),
      });
      setNotice('Platform configuration saved and logged.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save configuration.');
    } finally {
      setSaving(false);
    }
  };

  const isAdmin = user.role === 'ADMINISTRATOR';

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h2 className="font-display text-xl font-semibold text-white">
          Platform Settings & Integration Diagnostics
        </h2>
        <p className="text-sm text-slate-400">
          Active session context, verified forensic engine bindings, and operational thresholds
        </p>
      </div>

      {notice && (
        <div className="flex items-center gap-2 p-3.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-200">
          <CheckCircle2 className="h-4 w-4 text-emerald-400" />
          <span>{notice}</span>
        </div>
      )}

      {error && (
        <div className="flex items-center gap-2 p-3.5 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-red-200">
          <AlertCircle className="h-4 w-4 text-red-400" />
          <span>{error}</span>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="p-5 rounded-xl bg-[#0B1220] border border-slate-800/80 space-y-3 text-xs">
          <h3 className="font-display text-sm font-semibold text-white">Active Investigator Profile</h3>
          <div className="flex justify-between py-1.5 border-b border-slate-800/60">
            <span className="text-slate-400">Name</span>
            <span className="text-slate-100 font-medium">{user.full_name}</span>
          </div>
          <div className="flex justify-between py-1.5 border-b border-slate-800/60">
            <span className="text-slate-400">Email</span>
            <span className="text-slate-200">{user.email}</span>
          </div>
          <div className="flex justify-between py-1.5 border-b border-slate-800/60">
            <span className="text-slate-400">Badge ID</span>
            <span className="font-mono text-cyan-400">{user.badge_number}</span>
          </div>
          <div className="flex justify-between py-1.5">
            <span className="text-slate-400">Assigned Role</span>
            <span className="font-mono text-emerald-400">{user.role}</span>
          </div>
        </div>

        <div className="p-5 rounded-xl bg-[#0B1220] border border-slate-800/80 space-y-3 text-xs">
          <h3 className="font-display text-sm font-semibold text-white">
            Runtime & Forensic Integrations
          </h3>
          {data ? (
            <>
              <div className="flex justify-between py-1.5 border-b border-slate-800/60">
                <span className="text-slate-400">Database Engine</span>
                <span className="text-slate-200">{data.integrations.databaseEngine}</span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-slate-800/60">
                <span className="text-slate-400">Gemini API ({data.integrations.geminiModel})</span>
                <span
                  className={
                    data.integrations.geminiConfigured
                      ? 'text-emerald-400 font-medium'
                      : 'text-amber-400 font-medium'
                  }
                >
                  {data.integrations.geminiConfigured
                    ? 'Connected (Server Env)'
                    : 'Not Configured in Secrets'}
                </span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-slate-800/60">
                <span className="text-slate-400">Image OCR Engine</span>
                <span className="text-slate-200">{data.integrations.ocrEngine}</span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-slate-800/60">
                <span className="text-slate-400">PDF Extraction & Reports</span>
                <span className="text-slate-200">{data.integrations.pdfEngine}</span>
              </div>
              <div className="flex justify-between py-1.5">
                <span className="text-slate-400">Integrity Digest</span>
                <span className="font-mono text-cyan-400">{data.integrations.hashAlgorithm}</span>
              </div>
            </>
          ) : (
            <p className="text-slate-500">Loading integration state...</p>
          )}
        </div>
      </div>

      <form
        onSubmit={handleSave}
        className="p-5 rounded-xl bg-[#0B1220] border border-slate-800/80 space-y-4"
      >
        <div className="flex items-center justify-between">
          <h3 className="font-display text-sm font-semibold text-white">
            Operational & Matching Policy
          </h3>
          {!isAdmin && (
            <span className="text-xs text-slate-400">Read-only (Administrator required to edit)</span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs text-slate-400 mb-1.5">Max Evidence File Size (MB)</label>
            <input
              type="number"
              min={1}
              max={10}
              disabled={!isAdmin}
              value={maxUploadMb}
              onChange={(e) => setMaxUploadMb(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-[#060B14] border border-slate-700 text-xs font-mono text-slate-100 disabled:opacity-60"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-400 mb-1.5">Cross-Case Matching Mode</label>
            <select
              disabled={!isAdmin}
              value={exactMatching}
              onChange={(e) => setExactMatching(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-[#060B14] border border-slate-700 text-xs text-slate-100 disabled:opacity-60"
            >
              <option value="true">Exact Normalized Match Only</option>
            </select>
          </div>
          <div>
            <label className="block text-xs text-slate-400 mb-1.5">Audit Log Retention (Days)</label>
            <input
              type="number"
              min={30}
              max={3650}
              disabled={!isAdmin}
              value={retentionDays}
              onChange={(e) => setRetentionDays(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-[#060B14] border border-slate-700 text-xs font-mono text-slate-100 disabled:opacity-60"
            />
          </div>
        </div>

        {isAdmin && (
          <div className="flex justify-end pt-2">
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 rounded-lg bg-emerald-500 text-slate-950 text-xs font-semibold hover:bg-emerald-400"
            >
              {saving ? 'Saving...' : 'Save Configuration'}
            </button>
          </div>
        )}
      </form>
    </div>
  );
}
