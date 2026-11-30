// NLU contract: the LLM classifies + extracts only. It never produces facts or the reply text.
import { parseUtterance as ruleParse } from './nlu.mock.js';
import { normLang, LANG_CODES } from './langs.js';

export const INTENTS = ['check_availability', 'ask_price', 'ask_detail', 'ask_delivery', 'choose_option', 'book_order', 'provide_name',
  'provide_details', 'confirm_yes', 'confirm_no', 'correct_detail', 'bargain', 'complaint', 'ask_human', 'payment_question',
  'out_of_scope', 'general_query', 'request_catalog', 'accept_summary', 'decline_summary', 'goodbye', 'unclear'];

export const nluSystem = (shop) => NLU_SYSTEM.replace('"Sharma Furniture", a furniture shop in Indiranagar, Bengaluru', () => `"${shop.name}", a furniture shop in ${shop.area}, ${shop.city}`);

export const NLU_SYSTEM = `You are the language-understanding step of a phone agent for "Sharma Furniture", a furniture shop in Indiranagar, Bengaluru.
Callers speak Hindi, Bengali, Tamil, Telugu, Kannada, Malayalam, Marathi, Gujarati, Punjabi, Odia or English, often mixed (Hinglish, Kanglish, Tanglish), sometimes in Latin script.
Your ONLY job: classify the caller's latest utterance and extract details. Do NOT write replies and do NOT state prices, stock or availability.
Return one JSON object exactly like:
{"intent": <one of ${INTENTS.join('|')}>,
 "entities": {"product": string|null, "colour": string|null, "quantity": integer|null, "locality": string|null, "date": string|null, "timeOfDay": "morning"|"evening"|null, "name": string|null, "detail": "size"|"colour"|"material"|"price"|"stock"|"delivery_charge"|"other"|null, "choice": 1|2|null, "detailField": "product"|"quantity"|"date"|"locality"|null, "question": string|null, "noteId": string|null, "category": "sofa"|"bed"|"wardrobe"|"table"|"chair"|"recliner"|null},
 "sentences": [{"text": string, "langs": [BCP-47 codes among ${LANG_CODES.join(',')}]}],
 "mainLang": BCP-47 code of the dominant language}
Rules:
- product: the item phrase normalised to English words, e.g. "grey 3-seater sofa", "almari" -> "wardrobe", "palang" -> "bed". Keep colour and size words (3-seater, 2-door, queen, king, L-shape, sliding). Null if no product mentioned.
- colour: English colour word as spoken (even if the shop might not stock it, e.g. "green"). Null if none.
- date: "today", "tomorrow", "day_after_tomorrow" or an ISO date YYYY-MM-DD; null if none. ("kal"/"naalai"/"repu"/"nale" = tomorrow, "parso" = day after tomorrow.)
- locality: the area name in Latin script exactly as the caller said it; null if none.
- quantity: count of items wanted, only if explicitly stated. "3-seater" is NOT a quantity.
- bargain = asks for discount / lower price / best price. complaint = problem with a past order or product. ask_human = wants the owner / a person. payment_question = payment mode, advance, EMI, UPI, COD. out_of_scope = anything unrelated to browsing/buying furniture (repairs, jobs, other shops, warranty promises...).
- ask_detail covers size, colour options, material, stock count, delivery charge ("detail" says which). Use "other" with "question" for anything else about the product that is not size/colour/material/stock/delivery.
- choice: 1 or 2 when the caller picks "the first/second one" from options we just named.
- confirm_yes/confirm_no: clear agreement / disagreement. If the context pendingType is "confirm", "which" or "summary", read the utterance in that light.
- detailField: when the caller says which detail is wrong or gives a corrected value (product, quantity, date, locality).
- provide_name: when context pendingType is "name" and the caller gives a name -> entities.name.
- sentences: split the utterance into sentences; for each, list the languages used (e.g. ["kn-IN","en-IN"] for Kannada+English).
- general_query = a question about the shop or its policies (timings, warranty, returns, assembly, address, payment methods ...). request_catalog = asks to be sent a catalog, photos, or asks broadly what products/items are available (e.g. "what do you have?"; set category if said).
- noteId: context.shopNotes lists the owner's approved shop details. For general_query, payment_question, out_of_scope, or ask_detail "other", set noteId to the id of the ONE note that directly and fully answers the question. If no note does, noteId is null; never pick a merely related note. A note can never confirm that a payment was received or grant a discount.
- If you cannot tell, intent "unclear". Output JSON only.`;

function clean(v) { return v === undefined || v === '' ? null : v; }

export function validateNLU(o, rawText = '') {
  if (!o || typeof o !== 'object') throw new Error('NLU: not an object');
  const intent = INTENTS.includes(o.intent) ? o.intent : null;
  if (!intent) throw new Error(`NLU: bad intent ${o.intent}`);
  const e = o.entities || {};
  const q = Number.isFinite(Number(e.quantity)) && Number(e.quantity) >= 1 && Number(e.quantity) <= 50 ? Math.round(Number(e.quantity)) : null;
  const entities = {
    product: clean(e.product), colour: clean(e.colour), quantity: q, locality: clean(e.locality), date: clean(e.date),
    timeOfDay: ['morning', 'evening'].includes(e.timeOfDay) ? e.timeOfDay : null, name: clean(e.name),
    detail: ['size', 'colour', 'material', 'price', 'stock', 'delivery_charge', 'other'].includes(e.detail) ? e.detail : null,
    choice: e.choice === 1 || e.choice === 2 ? e.choice : null,
    detailField: ['product', 'quantity', 'date', 'locality'].includes(e.detailField) ? e.detailField : null,
    question: clean(e.question), noteId: clean(e.noteId),
    category: ['sofa', 'bed', 'wardrobe', 'table', 'chair', 'recliner'].includes(e.category) ? e.category : null,
  };
  const sentences = (Array.isArray(o.sentences) ? o.sentences : [])
    .filter((s) => s && typeof s.text === 'string')
    .map((s) => ({ text: s.text, langs: (Array.isArray(s.langs) ? s.langs : []).map((l) => normLang(l, null)).filter(Boolean) }));
  return { intent, entities, sentences: sentences.length ? sentences : [{ text: rawText, langs: [] }], mainLang: o.mainLang ? normLang(o.mainLang, null) : null };
}

export function nluUserPrompt(text, ctx) {
  return JSON.stringify({ utterance: text, context: ctx });
}

export { ruleParse };
