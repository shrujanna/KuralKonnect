# KuralKonnect

Multilingual AI phone salesperson for small Indian shops (prototype). The browser mic stands in for the phone line.
Design: `design.md` · Build plan: `implementation.md` · Status: `progress.md`.

## Run

```bash
npm install
npm run dev               # server :3001 (images also on :3002), web :5173
```

For the fully simulated demo, run `npm run demo` instead. It forces mock providers even if `.env` contains real keys, and leaves WhatsApp simulated. On `/caller`, use the demo number `98765 43210`; it is only used as an in-app identifier. Type into the chat box instead of speaking. No provider accounts or personal phone number are needed.

- Owner dashboard: http://localhost:5173/owner (setup at `/setup`)
- Caller (phone-style) screen: http://localhost:5173/caller. Open it in a second tab, or on a phone (the mic needs HTTPS or localhost).
- Without keys, or with `MOCK_PROVIDERS=1`, everything runs offline: a rule-based parser replaces the LLM, replies are spoken with the browser's voice, and you type instead of speaking (the box under the transcript; the caller mic stays off). Speech-to-text needs a Sarvam key.
- `npm test` runs the unit and conversation tests (no network). `npm run build` builds the web app, which the server then serves from `:3001`.

## Keys and providers

Keys are read from env vars on the server only. STT = Sarvam Saaras, TTS = Sarvam Bulbul, intent = Gemini (fallback Groq, then a rule-based parser).
Wispr Flow's public API is speech-to-text, not summarisation, so call summaries are written by the LLM from structured facts, with a template fallback. The check only rejects numbers that are not in the facts; it cannot catch swapped numbers or invented wording. Live replies are never written by the LLM.
`node --env-file=.env server/scripts/pipeline.mjs clip.wav` runs the real STT → NLU → TTS chain on a file and prints latency.

## WhatsApp (Twilio sandbox)

Without Twilio settings, every WhatsApp message is **simulated**: it shows in the dashboard and the caller screen's preview only.

> **Trial limitation (tested 2026-11-29):** a Twilio trial delivered its own sample template but rejected this app's custom text (`21654 ContentSid Required`). The steps below have not delivered an app message. For a demo, leave the Twilio settings empty so messages are simulated.

1. Create a Twilio account and open the WhatsApp sandbox in its console.
2. Each receiving phone sends the sandbox join code. Joining lapses after 3 days.
3. Shortly before a demo, send any message from each phone to the sandbox number. Free-form messages and images only work for 24 hours after the customer's last message.
4. Put `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN` and `TWILIO_WHATSAPP_FROM` in `.env` (keep `MOCK_PROVIDERS=0`).
5. For images, run a tunnel to the **media port only** (`ngrok http 3002`) and set `PUBLIC_MEDIA_URL` to its https address. Without it, messages go as text only. **Never tunnel port 3001 or 5173:** the API has no login and shows callers' phone numbers.

The sandbox sends one message every 3 seconds, so a catalog arrives gradually. Check your account's allowance and charges. Real product photos go in `server/assets/products/<product-id>.png` (or `.jpg`); otherwise a labelled placeholder is generated.

## Demo script (about 4 minutes, works typed in mock mode)

1. `/owner` → **Shop details**: type `सोफा पर 1 साल की warranty है।` → **Approve and save**. (In mock mode, write it in the caller's language; there is no translation.) (With a Sarvam key you can record or upload audio instead.)
2. `/caller`: enter a WhatsApp number and call. The default greeting is Hindi (change it in `/setup`).
3. `Bhaiya, woh grey sofa available hai? Kal Indiranagar deliver kar sakte ho?` → price, stock, first open slot, free delivery.
4. `Blue sofa available hai?` → out of stock, two alternatives, restock status, catalog offer. `haan` → catalog on WhatsApp.
5. `warranty hai kya?` → answered from the shop details. `assembly free hai kya?` → "owner will get back to you"; it appears in **Questions**.
6. `grey wala` → `Book it` → when asked for a name, ask `size kya hai?` (answered, then asks the name again) → `Ravi` → `nahi` → `quantity galat hai` → `1` → `haan`.
7. `thank you` → the call ends and the call details go to the customer. The owner summary appears in **Summaries**.
8. **Questions**: say or type an answer → **Prepare message** → review → **Send on WhatsApp** or **Call back + WhatsApp copy** (the open caller screen rings, and the reply is also sent on WhatsApp).
9. **Bookings**: **Approve** → **Agent sends payment details** (demo UPI ID and sample QR) or **I'll handle it**.
10. Owner stock update: type or hold the mic: `blue sofa 5 December ko aayega` → **Confirm**. The next caller hears that date.
11. On another call, stay silent: a prompt after 6 s, and the call ends after 15 s.

Callbacks are simulated in the app, one-way (the agent speaks the owner's message and the call ends). Payment confirmation is not built. Voice input needs a Sarvam key; translation of owner replies and shop details needs a Gemini or Groq key. In mock mode the dashboard says when a reply was not translated, and a shop detail in another language is passed to the owner instead.
