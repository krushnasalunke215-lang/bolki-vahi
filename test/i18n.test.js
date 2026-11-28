import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LANGS, LANG_ORDER, tr, has, amt, polite, sample, speakSummary, speakMember, whatsappText, ruleRows } from '../public/js/i18n.js';
import { attendance, isYes, isNo, command, matchMember } from '../public/js/intents.js';
import { demoState } from '../public/js/ledger.js';
import { DEMO } from '../public/js/demo-data.js';

// Everything the app says during a meeting must exist in every language (no English fallback in speech).
const SPOKEN = ['intro', 'attReask', 'attUnclear', 'savAsk', 'confirm', 'notUnderstood', 'notUnderstoodType', 'sure', 'sayAgain', 'repAsk',
  'maxOver', 'loanAsk', 'loanAskAgain', 'nameUnclear', 'isIt', 'loanHowMuch', 'noCash', 'noCashNext', 'approve', 'approved', 'notGiven',
  'moreLoans', 'cashAsk', 'cashMatch', 'cashDiff', 'sum', 'balAsk', 'balMore', 'memberBal', 'paused', 'ended', 'rupees', 'polite', 'sample'];
const MEETING_SCREEN = ['start', 'stage_att', 'stage_sav', 'stage_rep', 'stage_loan', 'stage_cash', 'stage_sum', 'qPresent', 'qSavings', 'qCorrect',
  'qApprove', 'qLoanWho', 'qBalance', 'present', 'absent', 'yes', 'no', 'approve', 'tapMic', 'listening'];

test('11 languages are listed', () => {
  assert.equal(LANG_ORDER.length, 11);
  for (const c of LANG_ORDER) assert.ok(LANGS[c] && DEMO[c], c);
});

for (const lang of LANG_ORDER) {
  test(`${LANGS[lang].english}: every spoken line and the meeting screen are translated`, () => {
    const missing = [...SPOKEN, ...MEETING_SCREEN].filter(k => !has(lang, k));
    assert.deepEqual(missing, []);
  });

  test(`${LANGS[lang].english}: the words the app suggests are understood`, () => {
    const s = sample(lang);
    assert.equal(attendance(s.present), 'present', s.present);
    assert.ok(isYes(s.yes), s.yes);
    assert.ok(isNo(tr(lang, 'no')), tr(lang, 'no'));
    assert.equal(command(s.next), 'next', s.next);
    assert.equal(command(s.end), 'end', s.end);
    assert.ok(!isYes(tr(lang, 'no')));
  });

  test(`${LANGS[lang].english}: demo group, names and read-back work`, () => {
    const g = demoState(lang).groups[0];
    assert.equal(g.lang, lang);
    assert.equal(g.members.length, 12);
    for (const m of g.members) assert.equal(matchMember(m.name.split(' ')[0], g.members).member.id, m.id, m.name);
    const mt = g.meetings[2];
    const said = speakSummary(lang, g, mt) + ' ' + speakMember(lang, g, g.members[2]) + ' ' + tr(lang, 'repAsk', polite(lang, g.members[2].name), amt(lang, 4000), amt(lang, 40));
    assert.ok(!/undefined|NaN|\[object/.test(said), said);
    assert.ok(!/undefined|NaN/.test(whatsappText(lang, g, mt)));
    assert.equal(ruleRows(lang, g, mt).length, 5);
  });
}
