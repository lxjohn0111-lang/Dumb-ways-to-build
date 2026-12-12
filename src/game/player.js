// First-person construction worker: movement, camera, tools, grabbing, death & balloon revive.
import * as THREE from 'three';
import { ctx, G_PLAYER, G_HELD, G_PROP, G_DEBRIS, F_PLAYER_MOVE, GROUP, groups } from '../engine/ctx.js';
import { PObj } from '../engine/physics.js';
import { TOOLS } from './data.js';
import { ViewModel } from './viewmodel.js';
import { createWorker } from '../models/characters.js';
import { propGeos, M } from '../models/props.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);
const EYE = 1.47;
const HALF_H = 0.48, RADIUS = 0.32;
const isStatic = (o) => !o.body || o.type === 'world' || o.body.isFixed();
const BALLOON_COLORS = ['#ff5fa8', '#ffde3b', '#3fd0ff', '#7b5cff', '#4cd964', '#ff7a1a'];

export class Player {
  constructor(camera) {
    this.camera = camera;
    this.pos = V(); // feet
    this.prevPos = V();
    this.vel = V();
    this.yaw = Math.PI;
    this.pitch = -0.05;
    this.roll = 0;
    this.grounded = false;
    this.coyote = 0;
    this.jumpBuf = 0;
    this.alive = true;
    this.health = 100;
    this.lives = 3;
    this.tools = [];
    this.toolIdx = 0;
    this.holding = null;
    this.vm = new ViewModel();
    this.camY = 0;
    this.bobT = 0;
    this.dip = 0;
    this.dipV = 0;
    this.fov = 75;
    this.baseFov = 75;
    this.trauma = 0;
    this.nails = [];
    this.balloonTime = 0;
    this.balloonBaseY = 0;
    this.floatDown = 0;
    this.deflate = null;
    this.selfBalloons = [];
    this.grapple = null;
    this.cool = 0;
    this.lastGroundY = 0;
    this.regenT = 0;
    this.stats = { nails: 0, deaths: 0, smashed: 0, balloons: 0 };
    this.wind = V();
    this.hover = null;
    this.ghost = null;
    this.lookDX = 0;
    this.lookDY = 0;
    this.airTime = 0;
    this.stepT = 0;
    this.flyBalloons = [];
    this.hammerPending = -1;
    this.springs = [];
  }

  // ---------------------------------------------------------------- setup
  spawnInLevel(level, look) {
    const ph = ctx.physics;
    const R = ctx.RAPIER;
    this.level = level;
    this.look = look;
    this.vm.setLook(look);
    const desc = R.RigidBodyDesc.kinematicPositionBased();
    this.body = ph.world.createRigidBody(desc);
    const cd = R.ColliderDesc.capsule(HALF_H, RADIUS).setCollisionGroups(G_PLAYER);
    this.collider = ph.world.createCollider(cd, this.body);
    this.obj = new PObj({ body: this.body, type: 'player' });
    ph.byCollider.set(this.collider.handle, this.obj);
    this.cc = ph.world.createCharacterController(0.03);
    this.cc.setUp({ x: 0, y: 1, z: 0 });
    this.cc.setMaxSlopeClimbAngle((52 * Math.PI) / 180);
    this.cc.setMinSlopeSlideAngle((40 * Math.PI) / 180);
    this.cc.enableAutostep(0.48, 0.12, true);
    this.cc.enableSnapToGround(0.3);
    this.cc.setApplyImpulsesToDynamicBodies(true);
    this.cc.setCharacterMass(55);
    this.cc.setSlideEnabled(true);
    this.capsuleShape = new R.Capsule(HALF_H + 0.06, RADIUS + 0.08);
    this.nails = [];
    this.selfBalloons.forEach((b) => b.g.parent && b.g.parent.remove(b.g));
    this.selfBalloons = [];
    // a job (re)started mid-float must not keep the balloon lift
    this.balloonTime = 0;
    this.floatDown = 0;
    this.deflate = null;
    this.flyBalloons = [];
    this.springs = [];
    this.holding = null;
    this.grapple = null;
    this.groundObj = null;
    this.grounded = false;
    this.onLadder = null;
    this.wind.set(0, 0, 0);
    this.hover = null;
    const cp = level.checkpoints[0];
    this.teleport(cp.p, cp.yaw);
    this.alive = true;
    this.health = 100;
    this.ghostHide();
  }

  setTools(list) {
    this.tools = list.map((t) => ({ id: t.id, charges: t.charges }));
    this.toolIdx = 0;
    this.vm.setTool(this.tools[0] ? this.tools[0].id : null);
  }

  giveTool(id, charges) {
    const bonus = ctx.game.toolBonus(id);
    const c = charges == null ? null : charges + bonus;
    const t = this.tools.find((x) => x.id === id);
    if (t) {
      if (t.charges != null) t.charges += c;
    } else this.tools.push({ id, charges: c });
    this.toolIdx = this.tools.findIndex((x) => x.id === id);
    this.vm.setTool(id);
    ctx.audio.play('pickup');
    ctx.ui.toolToast(id, c);
    ctx.ui.updateHotbar();
  }

  get tool() { return this.tools[this.toolIdx]; }

  teleport(p, yaw) {
    this.pos.copy(p);
    this.prevPos.copy(p);
    this.vel.set(0, 0, 0);
    if (yaw !== undefined) { this.yaw = yaw; this.pitch = -0.08; }
    this.camY = p.y + EYE;
    this.body.setTranslation({ x: p.x, y: p.y + HALF_H + RADIUS, z: p.z }, true);
    this.body.setNextKinematicTranslation({ x: p.x, y: p.y + HALF_H + RADIUS, z: p.z });
    this.lastGroundY = p.y;
  }

  camPos(out = V()) { return out.copy(this.camera.position); }
  camDir(out = V()) { return this.camera.getWorldDirection(out); }

  // ---------------------------------------------------------------- per frame
  update(dt) {
    const inp = ctx.input;
    // look
    const s = 0.0022 * inp.sens;
    const edge = inp.edgeTurn();
    if (edge) inp.mouse.dx += edge * 900 * dt;
    this.lookDX = inp.mouse.dx;
    this.lookDY = inp.mouse.dy;
    if (this.alive) {
      this.yaw -= inp.mouse.dx * s;
      this.pitch -= inp.mouse.dy * s * (inp.invertY ? -1 : 1);
      this.pitch = THREE.MathUtils.clamp(this.pitch, -1.53, 1.53);
    }
    if (!this.alive) { this.updateDeath(dt); this.updateCamera(dt, 1); return; }
    if (inp.consume('jump')) this.jumpBuf = 0.15;
    this.updateCamera(dt, ctx.game.alpha);
    this.updateHover();
    this.handleActions(dt);
    this.updateNails();
    this.updateBalloonsVisual(dt);
    this.updateGrappleVisual();
    // regen
    this.regenT -= dt;
    if (this.regenT < 0 && this.health < 100) this.health = Math.min(100, this.health + dt * 22);
    // footsteps
    const hs = Math.hypot(this.vel.x, this.vel.z);
    if (this.grounded && hs > 1) {
      this.stepT -= dt * hs;
      if (this.stepT < 0) { this.stepT = 2.1; ctx.audio.play('step'); }
    }
    this.vm.update(dt, {
      speed: hs, grounded: this.grounded, sprint: inp.down('sprint') && hs > 5, lookDX: this.lookDX, lookDY: this.lookDY,
      holding: !!this.holding, aspect: this.camera.aspect, visible: true,
    });
  }

