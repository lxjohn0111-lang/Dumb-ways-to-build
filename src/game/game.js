// Game controller: job flow, economy, progression (Havoc Tower), perks, deaths, results.
import * as THREE from 'three';
import { ctx } from '../engine/ctx.js';
import { Level, reachText, titleCase } from '../world/level.js';
import { HavocTower } from '../world/tower.js';
import {
  JOBS, DISTRICTS, CREW, OVERTIME_TARGETS, SEGMENT_POOL, MODIFIERS, TOWER_GOAL, MILESTONES, TOOLS,
  rankFromXp, xpForRank, rankName,
} from './data.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function todayKey() {
  const d = new Date();
  return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate();
}

export class Game {
  constructor(env) {
    this.env = env;
    this.state = 'boot';
    this.tickers = [];
    this.speedBoost = 0;
    this.lowGrav = false;
    this.butterfingers = false;
    this.modifier = null;
    this.alpha = 0;
    this.tower = new HavocTower();
    this.lastPhotoT = 0;
    this.photoTarget = null;
    this.run = null;
  }

  get save() { return ctx.save.data; }

  // ------------------------------------------------------------------ job specs
  jobSpec(id) {
    const j = JOBS.find((x) => x.id === id) || JOBS[0];
    return { kind: 'job', job: j, theme: DISTRICTS[j.district].theme, seed: j.id * 7919 + 13, modifier: null };
  }
  overtimeSpec(level) {
    const r = mulberry(level * 977 + 31);
    const n = 3 + Math.min(4, Math.floor(level / 3));
    const segs = [];
    let prev = '';
    for (let i = 0; i < n; i++) {
      let t;
      do t = SEGMENT_POOL[Math.floor(r() * SEGMENT_POOL.length)]; while (t === prev);
      prev = t;
      const d = Math.min(5, 1 + Math.floor(level / 2) + Math.floor(r() * 2));
      segs.push(t + ':' + d);
    }
    const target = OVERTIME_TARGETS[Math.floor(r() * OVERTIME_TARGETS.length)];
    const district = Math.floor(r() * 4);
    const mod = r() < 0.5 ? MODIFIERS[Math.floor(r() * MODIFIERS.length)] : null;
    return {
      kind: 'overtime', level,
      job: { id: 100 + level, name: 'Overtime Shift ' + (level + 1), district, target, segs, par: 70 + n * 55 },
      theme: DISTRICTS[district].theme, seed: level * 1543 + 7, modifier: mod,
    };
  }
  dailySpec() {
    const key = todayKey();
    let h = 0;
    for (const c of key) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    const r = mulberry(h);
    const segs = [];
    for (let i = 0; i < 5; i++) segs.push(SEGMENT_POOL[Math.floor(r() * SEGMENT_POOL.length)] + ':' + (2 + Math.floor(r() * 2)));
    const district = Math.floor(r() * 4);
    return {
      kind: 'daily',
      job: { id: 900, name: 'Daily Contract', district, target: OVERTIME_TARGETS[Math.floor(r() * OVERTIME_TARGETS.length)], segs, par: 340 },
      theme: DISTRICTS[district].theme, seed: h, modifier: MODIFIERS[Math.floor(r() * MODIFIERS.length)],
    };
  }
  nextJobId() {
    for (const j of JOBS) if (!this.save.jobs[j.id] || !this.save.jobs[j.id].done) return j.id;
    return null;
  }
  jobUnlocked(id) {
    if (id === 1) return true;
    const prev = this.save.jobs[id - 1];
    return !!(prev && prev.done);
  }
  overtimeUnlocked() { return !!(this.save.jobs[6] && this.save.jobs[6].done); }

