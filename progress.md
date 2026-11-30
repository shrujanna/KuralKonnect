# KuralKonnect: Progress

Last updated: 2026-11-29 (update 6). Status: **owner follow-up features built; 38 tests pass in mock mode; both screens clicked through in headless Chrome in mock mode (last run before the model-name fix). Gemini, Groq and Sarvam adapters tested live on small samples. Twilio trial delivers its sample template but rejects the app's own text, so the app's WhatsApp messages stay simulated. NOT yet verified: a full spoken call with a real microphone and speakers.** Work is on branch `mock_implement`.

Tan: Added `npm run demo` to start the app with mock providers forced on. No personal number or provider account is needed; WhatsApp stays simulated.

Tan: Added a WhatsApp-inspired in-app chat at `/chat`, with typed messaging, optional Sarvam voice notes, and read-aloud replies. Added a no-number simulated browser call at `/caller` and an owner reply path that delivers reviewed answers into active in-app chats or simulated calls. Updated the demo guide; provider integrations remain optional and demo mode keeps messaging in-app.

Tan: Added `npm run voice-demo` to enable configured Sarvam/Gemini/Groq providers for voice input and generated audio while retaining number-free in-app chat and browser calls. `npm run demo` remains fully mocked.

Legend: `[ ]` todo, `[~]` in progress, `[x]` done.

## Decisions made
- [x] Voice loop orchestrated by us (browser mic → Saaras → LLM → Bulbul)
- [x] Intent LLM: Gemini Flash primary, Groq fallback
- [x] Real Sarvam keys available; mock mode kept for offline demo and tests
- [x] Unmet-demand report included
- [x] Audio capture: per-utterance chunks with VAD (default I chose; shout if you want streaming)

## Findings from Sarvam / Wispr docs (checked 2026-11-27)
- Sarvam STT: `POST /speech-to-text`, models `saaras:v4` (default) / `v3`, `language_code=unknown` auto-detects, WebM accepted directly, max 30 s. No per-utterance ASR confidence: only `language_probability`. We use that plus an empty/very-short-transcript rule as the confidence proxy.
- Sarvam TTS: `POST /text-to-speech`, `bulbul:v3` (speaker `shubh` default) or `bulbul:v4-flash`, `enable_preprocessing` reads numbers aloud (used for languages without our number-word tables).
- **Wispr Flow's public API is speech-to-text (REST/WebSocket), not a summariser.** Summaries therefore use the LLM (Gemini/Groq) behind `SummaryProvider`, with a fact check: any number in LLM output must exist in the structured facts, else a template is used.

## Open questions
- [ ] **Stock rule:** reserve stock when the order is created (my default), or only when the owner approves?
- [ ] **Wispr Flow:** is there an API access for you, or should we use the LLM for summaries from the start?
- [ ] **Language depth:** are native-speaker reviewers available for reply templates in all 11 languages, or do we ship Hindi/English/Kannada/Tamil/Telugu/Bengali first and the rest as basic templates?
- [x] **Gemini/Groq models:** `gemini-3.5-flash-lite` and `openai/gpt-oss-120b` (the earlier defaults returned 404 for these keys).
- [ ] **WhatsApp provider:** keep it simulated, check Meta's WhatsApp Cloud API, or upgrade Twilio?
- [ ] **Demo hardware:** is the demo on a laptop plus a phone browser (needs HTTPS for mic access on the phone), or laptop-only?

## Phase 0: Scaffold
- [x] npm workspaces (server, web)
- [x] Vite React app boots
- [x] Express + ws server boots
- [x] `.env.example`, config loader, `.gitignore`
- [x] `npm run dev` runs both

## Phase 1: Data and logic (no audio)
- [x] Seed data: shop, 15 products with invented sizes/materials and synonyms
- [x] Slots (next 3 days, tomorrow morning full) and localities
- [x] Inventory functions: lookup, alternatives, nearest slot, delivery charge
- [x] Matcher: synonyms + fuzzy + ambiguity
- [x] Number-to-words per language
- [x] Language tables (codes, yes/no, greetings)
- [x] Reply templates, with a test that every one is under 25 words
- [x] Unit tests passing

## Phase 2: Agent core (mock providers)
- [x] NLU schema + mock LLM
- [x] CallSession state machine
- [x] Flows: greeting, lookup, alternatives, follow-ups, booking and read-back, handoff, close
- [x] Error paths: noise (x2), silence (6s/15s), misheard, ambiguity, never confirming payment/discount
- [x] Scripted conversation tests passing
- [~] Fact-checker: replies are built from inventory templates and summaries are number-checked; a standalone checker over all conversations is not written yet

## Phase 3: Real providers
- [x] Verify Sarvam docs: STT/TTS endpoints, formats, language codes, confidence
- [x] Saaras STT adapter
- [x] Bulbul TTS adapter
- [x] Gemini NLU adapter
- [x] Groq NLU adapter + fallback wrapper
- [x] Live checks of the Gemini, Groq and Sarvam adapters on small samples (see Phase 11)
- [~] `server/scripts/pipeline.mjs` has not been run; no complete spoken turn has been timed

