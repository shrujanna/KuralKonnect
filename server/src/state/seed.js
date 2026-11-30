// Seed data for Sharma Furniture, Indiranagar, Bengaluru.

export const SHOP = { id: 'sharma', name: 'Sharma Furniture', area: 'Indiranagar', city: 'Bengaluru' };

// Category words in many languages/spellings (used by the fuzzy matcher).
export const CATEGORY_WORDS = {
  sofa: ['sofa', 'couch', 'settee', 'sofaa', 'सोफा', 'सोफ़ा', 'ಸೋಫಾ', 'சோபா', 'సోఫా', 'সোফা', 'സോഫ', 'સોફા', 'ਸੋਫਾ', 'ସୋଫା'],
  bed: ['bed', 'cot', 'palang', 'palng', 'khat', 'khatiya', 'पलंग', 'खाट', 'बेड', 'ಮಂಚ', 'manchha', 'bedu', 'ಬೆಡ್', 'கட்டில்', 'kattil', 'మంచం', 'mancham', 'খাট', 'বিছানা', 'കട്ടിൽ', 'ખાટલો', 'ਪਲੰਘ', 'ଖଟ'],
  wardrobe: ['wardrobe', 'almari', 'almirah', 'alamari', 'cupboard', 'cabinet', 'closet', 'biru', 'beero', 'bero', 'beeruva', 'kabat', 'अलमारी', 'ಬೀರು', 'பீரோ', 'బీరువా', 'আলমারি', 'അലമാര', 'કબાટ', 'ਅਲਮਾਰੀ', 'ଆଲମାରୀ'],
  table: ['table', 'mez', 'meja', 'mej', 'टेबल', 'मेज़', 'मेज', 'ಮೇಜು', 'டேபிள்', 'மேசை', 'టేబుల్', 'బల్ల', 'টেবিল', 'മേശ', 'ટેબલ', 'ਮੇਜ਼', 'ଟେବୁଲ'],
  chair: ['chair', 'kursi', 'kursee', 'कुर्सी', 'चेयर', 'ಕುರ್ಚಿ', 'நாற்காலி', 'కుర్చీ', 'চেয়ার', 'കസേര', 'ખુરશી', 'ਕੁਰਸੀ', 'ଚୌକି'],
  recliner: ['recliner', 'reclining', 'rocking', 'रिक्लाइनर', 'ರಿಕ್ಲೈನರ್', 'ரிக்லைனர்', 'రెక్లైనర్', 'রিক্লাইনার', 'റിക്ലൈനർ'],
};

export const COLOUR_WORDS = {
  grey: ['grey', 'gray', 'slate', 'greyish', 'ग्रे', 'सलेटी', 'धूसर', 'ಬೂದು', 'சாம்பல்', 'బూడిద', 'ধূসর', 'ചാരനിറം', 'ગ્રે', 'ਸਲੇਟੀ', 'ଧୂସର'],
  beige: ['beige', 'cream', 'बेज', 'ಬೀಜ್', 'பீஜ்', 'బీజ్', 'বেজ', 'ബീജ്'],
  blue: ['blue', 'neela', 'nila', 'नीला', 'ನೀಲಿ', 'நீலம்', 'నీలం', 'নীল', 'നീല', 'વાદળી', 'ਨੀਲਾ', 'ନୀଳ'],
  brown: ['brown', 'bhura', 'ब्राउन', 'भूरा', 'ಕಂದು', 'பழுப்பு', 'గోధుమ', 'বাদামি', 'തവിട്ട്', 'બ્રાઉન', 'ਭੂਰਾ', 'ବାଦାମୀ'],
  white: ['white', 'safed', 'safeid', 'सफेद', 'सफ़ेद', 'ಬಿಳಿ', 'வெள்ளை', 'తెలుపు', 'সাদা', 'വെള്ള', 'સફેદ', 'ਚਿੱਟਾ', 'ଧଳା'],
  walnut: ['walnut', 'अखरोट', 'ವಾಲ್ನಟ್'],
  teak: ['teak', 'sagwan', 'सागौन', 'ತೇಗ', 'தேக்கு', 'టేకు', 'সেগুন', 'തേക്ക്'],
  sheesham: ['sheesham', 'shisham', 'rosewood', 'शीशम'],
  black: ['black', 'kala', 'काला', 'ಕಪ್ಪು', 'கருப்பு', 'నలుపు', 'কালো', 'കറുപ്പ്'],
};

