// Bolki Vahi server: serves the app, keeps a copy of the book, and (only if SARVAM_API_KEY is set) proxies Sarvam speech.
// No dependencies. Starts without any keys.
import http from 'node:http';
import { readFile, writeFile, rename, mkdir, stat } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SARVAM_FALLBACK, sarvamVoiceFor } from './public/js/voices.js';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(ROOT, 'public');
const DATA_DIR = process.env.DATA_DIR || path.join(ROOT, 'data');
const DATA_FILE = path.join(DATA_DIR, 'state.json');
const PORT = Number(process.env.PORT) || 8080;
// A placeholder copied from .env.example counts as "key not set".
const RAW_KEY = (process.env.SARVAM_API_KEY || '').trim();
const SARVAM_KEY = /^(your|placeholder|changeme|xxx)|here$/i.test(RAW_KEY) ? '' : RAW_KEY;
const SARVAM = 'https://api.sarvam.ai';
const MAX_JSON = 2 * 1024 * 1024;
const MAX_AUDIO = 4 * 1024 * 1024;

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json', '.mp3': 'audio/mpeg', '.wav': 'audio/wav' };

function send(res, code, body, type = 'application/json; charset=utf-8') {
  res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', c => {
      size += c.length;
      if (size > limit) { reject(Object.assign(new Error('too large'), { code: 413 })); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

// A light shape check, so the server never stores something that is not a Bolki Vahi book.
function validState(s) {
  return s && typeof s === 'object' && Array.isArray(s.groups) && s.groups.length < 100
    && s.groups.every(g => g && typeof g.name === 'string' && Array.isArray(g.members) && Array.isArray(g.meetings));
}

let writing = Promise.resolve();
async function saveState(obj) {
  await mkdir(DATA_DIR, { recursive: true });
  const tmp = DATA_FILE + '.tmp';
  writing = writing.then(async () => { await writeFile(tmp, JSON.stringify(obj)); await rename(tmp, DATA_FILE); });
  return writing;
}

async function loadState() {
  try { return JSON.parse(await readFile(DATA_FILE, 'utf8')); } catch (e) { return null; }
}

const LANG_OK = /^(hi|bn|ta|te|kn|ml|mr|gu|pa|od|en)-IN$/;
// The app sends a short language code (mr, hi, ta…); Sarvam wants BCP-47 codes, and Odia is "od-IN".
const SHORT = { mr: 'mr-IN', hi: 'hi-IN', en: 'en-IN', bn: 'bn-IN', ta: 'ta-IN', te: 'te-IN', kn: 'kn-IN', gu: 'gu-IN', ml: 'ml-IN', pa: 'pa-IN', or: 'od-IN' };
async function sarvamTTS(text, pace, lang, speaker) {
  const code = SHORT[lang] ? lang : 'mr';
  const call = v => fetch(SARVAM + '/text-to-speech', {
    method: 'POST',
    headers: { 'api-subscription-key': SARVAM_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ text: text.slice(0, 2500), language_code: SHORT[code], model: v.model, speaker: v.speaker,
      pace: Math.min(2, Math.max(0.5, Number(pace) || 1)), output_audio_codec: 'mp3' }),
  });
  let r = await call(sarvamVoiceFor(code, speaker)); // only voices from the app's own list are accepted
  if (r.status === 400) r = await call(SARVAM_FALLBACK);
  if (!r.ok) throw new Error('sarvam tts ' + r.status);
  const j = await r.json();
  return (j.audios || []).join('');
}

async function sarvamSTT(buf, type, lang) {
  const form = new FormData();
  const ext = /ogg/.test(type) ? 'ogg' : /mp4|m4a/.test(type) ? 'm4a' : /wav/.test(type) ? 'wav' : 'webm';
  form.append('file', new Blob([buf], { type: type || 'audio/webm' }), 'speech.' + ext);
  form.append('model', 'saaras:v4');
  form.append('mode', 'transcribe');
  form.append('language_code', LANG_OK.test(lang) ? lang : (SHORT[lang] || 'mr-IN'));
  const r = await fetch(SARVAM + '/speech-to-text', { method: 'POST', headers: { 'api-subscription-key': SARVAM_KEY }, body: form });
  if (!r.ok) throw new Error('sarvam stt ' + r.status);
  const j = await r.json();
  return j.transcript || '';
}

async function serveStatic(req, res, pathname) {
  let p = decodeURIComponent(pathname);
  if (p.endsWith('/')) p += 'index.html';
  const file = path.normalize(path.join(PUBLIC, p));
  if (!file.startsWith(PUBLIC + path.sep) && file !== PUBLIC) return send(res, 403, { error: 'forbidden' });
  try {
    const st = await stat(file);
    if (!st.isFile()) throw new Error('not a file');
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache',
      'X-Content-Type-Options': 'nosniff', 'Permissions-Policy': 'microphone=(self)' });
    createReadStream(file).pipe(res);
  } catch (e) {
    send(res, 404, 'Not found', 'text/plain; charset=utf-8');
  }
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const p = url.pathname;
  try {
    if (p === '/api/health') return send(res, 200, { ok: true, app: 'bolki-vahi', sarvam: !!SARVAM_KEY });
    if (p === '/api/config') return send(res, 200, { sarvam: !!SARVAM_KEY, note: SARVAM_KEY ? 'Sarvam speech is on' : 'key not set: the app uses the browser\'s own speech' });
    if (p === '/api/state' && req.method === 'GET') return send(res, 200, (await loadState()) || {});
    if (p === '/api/state' && req.method === 'PUT') {
      const body = JSON.parse((await readBody(req, MAX_JSON)).toString('utf8'));
      if (!validState(body)) return send(res, 400, { error: 'not a Bolki Vahi book' });
      const current = await loadState();
      if (current && (current.updatedAt || 0) > (body.updatedAt || 0)) return send(res, 409, { error: 'older than the saved copy', updatedAt: current.updatedAt });
      await saveState(body);
      return send(res, 200, { ok: true, updatedAt: body.updatedAt });
    }
    if (p === '/api/tts' && req.method === 'POST') {
      if (!SARVAM_KEY) return send(res, 503, { error: 'key not set' });
      const { text, pace, lang, speaker } = JSON.parse((await readBody(req, 20000)).toString('utf8'));
      if (!text || typeof text !== 'string') return send(res, 400, { error: 'text required' });
      return send(res, 200, { audio: await sarvamTTS(text, pace, lang, speaker), type: 'audio/mpeg' });
    }
    if (p === '/api/stt' && req.method === 'POST') {
      if (!SARVAM_KEY) return send(res, 503, { error: 'key not set' });
      const buf = await readBody(req, MAX_AUDIO);
      return send(res, 200, { text: await sarvamSTT(buf, String(req.headers['content-type'] || ''), url.searchParams.get('lang')) });
    }
    if (p.startsWith('/api/')) return send(res, 404, { error: 'unknown api' });
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, { error: 'method not allowed' });
    return serveStatic(req, res, p);
  } catch (e) {
    const code = e.code === 413 ? 413 : e instanceof SyntaxError ? 400 : 502;
    console.error(new Date().toISOString(), p, e.message);
    return send(res, code, { error: code === 502 ? 'upstream error' : e.message });
  }
});

server.listen(PORT, () => {
  console.log(`Bolki Vahi is running: http://localhost:${PORT}`);
  console.log(SARVAM_KEY ? 'Sarvam speech: on' : 'Sarvam speech: key not set (browser speech is used)');
});
