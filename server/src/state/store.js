import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import path from 'node:path';
import { config } from '../config.js';
import { splitNotes, topicsOf, readNotes, writeNotes } from './shopNotes.js';
import { PRODUCTS, LOCALITIES, SHOP, buildSlots, buildDemandHistory } from './seed.js';

let counter = 1000;
export const nextId = (p) => `${p}-${++counter}`;

/** In-memory store; every mutation goes through helpers that emit events for the WebSocket hub. */
export class Store extends EventEmitter {
  constructor() {
    super();
    this.stateFile = null;
    this.notesFile = null;
    this.reset();
  }

  reset() {
    this.shop = { ...SHOP, name: config.demoOwnerName || SHOP.name };
    this.products = PRODUCTS.map((p) => ({ ...p, synonyms: [...p.synonyms] }));
    this.slots = buildSlots();
    this.localities = LOCALITIES.map((l) => ({ ...l }));
    this.settings = { ...config.defaults };
    this.calls = new Map();
    this.orders = [];
    this.needsYou = [];
    this.messages = [];
    this.demand = buildDemandHistory();
    this.pendingChanges = new Map();
    this.shopNotes = this.notesFile ? readNotes(this.notesFile) : [];
  }

  product(id) { return this.products.find((p) => p.id === id); }
  emitEvent(type, payload) { this.saveState(); this.emit('event', { type, payload }); }

  persistState(file) {
    this.stateFile = file;
    try {
      if (!fs.existsSync(file)) return this.saveState();
      const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (saved.shop) this.shop = saved.shop;
      if (Array.isArray(saved.products)) this.products = saved.products;
      if (Array.isArray(saved.slots)) this.slots = saved.slots;
      if (Array.isArray(saved.localities)) this.localities = saved.localities;
      if (saved.settings) this.settings = { ...this.settings, ...saved.settings };
      if (Array.isArray(saved.calls)) this.calls = new Map(saved.calls);
      if (Array.isArray(saved.orders)) this.orders = saved.orders;
      if (Array.isArray(saved.needsYou)) this.needsYou = saved.needsYou;
      if (Array.isArray(saved.messages)) this.messages = saved.messages;
      if (Array.isArray(saved.demand)) this.demand = saved.demand;
      if (Array.isArray(saved.pendingChanges)) this.pendingChanges = new Map(saved.pendingChanges);
      if (Number.isInteger(saved.counter)) counter = Math.max(counter, saved.counter);
    } catch (e) {
      console.warn('[store] Could not load saved demo data; starting with seed data:', e.message);
      this.saveState();
    }
  }

  saveState() {
    if (!this.stateFile) return;
    const data = {
      shop: this.shop, products: this.products, slots: this.slots, localities: this.localities,
      settings: this.settings, calls: [...this.calls], orders: this.orders, needsYou: this.needsYou,
      messages: this.messages, demand: this.demand, pendingChanges: [...this.pendingChanges], counter,
    };
    try {
      fs.mkdirSync(path.dirname(this.stateFile), { recursive: true });
      const temp = `${this.stateFile}.tmp`;
      fs.writeFileSync(temp, JSON.stringify(data));
      fs.renameSync(temp, this.stateFile);
    } catch (e) { console.warn('[store] Could not persist demo data:', e.message); }
  }

  addCall(call) { this.calls.set(call.id, call); this.emitEvent('call.updated', call); }
  touchCall(call) { this.emitEvent('call.updated', call); }

  addNeed(need) { this.needsYou.unshift(need); this.emitEvent('needs.added', need); return need; }
  updateNeed(need) { this.emitEvent('needs.updated', need); }

  addOrder(o) { this.orders.unshift(o); this.emitEvent('order.created', o); }
  updateOrder(o) { this.emitEvent('order.updated', o); }

  addMessage(m) { this.messages.unshift(m); this.emitEvent('message.queued', m); }
  addDemand(d) { this.demand.push(d); this.emitEvent('demand.updated', {}); }

  updateMessage(m) { this.emitEvent('message.updated', m); }

  // ---- owner-approved shop details (saved to disk once persistNotes() has been called) ----
  persistNotes(file) { this.notesFile = file; this.shopNotes = readNotes(file); }
  notesChanged() {
    if (this.notesFile) writeNotes(this.notesFile, this.shopNotes);
    this.emitEvent('notes.updated', this.shopNotes);
  }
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

  inventoryChanged(ids) {
    this.emitEvent('inventory.updated', ids.map((id) => this.product(id)));
  }

  updateSettings(patch) {
    this.settings = { ...this.settings, ...patch };
    this.emitEvent('settings.updated', this.settings);
  }
}

export const store = new Store();
