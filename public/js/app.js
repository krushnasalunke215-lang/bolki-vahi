// Bolki Vahi: screens and wiring.
import { Store, shareable } from './store.js';
import { Voice } from './speech.js';
import { MeetingFlow } from './flow.js';
import { rupees } from './numbers.js';
import { command, matchMember } from './intents.js';
import { activeMembers, memberBalance, cashInHand, meetingTotals, openMeeting, lastClosedMeeting, newGroup, demoGroup, uid } from './ledger.js';
import { LANGS, LANG_ORDER, langOf, tr, polite, sample, speakSummary, speakMember, whatsappText, ruleRows } from './i18n.js';

const params = new URLSearchParams(location.search);
const FAST = params.has('fast'); // tests: no speaking, no auto-listening
const $ = s => document.querySelector(s);
const view = $('#view');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const store = new Store();
let flow = null;
let lastView = null;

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
const dateFmt = d => { try { return new Date(d).toLocaleDateString(L() + '-IN', { day: 'numeric', month: 'long', year: 'numeric' }); } catch (e) { return d; } };
const brand = () => (['mr', 'hi'].includes(L()) ? 'बोलकी वही' : 'Bolki Vahi');

const voice = new Voice({
  onInterim: t => ui.heard(t),
  onState: s => ui.voiceState(s),
  onNotice: k => ui.toast(T(k)),
  getSettings: () => store.state.settings,
  getLang: () => L(),
});

const ui = {
  heard(text) { const el = $('#heard'); if (el) el.textContent = text ? '“' + text + '”' : ''; },
  voiceState(s) { document.body.dataset.voice = s; },
  toast(text) {
    const t = $('#toast');
    t.textContent = text;
    t.hidden = false;
    clearTimeout(ui.tt);
    ui.tt = setTimeout(() => { t.hidden = true; }, 3500);
  },
  render(v) { lastView = v; if (location.hash.startsWith('#/meeting')) renderMeeting(v); },
  done(mt) { location.hash = '#/summary/' + mt.id; },
};

