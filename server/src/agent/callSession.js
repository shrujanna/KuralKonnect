// Call state machine. The LLM only classifies/extracts; every fact in a reply comes from inventory.
import { store, nextId } from '../state/store.js';
import { LANGS, normLang, lexicalYesNo } from './langs.js';
import { say, render } from './replies.js';
import { moneyDisplay } from './numbers.js';
import { findNoteByKeywords } from '../state/shopNotes.js';
import { productImagePath } from '../media/images.js';
import { matchProduct, matchLocality, pickFromCandidates } from './matcher.js';
import {
  avail, alternatives, inStockInCategory, resolveDate, findSlot, slotLabel, createOrder,
  restockDate, dateText, catalogItems, groupOf,
} from './inventory.js';
import { logDemand } from './demand.js';
import { llm, synthesize, sender } from '../providers/index.js';

const IGNORE_PLACES = /^(bengaluru|bangalore|blr|home|ghar|house|my (home|place|house)|office)$/i;
const HANDOFF_INTENTS = { bargain: 'bargaining', complaint: 'complaint', ask_human: 'asked for a human' };
// Questions that owner-approved shop details may answer.
const INFO_INTENTS = ['general_query', 'payment_question', 'out_of_scope'];
const LOOKS_LIKE_QUESTION = /\?|^\s*(what|how|which|when|where|why|is|are|can|do|does|will)\b|\b(kya|kitna|kitne|kitni|kab|kaun|kahan|kaise)\b/i;
const EARLIEST_DELIVERY = /\b(earliest|soonest|as soon as possible|as early as possible|first available|when can (?:you|we) deliver|when can it arrive|jaldi se jaldi|jald se jald|sabse (?:jaldi|pehle))\b/i;
const GREETING = /^(?:hi|hello|hey|hiya|namaste|namaskar|salaam|assalamu alaikum|good morning|good afternoon|good evening|नमस्ते|नमस्कार|ನಮಸ್ಕಾರ|ನಮಸ್ತೆ|வணக்கம்|నమస్కారం|নমস্কার|হ্যালো|നമസ്കാരം|ഹലോ|ਸਤ ਸ੍ਰੀ ਅਕਾਲ|ਨਮਸਤੇ|નમસ્તે|નમસ્કાર|ନମସ୍କାର)[\s!,.?।॥]*$/iu;
const BROWSE_PHRASES = [
  'what do you have', 'what have you got', 'what do you sell', 'what products do you have', 'what products are available',
  'what items do you have', 'what items are available', 'what can i buy', 'show me what you have', 'show me products',
  'show me items', 'show me options', 'show me the catalog', 'show me the catalogue', 'available products',
  'what is available', "what's available", 'what is in stock', 'kya available hai', 'aapke paas kya hai',
  'ನಿಮ್ಮಲ್ಲಿ ಏನಿದೆ', 'ಏನು ಲಭ್ಯವಿದೆ', 'என்ன கிடைக்கும்', 'మీ దగ్గర ఏముంది', 'আপনাদের কী আছে',
  'നിങ്ങളുടെ പക്കൽ എന്തുണ്ട്', 'તમારી પાસે શું છે', 'ਤੁਹਾਡੇ ਕੋਲ ਕੀ ਹੈ', 'ଆପଣଙ୍କ ପାଖରେ କଣ ଅଛି',
];
const wantsProductBrowse = (text) => {
  const normalized = String(text).toLowerCase().replace(/[?!.,]/g, ' ').replace(/\s+/g, ' ').trim();
  return BROWSE_PHRASES.some((phrase) => normalized.includes(phrase));
};

export class CallSession {
  /** @param {object} opts  {id, startLang, phone, now} */
  constructor({ id = nextId('CALL'), startLang, phone = null, channel = 'call', now = () => new Date() } = {}) {
    this.now = now;
    this.settings = { ...store.settings };
    const channelStartLang = channel === 'chat' ? this.settings.chatStartLang : this.settings.callStartLang;
    const start = normLang(startLang || channelStartLang || this.settings.startLang);
    this.call = {
      id, channel, startedAt: Date.now(), endedAt: null, startLang: start, mainLang: start, status: 'active',
      turns: [], flags: [], summaries: {}, needsIds: [], orderId: null, summarySent: false, callbackPromised: false,
      phone, answers: [], questions: [], catalogSent: null, detailsMessageId: null,
      noise: false, discussed: [],
    };
    this.cart = { productId: null, qty: null, locality: null, dateISO: null, timeOfDay: null, slot: null, name: null };
    this.pending = null; // {type:'choose'|'alt'|'confirm'|'which'|'name'|'summary'|'slotOffer', ...}
    this.focus = null; // product currently under discussion
    this.failCount = 0;
    this.langVotes = [];
    this.queue = Promise.resolve();
    this.timers = {};
    this.ended = false;
    this.cb = {}; // callbacks: onAgent(turn), onCard(card), onEnded()
    store.addCall(this.call);
  }

  on(cb) { this.cb = cb; return this; }

  /** Everything needed to continue this conversation in a later request (the call itself is saved with the store). */
  snapshot() {
    const keepSlot = (o) => (o?.slot ? { ...o, slot: o.slot.id } : o);
    return {
      settings: this.settings, cart: keepSlot(this.cart), pending: keepSlot(this.pending), focus: this.focus?.id || null,
      failCount: this.failCount, langVotes: this.langVotes.slice(-4), ended: this.ended, closing: !!this.closing,
    };
  }

