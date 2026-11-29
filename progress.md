# KuralKonnect: Progress

Last updated: 2026-11-29 (update 4). Status: **owner follow-up features built; 38 tests pass; both screens clicked through in headless Chrome in mock mode (typed calls; mic buttons with a fake microphone and intercepted speech requests). NOT yet verified: real microphone and speakers, real Sarvam / Gemini / Groq calls, real Twilio delivery.** Work is on branch `impl`.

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
- [ ] **Gemini/Groq model names:** which exact models do you want (e.g. Gemini Flash version, which Groq model)? I'll default to the latest Flash and a Llama/Qwen option.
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
- [~] Latency and accuracy script written (`server/scripts/pipeline.mjs`); needs to be run with real keys and sample audio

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
- [~] Provider failure handling implemented (retry, Gemini > Groq > rules, TTS falls back to browser voice); not demoed with real keys
- [ ] Latency pass
- [x] README with demo script and setup
- [ ] Native-speaker template review

## Phase 10: Owner follow-up
- [x] Caller WhatsApp number; call details to the customer after every call
- [x] Shop details by voice / file / text, used for general questions
- [x] Questions inbox; owner reply with translation review; WhatsApp or simulated callback
- [x] Restock dates; catalog on request with images
- [x] Booking approval with payment choice; demo UPI ID and sample QR
- [x] Questions / Bookings / Summaries inboxes
- [~] Twilio sandbox adapter: tested against a fake only; needs a real send
- [ ] Voice, translation and note selection with real keys
- [ ] Native-speaker review of the new phrases (all 11 languages are machine-drafted)
- [ ] Future scope: payment confirmation to owner and customer; real outbound calls

## Fixed in update 4
- A question asked at the name step was saved as the name
- Silence timer could end a call while the caller was speaking or typing
- Owner hold-to-speak stopped recording after 50 ms (and ignored an early release)
- "Book it" on a sold-out item looped; a colour alone ("grey wala") did not pick an option
- Mock mode treated mic noise as unclear speech
- Short English turns flipped the reply language

## Per-language status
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
