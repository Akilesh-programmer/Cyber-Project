// Load .env before any other module reads process.env (ESM imports run in order).
import 'dotenv/config';
import path from 'node:path';
import fs from 'node:fs';
import express from 'express';
import cors from 'cors';

import './server/db.ts';
import authRoutes from './server/routes/authRoutes.ts';
import userRoutes from './server/routes/userRoutes.ts';
import firRoutes from './server/routes/firRoutes.ts';
import evidenceRoutes from './server/routes/evidenceRoutes.ts';
import entityRoutes from './server/routes/entityRoutes.ts';
import graphRoutes from './server/routes/graphRoutes.ts';
import aiRoutes from './server/routes/aiRoutes.ts';
import reportRoutes from './server/routes/reportRoutes.ts';
import dashboardRoutes from './server/routes/dashboardRoutes.ts';


async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  app.set('trust proxy', 1);

  // Strict origin-checked CORS (never wildcard '*').
  // ALLOWED_ORIGINS: comma-separated list of frontend origins, e.g. https://cybersentinel.vercel.app
  const allowedOrigins = new Set<string>(['http://localhost:3000', 'http://127.0.0.1:3000']);
  for (const raw of [process.env.APP_URL, ...(process.env.ALLOWED_ORIGINS || '').split(',')]) {
    const value = raw?.trim();
    if (!value) continue;
    try {
      allowedOrigins.add(new URL(value).origin);
    } catch {
      console.warn(`Ignoring invalid origin in ALLOWED_ORIGINS/APP_URL: ${value}`);
    }
  }
  if (process.env.NODE_ENV === 'production' && allowedOrigins.size <= 2) {
    console.warn('ALLOWED_ORIGINS is not set: only same-origin requests (frontend served by this server) will work.');
  }
  app.use(
    cors({
      origin(origin, callback) {
        // Same-origin requests and non-browser clients send no Origin header.
        callback(null, !origin || allowedOrigins.has(origin));
      },
      credentials: false,
      allowedHeaders: ['Content-Type', 'Authorization'],
      exposedHeaders: ['Content-Disposition'],
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    })
  );

  app.use(express.json({ limit: '2mb' }));

  // Public health check (used by Render). Must be registered before the authenticated routers.
  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'CyberSentinel Investigation Platform' });
  });

  // Mount modular API routers
  app.use('/api/auth', authRoutes);
  app.use('/api/users', userRoutes);
  app.use('/api/firs', firRoutes);
  app.use('/api/evidence', evidenceRoutes);
  app.use('/api', entityRoutes);
  app.use('/api/graph', graphRoutes);
  app.use('/api/ai', aiRoutes);
  app.use('/api/reports', reportRoutes);
  app.use('/api', dashboardRoutes);

  // Return JSON 404 for unknown /api routes
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.resolve(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`CyberSentinel command server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
