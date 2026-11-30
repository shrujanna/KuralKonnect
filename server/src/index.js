// Local and Docker entry point. On Vercel, api/index.js serves the same app.
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { config } from './config.js';
import { createApp } from './app.js';
import { kvKind, persistTo } from './state/kv.js';
import { providerStatus } from './providers/index.js';

const here = path.dirname(fileURLToPath(import.meta.url));
if (kvKind() === 'memory') {
  const dataDir = config.dataDir ? path.resolve(here, '..', config.dataDir) : path.resolve(here, '../data');
  persistTo(path.join(dataDir, 'demo-store.json'));
}

const app = createApp();

// Serve the built web app if present (npm run build).
const dist = path.resolve(here, '../../web/dist');
if (fs.existsSync(dist)) {
  app.use(express.static(dist));
  app.get(/^\/(?!api).*/, (_req, res) => res.sendFile(path.join(dist, 'index.html')));
}

app.listen(config.port, () => {
  console.log(`KuralKonnect server on http://localhost:${config.port}`);
  console.log('storage:', kvKind(), '| providers:', providerStatus());
});
