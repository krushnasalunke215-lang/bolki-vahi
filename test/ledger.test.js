import { test } from 'node:test';
import assert from 'node:assert/strict';
import { demoState, memberBalance, cashInHand, interestDue, splitPayment, startMeeting, setEntry, addLoan, meetingTotals,
  panchasutra, newGroup } from '../public/js/ledger.js';
import { speakSummary, whatsappText } from '../public/js/i18n.js';

test('demo group balances add up', () => {
  const g = demoState().groups[0];
  assert.equal(g.members.length, 12);
  assert.equal(g.meetings.length, 3);
  const b = memberBalance(g, g.members[2].id);
  assert.equal(b.loanTaken, 5000);
  assert.equal(b.outstanding, 4000);
  assert.equal(b.interest, 95);
  assert.equal(cashInHand(g), 11425);
});

test('a payment pays interest first, then the loan', () => {
  assert.deepEqual(splitPayment(550, 50, 5000), { interest: 50, principal: 500, extra: 0 });
  assert.deepEqual(splitPayment(30, 50, 5000), { interest: 30, principal: 0, extra: 0 });
  assert.deepEqual(splitPayment(700, 10, 600), { interest: 10, principal: 600, extra: 90 });
});

test('a new meeting: savings, repayment and a loan change the cash correctly', () => {
  const g = newGroup({ name: 'टेस्ट गट', monthlySaving: 200, interestRatePct: 1, openingCash: 10000, members: ['अ', 'ब', 'क'] });
  const [a, b, c] = g.members;
  const m1 = startMeeting(g);
  m1.attendance = { [a.id]: true, [b.id]: true, [c.id]: false };
  setEntry(m1, a.id, 'savings', 200);
  setEntry(m1, b.id, 'savings', 200);
  setEntry(m1, b.id, 'savings', 300); // a re-asked answer replaces, never doubles
  addLoan(m1, a.id, 2000);
  m1.status = 'closed';
  const t = meetingTotals(g, m1);
  assert.equal(t.savings, 500);
  assert.equal(t.loan, 2000);
  assert.equal(t.present, 2);
  assert.equal(t.cashInHand, 10000 + 500 - 2000);
  assert.equal(interestDue(g, a.id), 20);
  const checks = panchasutra(g, m1);
  assert.equal(checks.length, 5);
  assert.equal(checks.find(x => x.key === 'savings').ok, true);
  assert.equal(checks.find(x => x.key === 'books').ok, true);
});

test('the Marathi read-back and the WhatsApp text include the totals', () => {
  const g = demoState().groups[0];
  const last = g.meetings[2];
  const say = speakSummary('mr', g, last);
  assert.match(say, /बचत दोन हजार दोनशे रुपये/);
  assert.match(say, /अकरा हजार चारशे पंचवीस रुपये/);
  const text = whatsappText('mr', g, last);
  assert.match(text, /₹2,200/);
  assert.match(text, /₹11,425/);
});
