// Bolki Vahi: screens and wiring.
import { Store, shareable } from './store.js';
import { Voice } from './speech.js';
import { MeetingFlow } from './flow.js';
import { rupees } from './numbers.js';
import { command, matchMember, amountAnswer, isYes, isNo, attendance } from './intents.js';
import { activeMembers, memberBalance, cashInHand, meetingTotals, openMeeting, lastClosedMeeting, newGroup, demoGroup, uid } from './ledger.js';
import { LANGS, LANG_ORDER, langOf, tr, polite, sample, speakSummary, speakMember, whatsappText, ruleRows } from './i18n.js';
import { LOGO, MIC, TICK, warli, hue } from './art.js';
import { voiceChoices, SARVAM_CHOICES } from './voices.js';

const params = new URLSearchParams(location.search);
const FAST = params.has('fast'); // tests: no speaking, no auto-listening
const $ = s => document.querySelector(s);
const view = $('#view');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const store = new Store();
let flow = null;
let lastView = null;
let typerOpen = false;

const L = () => langOf(store.group);
const T = (k, ...a) => tr(L(), k, ...a);
// A label in the group's language, with a small English hint under it.
function bi(k, ...a) {
  const lang = L();
  const main = tr(lang, k, ...a);
  const enText = tr('en', k, ...a);
  const hint = lang !== 'en' && store.state.settings.english !== false && enText !== main;
  return `<span class="mr">${esc(main)}</span>${hint ? `<span class="en">${esc(enText)}</span>` : ''}`;
}
const initial = name => esc((name || '?').trim().charAt(0));
const av = (name, cls = '') => `<span class="av ${cls}" style="--h:${hue(name)}">${initial(name)}</span>`;
const fmtDate = (d, o) => { try { return new Date(d).toLocaleDateString(L() + '-IN', o); } catch (e) { return d; } };
const dateFmt = d => fmtDate(d, { day: 'numeric', month: 'long', year: 'numeric' });
const dateShort = d => fmtDate(d, { day: 'numeric', month: 'short' });
const brand = () => (['mr', 'hi'].includes(L()) ? 'बोलकी वही' : 'Bolki Vahi');
const bubbleHtml = (inline = false) => `<div class="bubble ${inline ? 'inline' : ''}" id="bubble"><p id="heard" class="heard" aria-live="polite"></p><span id="parsed" class="parsed"></span></div>`;

const voice = new Voice({
  onInterim: t => ui.heard(t),
  onState: s => ui.voiceState(s),
  onNotice: k => ui.toast(T(k)),
  getSettings: () => store.state.settings,
  getLang: () => L(),
});

// What the app understood from what was heard, shown next to the words.
function parsedChip(text) {
  const v = lastView;
  const members = activeMembers(store.group);
  if (location.hash.startsWith('#/meeting') && v) {
    if (v.kind === 'yesno') {
      if (isYes(text)) return `<b>✓ ${esc(T(v.approve ? 'approve' : 'yes'))}</b>`;
      if (isNo(text) && amountAnswer(text) === null) return `<b class="n">✗ ${esc(T('no'))}</b>`;
    }
    if (v.kind === 'amount' || v.kind === 'yesno') { const n = amountAnswer(text, v.usual); if (n !== null) return `<b>→ ${rupees(n)}</b>`; }
    if (v.kind === 'presence') {
      const p = attendance(text);
      if (p) return p === 'present' ? `<b>✓ ${esc(T('present'))}</b>` : `<b class="n">✗ ${esc(T('absent'))}</b>`;
    }
    if (v.kind === 'name' || v.kind === 'balance') {
      const m = matchMember(text, members).member;
      if (m) { const n = amountAnswer(text); return `<b>→ ${esc(m.name)}${n ? ' · ' + rupees(n) : ''}</b>`; }
    }
  } else {
    const m = matchMember(text, members).member;
    if (m) return `<b>→ ${esc(m.name)}</b>`;
  }
  const c = { back: 'back', repeat: 'repeat', pause: 'pause', next: 'next', end: 'endMeeting', start: 'start' }[command(text)];
  return c ? `<b>→ ${esc(T(c))}</b>` : '';
}