  static restore(call, data) {
    const s = Object.create(CallSession.prototype);
    // Slots and products must be the store's own objects, so bookings update the saved data.
    const slot = (id) => store.slots.find((x) => x.id === id) || null;
    const cart = { ...data.cart, slot: data.cart.slot ? slot(data.cart.slot) : null };
    let pending = data.pending ? { ...data.pending } : null;
    if (pending?.slot) { pending.slot = slot(pending.slot); if (!pending.slot) pending = null; }
    if (pending?.ids) pending.ids = pending.ids.filter((id) => store.product(id));
    if (pending?.type === 'choose' && !pending.ids.length) pending = null;
    Object.assign(s, {
      now: () => new Date(), call, settings: data.settings, cart, pending,
      focus: (data.focus && store.product(data.focus)) || null,
      failCount: data.failCount, langVotes: data.langVotes, ended: data.ended, closing: data.closing,
      queue: Promise.resolve(), timers: {}, cb: {},
    });
    return s;
  }

  // ---------- public API ----------
  async start() {
    const reply = say(this.call.startLang, 'greet');
    await this.agentSay([reply]);
  }

  /** Serialise utterances so overlapping audio can't interleave state changes. */
  handleUtterance(stt) {
    const run = () => this._handleUtterance(stt);
    this.queue = this.queue.then(run, run);
    return this.queue;
  }

  /** Client reports agent audio finished playing: only now do silence timers run. */
  agentDonePlaying() { this.startSilenceTimers(); }

  /**
   * The caller is doing something, so they are not silent.
   * 'speaking' stops the clock until the clip arrives; 'idle' (clip discarded) and 'typing' restart it.
   */
  callerActivity(kind) {
    if (this.ended) return;
    if (kind === 'speaking') {
      this.clearTimers();
      this.timers.guard = setTimeout(() => this.startSilenceTimers(), 30000); // in case the clip never arrives
    } else if (kind === 'idle') {
      this.clearTimers();
      this.startSilenceTimers();
    } else if (kind === 'typing' && this.silenceActive) {
      this.clearTimers();
      this.startSilenceTimers();
    }
  }

  async end(reason = 'caller_ended') {
    if (this.ended) return;
    this.ended = true;
    this.clearTimers();
    const c = this.call;
    c.endedAt = Date.now();
    c.status = reason === 'silence' ? 'dropped' : c.callbackPromised ? 'handoff' : 'completed';
    if (reason === 'silence') this.flag('dropped (silence)');
    store.touchCall(c);
    this.cb.onEnded?.(c);
    await this.finalizeSummary();
  }

  // ---------- core ----------
  async _handleUtterance({ text, lang, confidence, typed = false }) {
    if (this.ended) return;
    this.clearTimers();
    const clean = String(text || '').trim();
    const thr = this.settings.confThreshold;
    // Typed text has no ASR uncertainty.
    const conf = typed ? 1 : confidence ?? 0;

    if (!clean || conf < thr) return this.handleNoise(clean, conf);
    this.failCount = 0;

    const ctx = this.nluContext();
    const nlu = await llm.parseUtterance(clean, ctx);
    const langs = this.turnLangs(nlu, lang);
    // A name or a two-word English phrase ("Book it") says little about the caller's language.
    const weak = this.pending?.type === 'name' || (this.langVotes.length > 0 && langs.length === 1 && langs[0] === 'en-IN' && clean.split(/\s+/).length <= 2);
    if (!weak) this.updateMainLang(langs, lang);
    this.addTurn({ who: 'caller', text: clean, lang: langs[0] || this.call.mainLang, langMix: langs, sentences: nlu.sentences, confidence: conf, intent: nlu.intent });

    const replies = await this.route(nlu, clean);
    await this.agentSay(replies);
  }

  nluContext() {
    return {
      mainLang: this.call.mainLang,
      pendingType: this.pending?.type || null,
      currentProduct: this.focus ? this.focus.name : null,
      cart: { product: this.cart.productId ? store.product(this.cart.productId)?.name : null, qty: this.cart.qty, locality: this.cart.locality?.name || null },
      options: this.pending?.ids ? this.pending.ids.map((id) => store.product(id).name) : null,
      shopNotes: store.shopNotes.map((n) => ({ id: n.id, text: n.text })),
    };
  }

  async handleNoise(clean, conf) {
    this.failCount += 1;
    this.flag(`unclear audio (conf ${conf.toFixed(2)})`);
    this.addTurn({ who: 'caller', text: clean || '…', lang: this.call.mainLang, langMix: [], confidence: conf, noise: true });
    const lang = this.call.mainLang;
    if (this.failCount >= 2) {
      this.needs('audio', 'Caller could not be understood (audio unclear twice). Please call back.');
      this.call.callbackPromised = true;
      await this.agentSay([say(lang, 'noiseCallback')]);
    } else {
      await this.agentSay([say(lang, 'unclear')]);
    }
  }

  turnLangs(nlu, sttLang) {
    const set = new Set();
    for (const s of nlu.sentences || []) s.langs?.forEach((l) => set.add(l));
    if (!set.size && nlu.mainLang) set.add(nlu.mainLang);
    if (!set.size && sttLang) set.add(normLang(sttLang, null));
    const arr = [...set].filter(Boolean);
    // Put the dominant (non-English) language first for the badge.
    const main = nlu.mainLang && arr.includes(nlu.mainLang) ? nlu.mainLang : arr.find((l) => l !== 'en-IN') || arr[0];
    return main ? [main, ...arr.filter((l) => l !== main)] : [];
  }