  // ------------------------------------------------------------------ perks / upgrades
  activeCrewDefs() {
    return this.save.crewActive.map((id) => CREW.find((c) => c.id === id)).filter(Boolean);
  }
  hasPerk(p) { return this.activeCrewDefs().some((c) => c.perkId === p); }
  toolBonus(id) {
    let b = 0;
    const up = this.save.upgrades;
    if (id === 'balloon') b += (this.hasPerk('balloon') ? 1 : 0) + (up.balloon1 ? 1 : 0);
    if (id === 'grapple') b += (this.hasPerk('grapple') ? 1 : 0) + (up.grapple1 ? 1 : 0);
    if (id === 'plunger') b += this.hasPerk('grapple') ? 1 : 0;
    if (id === 'dynamite' || id === 'spring') b += this.hasPerk('boom') ? 1 : 0;
    return b;
  }
  maxLives() { return 3 + (this.hasPerk('life') ? 1 : 0) + (this.save.upgrades.lives ? 1 : 0); }
  useShield() {
    if (!this.run || !this.hasPerk('shield') || this.run.shieldUsed) return false;
    this.run.shieldUsed = true;
    return true;
  }
  cashMult() {
    let m = 1;
    if (this.hasPerk('cash')) m += 0.25;
    if (this.hasPerk('gold')) m += 0.5;
    if (this.modifier) m *= this.modifier.pay;
    return m;
  }

  // ------------------------------------------------------------------ start a job
  startJob(spec) {
    const ph = ctx.physics;
    // tear down
    if (ctx.crew) ctx.crew.clear();
    if (ctx.events) ctx.events.reset(null);
    if (this.level) this.level.dispose();
    ctx.fx.clear();
    this.tickers = [];
    ph.newWorld();
    // modifiers
    this.spec = spec;
    this.modifier = spec.modifier;
    this.lowGrav = this.modifier && this.modifier.id === 'lowgrav';
    this.butterfingers = this.modifier && this.modifier.id === 'butter';
    this.speedBoost = 0;
    ph.world.gravity = { x: 0, y: this.lowGrav ? -9 : -16, z: 0 };
    const job = { ...spec.job };
    if (this.modifier && this.modifier.id === 'rush') job.par = Math.round(job.par * 0.75);
    // build level
    const level = new Level(job, { seed: spec.seed, theme: spec.theme, diffBonus: 0 });
    ctx.level = this.level = level;
    level.build();
    ctx.scene.add(level.group);
    this.env.setTheme(spec.theme, level.length);
    // tower in the skyline
    this.tower.build(this.save.floors);
    this.tower.group.position.set(-95, 0, Math.max(120, level.length * 0.7));
    ctx.scene.add(this.tower.group);
    // player
    const pl = ctx.player;
    pl.spawnInLevel(level, this.save.look);
    pl.lives = this.maxLives();
    pl.setTools([{ id: 'nailgun', charges: null }, { id: 'hammer', charges: null }]);
    pl.stats = { nails: 0, deaths: 0, smashed: 0, balloons: 0 };
    // crew
    ctx.crew.setup(level, this.activeCrewDefs());
    ctx.events.reset(level);
    // run state
    this.run = { time: 0, deaths: 0, bolts: [false, false, false], cash: 0, xp: 0, shieldUsed: false, objectives: 0, done: false };
    level.on('objective', (o) => this.onObjective(o));
    level.on('checkpoint', () => { ctx.audio.play('checkpoint', 0.6); ctx.ui.checkpointFlash(); });
    level.on('bolt', (b) => this.onBolt(b));
    level.on('complete', () => this.completeJob());
    level.on('event', (e) => { if (e === 'powered') ctx.crew.cheerAll(); });
    this.env.onLightning = () => {
      ctx.audio.play('thunder', 0.7);
      if (Math.random() < 0.35) ctx.crew.sayRandom('idle', 0.3);
    };
    ctx.audio.setAmbience({ wind: this.ambientWind(), rain: this.env.theme.rain ? 0.25 : 0 });
    ctx.audio.setMusicMode('job');
    ctx.ui.onJobStart(spec, level);
    this.state = 'play';
    this.save.lastJob = spec.kind === 'job' ? spec.job.id : this.save.lastJob;
    ctx.save.save();
  }
  restartJob() { this.startJob(this.spec); }
  ambientWind() { return this.modifier && this.modifier.id === 'windy' ? 0.2 : 0.06; }

