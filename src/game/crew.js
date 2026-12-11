// AI crew mates: follow the player, wait at edges, balloon-hop across gaps, react, chatter, get bonked.
import * as THREE from 'three';
import { ctx, G_CREW, F_CREW_MOVE, GROUP, groups } from '../engine/ctx.js';
import { PObj } from '../engine/physics.js';
import { createWorker } from '../models/characters.js';
import { CREW_LINES } from './data.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const SCALE = 1.16;
const HH = 0.36, R = 0.27;
const FORMATION = [[-1.4, -1.5], [1.4, -1.7], [0, -2.9], [-2.2, -3.1]];
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const GROUND_Q = groups(0xffff, GROUP.WORLD | GROUP.PROP);

class Mate {
  constructor(def, i, layer) {
    this.def = def;
    this.i = i;
    this.w = createWorker(def.look);
    this.g = this.w.group;
    this.g.scale.setScalar(SCALE);
    this.pos = V();
    this.prev = V();
    this.vel = V();
    this.yaw = 0;
    this.state = 'follow';
    this.t = 0;
    this.grounded = true;
    this.farT = 0;
    this.emote = null;
    this.emoteT = 0;
    this.pitch = 0.8 + i * 0.17 + (def.look.body === 'chunky' ? -0.2 : def.look.body === 'lanky' ? 0.1 : 0);
    this.lastGround = 0;
    this.balloon = null;
    this.bubble = document.createElement('div');
    this.bubble.className = 'bubble';
    layer.appendChild(this.bubble);
    this.bubbleT = 0;
    this.hiFiveT = 0;
  }
}

export class Crew {
  constructor() {
    this.mates = [];
    this.layer = document.getElementById('bubbles');
    this.chatT = 18 + Math.random() * 10;
  }

  setup(level, defs) {
    this.clear();
    this.level = level;
    const ph = ctx.physics;
    defs.slice(0, 4).forEach((def, i) => {
      const m = new Mate(def, i, this.layer);
      const sp = level.crewSpawn[i % level.crewSpawn.length];
      m.body = ph.world.createRigidBody(ctx.RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(sp.x, sp.y + HH + R, sp.z));
      m.collider = ph.world.createCollider(ctx.RAPIER.ColliderDesc.capsule(HH, R).setCollisionGroups(G_CREW), m.body);
      m.obj = new PObj({ body: m.body, type: 'crew', crew: null });
      m.obj.crew = this.api(m);
      ph.byCollider.set(m.collider.handle, m.obj);
      m.cc = ph.world.createCharacterController(0.03);
      m.cc.enableAutostep(0.4, 0.15, true);
      m.cc.enableSnapToGround(0.3);
      m.cc.setMaxSlopeClimbAngle(0.9);
      m.cc.setApplyImpulsesToDynamicBodies(true);
      m.cc.setCharacterMass(40);
      m.pos.copy(sp);
      m.prev.copy(sp);
      m.lastGround = sp.y;
      // start facing the player, waving hello
      m.yaw = Math.PI + (Math.random() - 0.5) * 0.6;
      m.emote = 'wave';
      m.emoteT = 2.2 + i * 0.5;
      m.g.position.copy(sp);
      ctx.scene.add(m.g);
      this.mates.push(m);
    });
  }

  clear() {
    const ph = ctx.physics;
    for (const m of this.mates) {
      m.g.parent && m.g.parent.remove(m.g);
      m.bubble.remove();
      if (m.balloon) m.balloon.parent && m.balloon.parent.remove(m.balloon);
      try {
        ph.byCollider.delete(m.collider.handle);
        ph.world.removeCharacterController(m.cc);
        ph.world.removeRigidBody(m.body);
      } catch (e) { /* world already freed */ }
    }
    this.mates = [];
  }

  // public interface exposed on the physics object (player interacts through it)
  api(m) {
    return {
      mate: m,
      name: m.def.name,
      highFive: () => this.highFive(m),
      onHit: (kind, dir) => this.onHit(m, kind, dir),
      knock: (vel) => this.knock(m, vel),
      balloonRide: () => this.balloonRide(m),
    };
  }

