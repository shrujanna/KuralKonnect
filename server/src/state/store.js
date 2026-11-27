import { EventEmitter } from 'node:events';
import { config } from '../config.js';
import { PRODUCTS, LOCALITIES, SHOP, buildSlots, buildDemandHistory } from './seed.js';

let counter = 1000;
export const nextId = (p) => `${p}-${++counter}`;

/** In-memory store; every mutation goes through helpers that emit events for the WebSocket hub. */
export class Store extends EventEmitter {
  constructor() {
    super();
    this.reset();
  }

  reset() {
    this.shop = { ...SHOP };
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

  inventoryChanged(ids) {
    this.emitEvent('inventory.updated', ids.map((id) => this.product(id)));
  }

  updateSettings(patch) {
    this.settings = { ...this.settings, ...patch };
    this.emitEvent('settings.updated', this.settings);
  }
}

export const store = new Store();
