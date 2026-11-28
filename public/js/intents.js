// Bolki Vahi: understand short spoken answers (yes, no, present, commands) in 11 Indian languages,
// and match spoken names to members. The word lists are merged, so a member can answer in any of them.
import { norm, parseAmount } from './numbers.js';

const W = {
  yes: {
    mr: ['हो', 'होय', 'हा', 'हां', 'बरोबर', 'बरोबरच', 'ठीक', 'ठिक', 'चालेल', 'मंजूर', 'मंजुर', 'होच', 'ओ', 'हो हो'],
    hi: ['हाँ', 'हां', 'हाँजी', 'हांजी', 'हाँ जी', 'जी', 'जी हाँ', 'सही', 'बराबर', 'ठीक है', 'मंज़ूर', 'बिल्कुल', 'हाजी'],
    en: ['yes', 'yeah', 'yup', 'ok', 'okay', 'correct', 'right', 'approved', 'approve', 'ho', 'haan', 'han', 'ha'],
    bn: ['হ্যাঁ', 'হাঁ', 'হ্যা', 'হুম', 'ঠিক', 'ঠিক আছে', 'আচ্ছা', 'মঞ্জুর'],
    ta: ['ஆமா', 'ஆமாம்', 'ஆம்', 'சரி', 'சரிதான்', 'ஓகே', 'ஒப்புதல்'],
    te: ['అవును', 'ఔను', 'సరే', 'ఓకే', 'అవునండి', 'సరేనండి', 'ఆమోదం'],
    kn: ['ಹೌದು', 'ಹೂಂ', 'ಸರಿ', 'ಓಕೆ', 'ಹೌದ್', 'ಮಂಜೂರು'],
    gu: ['હા', 'હાં', 'હાજી', 'બરાબર', 'સાચું', 'ઠીક', 'ઠીક છે', 'મંજૂર'],
    ml: ['അതെ', 'ശരി', 'ഉവ്വ്', 'ഓക്കെ', 'അതേ', 'ശരിയാണ്'],
    pa: ['ਹਾਂ', 'ਹਾਂਜੀ', 'ਹਾਂ ਜੀ', 'ਜੀ', 'ਠੀਕ', 'ਠੀਕ ਹੈ', 'ਸਹੀ', 'ਬਿਲਕੁਲ', 'ਮਨਜ਼ੂਰ'],
    or: ['ହଁ', 'ହଁ ଜୀ', 'ଠିକ୍', 'ଠିକ', 'ଆଜ୍ଞା', 'ହଉ', 'ମଞ୍ଜୁର'],
  },
  no: {
    mr: ['नाही', 'नाहीं', 'नाई', 'नाय', 'नको', 'चूक', 'चुक', 'चुकीचे', 'चुकीचं', 'चुकले', 'नाही नाही'],
    hi: ['नहीं', 'नही', 'गलत', 'ग़लत', 'मत'],
    en: ['no', 'nope', 'nahi', 'nako', 'wrong', 'cancel'],
    bn: ['না', 'নাহ', 'ভুল'],
    ta: ['இல்லை', 'இல்ல', 'வேண்டாம்', 'தப்பு', 'தவறு'],
    te: ['కాదు', 'లేదు', 'వద్దు', 'తప్పు'],
    kn: ['ಇಲ್ಲ', 'ಬೇಡ', 'ತಪ್ಪು'],
    gu: ['ના', 'નહીં', 'ખોટું'],
    ml: ['ഇല്ല', 'വേണ്ട', 'തെറ്റ്', 'അല്ല'],
    pa: ['ਨਹੀਂ', 'ਨਾ', 'ਗਲਤ', 'ਗ਼ਲਤ'],
    or: ['ନା', 'ନାହିଁ', 'ଭୁଲ'],
  },
  present: {
    mr: ['हजर', 'हाजर', 'हजार', 'आहे', 'आहेत', 'इथे', 'मी', 'उपस्थित', 'आले', 'आली'], // "हजार": engines often hear हजर as हजार
    hi: ['हाजिर', 'हाज़िर', 'हजिर', 'हूँ', 'यहाँ', 'उपस्थित', 'आई हूँ'],
    en: ['present', 'here', 'hajar', 'hazir'],
    bn: ['উপস্থিত', 'আছি', 'হাজির', 'এসেছি'],
    ta: ['இருக்கேன்', 'இருக்கிறேன்', 'வந்திருக்கேன்', 'வந்துட்டேன்', 'உள்ளேன்', 'ஆஜர்', 'பிரசன்ட்', 'வந்துள்ளார்'],
    te: ['ఉన్నాను', 'వచ్చాను', 'హాజరు', 'ప్రెజెంట్'],
    kn: ['ಹಾಜರ್', 'ಹಾಜರು', 'ಇದ್ದೀನಿ', 'ಇದ್ದೇನೆ', 'ಬಂದಿದ್ದೇನೆ', 'ಪ್ರೆಸೆಂಟ್'],
    gu: ['હાજર', 'હાજર છું', 'છું', 'આવી છું'],
    ml: ['ഹാജർ', 'ഉണ്ട്', 'വന്നിട്ടുണ്ട്', 'പ്രസന്റ്'],
    pa: ['ਹਾਜ਼ਰ', 'ਹਾਜਰ', 'ਹਾਜ਼ਰ ਜੀ'],
    or: ['ଉପସ୍ଥିତ', 'ହାଜର', 'ଅଛି', 'ଆସିଛି'],
  },
  absent: {
    mr: ['गैरहजर', 'गैरहाजर', 'गैरहाजिर', 'अनुपस्थित', 'नाहीत', 'आली नाही', 'आल्या नाहीत'],
    hi: ['ग़ैरहाज़िर', 'गैरहाजिर', 'नहीं आई', 'अनुपस्थित'],
    en: ['absent', 'not here'],
    bn: ['অনুপস্থিত', 'আসেনি'],
    ta: ['வரவில்லை', 'வரல'],
    te: ['గైర్హాజరు', 'రాలేదు'],
    kn: ['ಗೈರು', 'ಬಂದಿಲ್ಲ'],
    gu: ['ગેરહાજર', 'નથી આવી'],
    ml: ['ഹാജരില്ല', 'വന്നില്ല'],
    pa: ['ਗ਼ੈਰਹਾਜ਼ਰ', 'ਗੈਰਹਾਜਰ', 'ਨਹੀਂ ਆਈ'],
    or: ['ଅନୁପସ୍ଥିତ', 'ଆସିନାହିଁ'],
  },
  same: { mr: ['नेहमीप्रमाणे', 'नेहमीची', 'नेहमीचे', 'नेहमीसारखे', 'तेवढेच', 'तितकेच'], hi: ['हमेशा', 'वही', 'हमेशा जितनी'], en: ['same', 'usual', 'as usual'] },
  zero: {
    mr: ['काही नाही', 'काहीच नाही', 'काही नाहीत', 'शून्य'], hi: ['कुछ नहीं', 'कुछ नही'], en: ['zero', 'nothing'],
    bn: ['কিছু না'], ta: ['ஒன்றும் இல்லை'], te: ['ఏమీ లేదు'], kn: ['ಏನೂ ಇಲ್ಲ'], gu: ['કંઈ નહીં'], ml: ['ഒന്നുമില്ല'], pa: ['ਕੁਝ ਨਹੀਂ'], or: ['କିଛି ନାହିଁ'],
  },
  next: { mr: ['पुढे', 'पुढं', 'पुढील', 'पुढचे', 'पुढचं'], hi: ['आगे', 'अगला'], en: ['next', 'skip'], bn: ['পরের', 'পরেরটা'], ta: ['அடுத்தது', 'அடுத்து'],
    te: ['తర్వాత', 'తరువాత', 'తదుపరి'], kn: ['ಮುಂದೆ', 'ಮುಂದಿನದು'], gu: ['આગળ'], ml: ['അടുത്തത്', 'അടുത്ത'], pa: ['ਅੱਗੇ'], or: ['ପରବର୍ତ୍ତୀ', 'ଆଗକୁ'] },
  back: { mr: ['मागे', 'मागं', 'मागील'], hi: ['पीछे'], en: ['back', 'previous'], bn: ['আগের', 'পিছনে'], ta: ['முந்தையது', 'பின்னால்'], te: ['వెనక్కి'],
    kn: ['ಹಿಂದೆ'], gu: ['પાછળ'], ml: ['പിന്നോട്ട്', 'മുമ്പത്തെ'], pa: ['ਪਿੱਛੇ'], or: ['ପଛକୁ'] },
  repeat: { mr: ['पुन्हा', 'परत सांगा', 'पुन्हा सांगा', 'काय'], hi: ['फिर से', 'दोबारा', 'क्या'], en: ['repeat', 'again'], bn: ['আবার', 'আবার বলুন'],
    ta: ['மறுபடியும்', 'திரும்ப சொல்லு', 'திரும்ப'], te: ['మళ్ళీ', 'మళ్ళీ చెప్పండి'], kn: ['ಮತ್ತೆ', 'ಮತ್ತೊಮ್ಮೆ', 'ಮತ್ತೆ ಹೇಳಿ'], gu: ['ફરીથી', 'ફરીથી કહો'],
    ml: ['വീണ്ടും', 'വീണ്ടും പറയൂ'], pa: ['ਦੁਬਾਰਾ', 'ਫਿਰ ਤੋਂ'], or: ['ପୁଣି', 'ପୁଣି କୁହନ୍ତୁ'] },
  pause: { mr: ['थांबा', 'थांब'], hi: ['रुको', 'रुकिए'], en: ['pause', 'stop', 'wait'], bn: ['থামুন', 'দাঁড়ান'], ta: ['நிறுத்து', 'கொஞ்சம் இருங்க'],
    te: ['ఆపు', 'ఆగండి'], kn: ['ನಿಲ್ಲಿಸಿ', 'ನಿಲ್ಲು'], gu: ['થોભો', 'રોકો'], ml: ['നിർത്തൂ', 'നിൽക്കൂ'], pa: ['ਰੁਕੋ', 'ਠਹਿਰੋ'], or: ['ଅଟକନ୍ତୁ', 'ରୁହନ୍ତୁ'] },
  end: { mr: ['बैठक संपली', 'संपली', 'संपवा', 'संपले', 'संपवूया'], hi: ['बैठक ख़त्म', 'बैठक खत्म', 'ख़त्म', 'खत्म', 'समाप्त', 'बस'], en: ['end', 'finish', 'done', 'meeting over'],
    bn: ['সভা শেষ', 'শেষ'], ta: ['கூட்டம் முடிந்தது', 'முடிந்தது', 'முடி'], te: ['సమావేశం అయిపోయింది', 'అయిపోయింది', 'ముగించు', 'ముగిసింది'],
    kn: ['ಸಭೆ ಮುಗಿಯಿತು', 'ಮುಗಿಯಿತು', 'ಮುಗಿಸಿ'], gu: ['બેઠક પૂરી', 'પૂરી', 'પૂરું'], ml: ['യോഗം കഴിഞ്ഞു', 'കഴിഞ്ഞു', 'അവസാനിപ്പിക്കൂ'],
    pa: ['ਮੀਟਿੰਗ ਖ਼ਤਮ', 'ਖ਼ਤਮ', 'ਖਤਮ'], or: ['ବୈଠକ ଶେଷ', 'ଶେଷ'] },
  start: { mr: ['बैठक सुरू करा', 'सुरू करा', 'सुरू', 'सुरु करा', 'सुरु', 'चालू करा'], hi: ['बैठक शुरू करो', 'शुरू करो', 'शुरू'], en: ['start', 'begin'],
    bn: ['সভা শুরু', 'শুরু করুন', 'শুরু'], ta: ['கூட்டம் தொடங்கு', 'தொடங்கு'], te: ['సమావేశం మొదలుపెట్టు', 'మొదలుపెట్టు', 'మొదలు'],
    kn: ['ಸಭೆ ಆರಂಭಿಸಿ', 'ಆರಂಭಿಸಿ', 'ಶುರು'], gu: ['બેઠક શરૂ કરો', 'શરૂ કરો', 'શરૂ'], ml: ['യോഗം തുടങ്ങൂ', 'തുടങ്ങൂ', 'തുടങ്ങാം'],
    pa: ['ਮੀਟਿੰਗ ਸ਼ੁਰੂ ਕਰੋ', 'ਸ਼ੁਰੂ ਕਰੋ', 'ਸ਼ੁਰੂ'], or: ['ବୈଠକ ଆରମ୍ଭ', 'ଆରମ୍ଭ କରନ୍ତୁ', 'ଆରମ୍ଭ'] },
};

