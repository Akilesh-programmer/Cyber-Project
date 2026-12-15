import { useEffect, useState, type FormEvent } from 'react';
import { Shield, Lock, UserPlus, KeyRound, AlertCircle } from 'lucide-react';
import { apiFetch, setAuthToken } from '../api/client';
import type { AuthUser } from '../types';

interface LoginPageProps {
  onAuthenticated: (user: AuthUser) => void;
}

export function LoginPage({ onAuthenticated }: LoginPageProps) {
  const [adminInitialized, setAdminInitialized] = useState<boolean | null>(null);
  const [mode, setMode] = useState<'login' | 'register' | 'bootstrap'>('login');

  const [email, setEmail] = useState('');
  const [fullName, setFullName] = useState('');
  const [badgeNumber, setBadgeNumber] = useState('');
  const [role, setRole] = useState<'INVESTIGATION_OFFICER' | 'SUPERVISOR'>('INVESTIGATION_OFFICER');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    apiFetch<{ adminInitialized: boolean; totalUsers: number }>('/api/auth/status')
      .then((res) => {
        setAdminInitialized(res.adminInitialized);
        if (!res.adminInitialized) {
          setMode('bootstrap');
        }
      })
      .catch(() => {
        setAdminInitialized(true);
      });
  }, []);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      let result: { token: string; user: AuthUser };

      if (mode === 'bootstrap') {
        result = await apiFetch('/api/auth/bootstrap-admin', {
          method: 'POST',
          body: JSON.stringify({
            email,
            full_name: fullName,
            badge_number: badgeNumber || 'ADM-001',
            password,
          }),
        });
      } else if (mode === 'register') {
        result = await apiFetch('/api/auth/register', {
          method: 'POST',
          body: JSON.stringify({
            email,
            full_name: fullName,
            badge_number: badgeNumber,
            role,
            password,
          }),
        });
      } else {
        result = await apiFetch('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({ email, password }),
        });
      }

      setAuthToken(result.token);
      onAuthenticated(result.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#060B14] text-slate-100 flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-4xl grid grid-cols-1 lg:grid-cols-12 rounded-2xl overflow-hidden border border-slate-800/90 bg-[#0B1220]">
        {/* Left Intelligence Context Panel */}
        <div className="lg:col-span-5 p-8 bg-[#080E1A] border-b lg:border-b-0 lg:border-r border-slate-800/80 flex flex-col justify-between gap-8">
          <div>
            <div className="flex items-center gap-3 mb-6">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400">
                <Shield className="h-5 w-5" />
              </div>
              <div>
                <h1 className="font-display text-lg font-semibold text-white">CyberSentinel</h1>
                <p className="text-xs text-slate-400">Cyber Crime Intelligence Platform</p>
              </div>
            </div>

            <h2 className="font-display text-2xl font-semibold text-white leading-snug mb-3 text-balance">
              Forensic Investigation & Cross-Case Intelligence
            </h2>
            <p className="text-sm text-slate-400 leading-relaxed">
              Manage cybercrime FIR dossiers, verify digital evidence with SHA-256 hashing, run
              hybrid regex and Gemini entity extraction, and map shared threat infrastructure.
            </p>
          </div>

          <div className="space-y-3 text-xs text-slate-400 border-t border-slate-800/80 pt-5">
            <div className="flex items-center justify-between">
              <span>Pre-loaded Demonstration Dataset</span>
              <span className="font-mono text-emerald-400 tabular-nums">50 FIRs · 127 Exhibits</span>
            </div>
            <div className="flex items-center justify-between">
              <span>Cross-Case Matching Engine</span>
              <span className="font-mono text-cyan-400">Exact Normalized</span>
            </div>
            <div className="flex items-center justify-between">
              <span>Role-Based Access Control</span>
              <span className="font-mono text-slate-300">JWT + BCrypt</span>
            </div>
          </div>
        </div>

        {/* Right Authentication Form */}
        <div className="lg:col-span-7 p-8 sm:p-10">
          <div className="flex items-center gap-1 p-1 bg-[#060B14] border border-slate-800 rounded-lg mb-6 w-fit">
            {adminInitialized === false && (
              <button
                type="button"
                onClick={() => {
                  setMode('bootstrap');
                  setError('');
                }}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  mode === 'bootstrap'
                    ? 'bg-emerald-500 text-slate-950'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Initialize Admin
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError('');
              }}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                mode === 'login'
                  ? 'bg-emerald-500 text-slate-950'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError('');
              }}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                mode === 'register'
                  ? 'bg-emerald-500 text-slate-950'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Register Officer
            </button>
          </div>

          {mode === 'bootstrap' && (
            <div className="mb-5 p-3.5 rounded-lg bg-emerald-500/10 border border-emerald-500/25 text-xs text-emerald-200 leading-relaxed">
              First-run setup: claim the initial <strong>Administrator</strong> account to unlock
              user governance, audit logs, and all investigation modules. This setup locks
              automatically once claimed.
            </div>
          )}

          {error && (
            <div className="mb-5 flex items-start gap-2.5 p-3.5 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-red-200">
              <AlertCircle className="h-4 w-4 shrink-0 text-red-400 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {(mode === 'bootstrap' || mode === 'register') && (
              <>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    Full Name
                  </label>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="e.g. Insp. Aarav Kulkarni"
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#060B14] border border-slate-700/80 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1.5">
                      Badge / Officer ID
                    </label>
                    <input
                      type="text"
                      value={badgeNumber}
                      onChange={(e) => setBadgeNumber(e.target.value)}
                      placeholder={mode === 'bootstrap' ? 'ADM-001' : 'CYB-104'}
                      className="w-full px-3.5 py-2.5 rounded-lg bg-[#060B14] border border-slate-700/80 text-sm font-mono text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
                    />
                  </div>

                  {mode === 'register' ? (
                    <div>
                      <label className="block text-xs font-medium text-slate-300 mb-1.5">
                        Assigned Role
                      </label>
                      <select
                        value={role}
                        onChange={(e) =>
                          setRole(e.target.value as 'INVESTIGATION_OFFICER' | 'SUPERVISOR')
                        }
                        className="w-full px-3.5 py-2.5 rounded-lg bg-[#060B14] border border-slate-700/80 text-sm text-slate-100 focus:outline-none focus:border-emerald-500"
                      >
                        <option value="INVESTIGATION_OFFICER">Investigation Officer</option>
                        <option value="SUPERVISOR">Supervisor</option>
                      </select>
                    </div>
                  ) : (
                    <div>
                      <label className="block text-xs font-medium text-slate-300 mb-1.5">
                        Role
                      </label>
                      <input
                        type="text"
                        disabled
                        value="ADMINISTRATOR"
                        className="w-full px-3.5 py-2.5 rounded-lg bg-slate-900/70 border border-slate-800 text-sm font-mono text-emerald-400"
                      />
                    </div>
                  )}
                </div>
              </>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Official Email Address
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="officer@cybercell.gov.test"
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#060B14] border border-slate-700/80 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Password {mode !== 'login' && <span className="text-slate-500">(min 8 chars)</span>}
              </label>
              <input
                type="password"
                required
                minLength={mode === 'login' ? 1 : 8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter secure password"
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#060B14] border border-slate-700/80 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-sm font-semibold bg-emerald-500 text-slate-950 hover:bg-emerald-400 disabled:opacity-60 transition-colors"
            >
              {mode === 'bootstrap' ? (
                <>
                  <KeyRound className="h-4 w-4" />
                  <span>{loading ? 'Initializing Admin...' : 'Claim Administrator Account'}</span>
                </>
              ) : mode === 'register' ? (
                <>
                  <UserPlus className="h-4 w-4" />
                  <span>{loading ? 'Creating Account...' : 'Register & Sign In'}</span>
                </>
              ) : (
                <>
                  <Lock className="h-4 w-4" />
                  <span>{loading ? 'Authenticating...' : 'Sign In to Command Center'}</span>
                </>
              )}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