  /** Reply language = dominant language of the call, with hysteresis so one stray sentence doesn't flip it. */
  updateMainLang(langs, sttLang) {
    const dom = langs[0] || (sttLang ? normLang(sttLang, null) : null);
    if (!dom) return;
    this.langVotes.push(dom);
    const last2 = this.langVotes.slice(-2);
    const firstTurn = this.langVotes.length === 1;
    if (firstTurn || (last2.length === 2 && last2[0] === last2[1])) this.call.mainLang = dom;
    // English-only turn from a caller who started in another language: keep the mixed-language main unless it repeats.
  }

  // ---------- routing ----------
  async route(nlu, raw) {
    const lang = this.call.mainLang;
    const e = nlu.entities;
    const yn = lexicalYesNo(raw);
    const p = this.pending;

    // Greetings are social turns, not product questions that need an owner handoff.
    if (GREETING.test(String(raw).trim())) return [say(lang, 'greetingResponse')];
    // Broad product-browsing requests should show the in-stock catalog in the app.
    if (wantsProductBrowse(raw)) {
      const replies = await this.sendCatalog(e.category, true);
      return [...replies, ...(['name', 'confirm', 'field'].includes(p?.type) ? await this.reprompt() : [])];
    }

    // A side question during booking: answer it, then repeat what we were waiting for.
    if (['name', 'confirm', 'field'].includes(p?.type) && INFO_INTENTS.includes(nlu.intent) && yn === null) {
      return [...await this.answerFromNotes(nlu, raw), ...await this.reprompt()];
    }

    // Pending-state handlers first (deterministic yes/no where it matters).
    if (p?.type === 'moreQuestions') {
      if (yn === 'no' || ['goodbye', 'accept_summary', 'decline_summary'].includes(nlu.intent)) {
        this.pending = { type: 'closeConfirm' };
        return [say(lang, 'mayEndCall')];
      }
      if (yn === 'yes') { this.pending = null; return [say(lang, 'askOtherQuestion')]; }
      this.pending = null;
      return this.route(nlu, raw);
    }
    if (p?.type === 'closeConfirm') {
      if (yn === 'yes') return this.close();
      if (yn === 'no') { this.pending = null; return [say(lang, 'askOtherQuestion')]; }
      if (LOOKS_LIKE_QUESTION.test(raw)) { this.pending = null; return this.route(nlu, raw); }
      return [say(lang, 'mayEndCall')];
    }
    // If we're asking for a preferred date and the caller asks for the earliest,
    // look up the soonest open slot and ask whether to use it.
    if (EARLIEST_DELIVERY.test(raw)) return this.offerEarliestSlot();
    if (p?.type === 'confirm') return this.onConfirm(yn, nlu, raw);
    if (p?.type === 'name' && !HANDOFF_INTENTS[nlu.intent]) return this.onName(nlu, raw);
    if (p?.type === 'which' && !HANDOFF_INTENTS[nlu.intent]) return this.onWhich(nlu, raw);
    if (p?.type === 'slotOffer' && !HANDOFF_INTENTS[nlu.intent]) {
      if (yn === 'yes') {
        this.cart.slot = p.slot; this.cart.dateISO = p.slot.date; this.pending = null;
        return this.cart.productId ? this.advanceBooking() : [say(lang, 'askProduct')];
      }
      if (yn === 'no') { this.pending = null; return [say(lang, 'askDate')]; }
    }

    if (HANDOFF_INTENTS[nlu.intent]) return this.handoff(HANDOFF_INTENTS[nlu.intent], raw);
    if (INFO_INTENTS.includes(nlu.intent)) return this.answerFromNotes(nlu, raw);
    if (nlu.intent === 'request_catalog') return this.sendCatalog(e.category);

    // "Shall I send a catalog?"
    if (p?.type === 'alt' && p.catalog && yn && !e.choice && !/\b(book|order)\b|बुक/i.test(raw)) {
      const named = pickFromCandidates(p.ids.map((id) => store.product(id)), { phrase: e.product || '', colour: e.colour || '', raw });
      if (yn === 'yes' && !named) {
        this.pending = p.ids.length ? { type: 'alt', ids: p.ids } : null;
        return this.sendCatalog(p.catalog);
      }
      if (yn === 'no' && !named && raw.trim().split(/\s+/).length <= 3) {
        this.pending = p.ids.length ? { type: 'alt', ids: p.ids } : null;
        return [say(lang, 'askProduct')];
      }
    }

    if (p?.type === 'field') {
      // Answer to "which area / how many / which day": fill that field and carry on booking.
      this.pending = null;
      if (p.field === 'qty' && !e.quantity) { const d = raw.match(/\b(\d{1,2})\b/); if (d) e.quantity = Number(d[1]); }
      if (e.locality) { const r = matchLocality(store.localities, e.locality); if (r?.unlisted) return this.handoff(`unlisted locality: ${r.unlisted}`, raw); }
      if (this.applyDate(e) === 'outOfRange') return this.handoff('delivery date outside the available slots', raw);
      this.applyBookingEntities(e);
      return this.advanceBooking();
    }

    // A locality we don't serve -> owner callback (never promise delivery there).
    if (e.locality && !IGNORE_PLACES.test(e.locality)) {
      const r = matchLocality(store.localities, e.locality);
      if (r?.unlisted) return this.handoff(`unlisted locality: ${r.unlisted}`, raw);
    }

    // Choosing between named options (ambiguity or alternatives).
    if ((p?.type === 'choose' || p?.type === 'alt') && (nlu.intent === 'choose_option' || e.choice || e.product || e.colour || yn === 'yes')) {
      const cands = p.ids.map((id) => store.product(id));
      let chosen = pickFromCandidates(cands, { phrase: e.product || '', colour: e.colour || '', raw, choice: e.choice });
      if (!chosen && yn === 'yes' && cands.length === 1) chosen = cands[0];
      if (chosen) { this.pending = null; return this.presentProduct(chosen, e, true); }
    }

    switch (nlu.intent) {
      case 'goodbye': case 'accept_summary': case 'decline_summary':
        this.pending = { type: 'moreQuestions' };
        return [say(lang, 'anyMoreQuestions')];
      case 'confirm_yes':
        if (this.focus && avail(this.focus) > 0) return this.startBooking(e); // "haan, book kar do"
        return [say(lang, 'askProduct')];
      case 'confirm_no': return [say(lang, 'askProduct')];
      case 'book_order':
        // "Book it" while we are offering alternatives to a sold-out item: ask which one.
        if (this.pending?.type === 'alt' && this.pending.ids.length > 1 && this.focus && avail(this.focus) <= 0) {
          const [a, b] = this.pending.ids.map((id) => store.product(id));
          return [say(lang, 'ambiguous', { a: a.name, b: b.name })];
        }
        return this.startBooking(e);
      case 'provide_details':
      case 'provide_name':
        if (this.cart.productId) { this.applyBookingEntities(e); return this.advanceBooking(); }
        return this.lookup(nlu, raw);
      case 'ask_detail': return this.answerDetail(nlu, raw);
      case 'ask_delivery': return this.answerDelivery(e);
      case 'ask_price': case 'check_availability': case 'choose_option': case 'correct_detail':
      default:
        return this.lookup(nlu, raw);
    }
  }

