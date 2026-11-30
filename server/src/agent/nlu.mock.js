// Rule-based intent/entity parser. Used in MOCK_PROVIDERS mode, and as the last-resort fallback
// when both LLMs fail. English / Hinglish / romanised-Indic keywords plus a few native-script ones.
import { lexicalYesNo } from './langs.js';
import { norm } from './matcher.js';
import { COLOUR_WORDS, isoDate } from '../state/seed.js';
import { topicsOf } from '../state/shopNotes.js';

const has = (t, words) => words.some((w) => t.includes(w));
const BARGAIN = ['discount', 'kam karo', 'kam kijiye', 'kam kar', 'thoda kam', 'last price', 'best price', 'bargain', 'cheaper', 'reduce the price', 'price kam', 'less price', 'rate kam', 'कम करो', 'कम कीजिए', 'छूट', 'डिस्काउंट', 'ಕಡಿಮೆ ಮಾಡಿ', 'ಡಿಸ್ಕೌಂಟ್', 'குறைங்க', 'தள்ளுபடி', 'తగ్గించ', 'డిస్కౌంట్', 'ছাড়', 'কমান'];
const COMPLAINT = ['complaint', 'complain', 'kharab', 'damaged', 'broken', 'refund', 'return kar', 'shikayat', 'not working', 'bad quality', 'शिकायत', 'खराब', 'ದೂರು', 'புகார்', 'ఫిర్యాదు', 'অভিযোগ'];
const HUMAN = ['talk to owner', 'speak to owner', 'owner se baat', 'owner ko', 'speak to someone', 'real person', 'human', 'manager', 'malik', 'मालिक', 'ओनर', 'ಮಾಲೀಕ', 'முதலாளி', 'యజమాని', 'মালিক'];
const PAYMENT = ['payment', 'upi', 'emi', 'card', 'cash on', 'cod', 'advance', 'gpay', 'phonepe', 'paytm', 'installment', 'पेमेंट', 'भुगतान'];
const BOOK = ['book', 'order', 'buy', 'purchase', 'le lunga', 'le lenge', 'le lo', 'lena hai', 'take it', "i'll take", 'i will take', 'kharid', 'karwa do', 'kar do', 'bhej do', 'ऑर्डर', 'बुक', 'खरीद', 'ಬುಕ್', 'ಆರ್ಡರ್', 'ஆர்டர்', 'బుక్', 'ఆర్డర్'];
const BYE = ['bye', 'thank', 'thanks', 'dhanyavaad', 'dhanyavad', 'shukriya', "that's all", 'thats all', 'nothing else', 'bas itna', 'धन्यवाद', 'शुक्रिया', 'ಧನ್ಯವಾದ', 'நன்றி', 'ధన్యవాదాలు', 'ধন্যবাদ'];
const PRICE = ['price', 'kitne ka', 'kitna', 'rate', 'cost', 'how much', 'daam', 'kimat', 'कीमत', 'दाम', 'कितने', 'ಬೆಲೆ', 'எவ்வளவு', 'விலை', 'ధర', 'দাম'];
const SIZE = ['size', 'kitna bada', 'dimension', 'kitni lambai', 'width', 'length', 'साइज़', 'साइज', 'ಗಾತ್ರ', 'அளவு', 'సైజు', 'আকার'];
const MATERIAL = ['material', 'wood', 'kis cheez', 'kya bana', 'made of', 'fabric', 'लकड़ी', 'मटेरियल', 'ಮರ', 'மரம்', 'చెక్క', 'কাঠ'];
const COLOUR = ['which colour', 'which color', 'kaunse colour', 'kaun sa colour', 'other colour', 'colour options', 'color options', 'kya colour', 'रंग'];
const DELIV_CHARGE = ['delivery charge', 'delivery charges', 'delivery kitna', 'delivery cost', 'delivery fee', 'delivery free', 'charges kitne'];
const BROWSE = ['what do you have', 'what have you got', 'what do you sell', 'what products', 'what items', 'what can i buy', 'show me what you have', 'show me products', 'show me items', 'available products', 'what is available', "what's available", 'what is in stock', 'kya available hai', 'aapke paas kya hai', 'ನಿಮ್ಮಲ್ಲಿ ಏನಿದೆ', 'ಏನು ಲಭ್ಯವಿದೆ', 'என்ன கிடைக்கும்', 'మీ దగ్గర ఏముంది', 'আপনাদের কী আছে', 'നിങ്ങളുടെ പക്കൽ എന്തുണ്ട്', 'તમારી પાસે શું છે', 'ਤੁਹਾਡੇ ਕੋਲ ਕੀ ਹੈ', 'ଆପଣଙ୍କ ପାଖରେ କଣ ଅଛି'];
const STOCK_Q = ['kitne piece', 'how many', 'kitne hain', 'stock kitna', 'how many in stock'];
const AVAIL = ['available', 'hai kya', 'milega', 'milegi', 'do you have', 'in stock', 'stock', 'ide', 'irukka', 'undi', 'आहे का', 'उपलब्ध', 'ಇದೆಯಾ', 'இருக்கா', 'ఉందా'];

