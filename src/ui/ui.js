// HUD + menus. Plain DOM, styled in style.css.
import * as THREE from 'three';
import { ctx } from '../engine/ctx.js';
import { SVG, renderToolIcons, renderPortrait } from './icons.js';
import {
  TOOLS, JOBS, DISTRICTS, CREW, COSMETICS, UPGRADES, MILESTONES, TOWER_GOAL, MODIFIERS,
  rankFromXp, xpForRank, rankName,
} from '../game/data.js';
import { reachText, titleCase } from '../world/level.js';
import { createWorker, HAIR_COLORS } from '../models/characters.js';
import { todayKey } from '../game/game.js';

const $ = (s, r = document) => r.querySelector(s);
const el = (tag, cls, html) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html !== undefined) e.innerHTML = html;
  return e;
};
const fmt = (n) => '$' + Math.round(n).toLocaleString('en-US');
const fmtTime = (t) => Math.floor(t / 60) + ':' + String(Math.floor(t % 60)).padStart(2, '0');
// on touch screens, hints name the on-screen buttons instead of keys
const MOBILE_KEYS = { E: 'GRAB', LMB: 'USE', Q: 'THROW', R: 'ROT', SPACE: 'JUMP', C: 'CAMERA' };
const OBJ_HINTS = {
  gap: 'Grab planks with [E], aim at the roof edge and nail them with [LMB]. Nail more planks onto them to reach across!',
  climb: 'Stack crates and planks with [E] to climb up. Nail them together so they don\'t wobble!',
  boards: 'Switch to the Sledgehammer [2] and smash the boards!',
  wall: 'Grab the dynamite and throw it at the wall with [LMB]. It sticks! Then stand back!',
  balloon: 'Use the Balloon Pump on yourself (aim at the sky) to float up, or on crates to lift them!',
  grapple: 'Aim the Grapple Gun at the HOOK HERE sign and fire!',
  traffic: 'Cross the highway between cars... or build a bridge over it!',
  girder: 'Time your run past the wrecking balls!',
  crane: 'Ride the crane platform across. Wait for it to come back!',
  lift: 'Find the battery, carry it [E] to the generator to power the lift.',
  drawbridge: 'Pull the lever to lower the bridge. The plunger can pull it from far away!',
  spring: 'Place a Spring Pad and jump on it to launch across!',
  plate: 'Put something heavy on the pressure plate to open the gate.',
};

