export const LANG_NAMES = {
  'hi-IN': 'Hindi', 'bn-IN': 'Bengali', 'ta-IN': 'Tamil', 'te-IN': 'Telugu', 'kn-IN': 'Kannada', 'ml-IN': 'Malayalam',
  'mr-IN': 'Marathi', 'gu-IN': 'Gujarati', 'pa-IN': 'Punjabi', 'od-IN': 'Odia', 'en-IN': 'English',
};
export const LANG_NATIVE_NAMES = {
  'hi-IN':'हिन्दी', 'bn-IN':'বাংলা', 'ta-IN':'தமிழ்', 'te-IN':'తెలుగు', 'kn-IN':'ಕನ್ನಡ', 'ml-IN':'മലയാളം',
  'mr-IN':'मराठी', 'gu-IN':'ગુજરાતી', 'pa-IN':'ਪੰਜਾਬੀ', 'od-IN':'ଓଡ଼ିଆ', 'en-IN':'English',
};
export const LANG_OPTIONS = Object.entries(LANG_NAMES).map(([code, name]) => ({ code, name }));
/** ["kn-IN","en-IN"] -> "Kannada + English" */
export const badge = (codes = []) => codes.map((c) => LANG_NAMES[c] || c).join(' + ');
export const rupees = (n) => '₹' + Number(n).toLocaleString('en-IN');
