// Bolki Vahi: screens and wiring.
import { Store } from './store.js';
import { Voice } from './speech.js';
import { MeetingFlow } from './flow.js';
import { rupees } from './numbers.js';
import { command, matchMember, polite } from './intents.js';
import { activeMembers, memberBalance, cashInHand, meetingTotals, panchasutra, summarySpeech, summaryText, memberSpeech,
  openMeeting, lastClosedMeeting, newGroup, uid } from './ledger.js';

const params = new URLSearchParams(location.search);
const FAST = params.has('fast'); // tests: no speaking, no auto-listening
const $ = s => document.querySelector(s);
const view = $('#view');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const store = new Store();
let flow = null;
let lastView = null;

const en = () => store.state.settings.english !== false;
const bi = (mr, e) => `<span class="mr">${mr}</span>${en() && e ? `<span class="en">${e}</span>` : ''}`;
const initial = name => esc((name || '?').trim().charAt(0));
const dateMr = d => { try { return new Date(d).toLocaleDateString('mr-IN', { day: 'numeric', month: 'long', year: 'numeric' }); } catch (e) { return d; } };

const voice = new Voice({
  onInterim: t => ui.heard(t),
  onState: s => ui.voiceState(s),
  getSettings: () => store.state.settings,
});

// ---------- toasts and voice state ----------
const ui = {
  heard(text) { const el = $('#heard'); if (el) el.textContent = text ? '“' + text + '”' : ''; },
  voiceState(s) {
    document.body.dataset.voice = s;
    const mic = $('#mic');
    if (mic) mic.setAttribute('aria-label', s === 'listening' ? 'ऐकत आहे' : s === 'speaking' ? 'बोलत आहे' : 'बोला');
  },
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

// ---------- header ----------
function header(title, back = true) {
  const g = store.group;
  const dot = store.status === 'synced' ? 'ok' : store.status === 'offline' ? 'off' : 'local';
  const dotLabel = { ok: 'सर्व्हरवर जतन · saved to server', off: 'ऑफलाइन, फोनवर जतन · offline, saved on phone', local: 'फोनवर जतन · saved on this phone' }[dot];
  $('#top').innerHTML = `
    ${back ? '<a class="back" href="#/" aria-label="मुख्य पान">‹</a>' : '<span class="logo" aria-hidden="true">📒</span>'}
    <div class="ttl"><b>${esc(title || 'बोलकी वही')}</b><small>${esc(g.name)}</small></div>
    <span class="dot ${dot}" title="${dotLabel}" aria-label="${dotLabel}"></span>`;
}

// ---------- home ----------
function renderHome() {
  header('बोलकी वही', false);
  const g = store.group;
  const open = openMeeting(g);
  const last = lastClosedMeeting(g);
  const noVoice = !voice.canListen;
  view.innerHTML = `
    <section class="card hero">
      <div class="big-name">${esc(g.name)}</div>
      <div class="muted">${esc(g.village || '')}</div>
      <div class="stats">
        <div><b>${activeMembers(g).length}</b>${bi('सदस्य', 'members')}</div>
        <div><b>${rupees(cashInHand(g))}</b>${bi('गटाकडील शिल्लक', 'group balance')}</div>
        <div><b>${last ? esc(dateMr(last.date)) : '—'}</b>${bi('मागील बैठक', 'last meeting')}</div>
      </div>
    </section>
    ${noVoice ? `<p class="warn">${bi('या ब्राउझरमध्ये आवाज ओळख नाही. Chrome किंवा Edge वापरा, किंवा टाइप करून वापरा.', 'This browser has no speech recognition. Use Chrome or Edge, or type your answers.')}</p>` : ''}
    <button class="start" data-act="start">
      <span class="ico">🎙️</span><span class="lbl">${open ? bi('बैठक पुढे चालू करा', 'Resume the meeting') : bi('बैठक सुरू करा', 'Start the meeting')}</span>
    </button>
    <button class="mic-wide" id="homeMic" data-act="homeMic">
      <span class="ico">🗣️</span><span class="lbl">${bi('बोलून विचारा: "बैठक सुरू करा" किंवा "सुनीताताईंची शिल्लक"', 'Ask by voice: "start meeting" or a member\'s name')}</span>
    </button>
    <p id="heard" class="heard" aria-live="polite"></p>
    <nav class="grid">
      <a class="tile" href="#/members"><span>👩‍👩‍👧</span>${bi('सदस्य', 'Members')}</a>
      <a class="tile" href="#/history"><span>📖</span>${bi('मागील बैठका', 'Past meetings')}</a>
      <a class="tile" href="#/settings"><span>⚙️</span>${bi('सेटिंग्ज', 'Settings')}</a>
    </nav>
    ${g.demo ? `<p class="note">${bi('हा डेमो गट आहे. आपला गट सेटिंग्जमध्ये तयार करा.', 'This is a demo group. Create your own group in Settings.')}</p>` : ''}`;
}

async function homeMic() {
  if (!voice.canListen) { ui.toast('आवाज ओळख नाही · no speech recognition'); return; }
  const r = await voice.listen({ lang: store.state.settings.sttLang });
  ui.heard(r.text);
  if (!r.text) { ui.toast(r.error === 'not-allowed' ? 'माइकला परवानगी द्या · allow the microphone' : 'काही ऐकू आले नाही · heard nothing'); return; }
  if (command(r.text) === 'start') { startFlow(); return; }
  const m = matchMember(r.text, activeMembers(store.group)).member;
  if (m) { ui.toast(m.name); await voice.speak(memberSpeech(store.group, m)); return; }
  ui.toast('समजले नाही · not understood');
}

// ---------- meeting ----------
function startFlow() {
  if (flow && flow.running) { location.hash = '#/meeting'; return; }
  flow = new MeetingFlow({ store, voice, ui, fast: FAST });
  location.hash = '#/meeting';
  flow.start();
}

const STAGES = { att: ['हजेरी', 'Attendance'], sav: ['बचत', 'Savings'], rep: ['कर्ज परतफेड', 'Loan repayment'], loan: ['नवीन कर्ज', 'New loans'],
  cash: ['रोख तपासणी', 'Cash check'], sum: ['हिशोब', 'Summary'] };

function renderMeeting(v) {
  header('बैठक · Meeting');
  if (!v) { view.innerHTML = `<p class="muted">${bi('बैठक सुरू होत आहे…', 'Starting…')}</p>`; return; }
  const st = STAGES[v.stage] || ['', ''];
  const m = v.member;
  const order = ['att', 'sav', 'rep', 'loan', 'cash', 'sum'];
  const stepper = order.map(k => `<li class="${k === v.stage ? 'on' : order.indexOf(k) < order.indexOf(v.stage) ? 'done' : ''}">${STAGES[k][0]}</li>`).join('');
  let controls = '';
  if (v.kind === 'presence') controls = `<div class="yn"><button class="yes" data-act="present">✓ ${bi('हजर', 'Present')}</button><button class="no" data-act="absent">✗ ${bi('गैरहजर', 'Absent')}</button></div>`;
  else if (v.kind === 'yesno') controls = `<div class="yn"><button class="yes" data-act="yes">✓ ${bi(v.approve ? 'मंजूर' : 'हो', v.approve ? 'Approve' : 'Yes')}</button><button class="no" data-act="no">✗ ${bi('नाही', 'No')}</button></div>`;
  else if (v.kind === 'amount') controls = keypad(v.keypad || v.manual);
  else if (v.kind === 'name' || v.kind === 'balance') controls = `<div class="chips">${(v.members || []).map(x => `<button data-act="name" data-id="${x.id}">${esc(x.name)}</button>`).join('')}</div>
      ${v.kind === 'name' ? `<button class="wide" data-act="nextStep">${bi('कुणालाही कर्ज नको · पुढे', 'No loans · next')}</button>` : `<button class="wide end" data-act="end">${bi('बैठक संपवा', 'End the meeting')}</button>`}`;
  else if (v.kind === 'paused') controls = `<button class="wide" data-act="resume">▶ ${bi('पुढे चला', 'Continue')}</button>`;
  else if (v.kind === 'summary') controls = '';
  const summaryBox = (v.kind === 'summary' || v.kind === 'balance') && flow ? summaryCard(flow.meeting) : '';
  view.innerHTML = `
    <ol class="stepper">${stepper}</ol>
    <section class="card ask ${v.kind}">
      <div class="stage">${bi(st[0], st[1])}${v.progress ? `<span class="prog">${esc(v.progress)}</span>` : ''}</div>
      ${m ? `<div class="who"><span class="av">${initial(m.name)}</span><span class="nm">${esc(m.name)}</span></div>` : ''}
      <div class="q">${esc(v.question || '')}</div>
      ${v.amount != null ? `<div class="amt">${rupees(v.amount)}</div>` : ''}
      ${summaryBox}
      ${controls}
    </section>
    <div class="micbar">
      <button id="mic" class="mic ${v.listening ? 'on' : ''}" data-act="listen" aria-label="बोला">${v.listening ? '👂' : '🎙️'}</button>
      <p id="heard" class="heard" aria-live="polite"></p>
      <p class="hint">${v.listening ? bi('ऐकत आहे… बोला', 'Listening… speak now') : bi('बोलण्यासाठी माइक दाबा', 'Tap the mic to speak')}</p>
    </div>
    <form class="type" data-act="typed">
      <input id="typed" autocomplete="off" placeholder="किंवा इथे टाइप करा · or type what was said" aria-label="उत्तर टाइप करा">
      <button>↵</button>
    </form>
    <div class="cmds">
      <button data-act="cmd" data-say="मागे">‹ ${bi('मागे', 'Back')}</button>
      <button data-act="cmd" data-say="पुन्हा सांगा">↻ ${bi('पुन्हा', 'Repeat')}</button>
      <button data-act="cmd" data-say="थांबा">⏸ ${bi('थांबा', 'Pause')}</button>
      <button data-act="cmd" data-say="पुढे">${bi('पुढे', 'Next')} ›</button>
    </div>`;
}

function keypad(open) {
  return `<details class="pad" ${open ? 'open' : ''}><summary>⌨️ ${bi('आकडे टाइप करा', 'Type the amount')}</summary>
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
  const g = store.group;
  const t = meetingTotals(g, mt);
  return `<div class="totals">
      <div><b>${t.present}/${t.members}</b>${bi('हजर', 'present')}</div>
      <div><b>${rupees(t.savings)}</b>${bi('बचत', 'savings')}</div>
      <div><b>${rupees(t.repayment)}</b>${bi('कर्जफेड', 'repaid')}</div>
      <div><b>${rupees(t.interest)}</b>${bi('व्याज', 'interest')}</div>
      <div><b>${rupees(t.loan)}</b>${bi('नवीन कर्ज', 'new loans')}</div>
      <div><b>${rupees(t.cashInHand)}</b>${bi('गटाकडील शिल्लक', 'group balance')}</div>
    </div>`;
}

// ---------- summary of a meeting ----------
function renderSummary(id) {
  const g = store.group;
  const mt = g.meetings.find(x => x.id === id);
  if (!mt) { location.hash = '#/'; return; }
  header('हिशोब · Summary');
  const t = meetingTotals(g, mt);
  const checks = panchasutra(g, mt);
  const rows = g.members.filter(x => x.id in (mt.attendance || {})).map(x => {
    const e = type => mt.entries.filter(y => y.memberId === x.id && y.type === type).reduce((s, y) => s + y.amount, 0);
    const b = memberBalance(g, x.id, { upTo: mt.id });
    return `<tr><td>${esc(x.name)}</td><td>${mt.attendance[x.id] ? '✓' : '✗'}</td><td>${e('savings') || ''}</td><td>${e('repayment') || ''}</td><td>${e('interest') || ''}</td><td>${e('loan') || ''}</td><td>${b.savings}</td><td>${b.outstanding || ''}</td></tr>`;
  }).join('');
  const wa = 'https://wa.me/?text=' + encodeURIComponent(summaryText(g, mt));
  view.innerHTML = `
    <section class="card">
      <h2>${bi('बैठक: ' + esc(dateMr(mt.date)), mt.status === 'open' ? 'meeting in progress' : 'meeting closed')}</h2>
      ${summaryCard(mt)}
      ${mt.cashCounted != null ? `<p class="${mt.cashCounted === t.net ? 'okline' : 'warn'}">${mt.cashCounted === t.net ? '✅ ' + bi(`आजची रोख ${rupees(t.net)} जुळली`, "today's cash matches the book") : '⚠️ ' + bi(`हिशोब ${rupees(t.net)}, मोजली ${rupees(mt.cashCounted)}`, 'cash does not match')}</p>` : ''}
      <div class="row">
        <button data-act="speakSummary" data-id="${mt.id}">🔊 ${bi('ऐका', 'Listen')}</button>
        <a class="btn wa" href="${wa}" target="_blank" rel="noopener">🟢 ${bi('WhatsApp वर पाठवा', 'Share on WhatsApp')}</a>
        <button data-act="print">🖨️ ${bi('छापा', 'Print')}</button>
      </div>
    </section>
    <section class="card">
      <h3>${bi('पंचसूत्र तपासणी', 'The five SHG rules (Panchasutra)')}</h3>
      <ul class="checks">${checks.map(c => `<li class="${c.ok ? 'ok' : 'no'}"><span>${c.ok ? '✓' : '✗'}</span><b>${c.label}</b><small>${esc(c.note)}</small></li>`).join('')}</ul>
    </section>
    <section class="card register">
      <h3>${bi('बैठक नोंदवही', 'Meeting register')}</h3>
      <div class="tw"><table>
        <thead><tr><th>नाव</th><th>हजर</th><th>बचत</th><th>कर्जफेड</th><th>व्याज</th><th>नवीन कर्ज</th><th>एकूण बचत</th><th>कर्ज बाकी</th></tr></thead>
        <tbody>${rows}</tbody>
      </table></div>
      <p class="muted print-only">${esc(g.name)} · ${esc(g.village || '')} · ${esc(mt.date)} · बोलकी वही</p>
    </section>
    <a class="btn wide" href="#/">${bi('मुख्य पान', 'Home')}</a>`;
}

// ---------- members ----------
function renderMembers() {
  header('सदस्य · Members');
  const g = store.group;
  const list = activeMembers(g).map(m => {
    const b = memberBalance(g, m.id);
    return `<li><a href="#/member/${m.id}"><span class="av">${initial(m.name)}</span><span class="nm">${esc(m.name)}</span>
      <span class="bal">${bi('बचत ' + rupees(b.savings), '')}${b.outstanding ? `<em>${bi('कर्ज ' + rupees(b.outstanding), '')}</em>` : ''}</span></a></li>`;
  }).join('');
  view.innerHTML = `
    <form class="card add" data-act="addMember">
      <label for="newName">${bi('नवीन सदस्य', 'Add a member')}</label>
      <div class="row"><input id="newName" placeholder="नाव · name" autocomplete="off" required>
      <button type="button" data-act="speakName" aria-label="नाव बोला">🎙️</button><button>${bi('जोडा', 'Add')}</button></div>
    </form>
    <ul class="members">${list || `<li class="muted">${bi('अजून सदस्य नाहीत', 'No members yet')}</li>`}</ul>`;
}

function renderMember(id) {
  const g = store.group;
  const m = g.members.find(x => x.id === id);
  if (!m) { location.hash = '#/members'; return; }
  header(m.name);
  const b = memberBalance(g, m.id);
  const names = { savings: 'बचत', repayment: 'कर्जफेड', interest: 'व्याज', loan: 'कर्ज घेतले' };
  const rows = g.meetings.flatMap(mt => mt.entries.filter(e => e.memberId === m.id).map(e => `<tr><td>${esc(mt.date)}</td><td>${names[e.type]}</td><td>${rupees(e.amount)}</td></tr>`)).reverse().join('');
  view.innerHTML = `
    <section class="card">
      <div class="who"><span class="av">${initial(m.name)}</span><span class="nm">${esc(m.name)}</span></div>
      <div class="totals">
        <div><b>${rupees(b.savings)}</b>${bi('एकूण बचत', 'total savings')}</div>
        <div><b>${rupees(b.outstanding)}</b>${bi('कर्ज बाकी', 'loan left')}</div>
        <div><b>${rupees(b.interest)}</b>${bi('भरलेले व्याज', 'interest paid')}</div>
      </div>
      <div class="row">
        <button data-act="speakMember" data-id="${m.id}">🔊 ${bi('ऐका', 'Listen')}</button>
        <button data-act="renameMember" data-id="${m.id}">✎ ${bi('नाव बदला', 'Rename')}</button>
        <button class="danger" data-act="removeMember" data-id="${m.id}">${bi('काढा', 'Remove')}</button>
      </div>
    </section>
    <section class="card"><h3>${bi('नोंदी', 'Entries')}</h3>
      <div class="tw"><table><thead><tr><th>तारीख</th><th>प्रकार</th><th>रक्कम</th></tr></thead><tbody>${rows || '<tr><td colspan="3">—</td></tr>'}</tbody></table></div>
    </section>`;
}

// ---------- history ----------
function renderHistory() {
  header('मागील बैठका · Past meetings');
  const g = store.group;
  const items = [...g.meetings].reverse().map(mt => {
    const t = meetingTotals(g, mt);
    return `<li><a href="#/summary/${mt.id}"><b>${esc(dateMr(mt.date))}</b>${mt.status === 'open' ? ' <em>(चालू)</em>' : ''}
      <span>${bi(`हजर ${t.present}/${t.members} · बचत ${rupees(t.savings)} · कर्ज ${rupees(t.loan)}`, '')}</span></a></li>`;
  }).join('');
  view.innerHTML = `<ul class="history">${items || `<li class="muted">${bi('अजून बैठक नाही', 'No meetings yet')}</li>`}</ul>`;
}

// ---------- settings ----------
function renderSettings() {
  header('सेटिंग्ज · Settings');
  const g = store.group;
  const s = store.state.settings;
  const groups = store.state.groups.map(x => `<option value="${x.id}" ${x.id === g.id ? 'selected' : ''}>${esc(x.name)}</option>`).join('');
  view.innerHTML = `
    <form class="card form" data-act="saveGroup">
      <h3>${bi('गट', 'Group')}</h3>
      <label>${bi('गटाचे नाव', 'Group name')}<input name="name" value="${esc(g.name)}" required></label>
      <label>${bi('गाव', 'Village')}<input name="village" value="${esc(g.village || '')}"></label>
      <label>${bi('नेहमीची मासिक बचत (₹)', 'Usual monthly saving (₹)')}<input name="monthlySaving" type="number" min="0" value="${g.monthlySaving}"></label>
      <label>${bi('व्याज दर (% दर महिना)', 'Interest (% per month)')}<input name="interestRatePct" type="number" min="0" step="0.5" value="${g.interestRatePct}"></label>
      <label>${bi('सुरुवातीची शिल्लक (₹)', 'Opening balance (₹)')}<input name="openingCash" type="number" value="${g.openingCash}"></label>
      <button>${bi('जतन करा', 'Save')}</button>
    </form>
    <section class="card form">
      <h3>${bi('आवाज', 'Voice')}</h3>
      <label class="tog"><input type="checkbox" data-set="handsFree" ${s.handsFree ? 'checked' : ''}>${bi('प्रश्नानंतर आपोआप ऐका', 'Listen automatically after each question')}</label>
      <label class="tog"><input type="checkbox" data-set="english" ${s.english !== false ? 'checked' : ''}>${bi('इंग्रजी मदत दाखवा', 'Show English hints')}</label>
      <label>${bi('बोलण्याचा वेग', 'Speaking speed')}<input type="range" min="0.6" max="1.3" step="0.05" data-set="rate" value="${s.rate}"></label>
      <label>${bi('ओळखीची भाषा', 'Recognition language')}<select data-set="sttLang">
        <option value="mr-IN" ${s.sttLang === 'mr-IN' ? 'selected' : ''}>मराठी (mr-IN)</option>
        <option value="hi-IN" ${s.sttLang === 'hi-IN' ? 'selected' : ''}>हिंदी (hi-IN)</option></select></label>
      <p class="muted">${bi('आवाज:', 'Voice:')} ${esc(voice.voiceName())} · ${bi('ओळख:', 'Recognition:')} ${voice.canListen ? (voice.cloud.stt ? 'Sarvam' : 'browser') : '—'}</p>
      <p class="muted">Sarvam: ${store.cloudKey ? 'key set ✓' : 'key not set (browser speech is used)'}</p>
      <div class="row"><button data-act="testVoice">🔊 ${bi('आवाज तपासा', 'Test voice')}</button><button data-act="testMic">🎙️ ${bi('माइक तपासा', 'Test mic')}</button></div>
      <p id="heard" class="heard"></p>
    </section>
    <section class="card form">
      <h3>${bi('गट बदला किंवा नवीन', 'Switch or create a group')}</h3>
      <label>${bi('चालू गट', 'Current group')}<select data-act="switchGroup">${groups}</select></label>
      <div class="row"><button data-act="newGroup">＋ ${bi('नवीन गट', 'New group')}</button><button data-act="export">⬇ ${bi('बॅकअप', 'Backup')}</button>
      <button class="danger" data-act="resetDemo">${bi('डेमो पुन्हा', 'Reset demo')}</button></div>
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
  else if (['present', 'absent', 'yes', 'no', 'end', 'resume'].includes(act)) { if (flow) flow.answer({ present: 'हजर', absent: 'गैरहजर', yes: 'हो', no: 'नाही', end: 'बैठक संपली', resume: 'पुढे' }[act], act); }
  else if (act === 'name') { const m = g.members.find(x => x.id === el.dataset.id); if (flow && m) flow.answer(m.name, 'name', { memberId: m.id }); }
  else if (act === 'nextStep') { if (flow) flow.answer('पुढे', 'typed'); }
  else if (act === 'cmd') { if (flow) flow.answer(el.dataset.say, 'typed'); }
  else if (act === 'key') padKey(el.dataset.k);
  else if (act === 'speakSummary') { const mt = g.meetings.find(x => x.id === el.dataset.id); if (mt) voice.speak(summarySpeech(g, mt)); }
  else if (act === 'speakMember') { const m = g.members.find(x => x.id === el.dataset.id); if (m) voice.speak(memberSpeech(g, m)); }
  else if (act === 'print') window.print();
  else if (act === 'speakName') {
    const r = await voice.listen({ lang: store.state.settings.sttLang });
    if (r.text) $('#newName').value = r.text.replace(/[.।]$/, ''); else ui.toast('काही ऐकू आले नाही · heard nothing');
  } else if (act === 'renameMember') {
    const m = g.members.find(x => x.id === el.dataset.id);
    const n = prompt('नवीन नाव · new name', m.name);
    if (n && n.trim()) { m.name = n.trim(); store.save(); renderMember(m.id); }
  } else if (act === 'removeMember') {
    const m = g.members.find(x => x.id === el.dataset.id);
    if (confirm(`${m.name} यांना गटातून काढायचे? (नोंदी राहतील) · Remove her? Entries are kept.`)) { m.active = false; store.save(); location.hash = '#/members'; }
  } else if (act === 'testVoice') voice.speak(`नमस्कार. ${polite('सुनीता')}, आजची बचत किती? बचत दोनशे रुपये. बरोबर?`);
  else if (act === 'testMic') { const r = await voice.listen({ lang: store.state.settings.sttLang }); ui.heard(r.text || ('(' + (r.error || 'nothing') + ')')); }
  else if (act === 'newGroup') {
    const n = prompt('नवीन गटाचे नाव · new group name');
    if (n && n.trim()) { const ng = newGroup({ name: n.trim() }); store.state.groups.push(ng); store.state.currentGroupId = ng.id; store.save(); location.hash = '#/members'; }
  } else if (act === 'export') {
    const blob = new Blob([JSON.stringify(store.state, null, 1)], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `bolki-vahi-${new Date().toISOString().slice(0, 10)}.json`; a.click();
  } else if (act === 'resetDemo') {
    if (confirm('डेमो गट पुन्हा सुरुवातीपासून? · Reset the demo group?')) {
      const keep = store.state.groups.filter(x => !x.demo);
      store.reset();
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
    const i = $('#newName'); const n = i.value.trim();
    if (n) { g.members.push({ id: uid(), name: n, joined: new Date().toISOString().slice(0, 10), active: true }); store.save(); renderMembers(); $('#newName').focus(); }
  } else if (act === 'saveGroup') {
    const d = new FormData(f);
    g.name = String(d.get('name')).trim() || g.name;
    g.village = String(d.get('village')).trim();
    for (const k of ['monthlySaving', 'interestRatePct', 'openingCash']) g[k] = Number(d.get(k)) || 0;
    store.save(); ui.toast('जतन केले · saved'); renderSettings();
  }
});

document.addEventListener('change', ev => {
  const el = ev.target;
  if (el.dataset.set) {
    const s = store.state.settings;
    s[el.dataset.set] = el.type === 'checkbox' ? el.checked : el.type === 'range' ? Number(el.value) : el.value;
    store.save();
    if (el.dataset.set === 'english') renderSettings();
  } else if (el.dataset.act === 'switchGroup') {
    store.state.currentGroupId = el.value; store.save(); renderSettings();
  }
});

// ---------- routing ----------
function route() {
  const h = location.hash || '#/';
  const [, page, id] = h.split('/');
  if (page !== 'meeting' && flow && flow.running && !flow.paused) {
    // leaving the meeting screen pauses nothing in the book; the meeting can be resumed from home
    flow.stop(); flow = null;
  }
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
  try {
    const r = await fetch('api/config', { cache: 'no-store' });
    if (r.ok) { const c = await r.json(); store.cloudKey = !!c.sarvam; voice.cloud = { tts: !!c.sarvam, stt: !!c.sarvam && store.state.settings.cloudStt !== false }; }
  } catch (e) { /* static hosting: browser speech only */ }
  store.onChange(() => { const d = document.querySelector('#top .dot'); if (d) d.className = 'dot ' + (store.status === 'synced' ? 'ok' : store.status === 'offline' ? 'off' : 'local'); });
  window.addEventListener('hashchange', route);
  route();
  // For automated tests and for people without a microphone.
  window.bolki = { store, voice, hear: text => flow && flow.answer(text, 'voice'), flow: () => flow, version: '0.1.0' };
})();
