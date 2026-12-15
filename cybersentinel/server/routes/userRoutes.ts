import express from 'express';
import db from '../db.ts';
import {
  requireAuth,
  requireRole,
  hashPassword,
  logAudit,
  type AuthenticatedRequest,
  type UserRole,
} from '../auth.ts';

const router = express.Router();

router.use(requireAuth, requireRole('ADMINISTRATOR'));

router.get('/', (_req, res) => {
  const users = db
    .prepare('SELECT id, email, full_name, badge_number, role, is_active, created_at FROM users ORDER BY id ASC')
    .all();
  res.json({ users });
});

router.post('/', (req: AuthenticatedRequest, res) => {
  const { email, full_name, badge_number, role, password } = req.body as {
    email?: string;
    full_name?: string;
    badge_number?: string;
    role?: UserRole;
    password?: string;
  };

  if (!email || !full_name || !badge_number || !role || !password) {
    res.status(400).json({ error: 'All user fields including password are required.' });
    return;
  }

  if (!['ADMINISTRATOR', 'INVESTIGATION_OFFICER', 'SUPERVISOR'].includes(role)) {
    res.status(400).json({ error: 'Invalid role specified.' });
    return;
  }

  if (password.length < 8) {
    res.status(400).json({ error: 'Password must be at least 8 characters.' });
    return;
  }

  const normalizedEmail = email.trim().toLowerCase();
  const badge = badge_number.trim().toUpperCase();
  const nowIso = new Date().toISOString();

  try {
    const result = db
      .prepare(
        `INSERT INTO users (email, full_name, badge_number, role, password_hash, is_active, created_at)
         VALUES (?, ?, ?, ?, ?, 1, ?)`
      )
      .run(normalizedEmail, full_name.trim(), badge, role, hashPassword(password), nowIso);

    const newId = Number(result.lastInsertRowid);
    logAudit(
      req.user!.id,
      req.user!.email,
      req.user!.role,
      'USER_CREATED',
      'USER',
      String(newId),
      `Created user ${normalizedEmail} with role ${role}.`,
      req.ip || '127.0.0.1'
    );

    const created = db
      .prepare('SELECT id, email, full_name, badge_number, role, is_active, created_at FROM users WHERE id = ?')
      .get(newId);
    res.status(201).json({ user: created });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unable to create user';
    res.status(400).json({ error: msg.includes('UNIQUE') ? 'Email or badge number already exists.' : msg });
  }
});

router.patch('/:id', (req: AuthenticatedRequest, res) => {
  const targetId = Number(req.params.id);
  const { role, is_active, full_name } = req.body as {
    role?: UserRole;
    is_active?: boolean;
    full_name?: string;
  };

  const existing = db
    .prepare('SELECT id, email, role, is_active, full_name FROM users WHERE id = ?')
    .get(targetId) as { id: number; email: string; role: UserRole; is_active: number; full_name: string } | undefined;

  if (!existing) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }

  if (targetId === req.user!.id && is_active === false) {
    res.status(400).json({ error: 'You cannot deactivate your own active Administrator account.' });
    return;
  }

  const nextRole = role && ['ADMINISTRATOR', 'INVESTIGATION_OFFICER', 'SUPERVISOR'].includes(role) ? role : existing.role;
  const nextActive = typeof is_active === 'boolean' ? (is_active ? 1 : 0) : existing.is_active;
  const nextName = full_name?.trim() || existing.full_name;

  db.prepare('UPDATE users SET role = ?, is_active = ?, full_name = ? WHERE id = ?').run(
    nextRole,
    nextActive,
    nextName,
    targetId
  );

  logAudit(
    req.user!.id,
    req.user!.email,
    req.user!.role,
    'USER_UPDATED',
    'USER',
    String(targetId),
    `Updated ${existing.email}: role=${nextRole}, active=${nextActive === 1}.`,
    req.ip || '127.0.0.1'
  );

  const updated = db
    .prepare('SELECT id, email, full_name, badge_number, role, is_active, created_at FROM users WHERE id = ?')
    .get(targetId);
  res.json({ user: updated });
});

export default router;
