// Random funny events that keep every shift unpredictable.
import * as THREE from 'three';
import { ctx, GROUP, groups } from '../engine/ctx.js';
import { PObj } from '../engine/physics.js';
import { propGeos, pigeonGeo, M } from '../models/props.js';
import { createWorker, SKIN_TONES, HAIR_COLORS } from '../models/characters.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const G_GHOST = groups(GROUP.SENSOR, 0); // raycasts can hit it, nothing collides with it

export const EVENT_DEFS = {
  pigeon: { title: 'PIGEON THIEF!', sub: 'Bonk the pigeon to get the hat back', weight: 3 },
  wind: { title: 'GUSTY WINDS!', sub: 'Hold onto your hard hat', weight: 2 },
  coffee: { title: 'COFFEE DELIVERY!', sub: 'Grab the coffee for a speed boost', weight: 2 },
  inspection: { title: 'SURPRISE INSPECTION!', sub: 'Finish the next task in time for a bonus', weight: 2 },
  piano: { title: 'LOOK OUT BELOW!', sub: 'Something is falling...', weight: 2 },
  boltrain: { title: 'BOLT SHOWER!', sub: 'Grab the falling bolts for cash', weight: 2 },
  disco: { title: 'DISCO LUNCH BREAK!', sub: 'Jump to dance for XP', weight: 1.5 },
  ufo: { title: 'UFO SIGHTING!', sub: 'Press C to snap a photo', weight: 1.2 },
  banana: { title: 'OOPS!', sub: 'Who left a banana peel here?', weight: 1.5 },
  paint: { title: 'PAINT BUCKET!', sub: 'Someone dropped the paint...', weight: 1 },
};

export class Events {
  constructor() {
    this.active = [];
    this.timer = 35;
    this.recent = [];
    this.count = 0;
  }
  reset(level) {
    for (const e of this.active) e.end && e.end(true);
    this.active = [];
    this.level = level;
    this.timer = 28 + Math.random() * 14;
    this.count = 0;
    this.recent = [];
  }
  update(dt) {
    const pl = ctx.player;
    for (let i = this.active.length - 1; i >= 0; i--) {
      const e = this.active[i];
      e.t += dt;
      if (e.update(dt) === true) {
        e.end && e.end(false);
        this.active.splice(i, 1);
      }
    }
    if (!pl || !pl.alive || !this.level || this.level.done) return;
    this.timer -= dt * (ctx.game.modifier && ctx.game.modifier.id === 'pigeons' ? 1.6 : 1);
    if (this.timer <= 0 && !this.active.length && pl.grounded) {
      this.timer = 48 + Math.random() * 35;
      this.trigger();
    }
  }
  trigger(id) {
    if (!id) {
      const pool = Object.keys(EVENT_DEFS).filter((k) => !this.recent.includes(k) && this.allowed(k));
      let tot = 0;
      for (const k of pool) tot += EVENT_DEFS[k].weight * (k === 'pigeon' && ctx.game.modifier?.id === 'pigeons' ? 4 : 1);
      let r = Math.random() * tot;
      id = pool[pool.length - 1];
      for (const k of pool) {
        r -= EVENT_DEFS[k].weight * (k === 'pigeon' && ctx.game.modifier?.id === 'pigeons' ? 4 : 1);
        if (r <= 0) { id = k; break; }
      }
    }
    if (!id) return;
    this.recent.push(id);
    if (this.recent.length > 4) this.recent.shift();
    const e = this['ev_' + id]();
    if (!e) return;
    e.id = id;
    e.t = 0;
    this.active.push(e);
    this.count++;
    ctx.game.stat('events');
    const d = EVENT_DEFS[id];
    ctx.ui.eventBanner(d.title, ctx.mobile ? d.sub.replace('Press C', 'Tap the camera') : d.sub);
    ctx.audio.play('whistle', 0.7);
  }
  allowed(k) {
    if (k === 'pigeon' || k === 'banana') return ctx.crew && ctx.crew.mates.length > 0;
    if (k === 'inspection') return !!this.level.currentObjective() && !this.level.currentObjective().punch;
    return true;
  }
  // a point on the player's roof, ahead of them
  spotNear(dist = 3, side = 0) {
    const pl = ctx.player;
    const fwd = V(-Math.sin(pl.yaw), 0, -Math.cos(pl.yaw));
    const right = V(Math.cos(pl.yaw), 0, -Math.sin(pl.yaw));
    const p = pl.pos.clone().addScaledVector(fwd, dist).addScaledVector(right, side);
    const hit = ctx.physics.raycast(p.clone().add(V(0, 3, 0)), V(0, -1, 0), 6, { predicate: (o) => !o || (o.type !== 'player' && !o.crew) });
    if (hit && Math.abs(hit.point.y - pl.pos.y) < 1.5) return hit.point;
    return pl.pos.clone();
  }