  say(m, text, dur = 2.6) {
    m.bubble.textContent = text;
    m.bubble.classList.add('on');
    m.bubbleT = dur;
    if (ctx.audio) ctx.audio.babble(text, m.pitch);
  }
  sayRandom(kind, chance = 1) {
    if (!this.mates.length || Math.random() > chance) return;
    const m = pick(this.mates);
    this.say(m, pick(CREW_LINES[kind]));
    return m;
  }

  // ---------------------------------------------------------------- reactions
  highFive(m) {
    if (m.hiFiveT > 0) return;
    m.hiFiveT = 6;
    m.emote = 'cheer'; m.emoteT = 1.2;
    m.w.anim.setExpression('happy', 1.5);
    ctx.audio.play('cheer', 0.6);
    ctx.fx.burst(m.pos.clone().add(V(0, 1.4, 0)), 'star', 6);
    ctx.ui.popup('HIGH FIVE!', m.pos.clone().add(V(0, 1.8, 0)));
    this.say(m, pick(['Up top!', 'Yeah boss!', 'Teamwork!', 'Heh, nice.']));
    ctx.game.addXp(5, true);
  }
  onHit(m, kind, dir) {
    m.w.anim.setExpression('angry', 2);
    this.say(m, pick(CREW_LINES.hit), 1.8);
    ctx.audio.voice('hey', m.pitch);
    if (m.state === 'follow') {
      m.vel.copy(dir).setY(0).normalize().multiplyScalar(2.5);
      m.vel.y = 3;
      m.state = 'tumble';
      m.t = 0;
      m.spin = 0;
    }
  }
  knock(m, vel) {
    m.vel.copy(vel);
    m.state = 'tumble';
    m.t = 0;
    m.spin = 6 + Math.random() * 6;
    m.w.anim.setExpression('ko', 1.5);
    m.w.anim.state = 'fall';
    ctx.audio.voice('oof', m.pitch);
    if (Math.random() < 0.6) this.say(m, pick(CREW_LINES.hit), 1.6);
  }
  balloonRide(m) {
    if (m.state === 'ride') return;
    m.state = 'ride';
    m.t = 0;
    m.w.anim.state = 'balloon';
    m.w.anim.setExpression('wow', 3);
    this.attachBalloon(m, '#ff5fa8');
    this.say(m, pick(['Wheeee!', 'Put me down!', 'I can see my house!']), 2);
    ctx.game.addXp(3, true);
  }
  attachBalloon(m, color) {
    if (m.balloon) return;
    const b = ctx.player.makeBalloonMesh(color);
    b.scale.setScalar(1.3);
    ctx.scene.add(b);
    m.balloon = b;
    ctx.audio.play('inflate', 0.6);
  }
  popBalloon(m) {
    if (!m.balloon) return;
    ctx.fx.burst(m.balloon.position.clone(), 'confetti', 12);
    ctx.audio.play('pop', 0.7);
    m.balloon.parent && m.balloon.parent.remove(m.balloon);
    m.balloon = null;
  }

  cheerAll(line = true) {
    for (const m of this.mates) {
      if (m.state !== 'follow') continue;
      m.emote = 'cheer';
      m.emoteT = 1.4 + Math.random() * 0.5;
      m.w.anim.setExpression('cheer', 1.8);
    }
    if (line) this.sayRandom('cheer', 0.8);
  }
  danceAll(dur = 6) {
    for (const m of this.mates) { m.emote = 'dance'; m.emoteT = dur; m.w.anim.setExpression('happy', dur); }
  }
  panicAll() {
    for (const m of this.mates) {
      if (m.state !== 'follow') continue;
      m.emote = 'panic'; m.emoteT = 1.3;
      m.w.anim.setExpression('scared', 1.5);
    }
    setTimeout(() => this.sayRandom('death', 0.9), 900);
  }
  onRespawn() {
    for (const m of this.mates) { m.farT = 99; }
  }

