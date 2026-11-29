// Bolki Vahi: the meeting, run by voice. One member at a time: ask, listen, repeat back, confirm, save.
import { isYes, isNo, attendance, command, amountAnswer, matchMember } from './intents.js';
import { rupees } from './numbers.js';
import { activeMembers, memberBalance, splitPayment, cashInHand, meetingTotals, setEntry, addLoan, openMeeting, startMeeting } from './ledger.js';
import { tr, amt, polite, langOf, speakSummary, speakMember } from './i18n.js';

export class MeetingFlow {
  // ui: { render(view), heard(text), toast(text), done(meeting) }
  constructor({ store, voice, ui, fast = false }) {
    this.store = store; this.voice = voice; this.ui = ui; this.fast = fast;
    this.pending = null; this.running = false; this.paused = false; this.stopped = false;
    this.manualMode = false; // after speech fails (no mic, offline), wait for taps and typing
  }

  get group() { return this.store.group; }
  get settings() { return this.store.state.settings; }
  get lang() { return langOf(this.group); }
  t(key, ...a) { return tr(this.lang, key, ...a); }
  a(n) { return amt(this.lang, n); }
  p(name) { return polite(this.lang, name); }

  // ---------- asking and answering ----------
  async say(text) {
    if (!text || this.fast) return;
    if (this.ui.said) this.ui.said(text);
    await this.voice.speak(text);
    await new Promise(r => setTimeout(r, 80)); // let the speaker go quiet before the mic opens
  }

  async ask(view) {
    if (this.stopped) throw new Error('stopped');
    this.current = view;
    this.ui.render({ ...view, listening: false });
    this.ui.heard('');
    await this.say(view.say);
    if (this.stopped) throw new Error('stopped');
    return new Promise(resolve => {
      this.pending = resolve;
      if (!this.fast && !this.manualMode && !view.noAuto && this.settings.handsFree && this.voice.canListen) this.listenNow();
      else this.ui.render({ ...view, listening: false, manual: true });
    });
  }

  // What counts as a usable answer for each kind of question, so listening can stop the moment it is heard.
  acceptFor(view) {
    const members = activeMembers(this.group);
    switch (view.kind) {
      case 'presence': return { accept: t => attendance(t) !== null || !!command(t), stableMs: 250 };
      case 'yesno': return { accept: t => isYes(t) || isNo(t) || amountAnswer(t) !== null || !!command(t), stableMs: 400 };
      case 'amount': return { accept: t => amountAnswer(t, view.usual) !== null || !!command(t), stableMs: 650 };
      case 'name': return { accept: t => !!command(t) || (isNo(t) && amountAnswer(t) === null) || (!!matchMember(t, members).member && amountAnswer(t) !== null), stableMs: 700 };
      case 'balance': return { accept: t => !!command(t) || !!matchMember(t, members).member, stableMs: 500 };
      case 'paused': return { accept: t => !!command(t), stableMs: 250 };
      default: return {};
    }
  }

  // Called by the microphone button, and automatically after each question in hands-free mode.
  async listenNow() {
    if (!this.pending || this.listening) return;
    this.listening = true;
    const view = this.current;
    this.ui.render({ ...view, listening: true });
    const r = await this.voice.listen(this.acceptFor(view));
    this.listening = false;
    if (this.current !== view || !this.pending) return; // answered by a tap meanwhile
    if (r.error === 'not-allowed' || r.error === 'unsupported' || r.error === 'network') {
      this.manualMode = true;
      this.ui.toast(this.t(r.error === 'not-allowed' ? 'micBlocked' : 'sttUnavailable'));
      this.ui.render({ ...view, listening: false, manual: true });
      return;
    }
    // Prefer an alternative the engine also heard if the first one is not usable.
    const acc = this.acceptFor(view).accept;
    const best = (acc && [r.text, ...(r.alts || [])].find(x => x && acc(x))) || r.text;
    this.answer(best, r.error === 'no-speech' ? 'silence' : 'voice', { alts: r.alts });
  }

  // Every way of answering ends here: voice, typing, keypad, buttons, or window.bolki.hear() in tests.
  // source: voice | silence | typed | keypad | yes | no | present | absent | name | end | resume | stop
  answer(text, source = 'typed', extra = {}) {
    if (!this.pending) return false;
    const resolve = this.pending;
    this.pending = null;
    if (source !== 'voice' && source !== 'silence') { this.voice.stopListening(); this.listening = false; }
    this.ui.heard(text || '');
    resolve({ alts: [], ...extra, text: text || '', source, silent: source === 'silence' });
    return true;
  }