const ui = {
  heard(text) {
    const el = $('#heard'); if (!el) return;
    el.textContent = text ? '“' + text + '”' : '';
    const b = $('#bubble'); if (b) { b.classList.toggle('has', !!text); b.classList.remove('app'); }
    const p = $('#parsed'); if (p) p.innerHTML = text ? parsedChip(text) : '';
  },
  // Show what the app is saying, as a caption (helps in noise, and for anyone watching without sound).
  said(text) {
    const el = $('#heard'), b = $('#bubble'); if (!el || !b) return;
    el.textContent = text;
    b.classList.add('has', 'app');
    const p = $('#parsed'); if (p) p.innerHTML = '';
  },
  saved(member, amount) { ui.toast(`✓ ${member.name} · ${rupees(amount)}`, 'ok'); },
  voiceState(s) { document.body.dataset.voice = s; },
  toast(text, kind = '') {
    const t = $('#toast');
    t.textContent = text;
    t.className = 'toast ' + kind;
    t.hidden = false;
    clearTimeout(ui.tt);
    ui.tt = setTimeout(() => { t.hidden = true; }, 3000);
  },
  render(v) { lastView = v; if (location.hash.startsWith('#/meeting')) renderMeeting(v); },
  done(mt) { location.hash = '#/summary/' + mt.id; },
};

function header(title, back = true) {
  const g = store.group;
  const dot = store.status === 'synced' ? 'ok' : store.status === 'offline' ? 'off' : 'local';
  $('#top').innerHTML = `
    ${back ? '<a class="back" href="#/" aria-label="home">‹</a>' : `<span class="logo">${LOGO}</span>`}
    <div class="ttl"><b>${esc(title || brand())}</b><small>${esc(g.name)}</small></div>
    <span class="dot ${dot}" title="${dot}"></span>`;
  document.documentElement.lang = L();
}

function langPicker() {
  return `<label class="langpick">🌐 <select data-act="lang" aria-label="Language">${LANG_ORDER.map(c =>
    `<option value="${c}" ${c === L() ? 'selected' : ''}>${LANGS[c].native}${c !== 'en' ? ' · ' + LANGS[c].english : ''}</option>`).join('')}</select></label>`;
}

// Switch language. A demo group is swapped for the demo group of that language, so names and voice match.
function setLang(code) {
  if (!LANGS[code]) return;
  if (flow) { flow.stop(); flow = null; }
  const g = store.group;
  if (g.demo) {
    const ng = demoGroup(code);
    store.state.groups[store.state.groups.indexOf(g)] = ng;
    store.state.currentGroupId = ng.id;
  } else g.lang = code;
  store.save();
  route();
}

// ---------- home ----------
function renderHome() {
  header('', false);
  const g = store.group;
  const open = openMeeting(g);
  const last = lastClosedMeeting(g);
  view.innerHTML = `
    <div class="toprow">${langPicker()}</div>
    <section class="hero">
      <div class="art">${warli()}</div>
      <span class="eyebrow">${esc(T('appTag'))}</span>
      <h1>${esc(g.name)}</h1>
      ${g.village ? `<div class="place">📍 ${esc(g.village)}</div>` : ''}
      <div class="hstats">
        <div><b>${activeMembers(g).length}</b>${bi('membersCount')}</div>
        <div><b>${rupees(cashInHand(g))}</b>${bi('groupBalance')}</div>
        <div><b>${last ? esc(dateShort(last.date)) : '—'}</b>${bi('lastMeeting')}</div>
      </div>
    </section>
    ${!voice.canListen ? `<p class="warn">${bi('noSpeechBrowser')}</p>` : ''}
    ${voice.canListen && !voice.hasVoice() ? `<p class="warn">${bi('noVoiceLang')}</p>` : ''}
    ${voice.canListen && !voice.cloudTts && (voice.borrowedVoice() || !voice.naturalVoice()) ? `<a class="hint" href="#/settings">🔈 ${bi('voiceHint')}</a>` : ''}
    <button class="cta" data-act="start"><span class="cta-mic">${MIC}</span><span class="lbl">${bi(open ? 'resume' : 'start')}</span><span class="go" aria-hidden="true">›</span></button>
    <p class="how-t">${esc(T('howTitle'))}</p>
    <div class="how"><div><i>🗣️</i>${esc(T('how1'))}</div><div><i>🔁</i>${esc(T('how2'))}</div><div><i>✅</i>${esc(T('how3'))}</div></div>
    <button class="quick" data-act="homeMic"><span class="ico">👂</span><span class="lbl">${bi('askBalance')}</span></button>
    ${bubbleHtml(true)}
    <nav class="grid">
      <a class="tile" href="#/members"><span class="ic">👩‍👩‍👧</span>${bi('members')}</a>
      <a class="tile" href="#/history"><span class="ic">📖</span>${bi('pastMeetings')}</a>
      <a class="tile" href="#/settings"><span class="ic">⚙️</span>${bi('settings')}</a>
    </nav>
    ${g.demo ? `<p class="note">${bi('demoNote')}</p>` : ''}`;
}

