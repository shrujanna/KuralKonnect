// Small helpers shared by the routes.
import multer from 'multer';
import { config } from '../config.js';
import * as kv from '../state/kv.js';
import { fail } from '../state/shops.js';

export const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 4 * 1024 * 1024 } });

/** Send what the handler returns; turn thrown errors into a JSON reply. */
export const route = (handler) => async (req, res) => {
  try {
    const body = await handler(req, res);
    if (!res.headersSent) res.json(body);
  } catch (e) {
    if (!e.status) console.error('[api]', e);
    res.status(e.status || 500).json({ error: e.status ? e.message : 'Something went wrong on the server.' });
  }
};

export const clientIp = (req) => String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();

export async function limit(name, max, windowSeconds, message) {
  if (!max) return;
  const window = Math.floor(Date.now() / (windowSeconds * 1000));
  if ((await kv.bump(`kk:limit:${name}:${window}`, windowSeconds)) > max) throw fail(429, message);
}

/** One shared daily allowance for anything that can spend speech or AI credits. */
export const spend = () => limit('messages', config.limits.messagesPerDay, 86400, "Today's demo limit has been reached. Please try again tomorrow.");