  // ---------- product lookup ----------
  resolveProduct(e, raw, preferFocus = false) {
    const hasQuery = !!(e.product || e.colour);
    if (hasQuery) {
      const m = matchProduct(store.products, { phrase: e.product || '', colour: e.colour || '', raw });
      // Follow-up questions ("what size?") refer to the product under discussion unless a specific other one is named.
      if (preferFocus && this.focus && m.status !== 'match') return { status: 'match', product: this.focus, fromFocus: true };
      if (m.status !== 'none' || !this.focus) return m;
    }
    if (this.focus) return { status: 'match', product: this.focus, fromFocus: true };
    return { status: 'none' };
  }

  async lookup(nlu, raw) {
    const lang = this.call.mainLang;
    const e = nlu.entities;
    const m = this.resolveProduct(e, raw);

    if (m.status === 'ambiguous') {
      const [a, b] = m.candidates;
      this.pending = { type: 'choose', ids: m.candidates.slice(0, 2).map((x) => x.id) };
      this.card('product', { product: this.pub(a) }); this.card('product', { product: this.pub(b) });
      return [say(lang, 'ambiguous', { a: a.name, b: b.name })];
    }
    if (m.status === 'none') {
      if (m.category) return this.noSuchProduct(m);
      return [say(lang, 'askProduct')];
    }
    if (e.quantity) this.cart.qty = e.quantity;
    return this.presentProduct(m.product, e, false);
  }

  /** e.g. "green sofa": not stocked at all. Offer in-stock items of that category and log the demand. */
  noSuchProduct(m) {
    const lang = this.call.mainLang;
    const label = `${m.label[0].toUpperCase()}${m.label.slice(1)}`;
    logDemand({ callId: this.call.id, label, available: false, outcome: 'enquiry' });
    const alts = inStockInCategory(m.category, 2);
    alts.forEach((a) => this.card('product', { product: this.pub(a) }));
    const key = alts.length === 2 ? 'outOfStock2' : alts.length === 1 ? 'outOfStock1' : 'outOfStock0';
    if (!alts.length) {
      this.call.questions.push(`Wants a ${label}`);
      this.needs('question', `Caller asked for ${label}, which is not in the catalogue.`, { question: `Do we have a ${label}?` });
    }
    const out = [say(lang, key, { product: label, alt1: alts[0]?.name, price1: alts[0]?.price, alt2: alts[1]?.name, price2: alts[1]?.price })];
    return [...out, ...this.offerAlternatives(alts, m.category)];
  }

  offerAlternatives(alts, category) {
    const catalog = this.call.phone && catalogItems(category).length ? category : null;
    this.pending = alts.length || catalog ? { type: 'alt', ids: alts.map((a) => a.id), catalog } : null;
    return catalog ? [say(this.call.mainLang, 'offerCatalog')] : [];
  }

  async presentProduct(p, e, afterChoice) {
    const lang = this.call.mainLang;
    this.focus = p;
    if (!this.call.discussed.includes(p.id)) this.call.discussed.push(p.id);
    this.cart.productId = p.id;
    this.card('product', { product: this.pub(p) });

    // Remember details the caller gave in the same breath ("kal Indiranagar deliver kar sakte ho?")
    const loc = this.applyLocality(e);
    if (loc?.unlisted) return this.handoff(`unlisted locality: ${loc.unlisted}`, '');
    const dateRes = this.applyDate(e);
    if (dateRes === 'outOfRange') return this.handoff('delivery date outside the available slots', '');

    if (avail(p) <= 0) {
      logDemand({ callId: this.call.id, label: p.name, productId: p.id, available: false, outcome: 'enquiry' });
      const alts = alternatives(p, 2);
      alts.forEach((a) => this.card('product', { product: this.pub(a) }));
      const key = alts.length === 2 ? 'outOfStock2' : alts.length === 1 ? 'outOfStock1' : 'outOfStock0';
      if (!alts.length) this.needs('question', `${p.name} is out of stock and no alternative found.`, { question: `When can the caller get a ${p.name}?` });
      const restock = restockDate(p, this.now());
      return [
        say(lang, key, { product: p.name, alt1: alts[0]?.name, price1: alts[0]?.price, alt2: alts[1]?.name, price2: alts[1]?.price }),
        restock ? say(lang, 'restockOn', { date: dateText(restock, lang) }) : say(lang, 'restockUnknown'),
        ...this.offerAlternatives(alts, groupOf(p) === 'others' ? p.category : groupOf(p)),
      ];
    }
    logDemand({ callId: this.call.id, label: p.name, productId: p.id, available: true, outcome: 'enquiry' });

    const out = [];
    if (this.cart.qty && this.cart.qty > avail(p)) { out.push(say(lang, 'onlyStock', { stock: avail(p) })); this.cart.qty = null; }
    if (!this.cart.locality) {
      out.push(say(lang, 'inStockNoLoc', { product: p.name, price: p.price, stock: avail(p) }));
      return out;
    }
    const slot = this.pickSlot();
    if (slot.status === 'outOfRange') return this.handoff('delivery date outside the available slots', '');
    if (slot.status === 'none') return this.handoff('no delivery slot open', '');
    const slotText = slotLabel(slot.slot, lang, this.now());
    if (!slot.exact) {
      this.pending = { type: 'slotOffer', slot: slot.slot };
      out.push(say(lang, 'slotFull', { slot: slotText }));
      return out;
    }
    out.push(say(lang, 'inStock', { product: p.name, price: p.price, stock: avail(p), slot: slotText, delivCharge: this.cart.locality.charge }));
    return out;
  }

