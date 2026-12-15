import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import type { Request, Response, NextFunction } from 'express';
import db from './db.ts';

export type UserRole = 'ADMINISTRATOR' | 'INVESTIGATION_OFFICER' | 'SUPERVISOR';

export interface AuthUser {
  id: number;
  email: string;
  full_name: string;
  badge_number: string;
  role: UserRole;
}

export interface AuthenticatedRequest extends Request {
  user?: AuthUser;
}

// JWT secret from the environment. In production a strong secret (>= 32 chars) is mandatory,
// otherwise startup aborts. In development a random per-process key is used as a fallback.
const envJwtSecret = process.env.JWT_SECRET?.trim() ?? '';
if (process.env.NODE_ENV === 'production' && envJwtSecret.length < 32) {
  console.error('FATAL: JWT_SECRET must be set to at least 32 random characters in production.');
  process.exit(1);
}
const RUNTIME_JWT_SECRET = envJwtSecret.length >= 32 ? envJwtSecret : crypto.randomBytes(64).toString('hex');

const JWT_EXPIRES_IN = '8h';

export function hashPassword(password: string): string {
  return bcrypt.hashSync(password, 12);
}

export function verifyPassword(password: string, hash: string): boolean {
  return bcrypt.compareSync(password, hash);
}

export function signJwt(user: AuthUser): string {
  return jwt.sign(
    {
      sub: user.id,
      email: user.email,
      full_name: user.full_name,
      badge_number: user.badge_number,
      role: user.role,
    },
    RUNTIME_JWT_SECRET,
    { expiresIn: JWT_EXPIRES_IN }
  );
}

export function verifyJwt(token: string): AuthUser | null {
  try {
    const decoded = jwt.verify(token, RUNTIME_JWT_SECRET) as jwt.JwtPayload & {
      sub: number | string;
      email: string;
      full_name: string;
      badge_number: string;
      role: UserRole;
    };
    const userId = Number(decoded.sub);
    const row = db
      .prepare('SELECT id, email, full_name, badge_number, role, is_active FROM users WHERE id = ?')
      .get(userId) as
      | { id: number; email: string; full_name: string; badge_number: string; role: UserRole; is_active: number }
      | undefined;

    if (!row || row.is_active !== 1) {
      return null;
    }
    return {
      id: row.id,
      email: row.email,
      full_name: row.full_name,
      badge_number: row.badge_number,
      role: row.role,
    };
  } catch {
    return null;
  }
}

export function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required. Provide a valid Bearer token.' });
    return;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  const user = verifyJwt(token);
  if (!user) {
    res.status(401).json({ error: 'Invalid or expired session token.' });
    return;
  }
  req.user = user;
  next();
}

export function requireRole(...allowedRoles: UserRole[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!allowedRoles.includes(req.user.role)) {
      res.status(403).json({
        error: `Access denied. Required role: ${allowedRoles.join(' or ')}. Current role: ${req.user.role}.`,
      });
      return;
    }
    next();
  };
}

// Sliding-window rate limiter for login & bootstrap attempts
interface RateBucket {
  count: number;
  resetAt: number;
}
const loginAttempts = new Map<string, RateBucket>();

export function loginRateLimiter(req: Request, res: Response, next: NextFunction): void {
  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  const now = Date.now();
  const windowMs = 15 * 60 * 1000;
  const maxAttempts = 20;

  const current = loginAttempts.get(ip);
  if (!current || now > current.resetAt) {
    loginAttempts.set(ip, { count: 1, resetAt: now + windowMs });
    next();
    return;
  }

  if (current.count >= maxAttempts) {
    const retrySec = Math.ceil((current.resetAt - now) / 1000);
    res.status(429).json({
      error: `Too many authentication attempts. Try again in ${retrySec} seconds.`,
    });
    return;
  }

  current.count += 1;
  next();
}

export function logAudit(
  userId: number | null,
  userEmail: string,
  userRole: string,
  action: string,
  resourceType: string,
  resourceId: string,
  details: string,
  ipAddress = '127.0.0.1'
): void {
  db.prepare(
    `INSERT INTO audit_logs (user_id, user_email, user_role, action, resource_type, resource_id, details, ip_address, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    userId,
    userEmail,
    userRole,
    action,
    resourceType,
    resourceId,
    details,
    ipAddress,
    new Date().toISOString()
  );
}