function header(title, back = true) {
  const g = store.group;
  const dot = store.status === 'synced' ? 'ok' : store.status === 'offline' ? 'off' : 'local';
  $('#top').innerHTML = `
    ${back ? '<a class="back" href="#/" aria-label="home">‹</a>' : '<span class="logo" aria-hidden="true">📒</span>'}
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
    const i = store.state.groups.indexOf(g);
    store.state.groups[i] = ng;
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
    <div class="toprow"><span class="tag">${esc(T('appTag'))}</span>${langPicker()}</div>
    <section class="card hero">
      <div class="big-name">${esc(g.name)}</div>
      <div class="muted">${esc(g.village || '')}</div>
      <div class="stats">
        <div><b>${activeMembers(g).length}</b>${bi('membersCount')}</div>
        <div><b>${rupees(cashInHand(g))}</b>${bi('groupBalance')}</div>
        <div><b>${last ? esc(dateFmt(last.date)) : '—'}</b>${bi('lastMeeting')}</div>
      </div>
    </section>
    ${!voice.canListen ? `<p class="warn">${bi('noSpeechBrowser')}</p>` : ''}
    ${!voice.hasVoice() ? `<p class="warn">${bi('noVoiceLang')}</p>` : ''}
    <button class="start" data-act="start"><span class="ico">🎙️</span><span class="lbl">${bi(open ? 'resume' : 'start')}</span></button>
    <button class="mic-wide" data-act="homeMic"><span class="ico">🗣️</span><span class="lbl">${bi('askVoice')}</span></button>
    <p id="heard" class="heard" aria-live="polite"></p>
    <nav class="grid">
      <a class="tile" href="#/members"><span>👩‍👩‍👧</span>${bi('members')}</a>
      <a class="tile" href="#/history"><span>📖</span>${bi('pastMeetings')}</a>
      <a class="tile" href="#/settings"><span>⚙️</span>${bi('settings')}</a>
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
  if (m) { ui.toast(m.name); await voice.speak(speakMember(L(), store.group, m)); return; }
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

function renderMeeting(v) {
  header(T('meeting'));
  if (!v) { view.innerHTML = `<p class="muted">${bi('starting')}</p>`; return; }
  const m = v.member;
  const stepper = ORDER.map(k => `<li class="${k === v.stage ? 'on' : ORDER.indexOf(k) < ORDER.indexOf(v.stage) ? 'done' : ''}">${esc(T('stage_' + k))}</li>`).join('');
  let controls = '';
  if (v.kind === 'presence') controls = `<div class="yn"><button class="yes" data-act="present">✓ ${bi('present')}</button><button class="no" data-act="absent">✗ ${bi('absent')}</button></div>`;
  else if (v.kind === 'yesno') controls = `<div class="yn"><button class="yes" data-act="yes">✓ ${bi(v.approve ? 'approve' : 'yes')}</button><button class="no" data-act="no">✗ ${bi('no')}</button></div>`;
  else if (v.kind === 'amount') controls = keypad(v.keypad || v.manual);
  else if (v.kind === 'name' || v.kind === 'balance') controls = `<div class="chips">${(v.members || []).map(x => `<button data-act="name" data-id="${x.id}">${esc(x.name)}</button>`).join('')}</div>
      ${v.kind === 'name' ? `<button class="wide" data-act="nextStep">${bi('noLoans')}</button>` : `<button class="wide end" data-act="end">${bi('endMeeting')}</button>`}`;
  else if (v.kind === 'paused') controls = `<button class="wide" data-act="resume">▶ ${bi('cont')}</button>`;
  const summaryBox = (v.kind === 'summary' || v.kind === 'balance') && flow ? summaryCard(flow.meeting) : '';
  view.innerHTML = `
    <ol class="stepper">${stepper}</ol>
    <section class="card ask ${v.kind}">
      <div class="stage"><span>${esc(T('stage_' + v.stage))}</span>${v.progress ? `<span class="prog">${esc(v.progress)}</span>` : ''}</div>
      ${m ? `<div class="who"><span class="av">${initial(m.name)}</span><span class="nm">${esc(m.name)}</span></div>` : ''}
      <div class="q">${esc(v.question || '')}</div>
      ${v.amount != null ? `<div class="amt">${rupees(v.amount)}</div>` : ''}
      ${typeof v.extra === 'string' ? `<div class="muted center">${esc(v.extra)}</div>` : ''}
      ${summaryBox}
      ${controls}
    </section>
    <div class="micbar">
      <button id="mic" class="mic ${v.listening ? 'on' : ''}" data-act="listen" aria-label="mic">${v.listening ? '👂' : '🎙️'}</button>
      <p id="heard" class="heard" aria-live="polite"></p>
      <p class="hint">${bi(v.listening ? 'listening' : 'tapMic')}</p>
    </div>
    <form class="type" data-act="typed">
      <input id="typed" autocomplete="off" placeholder="${esc(T('typeHere'))}" aria-label="${esc(T('typeHere'))}">
      <button>↵</button>
    </form>
    <div class="cmds">
      <button data-act="cmd" data-cmd="back">‹ ${bi('back')}</button>
      <button data-act="cmd" data-cmd="repeat">↻ ${bi('repeat')}</button>
      <button data-act="cmd" data-cmd="pause">⏸ ${bi('pause')}</button>
      <button data-act="cmd" data-cmd="next">${bi('next')} ›</button>
    </div>`;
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
  const rows = g.members.filter(x => x.id in (mt.attendance || {})).map(x => {
    const e = type => mt.entries.filter(y => y.memberId === x.id && y.type === type).reduce((s, y) => s + y.amount, 0);
    const b = memberBalance(g, x.id, { upTo: mt.id });
    return `<tr><td>${esc(x.name)}</td><td>${mt.attendance[x.id] ? '✓' : '✗'}</td><td>${e('savings') || ''}</td><td>${e('repayment') || ''}</td><td>${e('interest') || ''}</td><td>${e('loan') || ''}</td><td>${b.savings}</td><td>${b.outstanding || ''}</td></tr>`;
  }).join('');
  const wa = 'https://wa.me/?text=' + encodeURIComponent(whatsappText(L(), g, mt));
  const cols = ['c_name', 'c_present', 'c_savings', 'c_repaid', 'c_interest', 'c_loan', 'c_totalSavings', 'c_owed'].map(k => `<th>${esc(T(k))}</th>`).join('');
  view.innerHTML = `
    <section class="card">
      <h2>${bi('meetingOn', dateFmt(mt.date))}</h2>
      <p class="muted">${esc(T(mt.status === 'open' ? 'meetingOpen' : 'meetingClosed'))}</p>
      ${summaryCard(mt)}
      ${mt.cashCounted != null ? `<p class="${mt.cashCounted === t.net ? 'okline' : 'warn'}">${mt.cashCounted === t.net ? '✅ ' + bi('cashOk', rupees(t.net)) : '⚠️ ' + bi('cashBad', rupees(t.net), rupees(mt.cashCounted))}</p>` : ''}
      <div class="row">
        <button data-act="speakSummary" data-id="${mt.id}">🔊 ${bi('listen')}</button>
        <a class="btn wa" href="${wa}" target="_blank" rel="noopener">🟢 ${bi('whatsapp')}</a>
        <button data-act="print">🖨️ ${bi('print')}</button>
      </div>
    </section>
    <section class="card">
      <h3>${bi('fiveRules')}</h3>
      <ul class="checks">${ruleRows(L(), g, mt).map(c => `<li class="${c.ok ? 'ok' : 'no'}"><span>${c.ok ? '✓' : '✗'}</span><b>${esc(c.label)}</b><small>${esc(c.note)}</small></li>`).join('')}</ul>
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
    return `<li><a href="#/member/${m.id}"><span class="av">${initial(m.name)}</span><span class="nm">${esc(m.name)}</span>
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
      <div class="who"><span class="av">${initial(m.name)}</span><span class="nm">${esc(m.name)}</span></div>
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
      <label>${bi('speed')}<input type="range" min="0.7" max="1.5" step="0.05" data-set="rate" value="${s.rate}"></label>
      <label>${bi('sarvamKey')}<input type="password" data-set="sarvamKey" value="${esc(s.sarvamKey || '')}" autocomplete="off" placeholder="sk_…"></label>
      <p class="muted small">${esc(T('sarvamHelp'))}</p>
      <label class="tog"><input type="checkbox" data-set="cloudStt" ${s.cloudStt !== false ? 'checked' : ''}>${bi('cloudStt')}</label>
      <p class="muted small">${esc(T('voiceLabel'))} ${esc(voice.voiceName())} · ${esc(T('recLabel'))} ${voice.cloudStt ? 'Sarvam Saaras' : (voice.canListen ? 'browser' : '—')}
        · Sarvam: ${esc(T(voice.key || voice.serverKey ? 'keySet' : 'keyNotSet'))}</p>
      <div class="row"><button data-act="testVoice">🔊 ${bi('testVoice')}</button><button data-act="testMic">🎙️ ${bi('testMic')}</button></div>
      <p id="heard" class="heard"></p>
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
  else if (act === 'speakSummary') { const mt = g.meetings.find(x => x.id === el.dataset.id); if (mt) voice.speak(speakSummary(L(), g, mt)); }
  else if (act === 'speakMember') { const m = g.members.find(x => x.id === el.dataset.id); if (m) voice.speak(speakMember(L(), g, m)); }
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
  } else if (act === 'testVoice') voice.speak(T('testPhrase', polite(L(), (activeMembers(g)[0] || { name: 'Sunita' }).name)));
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
    store.save(); ui.toast(T('saved')); renderSettings();
  }
});

document.addEventListener('change', ev => {
  const el = ev.target;
  if (el.dataset.set) {
    const s = store.state.settings;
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
  window.bolki = { store, voice, hear: text => flow && flow.answer(text, 'voice'), flow: () => flow, setLang, sample: () => sample(L()), lang: L, version: '0.2.0' };
})();