  // ---------------------------------------------------------------- movement
  groundBelow(m, p, maxD = 2.2) {
    const h = ctx.physics.raycast(V(p.x, p.y + 0.6, p.z), V(0, -1, 0), maxD + 0.6, { groups: GROUND_Q, excludeBody: m.body, predicate: (o) => !o || (o.type !== 'player' && o.type !== 'crew' && !o.hazard) });
    return h ? h.point.y : null;
  }

  startHop(m, reason) {
    const pl = ctx.player;
    const fwd = V(-Math.sin(pl.yaw), 0, -Math.cos(pl.yaw));
    const right = V(Math.cos(pl.yaw), 0, -Math.sin(pl.yaw));
    const f = FORMATION[m.i % FORMATION.length];
    let target = pl.pos.clone().addScaledVector(right, f[0] * 0.8).addScaledVector(fwd, f[1] * 0.7);
    let gy = this.groundBelow(m, target.clone().add(V(0, 1.5, 0)), 4);
    if (gy === null) { target = pl.lastSafe ? pl.lastSafe.clone() : pl.pos.clone(); gy = target.y; }
    target.y = gy;
    m.hopFrom = m.pos.clone();
    m.hopTo = target;
    const dist = m.hopFrom.distanceTo(target);
    m.hopDur = THREE.MathUtils.clamp(0.9 + dist * 0.05, 1.1, 2.6);
    m.hopH = Math.max(2.5, Math.abs(target.y - m.pos.y) * 0.5 + 2 + dist * 0.08);
    m.state = 'hop';
    m.t = 0;
    m.w.anim.state = 'balloon';
    m.w.anim.setExpression(reason === 'rescue' ? 'sad' : 'happy', m.hopDur);
    this.attachBalloon(m, pick(['#ffde3b', '#3fd0ff', '#4cd964', '#7b5cff']));
    if (reason === 'rescue' && Math.random() < 0.7) this.say(m, pick(['Phew!', 'Balloon express!', 'I\'m OK!', 'Nobody saw that.']), 1.8);
    else if (Math.random() < 0.25) this.say(m, pick(['Wait for me!', 'Coming boss!', 'Shortcut!', 'Hup!']), 1.6);
  }

  setPos(m, p) {
    m.pos.copy(p);
    const t = { x: p.x, y: p.y + HH + R, z: p.z };
    m.body.setTranslation(t, true);
    m.body.setNextKinematicTranslation(t);
  }

  fixedUpdate(dt) {
    const pl = ctx.player;
    if (!pl || !this.level) return;
    for (const m of this.mates) {
      m.prev.copy(m.pos);
      m.t += dt;
      m.hiFiveT -= dt;
      switch (m.state) {
        case 'follow': this.follow(m, dt, pl); break;
        case 'hop': {
          const k = Math.min(1, m.t / m.hopDur);
          const e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
          const p = m.hopFrom.clone().lerp(m.hopTo, e);
          p.y += Math.sin(k * Math.PI) * m.hopH;
          this.setPos(m, p);
          const d = m.hopTo.clone().sub(m.hopFrom);
          if (d.lengthSq() > 0.01) m.yaw = Math.atan2(d.x, d.z);
          if (k >= 1) {
            this.popBalloon(m);
            m.state = 'follow';
            m.vel.set(0, 0, 0);
            m.lastGround = m.pos.y;
            m.farT = 0;
            m.w.anim.state = 'idle';
            ctx.fx.burst(m.pos.clone(), 'dust', 4);
          }
          break;
        }
        case 'tumble': {
          m.vel.y -= 22 * dt;
          const desired = m.vel.clone().multiplyScalar(dt);
          m.cc.computeColliderMovement(m.collider, desired, ctx.RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, F_CREW_MOVE);
          const mv = m.cc.computedMovement();
          const p = m.pos.clone().add(V(mv.x, mv.y, mv.z));
          this.setNext(m, p);
          const gr = m.cc.computedGrounded();
          if (gr && m.vel.y < 0) {
            if (m.vel.y < -5) { m.vel.y *= -0.3; m.vel.x *= 0.5; m.vel.z *= 0.5; ctx.audio.play('land', 0.4); }
            else { m.vel.set(0, 0, 0); if (m.t > 0.5) { m.state = 'getup'; m.t = 0; m.w.anim.state = 'sit'; } }
          }
          if (m.pos.y < this.level.killY + 6 || m.pos.y < m.lastGround - 14) this.fallen(m);
          break;
        }
        case 'getup':
          if (m.t > 0.8) { m.state = 'follow'; m.w.anim.state = 'idle'; }
          break;
        case 'fallen':
          if (m.t > 1.6) this.startHop(m, 'rescue');
          break;
        case 'ride': {
          const p = m.pos.clone().add(V(Math.sin(m.t * 2) * 0.02, 2.0 * dt, 0));
          this.setPos(m, p);
          if (m.t > 2.6) {
            this.popBalloon(m);
            m.vel.set(0, 0, 0);
            m.state = 'tumble';
            m.t = 0;
            m.spin = 3;
            m.w.anim.state = 'fall';
            m.w.anim.setExpression('scared', 1.5);
            this.say(m, pick(CREW_LINES.fall), 1.4);
          }
          break;
        }
      }
    }
  }

