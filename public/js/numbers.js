// Bolki Vahi: read rupee amounts from spoken Marathi, Hindi and English, and say amounts back in Marathi.
// Works in the browser and in Node (tests). No dependencies.

const MR = [
  'शून्य', 'एक', 'दोन', 'तीन', 'चार', 'पाच', 'सहा', 'सात', 'आठ', 'नऊ',
  'दहा', 'अकरा', 'बारा', 'तेरा', 'चौदा', 'पंधरा', 'सोळा', 'सतरा', 'अठरा', 'एकोणीस',
  'वीस', 'एकवीस', 'बावीस', 'तेवीस', 'चोवीस', 'पंचवीस', 'सव्वीस', 'सत्तावीस', 'अठ्ठावीस', 'एकोणतीस',
  'तीस', 'एकतीस', 'बत्तीस', 'तेहेतीस', 'चौतीस', 'पस्तीस', 'छत्तीस', 'सदतीस', 'अडतीस', 'एकोणचाळीस',
  'चाळीस', 'एक्केचाळीस', 'बेचाळीस', 'त्रेचाळीस', 'चव्वेचाळीस', 'पंचेचाळीस', 'सेहेचाळीस', 'सत्तेचाळीस', 'अठ्ठेचाळीस', 'एकोणपन्नास',
  'पन्नास', 'एक्कावन्न', 'बावन्न', 'त्रेपन्न', 'चोपन्न', 'पंचावन्न', 'छप्पन्न', 'सत्तावन्न', 'अठ्ठावन्न', 'एकोणसाठ',
  'साठ', 'एकसष्ट', 'बासष्ट', 'त्रेसष्ट', 'चौसष्ट', 'पासष्ट', 'सहासष्ट', 'सदुसष्ट', 'अडुसष्ट', 'एकोणसत्तर',
  'सत्तर', 'एक्काहत्तर', 'बाहत्तर', 'त्र्याहत्तर', 'चौऱ्याहत्तर', 'पंचाहत्तर', 'शहात्तर', 'सत्याहत्तर', 'अठ्ठ्याहत्तर', 'एकोणऐंशी',
  'ऐंशी', 'एक्याऐंशी', 'ब्याऐंशी', 'त्र्याऐंशी', 'चौऱ्याऐंशी', 'पंच्याऐंशी', 'शहाऐंशी', 'सत्त्याऐंशी', 'अठ्ठ्याऐंशी', 'एकोणनव्वद',
  'नव्वद', 'एक्याण्णव', 'ब्याण्णव', 'त्र्याण्णव', 'चौऱ्याण्णव', 'पंच्याण्णव', 'शहाण्णव', 'सत्त्याण्णव', 'अठ्ठ्याण्णव', 'नव्व्याण्णव',
];

const HI = [
  'शून्य', 'एक', 'दो', 'तीन', 'चार', 'पाँच', 'छह', 'सात', 'आठ', 'नौ',
  'दस', 'ग्यारह', 'बारह', 'तेरह', 'चौदह', 'पंद्रह', 'सोलह', 'सत्रह', 'अठारह', 'उन्नीस',
  'बीस', 'इक्कीस', 'बाईस', 'तेईस', 'चौबीस', 'पच्चीस', 'छब्बीस', 'सत्ताईस', 'अट्ठाईस', 'उनतीस',
  'तीस', 'इकतीस', 'बत्तीस', 'तैंतीस', 'चौंतीस', 'पैंतीस', 'छत्तीस', 'सैंतीस', 'अड़तीस', 'उनतालीस',
  'चालीस', 'इकतालीस', 'बयालीस', 'तैंतालीस', 'चवालीस', 'पैंतालीस', 'छियालीस', 'सैंतालीस', 'अड़तालीस', 'उनचास',
  'पचास', 'इक्यावन', 'बावन', 'तिरपन', 'चौवन', 'पचपन', 'छप्पन', 'सत्तावन', 'अट्ठावन', 'उनसठ',
  'साठ', 'इकसठ', 'बासठ', 'तिरसठ', 'चौंसठ', 'पैंसठ', 'छियासठ', 'सड़सठ', 'अड़सठ', 'उनहत्तर',
  'सत्तर', 'इकहत्तर', 'बहत्तर', 'तिहत्तर', 'चौहत्तर', 'पचहत्तर', 'छिहत्तर', 'सतहत्तर', 'अठहत्तर', 'उन्यासी',
  'अस्सी', 'इक्यासी', 'बयासी', 'तिरासी', 'चौरासी', 'पचासी', 'छियासी', 'सत्तासी', 'अट्ठासी', 'नवासी',
  'नब्बे', 'इक्यानबे', 'बानबे', 'तिरानबे', 'चौरानबे', 'पचानबे', 'छियानबे', 'सत्तानबे', 'अट्ठानबे', 'निन्यानबे',
];