const set = k => new Set(Object.values(W[k]).flat().map(norm));
const YES = set('yes'), NO = set('no'), PRESENT = set('present'), ABSENT = set('absent'), SAME = set('same'), ZERO = set('zero');
const COMMANDS = { next: set('next'), back: set('back'), repeat: set('repeat'), pause: set('pause'), end: set('end'), start: set('start') };

function tokens(text) {
  return norm(text).replace(/[!?,.;:'"()।॥\-–—]/g, ' ').split(/\s+/).filter(Boolean);
}

// True if any listed word or two/three-word phrase appears in the text.
function hasAny(text, s) {
  const t = tokens(text);
  for (let i = 0; i < t.length; i++) {
    if (s.has(t[i])) return true;
    if (i + 1 < t.length && s.has(t[i] + ' ' + t[i + 1])) return true;
    if (i + 2 < t.length && s.has(t[i] + ' ' + t[i + 1] + ' ' + t[i + 2])) return true;
  }
  return false;
}

export const isNo = text => hasAny(text, NO) && !hasAny(text, ZERO);
export const isYes = text => !hasAny(text, NO) && hasAny(text, YES);
export const saysSame = text => hasAny(text, SAME);
export const saysZero = text => hasAny(text, ZERO);

export function attendance(text) {
  if (hasAny(text, ABSENT) || hasAny(text, NO)) return 'absent';
  if (hasAny(text, PRESENT) || isYes(text)) return 'present';
  return null;
}

// Longest command phrase wins, so "पुन्हा सांगा" beats "पुन्हा".
export function command(text) {
  for (const c of ['end', 'start', 'repeat', 'pause', 'back', 'next']) if (hasAny(text, COMMANDS[c])) return c;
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
const HONORIFICS = ['ताई', 'बाई', 'आजी', 'मावशी', 'काकू', 'काकी', 'आक्का', 'अक्का', 'वहिनी', 'दीदी', 'जी', 'सौ', 'श्रीमती', 'सौ.',
  'দি', 'দিদি', 'அக்கா', 'அம்மா', 'గారు', 'అక్క', 'ಅಕ್ಕ', 'ಅವರು', 'બેન', 'ചേച്ചി', 'ਜੀ', 'ਭੈਣ', 'ଅପା', 'ମାଉସୀ', 'didi', 'tai', 'ji', 'ben'];
const HON_N = HONORIFICS.map(norm).sort((a, b) => b.length - a.length);

// A rough sound-alike key: long and short vowels, ळ/ल, ण/न, श/ष/स treated the same; viramas dropped.
export function nameKey(s) {
  return norm(s)
    .replace(/[ीई]/g, 'ि').replace(/[ूऊ]/g, 'ु')
    .replace(/ळ/g, 'ल').replace(/ण/g, 'न').replace(/[शष]/g, 'स')
    .replace(/[ॅ]/g, 'े').replace(/[ॉ]/g, 'ो').replace(/ः/g, '')
    .replace(/[\u094d\u09cd\u0a4d\u0acd\u0b4d\u0bcd\u0c4d\u0ccd\u0d4d]/g, '') // virama in every script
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
    for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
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