  // ------------------------------------------------------------------ PIGEON THIEF
  ev_pigeon() {
    const crew = ctx.crew.mates.filter((m) => m.state === 'follow' && m.w.hat);
    if (!crew.length) return null;
    const victim = pick(crew);
    const G = pigeonGeo();
    const g = new THREE.Group();
    const body = new THREE.Mesh(G.body, M.vc());
    const wl = new THREE.Mesh(G.wing, M.vc());
    const wr = new THREE.Mesh(G.wing, M.vc());
    wr.scale.x = -1;
    wl.position.set(0.06, 0.26, 0); wr.position.set(-0.06, 0.26, 0);
    g.add(body, wl, wr);
    g.scale.setScalar(2.2);
    body.castShadow = true;
    ctx.scene.add(g);
    const start = victim.pos.clone().add(V(30, 18, 10));
    g.position.copy(start);
    const o = new PObj({ type: 'pigeon', mesh: null });
    ctx.physics.createBody(o, start, null, [{ type: 'ball', r: 0.6 }], { kind: 'kinematic', groups: G_GHOST });
    const ev = { phase: 'in', g, o, victim, hat: null, hit: false };
    o.onToolHit = () => {
      if (ev.hit || ev.phase === 'out') return;
      ev.hit = true;
      ctx.audio.play('bonk');
      ctx.audio.play('coo');
      ctx.fx.burst(g.position.clone(), 'feather', 14);
      ctx.fx.burst(g.position.clone(), 'star', 6);
      if (ev.hat) this.returnHat(ev);
      ctx.ui.popup('BONK! +$60', g.position.clone());
      ctx.game.addCash(60, true);
      ctx.game.addXp(15, true);
      ev.phase = 'out';
      ev.outDir = V(Math.random() - 0.5, 0.8, Math.random() - 0.5).normalize();
    };
    ctx.audio.play('flap');
    ev.update = (dt) => {
      const t = ctx.time;
      const flap = Math.sin(t * 28) * 0.9;
      wl.rotation.z = flap; wr.rotation.z = -flap;
      const head = victim.g.position.clone().add(V(0, 1.75, 0));
      if (ev.phase === 'in') {
        const d = head.clone().sub(g.position);
        const l = d.length();
        g.position.addScaledVector(d.normalize(), Math.min(l, dt * 14));
        g.rotation.y = Math.atan2(d.x, d.z);
        if (l < 0.4) {
          ev.phase = 'steal';
          ev.st = 0;
          const hat = victim.w.hat;
          ev.hat = hat;
          ev.hatParent = hat.parent;
          ev.hatPos = hat.position.clone();
          ev.hatScale = hat.scale.clone();
          hat.parent.remove(hat);
          hat.position.set(0, -0.05, 0.05);
          hat.scale.setScalar(ev.hatScale.x * 1.15 / 2.2);
          hat.rotation.set(0.3, 0, 0);
          g.add(hat);
          ctx.audio.play('coo');
          victim.w.anim.setExpression('angry', 3);
          ctx.crew.say(victim, pick(['MY HAT!', 'Hey! Get back here!', 'Not again!!', 'That was a gift!']), 2.4);
        }
      } else if (ev.phase === 'steal') {
        ev.st += dt;
        const c = ctx.player.pos.clone().add(V(0, 0, 0));
        const a = ev.st * 0.9;
        const r = 7 + Math.sin(ev.st * 0.7) * 2;
        const tgt = V(c.x + Math.cos(a) * r, ctx.player.pos.y + 4 + Math.sin(ev.st * 1.7) * 1.5, c.z + Math.sin(a) * r);
        const d = tgt.clone().sub(g.position);
        g.position.addScaledVector(d, Math.min(1, dt * 2));
        g.rotation.y = Math.atan2(d.x, d.z);
        if (Math.random() < dt * 0.6) ctx.audio.play('coo', 0.6);
        if (ev.st > 22) { ev.phase = 'out'; ev.outDir = V(1, 0.5, 0).normalize(); if (ev.hat) ctx.crew.say(victim, 'Byeee my hat...', 2); }
      } else {
        g.position.addScaledVector(ev.outDir, dt * 12);
        g.rotation.z += dt * (ev.hit ? 8 : 0);
        if (ev.t > 60 || g.position.distanceTo(ctx.player.pos) > 60) return true;
      }
      o.body.setNextKinematicTranslation(g.position);
      return false;
    };
    ev.end = () => {
      if (ev.hat && ev.hat.parent === g) this.returnHat(ev);
      ctx.physics.remove(o);
      g.parent && g.parent.remove(g);
    };
    return ev;
  }
  returnHat(ev) {
    const hat = ev.hat;
    hat.parent && hat.parent.remove(hat);
    hat.position.copy(ev.hatPos);
    hat.scale.copy(ev.hatScale);
    hat.rotation.set(0, 0, 0);
    ev.hatParent.add(hat);
    ev.hat = null;
    if (ctx.crew.mates.includes(ev.victim)) {
      ctx.crew.say(ev.victim, pick(['My hat! Thanks boss!', 'You\'re my hero!', 'Sweet, sweet hat!']), 2);
      ev.victim.emote = 'cheer';
      ev.victim.emoteT = 1.2;
    }
  }