  // ------------------------------------------------------------------ updates
  fixedUpdate(dt) {
    // windy modifier: periodic gusts
    if (this.modifier && this.modifier.id === 'windy' && ctx.player.alive) {
      const t = this.run.time;
      const s = Math.max(0, Math.sin(t * 0.35)) * Math.max(0, Math.sin(t * 1.3 + 1));
      if (!ctx.events.active.some((e) => e.id === 'wind')) ctx.player.wind.set(Math.sin(t * 0.07) * 8 * s, 0, Math.cos(t * 0.05) * 3 * s);
    }
  }
  update(dt) {
    if (this.state !== 'play') return;
    const pl = ctx.player;
    if (pl.alive && !this.level.done) this.run.time += dt;
    if (this.speedBoost > 0) { this.speedBoost -= dt; if (this.speedBoost <= 0) ctx.ui.toast('Coffee wore off...'); }
    if (this.lastPhotoT > 0) this.lastPhotoT -= dt;
    for (let i = this.tickers.length - 1; i >= 0; i--) if (this.tickers[i](dt)) this.tickers.splice(i, 1);
    this.tower.update(ctx.time);
    // last safe ground position (for crew hop targets)
    if (pl.alive && pl.grounded && (!pl.groundObj || pl.groundObj.type === 'world')) {
      if (!pl.lastSafe) pl.lastSafe = pl.pos.clone();
      else pl.lastSafe.copy(pl.pos);
    }
    // height-based wind ambience
    if (Math.random() < dt) ctx.audio.setAmbience({ wind: this.ambientWind() + Math.max(0, pl.pos.y - 30) * 0.002, rain: this.env.theme.rain ? 0.25 : 0 });
  }
  addTicker(fn) { this.tickers.push(fn); }

  // ------------------------------------------------------------------ gameplay hooks
  explode(p, scale = 1) {
    ctx.fx.explosion(p, scale);
    ctx.audio.play('boom', Math.min(1, scale));
    for (const o of ctx.physics.objs) if (o.anchored && o.currP.distanceTo(p) < 3.2 * scale) ctx.player.unanchor(o);
    ctx.physics.explode(p, 4.5 * scale, 9);
    this.stat('explosions');
    const pl = ctx.player;
    const c = pl.pos.clone().add(V(0, 0.9, 0));
    const d = c.distanceTo(p);
    pl.shake(Math.max(0, 1 - d / 22));
    if (pl.alive && d < 5.5) {
      const dir = c.clone().sub(p).normalize();
      if (d < 1.7) {
        if (this.useShield()) {
          ctx.ui.toast('Sparky\'s safety tip saved you!', 'shield');
          pl.vel.copy(dir.multiplyScalar(10)).add(V(0, 8, 0));
        } else pl.die('boom', dir.multiplyScalar(14).add(V(0, 11, 0)));
      } else {
        pl.vel.add(dir.multiplyScalar((5.5 - d) * 3.5)).add(V(0, 4, 0));
        pl.grounded = false;
        pl.hurt((5.5 - d) * 11, 'boom');
      }
    }
    for (const m of ctx.crew.mates) {
      const dm = m.pos.distanceTo(p);
      if (dm < 5 && m.state === 'follow') ctx.crew.knock(m, m.pos.clone().sub(p).setY(0).normalize().multiplyScalar(9).add(V(0, 9, 0)));
    }
  }
  onNailed() {
    this.run.nails = (this.run.nails || 0) + 1;
    if (this.run.nails === 1 && !this.save.stats.nails) ctx.ui.hint('Nail planks to the roof edge, then to each other to build a bridge!');
    this.save.stats.nails++;
  }
  onSmash() { this.save.stats.smashed++; ctx.crew.cheerAll(false); }
  stat(name) { this.save.stats[name] = (this.save.stats[name] || 0) + 1; }
  onObjective(o) {
    this.run.objectives++;
    ctx.audio.play('objective');
    ctx.ui.objectiveDone(o);
    const n = this.level.currentObjective();
    if (n && !o.punch) ctx.crew.cheerAll();
    this.addXp(20, false);
    this.addCash(25, false);
    ctx.sdk.happytime();
  }
  onBolt(b) {
    this.run.bolts[b.i] = true;
    ctx.audio.play('bolt');
    ctx.fx.burst(b.m.position.clone(), 'star', 10);
    ctx.fx.burst(b.m.position.clone(), 'confetti', 12);
    ctx.ui.boltCollected(b.i, this.run.bolts);
    this.save.stats.bolts++;
  }
  addCash(n, popup) {
    n = Math.round(n);
    this.run.cash += n;
    this.save.cash += n;
    ctx.ui.cashTick(n);
    ctx.save.save();
  }
  addXp(n, popup) {
    const before = rankFromXp(this.save.xp);
    this.save.xp += n;
    this.run.xp += n;
    const after = rankFromXp(this.save.xp);
    if (after > before) {
      ctx.ui.rankUp(rankName(after), after);
      ctx.audio.play('powerup');
    }
    ctx.ui.xpTick(n);
  }
  onPlayerDeath(cause) {
    this.run.deaths++;
    this.save.stats.deaths++;
    ctx.crew.panicAll();
    ctx.ui.onDeath(cause, ctx.player.lives);
  }
  onRespawn() {
    ctx.crew.onRespawn();
    ctx.ui.onRespawn();
  }
  onFired() {
    this.state = 'fired';
    ctx.audio.play('fired');
    ctx.sdk.gameplayStop();
    ctx.input.unlock();
    ctx.ui.showFired();
  }
  async rehire(withAd) {
    if (withAd) {
      const ok = await ctx.sdk.rewarded();
      if (!ok && ctx.sdk.ready) { ctx.ui.toast('Ad not available right now'); return false; }
    }
    ctx.player.lives = 2;
    ctx.player.respawn();
    this.state = 'play';
    ctx.ui.hideMenus();
    ctx.ui.resumePrompt();
    return true;
  }