async function homeMic() {
  if (!voice.canListen) { ui.toast(T('noSpeechBrowser')); return; }
  const members = activeMembers(store.group);
  const r = await voice.listen({ accept: t => !!command(t) || !!matchMember(t, members).member });
  ui.heard(r.text);
  if (!r.text) { ui.toast(T(r.error === 'not-allowed' ? 'allowMic' : 'heardNothing')); return; }
  if (command(r.text) === 'start') { startFlow(); return; }
  const m = matchMember(r.text, members).member;
  if (m) { const s = speakMember(L(), store.group, m); ui.said(s); await voice.speak(s); return; }
  ui.toast(T('notUnderstoodUi'));
}

// ---------- meeting ----------
function startFlow() {
  if (flow && flow.running) { location.hash = '#/meeting'; return; }
  flow = new MeetingFlow({ store, voice, ui, fast: FAST });
  location.hash = '#/meeting';
  flow.start();
}

const ORDER = ['att', 'sav', 'rep', 'loan', 'cash', 'sum'];

// The meeting circle as a strip: who is done, who is absent, who is next.
function strip(v) {
  const mt = flow && flow.meeting;
  if (!mt) return '';
  return activeMembers(store.group).map(x => {
    const a = mt.attendance[x.id];
    const saved = mt.entries.some(e => e.memberId === x.id && e.type === 'savings');
    let c = a === false ? 'abs' : saved ? 'done' : a === true ? 'here' : 'todo';
    if (v.member && v.member.id === x.id) c += ' cur';
    const badge = a === false ? '<b>–</b>' : saved ? '<b>✓</b>' : '';
    return `<span class="sav ${c}" style="--h:${hue(x.name)}" title="${esc(x.name)}">${initial(x.name)}${badge}</span>`;
  }).join('');
}

function renderMeeting(v) {
  header(T('meeting'));
  if (!v) { view.innerHTML = `<p class="muted">${bi('starting')}</p>`; return; }
  const m = v.member;
  const mt = flow && flow.meeting;
  const idx = ORDER.indexOf(v.stage);
  const t = mt ? meetingTotals(store.group, mt) : null;
  let controls = '';
  if (v.kind === 'presence') controls = `<div class="yn"><button class="yes" data-act="present">✓ ${bi('present')}</button><button class="no" data-act="absent">✗ ${bi('absent')}</button></div>`;
  else if (v.kind === 'yesno') controls = `<div class="yn"><button class="yes" data-act="yes">✓ ${bi(v.approve ? 'approve' : 'yes')}</button><button class="no" data-act="no">✗ ${bi('no')}</button></div>`;
  else if (v.kind === 'amount') controls = keypad(v.keypad);
  else if (v.kind === 'name' || v.kind === 'balance') controls = `<div class="chips">${(v.members || []).map(x => `<button data-act="name" data-id="${x.id}">${av(x.name)}${esc(x.name)}</button>`).join('')}</div>
      ${v.kind === 'name' ? `<button class="wide" data-act="nextStep">${bi('noLoans')}</button>` : `<button class="wide end" data-act="end">${bi('endMeeting')}</button>`}`;
  else if (v.kind === 'paused') controls = `<button class="wide" data-act="resume">▶ ${bi('cont')}</button>`;
  const summaryBox = (v.kind === 'summary' || v.kind === 'balance') && mt ? summaryCard(mt) : '';
  view.innerHTML = `
    <div class="mtop">
      <div class="seg">${ORDER.map((k, i) => `<i class="${i < idx ? 'done' : i === idx ? 'on' : ''}"></i>`).join('')}</div>
      <div class="mrow"><span class="stg">${esc(T('stage_' + v.stage))}${v.progress ? `<span class="prog">${esc(v.progress)}</span>` : ''}</span>
        ${t ? `<span class="today">${esc(T('collectedToday'))} ${rupees(t.savings + t.repayment + t.interest)}</span>` : ''}</div>
    </div>
    <div class="strip" id="strip">${strip(v)}</div>
    <section class="card ask ${v.kind}">
      ${m ? `<div class="who">${av(m.name)}<span class="nm">${esc(m.name)}</span></div>` : ''}
      <div class="q">${esc(v.question || '')}</div>
      ${v.amount != null ? `<div class="amt">${rupees(v.amount)}</div>` : ''}
      ${typeof v.extra === 'string' ? `<div class="split">${esc(v.extra)}</div>` : ''}
      ${summaryBox}
      ${controls}
    </section>
    <div class="tools">
      <button data-act="cmd" data-cmd="back"><span class="ti">‹</span>${bi('back')}</button>
      <button data-act="cmd" data-cmd="repeat"><span class="ti">↻</span>${bi('repeat')}</button>
      <button data-act="cmd" data-cmd="pause"><span class="ti">⏸</span>${bi('pause')}</button>
      <button data-act="cmd" data-cmd="next"><span class="ti">›</span>${bi('next')}</button>
    </div>
    <details class="typer" ${typerOpen ? 'open' : ''}><summary>⌨️ ${esc(T('typeInstead'))}</summary>
      <form class="type" data-act="typed"><input id="typed" autocomplete="off" placeholder="${esc(T('typeHere'))}" aria-label="${esc(T('typeHere'))}"><button>↵</button></form>
    </details>
    <div class="dock">
      ${bubbleHtml()}
      <button id="mic" class="orb" data-act="listen" aria-label="mic">${MIC}<span class="bars"><i></i><i></i><i></i><i></i><i></i></span></button>
      <p class="vstate"><span class="vs s-idle">${bi('tapMic')}</span><span class="vs s-listen">${bi('listening')}</span><span class="vs s-speak">${bi('speakingNow')}</span></p>
    </div>`;
  const st = $('#strip'), cur = st && st.querySelector('.cur');
  if (cur) st.scrollLeft = cur.offsetLeft - st.clientWidth / 2 + cur.clientWidth / 2;
  if (typerOpen) { const i = $('#typed'); if (i) i.focus({ preventScroll: true }); }
}

