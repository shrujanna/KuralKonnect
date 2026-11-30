// One Store holds one shop's data. A request runs inside runInStore(), so `store` below
// always means "the shop this request is about". Outside a request (tests) it is a default demo store.
import { EventEmitter } from 'node:events';
import { AsyncLocalStorage } from 'node:async_hooks';
import { config } from '../config.js';
import { splitNotes, topicsOf } from './shopNotes.js';
import { PRODUCTS, LOCALITIES, SHOP, buildSlots, buildDemandHistory, rollSlots } from './seed.js';

// Older entries are dropped so a shop's saved data stays small.
const LIMITS = { calls: 60, orders: 100, needsYou: 100, messages: 100, demand: 400 };
const FIELDS = ['shop', 'products', 'slots', 'localities', 'settings', 'orders', 'needsYou', 'messages', 'demand', 'shopNotes', 'counter'];

export class Store extends EventEmitter {
  constructor() {
    super();
    this.counter = 1000;
    this.reset();
  }

  /** The seeded demo shop. */
  reset() {
    this.shop = { ...SHOP };
    this.products = PRODUCTS.map((p) => ({ ...p, synonyms: [...p.synonyms] }));
    this.slots = buildSlots();
    this.localities = LOCALITIES.map((l) => ({ ...l }));
    this.settings = { ...config.defaults };
    this.calls = new Map();
    this.sessions = new Map(); // callId -> saved conversation state
    this.orders = [];
    this.needsYou = [];
    this.messages = [];
    this.pendingChanges = new Map();
    this.shopNotes = [];
    this.demand = buildDemandHistory();
  }

  /** A newly registered shop: no products, history or notes. */
  static blank(shop, localities = []) {
    const s = new Store();
    Object.assign(s, { shop: { ...shop }, products: [], localities, demand: [], slots: buildSlots(new Date(), { firstFull: false }) });
    return s;
  }

  static fromJSON(data) {
    const s = new Store();
    for (const f of FIELDS) if (data[f] !== undefined) s[f] = data[f];
    s.calls = new Map(data.calls || []);
    s.sessions = new Map(data.sessions || []);
    s.pendingChanges = new Map(data.pendingChanges || []);
    s.slots = rollSlots(s.slots); // booking times always cover the next few days
    return s;
  }

  toJSON() {
    const calls = [...this.calls].slice(-LIMITS.calls);
    const kept = new Set(calls.map(([id]) => id));
    const data = {};
    for (const f of FIELDS) data[f] = this[f];
    return {
      ...data,
      orders: this.orders.slice(0, LIMITS.orders),
      needsYou: this.needsYou.slice(0, LIMITS.needsYou),
      messages: this.messages.slice(0, LIMITS.messages),
      demand: this.demand.slice(-LIMITS.demand),
      calls,
      sessions: [...this.sessions].filter(([id]) => kept.has(id)),
      pendingChanges: [...this.pendingChanges].filter(([, c]) => c.status === 'pending'),
    };
  }

  product(id) { return this.products.find((p) => p.id === id); }
  emitEvent(type, payload) { this.emit('event', { type, payload }); }

  addCall(call) { this.calls.set(call.id, call); this.emitEvent('call.updated', call); }
  touchCall(call) { this.emitEvent('call.updated', call); }

  addNeed(need) { this.needsYou.unshift(need); this.emitEvent('needs.added', need); return need; }
  updateNeed(need) { this.emitEvent('needs.updated', need); }

  addOrder(o) { this.orders.unshift(o); this.emitEvent('order.created', o); }
  updateOrder(o) { this.emitEvent('order.updated', o); }

  addMessage(m) { this.messages.unshift(m); this.emitEvent('message.queued', m); }
  addDemand(d) { this.demand.push(d); this.emitEvent('demand.updated', {}); }

  updateMessage(m) { this.emitEvent('message.updated', m); }

  // ---- owner-approved shop details ----
  notesChanged() { this.emitEvent('notes.updated', this.shopNotes); }
  addNotes(text, lang = null) {
    const added = splitNotes(text).map((t) => ({ id: `NOTE-${Date.now().toString(36)}-${nextId('n')}`, text: t, lang, topics: topicsOf(t), ts: Date.now() }));
    this.shopNotes.push(...added);
    this.notesChanged();
    return added;
  }
  removeNote(id) {
    const before = this.shopNotes.length;
    this.shopNotes = this.shopNotes.filter((n) => n.id !== id);
    if (this.shopNotes.length === before) return false;
    this.notesChanged();
    return true;
  }

  inventoryChanged(ids) { this.emitEvent('inventory.updated', ids.map((id) => this.product(id))); }

  updateSettings(patch) {
    this.settings = { ...this.settings, ...patch };
    this.emitEvent('settings.updated', this.settings);
  }
}

const scope = new AsyncLocalStorage();
let fallback = null;
const current = () => scope.getStore() || (fallback ||= new Store());

export const runInStore = (instance, fn) => scope.run(instance, fn);

export const store = new Proxy({}, {
  get(_, prop) {
    const s = current();
    const v = s[prop];
    return typeof v === 'function' ? v.bind(s) : v;
  },
  set(_, prop, value) { current()[prop] = value; return true; },
});

export const nextId = (p) => `${p}-${++store.counter}`;