const TOMORROW = ['tomorrow', 'kal ', ' kal', 'naalai', 'nale', 'naale', 'repu', 'उद्या', 'कल', 'ನಾಳೆ', 'நாளை', 'రేపు', 'কাল', 'ਕੱਲ੍ਹ', 'કાલે'];
const DAYAFTER = ['day after tomorrow', 'parso', 'parson', 'परसों', 'परवा', 'ನಾಡಿದ್ದು', 'நாளை மறுநாள்', 'ఎల్లుండి'];
const TODAY = ['today', 'aaj', 'आज', 'ಇಂದು', 'இன்று', 'ఈ రోజు'];
const MORNING = ['morning', 'subah', 'savere', 'सुबह', 'ಬೆಳಿಗ್ಗೆ', 'காலை', 'ఉదయం'];
const EVENING = ['evening', 'shaam', 'sham', 'शाम', 'ಸಂಜೆ', 'மாலை', 'సాయంత్రం'];

const HINGLISH = [' hai', 'kya ', 'kal ', 'kar ', 'nahi', 'mein ', 'chahiye', 'bhaiya', 'woh ', 'sakte', 'aap', 'mujhe', 'dijiye', 'kitna', 'kitne', 'haan', 'batao', 'bataiye', 'wala', 'aur '];
const KANGLISH = ['beku', ' ide', 'maadi', 'yaavaga', 'swalpa', 'illa', 'sari', 'houdu', 'nimma', 'yenu', 'elli', 'yeshtu', 'bele'];
const TANGLISH = ['venum', 'irukka', 'enna', 'illa', 'evalo', 'epdi', 'vendum', 'sollunga', 'naalai', 'irukku', 'panna', 'anga'];
const TELUGLISH = ['kavali', 'undi', 'cheppandi', 'entha', 'ela', 'repu', 'ledu', 'unnayi', 'pampandi'];

export function scriptLangs(text) {
  const langs = new Set();
  const s = String(text);
  if (/[ऀ-ॿ]/.test(s)) langs.add('hi-IN');
  if (/[ঀ-৿]/.test(s)) langs.add('bn-IN');
  if (/[஀-௿]/.test(s)) langs.add('ta-IN');
  if (/[ఀ-౿]/.test(s)) langs.add('te-IN');
  if (/[ಀ-೿]/.test(s)) langs.add('kn-IN');
  if (/[ഀ-ൿ]/.test(s)) langs.add('ml-IN');
  if (/[઀-૿]/.test(s)) langs.add('gu-IN');
  if (/[਀-੿]/.test(s)) langs.add('pa-IN');
  if (/[଀-୿]/.test(s)) langs.add('od-IN');
  const latinWords = (s.match(/[A-Za-z]{2,}/g) || []).length;
  if (latinWords) {
    const t = ' ' + s.toLowerCase() + ' ';
    if (KANGLISH.filter((w) => t.includes(w)).length >= 1 && !has(t, HINGLISH)) langs.add('kn-IN');
    else if (TANGLISH.filter((w) => t.includes(w)).length >= 1 && !has(t, HINGLISH)) langs.add('ta-IN');
    else if (TELUGLISH.filter((w) => t.includes(w)).length >= 1) langs.add('te-IN');
    else if (HINGLISH.filter((w) => t.includes(w)).length >= 1) langs.add('hi-IN');
    // English words present too?
    const nativeOnly = langs.size > 0 && !/[A-Za-z]{3,}/.test(s.replace(/\b(sofa|bed|delivery|stock|price|order|owner|call|available)\b/gi, ''));
    if (!langs.size || !nativeOnly) langs.add('en-IN');
  }
  return [...langs];
}

const NUMWORDS = { one: 1, two: 2, three: 3, four: 4, five: 5, ek: 1, do: 2, teen: 3, char: 4, paanch: 5 };
const ITEM = '(?:pcs|pieces?|piece|nos|units?|sofas?|beds?|tables?|chairs?|wardrobes?|recliners?|almaris?)';

