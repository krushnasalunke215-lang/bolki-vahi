// Bolki Vahi: languages. Marathi, Hindi and English are complete; the other eight cover the spoken meeting and the
// main screens, and fall back to English elsewhere.
import { toMarathiWords, rupees } from './numbers.js';
import { firstName } from './intents.js';
import { meetingTotals, memberBalance, panchasutra } from './ledger.js';
import en from './lang/en.js';
import mr from './lang/mr.js';
import hi from './lang/hi.js';
import bn from './lang/bn.js';
import ta from './lang/ta.js';
import te from './lang/te.js';
import kn from './lang/kn.js';
import gu from './lang/gu.js';
import ml from './lang/ml.js';
import pa from './lang/pa.js';
import or from './lang/or.js';
import EXTRA from './lang/extra.js';

const BASE = { en, mr, hi, bn, ta, te, kn, gu, ml, pa, or };
const S = Object.fromEntries(Object.entries(BASE).map(([k, v]) => [k, { ...v, ...(EXTRA[k] || {}) }]));

// stt: browser speech recognition code. sarvam: Sarvam API code. voice: browser voice language prefix.
export const LANGS = {
  mr: { native: 'मराठी', english: 'Marathi', stt: 'mr-IN', sarvam: 'mr-IN', voice: 'mr' },
  hi: { native: 'हिन्दी', english: 'Hindi', stt: 'hi-IN', sarvam: 'hi-IN', voice: 'hi' },
  en: { native: 'English', english: 'English', stt: 'en-IN', sarvam: 'en-IN', voice: 'en' },
  bn: { native: 'বাংলা', english: 'Bengali', stt: 'bn-IN', sarvam: 'bn-IN', voice: 'bn' },
  ta: { native: 'தமிழ்', english: 'Tamil', stt: 'ta-IN', sarvam: 'ta-IN', voice: 'ta' },
  te: { native: 'తెలుగు', english: 'Telugu', stt: 'te-IN', sarvam: 'te-IN', voice: 'te' },
  kn: { native: 'ಕನ್ನಡ', english: 'Kannada', stt: 'kn-IN', sarvam: 'kn-IN', voice: 'kn' },
  gu: { native: 'ગુજરાતી', english: 'Gujarati', stt: 'gu-IN', sarvam: 'gu-IN', voice: 'gu' },
  ml: { native: 'മലയാളം', english: 'Malayalam', stt: 'ml-IN', sarvam: 'ml-IN', voice: 'ml' },
  pa: { native: 'ਪੰਜਾਬੀ', english: 'Punjabi', stt: 'pa-Guru-IN', sarvam: 'pa-IN', voice: 'pa' },
  or: { native: 'ଓଡ଼ିଆ', english: 'Odia', stt: 'or-IN', sarvam: 'od-IN', voice: 'or' },
};
export const LANG_ORDER = ['mr', 'hi', 'en', 'bn', 'ta', 'te', 'kn', 'gu', 'ml', 'pa', 'or'];
export const langOf = g => (g && LANGS[g.lang]) ? g.lang : 'mr';

// A string (or the result of a template) in the given language, falling back to English.
export function tr(lang, key, ...args) {
  const L = S[lang] || S.en;
  const v = L[key] !== undefined ? L[key] : S.en[key];
  if (v === undefined) return key;
  return typeof v === 'function' ? v(...args) : v;
}
export const has = (lang, key) => !!(S[lang] && S[lang][key] !== undefined);

// How an amount is spoken. Marathi uses words ("दोनशे रुपये"); others say digits, which every voice reads in its language.
export function amt(lang, n) {
  n = Math.round(Number(n) || 0);
  if (lang === 'mr') return toMarathiWords(n) + ' रुपये';
  return `${n} ${tr(lang, 'rupees')}`;
}

export function polite(lang, name) {
  const f = firstName(name);
  return f ? (S[lang] || S.en).polite(f) : '';
}

export const sample = lang => (S[lang] || S.en).sample;

export function speakSummary(lang, g, mt) {
  const t = meetingTotals(g, mt);
  return tr(lang, 'sum', {
    members: t.members, present: t.present, savings: amt(lang, t.savings), repaid: amt(lang, t.repayment), interest: amt(lang, t.interest),
    loans: amt(lang, t.loan), cash: amt(lang, t.cashInHand), hasRepay: !!(t.repayment || t.interest), hasLoans: !!t.loan,
  });
}

export function speakMember(lang, g, m) {
  const b = memberBalance(g, m.id);
  return tr(lang, 'memberBal', polite(lang, m.name), amt(lang, b.savings), b.outstanding > 0 ? amt(lang, b.outstanding) : null);
}

export function whatsappText(lang, g, mt) {
  const t = meetingTotals(g, mt);
  const nm = id => (g.members.find(x => x.id === id) || {}).name || '';
  const lines = [`📒 ${g.name}${g.village ? ' (' + g.village + ')' : ''}`, `${tr(lang, 'wa_meeting')}: ${mt.date}`,
    `${tr(lang, 'wa_present')}: ${t.present} / ${t.members}`, `${tr(lang, 'wa_savings')}: ${rupees(t.savings)}`];
  if (t.repayment || t.interest) lines.push(`${tr(lang, 'wa_repaid')}: ${rupees(t.repayment)} · ${tr(lang, 'wa_interest')}: ${rupees(t.interest)}`);
  if (t.loan) {
    lines.push(`${tr(lang, 'wa_loans')}: ${rupees(t.loan)}`);
    for (const e of mt.entries.filter(x => x.type === 'loan')) lines.push(`  • ${nm(e.memberId)}: ${rupees(e.amount)}`);
  }
  lines.push(`${tr(lang, 'wa_balance')}: ${rupees(t.cashInHand)}`);
  if (mt.cashCounted != null) lines.push(mt.cashCounted === t.net ? tr(lang, 'wa_cashOk', rupees(t.net)) : tr(lang, 'wa_cashBad', rupees(t.net), rupees(mt.cashCounted)));
  lines.push('— Bolki Vahi · बोलकी वही');
  return lines.join('\n');
}

// The five SHG rules with a label and a short note, ready for the screen.
export function ruleRows(lang, g, mt) {
  return panchasutra(g, mt).map(r => {
    let note = '';
    if (r.key === 'meeting') note = tr(lang, 'n_present', r.present);
    else if (r.key === 'savings') note = tr(lang, 'n_saved', r.present, r.saved);
    else if (r.key === 'loans') note = tr(lang, r.ok ? 'n_loansYes' : 'n_loansNo');
    else if (r.key === 'repay') note = r.due ? tr(lang, 'n_repayDue', r.due) : tr(lang, 'n_repayOk');
    else if (r.key === 'books') note = !r.counted ? tr(lang, 'n_booksMeeting') : tr(lang, r.ok ? 'n_booksOk' : 'n_booksBad');
    return { key: r.key, ok: r.ok, label: tr(lang, 'r_' + r.key), note };
  });
}