export class UI {
  constructor() {
    this.root = $('#app');
    this.hud = $('#hud');
    this.menus = $('#menus');
    this.popLayer = $('#popups');
    this.toolIcons = {};
    this.popups = [];
    this.lastHover = '';
    this.objKey = '';
    this.health = 100;
    this.hintsSeen = new Set();
    this.screen = null;
    this.build();
    this.layout();
    const relayout = () => { this.layout(); setTimeout(() => this.layout(), 250); };
    addEventListener('resize', relayout);
    addEventListener('orientationchange', relayout);
    if (window.visualViewport) visualViewport.addEventListener('resize', relayout);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => this.layout());
  }

  // Size the HUD and touch controls from the viewport so nothing overlaps or falls off
  // small screens (phones in either orientation, small embeds), and refit any open menu.
  layout() {
    const w = innerWidth, h = innerHeight;
    const portrait = h > w * 1.05;
    const s = Math.max(0.5, Math.min(1, w / 1280, h / 720));
    const ts = Math.max(0.6, Math.min(1.1, h / 420, w / 520));
    const st = document.documentElement.style;
    st.setProperty('--s', s.toFixed(3));
    st.setProperty('--ts', ts.toFixed(3));
    this.s = s;
    this.ts = ts;
    const b = document.body.classList;
    b.toggle('portrait', portrait);
    b.toggle('short', !portrait && h < 500);
    this.updateObjBottom();
    this.placeHint();
    this.fitMenu();
  }
  // hints and toasts are centred in the free strip between the bottom-left and bottom-right
  // HUD pieces (health/hotbar on desktop, stick/buttons on touch) so they never cover them
  placeHint() {
    const W = innerWidth, s = this.s || 1, ts = this.ts || 1;
    let L, R;
    if (ctx.mobile && document.body.classList.contains('portrait')) { L = W * 0.04; R = W * 0.96; }
    else if (ctx.mobile) {
      L = 36 * ts + Math.max(96, 136 * ts) + 8;
      R = W - (226 * ts + Math.max(44, 54 * ts)) - 8;
    } else {
      const hp = this.hud.querySelector('#health'), hb = this.hud.querySelector('#hotbar');
      L = 26 * s + (hp ? hp.offsetWidth * s : 0) + 16;
      R = W - 30 * s - (hb ? hb.offsetWidth * s : 0) - 16;
    }
    const w = Math.max(200, Math.min(560, R - L));
    const x = Math.max(w / 2 + 6, Math.min(W - w / 2 - 6, (L + R) / 2));
    const st = document.documentElement.style;
    st.setProperty('--hintx', Math.round(x) + 'px');
    st.setProperty('--hintw', Math.round(w) + 'px');
  }
  // where the (scaled, wrapping) objective ends, so the mobile hotbar/stats can sit under it
  updateObjBottom() {
    const o = this.el && this.el.obj;
    if (!o) return;
    const s = this.s || 1;
    document.documentElement.style.setProperty('--objb', Math.round(30 * s + o.offsetHeight * s) + 'px');
  }
  // shrink a menu (CSS zoom) until it fits the screen; past the floor the menu scrolls instead
  fitMenu() {
    const m = this.menus;
    if (!m || !m.classList.contains('on')) return;
    const W = m.clientWidth - 16, H = m.clientHeight - 16;
    for (const c of m.children) {
      c.style.zoom = '';
      const cw = c.offsetWidth, ch = c.offsetHeight;
      if (!cw || !ch) continue;
      const k = Math.max(0.42, Math.min(1, W / cw, H / ch));
      if (k < 0.995) c.style.zoom = k.toFixed(3);
    }
  }
  // tap on a hotbar slot (touch) selects that tool
  hudTap(x, y) {
    if (!this.hud.classList.contains('on') || this.screen) return false;
    const slots = this.el.hbSlots.children;
    for (let i = 0; i < slots.length; i++) {
      const r = slots[i].getBoundingClientRect();
      if (x >= r.left - 4 && x <= r.right + 4 && y >= r.top - 4 && y <= r.bottom + 4) {
        const p = ctx.player;
        if (p && p.tools[i]) p.selectTool(i);
        return true;
      }
    }
    return false;
  }

  build() {
    const h = this.hud;
    h.innerHTML = `
      <div id="dmg"></div><div id="vignette"></div><div id="paint"></div>
      <div id="crosshair"><i></i><b></b></div>
      <div id="prompt"></div>
      <div id="objective"><div class="obj-icon">${SVG.hex}</div><div class="obj-body"><div class="obj-text"></div><div class="obj-line"></div><div class="obj-sub"></div></div></div>
      <div id="jobinfo"><div class="ji-name"></div><div class="ji-row"><span class="ji-time"></span><span class="ji-bolts"></span></div></div>
      <div id="towerchip">${SVG.tower}<span class="tc-n"></span><div class="tc-bar"><i></i></div></div>
      <div id="cashchip">${SVG.cash}<span></span></div>
      <div id="health"><div class="hp-fig">${SVG.worker}</div><div class="hp-lives"></div></div>
      <div id="actions"></div>
      <div id="hotbar"><div class="hb-name"></div><div class="hb-slots"></div></div>
      <div id="toasts"></div>
      <div id="hintbox"></div>
      <div id="banner"><div class="bn-title"></div><div class="bn-sub"></div></div>
      <div id="timerbox"></div>
      <div id="windarrow">➜</div>
      <div id="stamp"></div>
      <div id="flash"></div>
      <div id="death"><div class="death-title"></div><div class="death-sub"></div></div>
      <div id="photo"></div>
    `;
    this.el = {
      dmg: $('#dmg'), vig: $('#vignette'), cross: $('#crosshair'), prompt: $('#prompt'),
      obj: $('#objective'), objText: $('#objective .obj-text'), objSub: $('#objective .obj-sub'), objIcon: $('#objective .obj-icon'),
      jiName: $('#jobinfo .ji-name'), jiTime: $('#jobinfo .ji-time'), jiBolts: $('#jobinfo .ji-bolts'),
      tcN: $('#towerchip .tc-n'), tcBar: $('#towerchip .tc-bar i'), cash: $('#cashchip span'),
      hpRect: null, lives: $('#health .hp-lives'), actions: $('#actions'), hbName: $('#hotbar .hb-name'), hbSlots: $('#hotbar .hb-slots'),
      toasts: $('#toasts'), hint: $('#hintbox'), banner: $('#banner'), timer: $('#timerbox'), wind: $('#windarrow'), stamp: $('#stamp'),
      flash: $('#flash'), death: $('#death'), paint: $('#paint'), photo: $('#photo'),
    };
    this.el.hpRect = this.hud.querySelector('#hpRect');
    this.loadingEl = $('#loading');
  }

  makeIcons() {
    try { this.toolIcons = renderToolIcons(); } catch (e) { this.toolIcons = {}; }
  }

  // ---------------------------------------------------------------- HUD updates
  onJobStart(spec, level) {
    this.hud.classList.add('on');
    const j = spec.job;
    this.el.jiName.textContent = (spec.kind === 'job' ? 'JOB ' + j.id + ' · ' : spec.kind === 'daily' ? 'DAILY · ' : 'OVERTIME · ') + j.name + (spec.modifier ? '  ·  ' + spec.modifier.name : '');
    this.objKey = '';
    this.updateHotbar();
    this.boltCollected(-1, [false, false, false]);
    this.updateTowerChip();
    this.updateCash();
    this.el.death.classList.remove('on');
    this.el.paint.innerHTML = '';
    this.el.timer.classList.remove('on');
    this.hideHint();
  }
  updateTowerChip() {
    const f = ctx.save.data.floors;
    this.el.tcN.textContent = f + '/' + TOWER_GOAL;
    this.el.tcBar.style.width = (f / TOWER_GOAL) * 100 + '%';
  }
  updateCash() { this.el.cash.textContent = fmt(ctx.save.data.cash); }

  updateHotbar() {
    const pl = ctx.player;
    const slots = this.el.hbSlots;
    slots.innerHTML = '';
    pl.tools.forEach((t, i) => {
      const sel = i === pl.toolIdx;
      const s = el('div', 'slot' + (sel ? ' sel' : ''));
      const icon = this.toolIcons[t.id];
      s.innerHTML = `<div class="slot-in">${icon ? `<img src="${icon}">` : ''}<span class="key">${i + 1}</span>${t.charges !== null ? `<span class="cnt${t.charges <= 0 ? ' empty' : ''}">${t.charges}</span>` : ''}</div>`;
      slots.appendChild(s);
    });
    const t = pl.tool;
    this.el.hbName.textContent = t ? TOOLS[t.id].name : '';
    if (ctx.mobile) {
      const f = document.getElementById('tFire');
      const label = t ? TOOLS[t.id].action : 'USE';
      if (f && f.textContent !== label) f.textContent = label;
    }
    this.updateActions();
  }
  updateActions() {
    const pl = ctx.player;
    const t = pl.tool;
    if (ctx.mobile) { this.el.actions.innerHTML = ''; return; }
    let html = '';
    if (pl.holding) {
      html += `<div class="act"><span>NAIL IT</span>${SVG.lmb}</div><div class="act"><span>DROP</span><kbd>E</kbd></div><div class="act"><span>THROW</span><kbd>Q</kbd></div><div class="act"><span>ROTATE</span><kbd>R</kbd></div>`;
      if (t && t.id !== 'nailgun') html = `<div class="act"><span>${TOOLS[t.id].action}</span>${SVG.lmb}</div><div class="act"><span>DROP</span><kbd>E</kbd></div><div class="act"><span>THROW</span><kbd>Q</kbd></div><div class="act"><span>ROTATE</span><kbd>R</kbd></div>`;
    } else if (t) html += `<div class="act"><span>${TOOLS[t.id].action}</span>${SVG.lmb}</div><div class="act"><span>GRAB</span><kbd>E</kbd></div>`;
    if (this.actionsHtml !== html) { this.el.actions.innerHTML = html; this.actionsHtml = html; }
  }
  toolToast(id, c) {
    this.toast(`<b>${TOOLS[id].name}</b>${c != null ? ' x' + c : ''} picked up!`, 'tool', this.toolIcons[id]);
    const L = ctx.level;
    const o = L && L.currentObjective();
    if (id === 'balloon') this.hint(OBJ_HINTS.balloon, 'balloon');
    if (id === 'grapple') this.hint(OBJ_HINTS.grapple, 'grapple');
    if (id === 'dynamite') this.hint(OBJ_HINTS.wall, 'dynamite');
    if (id === 'plunger') this.hint(OBJ_HINTS.drawbridge, 'plunger');
  }

  toast(html, kind = '', img = null) {
    const t = el('div', 'toast ' + kind, (img ? `<img src="${img}">` : '') + `<span>${html}</span>`);
    this.el.toasts.appendChild(t);
    requestAnimationFrame(() => t.classList.add('on'));
    setTimeout(() => { t.classList.remove('on'); setTimeout(() => t.remove(), 400); }, 2600);
    while (this.el.toasts.children.length > 3) this.el.toasts.firstChild.remove();
  }
  hint(text, key) {
    if (ctx.paused || (ctx.game && ctx.game.state !== 'play')) { this.pendingHint = [text, key]; return; }
    const k = key || text;
    const seen = ctx.save.data.hintsSeen || (ctx.save.data.hintsSeen = {});
    if ((seen[k] || 0) >= 2) return;
    seen[k] = (seen[k] || 0) + 1;
    this.placeHint();
    this.el.hint.innerHTML = text.replace(/\[([A-Z0-9]+)\]/g, (_, k) => `<kbd>${ctx.mobile ? MOBILE_KEYS[k] || (/^\d$/.test(k) ? 'TOOL' : k) : k}</kbd>`);
    this.el.hint.classList.add('on');
    if (ctx.mobile) document.documentElement.style.setProperty('--hinth', this.el.hint.offsetHeight + 'px');
    clearTimeout(this.hintTimer);
    this.hintTimer = setTimeout(() => this.hideHint(), 7000);
  }
  hideHint() { this.el.hint.classList.remove('on'); document.documentElement.style.setProperty('--hinth', '0px'); }

  damageFlash(a, death) {
    const d = this.el.dmg;
    d.style.transition = 'none';
    d.style.opacity = Math.min(1, 0.35 + a * 0.6);
    requestAnimationFrame(() => { d.style.transition = 'opacity .8s ease-out'; d.style.opacity = death ? 0.85 : 0; });
    clearTimeout(this.dmgT);
    if (death) this.dmgT = setTimeout(() => { d.style.transition = 'opacity 1.2s'; d.style.opacity = 0.25; }, 1300);
  }
  checkpointFlash() { this.toast('Checkpoint reached', 'cp'); }
  objectiveDone(o) {
    const ob = this.el.obj;
    this.el.objIcon.innerHTML = SVG.hexDone;
    ob.classList.add('done');
    this.objLock = 1.1;
  }
  boltCollected(i, arr) {
    this.el.jiBolts.innerHTML = arr.map((b) => (b ? SVG.bolt : SVG.boltEmpty)).join('');
    if (i >= 0) {
      this.el.jiBolts.classList.remove('pop');
      void this.el.jiBolts.offsetWidth;
      this.el.jiBolts.classList.add('pop');
      this.toast(`Golden bolt! <b>${arr.filter(Boolean).length}/3</b>`, 'bolt');
    }
  }
  cashTick(n) {
    this.updateCash();
    const c = $('#cashchip');
    c.classList.remove('pop'); void c.offsetWidth; c.classList.add('pop');
  }
  xpTick() {}
  rankUp(name) {
    this.eventBanner('PROMOTED!', 'You are now a ' + name, 'rank');
  }
  eventBanner(title, sub, kind = '') {
    const b = this.el.banner;
    b.className = kind;
    b.querySelector('.bn-title').textContent = title;
    b.querySelector('.bn-sub').textContent = sub || '';
    b.classList.remove('on');
    void b.offsetWidth;
    b.classList.add('on');
    clearTimeout(this.bannerT);
    this.bannerT = setTimeout(() => b.classList.remove('on'), 3200);
  }
  windArrow(ang, on) {
    const w = this.el.wind;
    w.classList.toggle('on', on);
    w.style.transform = `translateX(-50%) rotate(${(-ang * 180) / Math.PI - 90}deg)`;
  }
  timer(on, t = 0) {
    const tb = this.el.timer;
    tb.classList.toggle('on', on);
    if (on) { tb.textContent = '⏱ ' + Math.max(0, Math.ceil(t)); tb.classList.toggle('low', t < 10); }
  }
  stamp(text, color) {
    const s = this.el.stamp;
    s.textContent = text;
    s.style.color = color;
    s.style.borderColor = color;
    s.classList.remove('on'); void s.offsetWidth; s.classList.add('on');
    setTimeout(() => s.classList.remove('on'), 1800);
  }
  paintSplat(color) {
    const p = this.el.paint;
    p.innerHTML = '';
    for (let i = 0; i < 7; i++) {
      const b = el('div', 'blob');
      const s = 120 + Math.random() * 260;
      b.style.cssText = `width:${s}px;height:${s * (0.7 + Math.random() * 0.5)}px;left:${Math.random() * 80 + 5}%;top:${Math.random() * 70 + 5}%;background:${color};border-radius:${40 + Math.random() * 20}% ${50 + Math.random() * 20}% ${40 + Math.random() * 30}% ${55 + Math.random() * 20}%;`;
      p.appendChild(b);
    }
    p.classList.remove('fade');
    p.classList.add('on');
    setTimeout(() => p.classList.add('fade'), 2600);
    setTimeout(() => { p.classList.remove('on', 'fade'); p.innerHTML = ''; }, 4400);
  }
  photoFlash() {
    const f = this.el.flash;
    f.classList.remove('on'); void f.offsetWidth; f.classList.add('on');
  }
  showPhoto(url) {
    const p = this.el.photo;
    const crew = ctx.crew.mates.map((m) => m.def.name).join(', ');
    p.innerHTML = `<div class="polaroid"><img src="${url}"><div class="cap">${crew ? 'Me & ' + crew : 'Selfie!'} · ${ctx.level ? titleCase(ctx.level.job.target) : ''}</div></div>`;
    p.classList.remove('on'); void p.offsetWidth; p.classList.add('on');
    clearTimeout(this.photoT);
    this.photoT = setTimeout(() => p.classList.remove('on'), 3600);
  }
  onDeath(cause, lives) {
    const lines = {
      fall: ['WHOOPS!', 'Gravity: 1, You: 0'], car: ['HONK HONK!', 'Look both ways next time'], zap: ['ZZZAP!', 'Electrifying performance'],
      boom: ['KA-BOOM!', 'That\'s one way to demolish'], ball: ['BONK!', 'Wrecking ball 1, You 0'], splat: ['SPLAT!', 'Hard landing'],
      piano: ['PLONK!', 'A piano. Of course.'],
    };
    const [t, s] = lines[cause] || ['OUCH!', 'Walk it off'];
    const d = this.el.death;
    d.querySelector('.death-title').textContent = t;
    d.querySelector('.death-sub').textContent = lives > 0 ? `${s} · ${lives} hard hat${lives === 1 ? '' : 's'} left` : s;
    d.classList.add('on');
    this.hideHint();
  }
  onRespawn() {
    this.el.death.classList.remove('on');
    this.el.dmg.style.opacity = 0;
  }

  popup(text, worldPos, cls = '') {
    const e = el('div', 'popup ' + cls, text);
    this.popLayer.appendChild(e);
    this.popups.push({ e, p: worldPos.clone(), t: 0 });
    if (this.popups.length > 14) { const o = this.popups.shift(); o.e.remove(); }
  }

  update(dt) {
    const pl = ctx.player;
    const L = ctx.level;
    if (!pl || !L) return;
    // crosshair / prompt
    let prompt = '';
    let hov = 'none';
    const h = pl.hover;
    if (pl.alive) {
      if (pl.holding) { hov = 'hold'; }
      else if (L.nearClock && L.currentObjective() && L.currentObjective().punch) { prompt = `<kbd>${ctx.mobile ? 'GRAB' : 'E'}</kbd> Clock out`; hov = 'use'; }
      else if (h) {
        const key = ctx.mobile ? 'GRAB' : 'E';
        if (h.kind === 'grab') { prompt = `<kbd>${key}</kbd> Grab ${nameOf(h.obj)}`; hov = 'grab'; }
        else if (h.kind === 'nailed') { prompt = `<span class="muted">Nailed down</span>`; hov = 'nailed'; }
        else if (h.kind === 'lever') { prompt = `<kbd>${key}</kbd> Pull lever`; hov = 'use'; }
        else if (h.kind === 'crew') { prompt = `<kbd>${key}</kbd> High-five ${h.obj.crew.name}`; hov = 'crew'; }
      }
    }
    if (prompt !== this.lastPrompt) { this.el.prompt.innerHTML = prompt; this.el.prompt.classList.toggle('on', !!prompt); this.lastPrompt = prompt; }
    if (hov !== this.lastHov) { this.el.cross.className = hov; this.lastHov = hov; }
    this.updateActions();
    if (this.pendingHint && !ctx.paused && ctx.game.state === 'play') { const [t, k] = this.pendingHint; this.pendingHint = null; this.hint(t, k); }
    // objective
    this.objLock = Math.max(0, (this.objLock || 0) - dt);
    const o = L.currentObjective();
    const key = o ? o.text + o.index : 'none';
    if (this.objLock <= 0 && key !== this.objKey) {
      this.objKey = key;
      const ob = this.el.obj;
      ob.classList.remove('done', 'in');
      this.el.objIcon.innerHTML = SVG.hex;
      this.el.objText.textContent = o ? o.text : 'Shift complete!';
      const total = L.objectives.length;
      this.el.objSub.textContent = o ? `Task ${Math.min(total, o.index + 1)} of ${total}` : '';
      void ob.offsetWidth;
      ob.classList.add('in');
      this.updateObjBottom();
      if (o) {
        const segType = o.hint || guessSeg(o.text);
        if (segType && OBJ_HINTS[segType]) this.hint(OBJ_HINTS[segType], 'obj_' + segType);
        else if (o.punch) this.hint('Walk up to the punch clock and press [E] to finish the job!', 'punch');
      }
    }
    // job time
    const run = ctx.game.run;
    if (run) {
      const par = L.job.par;
      this.el.jiTime.textContent = fmtTime(run.time);
      this.el.jiTime.classList.toggle('over', run.time > par);
    }
    // health & lives
    this.health += (pl.health - this.health) * Math.min(1, dt * 8);
    if (this.el.hpRect) {
      const k = Math.max(0, this.health) / 100;
      this.el.hpRect.setAttribute('y', 96 * (1 - k));
    }
    const lives = Math.max(0, pl.lives);
    const max = ctx.game.maxLives();
    const lk = lives + '/' + max;
    if (lk !== this.livesKey) {
      this.livesKey = lk;
      let s = '';
      for (let i = 0; i < max; i++) s += `<span class="life${i < lives ? '' : ' lost'}">${i < lives ? SVG.hat : SVG.hatEmpty}</span>`;
      this.el.lives.innerHTML = s;
    }
    this.el.vig.style.opacity = pl.alive ? Math.max(0, (45 - pl.health) / 45) * 0.8 : 0;
    // popups
    const cam = ctx.camera;
    for (let i = this.popups.length - 1; i >= 0; i--) {
      const p = this.popups[i];
      p.t += dt;
      const v = p.p.clone().add(new THREE.Vector3(0, p.t * 0.9, 0)).project(cam);
      if (v.z > 1 || p.t > 1.3) {
        if (p.t > 1.3) { p.e.remove(); this.popups.splice(i, 1); continue; }
        p.e.style.opacity = 0;
        continue;
      }
      const k = p.t / 1.3;
      p.e.style.opacity = k < 0.7 ? 1 : 1 - (k - 0.7) / 0.3;
      const sc = p.t < 0.12 ? 0.6 + p.t / 0.12 * 0.6 : 1.2 - Math.min(0.2, (p.t - 0.12) * 1.5);
      p.e.style.transform = `translate(${(v.x * 0.5 + 0.5) * innerWidth}px, ${(-v.y * 0.5 + 0.5) * innerHeight}px) translate(-50%,-50%) scale(${sc})`;
    }
  }

  // ---------------------------------------------------------------- loading
  setLoading(p, text) {
    const l = this.loadingEl;
    if (!l) return;
    $('.ld-bar i', l).style.width = Math.round(p * 100) + '%';
    if (text) $('.ld-text', l).textContent = text;
  }
  hideLoading() {
    const l = this.loadingEl;
    l.classList.add('off');
    setTimeout(() => (l.style.display = 'none'), 600);
  }
  loadingFlash(on) {
    let f = $('#jobload');
    if (!f) { f = el('div', '', '<div class="jl-in"><div class="spinner"></div><span>Heading to the job site...</span></div>'); f.id = 'jobload'; this.root.appendChild(f); }
    f.classList.toggle('on', on);
  }

  // ---------------------------------------------------------------- menus
  hideMenus() {
    this.menus.innerHTML = '';
    this.menus.scrollTop = 0;
    this.menus.className = '';
    this.screen = null;
    if (this.preview) { this.preview.stop(); this.preview = null; }
  }
  open(name, html, cls = '') {
    this.hideMenus();
    this.menus.onclick = null;
    this.screen = name;
    this.menus.className = 'on ' + cls;
    this.menus.innerHTML = html;
    this.menus.querySelectorAll('button').forEach((b) => b.addEventListener('mouseenter', () => ctx.audio.play('hover', 0.5)));
    this.menus.scrollTop = 0;
    this.fitMenu();
    requestAnimationFrame(() => this.fitMenu());
    this.menus.querySelectorAll('img').forEach((im) => { if (!im.complete) im.addEventListener('load', () => this.fitMenu(), { once: true }); });
    return this.menus;
  }
  bind(sel, fn) {
    this.menus.querySelectorAll(sel).forEach((b) => b.addEventListener('click', (e) => { ctx.audio.play('click'); fn(e, b); }));
  }

  // click-to-play prompt (needed for pointer lock & audio)
  resumePrompt(newJob = false) {
    const g = ctx.game;
    const spec = g.spec;
    const j = spec.job;
    const mod = spec.modifier ? `<div class="rp-mod">${spec.modifier.name}: ${spec.modifier.desc}</div>` : '';
    const html = `
      <div class="rp">
        <div class="tag tag-blue rp-title">${spec.kind === 'job' ? 'JOB ' + j.id : spec.kind === 'daily' ? 'DAILY CONTRACT' : 'OVERTIME'}</div>
        <div class="tag tag-yellow rp-name">${j.name}</div>
        <div class="rp-goal">${SVG.hex}<span>${reachText(j.target)}</span></div>
        ${mod}
        <button class="btn btn-green btn-big" id="rpGo">${ctx.mobile ? 'TAP TO START' : 'CLICK TO START SHIFT'}</button>
        ${ctx.mobile ? '' : `<div class="rp-keys"><span><kbd>WASD</kbd> Move</span><span><kbd>SPACE</kbd> Jump</span><span><kbd>E</kbd> Grab</span><span>${SVG.lmb} Use tool</span><span><kbd>1-7</kbd> Tools</span><span><kbd>C</kbd> Photo</span><span><kbd>ESC</kbd> Menu</span></div>`}
      </div>`;
    this.open('resume', html, 'clear');
    let started = false;
    const go = () => { if (started) return; started = true; ctx.main.play(); };
    this.bind('#rpGo', go);
    // a click anywhere starts the shift
    this.menus.onclick = () => { if (this.screen === 'resume') go(); };
  }

  pauseMenu() {
    const s = ctx.save.data;
    const r = rankFromXp(s.xp);
    const x0 = xpForRank(r), x1 = xpForRank(r + 1);
    const html = `
      <div class="panel pause">
        <div class="tag tag-blue big">PAUSED</div>
        <div class="pz-stats">
          <div class="pz-rank"><span>${rankName(r)}</span><div class="bar"><i style="width:${((s.xp - x0) / (x1 - x0)) * 100}%"></i></div></div>
          <div class="pz-cash">${SVG.cash}<b>${fmt(s.cash)}</b></div>
          <div class="pz-tower">${SVG.tower}<b>${s.floors}/${TOWER_GOAL}</b> floors</div>
        </div>
        <div class="pz-btns">
          <button class="btn btn-green btn-big" data-a="resume">RESUME</button>
          <button class="btn btn-yellow" data-a="jobs">JOB BOARD</button>
          <button class="btn btn-blue" data-a="locker">LOCKER ROOM</button>
          <button class="btn btn-blue" data-a="crew">MY CREW</button>
          <button class="btn btn-blue" data-a="shop">UPGRADES</button>
          <button class="btn btn-blue" data-a="tower">HAVOC TOWER</button>
          <div class="pz-row">
            <button class="btn btn-grey" data-a="restart">RESTART JOB</button>
            <button class="btn btn-grey" data-a="settings">SETTINGS</button>
          </div>
        </div>
      </div>`;
    this.open('pause', html);
    this.bind('[data-a]', (e, b) => this.menuAction(b.dataset.a));
  }
  menuAction(a) {
    const g = ctx.game;
    if (a === 'resume') this.resumePrompt();
    else if (a === 'jobs') this.jobBoard();
    else if (a === 'locker') this.locker();
    else if (a === 'crew') this.crewScreen();
    else if (a === 'shop') this.shop();
    else if (a === 'tower') this.towerScreen();
    else if (a === 'settings') this.settings();
    else if (a === 'restart') { g.playSpec(g.spec); }
    else if (a === 'back') { if (g.state === 'results') this.showResults(g.lastResult, true); else this.pauseMenu(); }
  }
  backBtn() { return '<button class="btn btn-red" data-a="back">BACK</button>'; }

  // ---------------------------------------------------------------- job board
  jobBoard(tab) {
    const g = ctx.game;
    const s = ctx.save.data;
    if (tab === undefined) tab = JOBS.find((j) => j.id === (g.nextJobId() || 24)).district;
    const tabs = DISTRICTS.map((d, i) => `<button class="tab${tab === i ? ' on' : ''}" data-tab="${i}" style="--c:${d.color}">${d.name}</button>`).join('') +
      `<button class="tab${tab === 'ot' ? ' on' : ''}" data-tab="ot" style="--c:#ff5fa8">Overtime & Daily</button>`;
    let body = '';
    if (tab === 'ot') {
      const ot = g.overtimeUnlocked();
      const daily = s.daily.day === todayKey() && s.daily.done;
      const ds = g.dailySpec();
      body = `<div class="jobgrid">
        <div class="jobcard special${ot ? '' : ' locked'}" data-ot="1">
          <div class="jc-n">∞</div><div class="jc-name">Overtime Shift ${s.overtime.level + 1}</div>
          <div class="jc-t">Endless random jobs that get harder. Every shift adds <b>+1 floor</b> to your tower!</div>
          ${ot ? '<div class="jc-go">PLAY</div>' : `<div class="jc-lock">${SVG.lock} Finish Job 6 to unlock</div>`}
        </div>
        <div class="jobcard special daily${daily ? ' done' : ''}" data-daily="1">
          <div class="jc-n">★</div><div class="jc-name">Daily Contract</div>
          <div class="jc-t">${ds.modifier.name} · Double pay and <b>+2 floors</b> once per day. Streak: <b>${s.daily.streak}</b></div>
          <div class="jc-go">${daily ? 'DONE TODAY (replay)' : 'PLAY'}</div>
        </div></div>`;
    } else {
      body = '<div class="jobgrid">' + JOBS.filter((j) => j.district === tab).map((j) => {
        const rec = s.jobs[j.id];
        const un = g.jobUnlocked(j.id);
        const stars = [0, 1, 2].map((i) => (rec && rec.stars[i] ? SVG.star : SVG.starEmpty)).join('');
        const bolts = [0, 1, 2].map((i) => (rec && rec.bolts[i] ? SVG.bolt : SVG.boltEmpty)).join('');
        return `<div class="jobcard${un ? '' : ' locked'}${rec && rec.done ? ' done' : ''}" data-job="${j.id}">
          <div class="jc-n">${j.id}</div><div class="jc-name">${j.name}</div>
          <div class="jc-t">${reachText(j.target)}</div>
          <div class="jc-stars">${stars}</div><div class="jc-bolts">${bolts}</div>
          ${un ? `<div class="jc-best">${rec && rec.best ? 'Best ' + fmtTime(rec.best) : 'Par ' + fmtTime(j.par)}</div>` : `<div class="jc-lock">${SVG.lock}</div>`}
        </div>`;
      }).join('') + '</div>';
    }
    const html = `<div class="panel board">
      <div class="board-head"><div class="tag tag-yellow big">JOB BOARD</div><div class="board-info">Stars and golden bolts add <b>floors</b> to your Havoc Tower</div></div>
      <div class="tabs">${tabs}</div>${body}
      <div class="foot">${this.backBtn()}</div></div>`;
    this.open('jobs', html);
    this.bind('[data-tab]', (e, b) => this.jobBoard(b.dataset.tab === 'ot' ? 'ot' : +b.dataset.tab));
    this.bind('[data-job]', (e, b) => {
      const id = +b.dataset.job;
      if (!g.jobUnlocked(id)) { ctx.audio.play('nope'); return; }
      g.playSpec(g.jobSpec(id), true);
    });
    this.bind('[data-ot]', () => { if (g.overtimeUnlocked()) g.playSpec(g.overtimeSpec(s.overtime.level), true); else ctx.audio.play('nope'); });
    this.bind('[data-daily]', () => g.playSpec(g.dailySpec(), true));
    this.bind('[data-a]', (e, b) => this.menuAction(b.dataset.a));
  }

  // ---------------------------------------------------------------- locker room
  locker(tab = 'hat') {
    const s = ctx.save;
    if (!this.draftLook || this.screen !== 'locker') this.draftLook = { ...s.data.look };
    const look = this.draftLook;
    const tabs = [['body', 'BODY'], ['hat', 'HAT'], ['eyes', 'EYES'], ['stache', 'MOUTH'], ['outfit', 'VEST'], ['skin', 'SKIN'], ['hair', 'HAIR']];
    let items;
    if (tab === 'hair') items = HAIR_COLORS.map((c, i) => [c, 'Hair ' + (i + 1), 0]);
    else items = COSMETICS[tab];
    const cur = look[tab];
    const grid = items.map(([id, name, price, floor]) => {
      const owned = tab === 'hair' || s.isUnlocked(tab, id);
      const lockedByFloor = price === null;
      const isColor = tab === 'skin' || tab === 'hair';
      const thumb = isColor ? `<div class="swatch" style="background:${id}"></div>` : `<div class="iname">${name}</div>`;
      let tag = '';
      if (!owned) tag = lockedByFloor ? `<div class="lock">${SVG.lock}<span>Floor ${floor}</span></div>` : `<div class="price">${SVG.cash}${fmt(price)}</div>`;
      return `<div class="item${cur === id ? ' sel' : ''}${owned ? '' : ' locked'}" data-id="${id}">${thumb}${tag}</div>`;
    }).join('');
    const html = `<div class="locker">
      <div class="bp">
        <div class="bp-tabs">${tabs.map(([k, n]) => `<button class="bp-tab${tab === k ? ' on' : ''}" data-tab="${k}">${n}</button>`).join('')}</div>
        <div class="bp-grid">${grid}</div>
        <div class="bp-foot"><div class="bp-cash">${SVG.cash}<b>${fmt(s.data.cash)}</b></div><button class="btn btn-red" data-a="back">BACK</button><button class="btn btn-green" id="apply">APPLY</button></div>
      </div>
      <div class="lk-stage"><div class="lk-lockers"></div><canvas id="lkCanvas"></canvas><div class="lk-name tag tag-yellow">YOU</div></div>
    </div>`;
    this.open('locker', html, 'locker-bg');
    this.startPreview($('#lkCanvas'), look);
    this.bind('[data-tab]', (e, b) => this.locker(b.dataset.tab));
    this.bind('.item', (e, b) => {
      const id = b.dataset.id;
      const it = items.find((x) => x[0] === id);
      const owned = tab === 'hair' || s.isUnlocked(tab, id);
      if (!owned) {
        if (it[2] === null) { ctx.audio.play('nope'); this.toastMenu(`Unlocks at Havoc Tower floor ${it[3]}`); return; }
        if (s.data.cash < it[2]) { ctx.audio.play('nope'); this.toastMenu('Not enough cash! Finish more jobs.'); return; }
        s.data.cash -= it[2];
        s.unlock(tab, id);
        s.save();
        ctx.audio.play('coin');
        this.toastMenu(`Bought ${it[1]}!`);
      }
      look[tab] = id;
      this.locker(tab);
    });
    this.bind('#apply', () => {
      s.data.look = { ...look };
      s.save(true);
      ctx.player.look = s.data.look;
      ctx.player.vm.setLook(s.data.look);
      ctx.audio.play('powerup');
      this.toastMenu('Looking sharp!');
    });
    this.bind('[data-a]', (e, b) => { this.draftLook = null; this.menuAction(b.dataset.a); });
  }
  toastMenu(t) {
    let m = $('#menutoast');
    if (!m) { m = el('div'); m.id = 'menutoast'; this.root.appendChild(m); }
    m.textContent = t;
    m.classList.remove('on'); void m.offsetWidth; m.classList.add('on');
  }
  startPreview(canvas, look, mode = 'full') {
    if (this.preview) this.preview.stop();
    this.preview = new Preview(canvas, look, mode);
  }

  // ---------------------------------------------------------------- crew
  crewScreen() {
    const s = ctx.save;
    const d = s.data;
    const cards = CREW.map((c) => {
      const owned = d.crewOwned.includes(c.id);
      const active = d.crewActive.includes(c.id);
      const lockedM = !owned && c.milestone && d.floors < c.milestone && (c.cost === null || c.milestone);
      const img = renderPortrait('crew_' + c.id, c.look);
      let btn;
      if (owned) btn = `<button class="btn ${active ? 'btn-green' : 'btn-blue'} sm" data-toggle="${c.id}">${active ? 'ON THE CREW' : 'BENCHED'}</button>`;
      else if (c.milestone) btn = `<div class="cc-lock">${SVG.lock} Tower floor ${c.milestone}</div>`;
      else btn = `<button class="btn btn-yellow sm" data-hire="${c.id}">HIRE ${SVG.cash}${fmt(c.cost)}</button>`;
      return `<div class="crewcard${owned ? '' : ' notowned'}${active ? ' active' : ''}"><img src="${img}"><div class="cc-name">${c.name}</div><div class="cc-perk">${c.perk}</div>${btn}</div>`;
    }).join('');
    const html = `<div class="panel crew">
      <div class="board-head"><div class="tag tag-yellow big">MY CREW</div><div class="board-info">Up to <b>3</b> crew mates join every job. Their perks stack!</div></div>
      <div class="crewgrid">${cards}</div>
      <div class="foot"><div class="bp-cash">${SVG.cash}<b>${fmt(d.cash)}</b></div>${this.backBtn()}</div></div>`;
    this.open('crew', html);
    this.bind('[data-hire]', (e, b) => {
      const c = CREW.find((x) => x.id === b.dataset.hire);
      if (d.cash < c.cost) { ctx.audio.play('nope'); this.toastMenu('Not enough cash!'); return; }
      d.cash -= c.cost;
      d.crewOwned.push(c.id);
      if (d.crewActive.length < 3) d.crewActive.push(c.id);
      s.save(true);
      ctx.audio.play('cheer');
      this.toastMenu(`${c.name} joined the crew! (applies next job)`);
      this.crewScreen();
    });
    this.bind('[data-toggle]', (e, b) => {
      const id = b.dataset.toggle;
      const i = d.crewActive.indexOf(id);
      if (i >= 0) d.crewActive.splice(i, 1);
      else {
        if (d.crewActive.length >= 3) d.crewActive.shift();
        d.crewActive.push(id);
      }
      s.save(true);
      this.toastMenu('Crew changes apply next job');
      this.crewScreen();
    });
    this.bind('[data-a]', (e, b) => this.menuAction(b.dataset.a));
  }

  // ---------------------------------------------------------------- upgrades
  shop() {
    const s = ctx.save;
    const d = s.data;
    const rows = UPGRADES.map((u) => {
      const own = d.upgrades[u.id];
      return `<div class="uprow${own ? ' own' : ''}"><div class="up-name">${u.name}</div><div class="up-desc">${u.desc}</div>
        ${own ? '<div class="up-own">OWNED</div>' : `<button class="btn btn-yellow sm" data-buy="${u.id}">${SVG.cash}${fmt(u.cost)}</button>`}</div>`;
    }).join('');
    const html = `<div class="panel shop">
      <div class="board-head"><div class="tag tag-yellow big">UPGRADES</div><div class="board-info">Permanent gear upgrades for every job</div></div>
      <div class="uplist">${rows}</div>
      <div class="foot"><div class="bp-cash">${SVG.cash}<b>${fmt(d.cash)}</b></div>${this.backBtn()}</div></div>`;
    this.open('shop', html);
    this.bind('[data-buy]', (e, b) => {
      const u = UPGRADES.find((x) => x.id === b.dataset.buy);
      if (d.cash < u.cost) { ctx.audio.play('nope'); this.toastMenu('Not enough cash!'); return; }
      d.cash -= u.cost;
      d.upgrades[u.id] = true;
      s.save(true);
      ctx.audio.play('powerup');
      this.toastMenu(u.name + ' installed!');
      this.shop();
    });
    this.bind('[data-a]', (e, b) => this.menuAction(b.dataset.a));
  }

  // ---------------------------------------------------------------- tower
  towerScreen() {
    const d = ctx.save.data;
    const f = d.floors;
    const next = MILESTONES.find((m) => m.floor > f);
    const ms = MILESTONES.map((m) => `<div class="ms${f >= m.floor ? ' got' : ''}" style="bottom:${(m.floor / TOWER_GOAL) * 100}%"><span class="ms-f">${m.floor}</span><span class="ms-l">${m.label}</span></div>`).join('');
    const html = `<div class="panel towerp">
      <div class="board-head"><div class="tag tag-yellow big">HAVOC TOWER</div><div class="board-info">Build the tallest tower in the city! Every star and golden bolt adds a floor.</div></div>
      <div class="tw-wrap">
        <div class="tw-col"><div class="tw-build" style="height:${(f / TOWER_GOAL) * 100}%"><div class="tw-crane"></div></div>${ms}</div>
        <div class="tw-info">
          <div class="tw-big">${f}<span>/${TOWER_GOAL}</span></div><div class="tw-lbl">FLOORS BUILT</div>
          ${next ? `<div class="tw-next">Next reward at floor <b>${next.floor}</b>:<br><span>${next.label}</span><div class="bar"><i style="width:${(f / next.floor) * 100}%"></i></div></div>` : '<div class="tw-next"><b>TOWER COMPLETE!</b><br>You are a legend of the skyline.</div>'}
          <div class="tw-stats">
            <div><b>${d.stats.jobs}</b> jobs done</div><div><b>${d.stats.nails}</b> nails fired</div><div><b>${d.stats.deaths}</b> unfortunate accidents</div>
            <div><b>${d.stats.bolts}</b> golden bolts</div><div><b>${d.stats.explosions || 0}</b> explosions</div><div><b>${d.photos || 0}</b> photos taken</div>
          </div>
        </div>
      </div>
      <div class="foot">${this.backBtn()}</div></div>`;
    this.open('tower', html);
    this.bind('[data-a]', (e, b) => this.menuAction(b.dataset.a));
  }

  // ---------------------------------------------------------------- settings
  settings() {
    const st = ctx.save.data.settings;
    const html = `<div class="panel settings">
      <div class="tag tag-blue big">SETTINGS</div>
      <label>Mouse sensitivity <input type="range" min="0.2" max="2.5" step="0.05" value="${st.sens}" data-s="sens"></label>
      <label>Field of view <input type="range" min="60" max="100" step="1" value="${st.fov}" data-s="fov"></label>
      <label>Volume <input type="range" min="0" max="1" step="0.05" value="${st.volume}" data-s="volume"></label>
      <label class="chk"><input type="checkbox" ${st.music ? 'checked' : ''} data-s="music"> Music</label>
      <label class="chk"><input type="checkbox" ${st.invertY ? 'checked' : ''} data-s="invertY"> Invert mouse Y</label>
      <label>Graphics <select data-s="quality">${['auto', 'low', 'medium', 'high'].map((q) => `<option ${st.quality === q ? 'selected' : ''}>${q}</option>`).join('')}</select></label>
      <div class="foot">${this.backBtn()}</div></div>`;
    this.open('settings', html);
    this.menus.querySelectorAll('[data-s]').forEach((i) => i.addEventListener('input', () => {
      const k = i.dataset.s;
      st[k] = i.type === 'checkbox' ? i.checked : i.tagName === 'SELECT' ? i.value : +i.value;
      ctx.main.applySettings();
      ctx.save.save();
    }));
    this.bind('[data-a]', (e, b) => this.menuAction(b.dataset.a));
  }

  // ---------------------------------------------------------------- results
  showResults(r, instant = false) {
    const d = ctx.save.data;
    const g = ctx.game;
    const nextId = g.nextJobId();
    const items = r.items.map((it, i) => `<div class="rs-item" style="--d:${0.6 + i * 0.18}s"><span>${it.label}</span><b class="${it.v < 0 ? 'neg' : ''}">${it.v < 0 ? '-' : '+'}${fmt(Math.abs(it.v))}</b></div>`).join('');
    const starLbl = ['Job done', 'Under par ' + fmtTime(r.job.par), 'No accidents'];
    const stars = r.stars.map((s, i) => `<div class="rs-star${s ? ' on' : ''}" style="--d:${0.3 + i * 0.35}s">${s ? SVG.star : SVG.starEmpty}<span>${starLbl[i]}</span></div>`).join('');
    const bolts = r.bolts.map((b) => (b ? SVG.bolt : SVG.boltEmpty)).join('');
    const rank = rankFromXp(d.xp);
    const x0 = xpForRank(rank), x1 = xpForRank(rank + 1);
    const nextM = MILESTONES.find((m) => m.floor > r.floorsAfter);
    const unlocked = r.newMilestones.map((m) => `<div class="rs-unlock">${SVG.lock.replace('#ffd23f', '#4cd964')} <b>UNLOCKED:</b> ${m.label}</div>`).join('');
    const polaroid = this.lastShot ? `<div class="polaroid rs-pol"><img src="${this.lastShot}"><div class="cap">The crew at ${titleCase(r.job.target)}</div></div>` : '';
    const html = `<div class="results${instant ? ' instant' : ''}">
      <div class="tag tag-blue big rs-title">SHIFT COMPLETE!</div>
      <div class="tag tag-yellow rs-job">${r.job.name}</div>
      <div class="rs-cols">
        <div class="rs-left panel">
          <div class="rs-stars">${stars}</div>
          <div class="rs-meta"><span>Time <b>${fmtTime(r.time)}</b></span><span>Bolts ${bolts}</span><span>Accidents <b>${r.deaths}</b></span></div>
          <div class="rs-items">${items}</div>
          <div class="rs-total"><span>PAYCHECK</span><b id="rsPay">$0</b></div>
          <div class="rs-xp"><span>${rankName(rank)}</span><div class="bar"><i style="width:${((d.xp - x0) / (x1 - x0)) * 100}%"></i></div><em>+${r.xp} XP</em></div>
        </div>
        <div class="rs-right panel">
          <div class="rs-tw-head">${SVG.tower} HAVOC TOWER</div>
          <div class="rs-tower"><div class="rs-tw-col"><div class="rs-tw-fill" style="--from:${(r.floorsBefore / TOWER_GOAL) * 100}%;--to:${(r.floorsAfter / TOWER_GOAL) * 100}%"></div></div>
            <div class="rs-tw-num"><b id="rsFloors">${r.floorsBefore}</b><span>/${TOWER_GOAL} floors</span>${r.floors ? `<div class="rs-plus">+${r.floors} FLOOR${r.floors > 1 ? 'S' : ''}!</div>` : '<div class="rs-plus dim">Get new stars or bolts for more floors</div>'}</div></div>
          ${nextM ? `<div class="rs-next">Next: <b>${nextM.label}</b> at floor ${nextM.floor}<div class="bar"><i style="width:${(r.floorsAfter / nextM.floor) * 100}%"></i></div></div>` : ''}
          ${unlocked}
          ${polaroid}
        </div>
      </div>
      <div class="rs-btns">
        <button class="btn btn-yellow" id="rsDouble">${SVG.ad} 2X PAYCHECK</button>
        <button class="btn btn-green btn-big" id="rsNext">${r.spec.kind === 'overtime' ? 'NEXT OVERTIME SHIFT' : nextId ? 'NEXT JOB' : 'OVERTIME'} ➜</button>
        <button class="btn btn-grey" id="rsReplay">REPLAY</button>
        <button class="btn btn-blue" id="rsMenu">MENU</button>
      </div></div>`;
    this.open('results', html, 'results-bg');
    // count-ups
    const payEl = $('#rsPay');
    const fl = $('#rsFloors');
    const t0 = performance.now();
    const dur = instant ? 1 : 1600;
    const tick = () => {
      if (this.screen !== 'results') return;
      const k = Math.min(1, (performance.now() - t0 - (instant ? 0 : 700)) / dur);
      if (k > 0) {
        payEl.textContent = fmt(r.pay * k);
        fl.textContent = Math.round(r.floorsBefore + (r.floorsAfter - r.floorsBefore) * k);
        if (!instant && Math.random() < 0.5 && k < 1) ctx.audio.play('tick', 0.5);
      }
      if (k < 1) requestAnimationFrame(tick);
      else if (!instant && r.floors) ctx.audio.play('powerup');
    };
    tick();
    if (r.doubled) { $('#rsDouble').disabled = true; $('#rsDouble').innerHTML = 'PAYCHECK DOUBLED!'; }
    this.bind('#rsDouble', async (e, b) => {
      b.disabled = true;
      const ok = await g.doubleCash();
      if (ok) { b.innerHTML = 'PAYCHECK DOUBLED!'; payEl.textContent = fmt(r.pay * 2); ctx.audio.play('coin'); } else { b.disabled = false; this.toastMenu('No ad available right now'); }
    });
    this.bind('#rsNext', () => g.nextJob());
    this.bind('#rsReplay', () => g.playSpec(r.spec, true));
    this.bind('#rsMenu', () => this.jobBoard());
  }

  showFired() {
    const html = `<div class="fired">
      <div class="slip">
        <div class="slip-head">NOTICE OF TERMINATION</div>
        <div class="slip-big">YOU'RE FIRED!</div>
        <div class="slip-txt">Reason: ran out of hard hats. Again.</div>
        <div class="slip-stamp">FIRED</div>
      </div>
      <div class="fired-btns">
        <button class="btn btn-green btn-big" id="frAd">${SVG.ad} GET REHIRED (keep progress)</button>
        <button class="btn btn-yellow" id="frRetry">RESTART JOB</button>
        <button class="btn btn-blue" id="frMenu">JOB BOARD</button>
      </div></div>`;
    this.open('fired', html, 'fired-bg');
    this.bind('#frAd', async (e, b) => { b.disabled = true; const ok = await ctx.game.rehire(true); if (!ok) b.disabled = false; });
    this.bind('#frRetry', () => ctx.game.playSpec(ctx.game.spec, true));
    this.bind('#frMenu', () => this.jobBoard());
  }
}

