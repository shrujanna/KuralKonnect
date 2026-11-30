import { authFetch } from '../lib/ws.js';
import { useCallback, useEffect, useState } from 'react';

// Visible interface copy is translated as one batch. Customer/shop entered content stays original.
export const OWNER_UI_COPY = [
  'Overview','Questions','Bookings','Summaries','Inventory','Shop details','Demand','WORKSPACE','SHOP WORKSPACE',
  'Chat demo','Call demo','Settings','Live connection','Reconnecting…','Summary language','Your shop today',
  'A clear view of the day.','Calls, customer requests and orders, together in one place.','Needs your reply',
  'Open customer requests','Bookings to review','Pending approval','Recent conversations','LATEST ACTIVITY','View all',
  'No conversations yet.','Questions for you','open','Nothing waiting. 🎉','Why:','Call details','done','Callback',
  'Question','Bad audio','Dropped call','Say or type your answer in any language','Speak answer','Prepare message',
  'Review before sending','Not translated (no language model available). Edit it yourself before sending.',
  'The numbers differ from what you said. Check them carefully.','Send in conversation','Send on WhatsApp',
  'Call back + WhatsApp copy','Mark done','I understood these changes','Confirm','Cancel','Understand',
  'Hold to speak','Recording…','Understanding…','Voice needs a Sarvam key.','No conversations yet.',
  'Product','Category','Colour','Size','Price','Stock','Back in stock on','Asked for, but couldn’t get (7 days)',
  'No unmet requests yet.','Shop details','Add shop details','Approve and save','Save settings','Providers',
  'Call greeting language','Chat greeting language','Speech-to-text','Text-to-speech','Language model',
  'WhatsApp','Change interface language','Speak to navigate','Listening…','Heard:','Could not understand that command.',
  'Translation unavailable. Check the language model configuration.','Original answer','Customer reply','View original',
  'Who handles payment?','Agent sends payment details',"I'll handle it",'Back','Approve','Reject','to approve','No bookings yet.',
  'Call summaries','No calls yet. Open the Caller screen and call the shop.','Call in progress…','Writing summary…',
  'Details sent to customer','Transcript','Audio files need a Sarvam key. Upload a .txt file instead.',
  'Listening to the file…','Use an audio file, .txt or .md (PDF and Word are not supported).','Could not save.',
  'Tell the agent about timings, warranty, returns, payment methods and so on. It answers general questions only from what you save here.',
  'Record shop details','Upload file','Check the text before saving. One fact per line, for example:\nWe are open 10 AM to 9 PM, all days.',
  'shop details to review','Remove','your answer','message to send','Call back','Question','Bad audio','Dropped call',
  'Inventory','Asked for, but couldn’t get (7 days)','No unmet requests yet.','No bookings yet.','Pending owner approval',
  'approved','rejected','pending','No calls yet.','No unmet requests yet.','Call in progress…','Writing summary…',
  'Too short. Hold the button while you speak.','Could not reach the server.','Mic is ready. Hold the button and speak.',
  'Microphone unavailable. Use the text box.','Recording…','No inventory changes found.',"Didn't understand:",
  'Seeded with sample history; live calls add to it. Restock what people actually ask for.',
  '…or type: "Grey sofa sold out" or "blue sofa 5 December ko aayega"','Translation service unavailable. Interface language remains English.',
  'Call summaries','to approve','Who handles payment?','Agent sends payment details',"I'll handle it",'Back','Approve','Reject',
  'Details sent to customer','Transcript','Record shop details','Upload file','No bookings yet.',
  'Owner summary language','Speech confidence threshold','Used for the first greeting in simulated calls, then the agent adapts to the caller.',
  'Used for the first greeting in in-app chats, then the agent adapts to the caller.','Below this, the agent asks the caller to repeat.',
  'Silence prompt (seconds)','End call after (seconds)','Simulate shop noise by default','Save settings','Saved ✓',
  'Speech-to-text','Text-to-speech','Providers','Owner summary language','…or type: "Grey sofa sold out" or "blue sofa 5 December ko aayega"',
  'I understood these changes',"Didn't understand:",'No inventory changes found.','Too short. Hold the button while you speak.',
  'Could not reach the server.','Mic is ready. Hold the button and speak.','Microphone unavailable. Use the text box.',
  'Tell the agent about timings, warranty, returns, payment methods and so on. It answers general questions only from what you save here.',
  'Check the text before saving. One fact per line, for example:\nWe are open 10 AM to 9 PM, all days.',
  'Audio files need a Sarvam key. Upload a .txt file instead.','Use an audio file, .txt or .md (PDF and Word are not supported).',
  'Could not save.','No bookings yet.','No calls yet. Open the Caller screen and call the shop.',
  'pending','approved','rejected','payment details shown in customer demo','owner follow-up shown in customer demo',
  'payment details sent by WhatsApp','owner follow-up sent by WhatsApp','customer was offline; details not delivered',
  'payment details pending delivery','owner follow-up pending delivery','Call in progress…','Writing summary…',
  'Understood changes','back in stock','not set','stock','price','reserved','caller asked for a','callers asked for a',
  'Complete','Conversation summary available','Customer conversation','WhatsApp','Summary language',
  'Changing interface language to','Opening','Call and chat summaries',
  'Speak to change interface language',
  'Back to dashboard',
  'Speak to KuralKonnect','Click the answer field for the question first, then speak.',
  'Transcript added to the answer for review.','Transcript added to shop details for review.',
  'Preparing inventory update for review…','Could not understand that update.','Inventory update is ready for review.',
  'Navigate · stock · replies · shop details',
  'There are no bookings pending approval.','There is {count} booking pending approval. Opening Bookings.',
  'There are {count} bookings pending approval. Opening Bookings.','There are no customer questions waiting.',
  'There is {count} customer question waiting. Opening Questions.','There are {count} customer questions waiting. Opening Questions.',
  'You have {count} booking waiting for approval.','You have {count} bookings waiting for approval.',
  'You have {count} customer question waiting for a reply.','You have {count} customer questions waiting for a reply.',
  "You're all caught up. Nothing needs your attention.",
];

