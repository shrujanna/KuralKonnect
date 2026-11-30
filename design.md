# KuralKonnect: Design

Web prototype of a multilingual AI phone salesperson for small Indian shops. This file says **what** we build and **why**. See `implementation.md` for how, and `progress.md` for status.

## 1. Decisions locked in

| Topic | Decision |
|---|---|
| Voice loop | We orchestrate it ourselves: browser mic → Sarvam Saaras (STT) → intent LLM → server logic → Sarvam Bulbul (TTS) |
| Intent LLM | Gemini Flash (primary), Groq-hosted model (fallback), behind one `LLMProvider` interface |
| Summaries | Wispr Flow if a public API exists, otherwise the LLM (behind `SummaryProvider`) |
| Sarvam keys | Available. Real providers by default, `MOCK_PROVIDERS=1` for offline demo and tests |
| Audio capture | One clip per utterance, ended by browser-side voice activity detection (VAD) |
| State | In-memory on the Node server, pushed to clients over WebSocket |
| Extras in scope | Weekly "unmet demand" report panel on the owner screen |
| Stack | React (Vite) frontend, Node (Express + `ws`) backend, API keys in env vars only |

Assumptions (flag if wrong): the prototype is single-shop, has no auth, and the WhatsApp sender is simulated.

## 2. Core principle: the LLM never states facts

The main risk is trust: a wrong price or a sofa that is already sold. So:

- The **LLM only classifies and extracts**: intent, entities, detected tone, and a language for the reply.
- The **server decides** and **builds the factual reply** from inventory (price, stock, slots, delivery charge) using per-language templates. Product names and English words like "sofa" and "delivery" stay in English inside native-language sentences.
- If the data isn't in inventory or owner-approved notes, the reply is "I'll check with the owner" and the question is logged. Nothing is invented.
- Optionally, the LLM may polish phrasing, but numbers and names are injected after generation and verified against the facts bundle. If verification fails, fall back to the template.

## 3. Users and screens

### 3.1 Settings screen (vendor)
- Choose separate starting (greeting) languages for calls and in-app chats from the 11 supported.
- Configure the confidence threshold (default 0.6), the silence timers (6s prompt, 15s end), and the "Simulate noise" default.
- Choose the owner summary language.

### 3.2 Caller screen (mobile layout)
- "Call Sharma Furniture" button, call timer, "End call" button.
- Live transcript of both sides. Each caller sentence has a language badge (e.g. "Kannada + English"); agent lines show the reply language.
- Product card (photo, price, stock) whenever a product is mentioned. Two cards for alternatives.
- Order summary card after booking, with status "Pending owner approval".
- After the call: WhatsApp-style message preview (only after a clear yes).
- "Simulate noise" toggle mixes shop noise into the mic.

### 3.3 Owner screen (desktop)
- Call log with one-line summaries in the owner's chosen language, status chips (Summary sent, Callback promised, Dropped).
- Orders table with Approve / Reject. Approving queues a follow-up WhatsApp message to the caller.
- "Needs you" list: handoffs, unanswered questions, failed-audio calls, with summary and reason.
- Inventory table with live stock and prices.
- Hold-to-speak mic button. Understood changes appear as a diff card (e.g. "Grey 3-seater stock 2 → 0", "Recliner ₹19,500 → ₹24,000") and are saved only after Confirm.
- Summary-language selector.
- Unmet-demand panel: counts of requested-but-unavailable items, e.g. "9 callers asked for a blue 3-seater".
- Everything updates live over WebSocket.

## 4. Seed data

Shop: **Sharma Furniture, Indiranagar, Bengaluru**.

15 products (name, category, price, colour, size, material, stock, placeholder photo, synonyms):

