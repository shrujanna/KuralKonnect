# KuralKonnect: Implementation Plan

Read `design.md` first. This file is the build plan: structure, contracts, and phased steps. Update `progress.md` as each step finishes.

## 1. Repo layout

```
scaler/
  design.md  implementation.md  progress.md
  .env.example            # keys only as names, never values
  package.json            # npm workspaces: server, web
  server/
    src/
      index.js            # Express + ws bootstrap
      config.js           # env + runtime settings (threshold, timers, mock flag)
      state/store.js      # in-memory store + event emitter
      state/seed.js       # shop, 15 products, slots, localities, synthetic history
      providers/
        stt.sarvam.js  stt.mock.js
        llm.gemini.js  llm.groq.js  llm.mock.js
        tts.sarvam.js  tts.mock.js
        summary.wispr.js  summary.llm.js
        sender.sim.js
        index.js          # picks real vs mock, wraps retry + fallback
      agent/
        callSession.js    # state machine, timers
        nlu.js            # prompt + JSON schema + validation
        matcher.js        # synonyms + fuzzy + ambiguity
        inventory.js      # lookup, alternatives, slots, delivery charge, reserve/release
        replies.js        # per-language templates, fact injection
        numbers.js        # number-to-words per language
        langs.js          # codes, yes/no vocab, greetings, labels
        ownerUpdate.js    # owner voice → change set
        demand.js         # unmet-demand aggregation
      ws/hub.js           # channels: caller:<callId>, owner
      routes/             # REST: setup, inventory, orders, calls, owner, audio
    test/                 # node:test
  web/
    src/
      App.jsx  routes: /setup /caller /owner
      lib/ws.js  lib/vad.js  lib/audio.js  lib/noise.js
      caller/  Transcript, ProductCard, OrderCard, WhatsAppPreview, CallControls
      owner/   CallLog, OrdersTable, NeedsYou, Inventory, HoldToSpeak, ChangeCard, DemandPanel
      setup/   SetupForm
```

## 2. Environment variables

```
SARVAM_API_KEY=
GEMINI_API_KEY=
GROQ_API_KEY=
WISPR_API_KEY=            # optional
MOCK_PROVIDERS=0          # 1 = everything mocked
LLM_PRIMARY=gemini        # or groq
CONF_THRESHOLD=0.6
PORT=3001
```
Keys are read only on the server and never sent to the browser. `.env` is gitignored.

## 3. Data model (in-memory)

```ts
Product { id, name, category, colour, size, material, price, stock, reserved, photo, synonyms: {lang: string[]} }
Slot { id, date, window: "10-13"|"16-19", capacity, booked }   // tomorrow 10-13 full
Locality { name, charge }
Call { id, startedAt, endedAt, startLang, mainLang, turns: Turn[], status, summary{owner,caller}, flags[], cart, orderId?, summarySent }
Turn { who: "caller"|"agent", text, lang, langMix: string[], confidence, products: id[], ts }
Order { id, callId, callerName, items:[{productId, qty, price}], locality, delivery{date, slot, charge}, total, status: "pending"|"approved"|"rejected", ts }
NeedsYou { id, callId, reason, summary, status: "open"|"done", ts }
PendingChange { id, changes:[{productId, field, from, to}], status }
OutboundMessage { id, callId, kind: "summary"|"followup", lang, text, ts }
Demand { id, callId, query: {category?, colour?, name?}, available: bool, outcome }
Settings { startLang, ownerLang, confThreshold, silencePromptMs, silenceEndMs, noiseDefault }
```

## 4. API and WebSocket contracts

REST (JSON):
- `GET/PUT /api/settings`
- `GET /api/inventory`, `GET /api/orders`, `GET /api/calls`, `GET /api/needs-you`, `GET /api/demand?days=7`
- `POST /api/orders/:id/approve|reject`, `POST /api/needs-you/:id/done`
- `POST /api/owner/voice` (audio) → returns a `PendingChange`; `POST /api/owner/changes/:id/confirm|cancel`

WebSocket `/ws?role=caller|owner&callId=`:
- Client → server (caller): `call.start`, `audio.utterance` (binary clip + metadata), `call.end`, `noise.toggle`
- Server → caller: `agent.audio` (base64 + text), `turn` (transcript line with language badge), `card.product`, `card.order`, `message.preview`, `call.ended`, `state`
- Server → owner: `call.updated`, `order.created|updated`, `needs.added|updated`, `inventory.updated`, `change.pending`, `demand.updated`, `message.queued`

