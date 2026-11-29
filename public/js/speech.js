// Bolki Vahi: speaking and listening in 11 Indian languages.
// Default (no keys): the browser's own speech recognition and voices.
// Better: a Sarvam API key, either saved on this phone (Settings) or set on the server (SARVAM_API_KEY).
import { LANGS } from './i18n.js';
import { SARVAM_FALLBACK, sarvamVoiceFor, bestVoice, isNatural } from './voices.js';

const Rec = typeof window !== 'undefined' ? (window.SpeechRecognition || window.webkitSpeechRecognition) : null;
const ANDROID = typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent);
const SARVAM = 'https://api.sarvam.ai';

export class Voice {
  constructor({ onInterim = () => {}, onState = () => {}, onNotice = () => {}, getSettings = () => ({}), getLang = () => 'mr' } = {}) {
    Object.assign(this, { onInterim, onState, onNotice, getSettings, getLang });
    this.rec = null;
    this.serverKey = false; // the server has SARVAM_API_KEY
    this.audio = null;
    this.voices = [];
    this.keep = []; // Chrome drops "end" events of utterances that were garbage collected
    this.loadVoices();
    if (typeof speechSynthesis !== 'undefined') speechSynthesis.onvoiceschanged = () => this.loadVoices();
  }

  get key() { return (this.getSettings().sarvamKey || '').trim(); }
  get cloudTts() { return !this.ttsBroken && (!!this.key || this.serverKey); }
  get cloudStt() { return !this.sttBroken && (!!this.key || this.serverKey) && this.getSettings().cloudStt !== false && typeof MediaRecorder !== 'undefined'; }
  get canListen() { return !!Rec || this.cloudStt; }
  lang() { return LANGS[this.getLang()] || LANGS.mr; }

  loadVoices() {
    if (typeof speechSynthesis === 'undefined') return;
    this.voices = speechSynthesis.getVoices();
  }

  // The chosen browser voice (Settings), or the most natural one available for the language.
  // The chosen browser voice (Settings), or the most natural one available for the language.
  // The chosen browser voice (Settings), or the most natural one available for the language.
  pickVoice() {
    const code = this.lang().voice;
    const chosen = (this.getSettings().voices || {})[this.getLang()];
    if (chosen) { const v = this.voices.find(x => x.name === chosen); if (v) return v; }
    return bestVoice(this.voices, code).voice;
  }

  // True when Marathi is being read by a Hindi voice (no Marathi voice on this device).
  borrowedVoice() {
    if (this.cloudTts) return false;
    const v = this.pickVoice();
    return !!v && this.getLang() === 'mr' && !/^mr/i.test(v.lang);
  }

  hasVoice() { return this.cloudTts || !!this.pickVoice(); }

  naturalVoice() { return this.cloudTts || isNatural(this.pickVoice()); }

  sarvamVoice() { return sarvamVoiceFor(this.getLang(), (this.getSettings().sarvamVoices || {})[this.getLang()]); }

  voiceName() {
    if (this.cloudTts) return 'Sarvam · ' + (this.sarvamVoice().label || this.sarvamVoice().speaker);
    const p = this.pickVoice();
    return p ? `${p.name} (${p.lang})` : '—';
  }

  cancel() {
    try { if (typeof speechSynthesis !== 'undefined') speechSynthesis.cancel(); } catch (e) { /* ignore */ }
    if (this.audio) { this.audio.pause(); this.audio = null; }
    this.stopListening();
  }

  async speak(text) {
    if (!text) return;
    this.stopListening();
    this.onState('speaking');
    try {
      if (this.cloudTts && await this.speakCloud(text)) return;
      await this.speakBrowser(text);
    } finally {
      this.onState('idle');
    }
  }

