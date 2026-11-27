# KuralKonnect: Progress

Last updated: 2026-11-27. Status: **planning complete, no code written yet.**

Legend: `[ ]` todo, `[~]` in progress, `[x]` done.

## Decisions made
- [x] Voice loop orchestrated by us (browser mic → Saaras → LLM → Bulbul)
- [x] Intent LLM: Gemini Flash primary, Groq fallback
- [x] Real Sarvam keys available; mock mode kept for offline demo and tests
- [x] Unmet-demand report included
- [x] Audio capture: per-utterance chunks with VAD (default I chose; shout if you want streaming)

## Open questions
- [ ] **Stock rule:** reserve stock when the order is created (my default), or only when the owner approves?
- [ ] **Wispr Flow:** is there an API access for you, or should we use the LLM for summaries from the start?
- [ ] **Language depth:** are native-speaker reviewers available for reply templates in all 11 languages, or do we ship Hindi/English/Kannada/Tamil/Telugu/Bengali first and the rest as basic templates?
- [ ] **Gemini/Groq model names:** which exact models do you want (e.g. Gemini Flash version, which Groq model)? I'll default to the latest Flash and a Llama/Qwen option.
- [ ] **Demo hardware:** is the demo on a laptop plus a phone browser (needs HTTPS for mic access on the phone), or laptop-only?

## Phase 0: Scaffold
- [ ] npm workspaces (server, web)
- [ ] Vite React app boots
- [ ] Express + ws server boots
- [ ] `.env.example`, config loader, `.gitignore`
- [ ] `npm run dev` runs both

## Phase 1: Data and logic (no audio)
- [ ] Seed data: shop, 15 products with invented sizes/materials and synonyms
- [ ] Slots (next 3 days, tomorrow morning full) and localities
- [ ] Inventory functions: lookup, alternatives, nearest slot, delivery charge
- [ ] Matcher: synonyms + fuzzy + ambiguity
- [ ] Number-to-words per language
- [ ] Language tables (codes, yes/no, greetings)
- [ ] Reply templates, with a test that every one is under 25 words
- [ ] Unit tests passing

## Phase 2: Agent core (mock providers)
- [ ] NLU schema + mock LLM
- [ ] CallSession state machine
- [ ] Flows: greeting, lookup, alternatives, follow-ups, booking and read-back, handoff, close
- [ ] Error paths: noise (x2), silence (6s/15s), misheard, ambiguity, never confirming payment/discount
- [ ] Scripted conversation tests passing
- [ ] Fact-checker utility

## Phase 3: Real providers
- [ ] Verify Sarvam docs: STT/TTS endpoints, formats, language codes, confidence
- [ ] Saaras STT adapter
- [ ] Bulbul TTS adapter
- [ ] Gemini NLU adapter
- [ ] Groq NLU adapter + fallback wrapper
- [ ] Latency and accuracy script run on sample audio

## Phase 4: Caller experience
- [ ] WebSocket hub
- [ ] Call start/end, timer
- [ ] Mic capture + VAD + noise simulation
- [ ] Live transcript with per-sentence language badges
- [ ] Product card(s), order card, WhatsApp preview
- [ ] Audio playback queue and echo muting

## Phase 5: Owner dashboard
- [ ] Call log with one-line summaries (owner language)
- [ ] Orders table with approve/reject
- [ ] "Needs you" list
- [ ] Inventory table
- [ ] Setup screen
- [ ] Live updates over WebSocket

## Phase 6: Owner voice updates
- [ ] Hold-to-speak mic
- [ ] Change extraction and product resolution
- [ ] Diff card with Confirm/Cancel
- [ ] Broadcast on save

## Phase 7: Summaries and messaging
- [ ] Check for a Wispr Flow API; implement it or use the LLM fallback
- [ ] Caller summary in the caller's language, from structured facts only
- [ ] Simulated WhatsApp sender adapter
- [ ] Follow-up message queued on owner approval
- [ ] "Summary sent" marker in the call log

## Phase 8: Unmet-demand report
- [ ] Demand logging per request
- [ ] Aggregation with a time window
- [ ] Owner panel
- [ ] Synthetic history in the seed

## Phase 9: Hardening and demo
- [ ] Multi-language scripted call suite (Hinglish, Kanglish, Tanglish, Bengali, others)
- [ ] Zero-wrong-facts check across all suites
- [ ] Provider failure demos (STT/LLM/TTS)
- [ ] Latency pass
- [ ] README with demo script and setup
- [ ] Native-speaker template review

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