function keypad(open) {
  return `<details class="pad" ${open ? 'open' : ''}><summary>⌨️ ${bi('typeAmount')}</summary>
    <div class="padshow" id="padshow">₹</div>
    <div class="keys">${[1, 2, 3, 4, 5, 6, 7, 8, 9, '⌫', 0, '✓'].map(k => `<button type="button" data-act="key" data-k="${k}" class="${k === '✓' ? 'ok' : ''}">${k}</button>`).join('')}</div>
  </details>`;
}

let padValue = '';
function padKey(k) {
  if (k === '⌫') padValue = padValue.slice(0, -1);
  else if (k === '✓') { if (padValue && flow) { const v = padValue; padValue = ''; flow.answer(v, 'keypad'); } return; }
  else if (padValue.length < 7) padValue += String(k);
  const s = $('#padshow'); if (s) s.textContent = '₹' + (padValue ? Number(padValue).toLocaleString('en-IN') : '');
}

function summaryCard(mt) {
  const t = meetingTotals(store.group, mt);
  return `<div class="totals">
      <div><b>${t.present}/${t.members}</b>${bi('presentShort')}</div>
      <div><b>${rupees(t.savings)}</b>${bi('savings')}</div>
      <div><b>${rupees(t.repayment)}</b>${bi('repaid')}</div>
      <div><b>${rupees(t.interest)}</b>${bi('interest')}</div>
      <div><b>${rupees(t.loan)}</b>${bi('newLoans')}</div>
      <div><b>${rupees(t.cashInHand)}</b>${bi('groupBalance')}</div>
    </div>`;
}

