// Summaries: structured facts in -> short text out. LLM writes it (Wispr Flow's public API is
// speech-to-text only, so it can't summarise); numbers are verified against the facts, else template.
import { moneyDisplay } from './numbers.js';
import { LANGS } from './langs.js';

export const SUMMARY_SYSTEM = (lang, audience) => `You write short ${audience === 'caller' ? 'WhatsApp messages to a shop customer' : 'summaries for a shop owner'} in ${LANGS[lang]?.name || 'English'} (${lang}).
Use ONLY the facts in the provided JSON. Never add prices, stock counts, dates, discounts or promises that are not in the JSON. Keep product names and ₹ amounts exactly as given. ${audience === 'caller'
  ? 'Warm, 3 to 5 short lines: products with prices and stock, delivery slot, order status, and the callback promise if present. No emojis except one at most.'
  : 'One or two sentences. Say what the caller wanted, what happened (ordered / handed off / dropped), and what the owner must do.'}
Return JSON: {"text": string}`;

const digitsOf = (s) => (String(s).replace(/(\d),(\d)/g, '$1$2').match(/\d+/g) || []);

export function numbersOk(text, facts) {
  const allowed = new Set(digitsOf(JSON.stringify(facts)));
  ['30', '1', '2', '3'].forEach((x) => allowed.add(x));
  return digitsOf(text).every((d) => allowed.has(d));
}

function productLine(p, lang) {
  const hi = lang === 'hi-IN';
  const stock = p.available > 0 ? (hi ? `${p.available} stock में` : `${p.available} in stock`) : (hi ? 'stock में नहीं' : 'out of stock');
  return `• ${p.name}: ${moneyDisplay(p.price)} (${stock})`;
}

/** Template fallback (Hindi and English; other languages use English). */
export function templateSummary(facts, lang, audience) {
  const hi = lang === 'hi-IN';
  if (facts.note) return facts.note;
  if (audience === 'caller') {
    const lines = [hi ? 'नमस्ते! Sharma Furniture की ओर से summary:' : 'Hello! Summary from Sharma Furniture:'];
    facts.products.forEach((p) => lines.push(productLine(p, lang)));
    if (facts.delivery) {
      const d = facts.delivery;
      lines.push(hi ? `Delivery: ${d.slot}, ${d.locality} (${d.charge ? moneyDisplay(d.charge) : 'free'})` : `Delivery: ${d.slot}, ${d.locality} (${d.charge ? moneyDisplay(d.charge) : 'free'})`);
    }
    if (facts.order) lines.push(hi ? `Order ${facts.order.id}: ${facts.order.statusText}` : `Order ${facts.order.id}: ${facts.order.statusText}`);
    if (facts.callback) lines.push(hi ? 'Owner 30 मिनट में आपको call करेंगे।' : 'The owner will call you back within 30 minutes.');
    return lines.join('\n');
  }
  const who = facts.callerName || 'Caller';
  const prods = facts.products.map((p) => p.name).join(', ') || 'no product';
  const outcome = facts.order ? `ordered (pending your approval, ${facts.order.id})` : facts.callback ? `needs a callback: ${facts.callbackReason}` : facts.dropped ? 'dropped' : 'enquiry only';
  const hiOutcome = facts.order ? `order किया (आपकी approval pending, ${facts.order.id})` : facts.callback ? `callback चाहिए: ${facts.callbackReason}` : facts.dropped ? 'call छूट गई' : 'सिर्फ़ पूछताछ';
  return lang === 'hi-IN' ? `${who}: ${prods}. ${hiOutcome}.` : `${who}: ${prods}. ${outcome}.`;
}
