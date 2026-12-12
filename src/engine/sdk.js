// CrazyGames HTML5 SDK v3 wrapper. Every call is defensive: the game keeps working
// when the SDK is blocked, missing or running outside CrazyGames.
// Progress is saved through the SDK Data module (SDK.data) whenever the SDK is up: it keeps
// guest progress and syncs it to the player's CrazyGames account. Plain localStorage is only
// used when the SDK is unavailable (other hosts, ad blockers).
import { ctx } from './ctx.js';

const SDK_URL = 'https://sdk.crazygames.com/crazygames-sdk-v3.js';

function loadScript(src, timeout = 5000) {
  return new Promise((resolve) => {
    if (window.CrazyGames && window.CrazyGames.SDK) return resolve(true);
    const s = document.createElement('script');
    s.src = src;
    s.async = true;
    const to = setTimeout(() => resolve(false), timeout);
    s.onload = () => { clearTimeout(to); resolve(true); };
    s.onerror = () => { clearTimeout(to); resolve(false); };
    document.head.appendChild(s);
  });
}

function lsGet(key) { try { return localStorage.getItem(key); } catch (e) { return null; } }
function lsRemove(key) { try { localStorage.removeItem(key); } catch (e) { /* ignore */ } }

export class CGSDK {
  constructor() {
    this.sdk = null;
    this.env = 'disabled';
    this.ready = false;
    this.inGameplay = false;
    this.adPlaying = false;
    this.lastMidgame = 0;
    this.settings = { muteAudio: false };
    this.listeners = [];
    this.authListeners = [];
  }

  async init() {
    try {
      const ok = await loadScript(SDK_URL);
      if (!ok || !window.CrazyGames || !window.CrazyGames.SDK) throw new Error('sdk unavailable');
      this.sdk = window.CrazyGames.SDK;
      await Promise.race([this.sdk.init(), new Promise((_, rej) => setTimeout(() => rej(new Error('init timeout')), 6000))]);
      this.env = this.sdk.environment || 'crazygames';
      this.ready = this.env !== 'disabled';
      if (this.ready) {
        try {
          this.settings = { ...this.settings, ...(this.sdk.game.settings || {}) };
          this.sdk.game.addSettingsChangeListener((s) => {
            this.settings = { ...this.settings, ...s };
            for (const f of this.listeners) f(this.settings);
          });
        } catch (e) { /* older sdk */ }
        // logging in/out swaps the Data module's contents (guest <-> account progress)
        try { this.sdk.user.addAuthListener((user) => { for (const f of this.authListeners) f(user); }); } catch (e) { /* no user module */ }
      }
    } catch (e) {
      this.sdk = null;
      this.ready = false;
      this.env = 'disabled';
    }
    return this.ready;
  }
  onSettings(fn) { this.listeners.push(fn); }
  onAuthChange(fn) { this.authListeners.push(fn); }

  call(path, ...args) {
    if (!this.ready || !this.sdk) return undefined;
    try {
      const parts = path.split('.');
      let o = this.sdk;
      for (let i = 0; i < parts.length - 1; i++) o = o[parts[i]];
      const f = o[parts[parts.length - 1]];
      return typeof f === 'function' ? f.apply(o, args) : undefined;
    } catch (e) {
      return undefined;
    }
  }

  loadingStart() { this.call('game.loadingStart'); }
  loadingStop() { this.call('game.loadingStop'); }
  gameplayStart() {
    if (this.inGameplay || this.adPlaying) return;
    this.inGameplay = true;
    this.call('game.gameplayStart');
  }
  gameplayStop() {
    if (!this.inGameplay) return;
    this.inGameplay = false;
    this.call('game.gameplayStop');
  }
  happytime() { this.call('game.happytime'); }

  // returns a promise resolving when the ad flow ended (ads may be skipped/unfilled)
  requestAd(type) {
    return new Promise((resolve) => {
      if (!this.ready) return resolve(type === 'rewarded' ? 'unavailable' : 'skipped');
      let finished = false;
      const wasPlaying = this.inGameplay;
      const done = (res) => {
        if (finished) return;
        finished = true;
        this.adPlaying = false;
        if (ctx.audio) ctx.audio.setAdMute(false);
        if (wasPlaying) this.gameplayStart();
        resolve(res);
      };
      try {
        this.gameplayStop();
        this.sdk.ad.requestAd(type, {
          adStarted: () => {
            this.adPlaying = true;
            if (ctx.audio) ctx.audio.setAdMute(true);
          },
          adFinished: () => done('finished'),
          adError: (err) => done('error'),
        });
        // safety net in case callbacks never fire
        setTimeout(() => { if (!this.adPlaying) done('timeout'); }, 12000);
      } catch (e) {
        done('error');
      }
    });
  }
  async midgame() {
    const now = performance.now();
    // CrazyGames throttles midgame ads itself, but be polite too
    if (now - this.lastMidgame < 90000) return 'skipped';
    this.lastMidgame = now;
    return this.requestAd('midgame');
  }
  async rewarded() {
    const r = await this.requestAd('rewarded');
    return r === 'finished';
  }

  // ---- persistent data ------------------------------------------------------
  get hasData() { return !!(this.ready && this.sdk && this.sdk.data); }
  get storage() { return this.hasData ? 'crazygames-data' : 'localStorage'; }
  getItem(key) {
    if (this.hasData) {
      try {
        const v = this.sdk.data.getItem(key);
        if (v !== null && v !== undefined) return v;
        // one-time migration: progress written to localStorage while the SDK was unreachable
        const old = lsGet(key);
        if (old) {
          this.sdk.data.setItem(key, old);
          lsRemove(key);
        }
        return old;
      } catch (e) {
        return null;
      }
    }
    return lsGet(key);
  }
  setItem(key, val) {
    if (this.hasData) {
      try { this.sdk.data.setItem(key, val); } catch (e) { /* ignore */ }
      return;
    }
    try { localStorage.setItem(key, val); } catch (e) { /* private mode / sandbox */ }
  }
}