  setNext(m, p) {
    m.pos.copy(p);
    m.body.setNextKinematicTranslation({ x: p.x, y: p.y + HH + R, z: p.z });
  }

  fallen(m) {
    if (m.state === 'fallen') return;
    m.state = 'fallen';
    m.t = 0;
    m.w.anim.state = 'fall';
    m.w.anim.setExpression('scared', 2);
    ctx.audio.voice('scream', m.pitch, 0.5);
    this.say(m, pick(CREW_LINES.fall), 1.5);
    ctx.game.stat('crewFalls');
  }

  follow(m, dt, pl) {
    const fwd = V(-Math.sin(pl.yaw), 0, -Math.cos(pl.yaw));
    const right = V(Math.cos(pl.yaw), 0, -Math.sin(pl.yaw));
    const f = FORMATION[m.i % FORMATION.length];
    const target = pl.pos.clone().addScaledVector(right, f[0]).addScaledVector(fwd, f[1]);
    const to = target.clone().sub(m.pos);
    to.y = 0;
    const dist = to.length();
    const toPl = pl.pos.clone().sub(m.pos);
    const plDist = Math.hypot(toPl.x, toPl.z);
    const dy = pl.pos.y - m.pos.y;
    let wish = V();
    let speed = 0;
    if (dist > 0.7 && pl.alive) {
      speed = THREE.MathUtils.clamp((dist - 0.5) * 2.2, 0, plDist > 6 ? 7.6 : 5.4);
      wish = to.normalize();
    }
    // edge check: is there ground ahead?
    let blocked = false;
    if (speed > 0.1) {
      const ahead = m.pos.clone().addScaledVector(wish, 0.75);
      const gy = this.groundBelow(m, ahead, 1.4);
      if (gy === null || gy < m.pos.y - 1.1) { blocked = true; speed = 0; }
    }
    const hv = V(m.vel.x, 0, m.vel.z);
    const tv = wish.clone().multiplyScalar(speed);
    hv.lerp(tv, Math.min(1, dt * 10));
    m.vel.x = hv.x; m.vel.z = hv.z;
    m.vel.y = m.grounded ? -1 : Math.max(-30, m.vel.y - 22 * dt);
    const desired = m.vel.clone().multiplyScalar(dt);
    m.cc.computeColliderMovement(m.collider, desired, ctx.RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, F_CREW_MOVE);
    const mv = m.cc.computedMovement();
    const p = m.pos.clone().add(V(mv.x, mv.y, mv.z));
    this.setNext(m, p);
    m.grounded = m.cc.computedGrounded();
    if (m.grounded) m.lastGround = m.pos.y;
    // stuck against a wall?
    const moved = Math.hypot(mv.x, mv.z) / dt;
    const stuck = speed > 1 && moved < speed * 0.3;
    // decide to balloon-hop to the player
    const far = plDist > 11 || (Math.abs(dy) > 2.2 && pl.grounded) || blocked || stuck;
    if (far && pl.alive && pl.grounded) m.farT += dt; else m.farT = Math.max(0, m.farT - dt * 2);
    if (blocked && m.farT > 0.6 && m.farT < 0.7 && Math.random() < 0.35) this.say(m, pick(CREW_LINES.wait), 2);
    if (m.farT > (plDist > 24 ? 0.4 : 1.8)) this.startHop(m);
    // falling off
    if (!m.grounded && m.pos.y < m.lastGround - 6) this.fallen(m);
    // facing
    const hs = Math.hypot(m.vel.x, m.vel.z);
    if (hs > 0.4) m.yaw = lerpAngle(m.yaw, Math.atan2(m.vel.x, m.vel.z), Math.min(1, dt * 10));
    else if (plDist < 8) m.yaw = lerpAngle(m.yaw, Math.atan2(toPl.x, toPl.z), Math.min(1, dt * 3));
    m.speed = hs;
    // hazards: cars & wrecking balls
    const ph = ctx.physics;
    ph.world.intersectionsWithShape(m.body.translation(), { x: 0, y: 0, z: 0, w: 1 }, new ctx.RAPIER.Capsule(HH, R + 0.05), (c) => {
      const o = ph.byCollider.get(c.handle);
      if (o && o.hazard && (o.hazard === 'car' || o.hazard === 'ball')) {
        const dir = o.vel.clone();
        dir.y = 0;
        dir.normalize();
        this.knock(m, dir.multiplyScalar(o.hazard === 'car' ? 16 : 11).add(V(0, 9, 0)));
        ctx.audio.play(o.hazard === 'car' ? 'honk' : 'bonk', 0.7);
        ctx.fx.burst(m.pos.clone().add(V(0, 1, 0)), 'star', 8);
        return false;
      }
      return true;
    });
  }

