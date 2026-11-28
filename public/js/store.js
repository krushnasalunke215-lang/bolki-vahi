// Bolki Vahi: keep the book on the phone first, then copy it to the server when one is there.
import { demoState, defaultSettings } from './ledger.js';

const KEY = 'bolkiVahi.v1';

// The Sarvam key stays on this phone: it is never sent to our server or put in a backup file.
export function shareable(state) {
  return { ...state, settings: { ...state.settings, sarvamKey: '' } };
}

export class Store {
  constructor() {
    this.state = null;
    this.server = false; // true when served by our Node server (Docker), false on a static host
    this.syncing = false;
    this.dirty = false;
    this.listeners = new Set();
    this.status = 'local';
  }

  async init() {
    let local = null;
    try { local = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { local = null; }
    try {
      const r = await fetch('api/state', { cache: 'no-store' });
      if (r.ok && (r.headers.get('content-type') || '').includes('json')) {
        this.server = true;
        const remote = await r.json();
        if (remote && remote.groups && (!local || (remote.updatedAt || 0) > (local.updatedAt || 0))) {
          remote.settings = { ...(remote.settings || {}), sarvamKey: (local && local.settings && local.settings.sarvamKey) || '' };
          local = remote;
        }
      }
    } catch (e) { this.server = false; }
    this.state = local && local.groups && local.groups.length ? local : demoState();
    const saved = this.state.settings || {};
    this.state.settings = { ...defaultSettings(), ...saved };
    if (!saved.v || saved.v < 2) { // older copies were slower and had no beep
      Object.assign(this.state.settings, { v: 2, rate: 1.05, beep: true });
    }
    for (const g of this.state.groups) if (!g.lang) g.lang = 'mr';
    this.saveLocal();
    if (this.server) this.sync();
    if (typeof window !== 'undefined') window.addEventListener('online', () => this.sync());
    return this.state;
  }

  onChange(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }

  get group() {
    const s = this.state;
    return s.groups.find(g => g.id === s.currentGroupId) || s.groups[0];
  }

  // Call after every confirmed change: saved on the phone at once, so nothing is lost if the phone dies.
  save() {
    this.state.updatedAt = Date.now();
    this.saveLocal();
    this.dirty = true;
    this.listeners.forEach(fn => fn(this.state));
    clearTimeout(this.t);
    this.t = setTimeout(() => this.sync(), 800);
  }

  saveLocal() {
    try { localStorage.setItem(KEY, JSON.stringify(this.state)); } catch (e) { /* storage full or blocked */ }
  }

  async sync() {
    if (!this.server || this.syncing || !this.dirty) { this.setStatus(this.server ? (navigator.onLine === false ? 'offline' : 'synced') : 'local'); return; }
    this.syncing = true;
    try {
      const r = await fetch('api/state', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(shareable(this.state)) });
      if (r.ok) { this.dirty = false; this.setStatus('synced'); } else this.setStatus('offline');
    } catch (e) { this.setStatus('offline'); }
    this.syncing = false;
  }

  setStatus(s) { this.status = s; this.listeners.forEach(fn => fn(this.state)); }

  reset(lang) {
    const keepSettings = this.state.settings;
    this.state = demoState(lang);
    this.state.settings = { ...this.state.settings, ...keepSettings };
    this.save();
  }
}
