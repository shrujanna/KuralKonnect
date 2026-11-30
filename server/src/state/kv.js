// Tiny key-value storage: Upstash Redis (needed on Vercel), otherwise memory with an optional local file.
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { config } from '../config.js';

const memory = new Map(); // key -> {value, expires}
let file = null;

export const kvKind = () => (config.redis.url && config.redis.token ? 'redis' : 'memory');

async function redis(command) {
  const res = await fetch(config.redis.url, {
    method: 'POST',
    headers: { Authorization: `Bearer ${config.redis.token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(command),
    signal: AbortSignal.timeout(10000),
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok || j.error) throw new Error(`Redis ${res.status}: ${j.error || 'request failed'}`);
  return j.result;
}

const live = (key) => {
  const e = memory.get(key);
  if (e?.expires && e.expires < Date.now()) { memory.delete(key); return undefined; }
  return e;
};
function persist() {
  if (!file) return;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(`${file}.tmp`, JSON.stringify([...memory].filter(([, e]) => !e.expires)));
  fs.renameSync(`${file}.tmp`, file);
}

/** Local runs only: keep the in-memory data in a file so it survives restarts. */
export function persistTo(target) {
  file = target;
  try { for (const [k, e] of JSON.parse(fs.readFileSync(file, 'utf8'))) memory.set(k, e); } catch { /* first run */ }
}

export async function get(key) {
  if (kvKind() === 'redis') return redis(['GET', key]);
  return live(key)?.value ?? null;
}

/** @returns true if written. onlyNew writes only when the key does not exist yet. */
export async function set(key, value, { ttlSeconds = 0, onlyNew = false } = {}) {
  if (kvKind() === 'redis') {
    const cmd = ['SET', key, value];
    if (ttlSeconds) cmd.push('EX', ttlSeconds);
    if (onlyNew) cmd.push('NX');
    return (await redis(cmd)) === 'OK';
  }
  if (onlyNew && live(key)) return false;
  memory.set(key, { value, expires: ttlSeconds ? Date.now() + ttlSeconds * 1000 : 0 });
  if (!ttlSeconds) persist();
  return true;
}

/** Add 1 to a counter that expires on its own. */
export async function bump(key, ttlSeconds) {
  if (kvKind() === 'redis') {
    const n = await redis(['INCR', key]);
    if (n === 1) await redis(['EXPIRE', key, ttlSeconds]);
    return n;
  }
  const e = live(key) || { value: 0, expires: Date.now() + ttlSeconds * 1000 };
  e.value += 1;
  memory.set(key, e);
  return e.value;
}

const RELEASE = "if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) end return 0";

/** Run fn while holding a lock, so two requests can't overwrite each other's changes. */
export async function withLock(name, fn, { waitMs = 25000, holdSeconds = 60 } = {}) {
  const key = `lock:${name}`;
  const mine = randomUUID();
  const deadline = Date.now() + waitMs;
  while (!(await set(key, mine, { ttlSeconds: holdSeconds, onlyNew: true }))) {
    if (Date.now() > deadline) { const e = new Error('The shop is busy. Please try again.'); e.status = 503; throw e; }
    await new Promise((r) => setTimeout(r, 120 + Math.random() * 130));
  }
  try {
    return await fn();
  } finally {
    if (kvKind() === 'redis') await redis(['EVAL', RELEASE, 1, key, mine]).catch((e) => console.warn('[kv] unlock:', e.message));
    else if (live(key)?.value === mine) memory.delete(key);
  }
}