// The list above repeats some strings; translate each once (the API accepts a limited batch).
const UNIQUE_COPY = [...new Set(OWNER_UI_COPY)];

export function useOwnerI18n() {
  const [lang, setLang] = useState(() => { try { return localStorage.getItem('kk-owner-ui-lang') || 'en-IN'; } catch { return 'en-IN'; } });
  const [map, setMap] = useState({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    setError('');
    if (lang === 'en-IN') { setMap({}); setLoading(false); return undefined; }
    const cacheKey = `kk-owner-ui-copy:${lang}`;
    try {
      const cached = JSON.parse(localStorage.getItem(cacheKey) || 'null');
      if (cached && OWNER_UI_COPY.every((s) => typeof cached[s] === 'string')) { setMap(cached); setLoading(false); return undefined; }
    } catch { /* stale cache */ }
    setLoading(true);
    authFetch('/api/owner/ui-translations', { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({ lang, strings:UNIQUE_COPY }) })
      .then(async (r) => { const j = await r.json(); if (!r.ok) throw new Error(j.error || 'Translation unavailable'); return j; })
      .then((j) => {
        if (!active) return;
        const next = Object.fromEntries(UNIQUE_COPY.map((s, i) => [s, j.strings[i]]));
        setMap(next);
        try { localStorage.setItem(cacheKey, JSON.stringify(next)); } catch { /* cache is optional */ }
      }).catch(() => { if (active) { setMap({}); setError('Translation service unavailable. Interface language remains English.'); } }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [lang]);
  const changeLang = useCallback((code) => {
    setMap({}); setError('');
    try { localStorage.setItem('kk-owner-ui-lang', code); } catch { /* preference just won't persist */ }
    setLang(code);
  }, []);
  const t = useCallback((text) => map[text] || text, [map]);
  return { uiLang:lang, setUiLang:changeLang, uiTranslationLoading:loading, uiTranslationError:error, t };
}
