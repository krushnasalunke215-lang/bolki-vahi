// Bolki Vahi: which voice speaks each language.
// Sarvam Bulbul gives natural Indian voices; v4 Flash has native personas for most languages, v3 covers the rest.
export const SARVAM_VOICES = {
  mr: { model: 'bulbul:v4-flash', speaker: 'ishita_mr_conversational', label: 'Ishita (मराठी)' },
  hi: { model: 'bulbul:v4-flash', speaker: 'kavya_hi_conversational', label: 'Kavya (हिन्दी)' },
  en: { model: 'bulbul:v4-flash', speaker: 'roopa_en_conversational', label: 'Roopa (Indian English)' },
  bn: { model: 'bulbul:v4-flash', speaker: 'roopa_bn_conversational', label: 'Roopa (বাংলা)' },
  ta: { model: 'bulbul:v3', speaker: 'kavitha', label: 'Kavitha (தமிழ்)' },
  te: { model: 'bulbul:v4-flash', speaker: 'kavitha_te_conversation', label: 'Kavitha (తెలుగు)' },
  kn: { model: 'bulbul:v4-flash', speaker: 'chaitra_kn_conversation', label: 'Chaitra (ಕನ್ನಡ)' },
  gu: { model: 'bulbul:v4-flash', speaker: 'pooja_gu_conversational', label: 'Pooja (ગુજરાતી)' },
  ml: { model: 'bulbul:v3', speaker: 'priya', label: 'Priya (മലയാളം)' },
  pa: { model: 'bulbul:v4-flash', speaker: 'harpreet_pa_narration', label: 'Harpreet (ਪੰਜਾਬੀ)' },
  or: { model: 'bulbul:v3', speaker: 'priya', label: 'Priya (ଓଡ଼ିଆ)' },
};
// Used when a persona is rejected (for example if Sarvam renames it).
export const SARVAM_FALLBACK = { model: 'bulbul:v3', speaker: 'priya' };

// Browser voices: prefer natural (neural / online) voices, Indian variants, and female voices,
// which sound closer to the members themselves.
const NATURAL = /natural|neural|online|premium|enhanced|wavenet|google/i;
const FEMALE = /aarohi|swara|heera|kalpana|neerja|ananya|shruti|pallavi|sapna|dhwani|vani|tanishaa|female|woman|lekha|veena|kajal|आरोही|स्वरा|তানিশা|ધ્વની|ಸಪ್ನಾ|ശോഭന|பல்லவி|శ్రుతి/i;

export function voiceScore(v, code) {
  const l = String(v.lang || '').toLowerCase().replace('_', '-');
  const base = l.split('-')[0];
  if (base !== code && !(code === 'or' && base === 'od')) return -1;
  let s = 1;
  if (/-in$/.test(l)) s += 2;
  if (NATURAL.test(v.name)) s += 6;
  if (FEMALE.test(v.name)) s += 1;
  if (v.localService === false) s += 1;
  return s;
}

export const isNatural = v => !!v && NATURAL.test(v.name);

// The best browser voice for a language. Marathi falls back to a Hindi voice (same Devanagari script, Indian accent)
// rather than an English one.
export function bestVoice(voices, code) {
  const rank = c => voices.map(v => [voiceScore(v, c), v]).filter(([s]) => s >= 0).sort((a, b) => b[0] - a[0]).map(([, v]) => v);
  const own = rank(code);
  if (own.length) return { voice: own[0], fallback: false };
  if (code === 'mr') { const hi = rank('hi'); if (hi.length) return { voice: hi[0], fallback: true }; }
  return { voice: null, fallback: false };
}

export function voiceChoices(voices, code) {
  const list = voices.filter(v => voiceScore(v, code) >= 0 || (code === 'mr' && voiceScore(v, 'hi') >= 0));
  return list.sort((a, b) => Math.max(voiceScore(b, code), voiceScore(b, 'hi') - 3) - Math.max(voiceScore(a, code), voiceScore(a, 'hi') - 3));
}
