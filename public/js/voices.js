// Bolki Vahi: which voice speaks each language.
// Sarvam Bulbul gives natural Indian voices; v4 Flash has native personas for most languages, v3 covers all 11.
const v4 = (speaker, label) => ({ model: 'bulbul:v4-flash', speaker, label });
const v3 = (speaker, label) => ({ model: 'bulbul:v3', speaker, label });
// Classic v3 voices that speak every language.
const CLASSIC = [v3('priya', '♀ Priya'), v3('kavya', '♀ Kavya'), v3('ritu', '♀ Ritu'), v3('shreya', '♀ Shreya'), v3('roopa', '♀ Roopa'),
  v3('shubh', '♂ Shubh'), v3('aditya', '♂ Aditya'), v3('rahul', '♂ Rahul')];

// The first voice in each list is the default.
export const SARVAM_CHOICES = {
  mr: [v4('ishita_mr_conversational', '♀ Ishita · conversational'), v4('rupali_mr_stories', '♀ Rupali · stories'), v4('mrunal_mr_narration', '♀ Mrunal · narration'),
    v4('neha_mr_narration', '♀ Neha · narration'), v4('ritu_mr_narration', '♀ Ritu · narration'), v4('ritu_mr_insurance', '♀ Ritu · customer'),
    v4('nilesh_mr_conversation', '♂ Nilesh · conversational'), v4('soham_mr_narration', '♂ Soham · narration'), v4('mukul_mr_stories', '♂ Mukul · stories'),
    v3('rupali', '♀ Rupali · classic'), ...CLASSIC.filter(c => ['priya', 'kavya', 'shubh'].includes(c.speaker))],
  hi: [v4('kavya_hi_conversational', '♀ Kavya · conversational'), v4('roopa_hi_conversational', '♀ Roopa · conversational'), v4('shreya_hi_conversational', '♀ Shreya · conversational'),
    v4('ritu_hi_conversation', '♀ Ritu · conversational'), v4('simran_hi_conversation', '♀ Simran · conversational'), v4('sanchita_hi_assistant', '♀ Sanchita · assistant'),
    v4('roopa_hi_companion', '♀ Roopa · warm'), v4('aditya_hi_conversational', '♂ Aditya · conversational'), v4('rahul_hi_conversational', '♂ Rahul · conversational'),
    v4('amit_hi_conversational', '♂ Amit · conversational'), ...CLASSIC.slice(0, 3)],
  en: [v4('roopa_en_conversational', '♀ Roopa · conversational'), v4('simran_en_conversation', '♀ Simran · conversational'), v4('ishita_en_customer', '♀ Ishita · customer'),
    v4('neha_en_customer', '♀ Neha · customer'), v4('aditi_en_stories', '♀ Aditi · stories'), v4('deven_en_conversation', '♂ Deven · conversational'),
    v4('dev_en_conversational', '♂ Dev · conversational'), ...CLASSIC.slice(0, 3)],
  bn: [v4('roopa_bn_conversational', '♀ Roopa · conversational'), v4('arnab_bn_conversation', '♂ Arnab · conversational'), v4('bimal_bn_suspense', '♂ Bimal · stories'), ...CLASSIC],
  ta: [v3('kavitha', '♀ Kavitha'), v4('gokul_ta_narration', '♂ Gokul · narration'), v4('vijay_ta_narration', '♂ Vijay · narration'), v4('aravind_ta_ads', '♂ Aravind · lively'),
    v3('gokul', '♂ Gokul · classic'), v3('vijay', '♂ Vijay · classic'), ...CLASSIC],
  te: [v4('kavitha_te_conversation', '♀ Kavitha · conversational'), v4('pooja_te_conversation', '♀ Pooja · conversational'), v4('kavitha_te_narration', '♀ Kavitha · narration'),
    v4('tarun_te_narration', '♂ Tarun · narration'), ...CLASSIC],
  kn: [v4('chaitra_kn_conversation', '♀ Chaitra · conversational'), v4('chaitra_kn_narration', '♀ Chaitra · narration'), v4('suchitra_kn_narration', '♀ Suchitra · narration'),
    v4('chetan_kn_conversation', '♂ Chetan · conversational'), ...CLASSIC],
  gu: [v4('pooja_gu_conversational', '♀ Pooja · conversational'), v4('pooja_gu_customer', '♀ Pooja · customer'), v4('bhavik_gu_conversation', '♂ Bhavik · conversational'), ...CLASSIC],
  ml: [...CLASSIC.slice(0, 5), v3('kavitha', '♀ Kavitha'), ...CLASSIC.slice(5), v3('mani', '♂ Mani')],
  pa: [v4('harpreet_pa_narration', '♀ Harpreet · narration'), v4('anand_pa_conversation', '♂ Anand · conversational'), v4('anand_pa_customer', '♂ Anand · customer'),
    v4('jaspal_pa_banking', '♂ Jaspal · formal'), ...CLASSIC],
  or: [...CLASSIC],
};
export const SARVAM_VOICES = Object.fromEntries(Object.entries(SARVAM_CHOICES).map(([k, v]) => [k, v[0]]));
// Used when a persona is rejected (for example if Sarvam renames it).
export const SARVAM_FALLBACK = { model: 'bulbul:v3', speaker: 'priya', label: '♀ Priya' };

export function sarvamVoiceFor(lang, chosen) {
  const list = SARVAM_CHOICES[lang] || [];
  return list.find(v => v.speaker === chosen) || SARVAM_VOICES[lang] || SARVAM_FALLBACK;
}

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
