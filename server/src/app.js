// The whole web service as one Express app: used by the local/Docker server and by Vercel.
import express from 'express';
import { config } from './config.js';
import { kvKind } from './state/kv.js';
import { customer } from './routes/customer.js';
import { owner } from './routes/owner.js';

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '200kb' }));
  app.use('/api', (_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    // Without a shared database, each server copy on Vercel would have its own data.
    if (config.onVercel && kvKind() !== 'redis') return res.status(503).json({ error: 'Storage is not set up: connect a Redis database to this Vercel project.' });
    return next();
  });
  app.use('/api/owner', owner);
  app.use('/api', customer);
  app.use('/api', (_req, res) => res.status(404).json({ error: 'not found' }));
  return app;
}
