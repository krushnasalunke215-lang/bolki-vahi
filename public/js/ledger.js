// Bolki Vahi: the group's book. Pure functions over a plain state object, so they run in the browser and in tests.
import { toMarathiWords, rupees } from './numbers.js';
import { polite } from './intents.js';

export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
const today = () => new Date().toISOString().slice(0, 10);

export function newGroup({ name, village = '', monthlySaving = 200, interestRatePct = 1, openingCash = 0, members = [] }) {
  return {
    id: uid(), name, village, monthlySaving, interestRatePct, openingCash,
    createdAt: today(),
    members: members.map(n => ({ id: uid(), name: n, joined: today(), active: true })),
    meetings: [],
  };
}

export function activeMembers(group) {
  return group.members.filter(m => m.active !== false);
}

export function allEntries(group, { upTo = null, closedOnly = false } = {}) {
  const out = [];
  for (const mt of group.meetings) {
    if (closedOnly && mt.status !== 'closed') continue;
    out.push(...mt.entries);
    if (upTo && mt.id === upTo) break;
  }
  return out;
}

// Savings, loan still owed and interest paid for one member.
export function memberBalance(group, memberId, opts) {
  let savings = 0, loan = 0, repaid = 0, interest = 0, lastLoanDate = null;
  for (const mt of group.meetings) {
    for (const e of mt.entries) {
      if (e.memberId !== memberId) continue;
      if (e.type === 'savings') savings += e.amount;
      else if (e.type === 'loan') { loan += e.amount; lastLoanDate = mt.date; }
      else if (e.type === 'repayment') repaid += e.amount;
      else if (e.type === 'interest') interest += e.amount;
    }
    if (opts && opts.upTo === mt.id) break;
  }
  return { savings, loanTaken: loan, repaid, interest, outstanding: Math.max(0, loan - repaid), lastLoanDate };
}

// Interest due this meeting on what she still owes (simple monthly interest).
export function interestDue(group, memberId) {
  const { outstanding } = memberBalance(group, memberId);
  return Math.round(outstanding * (Number(group.interestRatePct) || 0) / 100);
}

// A payment pays interest first, then the loan. Anything above the loan is returned as extra.
export function splitPayment(amount, due, outstanding) {
  const interest = Math.min(amount, due);
  const principal = Math.min(amount - interest, outstanding);
  return { interest, principal, extra: amount - interest - principal };
}

export function cashInHand(group, opts) {
  let cash = Number(group.openingCash) || 0;
  for (const mt of group.meetings) {
    for (const e of mt.entries) {
      if (e.type === 'loan') cash -= e.amount; else cash += e.amount;
    }
    if (opts && opts.upTo === mt.id) break;
  }
  return cash;
}

export function meetingTotals(group, meeting) {
  const t = { savings: 0, repayment: 0, interest: 0, loan: 0, present: 0, members: 0 };
  for (const e of meeting.entries) t[e.type] = (t[e.type] || 0) + e.amount;
  const ids = Object.keys(meeting.attendance || {});
  t.members = ids.length || activeMembers(group).length;
  t.present = ids.filter(id => meeting.attendance[id]).length;
  t.net = t.savings + t.repayment + t.interest - t.loan; // cash that should be on the table today
  t.cashInHand = cashInHand(group, { upTo: meeting.id });
  return t;
}

// The five SHG rules (Panchasutra): meetings, savings, inter-loaning, repayment, books.
export function panchasutra(group, meeting) {
  const present = Object.entries(meeting.attendance || {}).filter(([, p]) => p).map(([id]) => id);
  const savedIds = new Set(meeting.entries.filter(e => e.type === 'savings' && e.amount > 0).map(e => e.memberId));
  const anyLoans = group.meetings.some(mt => mt.entries.some(e => e.type === 'loan'));
  const repayDue = activeMembers(group).filter(m => {
    const before = memberBalance(group, m.id);
    const paidNow = meeting.entries.some(e => e.memberId === m.id && (e.type === 'repayment' || e.type === 'interest'));
    const tookNow = meeting.entries.some(e => e.memberId === m.id && e.type === 'loan');
    return before.outstanding > 0 && !paidNow && !tookNow && meeting.attendance && meeting.attendance[m.id];
  });
  const booksOk = meeting.status === 'closed' && (meeting.cashCounted == null || meeting.cashCounted === meetingTotals(group, meeting).net);
  return [
    { key: 'meeting', label: 'नियमित बैठक', ok: present.length > 0, note: `${present.length} सदस्य हजर` },
    { key: 'savings', label: 'नियमित बचत', ok: present.length > 0 && present.every(id => savedIds.has(id)), note: `${present.length} पैकी ${savedIds.size} जणींची बचत` },
    { key: 'loans', label: 'अंतर्गत कर्ज', ok: anyLoans, note: anyLoans ? 'गटातून कर्ज दिले जाते' : 'अजून कर्ज नाही' },
    { key: 'repay', label: 'वेळेवर परतफेड', ok: repayDue.length === 0, note: repayDue.length ? `${repayDue.length} जणींचा हप्ता बाकी` : 'सर्व हप्ते भरले' },
    { key: 'books', label: 'अद्ययावत हिशोब', ok: booksOk, note: meeting.cashCounted == null ? 'हिशोब बैठकीतच लिहिला' : (booksOk ? 'रोख आणि हिशोब जुळले' : 'रोख आणि हिशोबात फरक') },
  ];
}

const w = n => toMarathiWords(n) + ' रुपये';

