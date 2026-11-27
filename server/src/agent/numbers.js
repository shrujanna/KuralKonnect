// Number-to-words. Hindi and English are implemented fully.
// Other languages fall back to digits; Bulbul's enable_preprocessing reads them aloud.
const HI = ('शून्य एक दो तीन चार पाँच छह सात आठ नौ दस ग्यारह बारह तेरह चौदह पंद्रह सोलह सत्रह अठारह उन्नीस बीस ' +
  'इक्कीस बाईस तेईस चौबीस पच्चीस छब्बीस सत्ताईस अट्ठाईस उनतीस तीस इकतीस बत्तीस तैंतीस चौंतीस पैंतीस छत्तीस सैंतीस अड़तीस उनतालीस चालीस ' +
  'इकतालीस बयालीस तैंतालीस चौवालीस पैंतालीस छियालीस सैंतालीस अड़तालीस उनचास पचास इक्यावन बावन तिरपन चौवन पचपन छप्पन सत्तावन अट्ठावन उनसठ साठ ' +
  'इकसठ बासठ तिरसठ चौंसठ पैंसठ छियासठ सरसठ अड़सठ उनहत्तर सत्तर इकहत्तर बहत्तर तिहत्तर चौहत्तर पचहत्तर छिहत्तर सतहत्तर अठहत्तर उन्यासी अस्सी ' +
  'इक्यासी बयासी तिरासी चौरासी पचासी छियासी सत्तासी अट्ठासी नवासी नब्बे इक्यानवे बानवे तिरानवे चौरानवे पंचानवे छियानवे सत्तानवे अट्ठानवे निन्यानवे').split(' ');

export function hindiWords(n) {
  if (n === 0) return HI[0];
  const parts = [];
  const crore = Math.floor(n / 10000000); n %= 10000000;
  const lakh = Math.floor(n / 100000); n %= 100000;
  const thousand = Math.floor(n / 1000); n %= 1000;
  const hundred = Math.floor(n / 100); n %= 100;
  if (crore) parts.push(HI[crore], 'करोड़');
  if (lakh) parts.push(HI[lakh], 'लाख');
  if (thousand) parts.push(HI[thousand], 'हज़ार');
  if (hundred) parts.push(HI[hundred], 'सौ');
  if (n) parts.push(HI[n]);
  return parts.join(' ');
}

const ONES = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve',
  'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];

function below100(n) {
  if (n < 20) return ONES[n];
  return TENS[Math.floor(n / 10)] + (n % 10 ? '-' + ONES[n % 10] : '');
}

export function englishWords(n) {
  if (n === 0) return 'zero';
  const parts = [];
  const lakh = Math.floor(n / 100000); n %= 100000;
  const thousand = Math.floor(n / 1000); n %= 1000;
  const hundred = Math.floor(n / 100); n %= 100;
  if (lakh) parts.push(below100(lakh) + ' lakh');
  if (thousand) parts.push(below100(thousand) + ' thousand');
  if (hundred) parts.push(ONES[hundred] + ' hundred');
  if (n) parts.push((hundred || thousand || lakh ? 'and ' : '') + below100(n));
  return parts.join(' ').replace(/\band\b /, thousand || lakh ? 'and ' : '');
}

export const WORD_LANGS = new Set(['hi-IN', 'en-IN']);

/** Spoken form of a rupee amount. */
export function moneySpeech(amount, lang, rupeesWord) {
  if (lang === 'hi-IN') return `${hindiWords(amount)} ${rupeesWord}`;
  if (lang === 'en-IN') return `${englishWords(amount)} ${rupeesWord}`;
  return `${amount} ${rupeesWord}`;
}

/** Display form: ₹24,000 (Indian grouping). */
export function moneyDisplay(amount) {
  return '₹' + Number(amount).toLocaleString('en-IN');
}