// Common spelling variants that speech engines and people produce.
const VARIANTS = {
  'नउ': 9, 'नवू': 9, 'सोला': 16, 'एकोणिस': 19, 'विस': 20, 'चौवीस': 24, 'अठावीस': 28, 'अठ्ठाविस': 28,
  'तेहतीस': 33, 'चौत्तीस': 34, 'एकेचाळीस': 41, 'सेहचाळीस': 46, 'एक्कावन': 51, 'बावन': 52, 'त्रेपन': 53,
  'चौपन्न': 54, 'चोपन': 54, 'पंचावन': 55, 'छप्पन': 56, 'सत्तावन': 57, 'अठ्ठावन': 58, 'सदुसष्ठ': 67,
  'एकाहत्तर': 71, 'छः': 6, 'छै': 6, 'पांच': 5,
  // Fractions
  'दीड': 1.5, 'दिड': 1.5, 'अडीच': 2.5, 'आडीच': 2.5, 'पाऊण': 0.75, 'पाउण': 0.75,
  'डेढ़': 1.5, 'डेढ': 1.5, 'ढाई': 2.5, 'पौना': 0.75,
};

const EN = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18,
  nineteen: 19, twenty: 20, thirty: 30, forty: 40, fourty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
};

// Words that may sit inside an amount without ending it.
const FILLERS = new Set(['रुपये', 'रुपया', 'रुपए', 'रुपय', 'रुपयांची', 'रुपयाची', 'रु', 'रू', 'आणि', 'व', 'और', 'फक्त', 'सिर्फ',
  'rupees', 'rupee', 'rs', 'inr', 'and', 'only', 'जी', 'ताई', '₹']);

const MULT = { 'शंभर': 100, 'शे': 100, 'सौ': 100, 'hundred': 100, 'हजार': 1000, 'thousand': 1000, 'k': 1000,
  'लाख': 100000, 'lakh': 100000, 'lakhs': 100000, 'lac': 100000, 'करोड': 10000000, 'कोटी': 10000000, 'crore': 10000000 };

const PREFIX_MODS = [['साडे', 'half'], ['साढे', 'half'], ['पावणे', 'less'], ['पौने', 'less'], ['सव्वा', 'quarter'], ['सवा', 'quarter']];
const MOD_WORDS = { 'साडे': 'half', 'साढे': 'half', 'पावणे': 'less', 'पौने': 'less', 'सव्वा': 'quarter', 'सवा': 'quarter' };

const DEV_DIGITS = '०१२३४५६७८९';

// Normalise Devanagari spelling so small differences still match.
export function norm(s) {
  return String(s || '')
    .normalize('NFC')
    .replace(/[\u200c\u200d]/g, '')
    .replace(/\u093c/g, '') // nukta
    .replace(/[\u0901\u0902]/g, '') // chandrabindu, anusvara
    .replace(/ऱ/g, 'र')
    .toLowerCase();
}

const DICT = new Map();
function add(word, value) {
  const k = norm(word);
  if (!DICT.has(k)) DICT.set(k, value);
}
MR.forEach((w, i) => add(w, i));
HI.forEach((w, i) => add(w, i));
for (const [w, v] of Object.entries(VARIANTS)) if (v !== null) add(w, v);
for (const [w, v] of Object.entries(EN)) add(w, v);

const MULT_N = new Map(Object.entries(MULT).map(([k, v]) => [norm(k), v]));
const MOD_N = new Map(Object.entries(MOD_WORDS).map(([k, v]) => [norm(k), v]));
const PREFIX_N = PREFIX_MODS.map(([p, m]) => [norm(p), m]);
const FILLERS_N = new Set([...FILLERS].map(norm));
const HUNDRED_SUFFIX = norm('शे');

function applyMod(mod, n) {
  if (mod === 'half') return n + 0.5;
  if (mod === 'less') return n - 0.25;
  if (mod === 'quarter') return n + 0.25;
  return n;
}

function baseValue(tok) {
  if (/^\d+(\.\d+)?$/.test(tok)) return parseFloat(tok);
  if (DICT.has(tok)) return DICT.get(tok);
  return null;
}

