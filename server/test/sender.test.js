// Twilio adapter against a fake fetch: checks the requests we would make. Nothing leaves the machine.
import test from 'node:test';
import assert from 'node:assert/strict';
import { config } from '../src/config.js';
import { store } from '../src/state/store.js';
import { send, splitBody, twilioEnabled } from '../src/providers/sender.js';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

test('without credentials, or in mock mode, messages are only simulated', async () => {
  config.mock = false;
  config.twilio = { sid: '', token: '', from: '' };
  assert.equal(twilioEnabled(), false);
  config.twilio = { sid: 'ACtest', token: 't', from: 'whatsapp:+14155238886' };
  config.mock = true;
  assert.equal(twilioEnabled(), false);
});

test('Twilio request format, public image link, and failure reporting', async () => {
  const sent = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, opts) => {
    const form = Object.fromEntries(new URLSearchParams(opts.body));
    sent.push({ url, auth: opts.headers.Authorization, form });
    const fail = form.To === 'whatsapp:+919000000000';
    return { ok: !fail, status: fail ? 400 : 201, json: async () => (fail ? { code: 63015, message: 'not joined' } : { sid: 'SM1', status: 'queued' }) };
  };
  try {
    config.mock = false;
    config.twilio = { sid: 'ACtest', token: 'secret', from: 'whatsapp:+14155238886', gapMs: 5 };
    config.publicMediaUrl = 'https://demo.example/';
    const ok = await send({ callId: 'c', phone: '+919876543210', lang: 'en-IN', kind: 'catalog', text: 'Sofa', image: '/media/product/sofa-grey-3.png' });
    assert.equal(ok.status, 'queued');
    const bad = await send({ callId: 'c', phone: '+919000000000', lang: 'en-IN', kind: 'reply', text: 'Hi' });
    await wait(100);
    assert.equal(ok.status, 'sent');
    assert.equal(sent[0].url, 'https://api.twilio.com/2010-04-01/Accounts/ACtest/Messages.json');
    assert.match(sent[0].auth, /^Basic /);
    assert.deepEqual(sent[0].form, { From: 'whatsapp:+14155238886', To: 'whatsapp:+919876543210', Body: 'Sofa', MediaUrl: 'https://demo.example/media/product/sofa-grey-3.png' });
    assert.equal(bad.status, 'failed');
    assert.match(bad.error, /63015/);
    assert.equal(store.messages.length, 2); // the dashboard keeps both, including the failure

    config.publicMediaUrl = '';
    const noImage = await send({ callId: 'c', phone: '+919876543210', lang: 'en-IN', kind: 'payment', text: 'Pay', image: '/media/qr/x.png' });
    await wait(60);
    assert.equal(sent.at(-1).form.MediaUrl, undefined);
    assert.match(noImage.error, /PUBLIC_MEDIA_URL/);
  } finally {
    globalThis.fetch = realFetch;
    config.mock = true;
  }
});

test('long messages are split, not cut off', () => {
  const text = Array.from({ length: 100 }, (_, i) => `line ${i} ${'x'.repeat(30)}`).join('\n');
  const parts = splitBody(text);
  assert.ok(parts.length > 1 && parts.every((p) => p.length <= 1500));
  assert.equal(parts.join('\n'), text);
});
