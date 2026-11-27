// Bolki Vahi: understand short spoken answers (yes, no, present, commands) and match spoken names to members.
import { norm, parseAmount } from './numbers.js';

const words = list => new Set(list.map(norm));

const YES = words(['हो', 'होय', 'हा', 'हां', 'हाँ', 'हाँजी', 'हांजी', 'जी', 'बरोबर', 'बरोबरच', 'ठीक', 'ठिक', 'ओके', 'ok', 'okay',
  'yes', 'yeah', 'yup', 'चालेल', 'मंजूर', 'मंजुर', 'बराबर', 'सही', 'हाजी', 'होच', 'हा हा', 'correct', 'right', 'approved']);
const NO = words(['नाही', 'नाहीं', 'नाई', 'नाय', 'नको', 'नही', 'नहीं', 'no', 'nope', 'nahi', 'nako', 'चूक', 'चुक', 'चुकीचे',
  'चुकीचं', 'चुकले', 'गलत', 'wrong', 'cancel']);
const PRESENT = words(['हजर', 'हाजर', 'हाजिर', 'हजिर', 'आहे', 'आहेत', 'present', 'here', 'इथे', 'मी', 'उपस्थित', 'आले', 'आली']);
const ABSENT = words(['गैरहजर', 'गैरहाजर', 'गैरहाजिर', 'absent', 'अनुपस्थित', 'नाहीत', 'आली नाही', 'आल्या नाहीत']);
const SAME = words(['नेहमीप्रमाणे', 'नेहमीची', 'नेहमीचे', 'नेहमीसारखे', 'तेवढेच', 'तितकेच', 'same', 'usual', 'हमेशा', 'वही']);
const ZERO = words(['काही नाही', 'काहीच नाही', 'काही नाहीत', 'शून्य', 'zero', 'nothing', 'कुछ नहीं', 'कुछ नही']);

const COMMANDS = {
  next: words(['पुढे', 'पुढं', 'पुढील', 'पुढचे', 'पुढचं', 'next', 'skip', 'आगे', 'अगला']),
  back: words(['मागे', 'मागं', 'मागील', 'back', 'पीछे', 'previous']),
  repeat: words(['पुन्हा', 'परत सांगा', 'पुन्हा सांगा', 'repeat', 'again', 'फिर से', 'दोबारा', 'काय']),
  pause: words(['थांबा', 'थांब', 'pause', 'stop', 'रुको', 'रुकिए', 'wait']),
  end: words(['बैठक संपली', 'संपली', 'संपवा', 'संपले', 'संपवूया', 'end', 'finish', 'done', 'बस', 'खतम', 'समाप्त']),
  start: words(['बैठक सुरू करा', 'सुरू करा', 'सुरू', 'सुरु करा', 'सुरु', 'start', 'शुरू', 'चालू करा']),
};

