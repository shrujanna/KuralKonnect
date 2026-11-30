# KuralKonnect

Multilingual AI phone salesperson for small Indian shops (prototype). The browser mic stands in for the phone line.
Design: `design.md` · Build plan: `implementation.md` · Status: `progress.md`.

## Online demo (Vercel)

Live: https://kuralkonnect.vercel.app

- `/owner`: sign up a furniture shop (empty dashboard), or use the demo shop **Sharma Furniture / sharma-demo**. Add products and delivery areas under **Inventory**.
- `/customer`: every shop's chat and simulated call. Chats are remembered in that browser.
- The server keeps nothing between requests. Shop data is in Upstash Redis (connect it under the Vercel project's **Storage**), and screens check for updates every 2.5 seconds.
- Settings: `SARVAM_API_KEY`, `GEMINI_API_KEY`, `GROQ_API_KEY`; optional `DAILY_MESSAGE_LIMIT` (default 600), `MAX_SHOPS`, `SESSION_SECRET`.
- This is a proof of concept: name-and-password sign-in, a public shop list, no real calls or WhatsApp messages. Do not enter real customer data.
- Check a running copy with `node server/scripts/smoke.mjs <url>`.

Sections below that mention port 3002, phone numbers, callbacks or entering keys in the web page describe the earlier single-server version.

## Run

Create a root `.env` from `.env.example` if you do not already have one, then add the provider keys you want to use. Do not replace an existing `.env` with the example file; it may contain your local credentials.

```bash
npm install
npm run voice-demo        # configured providers; server :3001, web :5173, media :3002
```

`npm run voice-demo` forces real-provider mode (`MOCK_PROVIDERS=0`) while keeping calls simulated and number-free. Restart it after changing `.env`. For a fully simulated demo, run `npm run demo`; it forces mock providers even if `.env` contains real keys. `npm run dev` also starts the server and web app in parallel and uses the mode configured in `.env`.

### One-command Docker POC

```bash
docker compose up --build
```

Open http://localhost:3000. The welcome page links to the owner dashboard and customer demo, shows warnings for unavailable providers, and accepts optional provider credentials. Docker starts without `.env` or third-party API keys. The default demo owner credentials are **Sharma Furniture** / **sharma-demo**. Set `DEMO_OWNER_NAME` and `DEMO_OWNER_PASSWORD` in the shell or Compose `.env` file to change them.

The welcome page accepts Sarvam, ElevenLabs (plus voice ID), Gemini/Groq, and Twilio credentials. Submitting the form requires the demo owner name and password. Credentials are sent to the server and kept in memory only; they are cleared when the container restarts, so enter them again or configure them as deployment environment variables for durable operation. Use HTTPS when entering secrets on a deployed instance. This is a POC access gate, not production secret management.

#### What works without API keys?

With no keys configured, the app starts with sample shop and inventory data, and falls back to local rule-based intent handling, response templates, and simulated integrations. Visitors can type customer questions, explore the in-app chat or call flows, make demo bookings, and see shared changes in the owner dashboard. Data is saved in the Docker volume. When provider credentials are configured, the app selects the corresponding real providers.

The primary customer experience is KuralKonnect's own WhatsApp-style in-app chat and simulated browser call; these do not need Twilio. Provider-backed features need their corresponding server-side keys. Without them, customer voice recording/transcription is unavailable (use typed input), flexible AI interpretation and automatic translation are unavailable, and replies may use the visitor's browser speech voice. The welcome page lists unavailable provider features. Add the relevant keys to the welcome form or deployment environment to enable them. Twilio is only needed for optional delivery to external WhatsApp numbers; it also requires a WhatsApp-enabled sender and customer phone numbers.

Owner edits, bookings, conversations, settings, and shop details are saved to the `kuralkonnect-data` Docker volume and survive container restarts. `docker compose down` keeps that volume. `docker compose down -v` removes it and resets the demo data. The POC login is only a simple demo gate; it is not production authentication.

### Voice setup

- `SARVAM_API_KEY` enables speech recognition and Sarvam voice for the chat and call demos.
- `GEMINI_API_KEY` or `GROQ_API_KEY` enables intent parsing, language detection, and translation for spoken owner replies.
- `ELEVENLABS_API_KEY` enables ElevenLabs voice replies in the owner dashboard. Set `ELEVENLABS_VOICE_ID` to `EXAVITQu4vr4xnSDxMaL` (Sarah, the configured warm female voice) and keep `ELEVENLABS_TTS_MODEL=eleven_v4_turbo`.
- Owner talk-back tries ElevenLabs first and falls back to the browser voice if ElevenLabs audio is unavailable. Chat and call audio continue using Sarvam, then the browser voice as fallback.
- Keep API keys in the server-side root `.env`; do not put them in web code. If you use a restricted ElevenLabs key, allow text-to-speech access.

- Owner dashboard: http://localhost:5173/owner (setup at `/setup`; demo access is Sharma Furniture / sharma-demo unless overridden)
- Customer shop directory: http://localhost:5173/customer
- In-app chat: http://localhost:5173/chat. It has a WhatsApp-inspired layout, needs no number, and supports typed chat in mock mode. With providers enabled, hold the mic button to record a voice message; replies can be read aloud with Sarvam or the browser voice.
- Simulated browser call: http://localhost:5173/caller. It uses your browser's mic and speakers and needs no phone number. Mock mode uses typing; voice transcription needs a Sarvam key.
- The owner can answer an active in-app chat or simulated call from **Questions**. These number-free in-app flows do not send messages to a phone.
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
2. Open `/chat` and **Start chat**. The default greeting is Hindi (change it in `/setup`).
3. Type `Bhaiya, woh grey sofa available hai? Kal Indiranagar deliver kar sakte ho?` → see price, stock, delivery slot and product card.
4. Ask `warranty hai kya?` → answered from shop details. Ask `assembly free hai kya?` → it appears in **Questions**.
5. In **Questions**, prepare a reply and choose **Send in conversation** while the chat is active.
6. Ask about the grey sofa again, then `Book it` → provide delivery details and name → confirm the read-back.
7. In **Bookings**, approve the order. The owner summary appears in **Summaries**.
8. Owner stock update: type `blue sofa 5 December ko aayega` → **Confirm**. Ask about the blue sofa in a new chat to see the restock date.
9. Open `/caller` to try the simulated browser call. In mock mode, use the text box; with a Sarvam key, allow the mic and speak. No phone number is used.

In-app chats and browser calls are simulations, not WhatsApp messages or cellular calls. Voice-message transcription needs a Sarvam key; replies can use browser speech without provider keys. Translation of owner replies and shop details needs a Gemini or Groq key. Payment confirmation is not built.