export function parseUtterance(text, ctx = {}) {
  const raw = String(text || '');
  const t = ' ' + norm(raw) + ' ';
  const entities = { product: null, colour: null, quantity: null, locality: null, date: null, timeOfDay: null, name: null, detail: null, choice: null, detailField: null, question: null, noteId: null, category: null };

  // entities
  entities.product = raw.trim() || null;
  for (const [c, words] of Object.entries(COLOUR_WORDS)) if (words.some((w) => t.includes(' ' + norm(w) + ' ')) && ['grey', 'beige', 'blue', 'brown', 'white', 'black'].includes(c)) { entities.colour = c; break; }
  let m = raw.match(new RegExp(`\\b(\\d{1,2})\\s*${ITEM}\\b`, 'i'));
  if (m) entities.quantity = Number(m[1]);
  else if ((m = raw.toLowerCase().match(new RegExp(`\\b(one|two|three|four|five|ek|do|teen)\\s+${ITEM}\\b`)))) entities.quantity = NUMWORDS[m[1]];
  else if ((m = raw.match(/\bquantity\s*(?:is|:)?\s*(\d{1,2})/i))) entities.quantity = Number(m[1]);
  if (has(t, DAYAFTER.map(norm))) entities.date = 'day_after_tomorrow';
  else if (has(t, TOMORROW.map(norm))) entities.date = 'tomorrow';
  else if (has(t, TODAY.map(norm))) entities.date = 'today';
  const iso = raw.match(/\b(\d{4}-\d{2}-\d{2})\b/); if (iso) entities.date = iso[1];
  if (has(t, MORNING.map(norm))) entities.timeOfDay = 'morning'; else if (has(t, EVENING.map(norm))) entities.timeOfDay = 'evening';
  const loc = raw.match(/\b(?:to|in|at|near)\s+([A-Z][A-Za-z]+(?:\s[A-Z][A-Za-z]+)?)/) || raw.match(/([A-Z][A-Za-z]+(?:\s[A-Z][A-Za-z]+)?)\s+(?:mein|me|ko|ke liye|ಗೆ|க்கு|కి)\b/);
  if (loc) entities.locality = loc[1];
  else if (/indira|indranagar|domlur|koramangal|\bhsr\b|whitefield|इंदिरा|ಇಂದಿರಾ/i.test(raw)) entities.locality = raw;
  const nm = raw.match(/(?:my name is|i am|i'm|mera naam|mera name|naam|name is)\s+([A-Za-z][A-Za-z ]{1,25})/i);
  if (nm) entities.name = nm[1].trim();
  if (/\b(first|pehla|pehle|1st|ek number)\b/i.test(raw)) entities.choice = 1;
  else if (/\b(second|dusra|doosra|dusri|2nd)\b/i.test(raw)) entities.choice = 2;

  // intent
  let intent = 'unclear';
  const yn = lexicalYesNo(raw);
  if (has(t, BARGAIN.map(norm))) intent = 'bargain';
  else if (has(t, COMPLAINT.map(norm))) intent = 'complaint';
  else if (has(t, HUMAN.map(norm))) intent = 'ask_human';
  else if (/catalog|catalogue|photos? bhej|कैटलॉग|ಕ್ಯಾಟಲಾಗ್/i.test(raw) || has(t, BROWSE.map(norm))) intent = 'request_catalog';
  else if (has(t, PAYMENT.map(norm))) intent = 'payment_question';
  else if (topicsOf(raw).length) intent = 'general_query';
  else if (has(t, DELIV_CHARGE.map(norm))) { intent = 'ask_detail'; entities.detail = 'delivery_charge'; }
  else if (has(t, SIZE.map(norm))) { intent = 'ask_detail'; entities.detail = 'size'; }
  else if (has(t, MATERIAL.map(norm))) { intent = 'ask_detail'; entities.detail = 'material'; }
  else if (has(t, COLOUR.map(norm))) { intent = 'ask_detail'; entities.detail = 'colour'; }
  else if (has(t, STOCK_Q.map(norm))) { intent = 'ask_detail'; entities.detail = 'stock'; }
  else if (has(t, BOOK.map(norm))) intent = 'book_order';
  else if (has(t, PRICE.map(norm)) && !has(t, AVAIL.map(norm))) intent = 'ask_price';
  else if (has(t, AVAIL.map(norm)) || has(t, PRICE.map(norm))) intent = 'check_availability';
  else if (yn === 'yes') intent = 'confirm_yes';
  else if (yn === 'no') intent = 'confirm_no';
  else if (has(t, BYE.map(norm))) intent = 'goodbye';
  else if (entities.choice) intent = 'choose_option';
  else if (ctx.pendingType === 'name' && raw.trim()) intent = 'provide_name';
  else if (entities.quantity || entities.locality || entities.date) intent = 'provide_details';
  else if (ctx.pendingType === 'which') intent = 'correct_detail';
  else if (raw.trim().split(/\s+/).length >= 2) intent = 'check_availability'; // product-like phrase; matcher decides

  if (/\b(quantity|qty|locality|area|date|price|product|item)\b.*\b(wrong|galat)\b|\b(wrong|galat)\b.*\b(quantity|qty|locality|area|date|price|product|item)\b/i.test(raw)) {
    const f = raw.match(/\b(quantity|qty|locality|area|date|price|product|item)\b/i)[1].toLowerCase();
    entities.detailField = { qty: 'quantity', area: 'locality', item: 'product' }[f] || f;
    intent = 'correct_detail';
  }
  const langs = scriptLangs(raw);
  const main = langs.find((l) => l !== 'en-IN') || langs[0] || null;
  return { intent, entities, sentences: [{ text: raw, langs: langs.length ? langs : [] }], mainLang: main, confidence: 0.6 };
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const RESTOCK_CUE = /restock|back in stock|will (?:be )?(?:back|come|arrive)|coming|aayeg[ai]|aayenge|ayeg[ai]|aa ?jayeg[ai]|आएगा|आएगी|आएंगे|आ जाएगा/i;

/** "blue sofa 5 December ko aayega" -> ISO date. Null unless the clause is about restocking and names a date. */
export function parseRestockDate(clause, now = new Date()) {
  const t = String(clause).toLowerCase();
  if (!RESTOCK_CUE.test(t)) return null;
  const at = (days) => isoDate(new Date(now.getFullYear(), now.getMonth(), now.getDate() + days));
  const iso = t.match(/\b\d{4}-\d{2}-\d{2}\b/);
  if (iso) return iso[0];
  const dm = t.match(/\b(\d{1,2})(?:st|nd|rd|th)?\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*/);
  if (dm) {
    const d = new Date(now.getFullYear(), MONTHS.indexOf(dm[2]), Number(dm[1]));
    if (isoDate(d) < isoDate(now)) d.setFullYear(d.getFullYear() + 1);
    return isoDate(d);
  }
  const inDays = t.match(/\b(?:in\s+(\d{1,3})\s+days?|(\d{1,3})\s+din\s+(?:mein|me|baad))/);
  if (inDays) return at(Number(inDays[1] || inDays[2]));
  const wd = WEEKDAYS.findIndex((w) => t.includes(w));
  if (wd >= 0) return at((wd - now.getDay() + 7) % 7 || 7);
  if (/tomorrow|\bkal\b|कल/.test(t)) return at(1);
  return null;
}

/** Owner voice update, e.g. "Grey sofa sold out, naye recliners aaye hain, 24,000 rupaye". */
export function parseOwnerUpdate(text) {
  // Protect thousands separators (24,000) before splitting on commas.
  const clauses = String(text).replace(/(\d),(?=\d{3}\b)/g, '$1').split(/[,;।]|\.(?!\d)|\band\b|\baur\b|\bphir\b/i).map((s) => s.trim()).filter(Boolean);
  const out = [];
  for (const c of clauses) {
    const lower = c.toLowerCase();
    const num = (lower.replace(/(\d),(\d)/g, '$1$2').match(/(\d{3,7})/) || [])[1];
    const k = lower.match(/(\d{1,3})\s*(?:k|thousand|hazaar|hazar|हज़ार|हजार)\b/);
    const amount = num ? Number(num) : k ? Number(k[1]) * 1000 : null;
    const soldOut = /sold ?out|out of stock|khatam|finish|no stock|nahi hai|zero stock|खत्म|बिक गया|ಮುಗಿದಿದೆ|தீர்ந்து|అయిపోయింది/.test(lower);
    const priceCue = /rupaye|rupees|rs\.?|₹|price|rate|रुपये|रुपए|ಬೆಲೆ|விலை|ధర|k\b|thousand|hazaar|hazar|हज़ार/.test(lower);
    const stockSet = lower.match(/stock\s*(?:is|=|:)?\s*(\d{1,3})\b|(\d{1,3})\s*(?:pieces?|pcs|units?)\s*(?:in stock|hain|aaye)?/);
    out.push({ clause: c, soldOut, amount: priceCue ? amount : null, stock: stockSet ? Number(stockSet[1] || stockSet[2]) : null });
  }
  return out;
}