// ---------- summary of a meeting ----------
function renderSummary(id) {
  const g = store.group;
  const mt = g.meetings.find(x => x.id === id);
  if (!mt) { location.hash = '#/'; return; }
  header(T('summary'));
  const t = meetingTotals(g, mt);
  const rules = ruleRows(L(), g, mt);
  const open = mt.status === 'open';
  const rows = g.members.filter(x => x.id in (mt.attendance || {})).map(x => {
    const e = type => mt.entries.filter(y => y.memberId === x.id && y.type === type).reduce((s, y) => s + y.amount, 0);
    const b = memberBalance(g, x.id, { upTo: mt.id });
    return `<tr><td>${esc(x.name)}</td><td>${mt.attendance[x.id] ? '✓' : '✗'}</td><td>${e('savings') || ''}</td><td>${e('repayment') || ''}</td><td>${e('interest') || ''}</td><td>${e('loan') || ''}</td><td>${b.savings}</td><td>${b.outstanding || ''}</td></tr>`;
  }).join('');
  const wa = 'https://wa.me/?text=' + encodeURIComponent(whatsappText(L(), g, mt));
  const cols = ['c_name', 'c_present', 'c_savings', 'c_repaid', 'c_interest', 'c_loan', 'c_totalSavings', 'c_owed'].map(k => `<th>${esc(T(k))}</th>`).join('');
  view.innerHTML = `
    <section class="done-hero ${open ? 'open' : ''}">
      <div class="art">${warli()}</div>
      <div class="tick">${open ? MIC : TICK}</div>
      <h2>${esc(T(open ? 'meetingOpen' : 'meetingDone'))}</h2>
      <div class="date">${esc(dateFmt(mt.date))}</div>
      <div class="big">${rupees(t.savings + t.repayment + t.interest)}</div>
      <div class="bigl">${bi('collectedToday')}</div>
      <span class="score">${esc(T('rulesScore', rules.filter(r => r.ok).length))}</span>
    </section>
    <section class="card">
      ${summaryCard(mt)}
      ${mt.cashCounted != null ? `<p class="${mt.cashCounted === t.net ? 'okline' : 'warn'}">${mt.cashCounted === t.net ? '✅ ' + bi('cashOk', rupees(t.net)) : '⚠️ ' + bi('cashBad', rupees(t.net), rupees(mt.cashCounted))}</p>` : ''}
    </section>
    <div class="acts">
      <button class="pri" data-act="speakSummary" data-id="${mt.id}"><span class="ai">🔊</span>${bi('listen')}</button>
      <a class="wa" href="${wa}" target="_blank" rel="noopener"><span class="ai">💬</span>${bi('whatsapp')}</a>
      <button data-act="print"><span class="ai">🖨️</span>${bi('print')}</button>
    </div>
    ${bubbleHtml(true)}
    <section class="card">
      <h3>${bi('fiveRules')}</h3>
      <div class="rules">${rules.map(c => `<div class="rule ${c.ok ? 'ok' : 'no'}"><div class="rc">${c.ok ? '✓' : '✗'}</div><b>${esc(c.label)}</b><small>${esc(c.note)}</small></div>`).join('')}</div>
    </section>
    <section class="card register">
      <h3>${bi('register')}</h3>
      <div class="tw"><table><thead><tr>${cols}</tr></thead><tbody>${rows}</tbody></table></div>
      <p class="muted print-only">${esc(g.name)} · ${esc(g.village || '')} · ${esc(mt.date)} · Bolki Vahi</p>
    </section>
    <a class="btn wide" href="#/">${bi('home')}</a>`;
}

// ---------- members ----------
function renderMembers() {
  header(T('members'));
  const g = store.group;
  const list = activeMembers(g).map(m => {
    const b = memberBalance(g, m.id);
    return `<li><a href="#/member/${m.id}">${av(m.name)}<span class="nm">${esc(m.name)}</span>
      <span class="bal">${esc(T('savings'))} ${rupees(b.savings)}${b.outstanding ? `<em>${esc(T('loanLeft'))} ${rupees(b.outstanding)}</em>` : ''}</span></a></li>`;
  }).join('');
  view.innerHTML = `
    <form class="card add" data-act="addMember">
      <label for="newName">${bi('addMember')}</label>
      <div class="row"><input id="newName" placeholder="${esc(T('name'))}" autocomplete="off" required>
      <button type="button" data-act="speakName" aria-label="mic">🎙️</button><button>${bi('add')}</button></div>
    </form>
    <ul class="members">${list || `<li class="muted">${bi('noMembers')}</li>`}</ul>`;
}