Silence timers live on the server and are reset on each caller utterance. The client also sends `vad.silence` hints, but the server timer is authoritative.

## 5. Key modules

**STT (`stt.sarvam.js`)**: POST the utterance clip to Sarvam Saaras with language detection on. Return `{text, languageCode, confidence}`. Convert browser audio (webm/opus) to WAV 16 kHz mono on the client or server. Verify the accepted formats and size limits in Sarvam's docs. Treat missing confidence as described in design §8.

**NLU (`nlu.js`)**: one LLM call per utterance with a strict JSON schema, with the call context (current product, cart, pending question, main language) in the prompt:
```json
{ "intent": "check_availability|ask_price|ask_detail|ask_delivery|choose_option|book_order|provide_name|confirm_yes|confirm_no|correct_detail|bargain|complaint|ask_human|payment_question|out_of_scope|accept_summary|decline_summary|goodbye|unclear",
  "entities": {"product":null,"category":null,"colour":null,"size":null,"quantity":null,"locality":null,"date":null,"name":null,"detail":null,"detailField":null},
  "sentenceLangs": ["kn","en"], "mainLang": "kn" }
```
Validate with a schema (zod or ajv). On invalid output, retry once, then fall back to the other model, then to `unclear`. Gemini uses JSON response mode; Groq uses JSON mode. Dates ("kal", "naalai", "parson") are resolved to ISO dates on the server using the shop timezone (Asia/Kolkata), not by the LLM.

**Matcher**: normalise (lowercase, strip diacritics, transliterate native script where possible), exact synonym → token overlap → fuzzy (Jaro-Winkler or Levenshtein ≤ 2). Combine product text with colour/category entities. If the top two scores are close, return an ambiguity result and the agent names both.

**Inventory**: `availableStock = stock - reserved`. `alternatives(product)` returns the 2 in-stock items in the same category, nearest by price. `nearestSlot(date?)` returns the first non-full slot at or after the requested date. `deliveryCharge(locality)` returns a charge, or `null` for an unlisted locality, which triggers handoff.

**Replies**: templates keyed by `(replyKey, lang)`, each with slots for `{product} {price} {priceWords} {stock} {slot} {charge}`. Enforce under 25 words (a test checks every template). A post-generation check confirms that all numbers and product names in the text exist in the facts bundle.

**CallSession**: a reducer-style `handleUtterance(stt) → {speech, cards, events}`. Flow order per turn: noise check → NLU → handoff triggers → intent handling → reply. The booking sub-flow is a small state machine: collect missing fields (item, qty, locality, date/slot) → name → read-back → yes/no → create order. A "no" → ask which detail was wrong → re-ask only that field → read back again.

**Orders**: creating an order reserves stock and decrements slot capacity. Approve → status approved and a queued follow-up message. Reject → release stock and slot, and queue an apology/follow-up.

