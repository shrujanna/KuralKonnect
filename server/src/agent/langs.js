import { TEMPLATES } from './templates.js';

const L = (code, name, native, rupees, day) => ({ code, short: code.split('-')[0], name, native, rupees, day, T: TEMPLATES[code] });

export const LANGS = {
  'hi-IN': L('hi-IN', 'Hindi', 'हिन्दी', 'रुपये', { today: 'आज', tomorrow: 'कल', dayAfter: 'परसों' }),
  'bn-IN': L('bn-IN', 'Bengali', 'বাংলা', 'টাকা', { today: 'আজ', tomorrow: 'কাল', dayAfter: 'পরশু' }),
  'ta-IN': L('ta-IN', 'Tamil', 'தமிழ்', 'ரூபாய்', { today: 'இன்று', tomorrow: 'நாளை', dayAfter: 'நாளை மறுநாள்' }),
  'te-IN': L('te-IN', 'Telugu', 'తెలుగు', 'రూపాయలు', { today: 'ఈ రోజు', tomorrow: 'రేపు', dayAfter: 'ఎల్లుండి' }),
  'kn-IN': L('kn-IN', 'Kannada', 'ಕನ್ನಡ', 'ರೂಪಾಯಿ', { today: 'ಇಂದು', tomorrow: 'ನಾಳೆ', dayAfter: 'ನಾಡಿದ್ದು' }),
  'ml-IN': L('ml-IN', 'Malayalam', 'മലയാളം', 'രൂപ', { today: 'ഇന്ന്', tomorrow: 'നാളെ', dayAfter: 'മറ്റന്നാൾ' }),
  'mr-IN': L('mr-IN', 'Marathi', 'मराठी', 'रुपये', { today: 'आज', tomorrow: 'उद्या', dayAfter: 'परवा' }),
  'gu-IN': L('gu-IN', 'Gujarati', 'ગુજરાતી', 'રૂપિયા', { today: 'આજે', tomorrow: 'કાલે', dayAfter: 'પરમ દિવસે' }),
  'pa-IN': L('pa-IN', 'Punjabi', 'ਪੰਜਾਬੀ', 'ਰੁਪਏ', { today: 'ਅੱਜ', tomorrow: 'ਕੱਲ੍ਹ', dayAfter: 'ਪਰਸੋਂ' }),
  'od-IN': L('od-IN', 'Odia', 'ଓଡ଼ିଆ', 'ଟଙ୍କା', { today: 'ଆଜି', tomorrow: 'ଆସନ୍ତାକାଲି', dayAfter: 'ପରଶୁ' }),
  'en-IN': L('en-IN', 'English', 'English', 'rupees', { today: 'today', tomorrow: 'tomorrow', dayAfter: 'day after tomorrow' }),
};

export const LANG_CODES = Object.keys(LANGS);

/** Normalise any language hint ("hi", "Hindi", "hi-IN", "unknown", null) to a supported code. */
export function normLang(x, fallback = 'hi-IN') {
  if (!x) return fallback;
  const s = String(x).trim();
  if (LANGS[s]) return s;
  const short = s.toLowerCase().split(/[-_]/)[0];
  for (const l of Object.values(LANGS)) {
    if (l.short === short || l.name.toLowerCase() === s.toLowerCase()) return l.code;
  }
  if (short === 'or') return 'od-IN';
  return fallback;
}

// Clear yes / no vocabulary across supported languages (whole-token matching, case-insensitive).
const YES = ['yes', 'yeah', 'yep', 'yup', 'ok', 'okay', 'sure', 'correct', 'right', 'confirm', 'confirmed',
  'haan', 'han', 'haanji', 'ji', 'bilkul', 'theek', 'thik', 'sahi', 'hanji', 'हाँ', 'हां', 'जी', 'ठीक', 'सही', 'बिल्कुल',
  'houdu', 'hauda', 'sari', 'ಹೌದು', 'ಸರಿ', 'aam', 'ஆம்', 'சரி', 'avunu', 'sare', 'అవును', 'సరే',
  'হ্যাঁ', 'hyan', 'ঠিক', 'athe', 'shari', 'അതെ', 'ശരി', 'ho', 'hoy', 'हो', 'होय', 'बरोबर', 'હા', 'barabar', 'બરાબર',
  'ਹਾਂ', 'ਠੀਕ', 'ହଁ', 'ଠିକ୍', 'haa', 'ha'];
const NO = ['no', 'nope', 'nahi', 'nahin', 'nahee', 'galat', 'wrong', 'नहीं', 'नही', 'गलत', 'illa', 'ilai', 'ಇಲ್ಲ', 'இல்லை', 'ledu', 'లేదు',
  'না', 'নাই', 'ഇല്ല', 'नाही', 'નથી', 'ના', 'ਨਹੀਂ', 'ਗਲਤ', 'ନା', 'ନାହିଁ', 'naa', 'thappu', 'தவறு', 'తప్పు', 'ತಪ್ಪು'];
const tokens = (t) => String(t || '').toLowerCase().replace(/[.,!?।;:"'()]/g, ' ').split(/\s+/).filter(Boolean);
const YES_SET = new Set(YES);
const NO_SET = new Set(NO);

/** 'yes' | 'no' | null, deterministic. A message containing both is treated as unclear (null). */
export function lexicalYesNo(text) {
  const t = tokens(text);
  const y = t.some((w) => YES_SET.has(w));
  const n = t.some((w) => NO_SET.has(w));
  if (y && !n) return 'yes';
  if (n && !y) return 'no';
  return null;
}