  pub(p) {
    return { id: p.id, name: p.name, category: p.category, colour: p.colour, size: p.size, material: p.material, price: p.price, stock: avail(p), photo: p.photo };
  }

  applyLocality(e) {
    if (!e.locality || IGNORE_PLACES.test(e.locality)) return null;
    const r = matchLocality(store.localities, e.locality);
    if (r?.ok) { this.cart.locality = r.ok; return r; }
    return r;
  }
  applyDate(e) {
    if (e.timeOfDay) this.cart.timeOfDay = e.timeOfDay;
    if (!e.date) return null;
    const iso = resolveDate(e.date, this.now());
    if (!iso) return null;
    this.cart.dateISO = iso;
    const s = findSlot({ dateISO: iso, timeOfDay: this.cart.timeOfDay });
    return s.status === 'outOfRange' ? 'outOfRange' : null;
  }
  pickSlot() {
    if (this.cart.slot && this.cart.slot.booked < this.cart.slot.capacity) return { status: 'ok', slot: this.cart.slot, exact: true };
    return findSlot({ dateISO: this.cart.dateISO, timeOfDay: this.cart.timeOfDay });
  }

  offerEarliestSlot() {
    const lang = this.call.mainLang;
    const result = findSlot();
    if (result.status === 'none') return this.handoff('no delivery slot open', '');
    this.pending = { type: 'slotOffer', slot: result.slot };
    return [say(lang, 'earliestSlot', { slot: slotLabel(result.slot, lang, this.now()) })];
  }

  // ---------- follow-ups (inventory only) ----------
  answerDetail(nlu, raw) {
    const lang = this.call.mainLang;
    const e = nlu.entities;
    const m = this.resolveProduct(e, raw, true);
    if (m.status === 'ambiguous') return this.lookup(nlu, raw);
    if (m.status !== 'match') return [say(lang, 'askProduct')];
    const p = m.product;
    this.focus = p;
    this.card('product', { product: this.pub(p) });
    switch (e.detail) {
      case 'size': return [say(lang, 'detailSize', { product: p.name, v: p.size })];
      case 'material': return [say(lang, 'detailMaterial', { product: p.name, v: p.material })];
      case 'colour': return [say(lang, 'detailColour', { product: p.name, v: p.colour })];
      case 'stock': return [say(lang, 'detailStock', { product: p.name, v: avail(p) })];
      case 'price': return [say(lang, 'price', { product: p.name, price: p.price })];
      case 'delivery_charge': return this.answerDelivery(e);
      default: return this.answerFromNotes(nlu, e.question || raw);
    }
  }

  answerDelivery(e) {
    const lang = this.call.mainLang;
    const loc = this.applyLocality(e);
    if (loc?.unlisted) return this.handoff(`unlisted locality: ${loc.unlisted}`, '');
    if (!this.cart.locality) return [say(lang, 'askLocality')];
    const l = this.cart.locality;
    return [say(lang, 'deliveryInfo', { locality: l.name, delivCharge: l.charge })];
  }

  // ---------- booking ----------
  startBooking(e) {
    const lang = this.call.mainLang;
    const p = this.focus;
    if (!p) return [say(lang, 'askProduct')];
    if (avail(p) <= 0) return this.presentProduct(p, e, false);
    this.cart.productId = p.id;
    this.applyBookingEntities(e);
    const loc = e.locality ? matchLocality(store.localities, e.locality) : null;
    if (loc?.unlisted) return this.handoff(`unlisted locality: ${loc.unlisted}`, '');
    if (this.applyDate(e) === 'outOfRange') return this.handoff('delivery date outside the available slots', '');
    return this.advanceBooking();
  }

  applyBookingEntities(e) {
    if (e.quantity) this.cart.qty = e.quantity;
    if (e.locality) this.applyLocality(e);
    this.applyDate(e);
    if (e.name) this.cart.name = e.name;
  }