  // ---------------------------------------------------------------- visuals
  update(dt, alpha) {
    const pl = ctx.player;
    const cam = ctx.camera;
    this.chatT -= dt;
    if (this.chatT < 0) {
      this.chatT = 22 + Math.random() * 25;
      if (pl && pl.alive) this.sayRandom('idle', 0.85);
    }
    for (const m of this.mates) {
      const p = V().lerpVectors(m.prev, m.pos, alpha);
      m.g.position.copy(p);
      const a = m.w.anim;
      if (m.state === 'follow') {
        if (m.emoteT > 0) {
          m.emoteT -= dt;
          a.state = m.emote;
          if (m.emoteT <= 0) m.emote = null;
        } else {
          a.state = m.speed > 5.8 ? 'run' : m.speed > 0.5 ? 'walk' : 'idle';
        }
        a.speed = m.speed;
        m.g.rotation.set(0, m.yaw, 0);
      } else if (m.state === 'tumble') {
        m.g.rotation.x += (m.spin || 0) * dt;
        m.g.rotation.y = m.yaw;
      } else if (m.state === 'getup' || m.state === 'hop' || m.state === 'ride' || m.state === 'fallen') {
        m.g.rotation.x *= Math.max(0, 1 - dt * 8);
        m.g.rotation.z = m.state === 'hop' ? Math.sin(m.t * 5) * 0.12 : 0;
        m.g.rotation.y = m.yaw;
      }
      a.update(dt);
      if (m.balloon) {
        m.balloon.position.copy(p).add(V(0.25, 2.9, 0));
        const s = m.balloon.userData.str;
        s.scale.y = 1.2;
        s.position.set(-0.08, -0.5, 0);
        s.rotation.set(0, 0, 0.15);
      }
      // speech bubble
      if (m.bubbleT > 0) {
        m.bubbleT -= dt;
        const hp = p.clone().add(V(0, 1.85, 0)).project(cam);
        const dd = p.distanceTo(cam.position);
        if (hp.z < 1 && dd < 30) {
          m.bubble.style.transform = `translate(${(hp.x * 0.5 + 0.5) * innerWidth}px, ${(-hp.y * 0.5 + 0.5) * innerHeight}px) translate(-50%, -100%) scale(${THREE.MathUtils.clamp(9 / dd, 0.6, 1)})`;
          m.bubble.style.opacity = '1';
        } else m.bubble.style.opacity = '0';
        if (m.bubbleT <= 0) m.bubble.classList.remove('on');
      }
    }
  }
}

function lerpAngle(a, b, t) {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}