const P = (id, name, category, colour, size, material, price, stock, synonyms, photo) => ({
  id, name, category, colour, size, material, price, stock, reserved: 0, synonyms, photo,
});

// `synonyms` = descriptor words beyond category/colour (matched fuzzily; category words come from CATEGORY_WORDS).
export const PRODUCTS = [
  P('sofa-grey-3', 'Grey 3-seater sofa', 'sofa', 'grey', '210 x 90 x 85 cm', 'fabric upholstery on sal wood frame', 24000, 2, ['3 seater', '3seater', 'three seater', 'teen seater', 'teen', '3-seater', 'ತ್ರೀ ಸೀಟರ್', 'மூன்று'], '#9ca3af'),
  P('sofa-beige-2', 'Beige 2-seater sofa', 'sofa', 'beige', '150 x 85 x 80 cm', 'cotton blend fabric on pine frame', 16500, 3, ['2 seater', '2seater', 'two seater', 'do seater', '2-seater'], '#d6c7a1'),
  P('sofa-blue-3', 'Blue 3-seater sofa', 'sofa', 'blue', '205 x 90 x 85 cm', 'velvet on sal wood frame', 22000, 0, ['3 seater', '3seater', 'three seater', 'teen seater', '3-seater'], '#3b6bb5'),
  P('sofa-brown-l', 'Brown L-shape sofa', 'sofa', 'brown', '270 x 160 x 85 cm', 'leatherette on engineered wood frame', 32000, 1, ['l shape', 'l-shape', 'lshape', 'corner', 'sectional', 'l shaped'], '#7b4a2d'),
  P('bed-queen-teak', 'Queen teak bed', 'bed', 'teak', '210 x 160 cm (queen)', 'solid teak wood', 28000, 2, ['queen', 'queen size', 'teak', 'sagwan'], '#b07a3c'),
  P('bed-king-sheesham', 'King sheesham bed', 'bed', 'sheesham', '210 x 180 cm (king)', 'solid sheesham wood', 35000, 1, ['king', 'king size', 'sheesham', 'shisham', 'rosewood'], '#6d3e24'),
  P('bed-single-metal', 'Single metal bed', 'bed', 'black', '195 x 90 cm (single)', 'powder-coated mild steel', 7500, 5, ['single', 'metal', 'iron', 'steel', 'single bed'], '#4b5563'),
  P('ward-white-2', 'White 2-door wardrobe', 'wardrobe', 'white', '90 x 50 x 180 cm', 'laminated engineered wood', 14000, 3, ['2 door', '2door', 'two door', 'do darwaza', '2-door'], '#f3f4f6'),
  P('ward-walnut-3', 'Walnut 3-door wardrobe', 'wardrobe', 'walnut', '135 x 55 x 195 cm', 'walnut-finish plywood', 21000, 2, ['3 door', '3door', 'three door', 'teen darwaza', '3-door'], '#5b4636'),
  P('ward-grey-sliding', 'Grey sliding wardrobe', 'wardrobe', 'grey', '180 x 60 x 210 cm', 'laminated board with glass-finish doors', 26000, 0, ['sliding', 'slider', 'slide'], '#8b95a1'),
  P('table-dining', 'Dining table', 'table', 'brown', '150 x 90 x 75 cm (6-seater)', 'sheesham wood top', 18500, 2, ['dining', 'dinning', 'khana', 'dining table', '6 seater', 'six seater'], '#8a5a34'),
  P('table-study', 'Study table', 'table', 'walnut', '120 x 60 x 75 cm', 'engineered wood with metal legs', 6500, 4, ['study', 'desk', 'writing', 'padhai', 'computer'], '#a47a52'),
  P('table-coffee', 'Coffee table', 'table', 'brown', '100 x 50 x 45 cm', 'mango wood', 4800, 6, ['coffee', 'center table', 'centre table', 'tea table', 'teapoy'], '#9a6b3f'),
  P('chair-office', 'Office chair', 'chair', 'black', '60 x 60 x 105 cm (adjustable)', 'mesh back, nylon base', 5900, 7, ['office', 'ergonomic', 'revolving', 'computer chair', 'swivel'], '#1f2937'),
  P('recliner-brown', 'Brown recliner', 'recliner', 'brown', '95 x 90 x 105 cm', 'leatherette, steel mechanism', 19500, 0, ['recliner', 'reclining', 'rocking chair', 'push back'], '#6b4226'),
];