function renderMember(id) {
  const g = store.group;
  const m = g.members.find(x => x.id === id);
  if (!m) { location.hash = '#/members'; return; }
  header(m.name);
  const b = memberBalance(g, m.id);
  const rows = g.meetings.flatMap(mt => mt.entries.filter(e => e.memberId === m.id).map(e => `<tr><td>${esc(mt.date)}</td><td>${esc(T('e_' + e.type))}</td><td>${rupees(e.amount)}</td></tr>`)).reverse().join('');
  view.innerHTML = `
    <section class="card">
      <div class="who">${av(m.name)}<span class="nm">${esc(m.name)}</span></div>
      <div class="totals">
        <div><b>${rupees(b.savings)}</b>${bi('totalSavings')}</div>
        <div><b>${rupees(b.outstanding)}</b>${bi('loanLeft')}</div>
        <div><b>${rupees(b.interest)}</b>${bi('interestPaid')}</div>
      </div>
      <div class="row">
        <button data-act="speakMember" data-id="${m.id}">🔊 ${bi('listen')}</button>
        <button data-act="renameMember" data-id="${m.id}">✎ ${bi('rename')}</button>
        <button class="danger" data-act="removeMember" data-id="${m.id}">${bi('remove')}</button>
      </div>
      ${bubbleHtml(true)}
    </section>
    <section class="card"><h3>${bi('entries')}</h3>
      <div class="tw"><table><thead><tr><th>${esc(T('date'))}</th><th>${esc(T('type'))}</th><th>${esc(T('amount'))}</th></tr></thead><tbody>${rows || '<tr><td colspan="3">—</td></tr>'}</tbody></table></div>
    </section>`;
}

// ---------- history ----------
function renderHistory() {
  header(T('pastMeetings'));
  const g = store.group;
  const items = [...g.meetings].reverse().map(mt => {
    const t = meetingTotals(g, mt);
    return `<li><a href="#/summary/${mt.id}"><b>${esc(dateFmt(mt.date))}</b>${mt.status === 'open' ? ` <em>${esc(T('inProgress'))}</em>` : ''}
      <span>${esc(T('hist', t.present, t.members, rupees(t.savings), rupees(t.loan)))}</span></a></li>`;
  }).join('');
  view.innerHTML = `<ul class="history">${items || `<li class="muted">${bi('noMeetings')}</li>`}</ul>`;
}

// ---------- settings ----------
function renderSettings() {
  header(T('settings'));
  const g = store.group;
  const s = store.state.settings;
  const groups = store.state.groups.map(x => `<option value="${x.id}" ${x.id === g.id ? 'selected' : ''}>${esc(x.name)}</option>`).join('');
  view.innerHTML = `
    <section class="card form">
      <h3>${bi('language')}</h3>
      ${langPicker()}
    </section>
    <form class="card form" data-act="saveGroup">
      <h3>${bi('group')}</h3>
      <label>${bi('groupName')}<input name="name" value="${esc(g.name)}" required></label>
      <label>${bi('village')}<input name="village" value="${esc(g.village || '')}"></label>
      <label>${bi('monthlySaving')}<input name="monthlySaving" type="number" min="0" value="${g.monthlySaving}"></label>
      <label>${bi('interestRate')}<input name="interestRatePct" type="number" min="0" step="0.5" value="${g.interestRatePct}"></label>
      <label>${bi('openingCash')}<input name="openingCash" type="number" value="${g.openingCash}"></label>
      <button>${bi('save')}</button>
    </form>
    <section class="card form">
      <h3>${bi('voice')}</h3>
      <label class="tog"><input type="checkbox" data-set="handsFree" ${s.handsFree ? 'checked' : ''}>${bi('handsFree')}</label>
      <label class="tog"><input type="checkbox" data-set="beep" ${s.beep ? 'checked' : ''}>${bi('beep')}</label>
      <label class="tog"><input type="checkbox" data-set="english" ${s.english !== false ? 'checked' : ''}>${bi('showEnglish')}</label>
      <label>${bi('voicePick')}<select data-set="voice">
        <option value="">${esc(T('autoVoice'))}</option>
        ${voiceChoices(voice.voices, LANGS[L()].voice).map(v => `<option value="${esc(v.name)}" ${((s.voices || {})[L()] === v.name) ? 'selected' : ''}>${esc(v.name)} · ${esc(v.lang)}</option>`).join('')}
      </select></label>
      <label>${bi('speed')}<input type="range" min="0.7" max="1.5" step="0.05" data-set="rate" value="${s.rate}"></label>
      <label>${bi('sarvamKey')}<input type="password" data-set="sarvamKey" value="${esc(s.sarvamKey || '')}" autocomplete="off" placeholder="sk_…"></label>
      <p class="muted small">${esc(T('sarvamHelp'))}</p>
      ${voice.key || voice.serverKey ? `<label>${bi('sarvamVoicePick')}<select data-set="sarvamVoice">
        ${(SARVAM_CHOICES[L()] || []).map(v => `<option value="${esc(v.speaker)}" ${voice.sarvamVoice().speaker === v.speaker ? 'selected' : ''}>${esc(v.label)}</option>`).join('')}
      </select></label>` : ''}
      <label class="tog"><input type="checkbox" data-set="cloudStt" ${s.cloudStt !== false ? 'checked' : ''}>${bi('cloudStt')}</label>
      <p class="muted small">${esc(T('voiceLabel'))} ${esc(voice.voiceName())} · ${esc(T('recLabel'))} ${voice.cloudStt ? 'Sarvam Saaras' : (voice.canListen ? 'browser' : '—')}
        · Sarvam: ${esc(T(voice.key || voice.serverKey ? 'keySet' : 'keyNotSet'))}</p>
      <div class="row"><button data-act="testVoice">🔊 ${bi('testVoice')}</button><button data-act="testMic">🎙️ ${bi('testMic')}</button></div>
      ${bubbleHtml(true)}
    </section>
    <section class="card form">
      <h3>${bi('switchGroup')}</h3>
      <label>${bi('currentGroup')}<select data-act="switchGroup">${groups}</select></label>
      <div class="row"><button data-act="newGroup">＋ ${bi('newGroup')}</button><button data-act="export">⬇ ${bi('backup')}</button>
      <button class="danger" data-act="resetDemo">${bi('resetDemo')}</button></div>
    </section>`;
}

