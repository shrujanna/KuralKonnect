// End-to-end check of a running server: node scripts/smoke.mjs http://localhost:3001  (creates a test shop)
const B = process.argv[2];
let bad = 0;
const ok = (cond, name, extra = '') => { console.log(`${cond ? 'PASS' : 'FAIL'} ${name} ${cond ? '' : extra}`); if (!cond) bad++; };
async function j(path, { method = 'GET', body, token } = {}) {
  const r = await fetch(`${B}/api${path}`, { method, headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const t = await r.text(); let d; try { d = JSON.parse(t); } catch { d = t.slice(0, 200); }
  return { s: r.status, d };
}
const h = await j('/health'); ok(h.s === 200, 'health', JSON.stringify(h.d)); console.log('  storage:', h.d.storage, '| stt:', h.d.providers?.stt, '| llm:', h.d.providers?.llm);
if (h.s !== 200) process.exit(1);
const demo = await j('/login', { method: 'POST', body: { name: 'Sharma Furniture', password: process.argv[3] || 'sharma-demo' } }); ok(demo.s === 200, 'demo shop sign-in', JSON.stringify(demo.d));
const name = `Test Woods ${Date.now() % 100000}`;
const mine = await j('/shops', { method: 'POST', body: { name, area: 'Jayanagar', city: 'Bengaluru', password: 'testpass1' } }); ok(mine.s === 200, 'new shop sign-up', JSON.stringify(mine.d));
const token = mine.d.token; const id = mine.d.shop?.id;
let st = await j('/owner/state', { token }); ok(st.d.products?.length === 0 && st.d.calls?.length === 0, 'new dashboard is empty');
ok((await j('/owner/state')).s === 401, 'owner data needs sign-in');
const add = await j('/owner/products', { method: 'POST', token, body: { name: 'Green 3-seater sofa', category: 'sofa', colour: 'green', price: 19999, stock: 4 } }); ok(add.s === 200, 'add product', JSON.stringify(add.d));
const chat = await j(`/shops/${id}/calls`, { method: 'POST', body: { channel: 'chat', startLang: 'en-IN' } }); ok(chat.s === 200 && JSON.stringify(chat.d.events).includes(name), 'chat greets with the shop name', JSON.stringify(chat.d).slice(0, 300));
const call = chat.d.callId; let after = chat.d.cursor;
async function say(text) {
  const r = await j(`/shops/${id}/calls/${call}/text`, { method: 'POST', body: { text, after } });
  if (r.s !== 200) { console.log('  error', r.s, JSON.stringify(r.d)); return ''; }
  after = r.d.cursor;
  const a = r.d.events.filter((e) => e.type === 'agent.audio').map((e) => e.payload.text).join(' | ');
  console.log(`  > ${text}\n  < ${a}`); return a;
}
ok(/19,999/.test(await say('Is the green sofa available? Deliver tomorrow to Jayanagar')), 'finds the new product with its price');
const booked = async () => (await j('/owner/state', { token })).d.orders?.length > 0;
await say('Book it');
for (const t of ['My name is Asha', 'yes']) if (!(await booked())) await say(t);
st = await j('/owner/state', { token }); ok(st.d.orders.length === 1, 'booking reaches the owner dashboard', JSON.stringify(st.d.orders));
ok((await j(`/owner/state?v=${encodeURIComponent(st.d.v)}`, { token })).d.unchanged === true, 'unchanged check');
await say('do you give home assembly?');
st = await j('/owner/state', { token });
const q = st.d.needsYou.find((n) => n.type !== 'approval' && n.status === 'open'); ok(!!q, 'question reaches the owner');
if (q) { const rep = await j(`/owner/needs-you/${q.id}/reply`, { method: 'POST', token, body: { text: 'Yes, assembly is free.' } }); ok(rep.s === 200, 'owner reply sent', JSON.stringify(rep.d)); }
if (st.d.orders[0]) { const ap = await j(`/owner/orders/${st.d.orders[0].id}/approve`, { method: 'POST', token, body: { payment: 'agent' } }); ok(ap.s === 200 && ap.d.messages.length === 1, 'booking approval sent', JSON.stringify(ap.d)); const img = await fetch(`${B}${ap.d.messages[0]?.image}`); ok(img.ok && img.headers.get('content-type').includes('png'), 'sample QR loads'); }
const poll = await j(`/shops/${id}/calls/${call}?after=${after}`); ok(JSON.stringify(poll.d).includes('assembly is free') && JSON.stringify(poll.d).includes('payment'), 'customer receives reply and payment');
const other = await j('/owner/state', { token: demo.d.token }); ok(!JSON.stringify(other.d.orders).includes('Asha') && other.d.products.length === 15, 'shops stay separate');
const voice = await j(`/shops/${id}/calls`, { method: 'POST', body: { channel: 'call', startLang: 'en-IN' } });
const end = await j(`/shops/${id}/calls/${voice.d.callId}/action`, { method: 'POST', body: { type: 'silenceEnd', after: voice.d.cursor } }); ok(end.d.events?.some((e) => e.type === 'call.ended'), 'silent call ends');
console.log(bad ? `${bad} FAILED` : 'ALL PASS'); process.exit(bad ? 1 : 0);