| Category | Product | Price | Stock |
|---|---|---|---|
| Sofa | Grey 3-seater | ₹24,000 | 2 |
| Sofa | Beige 2-seater | ₹16,500 | 3 |
| Sofa | Blue 3-seater | ₹22,000 | 0 |
| Sofa | Brown L-shape | ₹32,000 | 1 |
| Bed | Queen teak | ₹28,000 | 2 |
| Bed | King sheesham | ₹35,000 | 1 |
| Bed | Single metal | ₹7,500 | 5 |
| Wardrobe | White 2-door | ₹14,000 | 3 |
| Wardrobe | Walnut 3-door | ₹21,000 | 2 |
| Wardrobe | Grey sliding | ₹26,000 | 0 |
| Other | Dining table | ₹18,500 | 2 |
| Other | Study table | ₹6,500 | 4 |
| Other | Coffee table | ₹4,800 | 6 |
| Other | Office chair | ₹5,900 | 7 |
| Other | Brown recliner | ₹19,500 | 0 |

Sizes and materials are invented (e.g. Grey 3-seater: 210×90×85 cm, fabric on a sal-wood frame). Synonyms cover Hindi, Kannada, Tamil, etc. (almari/kabat = wardrobe, palang/cot = bed, kursi = chair, meja/mez = table), including transliterated and native-script forms.

Delivery slots: next 3 days × {10am–1pm, 4pm–7pm}. Tomorrow 10am–1pm is full.
Localities: Indiranagar free, Domlur ₹300, Koramangala ₹500, HSR ₹600, Whitefield ₹900. Any other locality triggers a handoff.

## 5. Call state machine

```
IDLE → GREETING → LISTENING ⇄ PROCESSING → SPEAKING → LISTENING
                       │
                       ├─ lookup / follow-up loop
                       ├─ BOOKING_COLLECT → BOOKING_READBACK → BOOKING_CONFIRMED
                       ├─ HANDOFF (any time)
                       └─ CLOSING → SUMMARY_OFFER → ENDED
```

Per-call session holds: transcript turns, main language, per-turn languages, current product focus, cart (item, qty, locality, date, slot, caller name), failed-audio counter, silence timers, handoff flags, unanswered questions.

### Flow details
1. **Greeting**: fixed text in the vendor-configured starting language: "Namaste, Sharma Furniture. Aap kisi bhi bhasha mein baat kar sakte hain. Bataiye, kya chahiye?" After the first caller utterance, switch to the caller's main language.
2. **Request**: extract product, colour, quantity, locality, date.
3. **Lookup**: in stock → price, stock, nearest open slot, delivery charge, plus the card. Out of stock → two closest alternatives (same category, nearest price), both cards.
4. **Follow-ups**: size, colour, material and delivery charge come from inventory only. Anything else → "I'll check with the owner", logged in "Needs you".
5. **Booking**: read back item, quantity, price, date, slot, locality; ask the name; book only after a clear "yes/haan" (per language). Create the order as **Pending owner approval**; decrement stock only per the stock rule below.
6. **Handoff**: bargaining, complaint, asking for a human, out-of-scope, unlisted locality, payment/discount, out-of-slot delivery → "owner will call back within 30 minutes" and an entry in "Needs you" with a summary.
7. **Close**: thank the caller and ask in their language "Shall I send you a summary on WhatsApp?". On a clear yes, generate the summary in the caller's language (products, prices, stock, slot, order status, callback promise) and show the WhatsApp preview. Mark "Summary sent". If the owner later approves the order or price, queue a follow-up message.
8. **Owner updates**: hold-to-speak → STT → LLM extracts stock/price changes → diff card → Confirm applies and broadcasts.

**Stock rule (open for you to confirm):** bookings *reserve* stock when the order is created, and the reservation is released if the owner rejects. This stops double-selling, which was the stated goal, while keeping "Pending owner approval" honest.

## 6. Error handling

