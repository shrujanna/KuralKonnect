// All facts the agent may state come from here (inventory only; never invented).
import { store, nextId } from '../state/store.js';
import { isoDate, SLOT_WINDOWS } from '../state/seed.js';
import { LANGS } from './langs.js';

export const avail = (p) => Math.max(0, p.stock - p.reserved);
export const groupOf = (p) => (['sofa', 'bed', 'wardrobe'].includes(p.category) ? p.category : 'others');

/** Two closest in-stock alternatives: same group, nearest price. */
export function alternatives(p, n = 2) {
  return store.products
    .filter((x) => x.id !== p.id && groupOf(x) === groupOf(p) && avail(x) > 0)
    .sort((a, b) => Math.abs(a.price - p.price) - Math.abs(b.price - p.price) || a.price - b.price)
    .slice(0, n);
}

/** In-stock items in a category (used when no product exists at all, e.g. "green sofa"). */
export function inStockInCategory(category, n = 2) {
  return store.products.filter((x) => x.category === category && avail(x) > 0).slice(0, n);
}

export function deliveryCharge(locality) { return locality ? locality.charge : null; }

export function dayDiff(dateISO, now = new Date()) {
  const a = new Date(dateISO + 'T00:00:00');
  const b = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((a - b) / 86400000);
}

export function slotLabel(slot, langCode, now = new Date()) {
  const d = dayDiff(slot.date, now);
  const day = LANGS[langCode]?.day || LANGS['en-IN'].day;
  const dayWord = d === 0 ? day.today : d === 1 ? day.tomorrow : d === 2 ? day.dayAfter
    : new Date(slot.date + 'T00:00:00').toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'short' });
  return `${dayWord} ${slot.label}`;
}

const WORD_DATES = {
  today: 0, aaj: 0, आज: 0, tomorrow: 1, kal: 1, कल: 1, naalai: 1, nale: 1, naale: 1, repu: 1, ನಾಳೆ: 1, நாளை: 1, రేపు: 1, उद्या: 1, কাল: 1, ਕੱਲ੍ਹ: 1, કાલે: 1,
  day_after_tomorrow: 2, dayafter: 2, parso: 2, parson: 2, परसों: 2, परवा: 2, নাডিদ্দু: 2, ನಾಡಿದ್ದು: 2, ఎల్లుండి: 2,
};

/** LLM gives 'today'|'tomorrow'|'day_after_tomorrow'|ISO date|null; returns ISO or null. */
export function resolveDate(value, now = new Date()) {
  if (!value) return null;
  const v = String(value).trim().toLowerCase();
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return v;
  const key = v.replace(/[\s-]+/g, '_');
  if (key in WORD_DATES) return isoDate(new Date(now.getFullYear(), now.getMonth(), now.getDate() + WORD_DATES[key]));
  return null;
}

/** Owner-given restock date, only while it is still today or later. */
export function restockDate(p, now = new Date()) {
  return p.restockDate && p.restockDate >= isoDate(now) ? p.restockDate : null;
}

export function dateText(iso, langCode) {
  return new Date(`${iso}T00:00:00`).toLocaleDateString(langCode === 'od-IN' ? 'or-IN' : langCode, { day: 'numeric', month: 'long', numberingSystem: 'latn' });
}

/** In-stock items for a catalog: the category's group if it has any, otherwise everything. */
export function catalogItems(category = null, n = 5) {
  const inStock = store.products.filter((p) => avail(p) > 0);
  const same = inStock.filter((p) => p.category === category);
  const group = same.length ? same : category ? inStock.filter((p) => groupOf(p) === groupOf({ category })) : [];
  return (group.length ? group : inStock).slice(0, n);
}

export function openSlots() { return store.slots.filter((s) => s.booked < s.capacity); }

/**
 * Nearest open slot for a request.
 * Returns {status:'ok', slot, exact} | {status:'outOfRange'} | {status:'none'}.
 * exact=false means the caller's preferred window was full (so we must offer, not assume).
 */
export function findSlot({ dateISO = null, timeOfDay = null } = {}) {
  const open = openSlots();
  if (!open.length) return { status: 'none' };
  if (!dateISO) return { status: 'ok', slot: open[0], exact: true };
  const known = store.slots.some((s) => s.date === dateISO);
  if (!known) return { status: 'outOfRange' };
  const sameDay = store.slots.filter((s) => s.date === dateISO);
  const wanted = timeOfDay ? sameDay.find((s) => s.window === (timeOfDay === 'morning' ? 'am' : 'pm')) : null;
  if (wanted && wanted.booked < wanted.capacity) return { status: 'ok', slot: wanted, exact: true };
  const openSame = sameDay.find((s) => s.booked < s.capacity);
  if (!wanted && openSame) return { status: 'ok', slot: openSame, exact: true };
  const next = open.find((s) => s.date >= dateISO);
  return next ? { status: 'ok', slot: next, exact: false } : { status: 'none' };
}

export function reserve(p, qty, slot) {
  p.reserved += qty;
  if (slot) slot.booked += 1;
}
export function release(p, qty, slot) {
  p.reserved = Math.max(0, p.reserved - qty);
  if (slot) slot.booked = Math.max(0, slot.booked - 1);
}

export function createOrder({ callId, callerName, phone = null, channel = 'call', product, qty, locality, slot, lang }) {
  const charge = locality.charge;
  const order = {
    id: nextId('ORD'),
    callId,
    callerName,
    phone,
    channel,
    lang,
    items: [{ productId: product.id, name: product.name, qty, price: product.price }],
    locality: locality.name,
    delivery: { date: slot.date, slotId: slot.id, slotLabel: slot.label, charge },
    total: product.price * qty + charge,
    status: 'pending',
    ts: Date.now(),
  };
  reserve(product, qty, slot);
  store.addOrder(order);
  store.inventoryChanged([product.id]);
  return order;
}

export function approveOrder(id) {
  const o = store.orders.find((x) => x.id === id);
  if (!o || o.status !== 'pending') return o;
  o.status = 'approved';
  // Stock is final: convert the reservation into a real decrement.
  for (const it of o.items) {
    const p = store.product(it.productId);
    p.reserved = Math.max(0, p.reserved - it.qty);
    p.stock = Math.max(0, p.stock - it.qty);
    store.inventoryChanged([p.id]);
  }
  store.updateOrder(o);
  return o;
}

export function rejectOrder(id) {
  const o = store.orders.find((x) => x.id === id);
  if (!o || o.status !== 'pending') return o;
  o.status = 'rejected';
  const slot = store.slots.find((s) => s.id === o.delivery.slotId);
  for (const it of o.items) {
    const p = store.product(it.productId);
    release(p, it.qty, slot);
    store.inventoryChanged([p.id]);
  }
  store.updateOrder(o);
  return o;
}