  // ------------------------------------------------------------------ WIND
  ev_wind() {
    const pl = ctx.player;
    const ang = Math.random() * Math.PI * 2;
    const dir = V(Math.cos(ang), 0, Math.sin(ang));
    const ev = { dur: 8 };
    ctx.ui.windArrow(Math.atan2(dir.x, dir.z) - pl.yaw, true);
    ev.update = (dt) => {
      const k = Math.sin(Math.min(1, ev.t / ev.dur) * Math.PI);
      const gust = 0.7 + Math.sin(ev.t * 2.3) * 0.3;
      pl.wind.copy(dir).multiplyScalar(11 * k * gust);
      ctx.audio.setAmbience({ wind: 0.05 + 0.35 * k });
      ctx.ui.windArrow(Math.atan2(dir.x, dir.z) - pl.yaw, k > 0.05);
      if (Math.random() < dt * 25 * k) {
        const p = pl.pos.clone().add(V((Math.random() - 0.5) * 16, Math.random() * 4, (Math.random() - 0.5) * 16)).addScaledVector(dir, -8);
        ctx.fx.pools.dust.spawn(p, dir.clone().multiplyScalar(14), 0.12, 1.2, '#ffffff', {});
      }
      // light props get blown too
      if (Math.random() < dt * 4) {
        for (const o of ctx.physics.objs) {
          if (o.body && o.body.isDynamic() && o.body.mass() < 40 && o !== pl.holding && o.currP.distanceTo(pl.pos) < 20) o.body.applyImpulse({ x: dir.x * 0.4 * o.body.mass() * k, y: 0, z: dir.z * 0.4 * o.body.mass() * k }, true);
        }
      }
      return ev.t > ev.dur;
    };
    ev.end = () => {
      pl.wind.set(0, 0, 0);
      ctx.ui.windArrow(0, false);
      ctx.audio.setAmbience({ wind: ctx.game.ambientWind() });
    };
    return ev;
  }