  updateCamera(dt, alpha) {
    const cam = this.camera;
    if (!this.alive) return this.updateDeathCamera(dt);
    const p = V().lerpVectors(this.prevPos, this.pos, alpha);
    const target = p.y + EYE;
    if (Math.abs(target - this.camY) > 1.2) this.camY = target;
    else this.camY += (target - this.camY) * Math.min(1, dt * 22);
    // bob
    const hs = Math.hypot(this.vel.x, this.vel.z);
    const amp = this.grounded ? Math.min(1, hs / 7.5) : 0;
    this.bobT += dt * hs * 1.25;
    const bobY = Math.sin(this.bobT * 2) * 0.04 * amp;
    const bobX = Math.sin(this.bobT) * 0.03 * amp;
    // landing dip spring
    this.dipV += (-this.dip * 120 - this.dipV * 14) * dt;
    this.dip += this.dipV * dt;
    // roll on strafe
    const mv = ctx.input.moveVector();
    this.roll += (-mv.x * 0.022 - this.roll) * Math.min(1, dt * 8);
    // shake
    this.trauma = Math.max(0, this.trauma - dt * 1.6);
    const sh = this.trauma * this.trauma;
    const t = ctx.time;
    const shx = (Math.sin(t * 47) + Math.sin(t * 31)) * 0.5 * sh * 0.06;
    const shy = (Math.sin(t * 53) + Math.sin(t * 23)) * 0.5 * sh * 0.06;
    const right = V(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    cam.position.set(p.x, this.camY + bobY + this.dip, p.z).addScaledVector(right, bobX);
    cam.rotation.set(0, 0, 0);
    cam.rotation.order = 'YXZ';
    cam.rotation.y = this.yaw + shx;
    cam.rotation.x = this.pitch + shy;
    cam.rotation.z = this.roll + Math.sin(this.bobT) * 0.004 * amp;
    // fov
    let f = this.baseFov;
    if (ctx.input.down('sprint') && hs > 5.5) f += 7;
    if (this.grapple && this.grapple.pulling) f += 12;
    if (this.vel.y < -16) f += Math.min(14, (-this.vel.y - 16) * 0.8);
    this.fov += (f - this.fov) * Math.min(1, dt * 6);
    if (Math.abs(cam.fov - this.fov) > 0.01) { cam.fov = this.fov; cam.updateProjectionMatrix(); }
  }

  shake(a) { this.trauma = Math.min(1, this.trauma + a); }

  // ---------------------------------------------------------------- fixed step movement
  fixedUpdate(dt) {
    if (!this.alive || !this.body) return;
    const inp = ctx.input;
    const ph = ctx.physics;
    this.prevPos.copy(this.pos);
    const mv = inp.moveVector();
    const fwd = V(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    const right = V(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    const wish = V().addScaledVector(right, mv.x).addScaledVector(fwd, mv.y);
    const heavy = this.holding && this.holding.heavy;
    let speed = (inp.down('sprint') ? 7.7 : 5.3) * (heavy ? 0.78 : 1);
    if (ctx.game.speedBoost > 0) speed *= 1.25;
    const target = wish.clone().multiplyScalar(speed);
    const hv = V(this.vel.x, 0, this.vel.z);
    const onLadder = this.checkLadder();
    if (this.grounded) {
      const accel = wish.lengthSq() > 0.01 ? 75 : 60;
      const diff = target.clone().sub(hv);
      const l = diff.length();
      if (l > 0) hv.addScaledVector(diff, Math.min(1, (accel * dt) / l));
    } else {
      const accel = 24;
      const diff = target.clone().sub(hv);
      // only accelerate toward wish, don't brake above max in air
      if (wish.lengthSq() > 0.01) {
        const l = diff.length();
        hv.addScaledVector(diff, Math.min(1, (accel * dt) / l));
      }
    }
    hv.add(this.wind.clone().multiplyScalar(dt));
    this.vel.x = hv.x;
    this.vel.z = hv.z;
    // gravity
    let g = 24 * (ctx.game.lowGrav ? 0.55 : 1);
    if (this.vel.y < 0) g *= 1.3;
    else if (!inp.down('jump') && this.vel.y > 0 && !this.springLaunch) g *= 1.8;
    if (this.balloonTime > 0) {
      this.balloonTime -= dt;
      const ceil = this.balloonBaseY + 11.5 + Math.min(3, this.selfBalloons.length - 1) * 1.5;
      const tv = this.pos.y < ceil - 0.6 ? 3.4 : this.pos.y < ceil ? 1.0 : Math.sin(ctx.time * 2.2) * 0.35 - 0.1;
      this.vel.y += (tv - this.vel.y) * Math.min(1, dt * 3);
      if (this.jumpBuf > 0 || this.balloonTime <= 0) {
        this.jumpBuf = 0;
        this.letGoBalloons();
      }
    } else if (this.grapple && this.grapple.pulling) {
      const gp = this.grapple;
      const from = this.pos.clone().add(V(0, 1.0, 0));
      const to = gp.point.clone().sub(from);
      const d = to.length();
      gp.t += dt;
      const sp = 22;
      const want = to.normalize().multiplyScalar(sp);
      this.vel.lerp(want, Math.min(1, dt * 10));
      if (d < 1.6 || gp.t > 2.4 || inp.peek('jump')) {
        this.vel.y = Math.max(this.vel.y, 6);
        this.endGrapple();
      }
    } else if (onLadder && (mv.y !== 0 || inp.down('jump'))) {
      this.vel.y = mv.y > 0 || inp.down('jump') ? 3.8 : mv.y < 0 ? -3 : 0;
    } else if (onLadder) {
      this.vel.y = Math.max(this.vel.y - g * dt, -1);
    } else {
      this.vel.y -= g * dt;
    }
    // one last deflating balloon lowers us gently
    if (this.floatDown > 0) {
      this.floatDown -= dt;
      if (this.vel.y < -4.2) this.vel.y = -4.2;
      if (this.deflate) this.deflate.g.scale.setScalar(0.55 + 0.45 * Math.min(1, this.floatDown / 4));
      if (this.grounded || this.floatDown <= 0) { this.floatDown = 0; this.deflate = null; this.popSelfBalloons(); }
    }
    if (this.vel.y < -42) this.vel.y = -42;
    // jump
    this.coyote -= dt;
    this.jumpBuf -= dt;
    if (this.jumpBuf > 0 && (this.grounded || this.coyote > 0)) {
      const boots = ctx.save.data.upgrades.boots ? 1.15 : 1;
      this.vel.y = 8.3 * boots * (ctx.game.lowGrav ? 0.85 : 1);
      this.jumpBuf = 0;
      this.coyote = 0;
      this.grounded = false;
      this.springLaunch = false;
      ctx.audio.play('jump');
    }
    // ground object (moving platforms, springs)
    const ground = this.groundObj;
    const pd = V();
    if (ground && ground.removed) this.groundObj = null;
    // kinematic platforms (lifts, drawbridges, cranes) carry us directly; dynamic ones nudge us
    const carry = V();
    const onPlatform = ground && !ground.removed && ground.body && ground.kinematic && this.vel.y <= 0.5;
    if (onPlatform) carry.copy(ground.vel).multiplyScalar(dt);
    else if (this.grounded && ground && !ground.removed && ground.body && ground.body.isDynamic()) {
      pd.copy(ground.vel).multiplyScalar(dt * 0.9);
      pd.y = Math.min(pd.y, 0.3);
    }
    if (this.grounded && ground && !ground.removed && ground.type === 'spring') {
      this.vel.y = 17.5;
      this.springLaunch = true;
      this.grounded = false;
      ground.data.squash = 1;
      ctx.audio.play('boing');
      this.shake(0.15);
      hv.multiplyScalar(1.25);
      this.vel.x *= 1.25; this.vel.z *= 1.25;
    }
    // move with the character controller
    const desired = this.vel.clone().multiplyScalar(dt).add(pd);
    if (onPlatform) desired.y = Math.max(0, desired.y);
    else if (this.grounded && this.vel.y <= 0) desired.y -= 0.02;
    const held = this.holding;
    this.cc.computeColliderMovement(this.collider, desired, ctx.RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, F_PLAYER_MOVE, (c) => {
      const o = ph.byCollider.get(c.handle);
      if (!o) return true;
      if (o === held || o.noPlayerCollide) return false;
      if (o.type === 'balloonobj') return false;
      return true;
    });
    const m = this.cc.computedMovement();
    const wasGrounded = this.grounded;
    this.grounded = this.cc.computedGrounded();
    const t = this.body.translation();
    const np = { x: t.x + m.x + carry.x, y: t.y + m.y + carry.y, z: t.z + m.z + carry.z };
    if (onPlatform) {
      // ride the deck: feet pinned just above it (outside the controller's skin) so we can walk freely
      const deckY = this.groundHitY + carry.y + HALF_H + RADIUS + 0.045;
      if (np.y < deckY || desired.y <= 0) np.y = deckY;
      this.grounded = true;
    }
    // step up onto low ledges (curbs, parapets, lift edges) when walking into them
    if ((wasGrounded || onPlatform) && wish.lengthSq() > 0.01 && this.vel.y <= 0.5) {
      const hd = Math.hypot(desired.x - pd.x - carry.x, desired.z - pd.z - carry.z);
      const hm = Math.hypot(m.x - pd.x, m.z - pd.z);
      if (hd > 1e-3 && hm < hd * 0.5) {
        const st = this.tryStep(wish.clone().normalize(), np);
        if (st) { np.x = st.x; np.y = st.y; np.z = st.z; }
        else if (hm < hd * 0.2) {
          // snagged on a floor seam (only floor contacts): pop up a hair and keep walking
          let floorOnly = this.cc.numComputedCollisions() > 0;
          for (let i = 0; i < this.cc.numComputedCollisions() && floorOnly; i++) {
            const k = this.cc.computedCollision(i);
            if (!k || !k.normal1 || k.normal1.y < 0.7) floorOnly = false;
          }
          if (floorOnly) {
            const c = { x: np.x + (desired.x - carry.x - m.x), y: np.y + 0.025, z: np.z + (desired.z - carry.z - m.z) };
            if (this.capsuleFree(c)) { np.x = c.x; np.y = c.y; np.z = c.z; }
          }
        }
      }
    }
    this.body.setNextKinematicTranslation(np);
    this.pos.set(np.x, np.y - HALF_H - RADIUS, np.z);
    // velocity corrections
    if (desired.y > 0 && m.y < desired.y * 0.5) this.vel.y = Math.min(this.vel.y, 0);
    for (const ax of ['x', 'z']) {
      const de = desired[ax] - pd[ax];
      const got = m[ax] - pd[ax];
      if (Math.abs(de) > 1e-4 && got / de < 0.85) this.vel[ax] = got / dt;
    }
    if (this.grounded) {
      if (!wasGrounded) this.onLand(-this.vel.y);
      if (this.vel.y < 0) this.vel.y = 0;
      this.coyote = 0.12;
      this.lastGroundY = this.pos.y;
      this.airTime = 0;
      this.springLaunch = false;
    } else this.airTime += dt;
    // what are we standing on
    this.groundObj = null;
    if (this.grounded || this.vel.y <= 0.1) {
      const hit = ph.raycast(V(this.pos.x, this.pos.y + 0.45, this.pos.z), V(0, -1, 0), 0.75, { excludeBody: this.body, groups: groups(0xffff, GROUP.WORLD | GROUP.PROP) });
      if (hit && hit.obj && (hit.obj.kinematic || hit.point.y > this.pos.y - 0.32)) { this.groundObj = hit.obj; this.groundHitY = hit.point.y; }
    }
    // hazards
    this.checkHazards();
    // falling to doom
    const L = this.level;
    if (this.pos.y < L.killY) this.die('fall');
    else if (!this.grounded && this.vel.y < -14 && this.pos.y < this.lastGroundY - 13) this.die('fall');
    else if (this.grounded && Math.abs(this.pos.x) > 8.9 && this.pos.y < L.pathHeightAt(this.pos.z) - 2.5) this.die('fall');
    // held object drive
    if (this.holding) this.driveHeld(dt);
  }

  tryStep(dir, np) {
    const ph = ctx.physics;
    const feetY = np.y - HALF_H - RADIUS;
    const MAXH = 0.56;
    for (const reach of [RADIUS + 0.1, RADIUS + 0.28]) {
      const from = V(np.x + dir.x * reach, feetY + MAXH + 0.06, np.z + dir.z * reach);
      const hit = ph.raycast(from, V(0, -1, 0), MAXH + 0.06, { excludeBody: this.body, groups: F_PLAYER_MOVE, predicate: (o) => !o || (o !== this.holding && !o.crew && o.type !== 'balloonobj' && !o.noPlayerCollide) });
      if (!hit || hit.toi < 1e-3) continue;
      const h = hit.point.y - feetY;
      if (h < 0.05 || h > MAXH || hit.normal.y < 0.7) continue;
      const c = { x: np.x + dir.x * 0.16, y: hit.point.y + 0.05 + HALF_H + RADIUS, z: np.z + dir.z * 0.16 };
      if (this.capsuleFree(c)) return c;
    }
    return null;
  }
  capsuleFree(c) {
    const ph = ctx.physics, R = ctx.RAPIER;
    if (!this.freeShape) this.freeShape = new R.Capsule(HALF_H, RADIUS - 0.03);
    let blocked = false;
    ph.world.intersectionsWithShape(c, { x: 0, y: 0, z: 0, w: 1 }, this.freeShape, (col) => {
      const o = ph.byCollider.get(col.handle);
      if (o && (o === this.obj || o === this.holding || o.crew || o.type === 'balloonobj' || o.noPlayerCollide)) return true;
      blocked = true;
      return false;
    }, undefined, F_PLAYER_MOVE, this.collider);
    return !blocked;
  }

  onLand(v) {
    if (v > 3) {
      this.dipV -= Math.min(5, v * 0.18);
      this.vm.land(v);
      ctx.audio.play('land', Math.min(1, v / 14));
      if (v > 9) ctx.fx.burst(this.pos.clone().add(V(0, 0.05, 0)), 'dust', 8);
    }
    if (v > 17.5) {
      const helmet = ctx.save.data.upgrades.helmet ? 0.7 : 1;
      if (v > 29) this.die('splat');
      else {
        this.hurt((v - 17.5) * 8 * helmet, 'fall');
        this.shake(0.4);
      }
    }
  }

  checkLadder() {
    let on = false;
    const p = this.pos;
    ctx.physics.overlapBall(V(p.x, p.y + 0.9, p.z), 0.55, (o) => {
      if (o.ladder) { on = true; return false; }
    });
    return on;
  }

  checkHazards() {
    const ph = ctx.physics;
    const t = this.body.translation();
    let hitObj = null;
    ph.world.intersectionsWithShape(t, { x: 0, y: 0, z: 0, w: 1 }, this.capsuleShape, (c) => {
      const o = ph.byCollider.get(c.handle);
      if (o && o.hazard) { hitObj = o; return false; }
      return true;
    });
    if (!hitObj) return;
    if (hitObj.hazard === 'car') {
      const dir = hitObj.vel.clone().normalize();
      this.die('car', dir.multiplyScalar(22).add(V(0, 12, 0)));
    } else if (hitObj.hazard === 'ball') {
      if (this.knockCool > ctx.time) return;
      this.knockCool = ctx.time + 0.6;
      const dir = hitObj.vel.clone();
      dir.y = 0;
      dir.normalize();
      this.vel.copy(dir.multiplyScalar(15)).add(V(0, 7, 0));
      this.grounded = false;
      this.hurt(30, 'ball');
      ctx.audio.play('bonk');
      this.shake(0.6);
      ctx.fx.burst(this.pos.clone().add(V(0, 1, 0)), 'star', 10);
    }
  }

  hurt(dmg, cause) {
    if (!this.alive) return;
    if ((cause === 'zap' || cause === 'boom') && ctx.game.useShield()) {
      ctx.fx.burst(this.pos.clone().add(V(0, 1, 0)), 'spark', 30);
      ctx.ui.toast('Sparky\'s safety tip saved you!', 'shield');
      this.vel.y = 6;
      return;
    }
    this.health -= dmg;
    this.regenT = 3.5;
    ctx.ui.damageFlash(Math.min(1, dmg / 60));
    if (this.health <= 0) this.die(cause);
    else ctx.audio.play('oof');
  }

  // ---------------------------------------------------------------- hover / prompts
  updateHover() {
    const cp = this.camPos(), cd = this.camDir();
    const reach = ctx.save.data.upgrades.reach ? 4.6 : 3.7;
    const hit = ctx.physics.raycast(cp, cd, reach, { excludeBody: this.body, predicate: (o) => !o || (o !== this.holding && o.type !== 'player') });
    let h = null;
    if (hit && hit.obj) {
      const o = hit.obj;
      if (o.crew) h = { obj: o, kind: 'crew', toi: hit.toi };
      else if (o.onPull) h = { obj: o, kind: 'lever', toi: hit.toi };
      else if (o.grabbable && o.anchored) h = { obj: o, kind: 'nailed', toi: hit.toi, point: hit.point };
      else if (o.grabbable && o.body && o.body.isDynamic()) h = { obj: o, kind: o.joints.size ? 'nailed' : 'grab', toi: hit.toi, point: hit.point };
    }
    this.hover = h;
    this.aimHit = hit;
  }

  // ---------------------------------------------------------------- actions
  handleActions(dt) {
    const inp = ctx.input;
    this.cool -= dt;
    // tool switching
    for (let i = 0; i < 7; i++) if (inp.consume('slot' + (i + 1)) && this.tools[i]) this.selectTool(i);
    if (inp.mouse.wheel) {
      if (this.holding) {
        this.holdDist = THREE.MathUtils.clamp(this.holdDist - inp.mouse.wheel * 0.25, 1.3, 3.4);
      } else if (this.tools.length) {
        this.selectTool((this.toolIdx + (inp.mouse.wheel > 0 ? 1 : -1) + this.tools.length) % this.tools.length);
      }
    }
    // interact / grab
    const interact = inp.consume('interact') || inp.consume('interactTouch');
    const grabBtn = inp.consume('grab');
    if (interact || grabBtn) {
      const L = this.level;
      const o = L.currentObjective();
      if (interact && L.nearClock && o && o.punch && !this.holding) {
        // handled by the level (punch clock)
      } else if (this.holding) this.drop();
      else if (this.hover) {
        const h = this.hover;
        if (h.kind === 'grab') this.grab(h.obj, h.toi);
        else if (h.kind === 'nailed') { ctx.ui.toast('It\'s nailed down! Smack it with the hammer to pry it loose.'); ctx.audio.play('nope'); }
        else if (h.kind === 'lever') h.obj.onPull();
        else if (h.kind === 'crew') h.obj.crew.highFive();
      }
    }
    if (inp.consume('grabRelease') && this.holding && this.grabbedByMouse && ctx.input.mouse.right === false) {
      // RMB released -> drop (hold-to-carry style)
      this.drop();
    }
    if (this.holding) {
      if (inp.consume('rotate')) this.rotateHeld('y');
      if (inp.consume('flip')) this.rotateHeld('x');
      if (inp.consume('throw')) this.drop(true);
    }
    // fire
    const t = this.tool;
    if (!t) return;
    const auto = t.id === 'nailgun';
    const pressed = inp.consume('fire');
    if ((pressed || (auto && inp.fireHeld())) && this.cool <= 0) this.useTool(t);
    // pending hammer hit
    if (this.hammerPending >= 0) {
      this.hammerPending -= dt;
      if (this.hammerPending < 0) this.hammerHit();
    }
  }

  selectTool(i) {
    if (i === this.toolIdx) return;
    this.toolIdx = i;
    this.vm.setTool(this.tools[i].id);
    ctx.audio.play('switch');
    ctx.ui.updateHotbar();
  }

  useTool(t) {
    const id = t.id;
    if (t.charges !== null && t.charges <= 0) {
      ctx.audio.play('nope');
      ctx.ui.toast('Out of ' + TOOLS[id].name + '!');
      this.cool = 0.4;
      return;
    }
    let used = false;
    switch (id) {
      case 'nailgun': used = this.fireNail(); this.cool = ctx.save.data.upgrades.nailrate ? 0.12 : 0.2; break;
      case 'hammer': this.vm.doSwing(); this.hammerPending = 0.17; this.cool = 0.48; ctx.audio.play('whoosh'); used = true; break;
      case 'plunger': used = this.firePlunger(); this.cool = 0.5; break;
      case 'grapple': used = this.fireGrapple(); this.cool = 0.4; break;
      case 'balloon': used = this.useBalloon(); this.cool = 0.45; break;
      case 'dynamite': used = this.throwDynamite(); this.cool = 0.7; break;
      case 'spring': used = this.placeSpring(); this.cool = 0.5; break;
    }
    if (used && t.charges !== null) {
      t.charges--;
      ctx.ui.updateHotbar();
    }
  }

  // ---------------------------------------------------------------- nail gun
  fireNail() {
    const ph = ctx.physics;
    const cp = this.camPos(), cd = this.camDir();
    this.vm.fire(0.6);
    this.shake(0.05);
    ctx.audio.play('nail');
    // balloons first
    if (this.popBalloonOnRay(cp, cd, 6)) return true;
    const reach = ctx.save.data.upgrades.reach ? 5.4 : 4.4;
    const held = this.holding;
    // holding something: nail it to whatever it touches
    if (held) {
      const B = this.touching(held);
      const onHeld = ph.raycast(cp, cd, reach, { predicate: (o) => o === held });
      const P = onHeld ? onHeld.point : held.currP.clone();
      if (B) {
        this.drop(false, true);
        this.nailTogether(held, B, P, cd);
        return true;
      }
      ctx.ui.hint('Hold it against the roof or another piece, then fire to nail it!', 'holdnail');
      ctx.fx.burst(P, 'spark', 4);
      return true;
    }
    const hit = ph.raycast(cp, cd, reach, { excludeBody: this.body, predicate: (o) => !o || o.type !== 'player' });
    if (!hit) {
      ctx.fx.tracer(cp.clone().addScaledVector(cd, 0.6).add(V(0, -0.1, 0)), cp.clone().addScaledVector(cd, 8));
      return true;
    }
    const A = hit.obj || ph.levelObj;
    const P = hit.point;
    if (A.onToolHit) { A.onToolHit('nailgun', P); return true; }
    if (A.crew) { A.crew.onHit('nail', cd); return true; }
    if (A.hazard) { ctx.fx.burst(P, 'spark', 6); return true; }
    let B = null;
    const hit2 = ph.raycast(P.clone().addScaledVector(cd, 0.015), cd, 0.7, { excludeBody: A.body && !isStatic(A) ? A.body : undefined, predicate: (o) => o && o !== A && o.type !== 'player' && !o.crew && !o.hazard && !o.onToolHit });
    if (hit2) B = hit2.obj;
    if (!B || (isStatic(A) && isStatic(B))) {
      B = null;
      ph.overlapBall(P, 0.24, (o) => {
        if (o !== A && o.type !== 'player' && !o.crew && !o.hazard && !o.onToolHit && !(isStatic(A) && isStatic(o))) { B = o; return false; }
      });
    }
    if (B && isStatic(A) && isStatic(B)) B = null;
    if (B && A !== B) {
      this.nailTogether(A, B, P, cd);
    } else {
      ctx.fx.burst(P, 'spark', 7);
      this.addNailVisual(A, P, cd, isStatic(A));
      if (!isStatic(A)) A.body.applyImpulseAtPoint({ x: cd.x * 0.6, y: cd.y * 0.6, z: cd.z * 0.6 }, P, true);
      if (A.board) ctx.audio.play('thunk', 0.5);
    }
    return true;
  }

  // what is this object touching? (prefers the building / anchored pieces)
  touching(o) {
    const ph = ctx.physics, R = ctx.RAPIER;
    let best = null;
    for (const c of o.colliders) {
      let shape = null;
      const he = c.halfExtents ? c.halfExtents() : null;
      if (he && he.x !== undefined) shape = new R.Cuboid(he.x + 0.14, he.y + 0.14, he.z + 0.14);
      else if (c.radius) shape = new R.Ball(c.radius() + 0.14);
      if (!shape) continue;
      ph.world.intersectionsWithShape(c.translation(), c.rotation(), shape, (c2) => {
        const o2 = ph.byCollider.get(c2.handle);
        if (!o2 || o2 === o || o2.type === 'player' || o2.crew || o2.hazard || o2.onToolHit || o2.type === 'balloonobj') return true;
        if (!best || (isStatic(o2) && !isStatic(best))) best = o2;
        return true;
      });
    }
    return best;
  }

  // join A and B. Anything nailed to the building (or to an anchored piece) becomes rock solid.
  nailTogether(A, B, P, cd) {
    const ph = ctx.physics;
    ctx.fx.burst(P, 'spark', 7);
    ctx.fx.burst(P, 'chip', 4, A.type === 'beam' || B.type === 'beam' ? '#9aa3ae' : '#d9a066');
    const sA = isStatic(A), sB = isStatic(B);
    let fresh = false;
    if (sA || sB) {
      const dyn = sA ? B : A;
      if (dyn.body && dyn.body.isDynamic()) { this.anchor(dyn, sA ? A : B); fresh = true; }
    } else if (!ph.jointBetween(A, B)) {
      ph.nail(A, B, P);
      fresh = true;
    }
    this.addNailVisual(sA ? B : A, P, cd, sA);
    if (fresh) {
      ctx.audio.play('thunk');
      ctx.ui.popup('NAILED!', P);
      this.stats.nails++;
      ctx.game.onNailed();
    } else ctx.audio.play('thunk', 0.6);
  }
  anchor(o, to) {
    const ph = ctx.physics;
    // everything jointed to it gets anchored too (a whole nailed-together raft)
    const group = new Set([o]);
    const stack = [o];
    while (stack.length) {
      const q = stack.pop();
      for (const j of q.joints) {
        const other = j.a === q ? j.b : j.a;
        if (!group.has(other) && other.body && other.body.isDynamic()) { group.add(other); stack.push(other); }
      }
    }
    for (const q of group) {
      for (const j of [...q.joints]) ph.removeJoint(j);
      q.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
      q.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
      q.body.setBodyType(ctx.RAPIER.RigidBodyType.Fixed, true);
      q.fixed = true;
      q.anchored = true;
      ph.setGroups(q, q.debris ? G_DEBRIS : G_PROP);
      const t = q.body.translation(), r = q.body.rotation();
      q.currP.set(t.x, t.y, t.z);
      q.currQ.set(r.x, r.y, r.z, r.w);
      q.prevP.copy(q.currP);
      q.prevQ.copy(q.currQ);
      if (q.mesh) { q.mesh.position.copy(q.currP); q.mesh.quaternion.copy(q.currQ); }
      if (q.balloons && q.balloons.length) for (let i = q.balloons.length - 1; i >= 0; i--) this.popBalloon(q, i);
    }
  }
  unanchor(o) {
    if (!o.anchored) return;
    o.anchored = false;
    ctx.physics.makeDynamic(o);
    o.body.wakeUp();
  }

  addNailVisual(o, P, dir, intoStatic) {
    const G = propGeos();
    const nail = new THREE.Mesh(G.nail, M.vcMetal());
    const q = new THREE.Quaternion().setFromUnitVectors(V(0, -1, 0), dir.clone().normalize());
    nail.quaternion.copy(q);
    nail.position.copy(P).addScaledVector(dir, -0.004);
    if (o && o.mesh && o.body && (!o.body.isFixed() || o.anchored) && o.type !== 'world') {
      o.mesh.updateMatrixWorld();
      const inv = o.mesh.matrixWorld.clone().invert();
      nail.applyMatrix4(inv);
      o.mesh.add(nail);
      o.nails.push(nail);
    } else {
      this.level.group.add(nail);
    }
    this.nails.push(nail);
    if (this.nails.length > 350) {
      const old = this.nails.shift();
      if (old.parent) old.parent.remove(old);
    }
  }
  updateNails() {}

  // ---------------------------------------------------------------- hammer
  hammerHit() {
    const ph = ctx.physics;
    const cp = this.camPos(), cd = this.camDir();
    if (this.popBalloonOnRay(cp, cd, 2.8)) return;
    let hit = ph.raycast(cp, cd, 2.7, { excludeBody: this.body, predicate: (o) => !o || o.type !== 'player' });
    let o = hit && hit.obj;
    let P = hit ? hit.point : cp.clone().addScaledVector(cd, 1.5);
    if (!hit || !o || o.type === 'world') {
      // generous sweep for dynamic things
      let best = null;
      ph.overlapBall(cp.clone().addScaledVector(cd, 1.4), 0.6, (q) => {
        if (q.type !== 'player' && q.type !== 'world' && (q.crew || q.breakable || (q.body && q.body.isDynamic()))) { best = q; return false; }
      });
      if (best) { o = best; P = best.currP.clone(); hit = true; }
    }
    const strong = ctx.game.hasPerk('strong') ? 1.6 : 1;
    if (!hit) return;
    if (o && o.onToolHit) { o.onToolHit('hammer', P); return; }
    this.shake(0.22);
    if (o && o.anchored) {
      this.unanchor(o);
      for (const n of o.nails) n.parent && n.parent.remove(n);
      o.nails = [];
      ctx.ui.popup('PRIED LOOSE!', P);
      ctx.audio.play('pry');
      o.body.applyImpulseAtPoint({ x: cd.x * 2 * Math.sqrt(o.body.mass()), y: 2 * Math.sqrt(o.body.mass()), z: cd.z * 2 * Math.sqrt(o.body.mass()) }, P, true);
      return;
    }
    if (!o || o.type === 'world' || (o.body && o.body.isFixed() && !o.breakable)) {
      ctx.audio.play('clank');
      ctx.fx.burst(P, 'spark', 10);
      ctx.fx.burst(P, 'dust', 3);
      return;
    }
    if (o.crew) { o.crew.knock(cd.clone().multiplyScalar(9 * strong).add(V(0, 5, 0))); ctx.audio.play('bonk'); return; }
    if (o.breakable === 'hammer') { this.breakBoard(o, cd, strong); return; }
    if (o.body && o.body.isDynamic()) {
      if (o.joints.size) {
        for (const j of [...o.joints]) ph.removeJoint(j);
        for (const n of o.nails) n.parent && n.parent.remove(n);
        o.nails = [];
        ctx.ui.popup('PRIED LOOSE!', P);
        ctx.audio.play('pry');
      } else ctx.audio.play(o.type === 'beam' ? 'clank' : 'wood');
      const m = Math.sqrt(o.body.mass());
      o.body.applyImpulseAtPoint({ x: cd.x * 5 * m * strong, y: (cd.y * 5 + 2) * m * strong, z: cd.z * 5 * m * strong }, P, true);
      ctx.fx.burst(P, 'chip', 6, '#d9a066');
      ctx.fx.burst(P, 'star', 4);
    }
  }

  breakBoard(o, dir, strong = 1) {
    const ph = ctx.physics;
    ph.makeDynamic(o);
    o.breakable = false;
    o.debris = true;
    ph.setGroups(o, G_DEBRIS);
    // boards burst off the frame: back toward the player and out to the sides, spinning
    const m = o.body.mass();
    const side = V(-dir.z, 0, dir.x).multiplyScalar((Math.random() < 0.5 ? -1 : 1) * (2.5 + Math.random() * 2.5));
    const iv = side.addScaledVector(V(dir.x, 0, dir.z), -(2 + Math.random() * 2) * strong).add(V(0, 5 + Math.random() * 2.5, 0));
    o.body.setLinvel({ x: iv.x, y: iv.y, z: iv.z }, true);
    o.body.setAngvel({ x: (Math.random() - 0.5) * 14, y: (Math.random() - 0.5) * 10, z: (Math.random() - 0.5) * 14 }, true);
    void m;
    ctx.audio.play('crack');
    ctx.fx.burst(o.currP.clone(), 'chip', 18, '#d9a066');
    ctx.fx.burst(o.currP.clone(), 'dust', 6);
    this.stats.smashed++;
    ctx.ui.popup('SMASH!', o.currP.clone());
    ctx.game.onSmash();
    setTimeout(() => { if (!o.removed) ctx.physics.remove(o); }, 7000);
  }

  // ---------------------------------------------------------------- plunger
  firePlunger() {
    const ph = ctx.physics;
    const cp = this.camPos(), cd = this.camDir();
    const hit = ph.raycast(cp, cd, 30, { excludeBody: this.body, predicate: (o) => !o || o.type !== 'player' });
    this.vm.fire(1.1);
    ctx.audio.play('plunger');
    const from = cp.clone().addScaledVector(cd, 0.5).add(V(0, -0.15, 0));
    const to = hit ? hit.point : cp.clone().addScaledVector(cd, 30);
    ctx.fx.plungerShot(from, to, () => {
      if (!hit || !hit.obj) return;
      const o = hit.obj;
      if (o.onToolHit) { o.onToolHit('plunger', hit.point); return; }
      if (o.onPull) { o.onPull(); ctx.audio.play('suction'); return; }
      if (o.crew) { o.crew.knock(cd.clone().multiplyScalar(-8).add(V(0, 4, 0))); return; }
      if (o.anchored) { ctx.audio.play('nope'); ctx.ui.popup('NAILED DOWN', hit.point, 'small'); return; }
      if (o.body && o.body.isDynamic()) {
        if (o.joints.size) { for (const j of [...o.joints]) ph.removeJoint(j); }
        const toMe = this.pos.clone().add(V(0, 1.2, 0)).sub(o.currP);
        const d = toMe.length();
        toMe.normalize().multiplyScalar(Math.min(16, 4 + d * 1.1));
        toMe.y += 3 + d * 0.15;
        o.body.setLinvel({ x: toMe.x, y: toMe.y, z: toMe.z }, true);
        ctx.audio.play('suction');
      }
    });
    return true;
  }

  // ---------------------------------------------------------------- grapple
  fireGrapple() {
    const ph = ctx.physics;
    const cp = this.camPos(), cd = this.camDir();
    const hit = ph.raycast(cp, cd, 34, { excludeBody: this.body, predicate: (o) => !o || (o.type !== 'player' && !o.crew) });
    this.vm.fire(1.2);
    if (!hit) { ctx.audio.play('nope'); ctx.ui.toast('Nothing to hook onto!'); return false; }
    const o = hit.obj;
    if (o && o.body && o.body.isDynamic() && o.body.mass() < 120) {
      const toMe = this.pos.clone().add(V(0, 1.2, 0)).sub(o.currP).normalize().multiplyScalar(15);
      o.body.setLinvel({ x: toMe.x, y: toMe.y + 4, z: toMe.z }, true);
      ctx.audio.play('grapple');
      return true;
    }
    this.endGrapple();
    const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 1, 5), new THREE.MeshStandardMaterial({ color: '#e9d7a8', roughness: 0.8 }));
    const hook = new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.035, 6, 12), M.steel());
    hook.position.copy(hit.point);
    this.level.group.add(rope, hook);
    this.grapple = { point: hit.point.clone(), t: 0, pulling: false, rope, hook, fly: 0 };
    ctx.audio.play('grapple');
    this.shake(0.1);
    setTimeout(() => { if (this.grapple) { this.grapple.pulling = true; this.grounded = false; this.vel.y = Math.max(this.vel.y, 3); } }, 120);
    return true;
  }
  endGrapple() {
    if (!this.grapple) return;
    const g = this.grapple;
    g.rope.parent && g.rope.parent.remove(g.rope);
    g.hook.parent && g.hook.parent.remove(g.hook);
    this.grapple = null;
  }
  updateGrappleVisual() {
    const g = this.grapple;
    if (!g) return;
    const from = this.camera.position.clone().add(V(0, -0.25, 0)).addScaledVector(V(Math.cos(this.yaw), 0, -Math.sin(this.yaw)), 0.25);
    const mid = from.clone().add(g.point).multiplyScalar(0.5);
    g.rope.position.copy(mid);
    g.rope.scale.y = from.distanceTo(g.point);
    g.rope.lookAt(g.point);
    g.rope.rotateX(Math.PI / 2);
  }

  // ---------------------------------------------------------------- balloons
  useBalloon() {
    const ph = ctx.physics;
    const cp = this.camPos(), cd = this.camDir();
    const hit = ph.raycast(cp, cd, 6, { excludeBody: this.body, predicate: (o) => !o || o.type !== 'player' });
    this.vm.fire(0.5);
    ctx.audio.play('inflate');
    if (hit && hit.obj && hit.obj.body && hit.obj.body.isDynamic() && !hit.obj.crew) {
      this.attachBalloon(hit.obj);
      return true;
    }
    if (hit && hit.obj && hit.obj.crew) { hit.obj.crew.balloonRide(); return true; }
    // self lift
    if (this.balloonTime <= 0) this.balloonBaseY = this.floatDown > 0 ? Math.min(this.pos.y, this.balloonBaseY) : this.pos.y;
    if (this.deflate) { this.deflate.g.scale.setScalar(1); this.deflate = null; this.floatDown = 0; }
    this.balloonTime += 5.5;
    this.grounded = false;
    this.vel.y = Math.max(this.vel.y, 3);
    const g = this.makeBalloonMesh();
    this.level.group.add(g);
    this.selfBalloons.push({ g, off: V((Math.random() - 0.5) * 0.8, 0, (Math.random() - 0.5) * 0.8), ph: Math.random() * 6 });
    this.stats.balloons++;
    ctx.ui.toast(ctx.mobile ? 'Wheee! Steer with the stick, JUMP to let go' : 'Wheee! WASD to steer, SPACE to let go');
    return true;
  }
  makeBalloonMesh(color) {
    const G = propGeos();
    const col = color || BALLOON_COLORS[Math.floor(Math.random() * BALLOON_COLORS.length)];
    const mat = new THREE.MeshStandardMaterial({ color: col, roughness: 0.25, metalness: 0.05, emissive: col, emissiveIntensity: 0.12 });
    const g = new THREE.Group();
    const b = new THREE.Mesh(G.balloon.body, mat);
    b.castShadow = true;
    const k = new THREE.Mesh(G.balloon.knot, mat);
    g.add(b, k);
    const str = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 1, 4), new THREE.MeshBasicMaterial({ color: '#ffffff' }));
    g.add(str);
    g.userData.str = str;
    return g;
  }
  attachBalloon(o) {
    const g = this.makeBalloonMesh();
    this.level.group.add(g);
    o.balloons.push({ g, life: 28, ph: Math.random() * 6, off: V((Math.random() - 0.5) * 0.5, 0, (Math.random() - 0.5) * 0.5) });
    o.body.wakeUp();
    if (!this.flyBalloons.includes(o)) this.flyBalloons.push(o);
    this.stats.balloons++;
  }
  balloonForces(dt) {
    for (const o of this.flyBalloons) {
      if (o.removed || !o.balloons.length) continue;
      const m = o.body.mass();
      const lift = 16 * m * 0.62 * o.balloons.length;
      const v = o.body.linvel();
      const f = v.y > 2.4 ? 0.7 : 1;
      o.body.applyImpulse({ x: 0, y: lift * f * dt, z: 0 }, true);
      o.body.setLinearDamping(0.6);
    }
    this.flyBalloons = this.flyBalloons.filter((o) => !o.removed && o.balloons.length);
  }
  updateBalloonsVisual(dt) {
    const t = ctx.time;
    for (const o of this.flyBalloons) {
      for (let i = o.balloons.length - 1; i >= 0; i--) {
        const b = o.balloons[i];
        b.life -= dt;
        const anchor = o.mesh.position;
        const top = anchor.clone().add(V(b.off.x + Math.sin(t * 1.3 + b.ph) * 0.2, 1.7, b.off.z + Math.cos(t * 1.1 + b.ph) * 0.2));
        b.g.position.copy(top);
        const str = b.g.userData.str;
        const local = anchor.clone().sub(top);
        str.position.copy(local.clone().multiplyScalar(0.5));
        str.scale.y = local.length();
        str.lookAt(anchor);
        str.rotateX(Math.PI / 2);
        if (b.life <= 0) this.popBalloon(o, i);
      }
    }
    // self balloons follow above head
    const p = this.pos;
    this.selfBalloons.forEach((b, i) => {
      const top = V(p.x + b.off.x + Math.sin(t * 1.5 + b.ph) * 0.15, p.y + 3.3 + i * 0.25, p.z + b.off.z + Math.cos(t * 1.2 + b.ph) * 0.15);
      b.g.position.copy(top);
      const anchor = V(p.x, p.y + 1.6, p.z);
      const str = b.g.userData.str;
      const local = anchor.clone().sub(top);
      str.position.copy(local.clone().multiplyScalar(0.5));
      str.scale.y = local.length();
      str.lookAt(anchor);
      str.rotateX(Math.PI / 2);
    });
  }
  popBalloon(o, i) {
    const b = o.balloons[i];
    ctx.fx.burst(b.g.position.clone(), 'confetti', 14);
    ctx.audio.play('pop');
    b.g.parent && b.g.parent.remove(b.g);
    o.balloons.splice(i, 1);
    if (!o.balloons.length) o.body.setLinearDamping(0.1);
  }
  letGoBalloons() {
    const keep = this.selfBalloons.pop();
    this.popSelfBalloons();
    this.balloonTime = 0;
    if (keep) {
      this.selfBalloons = [keep];
      this.deflate = keep;
      this.floatDown = 4;
      ctx.audio.play('whoosh', 0.4);
    }
  }
  popSelfBalloons() {
    this.deflate = null;
    this.floatDown = 0;
    for (const b of this.selfBalloons) {
      ctx.fx.burst(b.g.position.clone(), 'confetti', 14);
      b.g.parent && b.g.parent.remove(b.g);
    }
    if (this.selfBalloons.length) ctx.audio.play('pop');
    this.selfBalloons = [];
    this.balloonTime = 0;
  }
  popBalloonOnRay(cp, cd, maxD) {
    for (const o of this.flyBalloons) {
      for (let i = 0; i < o.balloons.length; i++) {
        const c = o.balloons[i].g.position.clone().add(V(0, 0.4, 0));
        const toC = c.clone().sub(cp);
        const t = toC.dot(cd);
        if (t < 0 || t > maxD) continue;
        if (toC.addScaledVector(cd, -t).length() < 0.38) { this.popBalloon(o, i); return true; }
      }
    }
    return false;
  }

  // ---------------------------------------------------------------- dynamite
  throwDynamite() {
    const lvl = this.level;
    const cp = this.camPos(), cd = this.camDir();
    const m = new THREE.Mesh(propGeos().dynamite, M.vcFlat());
    const p = cp.clone().addScaledVector(cd, 0.7).add(V(0, -0.15, 0));
    const o = lvl.addMeshObj(m, p, null, [{ type: 'box', h: [0.11, 0.2, 0.11] }], { density: 200, ccd: true, restitution: 0.3 }, { type: 'dynamite', grabbable: true });
    const v = cd.clone().multiplyScalar(13 * (ctx.game.hasPerk('strong') ? 1.2 : 1)).add(V(0, 3.2, 0)).add(this.vel.clone().multiplyScalar(0.5));
    o.body.setLinvel({ x: v.x, y: v.y, z: v.z }, true);
    o.body.setAngvel({ x: Math.random() * 8, y: Math.random() * 4, z: Math.random() * 8 }, true);
    this.vm.doThrow();
    ctx.audio.play('fuse');
    const spark = new THREE.PointLight('#ffb030', 3, 3);
    spark.position.set(0, 0.3, 0);
    m.add(spark);
    let fuse = 2.4, stuck = false;
    const tick = (dt) => {
      if (o.removed) return true;
      fuse -= dt;
      // sticky dynamite: it grabs onto walls and roofs it hits
      if (!stuck && o.body.isDynamic() && this.holding !== o) {
        const vel = o.body.linvel();
        const sp = Math.hypot(vel.x, vel.y, vel.z);
        if (sp > 1.5) {
          const dir = V(vel.x / sp, vel.y / sp, vel.z / sp);
          const hit = ctx.physics.raycast(o.currP, dir, sp * Math.min(dt, 0.1) * 1.6 + 0.25, { excludeBody: o.body, predicate: (q) => !q || (q.type !== 'player' && !q.crew && q.type !== 'dynamite') });
          if (hit && (isStatic(hit.obj || ctx.physics.levelObj)) && Math.abs(hit.normal.y) < 0.6) {
            stuck = true;
            const sp2 = hit.point.clone().addScaledVector(hit.normal, 0.12);
            o.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
            o.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
            o.body.setTranslation({ x: sp2.x, y: sp2.y, z: sp2.z }, true);
            o.body.setBodyType(ctx.RAPIER.RigidBodyType.Fixed, true);
            o.fixed = true;
            o.currP.copy(sp2); o.prevP.copy(sp2);
            o.mesh.position.copy(sp2);
            ctx.audio.play('thunk', 0.6);
            ctx.ui.popup('STUCK!', sp2);
          }
        }
      }
      spark.intensity = 2 + Math.random() * 3;
      if (Math.random() < 0.6) ctx.fx.burst(o.mesh.localToWorld(V(0.02, 0.32, 0)), 'ember', 1);
      if (fuse <= 0) {
        const pos = o.currP.clone();
        if (this.holding === o) this.drop();
        ctx.physics.remove(o);
        ctx.game.explode(pos, 1);
        return true;
      }
      return false;
    };
    ctx.game.addTicker(tick);
    return true;
  }

  // ---------------------------------------------------------------- spring pad
  placeSpring() {
    const ph = ctx.physics;
    const cp = this.camPos(), cd = this.camDir();
    let hit = ph.raycast(cp, cd, 5.5, { excludeBody: this.body, predicate: (o) => !o || o.type !== 'player' });
    if (!hit || hit.normal.y < 0.6) {
      const p2 = cp.clone().addScaledVector(V(cd.x, 0, cd.z).normalize(), 2.2);
      hit = ph.raycast(p2, V(0, -1, 0), 4, { excludeBody: this.body });
    }
    if (!hit || hit.normal.y < 0.6) { ctx.ui.toast('Aim at the floor to place it!'); ctx.audio.play('nope'); return false; }
    const m = new THREE.Mesh(propGeos().springpad, M.vc());
    const p = hit.point.clone();
    const o = this.level.addMeshObj(m, p, null, [{ type: 'box', h: [0.55, 0.25, 0.55], p: [0, 0.25, 0] }], { kind: 'fixed' }, { type: 'spring' });
    o.data.squash = 0;
    ctx.game.addTicker((dt) => {
      if (o.removed) return true;
      o.data.squash = Math.max(0, o.data.squash - dt * 4);
      const s = 1 - Math.sin(o.data.squash * Math.PI) * 0.35;
      m.scale.set(1 + (1 - s) * 0.4, s, 1 + (1 - s) * 0.4);
      return false;
    });
    ctx.audio.play('clank');
    ctx.fx.burst(p, 'dust', 6);
    this.vm.doThrow();
    return true;
  }

  // ---------------------------------------------------------------- grab
  grab(o, dist) {
    this.holding = o;
    this.grabbedByMouse = ctx.input.mouse.right;
    this.holdDist = THREE.MathUtils.clamp((dist || 2) + 0.3, 1.6, 2.8);
    const yq = new THREE.Quaternion().setFromAxisAngle(UP, this.yaw);
    this.holdRel = yq.clone().invert().multiply(o.currQ.clone());
    // long pieces snap flat to the nearest 90 deg of the view so bridges line up nicely
    if (o.type === 'plank' || o.type === 'beam') {
      const ax = V(1, 0, 0).applyQuaternion(this.holdRel);
      const a = Math.round(Math.atan2(-ax.z, ax.x) / (Math.PI / 2)) * (Math.PI / 2);
      this.holdRel.setFromAxisAngle(UP, a);
    }
    o.body.setGravityScale(0, true);
    o.body.setLinearDamping(4);
    o.body.setAngularDamping(6);
    ctx.physics.setGroups(o, G_HELD);
    o.body.wakeUp();
    this.holdStuck = 0;
    ctx.audio.play('grab');
  }
  drop(throwIt = false, quiet = false) {
    const o = this.holding;
    if (!o) return;
    this.holding = null;
    if (o.removed) return;
    o.body.setGravityScale(1, true);
    o.body.setLinearDamping(o.balloons.length ? 0.6 : 0.1);
    o.body.setAngularDamping(0.3);
    ctx.physics.setGroups(o, o.debris ? G_DEBRIS : G_PROP);
    if (throwIt) {
      const cd = this.camDir();
      const m = o.body.mass();
      const sp = Math.min(15, 70 / Math.sqrt(m)) * (ctx.game.hasPerk('strong') ? 1.4 : 1);
      o.body.setLinvel({ x: cd.x * sp + this.vel.x, y: cd.y * sp + 2, z: cd.z * sp + this.vel.z }, true);
      this.vm.doThrow();
      ctx.audio.play('whoosh');
    } else if (!quiet) {
      const v = o.body.linvel();
      o.body.setLinvel({ x: v.x * 0.5, y: Math.min(v.y, 1) * 0.5, z: v.z * 0.5 }, true);
      ctx.audio.play('drop');
    }
  }
  rotateHeld(axis) {
    const q = new THREE.Quaternion().setFromAxisAngle(axis === 'y' ? UP : V(1, 0, 0), Math.PI / 2);
    this.holdRel.premultiply(q);
    ctx.audio.play('switch');
  }
  driveHeld(dt) {
    const o = this.holding;
    if (o.removed) { this.holding = null; return; }
    if (o.joints.size) { this.drop(false, true); return; }
    const cp = this.camera.position;
    const cd = this.camDir();
    const target = cp.clone().addScaledVector(cd, this.holdDist);
    if (target.y < this.pos.y + 0.06) target.y = this.pos.y + 0.06;
    const p = o.currP;
    const diff = target.clone().sub(p);
    const gain = o.heavy ? 9 : 15;
    const v = diff.multiplyScalar(gain);
    const max = o.heavy ? 9 : 18;
    if (v.length() > max) v.setLength(max);
    if (ctx.game.butterfingers) v.add(V(Math.sin(ctx.time * 7) * 1.5, Math.sin(ctx.time * 9) * 1.2, Math.cos(ctx.time * 6) * 1.5));
    o.body.setLinvel({ x: v.x, y: v.y, z: v.z }, true);
    const yq = new THREE.Quaternion().setFromAxisAngle(UP, this.yaw);
    const qt = yq.multiply(this.holdRel);
    const qc = o.currQ.clone();
    const qe = qt.multiply(qc.invert());
    if (qe.w < 0) { qe.x *= -1; qe.y *= -1; qe.z *= -1; qe.w *= -1; }
    const ang = 2 * Math.acos(Math.min(1, qe.w));
    const sn = Math.sqrt(1 - qe.w * qe.w);
    const w = sn > 1e-4 ? V(qe.x / sn, qe.y / sn, qe.z / sn).multiplyScalar(ang * (o.heavy ? 8 : 13)) : V();
    if (w.length() > 14) w.setLength(14);
    o.body.setAngvel({ x: w.x, y: w.y, z: w.z }, true);
    if (p.distanceTo(target) > 2.6) {
      this.holdStuck += dt;
      if (this.holdStuck > 0.35) this.drop();
    } else this.holdStuck = 0;
  }

  // ---------------------------------------------------------------- death & balloon revive
  die(cause, launch) {
    if (!this.alive) return;
    this.alive = false;
    this.deathT = 0;
    this.deathCause = cause;
    this.drop(false, true);
    this.endGrapple();
    this.popSelfBalloons();
    this.lives--;
    this.stats.deaths++;
    this.health = 0;
    ctx.ui.damageFlash(1, true);
    this.shake(0.7);
    const sound = { car: 'honk', zap: 'zap', boom: 'boom', ball: 'bonk', splat: 'splat', fall: 'scream' }[cause] || 'oof';
    ctx.audio.play(sound);
    if (cause !== 'fall') setTimeout(() => ctx.audio.play('oof'), 120);
    if (cause === 'zap') ctx.fx.zap(this.pos.clone().add(V(0, 1, 0)), 1.6);
    const g = this.getGhost();
    g.group.visible = true;
    g.group.position.copy(this.pos);
    g.group.rotation.set(0, this.yaw + Math.PI, 0);
    g.anim.state = cause === 'fall' ? 'fall' : 'dead';
    g.anim.setExpression(cause === 'fall' ? 'scared' : 'ko', 99);
    this.ghostVel = launch ? launch.clone() : this.vel.clone();
    if (cause === 'zap') this.ghostVel.set(0, 4, 0);
    if (cause === 'boom' && !launch) this.ghostVel.y = 12;
    this.ghostSpin = cause === 'car' || cause === 'boom' ? 9 : 0;
    this.deathCamPos = this.camera.position.clone();
    this.deathLook = this.pos.clone();
    this.balloonG = null;
    ctx.game.onPlayerDeath(cause);
  }
  getGhost() {
    const key = JSON.stringify(this.look);
    if (!this.ghost || this.ghostKey !== key) {
      if (this.ghost) this.ghost.group.parent && this.ghost.group.parent.remove(this.ghost.group);
      this.ghost = createWorker(this.look);
      this.ghostKey = key;
    }
    if (this.ghost.group.parent !== ctx.scene) ctx.scene.add(this.ghost.group);
    return this.ghost;
  }
  ghostHide() {
    if (this.ghost) this.ghost.group.visible = false;
    if (this.balloonG) { this.balloonG.parent && this.balloonG.parent.remove(this.balloonG); this.balloonG = null; }
  }
  updateDeath(dt) {
    this.deathT += dt;
    const g = this.ghost;
    const t = this.deathT;
    const cp = this.level.respawnPoint();
    const fired = this.lives <= 0;
    if (t < 1.4) {
      // KO tumble
      if (this.deathCause === 'fall') {
        this.ghostVel.y -= 24 * dt;
        g.group.position.addScaledVector(this.ghostVel, dt);
      } else if (this.deathCause !== 'zap') {
        this.ghostVel.y -= 24 * dt;
        g.group.position.addScaledVector(this.ghostVel, dt);
        // floor bounce
        const floor = this.lastGroundY;
        if (g.group.position.y < floor && this.ghostVel.y < 0 && Math.abs(g.group.position.y - floor) < 2) {
          g.group.position.y = floor;
          this.ghostVel.y *= -0.35;
          this.ghostVel.x *= 0.6; this.ghostVel.z *= 0.6;
        }
        g.group.rotation.x += this.ghostSpin * dt;
        g.group.rotation.z += this.ghostSpin * 0.6 * dt;
      } else {
        g.group.position.x = this.pos.x + (Math.random() - 0.5) * 0.06;
        g.group.position.z = this.pos.z + (Math.random() - 0.5) * 0.06;
        if (Math.random() < 0.3) ctx.fx.zap(g.group.position.clone().add(V(0, 1, 0)), 0.8);
      }
      g.anim.update(dt);
      return;
    }
    if (fired) {
      if (!this.firedShown) { this.firedShown = true; ctx.game.onFired(); }
      g.anim.update(dt);
      return;
    }
    // balloon carry back to checkpoint
    if (!this.balloonG) {
      this.balloonG = this.makeBalloonMesh('#ff3b5c');
      this.balloonG.scale.setScalar(2.2);
      ctx.scene.add(this.balloonG);
      ctx.audio.play('inflate');
      this.carryFrom = g.group.position.clone();
      if (this.carryFrom.y < cp.p.y - 30) this.carryFrom.y = cp.p.y - 30;
      g.anim.state = 'balloon';
      g.group.rotation.set(0, this.yaw + Math.PI, 0);
      ctx.ui.toast(this.lives === 1 ? 'Last hard hat! Be careful!' : 'Balloon time! Your crew will patch you up.');
    }
    const T = 2.4;
    const k = Math.min(1, (t - 1.4) / T);
    const e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
    const to = cp.p.clone().add(V(0, 0.2, 0));
    const p = this.carryFrom.clone().lerp(to, e);
    p.y += Math.sin(k * Math.PI) * 4 + Math.sin(t * 3) * 0.12;
    g.group.position.copy(p);
    g.group.rotation.z = Math.sin(t * 2) * 0.15;
    this.balloonG.position.copy(p).add(V(-0.35, 2.7, 0));
    const str = this.balloonG.userData.str;
    str.scale.y = 0.6;
    str.position.set(0, -0.3, 0);
    g.anim.update(dt);
    const skip = t > 2.0 && (ctx.input.consume('jump') || ctx.input.consume('fire'));
    if (k >= 1 || skip) this.respawn();
  }
  respawn() {
    const cp = this.level.respawnPoint();
    if (this.balloonG) {
      ctx.fx.burst(this.balloonG.position.clone(), 'confetti', 24);
      ctx.audio.play('pop');
    }
    this.ghostHide();
    this.alive = true;
    this.health = 100;
    this.firedShown = false;
    this.teleport(cp.p, this.yaw);
    this.vel.set(0, 0, 0);
    this.dip = -0.3;
    ctx.audio.play('respawn');
    ctx.game.onRespawn();
  }
  updateDeathCamera(dt) {
    const cam = this.camera;
    const g = this.ghost;
    if (!g) return;
    const gp = g.group.position;
    const t = this.deathT;
    if (this.deathCause === 'fall' && t < 1.4) {
      // stay at the edge, watch them fall
      cam.position.lerp(this.deathCamPos, 0.2);
      const look = gp.clone().add(V(0, 0.8, 0));
      cam.lookAt(look);
    } else {
      const back = V(Math.sin(this.yaw), 0, Math.cos(this.yaw)).multiplyScalar(4.2);
      const want = gp.clone().add(back).add(V(0, 2.4, 0));
      cam.position.lerp(want, Math.min(1, dt * 3));
      cam.lookAt(gp.clone().add(V(0, 1.0, 0)));
    }
    if (cam.fov !== this.baseFov) { cam.fov += (this.baseFov - cam.fov) * 0.1; cam.updateProjectionMatrix(); }
    this.vm.root.visible = false;
  }
}