## Phase 4: Caller experience
- [x] WebSocket hub
- [x] Call start/end, timer
- [x] Mic capture + VAD + noise simulation
- [x] Live transcript with per-sentence language badges
- [x] Product card(s), order card, WhatsApp preview
- [x] Audio playback queue and echo muting

## Phase 5: Owner dashboard
- [x] Call log with one-line summaries (owner language)
- [x] Orders table with approve/reject
- [x] "Needs you" list
- [x] Inventory table
- [x] Setup screen
- [x] Live updates over WebSocket

## Phase 6: Owner voice updates
- [x] Hold-to-speak mic
- [x] Change extraction and product resolution
- [x] Diff card with Confirm/Cancel
- [x] Broadcast on save

## Phase 7: Summaries and messaging
- [x] Check for a Wispr Flow API; implement it or use the LLM fallback
- [x] Caller summary in the caller's language, from structured facts only
- [x] Simulated WhatsApp sender adapter
- [x] Follow-up message queued on owner approval
- [x] "Summary sent" marker in the call log

## Phase 8: Unmet-demand report
- [x] Demand logging per request
- [x] Aggregation with a time window
- [x] Owner panel
- [x] Synthetic history in the seed

## Phase 9: Hardening and demo
- [ ] Multi-language scripted call suite (Hinglish, Kanglish, Tanglish, Bengali, others)
- [ ] Zero-wrong-facts check across all suites
- [~] Provider failure handling implemented (retry, Gemini > Groq > rules, TTS falls back to browser voice); the fallback chain has not been demoed live
- [ ] Latency pass
- [x] README with demo script and setup
- [ ] Native-speaker template review

## Phase 10: Owner follow-up
- [x] Caller WhatsApp number; call details to the customer after every call (shown in the app; real delivery blocked, see Phase 11)
- [x] Shop details by voice / file / text, used for general questions
- [x] Questions inbox; owner reply with translation review; WhatsApp, or simulated callback with a WhatsApp copy
- [x] Restock dates; catalog on request with images
- [x] Booking approval with payment choice; demo UPI ID and sample QR
- [x] Questions / Bookings / Summaries inboxes (owner view stays in the app)
- [x] Twilio adapter and separate media-only port, tested against a fake Twilio
- [ ] Native-speaker review of the new phrases (all 11 languages are machine-drafted)
- [ ] Future scope: payment confirmation to owner and customer; real outbound calls

## Phase 11: Live testing (2026-11-29)
Small samples only, to save Sarvam and Twilio allowance. Not an accuracy benchmark.

- [x] Local `.env` filled (not committed); ngrok tunnel to the media port: a product image loaded publicly, and the checked app and API paths returned 404
- [x] Fixed retired default models (404 for both). Gemini 3 now gets `thinkingLevel: minimal`; it rejected `thinkingBudget: 0`. `gemini-3.8-flash` timed out in two tries
- [x] Gemini `gemini-3.5-flash-lite`: 9/9 checks (6 caller requests, 1 owner stock/restock update, 1 Kannada translation, 1 Hindi customer summary), about 0.9-1.8 s each. Translation and summary were checked automatically for script and numbers, not by a native speaker
- [x] Groq `openai/gpt-oss-120b`: 8/9 of the same checks; one was rate limited (429, 8,000 tokens per minute), so it is a limited backup
- [x] Sarvam: 3 Bulbul clips and 3 Saaras transcripts. Hindi and Kannada matched apart from capitalisation; TTS about 0.6-1.1 s, STT about 0.3-1.6 s
- [ ] **Known issue:** one short generated Tamil clip was transcribed as Malayalam with 0.997 language probability, so the low-confidence check would not catch it. Test with a real speaker
- [x] Twilio trial: login works; the console's sample template (a fixed appointment reminder) was marked delivered
- [ ] **Blocked:** the app's custom text was rejected (`21654 ContentSid Required`); image and QR were not attempted. Developer reports (not official docs) say trial accounts only allow templates. The trial also refused to show the template's contents
- [ ] Full spoken call with real mic and speakers; owner voice buttons and callback with real audio; noise and silence
- [ ] Voice shop details, answer selection and owner reply by voice inside the running app with real keys
- [ ] Reset the Twilio Auth Token and ngrok token after testing (both were shared in chat)

## Fixed in update 4
- A question asked at the name step was saved as the name
- Silence timer could end a call while the caller was speaking or typing
- Owner hold-to-speak stopped recording after 50 ms (and ignored an early release)
- "Book it" on a sold-out item looped; a colour alone ("grey wala") did not pick an option
- Mock mode treated mic noise as unclear speech
- Short English turns flipped the reply language

## Per-language status
Boxes stay unticked until reviewed or tested with real speakers. Generated-audio samples so far: Hindi and Kannada transcribed correctly, Tamil did not (Phase 11).