function tokens(text) {
  return norm(text).replace(/[!?,.;:'"()।॥\-–—]/g, ' ').split(/\s+/).filter(Boolean);
}

// True if any listed word or two-word phrase appears in the text.
function hasAny(text, set) {
  const t = tokens(text);
  for (let i = 0; i < t.length; i++) {
    if (set.has(t[i])) return true;
    if (i + 1 < t.length && set.has(t[i] + ' ' + t[i + 1])) return true;
    if (i + 2 < t.length && set.has(t[i] + ' ' + t[i + 1] + ' ' + t[i + 2])) return true;
  }
  return false;
}

export const isNo = text => hasAny(text, NO);
export const isYes = text => !isNo(text) && hasAny(text, YES);
export const saysSame = text => hasAny(text, SAME);
export const saysZero = text => hasAny(text, ZERO) && !hasAny(text, YES);

export function attendance(text) {
  if (hasAny(text, ABSENT) || isNo(text)) return 'absent';
  if (hasAny(text, PRESENT) || isYes(text)) return 'present';
  return null;
}

// Longest command phrase wins, so "पुन्हा सांगा" beats "पुन्हा".
export function command(text) {
  const order = ['end', 'start', 'repeat', 'pause', 'back', 'next'];
  for (const c of order) if (hasAny(text, COMMANDS[c])) return c;
  return null;
}

// An amount, "same as usual", or "nothing" (0).
export function amountAnswer(text, usual) {
  const n = parseAmount(text);
  if (n !== null) return n;
  if (usual && saysSame(text)) return usual;
  if (saysZero(text)) return 0;
  return null;
}

// ---------- names ----------
const HONORIFICS = ['ताई', 'बाई', 'आजी', 'मावशी', 'काकू', 'काकी', 'आक्का', 'अक्का', 'वहिनी', 'दीदी', 'जी', 'सौ', 'श्रीमती', 'श्रीमती.', 'सौ.'];
const HON_N = HONORIFICS.map(norm);

// A rough sound-alike key: long and short vowels, ळ/ल, ण/न, श/ष/स treated the same.
export function nameKey(s) {
  return norm(s)
    .replace(/[ीई]/g, 'ि').replace(/[ूऊ]/g, 'ु')
    .replace(/ळ/g, 'ल').replace(/ण/g, 'न').replace(/[शष]/g, 'स')
    .replace(/[ॅ]/g, 'े').replace(/[ॉ]/g, 'ो').replace(/ः/g, '')
    .replace(/\u094d/g, '') // halant
    .replace(/[^\p{L}\p{M}\s]/gu, '')
    .trim();
}

function stripHonorific(w) {
  for (const h of HON_N) {
    if (w === h) return '';
    if (w.length > h.length + 1 && w.endsWith(h)) return w.slice(0, -h.length);
  }
  return w;
}

function lev(a, b) {
  const m = a.length, n = b.length;
  if (!m) return n; if (!n) return m;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[n];
}

const sim = (a, b) => (a && b) ? 1 - lev(a, b) / Math.max(a.length, b.length) : 0;

// Find which member a spoken text names. Returns { member, score, ambiguous, runnerUp }.
export function matchMember(text, members) {
  const said = tokens(text).filter(w => parseAmount(w) === null).map(stripHonorific).filter(Boolean).map(nameKey).filter(Boolean);
  if (!said.length || !members.length) return { member: null, score: 0, ambiguous: false };
  const scored = members.map(m => {
    const parts = nameKey(m.name).split(/\s+/).filter(Boolean);
    const first = parts[0] || '';
    const full = parts.join(' ');
    let firstS = 0, fullS = 0, surS = 0;
    for (let i = 0; i < said.length; i++) {
      firstS = Math.max(firstS, sim(said[i], first));
      if (said[i].length > first.length + 1) firstS = Math.max(firstS, sim(said[i].slice(0, first.length), first) * 0.95); // "मीनाताईंना"
      if (i + 1 < said.length) fullS = Math.max(fullS, sim(said[i] + ' ' + said[i + 1], full));
      for (const p of parts.slice(1)) surS = Math.max(surS, sim(said[i], p) * 0.8); // surname alone counts a little
    }
    if (parts.length === 1) fullS = firstS;
    return { member: m, full: fullS, score: Math.max(firstS * 0.97, fullS, surS) };
  }).sort((a, b) => b.score - a.score);
  const top = scored[0];
  const second = scored[1];
  if (!top || top.score < 0.6) return { member: null, score: top ? top.score : 0, ambiguous: false };
  const surnameDecides = top.full >= 0.85 && (!second || top.full - second.full > 0.15);
  const ambiguous = !surnameDecides && !!second && second.score >= 0.6 && top.score - second.score < 0.12;
  return { member: top.member, score: top.score, ambiguous, runnerUp: ambiguous ? second.member : null };
}

export function firstName(name) {
  return String(name || '').trim().split(/\s+/)[0] || '';
}

// "सुनीता" -> "सुनीताताई" for polite address.
export function polite(name) {
  const f = firstName(name);
  return f ? f + 'ताई' : '';
}