// One word such as "दोनशे", "साडेतीनशे", "दीडशे", "सव्वाशे", "पंधराशे" or "200".
function wordValue(tok) {
  let mod = null;
  let t = tok;
  for (const [p, m] of PREFIX_N) {
    if (t.startsWith(p) && t.length > p.length) { mod = m; t = t.slice(p.length); break; }
  }
  let hundred = false;
  if (t.endsWith(HUNDRED_SUFFIX) && t.length > HUNDRED_SUFFIX.length) {
    hundred = true;
    t = t.slice(0, -HUNDRED_SUFFIX.length);
  } else if (mod && t === HUNDRED_SUFFIX) { // "सव्वाशे" = 1.25 x 100
    hundred = true;
    t = '';
  }
  let n = t === '' ? (mod ? 1 : null) : baseValue(t);
  if (n === null || n === undefined) return null;
  n = applyMod(mod, n);
  return { value: hundred ? n * 100 : n, hundreds: hundred };
}

function tokenize(text) {
  let s = String(text || '');
  s = s.replace(/[०-९]/g, d => String(DEV_DIGITS.indexOf(d)));
  s = s.replace(/(\d),(?=\d)/g, '$1'); // 1,500 and 1,00,000
  s = s.replace(/\/-/g, ' ');
  s = s.replace(/₹/g, ' ₹ ');
  s = s.replace(/(\d)([^\d\s.])/g, '$1 $2').replace(/([^\d\s.])(\d)/g, '$1 $2');
  s = norm(s);
  s = s.replace(/[!?,;:'"()\[\]{}।॥\-–—]/g, ' ').replace(/\.(?!\d)/g, ' ');
  return s.split(/\s+/).filter(Boolean);
}

// Returns the first spoken amount in whole rupees, or null when there is none.
export function parseAmount(text) {
  const toks = tokenize(text);
  let total = 0;
  let current = null;
  let found = false;
  let started = false;
  let pendingMod = null;
  let lastKind = null; // 'unit' | 'tens' | 'mult' | 'hundreds'
  for (const tok of toks) {
    if (MOD_N.has(tok)) { pendingMod = MOD_N.get(tok); continue; }
    if (MULT_N.has(tok)) {
      const m = MULT_N.get(tok);
      if (current === null && pendingMod === null && (m === 100)) {
        if (tok === norm('शंभर') || tok === 'hundred') { current = 100; found = true; started = true; lastKind = 'mult'; }
        continue; // "सौ" before a name is an honorific, not a number
      }
      let base = current === null ? applyMod(pendingMod, 1) : current;
      pendingMod = null;
      if (m === 100) { current = base * 100; lastKind = 'mult'; }
      else { total += base * m; current = null; lastKind = 'mult'; }
      found = true; started = true;
      continue;
    }
    const w = wordValue(tok);
    if (w) {
      let v = w.value;
      if (pendingMod) { v = w.hundreds ? applyMod(pendingMod, v / 100) * 100 : applyMod(pendingMod, v); pendingMod = null; }
      if (current === null) current = v;
      else if (lastKind === 'unit' && current >= 1 && current < 10 && Number.isInteger(current) && v >= 10 && v < 100 && !w.hundreds) current = current * 100 + v; // "two fifty"
      else current += v;
      lastKind = w.hundreds ? 'hundreds' : (v >= 10 && v < 100 && Number.isInteger(v) ? 'tens' : 'unit');
      found = true; started = true;
      continue;
    }
    if (FILLERS_N.has(tok)) continue;
    if (started) break; // another word after the amount ends it
  }
  if (!found) return null;
  const amount = Math.round(total + (current || 0));
  return Number.isFinite(amount) ? amount : null;
}

// Marathi words for an amount, for the voice to read back.
export function toMarathiWords(n) {
  n = Math.round(Math.abs(Number(n) || 0));
  if (n === 0) return MR[0];
  if (n === 100) return 'शंभर';
  const parts = [];
  const crore = Math.floor(n / 10000000);
  const lakh = Math.floor((n % 10000000) / 100000);
  const thousand = Math.floor((n % 100000) / 1000);
  const hundred = Math.floor((n % 1000) / 100);
  const rest = n % 100;
  if (crore) parts.push(toMarathiWords(crore) + ' कोटी');
  if (lakh) parts.push(MR[lakh] + ' लाख');
  if (thousand) parts.push(MR[thousand] + ' हजार');
  if (hundred) parts.push(MR[hundred] + 'शे');
  if (rest) parts.push(MR[rest]);
  return parts.join(' ');
}

// "₹2,500" style, Indian grouping.
export function rupees(n) {
  return '₹' + Math.round(Number(n) || 0).toLocaleString('en-IN');
}
