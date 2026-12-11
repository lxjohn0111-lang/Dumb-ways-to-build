// Rapier physics wrapper: bodies <-> meshes, nails (fixed joints), explosions.
import * as THREE from 'three';
import { ctx, G_WORLD, G_PROP, G_DEBRIS, G_HELD } from './ctx.js';

const v3 = new THREE.Vector3();
const q4 = new THREE.Quaternion();

export class PObj {
  constructor(o) {
    Object.assign(this, {
      body: null, colliders: [], mesh: null, type: 'prop',
      grabbable: false, nailable: false, breakable: false, hazard: false,
      hp: 1, joints: new Set(), nails: [], balloons: [],
      prevP: new THREE.Vector3(), prevQ: new THREE.Quaternion(),
      currP: new THREE.Vector3(), currQ: new THREE.Quaternion(),
      vel: new THREE.Vector3(), kinematic: false, removed: false,
      mass: 1, half: null, data: {},
    }, o);
  }
  pos() { return this.currP; }
}

export class Physics {
  constructor(RAPIER) {
    this.R = RAPIER;
    this.world = null;
    this.byCollider = new Map();
    this.objs = [];
    this.levelBody = null;
    this.events = null;
  }
  newWorld() {
    if (this.world) {
      this.world.free();
    }
    this.world = new this.R.World({ x: 0, y: -16, z: 0 });
    this.world.timestep = 1 / 60;
    this.world.integrationParameters.numSolverIterations = 6;
    this.byCollider.clear();
    this.objs = [];
    this.levelBody = this.world.createRigidBody(this.R.RigidBodyDesc.fixed());
    this.levelObj = new PObj({ body: this.levelBody, type: 'world', nailable: true });
    this.events = new this.R.EventQueue(true);
    return this.world;
  }

  // Static cuboid collider attached to the level body
  addStaticBox(cx, cy, cz, hx, hy, hz, rotQ, obj, friction = 0.9) {
    const R = this.R;
    let d = R.ColliderDesc.cuboid(hx, hy, hz).setTranslation(cx, cy, cz).setFriction(friction).setCollisionGroups(G_WORLD);
    if (rotQ) d = d.setRotation(rotQ);
    const c = this.world.createCollider(d, this.levelBody);
    this.byCollider.set(c.handle, obj || this.levelObj);
    return c;
  }

  // Create a dynamic (or fixed/kinematic) body for an object from a list of shapes
  // shapes: [{type:'box', h:[x,y,z], p?:[..], q?}, {type:'ball', r}, {type:'capsule', hh, r}, {type:'cyl', hh, r}]
  createBody(obj, pos, quat, shapes, opts = {}) {
    const R = this.R;
    let desc;
    const kind = opts.kind || 'dynamic';
    if (kind === 'fixed') desc = R.RigidBodyDesc.fixed();
    else if (kind === 'kinematic') desc = R.RigidBodyDesc.kinematicPositionBased();
    else desc = R.RigidBodyDesc.dynamic();
    desc.setTranslation(pos.x, pos.y, pos.z);
    if (quat) desc.setRotation({ x: quat.x, y: quat.y, z: quat.z, w: quat.w });
    if (opts.linDamp !== undefined) desc.setLinearDamping(opts.linDamp);
    if (opts.angDamp !== undefined) desc.setAngularDamping(opts.angDamp);
    desc.setCcdEnabled(!!opts.ccd);
    const body = this.world.createRigidBody(desc);
    const grp = opts.groups ?? (kind === 'fixed' ? G_WORLD : G_PROP);
    for (const s of shapes) {
      let cd;
      if (s.type === 'box') cd = R.ColliderDesc.cuboid(s.h[0], s.h[1], s.h[2]);
      else if (s.type === 'ball') cd = R.ColliderDesc.ball(s.r);
      else if (s.type === 'capsule') cd = R.ColliderDesc.capsule(s.hh, s.r);
      else if (s.type === 'cyl') cd = R.ColliderDesc.cylinder(s.hh, s.r);
      else if (s.type === 'rbox') cd = R.ColliderDesc.roundCuboid(s.h[0], s.h[1], s.h[2], s.rr);
      if (s.p) cd.setTranslation(s.p[0], s.p[1], s.p[2]);
      if (s.q) cd.setRotation(s.q);
      cd.setDensity(s.density ?? opts.density ?? 300);
      cd.setFriction(opts.friction ?? 0.8);
      cd.setRestitution(opts.restitution ?? 0.05);
      cd.setCollisionGroups(grp);
      if (opts.sensor) cd.setSensor(true);
      if (opts.events) cd.setActiveEvents(R.ActiveEvents.COLLISION_EVENTS);
      const c = this.world.createCollider(cd, body);
      obj.colliders.push(c);
      this.byCollider.set(c.handle, obj);
    }
    obj.body = body;
    obj.kinematic = kind === 'kinematic';
    obj.fixed = kind === 'fixed';
    obj.mass = body.mass();
    obj.currP.set(pos.x, pos.y, pos.z);
    obj.prevP.copy(obj.currP);
    if (quat) { obj.currQ.copy(quat); obj.prevQ.copy(quat); }
    this.objs.push(obj);
    return obj;
  }

  setGroups(obj, grp) {
    for (const c of obj.colliders) c.setCollisionGroups(grp);
  }

  remove(obj) {
    if (obj.removed) return;
    obj.removed = true;
    for (const j of [...obj.joints]) this.removeJoint(j);
    for (const c of obj.colliders) this.byCollider.delete(c.handle);
    if (obj.body && obj.body !== this.levelBody) this.world.removeRigidBody(obj.body);
    const i = this.objs.indexOf(obj);
    if (i >= 0) this.objs.splice(i, 1);
    if (obj.mesh && obj.mesh.parent) obj.mesh.parent.remove(obj.mesh);
  }

