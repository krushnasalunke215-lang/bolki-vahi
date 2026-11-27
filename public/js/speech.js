// Bolki Vahi: speaking and listening.
// Default (no keys): the browser's own speech recognition and voices.
// Optional: if the server has SARVAM_API_KEY, Sarvam speech-to-text and text-to-speech give better Marathi.

const Rec = typeof window !== 'undefined' ? (window.SpeechRecognition || window.webkitSpeechRecognition) : null;

export class Voice {
  constructor({ onInterim = () => {}, onState = () => {}, getSettings = () => ({}) } = {}) {
    this.onInterim = onInterim;
    this.onState = onState;
    this.getSettings = getSettings;
    this.rec = null;
    this.cloud = { tts: false, stt: false };
    this.audio = null;
    this.speaking = false;
    this.voices = [];
    this.loadVoices();
    if (typeof speechSynthesis !== 'undefined') speechSynthesis.onvoiceschanged = () => this.loadVoices();
  }

  get canListen() { return !!Rec || this.cloud.stt; }
  get canSpeak() { return this.cloud.tts || (typeof speechSynthesis !== 'undefined'); }

  loadVoices() {
    if (typeof speechSynthesis === 'undefined') return;
    this.voices = speechSynthesis.getVoices();
  }

  pickVoice() {
    const v = this.voices;
    return v.find(x => /^mr(-|_|$)/i.test(x.lang)) || v.find(x => /marathi/i.test(x.name))
      || v.find(x => /^hi(-|_|$)/i.test(x.lang)) || v.find(x => /hindi/i.test(x.name)) || null;
  }

  voiceName() {
    if (this.cloud.tts) return 'Sarvam (Marathi)';
    const p = this.pickVoice();
    return p ? `${p.name} (${p.lang})` : 'no Marathi/Hindi voice found';
  }

  cancel() {
    try { if (typeof speechSynthesis !== 'undefined') speechSynthesis.cancel(); } catch (e) { /* ignore */ }
    if (this.audio) { this.audio.pause(); this.audio = null; }
    this.stopListening();
    this.speaking = false;
  }

  // Speak Marathi text. Resolves when finished (or after a safe timeout, because some browsers never fire "end").
  async speak(text) {
    if (!text) return;
    this.stopListening();
    this.speaking = true;
    this.onState('speaking');
    try {
      if (this.cloud.tts) {
        const ok = await this.speakCloud(text);
        if (ok) return;
      }
      await this.speakBrowser(text);
    } finally {
      this.speaking = false;
      this.onState('idle');
    }
  }

  async speakCloud(text) {
    try {
      const r = await fetch('api/tts', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, pace: this.getSettings().rate || 0.9 }) });
      if (!r.ok) return false;
      const { audio } = await r.json();
      if (!audio) return false;
      await new Promise(resolve => {
        const a = new Audio('data:audio/wav;base64,' + audio);
        this.audio = a;
        a.onended = a.onerror = () => resolve();
        a.play().catch(() => resolve());
      });
      this.audio = null;
      return true;
    } catch (e) { return false; }
  }

  speakBrowser(text) {
    if (typeof speechSynthesis === 'undefined') return new Promise(r => setTimeout(r, Math.min(4000, 60 * text.length)));
    const voice = this.pickVoice();
    const rate = this.getSettings().rate || 0.9;
    // Short sentences: Chrome cuts long utterances, and short ones sound clearer.
    const chunks = text.split(/(?<=[.?!।])\s+/).filter(Boolean);
    return chunks.reduce((p, chunk) => p.then(() => new Promise(resolve => {
      const u = new SpeechSynthesisUtterance(chunk);
      if (voice) { u.voice = voice; u.lang = voice.lang; } else u.lang = 'mr-IN';
      u.rate = rate;
      let done = false;
      const finish = () => { if (!done) { done = true; clearTimeout(t); resolve(); } };
      const t = setTimeout(finish, 2500 + chunk.length * 110);
      u.onend = finish; u.onerror = finish;
      speechSynthesis.speak(u);
    })), Promise.resolve());
  }

  stopListening() {
    if (this.rec) { try { this.rec.abort(); } catch (e) { /* ignore */ } this.rec = null; }
    if (this.recorder && this.recorder.state !== 'inactive') { try { this.recorder.stop(); } catch (e) { /* ignore */ } }
  }

  // Listen once. Resolves { text, alts, error } where error is null, 'no-speech', 'not-allowed', 'network' or 'unsupported'.
  listen({ lang } = {}) {
    if (this.cloud.stt) return this.listenCloud();
    if (!Rec) return Promise.resolve({ text: '', alts: [], error: 'unsupported' });
    const settings = this.getSettings();
    return new Promise(resolve => {
      const rec = new Rec();
      this.rec = rec;
      rec.lang = lang || settings.sttLang || 'mr-IN';
      rec.interimResults = true;
      rec.maxAlternatives = 3;
      rec.continuous = false;
      let finalText = '', alts = [], error = null, settled = false;
      const done = () => {
        if (settled) return; settled = true;
        this.rec = null;
        this.onState('idle');
        resolve({ text: finalText.trim(), alts, error: finalText ? null : (error || 'no-speech') });
      };
      rec.onstart = () => this.onState('listening');
      rec.onresult = ev => {
        let interim = '';
        for (let i = ev.resultIndex; i < ev.results.length; i++) {
          const res = ev.results[i];
          if (res.isFinal) {
            finalText += res[0].transcript + ' ';
            alts = Array.from(res).map(a => a.transcript);
          } else interim += res[0].transcript;
        }
        this.onInterim((finalText + interim).trim());
      };
      rec.onerror = ev => { error = ev.error === 'no-speech' || ev.error === 'aborted' ? 'no-speech' : (ev.error === 'not-allowed' || ev.error === 'service-not-allowed' ? 'not-allowed' : ev.error === 'network' ? 'network' : ev.error); };
      rec.onend = done;
      try { rec.start(); } catch (e) { error = 'busy'; done(); }
      setTimeout(() => { if (!settled) { try { rec.stop(); } catch (e) { /* ignore */ } } }, 9000);
    });
  }

  // Record until about 1.2 s of quiet (or 8 s), then send to the server's Sarvam proxy.
  async listenCloud() {
    let stream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); }
    catch (e) { return { text: '', alts: [], error: 'not-allowed' }; }
    this.onState('listening');
    const recorder = new MediaRecorder(stream);
    this.recorder = recorder;
    const chunks = [];
    recorder.ondataavailable = e => e.data.size && chunks.push(e.data);
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const src = ctx.createMediaStreamSource(stream);
    const an = ctx.createAnalyser();
    an.fftSize = 1024;
    src.connect(an);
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
        if ((heard && now - quietSince > 1200) || now - start > 8000 || (!heard && now - start > 6000)) { recorder.stop(); return; }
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
      const r = await fetch('api/stt', { method: 'POST', headers: { 'Content-Type': blob.type }, body: blob });
      if (!r.ok) return { text: '', alts: [], error: 'network' };
      const { text } = await r.json();
      this.onInterim(text || '');
      return { text: (text || '').trim(), alts: [], error: text ? null : 'no-speech' };
    } catch (e) { return { text: '', alts: [], error: 'network' }; }
  }
}