  // ------------------------------------------------------------------ COFFEE
  ev_coffee() {
    const p = this.spotNear(4.5, (Math.random() - 0.5) * 3);
    const g = new THREE.Group();
    const cup = new THREE.Mesh(propGeos().coffee, M.vcFlat());
    cup.scale.setScalar(2.2);
    g.add(cup);
    const glow = new THREE.PointLight('#ffb060', 2.5, 3);
    glow.position.y = 0.6;
    g.add(glow);
    g.position.copy(p).add(V(0, 0.6, 0));
    ctx.scene.add(g);
    // little drone carrying it in
    const ev = { taken: false };
    let y0 = g.position.y + 8;
    g.position.y = y0;
    ev.update = (dt) => {
      const tgtY = p.y + 0.6 + Math.sin(ctx.time * 3) * 0.1;
      g.position.y += (tgtY - g.position.y) * Math.min(1, dt * 3);
      g.rotation.y += dt * 2;
      if (Math.random() < dt * 6) ctx.fx.puff(g.position.clone().add(V(0, 0.7, 0)), 0.08, '#ffffff', V(0, 1, 0));
      const pl = ctx.player;
      if (!ev.taken && pl.alive && pl.pos.clone().add(V(0, 0.8, 0)).distanceTo(g.position) < 1.4) {
        ev.taken = true;
        ctx.audio.play('slurp');
        ctx.game.speedBoost = 25;
        ctx.ui.toast('ZOOMIES! +25% speed', 'coffee');
        ctx.ui.popup('ZOOMIES!', g.position.clone());
        ctx.fx.burst(g.position.clone(), 'star', 8);
        ctx.game.addXp(10, true);
        return true;
      }
      return ev.t > 30;
    };
    ev.end = () => { g.parent && g.parent.remove(g); };
    return ev;
  }

  // ------------------------------------------------------------------ INSPECTION
  ev_inspection() {
    const L = this.level;
    const obj = L.currentObjective();
    const p = this.spotNear(3, 2);
    const w = createWorker({ outfit: 'inspector', hat: 'cap', eyes: 'glasses', stache: 'chevron', skin: pick(SKIN_TONES), hair: HAIR_COLORS[4], body: 'lanky' });
    w.group.scale.setScalar(1.16);
    w.group.position.copy(p);
    const pl = ctx.player;
    w.group.rotation.y = Math.atan2(pl.pos.x - p.x, pl.pos.z - p.z);
    w.anim.state = 'point';
    ctx.scene.add(w.group);
    ctx.fx.burst(p.clone().add(V(0, 0.5, 0)), 'dust', 10);
    const time = 50;
    const ev = { w, obj, time, left: time, passed: false };
    ctx.ui.timer(true, time);
    ev.update = (dt) => {
      w.anim.update(dt);
      if (ev.t > 2.5) w.anim.state = 'idle';
      if (ev.t > 3.5 && w.group.visible) { w.group.visible = false; ctx.fx.burst(w.group.position.clone().add(V(0, 0.8, 0)), 'dust', 10); ctx.audio.play('pop', 0.5); }
      ev.left = time - ev.t;
      ctx.ui.timer(true, ev.left);
      if (obj.done) {
        ev.passed = true;
        ctx.ui.stamp('PASSED!', '#3ec46d');
        ctx.audio.play('stamp');
        ctx.game.addCash(150, true);
        ctx.game.addXp(30, true);
        ctx.ui.toast('Inspection passed! +$150', 'cash');
        return true;
      }
      if (ev.left <= 0) {
        ctx.ui.stamp('FAILED', '#e3304a');
        ctx.audio.play('stamp');
        ctx.ui.toast('Inspector: "...I\'ll pretend I didn\'t see that."');
        return true;
      }
      return false;
    };
    ev.end = () => { ctx.ui.timer(false); w.group.parent && w.group.parent.remove(w.group); };
    return ev;
  }

