// WhatsApp sender: Twilio WhatsApp (sandbox) when configured, otherwise simulated.
// send() stores the message at once (so the dashboard always keeps a copy) and delivers in the background.
import { config } from '../config.js';
import { store, nextId } from '../state/store.js';

export const twilioEnabled = () => !config.mock && !!(config.twilio.sid && config.twilio.token && config.twilio.from);

const MAX_BODY = 1500; // Twilio's limit is 1600 characters
const GAP_MS = 3100;   // the sandbox accepts one message every 3 seconds
let queue = Promise.resolve();

const wa = (n) => (n.startsWith('whatsapp:') ? n : `whatsapp:${n}`);

async function twilio(path, form) {
  const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${config.twilio.sid}/${path}`, {
    method: form ? 'POST' : 'GET',
    headers: {
      Authorization: `Basic ${Buffer.from(`${config.twilio.sid}:${config.twilio.token}`).toString('base64')}`,
      ...(form ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}),
    },
    body: form ? new URLSearchParams(form).toString() : undefined,
    signal: AbortSignal.timeout(15000),
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Twilio ${res.status}${j.code ? ` (${j.code})` : ''}: ${j.message || 'request failed'}`);
  return j;
}

function hint(code) {
  if (code === 63015) return 'This number has not joined the WhatsApp sandbox (or the join expired).';
  if (code === 63016) return 'Outside the 24-hour window: ask the customer to send any message to the sandbox number.';
  return code ? `Twilio error ${code}` : 'Delivery failed';
}

function update(msg, patch) {
  Object.assign(msg, patch);
  store.updateMessage(msg);
}

/** Split long text at line breaks (then hard cuts) so nothing is silently dropped. */
export function splitBody(text, max = MAX_BODY) {
  const parts = [];
  let rest = text;
  while (rest.length > max) {
    const nl = rest.lastIndexOf('\n', max);
    const cut = nl > max / 2 ? nl : max;
    parts.push(rest.slice(0, cut));
    rest = rest.slice(cut).replace(/^\n/, '');
  }
  return [...parts, rest];
}

const pause = () => new Promise((r) => setTimeout(r, config.twilio.gapMs ?? GAP_MS));

/** Many delivery failures only show up after Twilio accepts the message, so check back. */
function trackStatus(msg, sid) {
  for (const delay of [5000, 20000]) {
    setTimeout(async () => {
      try {
        const j = await twilio(`Messages/${sid}.json`);
        if (['failed', 'undelivered'].includes(j.status)) update(msg, { status: 'failed', error: hint(j.error_code) });
        else if (['delivered', 'read'].includes(j.status)) update(msg, { status: 'delivered' });
      } catch { /* keep the last known status */ }
    }, delay).unref?.();
  }
}

async function deliver(msg) {
  try {
    const [first, ...more] = splitBody(msg.text);
    const form = { From: wa(config.twilio.from), To: wa(msg.phone), Body: first };
    let note = null;
    if (msg.image) {
      if (config.publicMediaUrl) form.MediaUrl = config.publicMediaUrl.replace(/\/$/, '') + msg.image;
      else note = 'Image not sent: PUBLIC_MEDIA_URL is not set (text only).';
    }
    let j = await twilio('Messages.json', form);
    for (const Body of more) {
      await pause();
      j = await twilio('Messages.json', { From: form.From, To: form.To, Body });
    }
    update(msg, { status: 'sent', error: note });
    trackStatus(msg, j.sid);
  } catch (e) {
    console.warn('[whatsapp]', e.message);
    update(msg, { status: 'failed', error: e.message });
  }
}

/** @param {{callId, phone, lang, text, kind, image?}} m  image = media path such as /media/product/x.png */
export async function send({ callId, phone, lang, text, kind, image = null }) {
  const real = twilioEnabled() && !!phone;
  const msg = {
    id: nextId('MSG'), callId, phone: phone || null, lang, text, kind, image,
    channel: 'whatsapp', simulated: !real, status: real ? 'queued' : 'simulated', error: null, ts: Date.now(),
  };
  store.addMessage(msg);
  if (real) {
    queue = queue.then(() => deliver(msg)).then(pause);
  }
  return msg;
}
