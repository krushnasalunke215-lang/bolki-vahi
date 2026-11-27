// Bolki Vahi: the meeting, run by voice. One member at a time: ask, listen, repeat back, confirm, save.
import { toMarathiWords } from './numbers.js';
import { isYes, isNo, attendance, command, amountAnswer, matchMember, polite } from './intents.js';
import { activeMembers, memberBalance, interestDue, splitPayment, cashInHand, meetingTotals, setEntry, addLoan,
  summarySpeech, memberSpeech, openMeeting, startMeeting } from './ledger.js';

const w = n => toMarathiWords(n) + ' रुपये';

export class MeetingFlow {
  // ui: { render(view), heard(text), toast(text), done(meeting) }
  constructor({ store, voice, ui, fast = false }) {
    this.store = store; this.voice = voice; this.ui = ui; this.fast = fast;
    this.pending = null; this.running = false; this.paused = false; this.stopped = false;
    this.manualMode = false; // after speech fails (no mic, offline), wait for taps and typing
  }

  get group() { return this.store.group; }
  get settings() { return this.store.state.settings; }

  // ---------- asking and answering ----------
  async say(text) {
    if (!text) return;
    if (this.fast) return;
    await this.voice.speak(text);
    await new Promise(r => setTimeout(r, 200)); // let the speaker go quiet before the mic opens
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

  // Called by the microphone button, and automatically after each question in hands-free mode.
  async listenNow() {
    if (!this.pending || this.listening) return;
    this.listening = true;
    this.ui.render({ ...this.current, listening: true });
    let r = await this.voice.listen({ lang: this.settings.sttLang });
    // Mixed speech: if Marathi found nothing useful, try once in Hindi.
    if (!r.error && this.current && this.current.kind === 'amount' && amountAnswer(r.text) === null && !command(r.text)
      && this.settings.fallbackLang && this.settings.fallbackLang !== this.settings.sttLang) {
      this.ui.heard(r.text + ' …');
      const r2 = await this.voice.listen({ lang: this.settings.fallbackLang });
      if (!r2.error && amountAnswer(r2.text) !== null) r = r2;
    }
    this.listening = false;
    if (r.error === 'not-allowed' || r.error === 'unsupported' || r.error === 'network') {
      this.manualMode = true;
      this.ui.toast(r.error === 'not-allowed' ? 'माइक बंद आहे. टाइप करा किंवा बटणे वापरा. (Microphone blocked: type or tap.)'
        : 'आवाज ओळख आत्ता मिळत नाही. टाइप करा. (Speech recognition unavailable: type or tap.)');
      this.ui.render({ ...this.current, listening: false, manual: true });
      return;
    }
    this.answer(r.text, r.error === 'no-speech' ? 'silence' : 'voice', { alts: r.alts });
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
  buildSteps(meeting) {
    const g = this.group;
    const members = activeMembers(g);
    const steps = [{ id: 'intro', run: () => this.intro() }];
    members.forEach((m, i) => steps.push({ id: 'att:' + m.id, stage: 'att', run: () => this.attendanceStep(m, i, members.length) }));
    members.forEach(m => steps.push({ id: 'sav:' + m.id, stage: 'sav', run: () => this.savingsStep(m, meeting) }));
    members.forEach(m => steps.push({ id: 'rep:' + m.id, stage: 'rep', run: () => this.repaymentStep(m, meeting) }));
    steps.push({ id: 'loans', stage: 'loan', run: () => this.loansStep(meeting) });
    steps.push({ id: 'cash', stage: 'cash', run: () => this.cashStep(meeting) });
    steps.push({ id: 'summary', stage: 'sum', run: () => this.summaryStep(meeting) });
    return steps;
  }

  async start() {
    const g = this.group;
    let meeting = openMeeting(g);
    if (!meeting) { meeting = startMeeting(g); this.store.save(); }
    this.meeting = meeting;
    this.steps = this.buildSteps(meeting);
    let i = Math.max(0, this.steps.findIndex(s => s.id === (meeting.progress && meeting.progress.step)));
    if (i > 0) this.ui.toast('बैठक जिथे थांबली होती तिथून पुढे. (Resuming where the meeting stopped.)');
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
        if (res === 'closed') return;
        i++;
      }
      if (!this.stopped) await this.close(meeting);
    } catch (e) {
      if (e.message !== 'stopped') { console.error(e); this.ui.toast('काहीतरी चुकले: ' + e.message); }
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

  owedBefore(memberId) {
    // what she owed before today's meeting (today's new loan is repaid from next meeting)
    const g = this.group;
    const b = memberBalance(g, memberId);
    const todayLoan = this.meeting.entries.filter(e => e.memberId === memberId && e.type === 'loan').reduce((s, e) => s + e.amount, 0);
    const todayRepaid = this.meeting.entries.filter(e => e.memberId === memberId && e.type === 'repayment').reduce((s, e) => s + e.amount, 0);
    return b.outstanding - todayLoan + todayRepaid;
  }

  stop() {
    this.stopped = true;
    this.voice.cancel();
    if (this.pending) { const r = this.pending; this.pending = null; r({ text: '', source: 'stop' }); }
  }

  // Shared handling of commands said at any step. Returns a step result, or null to continue.
  async handleCommand(ans) {
    if (ans.source === 'stop') throw new Error('stopped');
    const c = command(ans.text);
    if (!c) return null;
    if (c === 'pause') { await this.pause(); return 'repeat'; }
    if (c === 'repeat') return 'repeat';
    if (c === 'back') return 'back';
    if (c === 'end' && this.current && this.current.stage === 'sum') return 'end';
    return null; // 'next', 'end' and 'start' are handled by each step where they make sense
  }

  async pause() {
    this.paused = true;
    const v = { ...this.current, kind: 'paused', say: 'थांबलो आहे. पुढे जाण्यासाठी पुढे म्हणा.', question: 'थांबलो आहे · Paused' };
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
    const g = this.group;
    const n = activeMembers(g).length;
    await this.say(`नमस्कार. ${g.name} ची आजची बैठक सुरू झाली. आधी हजेरी घेऊया. मी नाव घेतल्यावर हजर म्हणा.`);
    this.ui.toast(`${n} सदस्य · ${n} members`);
    return 'next';
  }

  async attendanceStep(m, i, n) {
    const mt = this.meeting;
    let tries = 0;
    let say = `${polite(m.name)}?`;
    for (;;) {
      const a = await this.ask({ stage: 'att', kind: 'presence', member: m, progress: `${i + 1} / ${n}`, say,
        question: 'हजर आहात का? · Present?' });
      const c = await this.handleCommand(a); if (c) return c;
      if (a.silent) {
        tries++;
        if (tries >= 2) { mt.attendance[m.id] = false; this.store.save(); this.ui.toast(`${m.name}: गैरहजर (absent)`); return 'next'; }
        say = `${polite(m.name)}, हजर आहात का?`;
        continue;
      }
      const p = a.source === 'present' ? 'present' : a.source === 'absent' ? 'absent' : attendance(a.text);
      if (p) {
        mt.attendance[m.id] = p === 'present';
        this.store.save();
        return 'next';
      }
      if (command(a.text) === 'next') { mt.attendance[m.id] = false; this.store.save(); return 'next'; }
      tries++;
      say = 'हजर की गैरहजर?';
    }
  }

  // Ask an amount, read it back, save only after "हो". Returns { amount } or a step result string.
  async askAmount({ stage, member, progress, say, question, usual, max, confirm }) {
    let tries = 0;
    let firstSay = say;
    for (;;) {
      const a = await this.ask({ stage, kind: 'amount', member, progress, say: firstSay, question, keypad: tries >= 2 || this.manualMode });
      const c = await this.handleCommand(a); if (c) return c;
      if (command(a.text) === 'next' && amountAnswer(a.text, usual) === null) return 'skip';
      let n = a.source === 'keypad' ? Number(a.text) : amountAnswer(a.text, usual);
      if (n === null || Number.isNaN(n)) {
        tries++;
        firstSay = tries >= 2 ? 'रक्कम समजली नाही. पुन्हा सांगा, किंवा आकडे टाइप करा.' : 'रक्कम समजली नाही. पुन्हा सांगा.';
        continue;
      }
      if (a.source === 'keypad') return { amount: n }; // typed and confirmed with ✓ on the keypad
      if (max != null && n > max) {
        firstSay = `कर्ज फक्त ${w(max)} बाकी आहे. पुन्हा सांगा.`;
        continue;
      }
      if (usual && (n > usual * 5 || n > 10000)) {
        const sure = await this.ask({ stage, kind: 'yesno', member, progress, amount: n, say: `${w(n)}? खात्री आहे का?`, question: 'खात्री आहे का? · Are you sure?' });
        const c2 = await this.handleCommand(sure); if (c2) return c2;
        if (!(sure.source === 'yes' || isYes(sure.text))) { firstSay = 'ठीक आहे. रक्कम पुन्हा सांगा.'; continue; }
      }
      // Read back and confirm.
      for (;;) {
        const ok = await this.ask({ stage, kind: 'yesno', member, progress, amount: n, say: confirm(n), question: 'बरोबर? · Correct?' });
        const c3 = await this.handleCommand(ok); if (c3) return c3;
        if (ok.source === 'yes' || isYes(ok.text)) return { amount: n };
        const newer = amountAnswer(ok.text, usual); // "नाही, तीनशे" corrects it in one go
        if (newer !== null && ok.source !== 'no') { n = newer; continue; }
        if (ok.source === 'no' || isNo(ok.text)) { firstSay = 'ठीक आहे. रक्कम पुन्हा सांगा.'; break; }
        // silence or unclear: ask the confirmation again
      }
    }
  }

  async savingsStep(m, mt) {
    if (!mt.attendance[m.id]) return 'skip';
    const g = this.group;
    const present = activeMembers(g).filter(x => mt.attendance[x.id]);
    const idx = present.findIndex(x => x.id === m.id);
    const r = await this.askAmount({
      stage: 'sav', member: m, progress: `${idx + 1} / ${present.length}`, usual: Number(g.monthlySaving) || 0,
      say: `${polite(m.name)}, आजची बचत किती?`, question: 'आजची बचत किती? · Savings today?',
      confirm: n => `बचत ${w(n)}. बरोबर?`,
    });
    if (typeof r === 'string') return r === 'skip' ? 'next' : r;
    setEntry(mt, m.id, 'savings', r.amount);
    this.store.save();
    return 'next';
  }

  async repaymentStep(m, mt) {
    if (!mt.attendance[m.id]) return 'skip';
    const owed = this.owedBefore(m.id);
    if (owed <= 0) return 'skip';
    const g = this.group;
    const due = Math.round(owed * (Number(g.interestRatePct) || 0) / 100);
    const r = await this.askAmount({
      stage: 'rep', member: m, max: owed + due,
      say: `${polite(m.name)}, कर्ज ${w(owed)} बाकी आहे. या महिन्याचे व्याज ${w(due)}. आज किती भरले?`,
      question: `कर्ज बाकी ₹${owed} · व्याज ₹${due} — आज किती भरले? · Paid today?`,
      confirm: n => { const s = splitPayment(n, due, owed); return `एकूण ${w(n)}. व्याज ${w(s.interest)}, आणि कर्जफेड ${w(s.principal)}. बरोबर?`; },
    });
    if (typeof r === 'string') return r === 'skip' ? 'next' : r;
    const s = splitPayment(r.amount, due, owed);
    setEntry(mt, m.id, 'interest', s.interest);
    setEntry(mt, m.id, 'repayment', s.principal);
    this.store.save();
    return 'next';
  }

  async loansStep(mt) {
    const g = this.group;
    const members = activeMembers(g);
    let say = 'आता नवीन कर्ज. कुणाला कर्ज हवे आहे? नाव आणि रक्कम सांगा. कुणी नसेल तर पुढे म्हणा.';
    let misses = 0;
    for (;;) {
      const a = await this.ask({ stage: 'loan', kind: 'name', say, question: 'कुणाला कर्ज हवे? · Who needs a loan? (name + amount)', members });
      const c = await this.handleCommand(a); if (c) return c;
      if (a.silent) { misses++; if (misses >= 2) return 'next'; say = 'कुणाला कर्ज हवे आहे? नसेल तर पुढे म्हणा.'; continue; }
      if (command(a.text) === 'next' || (isNo(a.text) && amountAnswer(a.text) === null)) return 'next';
      let member = a.memberId ? members.find(x => x.id === a.memberId) : null;
      if (!member) {
        const mm = matchMember(a.text, members);
        if (!mm.member) { misses++; say = 'नाव समजले नाही. पुन्हा सांगा, किंवा नावावर टॅप करा.'; continue; }
        member = mm.member;
        if (mm.ambiguous) {
          const q = await this.ask({ stage: 'loan', kind: 'yesno', member, say: `${member.name} का?`, question: `${member.name}? · Is it her?` });
          const c2 = await this.handleCommand(q); if (c2) return c2;
          if (!(q.source === 'yes' || isYes(q.text))) {
            member = mm.runnerUp;
            const q2 = await this.ask({ stage: 'loan', kind: 'yesno', member, say: `${member.name} का?`, question: `${member.name}?` });
            if (!(q2.source === 'yes' || isYes(q2.text))) { say = 'ठीक आहे. नाव पुन्हा सांगा.'; continue; }
          }
        }
      }
      let amount = a.source === 'name' ? null : amountAnswer(a.text);
      if (!amount) {
        const r = await this.askAmount({ stage: 'loan', member, say: `${polite(member.name)}ना किती कर्ज हवे?`, question: 'किती कर्ज? · How much?',
          confirm: n => `${w(n)} कर्ज. बरोबर?` });
        if (typeof r === 'string') { if (r === 'skip') { say = 'आणखी कुणाला कर्ज हवे आहे?'; continue; } return r; }
        amount = r.amount;
      }
      const cash = cashInHand(g);
      if (amount > cash) {
        await this.say(`गटाकडे फक्त ${w(cash)} आहेत. इतके कर्ज देता येणार नाही.`);
        this.ui.toast(`गटाकडे फक्त ₹${cash} · Only ₹${cash} available`);
        say = 'दुसरी रक्कम किंवा दुसरे नाव सांगा, नाहीतर पुढे म्हणा.';
        continue;
      }
      const ok = await this.ask({ stage: 'loan', kind: 'yesno', member, amount, approve: true,
        say: `${polite(member.name)}ना ${w(amount)} कर्ज. अध्यक्ष, मंजूर?`, question: 'अध्यक्ष, मंजूर? · Leader, approve?' });
      const c3 = await this.handleCommand(ok); if (c3) return c3;
      if (ok.source === 'yes' || isYes(ok.text)) {
        addLoan(mt, member.id, amount);
        this.store.save();
        await this.say('कर्ज मंजूर.');
        this.ui.toast(`✓ ${member.name}: ₹${amount} कर्ज`);
      } else {
        await this.say('कर्ज दिले नाही.');
      }
      say = 'आणखी कुणाला कर्ज हवे आहे? नसेल तर पुढे म्हणा.';
      misses = 0;
    }
  }

  async cashStep(mt) {
    const t = meetingTotals(this.group, mt);
    if (t.net <= 0) return 'skip'; // loans paid out more than was collected: nothing to count on the table
    const r = await this.askAmount({
      stage: 'cash', say: `आता आजची रोख मोजा. हिशोबाप्रमाणे आज ${w(t.net)} जमा व्हायला हवेत. मोजलेली रक्कम सांगा, किंवा पुढे म्हणा.`,
      question: `आजची रोख मोजा · Count today's cash (books say ₹${t.net})`,
      confirm: n => `मोजलेली रोख ${w(n)}. बरोबर?`,
    });
    if (typeof r === 'string') return r === 'skip' ? 'next' : r;
    mt.cashCounted = r.amount;
    this.store.save();
    if (r.amount === t.net) await this.say('हिशोब जुळला.');
    else await this.say(`हिशोबात ${w(Math.abs(r.amount - t.net))} फरक आहे. कृपया पुन्हा मोजा.`);
    return 'next';
  }

  async summaryStep(mt) {
    const g = this.group;
    this.ui.render({ stage: 'sum', kind: 'summary', question: 'आजचा हिशोब · Today\'s summary', meetingId: mt.id });
    await this.say(summarySpeech(g, mt));
    let say = 'आपली शिल्लक ऐकण्यासाठी आपले नाव सांगा. बैठक संपवण्यासाठी बैठक संपली म्हणा.';
    let silences = 0;
    for (;;) {
      const a = await this.ask({ stage: 'sum', kind: 'balance', say, question: 'नाव सांगा, शिल्लक ऐका · Say a name to hear her balance', members: activeMembers(g), meetingId: mt.id, noAuto: silences >= 2 });
      if (a.source === 'stop') throw new Error('stopped');
      const c = command(a.text);
      if (a.source === 'end' || c === 'end' || c === 'next') return 'end';
      if (c === 'back') return 'back';
      if (a.silent) { silences++; say = silences >= 2 ? '' : 'आणखी कुणाला शिल्लक ऐकायची आहे?'; continue; }
      const member = a.memberId ? g.members.find(x => x.id === a.memberId) : matchMember(a.text, activeMembers(g)).member;
      if (member) { this.ui.toast(`${member.name}`); say = memberSpeech(g, member) + ' आणखी कुणी?'; }
      else say = 'नाव समजले नाही. पुन्हा सांगा.';
    }
  }

  async close(mt) {
    mt.status = 'closed';
    mt.closedAt = new Date().toISOString();
    delete mt.progress;
    this.store.save();
    await this.say('बैठक संपली. धन्यवाद.');
    this.running = false;
    this.ui.done(mt);
  }
}