  // Fixed joint keeping the current relative pose of A and B, anchored at world point P
  nail(objA, objB, P) {
    const R = this.R;
    const A = objA.body, B = objB.body;
    const ta = A.translation(), ra = A.rotation();
    const tb = B.translation(), rb = B.rotation();
    const qa = new THREE.Quaternion(ra.x, ra.y, ra.z, ra.w);
    const qb = new THREE.Quaternion(rb.x, rb.y, rb.z, rb.w);
    const la = new THREE.Vector3(P.x - ta.x, P.y - ta.y, P.z - ta.z).applyQuaternion(qa.clone().invert());
    const lb = new THREE.Vector3(P.x - tb.x, P.y - tb.y, P.z - tb.z).applyQuaternion(qb.clone().invert());
    const fa = qa.clone().invert();
    const fb = qb.clone().invert();
    const jd = R.JointData.fixed(
      { x: la.x, y: la.y, z: la.z }, { x: fa.x, y: fa.y, z: fa.z, w: fa.w },
      { x: lb.x, y: lb.y, z: lb.z }, { x: fb.x, y: fb.y, z: fb.z, w: fb.w }
    );
    const j = this.world.createImpulseJoint(jd, A, B, true);
    const rec = { j, a: objA, b: objB };
    objA.joints.add(rec);
    objB.joints.add(rec);
    return rec;
  }
  removeJoint(rec) {
    if (rec.removed) return;
    rec.removed = true;
    try { this.world.removeImpulseJoint(rec.j, true); } catch (e) { /* already gone */ }
    rec.a.joints.delete(rec);
    rec.b.joints.delete(rec);
  }
  jointBetween(a, b) {
    for (const r of a.joints) if ((r.a === a && r.b === b) || (r.a === b && r.b === a)) return r;
    return null;
  }

  // Raycast returning game object info
  raycast(origin, dir, maxDist, opts = {}) {
    const R = this.R;
    const ray = new R.Ray({ x: origin.x, y: origin.y, z: origin.z }, { x: dir.x, y: dir.y, z: dir.z });
    const hit = this.world.castRayAndGetNormal(
      ray, maxDist, true, undefined, opts.groups, opts.excludeCollider, opts.excludeBody,
      opts.predicate ? (c) => opts.predicate(this.byCollider.get(c.handle), c) : undefined
    );
    if (!hit) return null;
    const toi = hit.timeOfImpact ?? hit.toi;
    const point = new THREE.Vector3(origin.x + dir.x * toi, origin.y + dir.y * toi, origin.z + dir.z * toi);
    const n = hit.normal;
    return { collider: hit.collider, obj: this.byCollider.get(hit.collider.handle), point, normal: new THREE.Vector3(n.x, n.y, n.z), toi };
  }

  // objects whose colliders overlap a ball
  overlapBall(p, r, cb, groups) {
    const shape = new this.R.Ball(r);
    this.world.intersectionsWithShape({ x: p.x, y: p.y, z: p.z }, { x: 0, y: 0, z: 0, w: 1 }, shape, (c) => {
      const o = this.byCollider.get(c.handle);
      if (o) return cb(o, c) !== false;
      return true;
    }, undefined, groups);
  }

  // radial impulse
  explode(center, radius, power) {
    const hitObjs = [];
    for (const o of this.objs) {
      if (o.removed || !o.body) continue;
      const t = o.body.translation();
      v3.set(t.x - center.x, t.y - center.y + 0.3, t.z - center.z);
      const d = v3.length();
      if (d > radius) continue;
      hitObjs.push(o);
      if (o.onExplode) o.onExplode(center, d);
      if (o.body.isDynamic()) {
        const f = (1 - d / radius) * power * Math.max(1, o.body.mass());
        v3.normalize().multiplyScalar(f);
        v3.y += f * 0.35;
        o.body.applyImpulse({ x: v3.x, y: v3.y, z: v3.z }, true);
        o.body.applyTorqueImpulse({ x: (Math.random() - 0.5) * f * 0.3, y: (Math.random() - 0.5) * f * 0.3, z: (Math.random() - 0.5) * f * 0.3 }, true);
      }
    }
    return hitObjs;
  }

  makeDynamic(o) {
    if (!o.body) return;
    o.body.setBodyType(this.R.RigidBodyType.Dynamic, true);
    o.fixed = false;
    o.kinematic = false;
    this.setGroups(o, o.debris ? G_DEBRIS : G_PROP);
  }

  // per fixed step
  step() {
    for (const o of this.objs) {
      if (!o.body || o.fixed) continue;
      o.prevP.copy(o.currP);
      o.prevQ.copy(o.currQ);
    }
    if (this.preStep) this.preStep();
    this.world.step(this.events);
    for (const o of this.objs) {
      if (!o.body || o.fixed) continue;
      const t = o.body.translation(), r = o.body.rotation();
      o.currP.set(t.x, t.y, t.z);
      o.currQ.set(r.x, r.y, r.z, r.w);
      o.vel.subVectors(o.currP, o.prevP).multiplyScalar(60);
    }
  }

  // interpolate meshes
  sync(alpha) {
    for (const o of this.objs) {
      if (!o.mesh || o.fixed) continue;
      o.mesh.position.lerpVectors(o.prevP, o.currP, alpha);
      o.mesh.quaternion.slerpQuaternions(o.prevQ, o.currQ, alpha);
    }
  }
}
