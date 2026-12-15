import { useEffect, useState, type FormEvent } from 'react';
import { UserPlus, CheckCircle2, AlertCircle } from 'lucide-react';
import { apiFetch } from '../api/client';
import type { AuthUser, UserRole } from '../types';

export function UsersPage() {
  const [users, setUsers] = useState<AuthUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [email, setEmail] = useState('');
  const [fullName, setFullName] = useState('');
  const [badgeNumber, setBadgeNumber] = useState('');
  const [role, setRole] = useState<UserRole>('INVESTIGATION_OFFICER');
  const [password, setPassword] = useState('');
  const [creating, setCreating] = useState(false);

  const loadUsers = () => {
    setLoading(true);
    apiFetch<{ users: AuthUser[] }>('/api/users')
      .then((res) => setUsers(res.users))
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load users'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadUsers();
  }, []);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    setCreating(true);
    try {
      await apiFetch('/api/users', {
        method: 'POST',
        body: JSON.stringify({
          email,
          full_name: fullName,
          badge_number: badgeNumber,
          role,
          password,
        }),
      });
      setEmail('');
      setFullName('');
      setBadgeNumber('');
      setPassword('');
      setNotice('User account created successfully.');
      loadUsers();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create user.');
    } finally {
      setCreating(false);
    }
  };

  const handleToggleActive = async (target: AuthUser) => {
    setError('');
    setNotice('');
    try {
      await apiFetch(`/api/users/${target.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ is_active: target.is_active !== 1 }),
      });
      setNotice(`Updated account status for ${target.email}.`);
      loadUsers();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update user.');
    }
  };

  const handleRoleChange = async (target: AuthUser, nextRole: UserRole) => {
    setError('');
    setNotice('');
    try {
      await apiFetch(`/api/users/${target.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ role: nextRole }),
      });
      setNotice(`Updated role for ${target.email} to ${nextRole}.`);
      loadUsers();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update role.');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-xl font-semibold text-white">User & Role Management</h2>
        <p className="text-sm text-slate-400">
          Provision Administrator, Investigation Officer, and Supervisor accounts with backend RBAC enforcement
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

      <form
        onSubmit={handleCreate}
        className="p-5 rounded-xl bg-[#0B1220] border border-slate-800/80 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end"
      >
        <div>
          <label className="block text-xs text-slate-400 mb-1">Full Name</label>
          <input
            type="text"
            required
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            placeholder="SI Meera Deshmukh"
            className="w-full px-3 py-2 rounded-lg bg-[#060B14] border border-slate-700 text-xs text-slate-100"
          />
        </div>
        <div>
          <label className="block text-xs text-slate-400 mb-1">Email</label>
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="meera@cybercell.test"
            className="w-full px-3 py-2 rounded-lg bg-[#060B14] border border-slate-700 text-xs text-slate-100"
          />
        </div>
        <div>
          <label className="block text-xs text-slate-400 mb-1">Badge ID</label>
          <input
            type="text"
            required
            value={badgeNumber}
            onChange={(e) => setBadgeNumber(e.target.value)}
            placeholder="CYB-204"
            className="w-full px-3 py-2 rounded-lg bg-[#060B14] border border-slate-700 text-xs font-mono text-slate-100"
          />
        </div>
        <div>
          <label className="block text-xs text-slate-400 mb-1">Role</label>
          <select
            value={role}
            onChange={(e) => setRole(e.target.value as UserRole)}
            className="w-full px-3 py-2 rounded-lg bg-[#060B14] border border-slate-700 text-xs text-slate-100"
          >
            <option value="INVESTIGATION_OFFICER">INVESTIGATION OFFICER</option>
            <option value="SUPERVISOR">SUPERVISOR</option>
            <option value="ADMINISTRATOR">ADMINISTRATOR</option>
          </select>
        </div>
        <div>
          <label className="block text-xs text-slate-400 mb-1">Initial Password</label>
          <input
            type="password"
            required
            minLength={8}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Min 8 chars"
            className="w-full px-3 py-2 rounded-lg bg-[#060B14] border border-slate-700 text-xs text-slate-100"
          />
        </div>
        <button
          type="submit"
          disabled={creating}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-500 text-slate-950 text-xs font-semibold hover:bg-emerald-400"
        >
          <UserPlus className="h-3.5 w-3.5" />
          <span>{creating ? 'Creating...' : 'Create User'}</span>
        </button>
      </form>

      <div className="rounded-xl bg-[#0B1220] border border-slate-800/80 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[#080E1A] border-b border-slate-800 text-slate-400">
                <th className="py-3 px-4 font-medium">Badge</th>
                <th className="py-3 px-4 font-medium">Full Name</th>
                <th className="py-3 px-4 font-medium">Email</th>
                <th className="py-3 px-4 font-medium">Role</th>
                <th className="py-3 px-4 font-medium">Account Status</th>
                <th className="py-3 px-4 font-medium text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {loading ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-400">
                    Loading user directory...
                  </td>
                </tr>
              ) : (
                users.map((u) => (
                  <tr key={u.id} className="hover:bg-slate-800/35">
                    <td className="py-3 px-4 font-mono text-cyan-400">{u.badge_number}</td>
                    <td className="py-3 px-4 text-slate-100 font-medium">{u.full_name}</td>
                    <td className="py-3 px-4 text-slate-300">{u.email}</td>
                    <td className="py-3 px-4">
                      <select
                        value={u.role}
                        onChange={(e) => handleRoleChange(u, e.target.value as UserRole)}
                        className="px-2.5 py-1 rounded bg-[#060B14] border border-slate-700 text-xs text-slate-200"
                      >
                        <option value="ADMINISTRATOR">ADMINISTRATOR</option>
                        <option value="INVESTIGATION_OFFICER">INVESTIGATION OFFICER</option>
                        <option value="SUPERVISOR">SUPERVISOR</option>
                      </select>
                    </td>
                    <td className="py-3 px-4">
                      <span className={u.is_active === 1 ? 'text-emerald-400' : 'text-red-400'}>
                        {u.is_active === 1 ? 'ACTIVE' : 'DISABLED'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => handleToggleActive(u)}
                        className="px-3 py-1 rounded bg-slate-800 text-slate-200 hover:bg-slate-700"
                      >
                        {u.is_active === 1 ? 'Deactivate' : 'Activate'}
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