// ---------- events ----------
document.addEventListener('click', async ev => {
  const el = ev.target.closest('[data-act]');
  if (!el || el.tagName === 'FORM' || el.tagName === 'SELECT') return;
  const act = el.dataset.act;
  const g = store.group;
  if (act === 'start') startFlow();
  else if (act === 'homeMic') homeMic();
  else if (act === 'listen') { if (flow) flow.listenNow(); }
  else if (['present', 'absent', 'yes', 'no', 'end', 'resume'].includes(act)) {
    const s = sample(L());
    if (flow) flow.answer({ present: s.present, absent: T('absent'), yes: s.yes, no: T('no'), end: s.end, resume: s.next }[act], act);
  }
  else if (act === 'name') { const m = g.members.find(x => x.id === el.dataset.id); if (flow && m) flow.answer(m.name, 'name', { memberId: m.id }); }
  else if (act === 'nextStep') { if (flow) flow.answer(sample(L()).next, 'typed'); }
  else if (act === 'cmd') { if (flow) flow.answer({ back: 'back', repeat: 'repeat', pause: 'pause', next: 'next' }[el.dataset.cmd], 'typed'); }
  else if (act === 'key') padKey(el.dataset.k);
  else if (act === 'speakSummary') { const mt = g.meetings.find(x => x.id === el.dataset.id); if (mt) { const s = speakSummary(L(), g, mt); ui.said(s); voice.speak(s); } }
  else if (act === 'speakMember') { const m = g.members.find(x => x.id === el.dataset.id); if (m) { const s = speakMember(L(), g, m); ui.said(s); voice.speak(s); } }
  else if (act === 'print') window.print();
  else if (act === 'speakName') {
    const r = await voice.listen({});
    if (r.text) $('#newName').value = r.text.replace(/[.।]$/, ''); else ui.toast(T('heardNothing'));
  } else if (act === 'renameMember') {
    const m = g.members.find(x => x.id === el.dataset.id);
    const n = prompt(T('newNamePrompt'), m.name);
    if (n && n.trim()) { m.name = n.trim(); store.save(); renderMember(m.id); }
  } else if (act === 'removeMember') {
    const m = g.members.find(x => x.id === el.dataset.id);
    if (confirm(T('removeConfirm', m.name))) { m.active = false; store.save(); location.hash = '#/members'; }
  } else if (act === 'testVoice') { const s = T('testPhrase', polite(L(), (activeMembers(g)[0] || { name: 'Sunita' }).name)); ui.said(s); voice.speak(s); }
  else if (act === 'testMic') { const r = await voice.listen({}); ui.heard(r.text || ('(' + (r.error || '—') + ')')); }
  else if (act === 'newGroup') {
    const n = prompt(T('newGroupPrompt'));
    if (n && n.trim()) { const ng = newGroup({ name: n.trim(), lang: L() }); store.state.groups.push(ng); store.state.currentGroupId = ng.id; store.save(); location.hash = '#/members'; }
  } else if (act === 'export') {
    const blob = new Blob([JSON.stringify(shareable(store.state), null, 1)], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `bolki-vahi-${new Date().toISOString().slice(0, 10)}.json`; a.click();
  } else if (act === 'resetDemo') {
    if (confirm(T('resetConfirm'))) {
      const keep = store.state.groups.filter(x => !x.demo);
      store.reset(L());
      store.state.groups.push(...keep);
      store.save();
      location.hash = '#/';
    }
  }
});

document.addEventListener('toggle', ev => { if (ev.target.classList && ev.target.classList.contains('typer')) typerOpen = ev.target.open; }, true);

document.addEventListener('submit', ev => {
  const f = ev.target;
  ev.preventDefault();
  const act = f.dataset.act;
  const g = store.group;
  if (act === 'typed') { const i = $('#typed'); if (flow && i.value.trim()) { flow.answer(i.value.trim(), 'typed'); i.value = ''; } }
  else if (act === 'addMember') {
    const n = $('#newName').value.trim();
    if (n) { g.members.push({ id: uid(), name: n, joined: new Date().toISOString().slice(0, 10), active: true }); store.save(); renderMembers(); $('#newName').focus(); }
  } else if (act === 'saveGroup') {
    const d = new FormData(f);
    g.name = String(d.get('name')).trim() || g.name;
    g.village = String(d.get('village')).trim();
    for (const k of ['monthlySaving', 'interestRatePct', 'openingCash']) g[k] = Number(d.get(k)) || 0;
    g.demo = false; // edited: it is now the user's own group
    store.save(); ui.toast(T('saved'), 'ok'); renderSettings();
  }
});

document.addEventListener('change', ev => {
  const el = ev.target;
  if (el.dataset.set) {
    const s = store.state.settings;
    if (el.dataset.set === 'sarvamVoice') {
      s.sarvamVoices = { ...(s.sarvamVoices || {}), [L()]: el.value }; voice.ttsBroken = false; store.save();
      const line = T('testPhrase', polite(L(), (activeMembers(store.group)[0] || { name: 'Sunita' }).name)); ui.said(line); voice.speak(line); return;
    }
    if (el.dataset.set === 'voice') { s.voices = { ...(s.voices || {}), [L()]: el.value }; store.save(); voice.speak(T('testPhrase', polite(L(), (activeMembers(store.group)[0] || { name: 'Sunita' }).name))); return; }
    s[el.dataset.set] = el.type === 'checkbox' ? el.checked : el.type === 'range' ? Number(el.value) : el.value.trim();
    if (el.dataset.set === 'sarvamKey') { voice.ttsBroken = false; voice.sttBroken = false; }
    store.save();
    if (['english', 'sarvamKey', 'cloudStt'].includes(el.dataset.set)) renderSettings();
  } else if (el.dataset.act === 'switchGroup') {
    store.state.currentGroupId = el.value; store.save(); renderSettings();
  } else if (el.dataset.act === 'lang') setLang(el.value);
});

// ---------- routing ----------
function route() {
  const [, page, id] = (location.hash || '#/').split('/');
  if (page !== 'meeting' && flow && flow.running) { flow.stop(); flow = null; } // the meeting can be resumed from home
  document.body.classList.toggle('in-meeting', page === 'meeting');
  window.scrollTo(0, 0);
  if (page === 'meeting') { if (!flow) { startFlow(); return; } renderMeeting(lastView); }
  else if (page === 'summary') renderSummary(id);
  else if (page === 'members') renderMembers();
  else if (page === 'member') renderMember(id);
  else if (page === 'history') renderHistory();
  else if (page === 'settings') renderSettings();
  else renderHome();
}

(async function boot() {
  await store.init();
  if (params.get('lang') && LANGS[params.get('lang')] && store.group.demo && store.group.lang !== params.get('lang')) setLang(params.get('lang'));
  try {
    const r = await fetch('api/config', { cache: 'no-store' });
    if (r.ok && (r.headers.get('content-type') || '').includes('json')) voice.serverKey = !!(await r.json()).sarvam;
  } catch (e) { /* static hosting: browser speech, or a key saved on this phone */ }
  store.onChange(() => { const d = document.querySelector('#top .dot'); if (d) d.className = 'dot ' + (store.status === 'synced' ? 'ok' : store.status === 'offline' ? 'off' : 'local'); });
  window.addEventListener('hashchange', route);
  route();
  // For automated tests and for people without a microphone.
  window.bolki = { store, voice, ui, hear: text => flow && flow.answer(text, 'voice'), flow: () => flow, setLang, sample: () => sample(L()), lang: L, version: '0.3.0' };
})();