  // ------------------------------------------------------------------ PIANO DROP
  ev_piano() {
    const p = this.spotNear(2.6, (Math.random() < 0.5 ? -1 : 1) * (1.2 + Math.random() * 1.2));
    const shadow = new THREE.Mesh(new THREE.CircleGeometry(1.1, 24), new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0, depthWrite: false }));
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.copy(p).add(V(0, 0.03, 0));
    ctx.scene.add(shadow);
    const piano = new THREE.Mesh(propGeos().piano, M.vc());
    piano.castShadow = true;
    piano.position.copy(p).add(V(0, 30, 0));
    piano.rotation.y = Math.random() * 6;
    ctx.scene.add(piano);
    const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 40, 4), new THREE.MeshStandardMaterial({ color: '#c9b48a' }));
    ctx.scene.add(rope);
    const ev = { landed: false, vy: 0 };
    ctx.audio.play('whistle');
    ev.update = (dt) => {
      if (!ev.landed) {
        shadow.material.opacity = Math.min(0.55, ev.t * 0.35);
        shadow.scale.setScalar(0.5 + Math.min(1, ev.t / 1.6) * 0.6);
        if (ev.t > 1.6) {
          ev.vy -= 40 * dt;
          piano.position.y += ev.vy * dt;
          piano.rotation.z = Math.sin(ev.t * 7) * 0.08;
        }
        rope.position.copy(piano.position).add(V(0, 20.8, 0));
        if (piano.position.y <= p.y) {
          ev.landed = true;
          piano.position.y = p.y;
          ctx.audio.play('piano');
          ctx.fx.burst(p.clone().add(V(0, 0.5, 0)), 'dust', 18);
          ctx.fx.burst(p.clone().add(V(0, 0.8, 0)), 'chip', 16, '#3a2a24');
          ctx.fx.burst(p.clone().add(V(0, 0.8, 0)), 'chip', 10, '#ffffff');
          ctx.fx.burst(p.clone().add(V(0, 1, 0)), 'star', 8);
          ctx.physics.explode(p, 3, 4);
          rope.visible = false;
          const pl = ctx.player;
          const d = Math.hypot(pl.pos.x - p.x, pl.pos.z - p.z);
          pl.shake(0.6);
          if (d < 1.05 && Math.abs(pl.pos.y - p.y) < 2) pl.die('piano');
          else if (d < 3) { ctx.ui.popup('CLOSE CALL! +$40', pl.pos.clone().add(V(0, 1.8, 0))); ctx.game.addCash(40, true); }
          for (const m of ctx.crew.mates) {
            if (m.state === 'follow' && Math.hypot(m.pos.x - p.x, m.pos.z - p.z) < 1.4) ctx.crew.knock(m, V(m.pos.x - p.x, 0, m.pos.z - p.z).normalize().multiplyScalar(7).add(V(0, 6, 0)));
          }
          ev.lt = 0;
        }
      } else {
        ev.lt += dt;
        shadow.material.opacity = Math.max(0, 0.55 - ev.lt);
        if (ev.lt > 3) piano.scale.multiplyScalar(Math.max(0, 1 - dt * 4));
        if (ev.lt > 3.8) return true;
      }
      return false;
    };
    ev.end = () => { piano.parent && piano.parent.remove(piano); shadow.parent && shadow.parent.remove(shadow); rope.parent && rope.parent.remove(rope); };
    return ev;
  }

  // ------------------------------------------------------------------ BOLT SHOWER
  ev_boltrain() {
    const G = propGeos();
    const bolts = [];
    const ev = { dur: 9 };
    ev.update = (dt) => {
      const pl = ctx.player;
      if (ev.t < ev.dur && Math.random() < dt * 7) {
        const p = pl.pos.clone().add(V((Math.random() - 0.5) * 12, 12 + Math.random() * 4, (Math.random() - 0.5) * 12));
        const hit = ctx.physics.raycast(p, V(0, -1, 0), 30, { predicate: (o) => !o || (o.type !== 'player' && !o.crew) });
        const m = new THREE.Mesh(G.bolt, M.gold());
        m.scale.setScalar(1.4);
        m.position.copy(p);
        ctx.scene.add(m);
        bolts.push({ m, floor: hit ? hit.point.y + 0.25 : p.y - 30, vy: 0, life: 9 });
      }
      for (let i = bolts.length - 1; i >= 0; i--) {
        const b = bolts[i];
        b.life -= dt;
        if (b.m.position.y > b.floor) { b.vy -= 18 * dt; b.m.position.y = Math.max(b.floor, b.m.position.y + b.vy * dt); if (b.m.position.y === b.floor) { b.vy = 0; ctx.audio.play('tick', 0.3); } }
        b.m.rotation.y += dt * 4;
        const d = b.m.position.distanceTo(pl.pos.clone().add(V(0, 0.9, 0)));
        if (pl.alive && d < 1.5) {
          ctx.audio.play('coin');
          ctx.game.addCash(10, false);
          ctx.ui.popup('+$10', b.m.position.clone(), 'small');
          ctx.fx.burst(b.m.position.clone(), 'star', 3);
          b.m.parent.remove(b.m);
          bolts.splice(i, 1);
          continue;
        }
        if (b.life < 0) { b.m.parent.remove(b.m); bolts.splice(i, 1); }
      }
      return ev.t > ev.dur && !bolts.length;
    };
    ev.end = () => { for (const b of bolts) b.m.parent && b.m.parent.remove(b.m); };
    return ev;
  }

  // ------------------------------------------------------------------ DISCO
  ev_disco() {
    const ev = { dur: 12, jumps: 0 };
    ctx.audio.setMusicMode('disco');
    ctx.crew.danceAll(ev.dur);
    const env = ctx.game.env;
    const base = env.hemi.color.clone();
    const cols = ['#ff5fa8', '#3fd0ff', '#ffde3b', '#7b5cff', '#4cd964'];
    ev.update = (dt) => {
      const pl = ctx.player;
      const i = Math.floor(ev.t * 4) % cols.length;
      env.hemi.color.set(cols[i]).lerp(base, 0.55);
      if (Math.random() < dt * 8) ctx.fx.burst(pl.pos.clone().add(V((Math.random() - 0.5) * 6, 4, (Math.random() - 0.5) * 6)), 'confetti', 3);
      if (pl.alive && !pl.grounded && pl.vel.y > 7 && !ev.inAir) {
        ev.inAir = true;
        ev.jumps++;
        if (ev.jumps <= 10) { ctx.game.addXp(4, true); ctx.ui.popup(pick(['GROOVY!', 'FUNKY!', 'NICE MOVES!', 'BOOGIE!']), pl.pos.clone().add(V(0, 2.2, 0)), 'small'); }
      }
      if (pl.grounded) ev.inAir = false;
      return ev.t > ev.dur;
    };
    ev.end = () => { env.hemi.color.copy(base); ctx.audio.setMusicMode('job'); };
    return ev;
  }

  // ------------------------------------------------------------------ UFO
  ev_ufo() {
    const pl = ctx.player;
    const g = new THREE.Group();
    const discMat = new THREE.MeshStandardMaterial({ color: '#c6d0dc', metalness: 0.7, roughness: 0.25 });
    const disc = new THREE.Mesh(new THREE.SphereGeometry(3, 32, 12), discMat);
    disc.scale.set(1, 0.22, 1);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(1.3, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#7ff0c8', transparent: true, opacity: 0.75, emissive: '#2a8a6a', emissiveIntensity: 0.6, roughness: 0.1 }));
    dome.position.y = 0.4;
    g.add(disc, dome);
    const lights = [];
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      const l = new THREE.Mesh(new THREE.SphereGeometry(0.15, 8, 6), new THREE.MeshBasicMaterial({ color: '#ffde3b', toneMapped: false }));
      l.position.set(Math.cos(a) * 2.7, 0, Math.sin(a) * 2.7);
      g.add(l);
      lights.push(l);
    }
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 2.2, 14, 20, 1, true), new THREE.MeshBasicMaterial({ color: '#b8ffe8', transparent: true, opacity: 0.0, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
    beam.position.y = -7;
    g.add(beam);
    ctx.scene.add(g);
    const fwd = V(-Math.sin(pl.yaw), 0, -Math.cos(pl.yaw));
    const right = V(Math.cos(pl.yaw), 0, -Math.sin(pl.yaw));
    const center = pl.pos.clone().addScaledVector(fwd, 14).add(V(0, 13, 0));
    const from = center.clone().addScaledVector(right, -80).add(V(0, 20, 0));
    const to = center.clone().addScaledVector(right, 90).add(V(0, 30, 0));
    // victim: nearest light dynamic prop
    let victim = null, best = 1e9;
    for (const o of ctx.physics.objs) {
      if (o.body && o.body.isDynamic() && o.mesh && o !== pl.holding && !o.joints.size && o.body.mass() < 80) {
        const d = o.currP.distanceTo(center);
        if (d < best && d < 30) { best = d; victim = o; }
      }
    }
    ctx.audio.play('ufo');
    const ev = { g, victim, photo: false };
    ctx.game.photoTarget = g;
    ev.update = (dt) => {
      const T = 12;
      const k = ev.t / T;
      let p;
      if (k < 0.3) p = from.clone().lerp(center, ease(k / 0.3));
      else if (k < 0.65) p = center.clone().add(V(Math.sin(ev.t * 1.2) * 1.5, Math.sin(ev.t * 2) * 0.4, 0));
      else p = center.clone().lerp(to, ease((k - 0.65) / 0.35));
      g.position.copy(p);
      g.rotation.y += dt * 1.5;
      lights.forEach((l, i) => l.material.color.set((Math.floor(ev.t * 6) + i) % 2 ? '#ffde3b' : '#ff5fa8'));
      const beaming = k > 0.33 && k < 0.62;
      beam.material.opacity += ((beaming ? 0.35 : 0) - beam.material.opacity) * Math.min(1, dt * 4);
      if (beaming && ev.victim && !ev.victim.removed) {
        const v = ev.victim;
        const tp = p.clone().add(V(0, -1.2, 0));
        const d = tp.clone().sub(v.currP);
        v.body.setLinvel({ x: d.x * 1.5, y: Math.min(5, d.y * 0.6 + 2), z: d.z * 1.5 }, true);
        v.body.setAngvel({ x: 0.5, y: 2, z: 0.3 }, true);
        if (Math.random() < 0.3) ctx.audio.play('ufo', 0.2);
      }
      if (k >= 0.62 && !ev.dropped && ev.victim) { ev.dropped = true; }
      if (ctx.game.lastPhotoT > 0 && !ev.photo && ev.t > 1 && isOnScreen(p)) {
        ev.photo = true;
        ctx.game.addCash(100, true);
        ctx.game.addXp(25, true);
        ctx.ui.toast('UFO photo! The newspaper paid you $100');
      }
      return ev.t > T;
    };
    ev.end = () => { g.parent && g.parent.remove(g); ctx.game.photoTarget = null; };
    return ev;
  }

  // ------------------------------------------------------------------ BANANA
  ev_banana() {
    const mates = ctx.crew.mates.filter((m) => m.state === 'follow');
    if (!mates.length) return null;
    const m = pick(mates);
    const ev = {};
    ctx.audio.play('whoosh');
    ctx.crew.knock(m, V(0, 7, 0).add(V(Math.random() - 0.5, 0, Math.random() - 0.5).multiplyScalar(3)));
    m.spin = 10;
    setTimeout(() => ctx.crew.say(m, pick(['Who left a banana here?!', 'I meant to do that.', 'Ow. My dignity.']), 2.5), 900);
    ev.update = () => ev.t > 2.5;
    return ev;
  }

  // ------------------------------------------------------------------ PAINT
  ev_paint() {
    const ev = {};
    ctx.audio.play('whistle');
    setTimeout(() => {
      ctx.audio.play('splat');
      ctx.ui.paintSplat(pick(['#3fd0ff', '#ff5fa8', '#ffde3b', '#4cd964', '#7b5cff']));
      ctx.player.shake(0.3);
      ctx.crew.sayRandom('cheer', 0) ;
      if (ctx.crew.mates.length) ctx.crew.say(pick(ctx.crew.mates), pick(['Nice look, boss!', 'Ha! Fresh coat!', 'Pfffft!']), 2);
    }, 900);
    ev.update = () => ev.t > 5;
    return ev;
  }
}

function ease(t) { t = Math.min(1, Math.max(0, t)); return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; }
function isOnScreen(p) {
  const v = p.clone().project(ctx.camera);
  return v.z < 1 && Math.abs(v.x) < 0.95 && Math.abs(v.y) < 0.95;
}