| Situation | Behaviour |
|---|---|
| Empty transcript or confidence < threshold | "Sorry, aawaz saaf nahi aayi, ek baar phir boliye?" Second consecutive failure → offer callback, log in "Needs you" |
| Mixed languages | Detect per sentence, reply in the main language (most recent majority, with hysteresis so one stray sentence doesn't flip it) |
| Accents / misspelt names | Synonym lookup, then fuzzy match (normalised edit distance + phonetic keys) over names and synonyms |
| Ambiguity | Two products match → name both and ask which |
| Misheard details | Read-back before booking; on "nahi" ask which detail is wrong and re-ask only that |
| Silence | 6s → "Aap line par hain?"; 15s → polite end, logged as dropped |
| Payment, discount, out-of-slot | Never confirm. Hand off |
| Provider failure (STT/LLM/TTS) | Retry once, then fall back (Groq for LLM; text-only reply if TTS fails; the call is logged) |

## 7. Output rules
- Spoken replies are under 25 words, in the caller's main language, in a warm shopkeeper tone.
- Prices are spoken in words in the caller's language ("chaubees hazaar rupaye"); the screen shows "₹24,000". A number-to-words module covers each language, with a fallback to Hindi or English numerals if a language lacks one. TTS text is normalised so Bulbul doesn't read digits badly.
- English words (sofa, delivery, recliner) stay in English.

## 8. Providers (swappable adapters)

| Adapter | Real | Mock |
|---|---|---|
| `STTProvider` | Sarvam Saaras, language detected per utterance | Returns scripted transcripts from a demo script or typed text |
| `LLMProvider` | Gemini Flash, Groq fallback | Rule-based keyword intent parser |
| `TTSProvider` | Sarvam Bulbul | Returns silence plus text-only display |
| `SummaryProvider` | Wispr Flow API if available, else LLM | Template summary |
| `MessageSender` | Simulated WhatsApp (writes to the preview feed) | Same |

Sarvam API details (endpoints, model names, supported language codes, audio format limits, whether Saaras returns a confidence score) must be verified against current Sarvam docs at build time. If no confidence score is returned, derive a proxy (empty transcript, very short text, language-detection probability) and document it.

## 9. Demand data and unmet-demand report
Each caller request is logged as a demand record: product attributes asked for, whether it was available, and what happened (booked, alternative offered, dropped). The owner panel groups records into "asked but not available" counts over a selectable window, for example "9 callers asked for a blue 3-seater". It runs over in-memory logs, and the seed script can generate synthetic history so the panel isn't empty in a demo.

## 10. Languages
Hindi, Bengali, Tamil, Telugu, Kannada, Malayalam, Marathi, Gujarati, Punjabi, Odia, English. Each needs: a Saaras/Bulbul code, greeting and template strings, yes/no vocabulary, number-to-words, a UI label, and a badge string. Code-mixed badges are built from per-sentence language detection ("Kannada + English").

## 11. Non-goals
Real telephony (Exotel/Twilio), production WhatsApp (only the Twilio sandbox), persistence beyond shop details, auth, multi-shop, payments, and production-grade latency tuning.

## 12. Success checks (prototype-level)
- Zero wrong prices or stock figures in a scripted set of 30+ calls (checked by automated comparison of every number spoken or shown against inventory).
- Every flow in section 5 and every row in section 6 can be demonstrated end to end.
- The end-to-end turn (end of speech to start of reply audio) is ideally under about 3 seconds on a normal connection.

## 13. Owner follow-up update (replaces anything above that conflicts)

- **Caller number:** entered before calling (the browser has no caller ID). The screen says call details and requested updates go to it on WhatsApp. This replaces the end-of-call summary question.
- **After every call**, including dropped ones: a summary for the owner and call details for the customer.
- **Shop details:** the owner adds them by voice, audio or text file, or typing, reviews the text and saves. General questions (including payment methods) are answered only from these, in the owner's words (translated if needed, with numbers checked). The LLM only picks which entry answers. It can pick wrongly. Bargaining, complaints and requests for a person always go to the owner.
- **Unknown questions:** "the owner will get back to you" (no time promise). The owner gets the question, reason, call details and number; replies by voice or text; reviews the cleaned-up translation; then sends it on WhatsApp or has the agent call back (simulated, one-way). Every callback also sends a WhatsApp copy at once. The question is done if the call was answered or the copy has not failed; it reopens only if neither reached the customer.
- **Out of stock:** two alternatives, the owner's restock date if set (never guessed), and an offer to send a catalog of in-stock items. It is sent only on request.
- **Booking approval:** the owner chooses "agent sends payment details" (demo UPI ID, non-payable sample QR) or "I'll handle it". The customer is told either way. Payment confirmation to both sides is future scope.
- **Owner UI:** in the app only, with Questions, Bookings and Summaries inboxes.
- **WhatsApp:** Twilio sandbox when configured, otherwise simulated.
- **Voice:** unchanged (Saaras, Bulbul, templates). Samvaad is not used.