  /** Ask for the next missing field; when all are known, read back. Only that field is asked. */
  advanceBooking() {
    const lang = this.call.mainLang;
    const c = this.cart;
    const p = store.product(c.productId);
    if (!p) return [say(lang, 'askProduct')];
    if (avail(p) <= 0) return this.presentProduct(p, {}, false);
    if (!c.qty) c.qty = 1; // default quantity; read back before booking anyway
    if (c.qty > avail(p)) { const s = avail(p); c.qty = null; this.pending = null; return [say(lang, 'onlyStock', { stock: s }), say(lang, 'askQty')]; }
    if (!c.locality) { this.pending = { type: 'field', field: 'locality' }; return [say(lang, 'askLocality')]; }
    if (!c.dateISO && !c.slot) { this.pending = { type: 'field', field: 'date' }; return [say(lang, 'askDate')]; }
    const s = this.pickSlot();
    if (s.status === 'outOfRange') return this.handoff('delivery date outside the available slots', '');
    if (s.status === 'none') return this.handoff('no delivery slot open', '');
    if (!s.exact) { this.pending = { type: 'slotOffer', slot: s.slot }; return [say(lang, 'slotFull', { slot: slotLabel(s.slot, lang, this.now()) })]; }
    c.slot = s.slot;
    if (!c.name) { this.pending = { type: 'name' }; return [say(lang, 'askName')]; }
    return this.readBack();
  }

  readBack() {
    const lang = this.call.mainLang;
    const c = this.cart;
    const p = store.product(c.productId);
    const total = p.price * c.qty + c.locality.charge;
    this.pending = { type: 'confirm' };
    const r = say(lang, 'readback', { qty: c.qty, product: p.name, total, slot: slotLabel(c.slot, lang, this.now()), locality: c.locality.name });
    this.card('readback', { product: this.pub(p), qty: c.qty, price: p.price, delivery: c.locality.charge, total, slot: slotLabel(c.slot, 'en-IN', this.now()), locality: c.locality.name, name: c.name });
    return [r];
  }

  /** Repeat whatever the booking is waiting for. */
  async reprompt() {
    const lang = this.call.mainLang;
    const p = this.pending;
    if (p?.type === 'name') return [say(lang, 'askName')];
    if (p?.type === 'confirm') return this.readBack();
    if (p?.type === 'field') return [say(lang, { locality: 'askLocality', date: 'askDate', qty: 'askQty' }[p.field])];
    return [];
  }