| Language | Templates | Numbers | Tested with audio |
|---|---|---|---|
| Hindi | [ ] | [ ] | [ ] |
| English | [ ] | [ ] | [ ] |
| Kannada | [ ] | [ ] | [ ] |
| Tamil | [ ] | [ ] | [ ] |
| Telugu | [ ] | [ ] | [ ] |
| Bengali | [ ] | [ ] | [ ] |
| Malayalam | [ ] | [ ] | [ ] |
| Marathi | [ ] | [ ] | [ ] |
| Gujarati | [ ] | [ ] | [ ] |
| Punjabi | [ ] | [ ] | [ ] |
| Odia | [ ] | [ ] | [ ] |

## Log
- 2026-11-27: Requirements gathered. Wrote `design.md`, `implementation.md`, `progress.md`.
- 2026-11-27 (update 1): Scaffolded workspaces; wrote the whole server (seed data, matcher, inventory, templates for 11 languages, number words, call state machine, NLU contract, LLM chain Gemini > Groq > rules, Sarvam STT/TTS adapters, summaries with fact check, owner-update parser, demand report, WebSocket hub, REST API). 19 tests pass in mock mode, including full booking, misheard-detail, handoff, noise, silence and language-switch scenarios. Verified live over WebSocket: the Hinglish sofa example returns the right price, stock, slot and a product card. **Not yet verified:** real Sarvam / Gemini calls (no keys in this environment), template quality outside Hindi/English. 
- 2026-11-27 (update 2): Wrote the React app: setup form, caller screen (call button, timer, live transcript with per-sentence language badges, product / read-back / order cards, WhatsApp preview, noise toggle, type-instead box, VAD mic capture, Sarvam audio playback with browser-voice fallback), owner dashboard (live call log, Needs you, orders with approve/reject, inventory, hold-to-speak mic with diff card + Confirm, summary-language selector, unmet-demand panel). `vite build` passes. **Not yet verified:** UI behaviour in a real browser, real microphone, real Sarvam / Gemini calls. **Next:** drive both screens in Chrome, fix what breaks, then audio smoke script and README.
- 2026-11-27 (update 3): Ran the whole flow against the real server over HTTP + WebSocket (call, booking, approval, follow-up message, owner voice-text update, Confirm, Hindi owner summary, demand panel data, owner live events). Found and fixed: owner update split "24,000" at the comma and lost the product for the price clause. Added a regression test (20 pass). Wrote README with run steps and demo script and `server/scripts/pipeline.mjs`. **Could not verify in Chrome** (extension not connected), so the React screens have only been built, not clicked through. **Known gaps:** template wording for non-Hindi/English languages is machine-drafted and needs native review; numbers are spoken as words only in Hindi/English (others rely on Bulbul preprocessing); no real-audio accuracy numbers yet; stale-stock call summaries are frozen at call end.
- 2026-11-29 (update 4): Added the owner follow-up features (design §13), fixed the bugs listed above, added feature, API/WebSocket and Twilio-adapter tests, and ran a browser check.
- 2026-11-29 (update 5): Callbacks now also send the reply as a WhatsApp copy, whether or not the call connects.
- 2026-11-29 (update 6): Tested the live services on small samples, fixed the retired Gemini and Groq model names, and found that the Twilio trial rejects the app's custom WhatsApp text (Phase 11). All 38 mock tests pass after the fix.
- Tan: Added `npm run voice-demo` so the app loads configured Sarvam/Gemini/Groq providers instead of forced mocks while keeping calls simulated and number-free.
- Tan: Kept the call microphone off while the agent is generating or speaking, and made the closing flow ask whether the caller has more questions, request permission to end, then hang up after the farewell finishes.
- Tan: Owner-approved payment instructions now appear as a payment card in the customer's still-open in-app chat/call, including the demo QR disclaimer. The booking row reports whether instructions appeared in-app, were sent by WhatsApp, or could not be delivered.
- Tan: Restyled the simulated call page with the in-app chat's WhatsApp-inspired header, background, message bubbles, welcome card, and compact composer; kept call duration/status and a visible end-call action.
- Tan: Fixed low-contrast call transcript text in dark-mode browsers by applying explicit foreground and light-theme colors inside the WhatsApp-style messenger.
- Tan: When a caller asks for the earliest/soonest delivery while choosing a date, the agent now offers the first open delivery slot and waits for yes/no before using it; declining returns to asking for the caller's preferred date. Added localized offer wording for all supported languages.
- Tan: Chat now treats short greetings as greetings with a localized response instead of escalating them as unknown questions. Message bubbles reserve enough width for a non-wrapping timestamp, fixing overlap on short replies.
- Tan: Replaced the visible Setup nav item with a top-right settings gear, added gear access in chat/call headers, and split the opening-language preference into independent call and chat settings.
- Tan: Kept the settings gear in the main app navigation only; removed it from chat and call headers per UI feedback.
- Tan: Broad product-browsing questions such as “what do you have?” now show in-stock product cards in the in-app conversation instead of being handed to the owner; expanded catalog intent guidance and added localized in-app catalog introductions.
- Tan: Replaced the chat voice-message emoji with an outlined microphone icon matching the provided reference.
