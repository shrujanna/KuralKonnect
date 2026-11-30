// Shop registry, owner sign-in, and loading/saving one shop's data.
import { randomBytes, scryptSync, timingSafeEqual, createHmac } from 'node:crypto';
import { config } from '../config.js';
import * as kv from './kv.js';
import { Store, runInStore } from './store.js';
import { SHOP } from './seed.js';

const REGISTRY = 'kk:shops';
const dataKey = (id) => `kk:shop:${id}`;
const versionKey = (id) => `kk:ver:${id}`;

export const fail = (status, message) => Object.assign(new Error(message), { status });

const hash = (password, salt = randomBytes(16).toString('hex')) => `${salt}:${scryptSync(password, salt, 32).toString('hex')}`;
function matches(password, stored) {
  const a = Buffer.from(hash(password, stored.split(':')[0]));
  const b = Buffer.from(stored);
  return a.length === b.length && timingSafeEqual(a, b);
}

const readRegistry = async () => JSON.parse((await kv.get(REGISTRY)) || '[]');

/** All shops, creating the demo shop the first time. */
export async function listShops() {
  const shops = await readRegistry();
  if (shops.some((s) => s.id === SHOP.id)) return shops;
  return kv.withLock('registry', async () => {
    const latest = await readRegistry();
    if (latest.some((s) => s.id === SHOP.id)) return latest;
    await save(SHOP.id, new Store());
    latest.unshift({ ...SHOP, password: hash(config.demoOwnerPassword), demo: true, createdAt: Date.now() });
    await kv.set(REGISTRY, JSON.stringify(latest));
    return latest;
  });
}

export const findShop = async (id) => (await listShops()).find((s) => s.id === id) || null;

const clean = (v, max) => String(v || '').replace(/[<>"{}\r\n]/g, '').replace(/\s+/g, ' ').trim().slice(0, max);
const sameName = (a, b) => a.toLocaleLowerCase() === b.toLocaleLowerCase();

export async function createShop(input) {
  const name = clean(input.name, 60);
  const area = clean(input.area, 40);
  const city = clean(input.city, 40);
  const password = String(input.password || '');
  if (name.length < 3 || !area || !city) throw fail(400, 'Enter the business name (3 letters or more), area and city.');
  if (password.length < 6 || password.length > 100) throw fail(400, 'Use a password of at least 6 characters.');
  await listShops();
  return kv.withLock('registry', async () => {
    const shops = await readRegistry();
    if (shops.some((s) => sameName(s.name, name))) throw fail(409, 'A shop with this name already exists. Sign in instead.');
    if (config.limits.maxShops && shops.length >= config.limits.maxShops) throw fail(429, 'This demo has reached its shop limit.');
    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30) || 'shop';
    const id = `${slug}-${randomBytes(3).toString('hex')}`;
    const shop = { id, name, area, city };
    // The shop's own area starts with free delivery; the owner can add more.
    await save(id, Store.blank(shop, [{ name: area, charge: 0, aliases: [area.toLowerCase()] }]));
    shops.push({ ...shop, password: hash(password), createdAt: Date.now() });
    await kv.set(REGISTRY, JSON.stringify(shops));
    return shop;
  });
}

async function secret() {
  if (config.sessionSecret) return config.sessionSecret;
  const existing = await kv.get('kk:secret');
  if (existing) return existing;
  await kv.set('kk:secret', randomBytes(32).toString('hex'), { onlyNew: true });
  return kv.get('kk:secret');
}

const sign = async (body) => createHmac('sha256', await secret()).update(body).digest('base64url');

export async function login(name, password) {
  const shop = (await listShops()).find((s) => sameName(s.name, String(name || '').trim()));
  if (!shop || !matches(String(password || ''), shop.password)) throw fail(401, 'Business name or password did not match.');
  const body = Buffer.from(JSON.stringify({ shop: shop.id, exp: Date.now() + 14 * 86400000 })).toString('base64url');
  return { token: `${body}.${await sign(body)}`, shop: { id: shop.id, name: shop.name } };
}

/** @returns the shop id inside a valid sign-in token, or null. */
export async function verifyToken(token) {
  const [body, mac] = String(token || '').split('.');
  if (!body || !mac) return null;
  const expected = Buffer.from(await sign(body));
  const given = Buffer.from(mac);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  try {
    const t = JSON.parse(Buffer.from(body, 'base64url').toString());
    return t.exp > Date.now() ? t.shop : null;
  } catch { return null; }
}

export const version = async (id) => String((await kv.get(versionKey(id))) || '0');

async function load(id) {
  const raw = await kv.get(dataKey(id));
  if (!raw) throw fail(404, 'No such shop.');
  return Store.fromJSON(JSON.parse(raw));
}

async function save(id, instance) {
  await kv.set(dataKey(id), JSON.stringify(instance));
  await kv.set(versionKey(id), `${Date.now()}-${randomBytes(3).toString('hex')}`);
}

/** Run fn with `store` pointing at this shop. Changes are not saved. */
export async function readShop(id, fn) {
  const instance = await load(id);
  return runInStore(instance, () => fn(instance));
}

/** Run fn with `store` pointing at this shop, then save. One writer per shop at a time. */
export async function updateShop(id, fn) {
  return kv.withLock(`shop:${id}`, async () => {
    const instance = await load(id);
    const result = await runInStore(instance, () => fn(instance));
    await save(id, instance);
    return result;
  });
}