function nameOf(o) {
  const n = { plank: 'plank', beam: 'steel beam', crate: 'crate', ladder: 'ladder', cone: 'cone', barrier: 'barrier', battery: 'battery', dynamite: 'dynamite', brick: 'brick' };
  return n[o.type] || 'it';
}
function guessSeg(t) {
  t = t.toLowerCase();
  if (t.includes('bridge')) return 'gap';
  if (t.includes('higher roof')) return 'climb';
  if (t.includes('boarded')) return 'boards';
  if (t.includes('brick wall')) return 'wall';
  if (t.includes('float')) return 'balloon';
  if (t.includes('grapple')) return 'grapple';
  if (t.includes('highway') || t.includes('traffic')) return 'traffic';
  if (t.includes('wrecking') || t.includes('girder')) return 'girder';
  if (t.includes('crane')) return 'crane';
  if (t.includes('battery') || t.includes('lift')) return 'lift';
  if (t.includes('lever') || t.includes('drawbridge')) return 'drawbridge';
  if (t.includes('spring') || t.includes('launch')) return 'spring';
  if (t.includes('plate') || t.includes('gate')) return 'plate';
  return null;
}

// 3D character preview for the locker room (separate small renderer)
class Preview {
  constructor(canvas, look, mode) {
    this.canvas = canvas;
    this.r = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
    this.r.toneMapping = THREE.NeutralToneMapping;
    this.r.shadowMap.enabled = true;
    const w = canvas.clientWidth || 400, h = canvas.clientHeight || 500;
    this.r.setPixelRatio(Math.min(2, devicePixelRatio));
    this.r.setSize(w, h, false);
    this.scene = new THREE.Scene();
    this.scene.add(new THREE.HemisphereLight('#e8f7ff', '#c9a27a', 1.6));
    const d = new THREE.DirectionalLight('#fff3df', 2.6);
    d.position.set(2, 4, 3);
    d.castShadow = true;
    this.scene.add(d);
    const floor = new THREE.Mesh(new THREE.CircleGeometry(1.2, 40), new THREE.ShadowMaterial({ opacity: 0.25 }));
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.scene.add(floor);
    this.cam = new THREE.PerspectiveCamera(30, w / h, 0.1, 50);
    this.cam.position.set(0, 0.95, 3.6);
    this.cam.lookAt(0, 0.68, 0);
    this.w = createWorker(look);
    this.w.anim.state = 'idle';
    this.scene.add(this.w.group);
    this.rot = -0.4;
    this.running = true;
    this.t = performance.now();
    let drag = false, lx = 0;
    canvas.addEventListener('pointerdown', (e) => { drag = true; lx = e.clientX; });
    addEventListener('pointerup', () => (drag = false));
    canvas.addEventListener('pointermove', (e) => { if (drag) { this.rot += (e.clientX - lx) * 0.01; lx = e.clientX; } });
    this.waveT = 0.3;
    const loop = () => {
      if (!this.running) return;
      const now = performance.now();
      const dt = Math.min(0.05, (now - this.t) / 1000);
      this.t = now;
      this.waveT -= dt;
      if (this.waveT < 0 && this.waveT > -1.6) this.w.anim.state = 'wave';
      else if (this.waveT <= -1.6) { this.w.anim.state = 'idle'; this.waveT = 6; }
      this.w.anim.update(dt);
      if (!drag) this.rot += dt * 0.25;
      this.w.group.rotation.y = this.rot;
      this.r.render(this.scene, this.cam);
      requestAnimationFrame(loop);
    };
    loop();
  }
  stop() {
    this.running = false;
    this.r.dispose();
    this.r.forceContextLoss && this.r.forceContextLoss();
  }
}