  // ---------- running the steps ----------
  buildSteps() {
    const members = activeMembers(this.group);
    const steps = [{ id: 'intro', run: () => this.intro() }];
    members.forEach((m, i) => steps.push({ id: 'att:' + m.id, run: () => this.attendanceStep(m, i, members.length) }));
    members.forEach(m => steps.push({ id: 'sav:' + m.id, run: () => this.savingsStep(m) }));
    members.forEach(m => steps.push({ id: 'rep:' + m.id, run: () => this.repaymentStep(m) }));
    steps.push({ id: 'loans', run: () => this.loansStep() });
    steps.push({ id: 'cash', run: () => this.cashStep() });
    steps.push({ id: 'summary', run: () => this.summaryStep() });
    return steps;
  }

  async start() {
    const g = this.group;
    let meeting = openMeeting(g);
    if (!meeting) { meeting = startMeeting(g); this.store.save(); }
    this.meeting = meeting;
    this.steps = this.buildSteps();
    let i = Math.max(0, this.steps.findIndex(s => s.id === (meeting.progress && meeting.progress.step)));
    if (i > 0) this.ui.toast(this.t('resuming'));
    this.running = true;
    try {
      while (i < this.steps.length && !this.stopped) {
        const step = this.steps[i];
        meeting.progress = { step: step.id, at: Date.now() };
        this.store.save();
        const res = await step.run();
        if (res === 'skip') { i++; continue; }
        if (res === 'back') { i = this.prevAsked(i); continue; }
        if (res === 'repeat') continue;
        if (res === 'end') break;
        i++;
      }
      if (!this.stopped) await this.close(meeting);
    } catch (e) {
      if (e.message !== 'stopped') { console.error(e); this.ui.toast('Error: ' + e.message); }
    } finally { this.running = false; }
  }

  // Go back to the previous step that actually asks something (skipped members don't count).
  prevAsked(i) {
    for (let j = i - 1; j > 0; j--) if (this.wouldAsk(this.steps[j])) return j;
    return Math.max(1, i - 1);
  }

  wouldAsk(step) {
    const [stage, id] = step.id.split(':');
    const mt = this.meeting;
    if (stage === 'sav') return !!mt.attendance[id];
    if (stage === 'rep') return !!mt.attendance[id] && this.owedBefore(id) > 0;
    return true;
  }

  // What she owed before today's meeting (today's new loan is repaid from the next meeting).
  owedBefore(memberId) {
    const b = memberBalance(this.group, memberId);
    const sum = type => this.meeting.entries.filter(e => e.memberId === memberId && e.type === type).reduce((s, e) => s + e.amount, 0);
    return b.outstanding - sum('loan') + sum('repayment');
  }

  stop() {
    this.stopped = true;
    this.voice.cancel();
    if (this.pending) { const r = this.pending; this.pending = null; r({ text: '', source: 'stop' }); }
  }

  // Commands said at any step. Returns a step result, or null to continue.
  async handleCommand(ans) {
    if (ans.source === 'stop') throw new Error('stopped');
    const c = command(ans.text);
    if (!c) return null;
    if (c === 'pause') { await this.pause(); return 'repeat'; }
    if (c === 'repeat') return 'repeat';
    if (c === 'back') return 'back';
    return null; // 'next', 'end' and 'start' are handled by each step where they make sense
  }

  async pause() {
    this.paused = true;
    const v = { ...this.current, kind: 'paused', say: this.t('paused'), question: this.t('qPaused') };
    for (;;) {
      const a = await this.ask(v);
      if (a.source === 'stop') throw new Error('stopped');
      if (a.source === 'resume' || ['next', 'start', 'repeat'].includes(command(a.text))) break;
      v.say = '';
    }
    this.paused = false;
  }

  // ---------- the steps ----------
  async intro() {
    await this.say(this.t('intro', this.group.name));
    this.ui.toast(this.t('membersToast', activeMembers(this.group).length));
    return 'next';
  }

  async attendanceStep(m, i, n) {
    const mt = this.meeting;
    let tries = 0;
    let say = `${this.p(m.name)}?`;
    const all = activeMembers(this.group);
    const nxt = all[all.indexOf(m) + 1];
    this.voice.prefetch && this.voice.prefetch(nxt ? `${this.p(nxt.name)}?` : this.t('savAsk', this.p(all[0].name)));
    for (;;) {
      const a = await this.ask({ stage: 'att', kind: 'presence', member: m, progress: `${i + 1} / ${n}`, say, question: this.t('qPresent') });
      const c = await this.handleCommand(a); if (c) return c;
      if (a.silent) {
        if (++tries >= 2) { mt.attendance[m.id] = false; this.store.save(); this.ui.toast(this.t('absentToast', m.name)); return 'next'; }
        say = this.t('attReask', this.p(m.name));
        continue;
      }
      const p = a.source === 'present' ? 'present' : a.source === 'absent' ? 'absent' : attendance(a.text);
      if (p) { mt.attendance[m.id] = p === 'present'; this.store.save(); return 'next'; }
      if (command(a.text) === 'next') { mt.attendance[m.id] = false; this.store.save(); return 'next'; }
      tries++;
      say = this.t('attUnclear');
    }
  }