  // Natural Indian voice from Sarvam. Each sentence is kept (memory + browser cache), so repeated lines play at once.
  async cloudAudio(text) {
    const lang = this.getLang();
    const sv = this.sarvamVoice();
    const pace = Math.min(2, Math.max(0.5, this.getSettings().rate || 1));
    const id = `${lang}|${sv.speaker}|${pace}|${text}`;
    this.mem = this.mem || new Map();
    if (this.mem.has(id)) return this.mem.get(id);
    const cacheUrl = 'https://bolki-vahi.local/tts/' + encodeURIComponent(id);
    let cache = null;
    try { cache = typeof caches !== 'undefined' ? await caches.open('bolki-tts-v1') : null; } catch (e) { cache = null; }
    if (cache) {
      const hit = await cache.match(cacheUrl);
      if (hit) { const url = URL.createObjectURL(await hit.blob()); this.mem.set(id, url); return url; }
    }
    const ask = async v => {
      if (this.key) {
        return fetch(SARVAM + '/text-to-speech', { method: 'POST', headers: { 'api-subscription-key': this.key, 'Content-Type': 'application/json' },
          body: JSON.stringify({ text: text.slice(0, 2500), language_code: this.lang().sarvam, model: v.model, speaker: v.speaker, pace, output_audio_codec: 'mp3' }) });
      }
      return fetch('api/tts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text, pace, lang, speaker: v.speaker }) });
    };
    let r = await ask(sv);
    if (r.status === 400 && this.key) r = await ask(SARVAM_FALLBACK); // persona not available: use a classic voice
    if (!r.ok) throw new Error('sarvam ' + r.status);
    const j = await r.json();
    const b64 = (j.audios || []).join('') || j.audio;
    if (!b64) throw new Error('no audio');
    const bin = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
    const type = j.type || (this.key ? 'audio/mpeg' : 'audio/mpeg');
    const blob = new Blob([bin], { type });
    if (cache) { try { await cache.put(cacheUrl, new Response(blob, { headers: { 'Content-Type': type } })); } catch (e) { /* storage full */ } }
    const url = URL.createObjectURL(blob);
    this.mem.set(id, url);
    return url;
  }

  // Fetch a sentence ahead of time, so it plays with no wait when it is needed.
  prefetch(text) {
    if (!text || !this.cloudTts) return;
    this.cloudAudio(text).catch(() => {});
  }

  async speakCloud(text) {
    try {
      const url = await this.cloudAudio(text);
      await new Promise(resolve => {
        const a = new Audio(url);
        this.audio = a;
        a.onended = a.onerror = () => resolve();
        a.play().catch(() => resolve());
      });
      this.audio = null;
      return true;
    } catch (e) {
      this.ttsBroken = true; // use the browser voice for the rest of this session
      this.onNotice('cloudFailed');
      return false;
    }
  }

  speakBrowser(text) {
    if (typeof speechSynthesis === 'undefined') return new Promise(r => setTimeout(r, Math.min(3000, 50 * text.length)));
    const voice = this.pickVoice();
    const rate = this.getSettings().rate || 1;
    // One utterance when short (each new one adds a start-up delay); split long text, because Chrome cuts it off.
    const chunks = text.length > 180 ? text.split(/(?<=[.?!।])\s+/).filter(Boolean) : [text];
    if (speechSynthesis.speaking || speechSynthesis.pending) speechSynthesis.cancel();
    this.keep = [];
    return chunks.reduce((p, chunk) => p.then(() => new Promise(resolve => {
      const u = new SpeechSynthesisUtterance(chunk);
      this.keep.push(u);
      if (voice) { u.voice = voice; u.lang = voice.lang; } else u.lang = this.lang().stt;
      u.rate = rate;
      let done = false;
      const finish = () => { if (!done) { done = true; clearTimeout(t); resolve(); } };
      const t = setTimeout(finish, 1500 + chunk.length * 85 / rate); // safety net if "end" never fires
      u.onend = finish; u.onerror = finish;
      speechSynthesis.speak(u);
    })), Promise.resolve());
  }

  // A short, quiet tone so people know when to speak (speaking too early is the most common reason a word is missed).
  beep() {
    if (!this.getSettings().beep) return;
    try {
      const ctx = this.ac || (this.ac = new (window.AudioContext || window.webkitAudioContext)());
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.value = 880; g.gain.value = 0.05;
      o.connect(g); g.connect(ctx.destination);
      o.start(); o.stop(ctx.currentTime + 0.07);
    } catch (e) { /* no audio */ }
  }

  stopListening() {
    if (this.rec) { try { this.rec.abort(); } catch (e) { /* ignore */ } this.rec = null; }
    if (this.recorder && this.recorder.state !== 'inactive') { try { this.recorder.stop(); } catch (e) { /* ignore */ } }
  }

  // Listen once. `accept(text)` says whether a heard text is already a usable answer: if so we stop at once instead of
  // waiting for the engine to decide the person has finished. Resolves { text, alts, error }.
  listen({ accept = null, stableMs = 500, silenceMs = 7000, maxMs = 11000 } = {}) {
    if (this.cloudStt) return this.listenCloud();
    if (!Rec) return Promise.resolve({ text: '', alts: [], error: 'unsupported' });
    return new Promise(resolve => {
      const rec = new Rec();
      this.rec = rec;
      rec.lang = this.lang().stt;
      rec.interimResults = true;
      rec.maxAlternatives = 4;
      rec.continuous = !ANDROID; // Android repeats results in continuous mode
      let text = '', cands = [], error = null, settled = false, heard = false;
      let stable = null, silenceT = null, maxT = null;
      const finish = chosen => {
        if (settled) return;
        settled = true;
        clearTimeout(stable); clearTimeout(silenceT); clearTimeout(maxT);
        try { rec.abort(); } catch (e) { /* ignore */ }
        if (this.rec === rec) this.rec = null;
        this.onState('idle');
        const out = String(chosen ?? text).trim();
        resolve({ text: out, alts: cands, error: out ? null : (error || 'no-speech') });
      };
      rec.onstart = () => { this.onState('listening'); this.beep(); };
      rec.onresult = ev => {
        heard = true;
        const parts = [];
        for (let i = 0; i < ev.results.length; i++) parts.push(ev.results[i][0].transcript.trim());
        text = parts.join(' ').trim();
        const last = ev.results[ev.results.length - 1];
        const prefix = parts.slice(0, -1).join(' ');
        cands = [text, ...Array.from(last).slice(1).map(a => (prefix + ' ' + a.transcript).trim())];
        this.onInterim(text);
        clearTimeout(stable);
        const ok = accept ? cands.find(c => accept(c)) : null;
        if (ok) stable = setTimeout(() => finish(ok), last.isFinal ? 0 : stableMs);
        else if (last.isFinal && rec.continuous) stable = setTimeout(() => finish(), 800);
      };
      rec.onerror = ev => {
        error = ev.error === 'no-speech' || ev.error === 'aborted' ? 'no-speech'
          : ev.error === 'not-allowed' || ev.error === 'service-not-allowed' ? 'not-allowed'
          : ev.error === 'network' ? 'network' : ev.error === 'language-not-supported' ? 'unsupported' : ev.error;
      };
      rec.onend = () => finish();
      silenceT = setTimeout(() => { if (!heard) finish(); }, silenceMs);
      maxT = setTimeout(() => finish(), maxMs);
      try { rec.start(); } catch (e) { error = 'busy'; finish(); }
    });
  }

  // Record until about 0.8 s of quiet (or 8 s), then transcribe with Sarvam (directly, or through our server).
  async listenCloud() {
    let stream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); }
    catch (e) { return { text: '', alts: [], error: 'not-allowed' }; }
    this.onState('listening');
    this.beep();
    const recorder = new MediaRecorder(stream);
    this.recorder = recorder;
    const chunks = [];
    recorder.ondataavailable = e => e.data.size && chunks.push(e.data);
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const an = ctx.createAnalyser();
    an.fftSize = 1024;
    ctx.createMediaStreamSource(stream).connect(an);
    const buf = new Uint8Array(an.fftSize);
    let heard = false, quietSince = performance.now();
    const start = performance.now();
    await new Promise(resolve => {
      recorder.onstop = resolve;
      recorder.start();
      const tick = () => {
        if (recorder.state === 'inactive') return;
        an.getByteTimeDomainData(buf);
        let sum = 0; for (const b of buf) sum += (b - 128) * (b - 128);
        const rms = Math.sqrt(sum / buf.length);
        const now = performance.now();
        if (rms > 6) { heard = true; quietSince = now; }
        if ((heard && now - quietSince > 800) || now - start > 8000 || (!heard && now - start > 6500)) { recorder.stop(); return; }
        requestAnimationFrame(tick);
      };
      tick();
    });
    stream.getTracks().forEach(t => t.stop());
    ctx.close();
    this.onState('idle');
    if (!heard) return { text: '', alts: [], error: 'no-speech' };
    try {
      const blob = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' });
      let text;
      if (this.key) {
        const form = new FormData();
        form.append('file', blob, 'speech.' + (/ogg/.test(blob.type) ? 'ogg' : /mp4/.test(blob.type) ? 'm4a' : 'webm'));
        form.append('model', 'saaras:v4');
        form.append('mode', 'transcribe');
        form.append('language_code', this.lang().sarvam);
        const r = await fetch(SARVAM + '/speech-to-text', { method: 'POST', headers: { 'api-subscription-key': this.key }, body: form });
        if (!r.ok) throw new Error('sarvam ' + r.status);
        text = (await r.json()).transcript || '';
      } else {
        const r = await fetch('api/stt?lang=' + encodeURIComponent(this.lang().sarvam), { method: 'POST', headers: { 'Content-Type': blob.type }, body: blob });
        if (!r.ok) throw new Error('server ' + r.status);
        text = (await r.json()).text || '';
      }
      this.onInterim(text);
      return { text: text.trim(), alts: [], error: text ? null : 'no-speech' };
    } catch (e) {
      this.sttBroken = !!Rec; // fall back to the browser's recognition; the question is asked again
      this.onNotice('cloudFailed');
      return { text: '', alts: [], error: Rec ? 'no-speech' : 'network' };
    }
  }
}
