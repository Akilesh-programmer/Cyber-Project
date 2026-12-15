import express from 'express';
import db from '../db.ts';
import {
  hashPassword,
  verifyPassword,
  signJwt,
  requireAuth,
  loginRateLimiter,
  logAudit,
  type AuthenticatedRequest,
  type UserRole,
} from '../auth.ts';

const router = express.Router();

// Public status check: reveals whether first-run Administrator account has been claimed
router.get('/status', (_req, res) => {
  const adminCount = (
    db.prepare("SELECT COUNT(*) as c FROM users WHERE role = 'ADMINISTRATOR'").get() as { c: number }
  ).c;
  const totalUsers = (db.prepare('SELECT COUNT(*) as c FROM users').get() as { c: number }).c;
  res.json({
    adminInitialized: adminCount > 0,
    totalUsers,
  });
});

// One-time first-run Administrator bootstrap route (locks permanently once an admin exists)
router.post('/bootstrap-admin', loginRateLimiter, (req, res) => {
  const existingAdmin = (
    db.prepare("SELECT COUNT(*) as c FROM users WHERE role = 'ADMINISTRATOR'").get() as { c: number }
  ).c;

  if (existingAdmin > 0) {
    res.status(403).json({ error: 'Administrator account is already initialized.' });
    return;
  }

  const { email, full_name, badge_number, password } = req.body as {
    email?: string;
    full_name?: string;
    badge_number?: string;
    password?: string;
  };

  if (!email || !full_name || !password) {
    res.status(400).json({ error: 'Email, full name, and password are required.' });
    return;
  }

  const normalizedEmail = email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
    res.status(400).json({ error: 'Please provide a valid email address.' });
    return;
  }

  if (password.length < 8) {
    res.status(400).json({ error: 'Password must be at least 8 characters long.' });
    return;
  }

  const badge = (badge_number?.trim() || 'ADM-001').toUpperCase();
  const passwordHash = hashPassword(password);
  const nowIso = new Date().toISOString();

  try {
    const result = db
      .prepare(
        `INSERT INTO users (email, full_name, badge_number, role, password_hash, is_active, created_at)
         VALUES (?, ?, ?, 'ADMINISTRATOR', ?, 1, ?)`
      )
      .run(normalizedEmail, full_name.trim(), badge, passwordHash, nowIso);

    const user = {
      id: Number(result.lastInsertRowid),
      email: normalizedEmail,
      full_name: full_name.trim(),
      badge_number: badge,
      role: 'ADMINISTRATOR' as UserRole,
    };

    const token = signJwt(user);
    logAudit(
      user.id,
      user.email,
      user.role,
      'ADMIN_BOOTSTRAPPED',
      'USER',
      String(user.id),
      'Initial Administrator account claimed and initialized.',
      req.ip || '127.0.0.1'
    );

    res.status(201).json({ token, user });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unable to create administrator';
    res.status(400).json({ error: msg.includes('UNIQUE') ? 'Email or badge number already exists.' : msg });
  }
});

// Register non-admin user (Investigation Officer or Supervisor)
router.post('/register', loginRateLimiter, (req, res) => {
  const { email, full_name, badge_number, password, role } = req.body as {
    email?: string;
    full_name?: string;
    badge_number?: string;
    password?: string;
    role?: string;
  };

  if (!email || !full_name || !password) {
    res.status(400).json({ error: 'Email, full name, and password are required.' });
    return;
  }

  const normalizedEmail = email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
    res.status(400).json({ error: 'Invalid email format.' });
    return;
  }

  if (password.length < 8) {
    res.status(400).json({ error: 'Password must be at least 8 characters long.' });
    return;
  }

  // Self-registration only permits INVESTIGATION_OFFICER or SUPERVISOR (never ADMINISTRATOR)
  const assignedRole: UserRole = role === 'SUPERVISOR' ? 'SUPERVISOR' : 'INVESTIGATION_OFFICER';
  const count = (db.prepare('SELECT COUNT(*) as c FROM users').get() as { c: number }).c;
  const badge = (badge_number?.trim() || `CYB-${String(101 + count).padStart(3, '0')}`).toUpperCase();
  const passwordHash = hashPassword(password);
  const nowIso = new Date().toISOString();

  try {
    const result = db
      .prepare(
        `INSERT INTO users (email, full_name, badge_number, role, password_hash, is_active, created_at)
         VALUES (?, ?, ?, ?, ?, 1, ?)`
      )
      .run(normalizedEmail, full_name.trim(), badge, assignedRole, passwordHash, nowIso);

    const user = {
      id: Number(result.lastInsertRowid),
      email: normalizedEmail,
      full_name: full_name.trim(),
      badge_number: badge,
      role: assignedRole,
    };

    const token = signJwt(user);
    logAudit(
      user.id,
      user.email,
      user.role,
      'USER_REGISTERED',
      'USER',
      String(user.id),
      `Registered new ${assignedRole} account.`,
      req.ip || '127.0.0.1'
    );

    res.status(201).json({ token, user });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Registration failed';
    res.status(400).json({ error: msg.includes('UNIQUE') ? 'Email or badge number already exists.' : msg });
  }
});

router.post('/login', loginRateLimiter, (req, res) => {
  const { email, password } = req.body as { email?: string; password?: string };
  if (!email || !password) {
    res.status(400).json({ error: 'Email and password are required.' });
    return;
  }

  const normalizedEmail = email.trim().toLowerCase();
  const row = db
    .prepare('SELECT id, email, full_name, badge_number, role, password_hash, is_active FROM users WHERE email = ?')
    .get(normalizedEmail) as
    | {
        id: number;
        email: string;
        full_name: string;
        badge_number: string;
        role: UserRole;
        password_hash: string;
        is_active: number;
      }
    | undefined;

  if (!row || !verifyPassword(password, row.password_hash)) {
    logAudit(
      null,
      normalizedEmail,
      'ANONYMOUS',
      'LOGIN_FAILED',
      'AUTH',
      normalizedEmail,
      'Invalid email or password attempt.',
      req.ip || '127.0.0.1'
    );
    res.status(401).json({ error: 'Invalid email or password.' });
    return;
  }

  if (row.is_active !== 1) {
    res.status(403).json({ error: 'Account is deactivated. Contact an Administrator.' });
    return;
  }

  const user = {
    id: row.id,
    email: row.email,
    full_name: row.full_name,
    badge_number: row.badge_number,
    role: row.role,
  };

  const token = signJwt(user);
  logAudit(
    user.id,
    user.email,
    user.role,
    'USER_LOGIN',
    'AUTH',
    String(user.id),
    'Authenticated successfully via JWT.',
    req.ip || '127.0.0.1'
  );

  res.json({ token, user });
});

router.post('/logout', requireAuth, (req: AuthenticatedRequest, res) => {
  if (req.user) {
    logAudit(
      req.user.id,
      req.user.email,
      req.user.role,
      'USER_LOGOUT',
      'AUTH',
      String(req.user.id),
      'User signed out of command center session.',
      req.ip || '127.0.0.1'
    );
  }
  res.json({ ok: true });
});

router.get('/me', requireAuth, (req: AuthenticatedRequest, res) => {
  res.json({ user: req.user });
});

export default router;
