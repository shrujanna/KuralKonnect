# KuralKonnect

Multilingual AI phone salesperson for small Indian shops (prototype). The browser mic stands in for the phone line.
Design: `design.md` · Build plan: `implementation.md` · Status: `progress.md`.

## Run

```bash
npm install
cp .env.example .env      # add SARVAM_API_KEY, GEMINI_API_KEY (and optionally GROQ_API_KEY)
npm run dev               # server :3001, web :5173
```

- Owner dashboard: http://localhost:5173/owner (setup at `/setup`)
- Caller (phone-style) screen: http://localhost:5173/caller. Open it in a second tab, or on a phone (the mic needs HTTPS or localhost).
- Without keys, or with `MOCK_PROVIDERS=1`, everything runs offline: a rule-based parser replaces the LLM, replies are spoken with the browser's voice, and you type instead of speaking (the box under the transcript). Speech-to-text needs a Sarvam key.
- `npm test` runs the unit and conversation tests (no network). `npm run build` builds the web app, which the server then serves from `:3001`.

## Keys and providers

Keys are read from env vars on the server only. STT = Sarvam Saaras, TTS = Sarvam Bulbul, intent = Gemini (fallback Groq, then a rule-based parser).
Wispr Flow's public API is speech-to-text, not summarisation, so call summaries are written by the LLM from structured facts (numbers are fact-checked, with a template fallback).
`node --env-file=.env server/scripts/pipeline.mjs clip.wav` runs the real STT → NLU → TTS chain on a file and prints latency.

## Demo script (≈3 minutes)

1. `/setup`: choose the starting language (e.g. Kannada). Open `/owner` in one window and `/caller` in another.
2. Call, then say: "Bhaiya, woh grey sofa available hai? Kal Indiranagar deliver kar sakte ho?" → price, stock, first open slot (tomorrow morning is full), free delivery, product card.
3. "Blue sofa available?" → out of stock, two alternatives with cards. "Size kitna hai?" → from inventory.
4. "Book it", give a name → read-back → "nahi" → name the wrong detail → read-back again → "haan" → order **Pending owner approval**; it appears on the owner screen live.
5. Ask for a discount → "owner will call back within 30 minutes" → appears in **Needs you**.
6. Say thanks → "Shall I send a summary on WhatsApp?" → yes → WhatsApp preview; call log shows "Summary sent".
7. Owner: approve the order (a follow-up message is queued), then hold the mic: "Grey sofa sold out, naye recliners aaye hain, 24,000 rupaye" → diff card → Confirm.
8. Toggle "Simulate noise", stay silent for 6 s ("Aap line par hain?") and 15 s (call ends, logged).
