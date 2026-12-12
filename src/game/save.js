// Save data: cash, xp, tower floors, unlocks, crew, upgrades, stats.
// Stored through the CrazyGames SDK Data module (see CGSDK.getItem/setItem), so progress
// survives on CrazyGames for guests and follows logged-in players across devices.
import { ctx } from '../engine/ctx.js';
import { SKIN_TONES, HAIR_COLORS } from '../models/characters.js';

const KEY = 'hardhat_havoc_save_v1';

export function defaultSave() {
  return {
    v: 1,
    cash: 0,
    xp: 0,
    floors: 0,
    jobs: {}, // id -> { done, stars:[bool,bool,bool], bolts:[bool,bool,bool], best }
    unlocked: { hat: ['hardhat', 'cap', 'none'], eyes: ['round'], stache: ['none'], outfit: ['hivis_orange', 'hivis_yellow'], skin: SKIN_TONES.slice(), body: ['regular', 'chunky', 'lanky'] },
    look: { body: 'regular', skin: SKIN_TONES[1], hair: HAIR_COLORS[2], outfit: 'hivis_yellow', hat: 'hardhat', eyes: 'round', stache: 'none' },
    crewOwned: ['bob'],
    crewActive: ['bob'],
    upgrades: {},
    milestonesClaimed: [],
    overtime: { level: 0, best: 0 },
    daily: { day: '', done: false, streak: 0, lastDay: '' },
    settings: { sens: 1, invertY: false, music: true, volume: 0.8, quality: 'auto', fov: 75 },
    stats: { nails: 0, deaths: 0, jobs: 0, smashed: 0, balloons: 0, explosions: 0, bolts: 0, time: 0, events: 0 },
    photos: 0,
    firstPlay: true,
    lastJob: 1,
  };
}

function merge(def, v) {
  if (v === null || typeof v !== 'object' || Array.isArray(v)) return v === undefined ? def : v;
  const out = { ...def };
  for (const k in v) out[k] = k in def && def[k] && typeof def[k] === 'object' && !Array.isArray(def[k]) ? merge(def[k], v[k]) : v[k];
  return out;
}

export class Save {
  constructor() {
    this.data = defaultSave();
    this.timer = null;
    // write any pending change before the tab is hidden or closed
    const flush = () => { if (this.timer) this.save(true); };
    addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); });
    // logging in/out on CrazyGames swaps the stored progress: drop the pending write (it
    // belongs to the previous player) and reload
    if (ctx.sdk) ctx.sdk.onAuthChange(() => {
      clearTimeout(this.timer);
      this.timer = null;
      this.load();
      if (ctx.main && ctx.main.onSaveReloaded) ctx.main.onSaveReloaded();
    });
  }
  load() {
    try {
      const raw = ctx.sdk.getItem(KEY);
      if (raw) this.data = merge(defaultSave(), JSON.parse(raw));
    } catch (e) {
      this.data = defaultSave();
    }
    return this.data;
  }
  save(now = false) {
    const write = () => {
      this.timer = null;
      try { ctx.sdk.setItem(KEY, JSON.stringify(this.data)); } catch (e) { /* ignore */ }
    };
    if (now) { clearTimeout(this.timer); write(); return; }
    if (!this.timer) this.timer = setTimeout(write, 600);
  }
  reset() {
    this.data = defaultSave();
    this.save(true);
  }
  isUnlocked(type, id) { return (this.data.unlocked[type] || []).includes(id); }
  unlock(type, id) {
    if (!this.data.unlocked[type]) this.data.unlocked[type] = [];
    if (!this.data.unlocked[type].includes(id)) this.data.unlocked[type].push(id);
  }
}
