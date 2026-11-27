import { store, nextId } from '../state/store.js';

export function logDemand({ callId, label, productId = null, available, outcome = 'enquiry' }) {
  if (!label) return null;
  // One record per (call, label): update the outcome rather than double counting.
  let rec = store.demand.find((d) => d.callId === callId && d.label === label);
  if (rec) { rec.outcome = outcome; rec.available = available; store.emitEvent('demand.updated', {}); return rec; }
  rec = { id: nextId('DEM'), callId, ts: Date.now(), label, productId, available, outcome };
  store.addDemand(rec);
  return rec;
}

/** "Asked for but couldn't get": unique callers per label, unavailable only. */
export function unmetDemand(days = 7, now = Date.now()) {
  const since = now - days * 86400000;
  const rows = store.demand.filter((d) => d.ts >= since);
  const byLabel = new Map();
  for (const d of rows) {
    const e = byLabel.get(d.label) || { label: d.label, asked: new Set(), unmet: new Set() };
    e.asked.add(d.callId);
    // A booked order means the demand was met.
    if (!d.available && d.outcome !== 'booked') e.unmet.add(d.callId);
    byLabel.set(d.label, e);
  }
  const list = [...byLabel.values()].map((e) => ({ label: e.label, asked: e.asked.size, unmet: e.unmet.size }));
  return {
    days,
    unmet: list.filter((x) => x.unmet > 0).sort((a, b) => b.unmet - a.unmet),
    popular: list.sort((a, b) => b.asked - a.asked).slice(0, 5),
    totalCalls: new Set(rows.map((r) => r.callId)).size,
  };
}