export const LOCALITIES = [
  { name: 'Indiranagar', charge: 0, aliases: ['indiranagar', 'indira nagar', 'indranagar', 'indiranager', 'इंदिरानगर', 'ಇಂದಿರಾನಗರ', 'இந்திராநகர்', 'ఇందిరానగర్', 'ইন্দিরানগর'] },
  { name: 'Domlur', charge: 300, aliases: ['domlur', 'domalur', 'डोमलूर', 'ಡೊಮ್ಲೂರು', 'டோம்லூர்', 'డొమ్లూర్'] },
  { name: 'Koramangala', charge: 500, aliases: ['koramangala', 'koramangla', 'kormangala', 'कोरमंगला', 'ಕೋರಮಂಗಲ', 'கோரமங்களா', 'కోరమంగళ'] },
  { name: 'HSR Layout', charge: 600, aliases: ['hsr', 'hsr layout', 'एचएसआर', 'ಎಚ್ಎಸ್ಆರ್'] },
  { name: 'Whitefield', charge: 900, aliases: ['whitefield', 'white field', 'व्हाइटफील्ड', 'वाइटफील्ड', 'ವೈಟ್‌ಫೀಲ್ಡ್', 'வொயிட்ஃபீல்ட்', 'వైట్‌ఫీల్డ్'] },
];

export const SLOT_WINDOWS = [
  { key: 'am', label: '10 AM to 1 PM', start: 10, end: 13 },
  { key: 'pm', label: '4 PM to 7 PM', start: 16, end: 19 },
];

export function isoDate(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** Next 3 days x 2 windows. In the demo shop, tomorrow 10 AM to 1 PM is full. */
export function buildSlots(now = new Date(), { firstFull = true } = {}) {
  const slots = [];
  for (let i = 1; i <= 3; i++) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i);
    for (const w of SLOT_WINDOWS) {
      const capacity = 3;
      const full = firstFull && i === 1 && w.key === 'am';
      slots.push({ id: `${isoDate(d)}-${w.key}`, date: isoDate(d), window: w.key, label: w.label, capacity, booked: full ? capacity : 0 });
    }
  }
  return slots;
}

/** Drop past days and add new ones, keeping bookings already made on days that remain. */
export function rollSlots(saved = [], now = new Date()) {
  return buildSlots(now, { firstFull: false }).map((s) => saved.find((x) => x.id === s.id) || s);
}

/** Synthetic call history so the unmet-demand panel isn't empty in a demo. */
export function buildDemandHistory(now = new Date()) {
  const rows = [];
  const add = (label, n, available, productId = null) => {
    for (let i = 0; i < n; i++) {
      rows.push({
        id: `seed-${rows.length}`,
        callId: `seed-call-${rows.length}`,
        ts: now.getTime() - Math.floor(Math.random() * 6 * 24 * 3600 * 1000),
        label, productId, available, outcome: available ? 'booked' : 'dropped', synthetic: true,
      });
    }
  };
  add('Blue 3-seater sofa', 9, false, 'sofa-blue-3');
  add('Brown recliner', 6, false, 'recliner-brown');
  add('Grey sliding wardrobe', 4, false, 'ward-grey-sliding');
  add('Green 2-seater sofa', 3, false);
  add('Grey 3-seater sofa', 7, true, 'sofa-grey-3');
  add('Queen teak bed', 4, true, 'bed-queen-teak');
  return rows;
}
