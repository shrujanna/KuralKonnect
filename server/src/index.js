import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import { config } from './config.js';
import { api } from './routes/api.js';
import { attachHub } from './ws/hub.js';
import { providerStatus } from './providers/index.js';
import { mediaRouter } from './media/images.js';
import { store } from './state/store.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const dataDir = config.dataDir
  ? (path.isAbsolute(config.dataDir) ? config.dataDir : path.resolve(here, '..', config.dataDir))
  : path.resolve(here, '../data');
store.persistState(path.join(dataDir, 'state.json'));
store.persistNotes(path.join(dataDir, 'shop-notes.json'));

const app = express();
app.use(cors());
app.use(express.json({ limit: '1mb' }));
app.use('/api', api);
app.use(mediaRouter());

// Serve the built web app if present (npm run build).
const dist = path.resolve(here, '../../web/dist');
if (fs.existsSync(dist)) {
  app.use(express.static(dist));
  app.get(/^\/(?!api|ws|media).*/, (_req, res) => res.sendFile(path.join(dist, 'index.html')));
}

const server = http.createServer(app);
attachHub(server);
server.listen(config.port, () => {
  console.log(`KuralKonnect server on http://localhost:${config.port}`);
  console.log('providers:', providerStatus());
});

// Images only, on their own port: point the public tunnel here, never at the API (it has no login).
const media = express();
media.use(mediaRouter());
media.listen(config.mediaPort, () => console.log(`Media server (safe to tunnel) on http://localhost:${config.mediaPort}`));