  // Ask an amount, read it back, save only after "yes". Returns { amount } or a step result string.
  async askAmount({ stage, member, progress, say, question, usual, max, confirm, extra }) {
    let tries = 0;
    let firstSay = say;
    for (;;) {
      const a = await this.ask({ stage, kind: 'amount', member, progress, say: firstSay, question, usual, keypad: tries >= 2 || this.manualMode });
      const c = await this.handleCommand(a); if (c) return c;
      if (command(a.text) === 'next' && amountAnswer(a.text, usual) === null) return 'skip';
      let n = a.source === 'keypad' ? Number(a.text) : amountAnswer(a.text, usual);
      if (n === null || Number.isNaN(n)) {
        tries++;
        firstSay = this.t(tries >= 2 ? 'notUnderstoodType' : 'notUnderstood');
        continue;
      }
      if (a.source === 'keypad') return { amount: n }; // typed and confirmed with ✓ on the keypad
      if (max != null && n > max) { firstSay = this.t('maxOver', this.a(max)); continue; }
      if (usual && (n > usual * 5 || n > 10000)) {
        const sure = await this.ask({ stage, kind: 'yesno', member, progress, amount: n, say: this.t('sure', this.a(n)), question: this.t('qSure'), extra: extra && extra(n) });
        const c2 = await this.handleCommand(sure); if (c2) return c2;
        if (!(sure.source === 'yes' || isYes(sure.text))) { firstSay = this.t('sayAgain'); continue; }
      }
      for (;;) { // read back and confirm
        const ok = await this.ask({ stage, kind: 'yesno', member, progress, amount: n, say: confirm ? confirm(n) : this.t('confirm', this.a(n)), question: this.t('qCorrect'), extra: extra && extra(n) });
        const c3 = await this.handleCommand(ok); if (c3) return c3;
        if (ok.source === 'yes' || isYes(ok.text)) return { amount: n };
        const newer = ok.source === 'no' ? null : amountAnswer(ok.text, usual); // "नाही, तीनशे" corrects it in one go
        if (newer !== null) { n = newer; continue; }
        if (ok.source === 'no' || isNo(ok.text)) { firstSay = this.t('sayAgain'); break; }
      }
    }
  }

  async savingsStep(m) {
    const mt = this.meeting;
    if (!mt.attendance[m.id]) return 'skip';
    const present = activeMembers(this.group).filter(x => mt.attendance[x.id]);
    const usual = Number(this.group.monthlySaving) || 0;
    const nxt = present[present.findIndex(x => x.id === m.id) + 1];
    if (this.voice.prefetch) {
      if (usual) this.voice.prefetch(this.t('confirm', this.a(usual)));
      if (nxt) this.voice.prefetch(this.t('savAsk', this.p(nxt.name)));
    }
    const r = await this.askAmount({
      stage: 'sav', member: m, progress: `${present.findIndex(x => x.id === m.id) + 1} / ${present.length}`, usual: Number(this.group.monthlySaving) || 0,
      say: this.t('savAsk', this.p(m.name)), question: this.t('qSavings'),
    });
    if (typeof r === 'string') return r === 'skip' ? 'next' : r;
    setEntry(mt, m.id, 'savings', r.amount);
    this.store.save();
    if (this.ui.saved) this.ui.saved(m, r.amount);
    return 'next';
  }

  async repaymentStep(m) {
    const mt = this.meeting;
    if (!mt.attendance[m.id]) return 'skip';
    const owed = this.owedBefore(m.id);
    if (owed <= 0) return 'skip';
    const due = Math.round(owed * (Number(this.group.interestRatePct) || 0) / 100);
    const r = await this.askAmount({
      stage: 'rep', member: m, max: owed + due,
      say: this.t('repAsk', this.p(m.name), this.a(owed), this.a(due)), question: this.t('qRepay', rupees(owed), rupees(due)),
      extra: n => { const s = splitPayment(n, due, owed); return `${this.t('interest')} ${rupees(s.interest)} · ${this.t('repaid')} ${rupees(s.principal)}`; },
    });
    if (typeof r === 'string') return r === 'skip' ? 'next' : r;
    const s = splitPayment(r.amount, due, owed);
    setEntry(mt, m.id, 'interest', s.interest);
    setEntry(mt, m.id, 'repayment', s.principal);
    this.store.save();
    if (this.ui.saved) this.ui.saved(m, r.amount);
    return 'next';
  }