// What the app reads aloud at the end of the meeting.
export function summarySpeech(group, meeting) {
  const t = meetingTotals(group, meeting);
  const parts = [
    `आजचा हिशोब ऐका.`,
    `${t.members} पैकी ${t.present} सदस्य हजर होत्या.`,
    `आज एकूण बचत ${w(t.savings)}.`,
  ];
  if (t.repayment || t.interest) parts.push(`कर्ज परतफेड ${w(t.repayment)}, आणि व्याज ${w(t.interest)}.`);
  if (t.loan) parts.push(`नवीन कर्ज ${w(t.loan)} दिले.`);
  parts.push(`आता गटाकडे एकूण शिल्लक ${w(t.cashInHand)} आहे.`);
  return parts.join(' ');
}

export function memberSpeech(group, member) {
  const b = memberBalance(group, member.id);
  let s = `${polite(member.name)}, तुमची एकूण बचत ${w(b.savings)} आहे.`;
  s += b.outstanding > 0 ? ` तुमचे कर्ज ${w(b.outstanding)} बाकी आहे.` : ' तुमच्यावर कर्ज नाही.';
  return s;
}

// Text for WhatsApp (digits, short lines).
export function summaryText(group, meeting) {
  const t = meetingTotals(group, meeting);
  const name = m => (group.members.find(x => x.id === m) || {}).name || '';
  const lines = [
    `📒 ${group.name}${group.village ? ' (' + group.village + ')' : ''}`,
    `बैठक: ${meeting.date}`,
    `हजर: ${t.present} / ${t.members}`,
    `बचत: ${rupees(t.savings)}`,
  ];
  if (t.repayment || t.interest) lines.push(`परतफेड: ${rupees(t.repayment)} · व्याज: ${rupees(t.interest)}`);
  if (t.loan) {
    lines.push(`नवीन कर्ज: ${rupees(t.loan)}`);
    for (const e of meeting.entries.filter(x => x.type === 'loan')) lines.push(`  • ${name(e.memberId)}: ${rupees(e.amount)}`);
  }
  lines.push(`गटाकडील शिल्लक: ${rupees(t.cashInHand)}`);
  if (meeting.cashCounted != null) lines.push(meeting.cashCounted === t.net ? `✅ आजची रोख ${rupees(t.net)} जुळली` : `⚠️ आजची रोख: हिशोब ${rupees(t.net)}, मोजली ${rupees(meeting.cashCounted)}`);
  lines.push('— बोलकी वही');
  return lines.join('\n');
}

// A demo group so the app has something to show on first start.
export function demoState() {
  const g = newGroup({
    name: 'जय भवानी महिला बचत गट', village: 'माणगाव, रायगड', monthlySaving: 200, interestRatePct: 1, openingCash: 15000,
    members: ['सुनीता पाटील', 'मीना जाधव', 'शांता कदम', 'लता शिंदे', 'रेखा पवार', 'सविता माने', 'कमल गायकवाड', 'सुमन मोरे',
      'अनिता साळुंखे', 'मंगल चव्हाण', 'पुष्पा देशमुख', 'उषा भोसले'],
  });
  g.demo = true;
  const ids = g.members.map(m => m.id);
  const meeting = (date, absent, loans, repay) => {
    const mt = { id: uid(), date, status: 'closed', attendance: {}, entries: [], cashCounted: null, closedAt: date };
    ids.forEach((id, i) => { mt.attendance[id] = !absent.includes(i); });
    ids.forEach((id, i) => { if (mt.attendance[id]) mt.entries.push({ id: uid(), memberId: id, type: 'savings', amount: 200 }); });
    for (const [i, amt] of repay) {
      const out = memberBalance(g, ids[i]).outstanding; // earlier meetings only: this one is not added yet
      const s = splitPayment(amt, interestDue(g, ids[i]), out);
      if (s.interest) mt.entries.push({ id: uid(), memberId: ids[i], type: 'interest', amount: s.interest });
      if (s.principal) mt.entries.push({ id: uid(), memberId: ids[i], type: 'repayment', amount: s.principal });
    }
    for (const [i, amt] of loans) mt.entries.push({ id: uid(), memberId: ids[i], type: 'loan', amount: amt });
    g.meetings.push(mt);
  };
  meeting('2026-08-25', [9], [[2, 5000]], []);
  meeting('2026-09-25', [], [[4, 3000]], [[2, 550]]);
  meeting('2026-10-25', [7], [[6, 4000]], [[2, 545], [4, 530]]);
  return { version: 1, updatedAt: Date.now(), currentGroupId: g.id, groups: [g], settings: defaultSettings() };
}

export function defaultSettings() {
  return { handsFree: true, rate: 0.9, sttLang: 'mr-IN', fallbackLang: 'hi-IN', bigText: true };
}

export function startMeeting(group) {
  const mt = { id: uid(), date: today(), status: 'open', attendance: {}, entries: [], cashCounted: null, startedAt: Date.now() };
  group.meetings.push(mt);
  return mt;
}

export function openMeeting(group) {
  return group.meetings.find(m => m.status === 'open') || null;
}

export function lastClosedMeeting(group) {
  const closed = group.meetings.filter(m => m.status === 'closed');
  return closed[closed.length - 1] || null;
}

// Replace (not add) a member's entry of one type in a meeting, so a re-asked answer never counts twice.
export function setEntry(meeting, memberId, type, amount) {
  meeting.entries = meeting.entries.filter(e => !(e.memberId === memberId && e.type === type));
  if (amount > 0) meeting.entries.push({ id: uid(), memberId, type, amount, at: Date.now() });
}

export function addLoan(meeting, memberId, amount) {
  meeting.entries.push({ id: uid(), memberId, type: 'loan', amount, at: Date.now() });
}