**Owner update**: STT (owner's language) → LLM extracts `[{product, field: stock|price, value}]` (supports "sold out" → 0, "naye recliners aaye hain" → product match plus price, but stock count only if stated) → matcher resolves products → diff card. Unresolved items are shown as "didn't understand" with a manual pick. Apply only on Confirm.

**Summaries**: `SummaryProvider.summarize({call, facts, lang, audience})`. For callers: products, prices, stock, slot, order status, callback promise. Facts come from the structured call record, not the transcript. Owner summaries are one line for the call log and a longer one for "Needs you". Check whether Wispr Flow has a public API at build time; if not, use the LLM and say so in the README note.

**Noise simulation**: the browser mixes a looped shop-noise sample into the mic stream via Web Audio (`GainNode` into a `MediaStreamDestination`) at a configurable level, so the real pipeline sees the degraded audio.

**VAD (`vad.js`)**: an energy-based detector on an `AnalyserNode`, or `@ricky0123/vad-web` if bundle size is fine. Start on speech, end after about 700 ms of silence, and cap an utterance at about 15 s. Mute capture while the agent audio is playing to avoid echo.

## 6. Phases

Each phase ends with something runnable. Tick items in `progress.md`.

**Phase 0: Scaffold.** Workspaces, Vite React app, Express + ws server, env loading, `.env.example`, lint/format, `npm run dev` starting both.

**Phase 1: Data and logic, no audio.** Seed data, inventory functions, matcher, number-to-words, language tables, reply templates. Unit tests for matcher (accents, ambiguity), alternatives, slots, charges, and 25-word limits.

**Phase 2: Agent core with mock providers.** NLU contract, mock LLM, `CallSession` state machine, all flows (lookup, follow-up, booking, handoff, close, noise, silence). Drive it with a text-based test harness and scripted conversations.

**Phase 3: Real providers.** Sarvam STT/TTS, Gemini and Groq NLU, retry/fallback wrapper. A CLI script that pushes sample audio files through STT → NLU → reply → TTS to measure latency and per-language accuracy.

**Phase 4: WebSocket and caller UI.** Hub, call start/end, mic capture with VAD, transcript with language badges, product and order cards, timer, noise toggle, WhatsApp preview, audio playback queue.

**Phase 5: Owner UI.** Call log, orders with approve/reject, "Needs you", inventory, live updates, summary-language selector, setup screen.

**Phase 6: Owner voice updates.** Hold-to-speak, change extraction, diff card, Confirm/Cancel.

**Phase 7: Summaries, WhatsApp, follow-ups.** Summary providers, simulated sender adapter, follow-up queue on approval, owner-language summaries in the log.

**Phase 8: Demand report.** Demand logging, aggregation, the owner panel, synthetic history in the seed.

**Phase 9: Hardening and demo.** Scripted multi-language call suite, a "zero wrong facts" checker (every number or product in agent output validated against inventory), error-path demos, latency pass, README with demo script.

## 7. Testing

- **Unit (`node --test`)**: matcher, numbers, inventory, templates, booking state machine, change extraction validation.
- **Conversation tests**: scripted turns (text) per language → expected intents, replies, order state. Cover every row of design §6.
- **Fact checker**: parses every agent reply and card and asserts prices, stock and slots match the store. Run over all conversation tests.
- **Audio smoke test**: a few recorded clips per language (Hindi/Hinglish, Kannada+English, Tamil+English, Bengali, plus noisy variants) through the real pipeline, logging WER-ish diffs and latency.
- **Manual demo checklist** in the README.

## 8. Risks and how we handle them

| Risk | Mitigation |
|---|---|
| Sarvam API specifics differ from assumptions (formats, confidence, language codes) | Verify in Phase 3 first; adapters isolate the change |
| LLM returns malformed or wrong JSON on code-mixed input | Schema validation, retry, fallback model, `unclear` default, per-language tests |
| Latency across STT + LLM + TTS | Use a fast model (Gemini Flash / Groq), short replies, and start TTS as soon as the reply text is ready |
| Number-to-words for all 11 languages | Start with Hindi, English, Kannada, Tamil, Telugu, Bengali. Others use a tested fallback and are flagged in progress |
| Browser echo or feedback loop | Mute capture during playback, headphone note in the README |
| Template reply quality per language | Native-speaker review list in `progress.md`, because machine translation of templates is a risk |
| Wispr Flow API unavailable | `SummaryProvider` fallback to the LLM |

## 9. Phase 10: Owner follow-up (see design §13)

- `agent/phone.js` number validation; `call.start` requires `phone`.
- `providers/sender.js` replaces `sender.sim.js`: Twilio REST or simulated, background queue (one message per 3 s), long-message splitting, status tracking. Failed owner replies reopen the question.
- `media/images.js`: product images and sample QR, served by the API and by a separate media-only port (the only one to tunnel).
- `state/shopNotes.js`: approved shop details, saved to `server/data/shop-notes.json`.
- `agent/translate.js`; NLU intents `general_query`, `request_catalog`; entities `noteId`, `category`.
- `ws/callbacks.js`: simulated callbacks. WebSocket client messages `caller.register`, `callback.answer|decline`, `caller.activity {speaking|idle|typing}`; server messages `message`, `callback.ring|audio|closed`.
- REST as built: `GET /api/state` serves the snapshot (instead of separate settings/inventory/orders/needs GETs). New: `POST /api/orders/:id/approve {payment: agent|owner}`, `POST /api/needs-you/:id/draft|reply`, `GET/POST /api/shop-notes`, `DELETE /api/shop-notes/:id`, `POST /api/owner/transcribe`, `PUT /api/inventory/:id/restock`.
- `web/src/lib/voice.js` cuts long recordings and audio files into 25 s clips (Sarvam's limit is 30 s).
- Utterance audio is uploaded over HTTP, not the WebSocket.