  async loansStep() {
    const mt = this.meeting;
    const members = activeMembers(this.group);
    let say = this.t('loanAsk');
    let misses = 0;
    for (;;) {
      const a = await this.ask({ stage: 'loan', kind: 'name', say, question: this.t('qLoanWho'), members });
      const c = await this.handleCommand(a); if (c) return c;
      if (a.silent) { if (++misses >= 2) return 'next'; say = this.t('loanAskAgain'); continue; }
      if (command(a.text) === 'next' || (isNo(a.text) && amountAnswer(a.text) === null)) return 'next';
      let member = a.memberId ? members.find(x => x.id === a.memberId) : null;
      if (!member) {
        const mm = matchMember(a.text, members);
        if (!mm.member) { misses++; say = this.t('nameUnclear'); continue; }
        member = mm.member;
        if (mm.ambiguous) {
          const q = await this.ask({ stage: 'loan', kind: 'yesno', member, say: this.t('isIt', member.name), question: `${member.name}?` });
          const c2 = await this.handleCommand(q); if (c2) return c2;
          if (!(q.source === 'yes' || isYes(q.text))) {
            member = mm.runnerUp;
            const q2 = await this.ask({ stage: 'loan', kind: 'yesno', member, say: this.t('isIt', member.name), question: `${member.name}?` });
            if (!(q2.source === 'yes' || isYes(q2.text))) { say = this.t('nameUnclear'); continue; }
          }
        }
      }
      let amount = a.source === 'name' ? null : amountAnswer(a.text);
      if (!amount) {
        const r = await this.askAmount({ stage: 'loan', member, say: this.t('loanHowMuch', this.p(member.name)), question: this.t('qLoanHowMuch') });
        if (typeof r === 'string') { if (r === 'skip') { say = this.t('moreLoans'); continue; } return r; }
        amount = r.amount;
      }
      const cash = cashInHand(this.group);
      if (amount > cash) {
        await this.say(this.t('noCash', this.a(cash)));
        this.ui.toast(this.t('onlyCash', rupees(cash)));
        say = this.t('noCashNext');
        continue;
      }
      const ok = await this.ask({ stage: 'loan', kind: 'yesno', member, amount, approve: true,
        say: this.t('approve', this.p(member.name), this.a(amount)), question: this.t('qApprove') });
      const c3 = await this.handleCommand(ok); if (c3) return c3;
      if (ok.source === 'yes' || isYes(ok.text)) {
        addLoan(mt, member.id, amount);
        this.store.save();
        await this.say(this.t('approved'));
        this.ui.toast(this.t('loanOk', member.name, rupees(amount)), 'ok');
      } else {
        await this.say(this.t('notGiven'));
      }
      say = this.t('moreLoans');
      misses = 0;
    }
  }

  async cashStep() {
    const mt = this.meeting;
    const t = meetingTotals(this.group, mt);
    if (t.net <= 0) return 'skip'; // loans paid out more than was collected: nothing to count on the table
    const r = await this.askAmount({ stage: 'cash', say: this.t('cashAsk', this.a(t.net)), question: this.t('qCash', rupees(t.net)) });
    if (typeof r === 'string') return r === 'skip' ? 'next' : r;
    mt.cashCounted = r.amount;
    this.store.save();
    await this.say(r.amount === t.net ? this.t('cashMatch') : this.t('cashDiff', this.a(Math.abs(r.amount - t.net))));
    return 'next';
  }

  async summaryStep() {
    const g = this.group, mt = this.meeting;
    this.ui.render({ stage: 'sum', kind: 'summary', question: this.t('qSummary'), meetingId: mt.id });
    await this.say(speakSummary(this.lang, g, mt));
    let say = this.t('balAsk');
    let silences = 0;
    for (;;) {
      const a = await this.ask({ stage: 'sum', kind: 'balance', say, question: this.t('qBalance'), members: activeMembers(g), meetingId: mt.id, noAuto: silences >= 2 });
      if (a.source === 'stop') throw new Error('stopped');
      const c = command(a.text);
      if (a.source === 'end' || c === 'end' || c === 'next') return 'end';
      if (c === 'back') return 'back';
      if (a.silent) { silences++; say = silences >= 2 ? '' : this.t('balMore'); continue; }
      const member = a.memberId ? g.members.find(x => x.id === a.memberId) : matchMember(a.text, activeMembers(g)).member;
      if (member) { this.ui.toast(member.name); say = speakMember(this.lang, g, member) + ' ' + this.t('balMore'); }
      else say = this.t('nameUnclear');
    }
  }

  async close(mt) {
    mt.status = 'closed';
    mt.closedAt = new Date().toISOString();
    delete mt.progress;
    this.store.save();
    await this.say(this.t('ended'));
    this.running = false;
    this.ui.done(mt);
  }
}