  async onName(nlu, raw) {
    const e = nlu.entities;
    const lang = this.call.mainLang;
    // A question is not a name: answer it and ask for the name again.
    if (!e.name && nlu.intent !== 'provide_name') {
      if (nlu.intent === 'request_catalog') return [...await this.sendCatalog(e.category), ...await this.reprompt()];
      if (nlu.intent === 'ask_delivery' || e.detail === 'delivery_charge') return [...await this.answerDelivery(e), ...await this.reprompt()];
      if (['ask_detail', 'ask_price'].includes(nlu.intent)) {
        const detail = nlu.intent === 'ask_price' ? 'price' : e.detail;
        return [...await this.answerDetail({ ...nlu, entities: { ...e, detail } }, raw), ...await this.reprompt()];
      }
      if (LOOKS_LIKE_QUESTION.test(raw)) return [...await this.answerFromNotes(nlu, raw), ...await this.reprompt()];
      if (['check_availability', 'bargain', 'goodbye'].includes(nlu.intent) && raw.trim().split(/\s+/).length > 3) return [say(lang, 'askName')];
    }
    let name = e.name || (nlu.intent === 'provide_name' || !raw.includes('?') ? raw.trim() : null);
    name = name && name.replace(/^(my name is|i am|i'm|mera naam|naam)\s+/i, '').trim().slice(0, 40);
    if (!name || name.split(/\s+/).length > 4) return [say(this.call.mainLang, 'askName')];
    this.cart.name = name.replace(/\b\w/g, (m) => m.toUpperCase());
    this.pending = null;
    return this.advanceBooking();
  }

  async onConfirm(yn, nlu, raw) {
    const lang = this.call.mainLang;
    // "Clear yes" only: lexical yes AND not a contradicting NLU intent.
    const yes = yn === 'yes' || (yn === null && nlu.intent === 'confirm_yes');
    const no = yn === 'no' || (yn === null && nlu.intent === 'confirm_no');
    if (HANDOFF_INTENTS[nlu.intent] && !yes) return this.handoff(HANDOFF_INTENTS[nlu.intent], raw);
    if (yes) return this.placeOrder();
    if (no) { this.pending = { type: 'which' }; return [say(lang, 'askWhich')]; }
    // Corrections volunteered instead of a plain no ("nahi, Whitefield")
    if (nlu.intent === 'correct_detail' || nlu.entities.quantity || nlu.entities.locality || nlu.entities.date) return this.onWhich(nlu, raw);
    return this.readBack(); // not clear: read back again, never assume
  }

  onWhich(nlu, raw) {
    const lang = this.call.mainLang;
    const e = nlu.entities;
    const before = JSON.stringify([this.cart.qty, this.cart.locality?.name, this.cart.dateISO, this.cart.productId]);
    if (e.quantity) this.cart.qty = e.quantity;
    if (e.locality) {
      const r = this.applyLocality(e);
      if (r?.unlisted) return this.handoff(`unlisted locality: ${r.unlisted}`, '');
    }
    if (e.date || e.timeOfDay) {
      this.cart.slot = null;
      if (this.applyDate(e) === 'outOfRange') return this.handoff('delivery date outside the available slots', '');
    }
    if (e.product || e.colour) {
      const m = matchProduct(store.products, { phrase: e.product || '', colour: e.colour || '', raw });
      if (m.status === 'match') { this.focus = m.product; this.cart.productId = m.product.id; this.card('product', { product: this.pub(m.product) }); }
    }
    const changed = before !== JSON.stringify([this.cart.qty, this.cart.locality?.name, this.cart.dateISO, this.cart.productId]);
    if (changed) { this.pending = null; return this.advanceBooking(); }
    // Caller named *which* detail is wrong but gave no new value: clear that one and ask only for it.
    const field = e.detailField;
    if (field === 'quantity') { this.cart.qty = null; this.pending = { type: 'field', field: 'qty' }; return [say(lang, 'askQty')]; }
    if (field === 'locality') { this.cart.locality = null; this.pending = { type: 'field', field: 'locality' }; return [say(lang, 'askLocality')]; }
    if (field === 'date') { this.cart.dateISO = null; this.cart.slot = null; this.pending = { type: 'field', field: 'date' }; return [say(lang, 'askDate')]; }
    if (field === 'product') { this.cart.productId = null; this.pending = null; return [say(lang, 'askProduct')]; }
    return [say(lang, 'askWhich')];
  }

  placeOrder() {
    const lang = this.call.mainLang;
    const c = this.cart;
    const p = store.product(c.productId);
    // Stock may have changed while we talked: never promise what isn't there.
    if (avail(p) < c.qty) { this.pending = null; return this.presentProduct(p, {}, false); }
    if (c.slot.booked >= c.slot.capacity) { this.pending = null; c.slot = null; return this.advanceBooking(); }
    const order = createOrder({ callId: this.call.id, callerName: c.name, phone: this.call.phone, channel: this.call.channel, product: p, qty: c.qty, locality: c.locality, slot: c.slot, lang });
    this.call.orderId = order.id;
    this.pending = null;
    logDemand({ callId: this.call.id, label: p.name, productId: p.id, available: true, outcome: 'booked' });
    this.card('order', { order: { ...order, slotText: slotLabel(c.slot, 'en-IN', this.now()), productName: p.name } });
    this.cart = { productId: null, qty: null, locality: this.cart.locality, dateISO: null, timeOfDay: null, slot: null, name: c.name };
    this.needs('approval', `Order ${order.id}: ${order.callerName} wants ${order.items[0].qty} x ${p.name} for ₹${order.total.toLocaleString('en-IN')} (${order.locality}, ${slotLabel(c.slot, 'en-IN', this.now())}). Approve or reject.`, { orderId: order.id });
    return [say(lang, 'booked', { name: order.callerName })];
  }

  // ---------- handoff ----------
  handoff(reason, raw) {
    const lang = this.call.mainLang;
    this.call.callbackPromised = true;
    const prod = this.focus ? ` about ${this.focus.name}` : '';
    this.needs('handoff', `Caller needs a reply (${reason})${prod}${raw ? `: "${raw.slice(0, 120)}"` : ''}.`, { question: raw || reason });
    const open = raw || reason;
    if (!this.call.questions.includes(open)) this.call.questions.push(open);
    this.pending = null;
    return [say(lang, 'handoff')];
  }

  // ---------- shop questions (owner-approved details only) ----------
  async findNote(nlu, raw) {
    const byId = store.shopNotes.find((n) => n.id === nlu.entities.noteId);
    if (byId) return byId;
    // Keyword matching only stands in when no LLM looked at the question.
    return nlu.by === 'rules' ? findNoteByKeywords(store.shopNotes, raw) : null;
  }

  /** Answer from the owner's own words; anything else goes to the owner with the exact question. */
  async answerFromNotes(nlu, raw) {
    const lang = this.call.mainLang;
    const note = await this.findNote(nlu, raw);
    if (note) {
      const text = await llm.noteInLanguage(note, lang);
      if (text) {
        this.call.answers.push({ question: raw, answer: note.text });
        return [{ key: 'note', lang, speech: text, display: text }];
      }
    }
    return this.askOwner(raw, this.focus ? `Question about ${this.focus.name}` : 'Question the agent could not answer');
  }

  askOwner(question, reason) {
    this.call.callbackPromised = true;
    if (!this.call.questions.includes(question)) this.call.questions.push(question);
    this.needs('question', `${reason}: "${question.slice(0, 200)}"`, { question });
    return [say(this.call.mainLang, 'checkOwner')];
  }

  // ---------- catalog ----------
  async sendCatalog(category, allCategories = false) {
    const lang = this.call.mainLang;
    const selectedCategory = category || (allCategories ? null : this.focus?.category || null);
    const items = catalogItems(selectedCategory, !this.call.phone && !selectedCategory ? 12 : 5);
    if (!items.length) return this.askOwner('Caller asked for a catalog', 'Catalog could not be sent');
    if (!this.call.phone) {
      this.call.catalogSent = items.map((p) => p.name);
      items.forEach((p) => this.card('product', { product: this.pub(p) }));
      store.touchCall(this.call);
      return [say(lang, 'catalogDisplayed')];
    }
    const common = { callId: this.call.id, phone: this.call.phone, lang, kind: 'catalog' };
    const messages = [await sender.send({ ...common, text: render(lang, 'waCatalog') })];
    for (const p of items) {
      messages.push(await sender.send({ ...common, text: `${p.name}\n${moneyDisplay(p.price)}\n${p.size}\n${p.material}`, image: productImagePath(p.id) }));
    }
    this.call.catalogSent = items.map((p) => p.name);
    messages.forEach((message) => this.card('message', { message }));
    store.touchCall(this.call);
    return [say(lang, 'catalogSent')];
  }

  // ---------- close ----------
  close() {
    this.pending = null;
    this.closeAfterSpeech = true;
    return [say(this.call.mainLang, this.call.channel === 'chat' ? 'bye' : this.call.phone ? 'byeSend' : 'bye')];
  }

  // ---------- facts & summaries ----------
  factsBundle() {
    const c = this.call;
    const products = c.discussed.map((id) => store.product(id)).filter(Boolean).map((p) => {
      const restock = avail(p) <= 0 ? restockDate(p, this.now()) : null;
      return { name: p.name, price: p.price, available: avail(p), size: p.size, material: p.material, ...(restock ? { restockDate: restock } : {}) };
    });
    const order = c.orderId ? store.orders.find((o) => o.id === c.orderId) : null;
    const statusText = { pending: 'pending owner approval', approved: 'approved by the owner', rejected: 'could not be confirmed' };
    const slot = order ? store.slots.find((s) => s.id === order.delivery.slotId) : null;
    return {
      products,
      callerName: this.cart.name || order?.callerName || null,
      delivery: order && slot ? { slot: slotLabel(slot, 'en-IN', this.now()), locality: order.locality, charge: order.delivery.charge } : null,
      order: order ? { id: order.id, status: order.status, statusText: statusText[order.status], total: order.total } : null,
      answers: c.answers,
      pendingQuestions: c.questions,
      catalogSent: c.catalogSent,
      callback: c.callbackPromised,
      callbackReason: store.needsYou.filter((n) => n.callId === c.id && n.type !== 'approval').map((n) => n.reason)[0] || null,
      dropped: c.status === 'dropped',
    };
  }

  /** Every call: a summary for the owner, and the call details for the customer. */
  async finalizeSummary() {
    const lang = store.settings.ownerLang;
    const facts = this.factsBundle();
    this.call.facts = facts;
    const r = await llm.summarize(facts, lang, 'owner');
    this.call.summaries[lang] = r.text;
    this.call.oneLine = r.text;
    store.touchCall(this.call);
    if (!this.call.phone || this.call.channel === 'chat') return;
    const to = this.call.mainLang;
    const text = (await llm.summarize(facts, to, 'caller')).text;
    const msg = await sender.send({ callId: this.call.id, phone: this.call.phone, lang: to, text, kind: 'summary' });
    this.call.summarySent = true;
    this.call.detailsMessageId = msg.id;
    this.card('message', { message: msg });
    store.touchCall(this.call);
  }

  // ---------- plumbing ----------
  addTurn(t) {
    const turn = { id: nextId('T'), ts: Date.now(), ...t };
    this.call.turns.push(turn);
    store.touchCall(this.call);
    this.cb.onTurn?.(turn);
    return turn;
  }
  flag(f) { if (!this.call.flags.includes(f)) this.call.flags.push(f); }
  card(kind, data) { this.cb.onCard?.({ kind, ...data }); }

  needs(type, reason, extra = {}) {
    const dup = store.needsYou.find((n) => n.callId === this.call.id && n.type === type && n.reason === reason);
    if (dup) return dup;
    const n = store.addNeed({
      id: nextId('NEED'), callId: this.call.id, type, reason, status: 'open', ts: Date.now(),
      phone: this.call.phone, channel: this.call.channel, callerName: this.cart.name || null, lang: this.call.mainLang,
      productName: this.focus?.name || null, replies: [], ...extra,
    });
    this.call.needsIds.push(n.id);
    store.touchCall(this.call);
    return n;
  }

  async agentSay(replies) {
    for (const r of replies) {
      const turn = this.addTurn({ who: 'agent', text: r.display, speech: r.speech, lang: r.lang, langMix: [r.lang], key: r.key });
      let audio = null;
      // The web service adds speech after the shop's data is saved, so one voice request doesn't hold up others.
      if (!this.deferAudio) try { audio = await synthesize({ text: r.speech, lang: r.lang }); } catch { /* text-only */ }
      this.cb.onAgent?.({ turn, audio, lang: r.lang });
    }
    this.cb.onBatchDone?.();
    if (this.closeAfterSpeech) { this.closeAfterSpeech = false; this.closing = true; this.clearTimers(); this.cb.onClosing?.(); }
  }

  /** Show an owner-approved order update in the caller's still-open in-app view. */
  async orderUpdate(text, lang, payment = null) {
    const turn = this.addTurn({ who: 'agent', text, speech: text, lang, langMix: [lang], key: 'order_update' });
    let audio = null;
    if (!this.deferAudio) try { audio = await synthesize({ text, lang }); } catch { /* text remains visible */ }
    this.cb.onAgent?.({ turn, audio, lang });
    if (payment) this.card('payment', { payment });
    this.cb.onBatchDone?.();
  }

  /** Deliver an owner-approved reply to a live in-app chat or simulated call. */
  async ownerReply(text) {
    if (this.ended) return false;
    const lang = this.call.mainLang;
    await this.agentSay([{ key: 'owner_reply', lang, speech: text, display: text }]);
    return true;
  }

  // ---------- silence handling ----------
  startSilenceTimers() {
    // One silence stretch per caller turn: the "Aap line par hain?" prompt finishing must not restart the clock.
    if (this.call.channel === 'chat' || this.silenceActive || this.closing || this.ended || this.call.status !== 'active') return;
    this.silenceActive = true;
    const s = this.settings;
    this.timers.prompt = setTimeout(() => this.silencePrompt(), s.silencePromptMs);
    this.timers.end = setTimeout(() => this.silenceEnd(), s.silenceEndMs);
  }

  async silencePrompt() {
    if (this.ended || this.closing || this.call.channel === 'chat') return;
    await this.agentSay([say(this.call.mainLang, 'areYouThere')]);
  }
  async silenceEnd() {
    if (this.ended || this.closing || this.call.channel === 'chat') return;
    this.flag('caller silent');
    await this.agentSay([say(this.call.mainLang, 'endSilence')]);
    this.needs('dropped', 'Call ended after 15 seconds of silence.', {});
    await this.end('silence');
  }
  clearTimers() { Object.values(this.timers).forEach(clearTimeout); this.silenceActive = false; }
}