  // ------------------------------------------------------------------ results
  completeJob() {
    if (this.run.done) return;
    this.run.done = true;
    const spec = this.spec;
    const job = this.level.job;
    const pl = ctx.player;
    ctx.audio.play('complete');
    ctx.audio.play('stamp');
    ctx.crew.danceAll(8);
    ctx.fx.burst(pl.pos.clone().add(V(0, 2, 0)), 'confetti', 60);
    ctx.sdk.happytime();
    const time = this.run.time;
    const stars = [true, time <= job.par, this.run.deaths === 0];
    const bolts = this.run.bolts.slice();
    const segs = job.segs.length;
    // pay
    const jobIdx = spec.kind === 'job' ? job.id : 10 + (spec.level || 0) * 2;
    let pay = 80 + segs * 30 + jobIdx * 8;
    const items = [{ label: 'Base pay', v: pay }];
    if (stars[1]) { const b = Math.round(pay * 0.25); items.push({ label: 'Speedy bonus', v: b }); pay += b; }
    if (stars[2]) { items.push({ label: 'No-accident bonus', v: 50 }); pay += 50; }
    const nb = bolts.filter(Boolean).length;
    if (nb) { items.push({ label: 'Golden bolts x' + nb, v: nb * 25 }); pay += nb * 25; }
    const rec = this.save.jobs[job.id] || { done: false, stars: [false, false, false], bolts: [false, false, false], best: null };
    const repeat = spec.kind === 'job' && rec.done;
    if (repeat) { const cut = -Math.round(pay * 0.4); items.push({ label: 'Repeat job rate', v: cut }); pay += cut; }
    const mult = this.cashMult();
    if (mult !== 1) { const b = Math.round(pay * (mult - 1)); items.push({ label: (this.modifier ? this.modifier.name : 'Crew perks') + ' x' + mult.toFixed(2), v: b }); pay += b; }
    if (spec.kind === 'daily' && !this.save.daily.done) { items.push({ label: 'Daily contract x2', v: pay }); pay *= 2; }
    // floors for the Havoc Tower
    let floors = 0;
    if (spec.kind === 'job') {
      for (let i = 0; i < 3; i++) {
        if (stars[i] && !rec.stars[i]) { floors++; rec.stars[i] = true; }
        if (bolts[i] && !rec.bolts[i]) { floors++; rec.bolts[i] = true; }
      }
      rec.done = true;
      rec.best = rec.best === null ? time : Math.min(rec.best, time);
      this.save.jobs[job.id] = rec;
    } else if (spec.kind === 'overtime') {
      floors = 1 + (stars.every(Boolean) ? 1 : 0);
      this.save.overtime.level = Math.max(this.save.overtime.level, spec.level + 1);
      this.save.overtime.best = Math.max(this.save.overtime.best, spec.level + 1);
    } else if (spec.kind === 'daily') {
      if (!this.save.daily.done) {
        floors = 2;
        const yesterday = new Date(Date.now() - 86400000);
        const yk = yesterday.getFullYear() + '-' + (yesterday.getMonth() + 1) + '-' + yesterday.getDate();
        this.save.daily.streak = this.save.daily.lastDay === yk ? this.save.daily.streak + 1 : 1;
        this.save.daily.lastDay = todayKey();
        this.save.daily.done = true;
        this.save.daily.day = todayKey();
      }
    }
    const xp = 60 + segs * 15 + stars.filter(Boolean).length * 20 + nb * 10;
    const floorsBefore = this.save.floors;
    const floorsAfter = Math.min(TOWER_GOAL, floorsBefore + floors);
    this.save.floors = floorsAfter;
    // milestones
    const newMilestones = MILESTONES.filter((m) => m.floor > floorsBefore && m.floor <= floorsAfter);
    for (const m of newMilestones) this.grantMilestone(m);
    const xpBefore = this.save.xp;
    this.addCash(pay, false);
    this.addXp(xp, false);
    this.save.stats.jobs++;
    this.save.stats.time += time;
    this.save.stats.nails = this.save.stats.nails || 0;
    ctx.save.save(true);
    this.lastResult = { spec, job, time, stars, bolts, items, pay, xp, xpBefore, floorsBefore, floorsAfter, floors, newMilestones, deaths: this.run.deaths, runCash: this.run.cash };
    this.state = 'results';
    setTimeout(() => {
      ctx.sdk.gameplayStop();
      ctx.input.unlock();
      ctx.ui.showResults(this.lastResult);
      if (floorsAfter > floorsBefore) this.tower.build(floorsAfter);
    }, 1600);
  }
  grantMilestone(m) {
    const s = ctx.save;
    if (s.data.milestonesClaimed.includes(m.floor)) return;
    s.data.milestonesClaimed.push(m.floor);
    if (m.type === 'hat' || m.type === 'outfit') s.unlock(m.type, m.id);
    if (m.type === 'crew' && !s.data.crewOwned.includes(m.id)) s.data.crewOwned.push(m.id);
    if (m.type === 'crew' && m.id === 'gus') s.unlock('outfit', 'golden');
    if (m.type === 'cash') s.data.cash += m.id;
  }
  async doubleCash() {
    const r = this.lastResult;
    if (!r || r.doubled) return false;
    const ok = await ctx.sdk.rewarded();
    if (!ok && ctx.sdk.ready) return false;
    r.doubled = true;
    this.save.cash += r.pay;
    ctx.save.save(true);
    return true;
  }
  // after results: go on to the next job (midgame ad on this natural break)
  async nextJob() {
    const r = this.lastResult;
    let spec;
    if (r && r.spec.kind === 'overtime') spec = this.overtimeSpec(this.save.overtime.level);
    else {
      const id = this.nextJobId();
      spec = id ? this.jobSpec(id) : this.overtimeSpec(this.save.overtime.level);
    }
    await this.playSpec(spec, true);
  }
  async playSpec(spec, withAd = false) {
    ctx.ui.hideMenus();
    if (withAd) await ctx.sdk.midgame();
    ctx.ui.loadingFlash(true);
    await new Promise((r) => setTimeout(r, 30));
    this.startJob(spec);
    ctx.ui.loadingFlash(false);
    ctx.ui.resumePrompt(true);
  }

  // ------------------------------------------------------------------ photo mode
  photo() {
    this.lastPhotoT = 1.0;
    ctx.audio.play('camera');
    ctx.ui.photoFlash();
    this.save.photos = (this.save.photos || 0) + 1;
    this.wantPhoto = true;
    for (const m of ctx.crew.mates) if (m.state === 'follow') { m.emote = Math.random() < 0.5 ? 'cheer' : 'wave'; m.emoteT = 1.2; m.w.anim.setExpression('grin', 1.5); }
  }
}
