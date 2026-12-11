// Level: builds a job from segments, owns interactive objects, objectives, checkpoints.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { FontLoader } from 'three/examples/jsm/loaders/FontLoader.js';
import { TextGeometry } from 'three/examples/jsm/geometries/TextGeometry.js';
import fontJson from '../assets/lilita.typeface.json';
import { ctx, G_PROP, G_WORLD, G_DEBRIS, G_CAR, groups, GROUP } from '../engine/ctx.js';
import { PObj } from '../engine/physics.js';
import { makeBuilding, WindowFrames, STYLES, plainMat, facadeMat, trimMat, FLOOR_H } from './buildings.js';
import { propGeos, M, TOOL_GEO, carGeo, wheelGeo, GB, ringGeo } from '../models/props.js';
import * as TX from '../engine/textures.js';
import { THEMES } from './environment.js';

const font = new FontLoader().parse(fontJson);
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const qY = (a) => new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), a);

function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const plankGeoCache = {};
function plankGeo(len) {
  if (!plankGeoCache[len]) {
    const g = new RoundedBoxGeometry(len, 0.085, 0.44, 2, 0.025);
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * len * 0.8);
    plankGeoCache[len] = g;
  }
  return plankGeoCache[len];
}
const beamGeoCache = {};
function beamGeo(len) {
  if (!beamGeoCache[len]) {
    const g = propGeos().beam.clone();
    g.scale(len, 1, 1);
    beamGeoCache[len] = g;
  }
  return beamGeoCache[len];
}
let plankMat = null;
function getPlankMat() {
  if (!plankMat) plankMat = new THREE.MeshStandardMaterial({ map: TX.woodTex('#e6a25a', 'plankw'), roughness: 0.72 });
  return plankMat;
}

export class Level {
  constructor(job, opts = {}) {
    this.job = job;
    this.physics = ctx.physics;
    this.group = new THREE.Group();
    this.cityGroup = new THREE.Group();
    this.group.add(this.cityGroup);
    this.objectives = [];
    this.objIndex = 0;
    this.checkpoints = [];
    this.triggers = [];
    this.updaters = [];
    this.fixedUpdaters = [];
    this.pickups = [];
    this.bolts = [];
    this.boltSpots = [];
    this.zaps = [];
    this.levers = [];
    this.interactables = [];
    this.hooks = [];
    this.reserved = [];
    this.rnd = mulberry(opts.seed ?? job.id * 7919 + 13);
    this.theme = THEMES[opts.theme] || THEMES.brickside;
    this.themeName = opts.theme || 'brickside';
    this.diffBonus = opts.diffBonus || 0;
    this.styleI = 0;
    this.frames = new WindowFrames(3000);
    this.cityGroup.add(this.frames.mesh);
    this.spawn = V(0, 0, 2);
    this.spawnYaw = Math.PI; // facing +Z (camera looks -Z by default)
    this.killY = -10;
    this.lowestRoof = 1e9;
    this.toolsInLevel = new Set(['nailgun', 'hammer']);
    this.time = 0;
    this.done = false;
    this.listeners = {};
  }

  on(ev, fn) { (this.listeners[ev] = this.listeners[ev] || []).push(fn); }
  emit(ev, data) { for (const f of this.listeners[ev] || []) f(data); }

  nextStyle() {
    const s = this.theme.styles;
    return s[this.styleI++ % s.length];
  }

  // ------------------------------------------------------------------ build
  build() {
    const r = this.rnd;
    const base = this.theme.heightBase + Math.floor(r() * 6);
    // start roof
    const w0 = 12, d0 = 18;
    const b0 = this.pathBuilding(0, 6, w0, d0, base, { decorCount: 3 });
    this.spawn.set(0, base + 0.05, 0.5);
    this.startRoof = b0;
    const cur = { x: 0, z: 6 + d0 / 2, y: base, w: w0, b: b0 };
    this.addCheckpoint(V(0, base, 0.5));
    // start props: company van-like stuff
    this.addProp('cone', V(-4, base, 3)); this.addProp('cone', V(-4.6, base, 3.8)); this.addProp('barrier', V(4, base, -1), 0.3);
    this.addProp('porta', V(-4.2, base, -1.2), Math.PI / 2);
    this.crewSpawn = [V(-2.5, base, 4.6), V(2.4, base, 5.0), V(-1.0, base, 6.4), V(1.2, base, 6.8)];

    const segs = this.job.segs;
    for (let i = 0; i < segs.length; i++) {
      const [type, dStr] = segs[i].split(':');
      const d = Math.min(5, (+dStr || 0) + this.diffBonus);
      const fn = this['seg_' + type];
      const last = i === segs.length - 1;
      fn.call(this, cur, d, last);
    }
    // finale target building
    this.buildFinale(cur);
    this.buildBackground();
    this.frames.finish();
    this.placeBolts();
    this.killY = this.lowestRoof - 22;
    this.length = cur.z + 20;
    return this;
  }

  pathBuilding(x, zc, w, d, h, opts = {}) {
    const style = opts.style || this.nextStyle();
    const b = makeBuilding(this, x, zc, w, d, h, {
      style, frames: this.frames, frameFloors: 3, decor: opts.decor !== false, rnd: this.rnd,
      parapet: { px: 0.75, nx: 0.75, pz: opts.pz ?? 0.2, nz: opts.nz ?? 0.2 },
      keepClear: [x - 2.6, x + 2.6, zc - d / 2 - 1, zc + d / 2 + 1],
      fireEscape: this.rnd() < 0.5, decorCount: opts.decorCount,
    });
    this.lowestRoof = Math.min(this.lowestRoof, h);
    this.reserved.push([zc - d / 2, zc + d / 2, Math.abs(x) + w / 2, h]);
    return b;
  }

  addCheckpoint(p, yaw = Math.PI) {
    this.checkpoints.push({ p: p.clone(), yaw });
  }

  objective(text, opts = {}) {
    const o = { text, done: false, index: this.objectives.length, ...opts };
    this.objectives.push(o);
    return o;
  }
  reachObjective(text, box, cpAfter) {
    const o = this.objective(text);
    this.triggers.push({ box, once: true, fn: () => this.completeObjective(o) });
    return o;
  }
  completeObjective(o) {
    if (o.done) return;
    for (const p of this.objectives) if (p.index <= o.index && !p.done) p.done = true;
    this.objIndex = this.objectives.findIndex((x) => !x.done);
    if (this.objIndex < 0) this.objIndex = this.objectives.length;
    this.emit('objective', o);
  }
  currentObjective() {
    return this.objectives[this.objIndex] || null;
  }
  boxTrigger(x0, x1, y0, y1, z0, z1) {
    return { min: V(x0, y0, z0), max: V(x1, y1, z1) };
  }

  // ------------------------------------------------------------------ objects
  addMeshObj(mesh, pos, quat, shapes, opts = {}, props = {}) {
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.position.copy(pos);
    if (quat) mesh.quaternion.copy(quat);
    this.group.add(mesh);
    const o = new PObj({ mesh, ...props });
    this.physics.createBody(o, pos, quat || new THREE.Quaternion(), shapes, opts);
    o.mesh.userData.obj = o;
    return o;
  }
  plank(pos, rotY = 0, len = 3.2) {
    return this.addMeshObj(new THREE.Mesh(plankGeo(len), getPlankMat()), pos, qY(rotY),
      [{ type: 'box', h: [len / 2, 0.0425, 0.22] }], { density: 260, linDamp: 0.1, angDamp: 0.3 },
      { type: 'plank', grabbable: true, nailable: true, len });
  }
  beam(pos, rotY = 0, len = 3) {
    return this.addMeshObj(new THREE.Mesh(beamGeo(len), M.steel()), pos, qY(rotY),
      [{ type: 'box', h: [len / 2 + 0.01, 0.17, 0.15] }], { density: 420, angDamp: 0.4 },
      { type: 'beam', grabbable: true, nailable: true, len, heavy: true });
  }
  crate(pos, size = 0.9, heavy = false) {
    const geo = new RoundedBoxGeometry(size, size, size, 2, 0.04);
    const m = new THREE.Mesh(geo, heavy ? mat('heavycrate', () => new THREE.MeshStandardMaterial({ map: TX.crateTex('#7a8796', 'metalcrate'), roughness: 0.5, metalness: 0.4 })) : M.crate());
    return this.addMeshObj(m, pos, qY(this.rnd() * 0.3), [{ type: 'box', h: [size / 2, size / 2, size / 2] }],
      { density: heavy ? 900 : 180, angDamp: 0.3 }, { type: 'crate', grabbable: true, nailable: true, heavy });
  }
  ladder(pos, rotY = 0) {
    const m = new THREE.Mesh(propGeos().ladder, M.vcMetal());
    return this.addMeshObj(m, pos, qY(rotY), [{ type: 'box', h: [0.3, 1.6, 0.05] }], { density: 120, angDamp: 0.4 },
      { type: 'ladder', grabbable: true, nailable: true, ladder: true });
  }
  addProp(kind, pos, rotY = 0, collide = true) {
    const G = propGeos();
    const m = new THREE.Mesh(G[kind], kind === 'barrier' || kind === 'cone' || kind === 'porta' ? M.vcFlat() : M.vcMetal());
    m.position.copy(pos);
    m.rotation.y = rotY;
    m.castShadow = true;
    this.cityGroup.add(m);
    if (collide) {
      const bb = new THREE.Box3().setFromObject(m);
      const c = bb.getCenter(V(0, 0, 0)), s = bb.getSize(V(0, 0, 0));
      if (kind === 'cone' || kind === 'barrier') {
        // dynamic, kickable
        this.cityGroup.remove(m);
        const o = this.addMeshObj(m, pos, qY(rotY), [{ type: 'box', h: [s.x / 2, s.y / 2, s.z / 2], p: [0, s.y / 2, 0] }], { density: 60 }, { type: kind, grabbable: true, nailable: true });
        return o;
      }
      this.physics.addStaticBox(c.x, c.y, c.z, s.x / 2, s.y / 2, s.z / 2);
    }
    return m;
  }
  planksPile(x, y, z, n, rotY = Math.PI / 2, len = 3.2) {
    const G = propGeos();
    const pal = new THREE.Mesh(G.pallet, M.vcFlat());
    pal.position.set(x, y, z);
    pal.rotation.y = rotY + Math.PI / 2;
    pal.receiveShadow = true;
    this.cityGroup.add(pal);
    this.physics.addStaticBox(x, y + 0.08, z, 0.6, 0.08, 0.6);
    for (let i = 0; i < n; i++) this.plank(V(x + (this.rnd() - 0.5) * 0.08, y + 0.22 + i * 0.1, z + (this.rnd() - 0.5) * 0.08), rotY + (this.rnd() - 0.5) * 0.06, len);
  }
  toolPickup(tool, pos, charges = null) {
    this.toolsInLevel.add(tool);
    const G = propGeos();
    const box = new THREE.Mesh(G.toolbox, M.vcFlat());
    box.position.copy(pos);
    box.castShadow = true;
    this.cityGroup.add(box);
    this.physics.addStaticBox(pos.x, pos.y + 0.2, pos.z, 0.36, 0.2, 0.19);
    const g = new THREE.Group();
    g.position.copy(pos).add(V(0, 1.15, 0));
    const tm = new THREE.Mesh(TOOL_GEO[tool], M.vc());
    tm.scale.setScalar(2.2);
    tm.position.y = -0.2;
    g.add(tm);
    const ring = new THREE.Mesh(ringGeo(), new THREE.MeshBasicMaterial({ color: '#ffde3b', transparent: true, opacity: 0.8 }));
    ring.rotation.x = Math.PI / 2;
    ring.position.y = -0.62;
    g.add(ring);
    const glow = new THREE.PointLight('#ffde3b', 3, 4);
    g.add(glow);
    this.group.add(g);
    this.pickups.push({ kind: 'tool', tool, charges, g, tm, ring, pos: g.position.clone(), taken: false });
  }
  addBoltSpot(p) { this.boltSpots.push(p.clone()); }

  // ------------------------------------------------------------------ SEGMENTS
  // gap: build a bridge from planks
  seg_gap(cur, d, last) {
    const r = this.rnd;
    const gap = [4.3, 5.2, 6.0, 6.7, 7.3, 7.9][d];
    const y = cur.y;
    const n = Math.ceil(gap / 2.4) + 2;
    this.planksPile(cur.x + 2.8, y, cur.z - 3.2, n);
    if (d >= 3) this.beam(V(cur.x - 3, y + 0.2, cur.z - 4), Math.PI / 2, 3);
    this.addCheckpoint(V(cur.x, y, cur.z - 5));
    const z0 = cur.z + gap;
    const w = 10 + Math.floor(r() * 4), dd = 13 + Math.floor(r() * 4);
    const h = y + (d >= 2 ? Math.round((r() - 0.5) * 2) * 0.5 : 0);
    const x = cur.x + (r() - 0.5) * 2;
    const b = this.pathBuilding(x, z0 + dd / 2, w, dd, h);
    this.addBoltSpot(V((cur.x + x) / 2 + 1.8 * (r() > 0.5 ? 1 : -1), y + 2.0, cur.z + gap / 2));
    this.reachObjective(last ? reachText(this.job.target) : 'Build a bridge across the gap', this.boxTrigger(x - w / 2, x + w / 2, h - 0.5, h + 6, z0 + 0.8, z0 + dd));
    Object.assign(cur, { x, z: z0 + dd, y: h, w, b });
  }

  // climb: higher roof, crates/planks/ladder
  seg_climb(cur, d, last) {
    const r = this.rnd;
    const dh = [2.9, 3.6, 4.1, 4.6, 5.1][Math.min(4, d)];
    const y = cur.y;
    this.addCheckpoint(V(cur.x, y, cur.z - 6));
    const nCr = 3 + Math.min(2, d);
    for (let i = 0; i < nCr; i++) this.crate(V(cur.x - 3.5 + (i % 3) * 1.2, y + 0.46 + Math.floor(i / 3) * 0.95, cur.z - 4.5 - (i % 2) * 1.0));
    this.planksPile(cur.x + 3, y, cur.z - 5.5, 3);
    if (d === 0) {
      const l = this.ladder(V(cur.x + 1.2, y + 0.06, cur.z - 7), 0);
      l.body.setRotation(new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0)), true);
      l.currQ.copy(l.body.rotation()); l.prevQ.copy(l.currQ);
      l.body.setTranslation({ x: cur.x + 1.2, y: y + 0.1, z: cur.z - 7 }, true);
    }
    const w = 11 + Math.floor(r() * 3), dd = 13 + Math.floor(r() * 4);
    const h = y + dh;
    const x = cur.x + (r() - 0.5) * 1.5;
    const b = this.pathBuilding(x, cur.z + dd / 2, w, dd, h, { nz: 0.25 });
    this.addBoltSpot(V(x + w / 2 - 1.2, h + 0.8, cur.z + dd - 1.5));
    this.reachObjective(last ? reachText(this.job.target) : 'Get up onto the higher roof', this.boxTrigger(x - w / 2, x + w / 2, h - 0.4, h + 6, cur.z + 0.3, cur.z + dd));
    Object.assign(cur, { x, z: cur.z + dd, y: h, w, b });
  }

  // boards: boarded doorway in a wall, smash with hammer
  seg_boards(cur, d, last) {
    const r = this.rnd;
    const y = cur.y;
    const w = cur.w, dd = 12 + Math.floor(r() * 4);
    const x = cur.x;
    this.addCheckpoint(V(x, y, cur.z - 4));
    const b = this.pathBuilding(x, cur.z + dd / 2, w, dd, y, { nz: 0 });
    const wz = cur.z + 0.25;
    this.doorWall(x, y, wz, w, 'boards', d);
    this.reachObjective(last ? reachText(this.job.target) : 'Smash through the boarded door', this.boxTrigger(x - w / 2, x + w / 2, y - 0.5, y + 4, wz + 1.0, cur.z + dd));
    this.objectives[this.objectives.length - 1].hint = 'hammer';
    Object.assign(cur, { z: cur.z + dd, y, w, b });
  }

  // wall: brick wall, dynamite
  seg_wall(cur, d, last) {
    const r = this.rnd;
    const y = cur.y;
    const w = cur.w, dd = 12 + Math.floor(r() * 4);
    const x = cur.x;
    this.toolPickup('dynamite', V(x - 2.5, y, cur.z - 4.5), 2);
    this.addCheckpoint(V(x, y, cur.z - 5));
    const b = this.pathBuilding(x, cur.z + dd / 2, w, dd, y, { nz: 0 });
    const wz = cur.z + 0.25;
    this.doorWall(x, y, wz, w, 'bricks', d);
    this.reachObjective(last ? reachText(this.job.target) : 'Blast through the brick wall', this.boxTrigger(x - w / 2, x + w / 2, y - 0.5, y + 4, wz + 1.0, cur.z + dd));
    Object.assign(cur, { z: cur.z + dd, y, w, b });
  }

  doorWall(x, y, z, w, kind, d) {
    const H = 3.4, T = 0.4;
    const doorW = kind === 'bricks' ? 2.4 : 1.7, doorH = kind === 'bricks' ? 2.6 : 2.4;
    const style = 'brick';
    const sideW = (w - doorW) / 2;
    const wm = facadeMat(style);
    for (const sx of [-1, 1]) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(sideW, H, T), wm);
      m.position.set(x + sx * (doorW / 2 + sideW / 2), y + H / 2, z);
      m.castShadow = true; m.receiveShadow = true;
      this.cityGroup.add(m);
      this.physics.addStaticBox(m.position.x, m.position.y, z, sideW / 2, H / 2, T / 2);
    }
    const top = new THREE.Mesh(new THREE.BoxGeometry(doorW, H - doorH, T), wm);
    top.position.set(x, y + doorH + (H - doorH) / 2, z);
    this.cityGroup.add(top);
    this.physics.addStaticBox(x, top.position.y, z, doorW / 2, (H - doorH) / 2, T / 2);
    const cap = new THREE.Mesh(new RoundedBoxGeometry(w + 0.1, 0.16, T + 0.15, 1, 0.04), trimMat(style));
    cap.position.set(x, y + H + 0.08, z);
    this.cityGroup.add(cap);
    // hazard sign
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.5), new THREE.MeshStandardMaterial({ map: TX.signTex(kind === 'bricks' ? 'BOOM ZONE' : 'KEEP OUT', '#f5c518', '#26282c'), roughness: 0.6 }));
    sign.position.set(x + doorW / 2 + 1.2, y + 1.9, z - T / 2 - 0.01);
    sign.rotation.y = Math.PI;
    this.cityGroup.add(sign);
    if (kind === 'boards') {
      const hs = [0.35, 0.9, 1.45, 2.0];
      for (let i = 0; i < hs.length; i++) {
        const o = this.plank(V(x, y + hs[i], z - T / 2 - 0.06), 0, doorW + 0.5);
        o.body.setBodyType(ctx.RAPIER.RigidBodyType.Fixed, true);
        o.fixed = true;
        const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, (this.rnd() - 0.5) * 0.25));
        o.body.setRotation(q, true);
        o.mesh.quaternion.copy(q);
        o.currQ.copy(q); o.prevQ.copy(q);
        o.grabbable = false;
        o.breakable = 'hammer';
        o.board = true;
        o.hp = 1;
      }
    } else {
      // brick chunks filling the doorway
      const cols = 4, rows = 5;
      const cw = doorW / cols, ch = doorH / rows;
      const brickMat = mat('brickchunk', () => new THREE.MeshStandardMaterial({ map: TX.brickTex('#cf5f3c', '#ecd2b4', 'chunk'), roughness: 0.85 }));
      for (let i = 0; i < cols; i++)
        for (let j = 0; j < rows; j++) {
          const off = j % 2 ? cw * 0.25 : -cw * 0.25;
          const px = x - doorW / 2 + cw * (i + 0.5) + (i === 0 && off < 0 ? 0 : i === cols - 1 && off > 0 ? 0 : off * 0);
          const m = new THREE.Mesh(new RoundedBoxGeometry(cw - 0.02, ch - 0.02, T, 1, 0.02), brickMat);
          const o = this.addMeshObj(m, V(px, y + ch * (j + 0.5), z), null, [{ type: 'box', h: [cw / 2 - 0.01, ch / 2 - 0.01, T / 2] }], { kind: 'fixed', density: 500 }, { type: 'brick', breakable: 'explode', debris: true });
          o.onExplode = (c, dist) => {
            if (dist < 3.2 && o.fixed) {
              this.physics.makeDynamic(o);
              this.wallBroken = true;
            }
          };
        }
    }
  }

  // balloon: float up to a much higher roof
  seg_balloon(cur, d, last) {
    const r = this.rnd;
    const y = cur.y;
    const dh = [7.5, 8.5, 9.5, 10.5][Math.min(3, d)];
    this.toolPickup('balloon', V(cur.x + 2.5, y, cur.z - 4), 3);
    this.addCheckpoint(V(cur.x, y, cur.z - 5));
    const w = 11 + Math.floor(r() * 3), dd = 13 + Math.floor(r() * 3);
    const h = y + dh, x = cur.x;
    const b = this.pathBuilding(x, cur.z + dd / 2, w, dd, h, { nz: 0.25 });
    // a few crates to help
    this.crate(V(cur.x - 2.5, y + 0.46, cur.z - 3));
    this.addBoltSpot(V(x, h + 4.5, cur.z - 1.5));
    this.reachObjective(last ? reachText(this.job.target) : 'Float up to the high roof', this.boxTrigger(x - w / 2, x + w / 2, h - 0.4, h + 8, cur.z + 0.3, cur.z + dd));
    this.objectives[this.objectives.length - 1].hint = 'balloon';
    Object.assign(cur, { x, z: cur.z + dd, y: h, w, b });
  }

  // grapple across a big gap
  seg_grapple(cur, d, last) {
    const r = this.rnd;
    const y = cur.y;
    const gap = [11, 12.5, 13.5, 14.5, 15.5][Math.min(4, d)];
    this.toolPickup('grapple', V(cur.x - 2.5, y, cur.z - 4), 3);
    this.addCheckpoint(V(cur.x, y, cur.z - 5));
    const z0 = cur.z + gap;
    const w = 11 + Math.floor(r() * 3), dd = 14;
    const h = y + (d >= 2 ? 1.5 : 0), x = cur.x;
    const b = this.pathBuilding(x, z0 + dd / 2, w, dd, h);
    // hook frame on far roof: billboard frame
    this.hookFrame(x, h, z0 + 1.6);
    this.addBoltSpot(V(x + 3, y - 3.5, cur.z + gap * 0.5));
    this.reachObjective(last ? reachText(this.job.target) : 'Grapple across the gap', this.boxTrigger(x - w / 2, x + w / 2, h - 0.5, h + 8, z0 + 0.5, z0 + dd));
    this.objectives[this.objectives.length - 1].hint = 'grapple';
    Object.assign(cur, { x, z: z0 + dd, y: h, w, b });
  }

  hookFrame(x, h, z) {
    const b = new GB();
    for (const sx of [-1, 1]) b.add(new THREE.BoxGeometry(0.25, 4.2, 0.25), '#5f86b0', [sx * 2.2, 2.1, 0]);
    b.add(new THREE.BoxGeometry(4.7, 0.3, 0.3), '#5f86b0', [0, 4.2, 0]);
    b.add(new THREE.BoxGeometry(4.4, 1.6, 0.12), '#ffffff', [0, 3.2, 0.1]);
    b.add(new THREE.BoxGeometry(4.2, 0.4, 0.13), '#ff7a1a', [0, 3.6, 0.1]);
    const m = new THREE.Mesh(b.build(), M.vcFlat());
    m.position.set(x, h, z);
    m.castShadow = true;
    this.cityGroup.add(m);
    this.physics.addStaticBox(x, h + 3.2, z + 0.1, 2.3, 1.1, 0.12);
    for (const sx of [-1, 1]) this.physics.addStaticBox(x + sx * 2.2, h + 2.1, z, 0.13, 2.1, 0.13);
    // hook ring target
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.09, 10, 24), plainMat('#ffde3b', { emissive: '#7a5a00', emissiveIntensity: 0.6, metalness: 0.4, roughness: 0.3 }));
    ring.position.set(x, h + 3.2, z - 0.15);
    this.cityGroup.add(ring);
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 0.8), new THREE.MeshStandardMaterial({ map: TX.signTex('HOOK HERE', '#ffffff', '#ff7a1a'), roughness: 0.6 }));
    sign.position.set(x, h + 2.3, z - 0.02);
    sign.rotation.y = Math.PI;
    this.cityGroup.add(sign);
    this.hooks.push(ring.position.clone());
  }

  // traffic: elevated highway crossing
  seg_traffic(cur, d, last) {
    const r = this.rnd;
    const y = cur.y;
    const width = 15;
    const z0 = cur.z, z1 = cur.z + width;
    this.addCheckpoint(V(cur.x, y, cur.z - 3));
    this.reserved.push([z0 - 4, z1 + 4, 999, y]);
    // deck
    const deckLen = 260;
    const asph = TX.asphaltTex('hwy');
    const dm = new THREE.MeshStandardMaterial({ map: asph, roughness: 0.9 });
    asph.repeat.set(deckLen / 4, width / 4);
    const deck = new THREE.Mesh(new THREE.BoxGeometry(deckLen, 1.2, width), dm);
    deck.position.set(0, y - 0.6, (z0 + z1) / 2);
    deck.receiveShadow = true;
    this.cityGroup.add(deck);
    this.physics.addStaticBox(0, y - 0.6, (z0 + z1) / 2, deckLen / 2, 0.6, width / 2);
    // lane markings
    const lineMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
    const yellow = new THREE.MeshBasicMaterial({ color: '#ffd23f' });
    for (const lz of [3.75, 11.25]) {
      for (let lx = -deckLen / 2; lx < deckLen / 2; lx += 6) {
        const m = new THREE.Mesh(new THREE.PlaneGeometry(3, 0.18), lineMat);
        m.rotation.x = -Math.PI / 2;
        m.position.set(lx, y + 0.01, z0 + lz);
        this.cityGroup.add(m);
      }
    }
    const mid = new THREE.Mesh(new THREE.PlaneGeometry(deckLen, 0.3), yellow);
    mid.rotation.x = -Math.PI / 2;
    mid.position.set(0, y + 0.012, z0 + width / 2);
    this.cityGroup.add(mid);
    // jersey barriers on both edges
    const jm = plainMat('#d9d4ca');
    for (const ez of [z0 + 0.35, z1 - 0.35]) {
      const j = new THREE.Mesh(new RoundedBoxGeometry(deckLen, 0.8, 0.5, 2, 0.12), jm);
      j.position.set(0, y + 0.4, ez);
      j.castShadow = true;
      this.cityGroup.add(j);
      this.physics.addStaticBox(0, y + 0.4, ez, deckLen / 2, 0.4, 0.25);
    }
    // pillars
    const pm = plainMat('#bdb6aa');
    for (let px = -deckLen / 2 + 20; px < deckLen / 2; px += 40) {
      if (Math.abs(px) < 12) continue;
      const p = new THREE.Mesh(new THREE.BoxGeometry(3, y - 1.2, 6), pm);
      p.position.set(px, (y - 1.2) / 2, (z0 + z1) / 2);
      this.cityGroup.add(p);
    }
    // lamp posts
    for (let px = -deckLen / 2 + 10; px < deckLen / 2; px += 30) {
      const l = new THREE.Mesh(propGeos().lamp, M.vcMetal());
      l.position.set(px, y, z0 + 0.3);
      l.rotation.y = -Math.PI / 2;
      this.cityGroup.add(l);
    }
    // cars
    const speed = [11, 13, 15, 17, 19][Math.min(4, d)];
    const lanes = [[z0 + 2.2, 1], [z0 + 5.6, 1], [z1 - 5.6, -1], [z1 - 2.2, -1]];
    const kinds = ['sedan', 'taxi', 'beetle', 'red', 'green', 'van'];
    const cars = [];
    for (let li = 0; li < lanes.length; li++) {
      const [lz, dir] = lanes[li];
      const count = 2 + Math.min(2, d);
      const spacing = 90 / count;
      for (let k = 0; k < count; k++) {
        const kind = kinds[(li * 3 + k) % kinds.length];
        const g = this.makeCarMesh(kind);
        const o = new PObj({ mesh: g, type: 'car', hazard: 'car' });
        const startX = -45 + k * spacing + (r() * spacing * 0.4) + li * 7;
        this.group.add(g);
        this.physics.createBody(o, V(startX, y + 0.05, lz), qY(dir > 0 ? Math.PI / 2 : -Math.PI / 2), [{ type: 'box', h: [0.95, 0.75, 2.3], p: [0, 0.8, 0] }], { kind: 'kinematic', groups: G_CAR });
        cars.push({ o, x: startX, dir, speed: speed * (0.85 + r() * 0.3), lz, y: y + 0.05 });
      }
    }
    this.fixedUpdaters.push((dt) => {
      for (const c of cars) {
        c.x += c.dir * c.speed * dt;
        if (c.x > 60) c.x -= 120;
        if (c.x < -60) c.x += 120;
        c.o.body.setNextKinematicTranslation({ x: c.x, y: c.y, z: c.lz });
        for (const w of c.o.mesh.userData.wheels) w.rotation.x += c.speed * dt * 2.6;
      }
    });
    this.reachObjective(last ? reachText(this.job.target) : 'Cross the highway', this.boxTrigger(-8, 8, y - 0.5, y + 5, z1 + 0.5, z1 + 6));
    // next building
    const w = 11 + Math.floor(r() * 3), dd = 13 + Math.floor(r() * 3);
    const b = this.pathBuilding(cur.x, z1 + dd / 2, w, dd, y, { nz: 0.0 });
    this.addBoltSpot(V(cur.x + 3.2, y + 0.9, (z0 + z1) / 2));
    Object.assign(cur, { z: z1 + dd, w, b });
  }

  makeCarMesh(kind) {
    const g = new THREE.Group();
    const body = new THREE.Mesh(carGeo(kind), M.vc());
    body.castShadow = true;
    g.add(body);
    const L = kind === 'van' ? 2.3 : kind === 'beetle' ? 1.8 : 2.1;
    g.userData.wheels = [];
    for (const sx of [1, -1]) for (const sz of [1, -1]) {
      const w = new THREE.Mesh(wheelGeo(), M.vcFlat());
      w.position.set(sx * 0.88, 0.38, sz * (L - 0.55));
      g.add(w);
      g.userData.wheels.push(w);
    }
    return g;
  }

  // girder with wrecking balls
  seg_girder(cur, d, last) {
    const r = this.rnd;
    const y = cur.y;
    const gap = [9, 10, 11, 12, 13][Math.min(4, d)];
    this.addCheckpoint(V(cur.x, y, cur.z - 3));
    const z0 = cur.z, z1 = cur.z + gap;
    // girder (static) - wide flange
    const gm = new THREE.Mesh(beamGeo(gap + 1.2), plainMat('#c0503a', { roughness: 0.5, metalness: 0.4 }));
    gm.scale.set(1, 1, 2.1);
    gm.rotation.y = Math.PI / 2;
    gm.position.set(cur.x, y - 0.17, (z0 + z1) / 2);
    gm.castShadow = true;
    this.cityGroup.add(gm);
    this.physics.addStaticBox(cur.x, y - 0.17, (z0 + z1) / 2, 0.31, 0.17, (gap + 1.2) / 2);
    // crane jib above for the balls
    const jib = new GB();
    jib.add(new THREE.BoxGeometry(0.6, 0.6, gap + 4), '#ffc21a', [0, 0, 0]);
    for (let i = 0; i < gap + 4; i += 1.2) jib.add(new THREE.BoxGeometry(0.08, 0.8, 0.08), '#e0a810', [0.3, -0.1, -gap / 2 - 2 + i], [0.6, 0, 0]);
    const jm = new THREE.Mesh(jib.build(), M.vcMetal());
    jm.position.set(cur.x, y + 9, (z0 + z1) / 2);
    this.cityGroup.add(jm);
    const nb = 1 + Math.min(2, Math.floor((d + 1) / 2));
    const balls = [];
    const chainMat = plainMat('#59606b', { metalness: 0.6, roughness: 0.4 });
    for (let i = 0; i < nb; i++) {
      const bz = z0 + (gap * (i + 1)) / (nb + 1);
      const pivot = V(cur.x, y + 8.7, bz);
      const g = new THREE.Group();
      const ball = new THREE.Mesh(new THREE.SphereGeometry(0.8, 24, 16), plainMat('#2a2d33', { metalness: 0.5, roughness: 0.35 }));
      ball.castShadow = true;
      g.add(ball);
      const ringm = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.06, 8, 16), chainMat);
      ringm.position.y = 0.85;
      g.add(ringm);
      this.group.add(g);
      const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1, 6), chainMat);
      this.group.add(chain);
      const o = new PObj({ mesh: g, type: 'wreckingball', hazard: 'ball' });
      this.physics.createBody(o, pivot.clone().add(V(0, -7.6, 0)), null, [{ type: 'ball', r: 0.8 }], { kind: 'kinematic', groups: G_CAR });
      balls.push({ o, pivot, chain, len: 7.6, amp: 0.85 + d * 0.04, period: 3.2 - d * 0.18, phase: i * 1.7 + r() });
    }
    this.fixedUpdaters.push((dt, t) => {
      for (const b of balls) {
        const a = Math.sin((t / b.period) * Math.PI * 2 + b.phase) * b.amp;
        const px = b.pivot.x + Math.sin(a) * b.len, py = b.pivot.y - Math.cos(a) * b.len;
        b.o.body.setNextKinematicTranslation({ x: px, y: py, z: b.pivot.z });
        b.swingDir = Math.cos((t / b.period) * Math.PI * 2 + b.phase);
        b.o.data.swingDir = b.swingDir;
      }
    });
    this.updaters.push(() => {
      for (const b of balls) {
        const p = b.o.mesh.position;
        const mid = p.clone().add(b.pivot).multiplyScalar(0.5);
        b.chain.position.copy(mid);
        b.chain.scale.y = p.distanceTo(b.pivot);
        b.chain.lookAt(b.pivot);
        b.chain.rotateX(Math.PI / 2);
      }
    });
    const w = 11 + Math.floor(r() * 3), dd = 13 + Math.floor(r() * 3);
    const b = this.pathBuilding(cur.x, z1 + dd / 2, w, dd, y);
    this.addBoltSpot(V(cur.x, y + 0.8, (z0 + z1) / 2));
    this.reachObjective(last ? reachText(this.job.target) : 'Cross the girder (mind the wrecking balls!)', this.boxTrigger(cur.x - w / 2, cur.x + w / 2, y - 0.5, y + 5, z1 + 0.6, z1 + dd));
    Object.assign(cur, { z: z1 + dd, w, b });
  }

  // crane platform ferry
  seg_crane(cur, d, last) {
    const r = this.rnd;
    const y = cur.y;
    const gap = [14, 15, 16, 17, 18][Math.min(4, d)];
    const z0 = cur.z, z1 = cur.z + gap;
    this.addCheckpoint(V(cur.x, y, cur.z - 3));
    // tower crane
    const mx = cur.x - 7.6, mz = (z0 + z1) / 2;
    this.towerCrane(mx, mz, y + 13, cur.x, z0, z1);
    // platform
    const pg = new GB();
    pg.add(new RoundedBoxGeometry(2.8, 0.18, 2.8, 2, 0.04), '#c99a5a', [0, 0, 0]);
    for (const sx of [-1, 1]) {
      pg.add(new THREE.BoxGeometry(0.06, 1.0, 2.8), '#ffc21a', [sx * 1.38, 0.5, 0]);
      pg.add(new THREE.BoxGeometry(0.08, 0.08, 2.8), '#ffc21a', [sx * 1.38, 1.0, 0]);
    }
    const pm = new THREE.Group();
    const pmesh = new THREE.Mesh(pg.build(), M.vcFlat());
    pmesh.castShadow = true; pmesh.receiveShadow = true;
    pm.add(pmesh);
    const cableMat = plainMat('#2a2d33');
    const cables = [];
    for (const [cx, cz] of [[-1.3, -1.3], [1.3, -1.3], [-1.3, 1.3], [1.3, 1.3]]) {
      const c = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1, 4), cableMat);
      pm.add(c);
      cables.push([c, cx, cz]);
    }
    const hook = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.6, 0.5), plainMat('#ffc21a'));
    pm.add(hook);
    const mainCable = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1, 4), cableMat);
    this.group.add(mainCable);
    this.group.add(pm);
    const o = new PObj({ mesh: pm, type: 'platform' });
    const startZ = z0 + 1.55, endZ = z1 - 1.55;
    const py = y - 0.05;
    this.physics.createBody(o, V(cur.x, py, startZ), null, [{ type: 'box', h: [1.4, 0.09, 1.4] }, { type: 'box', h: [0.04, 0.5, 1.4], p: [1.38, 0.5, 0] }, { type: 'box', h: [0.04, 0.5, 1.4], p: [-1.38, 0.5, 0] }], { kind: 'kinematic' });
    const travel = [5, 4.6, 4.2, 3.8, 3.5][Math.min(4, d)], wait = 2.4;
    const cycle = (travel + wait) * 2;
    const jibY = y + 13;
    this.fixedUpdaters.push((dt, t) => {
      const tt = t % cycle;
      let f;
      if (tt < wait) f = 0;
      else if (tt < wait + travel) f = ease((tt - wait) / travel);
      else if (tt < wait * 2 + travel) f = 1;
      else f = 1 - ease((tt - wait * 2 - travel) / travel);
      const z = startZ + (endZ - startZ) * f;
      const sway = Math.sin(t * 1.3) * 0.04 * (f > 0 && f < 1 ? 1 : 0.3);
      o.body.setNextKinematicTranslation({ x: cur.x + sway, y: py, z });
    });
    this.updaters.push(() => {
      const p = pm.position;
      const hookY = 3.2;
      hook.position.set(0, hookY, 0);
      for (const [c, cx, cz] of cables) {
        const a = V(cx, 0.1, cz), b = V(0, hookY - 0.3, 0);
        c.position.copy(a).add(b).multiplyScalar(0.5);
        c.scale.y = a.distanceTo(b);
        c.lookAt(V(0, hookY - 0.3, 0).add(p));
        c.rotateX(Math.PI / 2);
      }
      const top = V(cur.x, jibY - 0.6, p.z);
      const hk = V(p.x, p.y + hookY + 0.3, p.z);
      mainCable.position.copy(top).add(hk).multiplyScalar(0.5);
      mainCable.scale.y = top.distanceTo(hk);
      if (this.craneTrolley) this.craneTrolley.position.z = p.z;
    });
    const w = 11 + Math.floor(r() * 3), dd = 13 + Math.floor(r() * 3);
    const b = this.pathBuilding(cur.x, z1 + dd / 2, w, dd, y);
    this.addBoltSpot(V(mx, y + 14.4, mz - 3));
    this.reachObjective(last ? reachText(this.job.target) : 'Ride the crane platform across', this.boxTrigger(cur.x - w / 2, cur.x + w / 2, y - 0.5, y + 5, z1 + 0.5, z1 + dd));
    Object.assign(cur, { z: z1 + dd, w, b });
  }

  towerCrane(mx, mz, topY, px, z0, z1) {
    const b = new GB();
    const Y = '#ffc21a', D = '#e0a810';
    const s = 1.6;
    // mast lattice
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add(new THREE.BoxGeometry(0.16, topY, 0.16), Y, [sx * s / 2, topY / 2, sz * s / 2]);
    for (let yy = 1.5; yy < topY; yy += 1.6) {
      for (const sz of [-1, 1]) b.add(new THREE.BoxGeometry(s, 0.08, 0.08), D, [0, yy, sz * s / 2]);
      for (const sx of [-1, 1]) b.add(new THREE.BoxGeometry(0.08, 0.08, s), D, [sx * s / 2, yy, 0]);
      b.add(new THREE.BoxGeometry(0.06, 2.2, 0.06), D, [0, yy + 0.8, s / 2], [0, 0, 0.78]);
      b.add(new THREE.BoxGeometry(0.06, 2.2, 0.06), D, [s / 2, yy + 0.8, 0], [0.78, 0, 0]);
    }
    // cabin
    b.add(new RoundedBoxGeometry(1.8, 1.6, 1.8, 2, 0.1), '#f4f4f0', [0, topY + 0.8, 0]);
    b.add(new THREE.BoxGeometry(1.82, 0.7, 1.4), '#7fd3f0', [0, topY + 1.0, 0.25]);
    // jib along x toward path then along z
    const jl = px - mx + 2;
    b.add(new THREE.BoxGeometry(jl + 8, 0.7, 0.9), Y, [(jl - 8) / 2, topY + 2.0, 0]);
    for (let i = -8; i < jl; i += 1.3) b.add(new THREE.BoxGeometry(0.06, 0.95, 0.06), D, [i, topY + 2.0, 0.42], [0, 0, 0.7]);
    b.add(new THREE.BoxGeometry(2.2, 1.6, 1.4), '#8a929c', [-7, topY + 1.2, 0]);
    b.add(new THREE.ConeGeometry(0.6, 3, 4), Y, [0, topY + 3.9, 0]);
    const m = new THREE.Mesh(b.build(), M.vcMetal());
    m.position.set(mx, 0, mz);
    m.castShadow = true;
    this.cityGroup.add(m);
    // cross rail along z at path x
    const rail = new GB();
    rail.add(new THREE.BoxGeometry(0.7, 0.6, z1 - z0 + 6), Y, [0, 0, 0]);
    for (let i = 0; i < z1 - z0 + 6; i += 1.3) rail.add(new THREE.BoxGeometry(0.06, 0.8, 0.06), D, [0.32, 0, -(z1 - z0 + 6) / 2 + i], [0.7, 0, 0]);
    const rm = new THREE.Mesh(rail.build(), M.vcMetal());
    rm.position.set(px, topY + 0.2, mz);
    this.cityGroup.add(rm);
    const trolley = new THREE.Mesh(new RoundedBoxGeometry(1.0, 0.5, 1.0, 1, 0.05), plainMat('#3a3f48'));
    trolley.position.set(px, topY - 0.25, mz);
    this.cityGroup.add(trolley);
    this.craneTrolley = trolley;
    this.physics.addStaticBox(mx, topY / 2, mz, s / 2, topY / 2, s / 2);
  }

  // lift: carry a battery to the generator, ride lift up
  seg_lift(cur, d, last) {
    const r = this.rnd;
    const y = cur.y;
    const dh = [9, 10, 11, 12][Math.min(3, d)];
    this.addCheckpoint(V(cur.x, y, cur.z - 7));
    const w = 11 + Math.floor(r() * 3), dd = 13 + Math.floor(r() * 3);
    const h = y + dh, x = cur.x;
    const b = this.pathBuilding(x, cur.z + dd / 2, w, dd, h, { nz: 0.25 });
    const lx = x + 1.6, lz = cur.z - 1.45;
    // mast
    const mast = new GB();
    for (const sx of [-1, 1]) mast.add(new THREE.BoxGeometry(0.14, dh + 3, 0.14), '#ffc21a', [sx * 0.5, (dh + 3) / 2, 0]);
    for (let yy = 0.5; yy < dh + 3; yy += 0.8) mast.add(new THREE.BoxGeometry(1.0, 0.06, 0.06), '#e0a810', [0, yy, 0]);
    const mm = new THREE.Mesh(mast.build(), M.vcMetal());
    mm.position.set(lx, y, cur.z - 0.2);
    this.cityGroup.add(mm);
    // lift cage platform
    const cg = new GB();
    cg.add(new RoundedBoxGeometry(2.4, 0.16, 2.2, 2, 0.04), '#8592a3', [0, 0, 0]);
    for (const [sx, sz, len, rot] of [[-1.18, 0, 2.2, 0], [1.18, 0, 2.2, 0]]) {
      cg.add(new THREE.BoxGeometry(0.05, 1.1, len), '#ffc21a', [sx, 0.55, sz]);
      cg.add(new THREE.BoxGeometry(0.08, 0.08, len), '#ffc21a', [sx, 1.1, sz]);
    }
    cg.add(new THREE.BoxGeometry(2.4, 0.08, 0.08), '#ffc21a', [0, 1.1, -1.08]);
    const cm = new THREE.Group();
    const cmesh = new THREE.Mesh(cg.build(), M.vcMetal());
    cmesh.castShadow = true; cmesh.receiveShadow = true;
    cm.add(cmesh);
    const lampM = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), new THREE.MeshStandardMaterial({ color: '#ff3a3a', emissive: '#ff0000', emissiveIntensity: 0.5 }));
    lampM.position.set(1.18, 1.25, -1.08);
    cm.add(lampM);
    this.group.add(cm);
    const lift = new PObj({ mesh: cm, type: 'platform' });
    const ly0 = y + 0.08;
    this.physics.createBody(lift, V(lx, ly0, lz), null, [{ type: 'box', h: [1.2, 0.08, 1.1] }, { type: 'box', h: [0.03, 0.55, 1.1], p: [1.18, 0.55, 0] }, { type: 'box', h: [0.03, 0.55, 1.1], p: [-1.18, 0.55, 0] }, { type: 'box', h: [1.2, 0.55, 0.03], p: [0, 0.55, -1.08] }], { kind: 'kinematic' });
    // generator
    const gx = x - 2.8, gz = cur.z - 2.2;
    const gen = new THREE.Mesh(propGeos().generator, M.vcFlat());
    gen.position.set(gx, y, gz);
    gen.castShadow = true;
    this.cityGroup.add(gen);
    this.physics.addStaticBox(gx, y + 0.55, gz, 0.7, 0.55, 0.45);
    const socketP = V(gx + 0.95, y + 0.05, gz + 0.1);
    const socket = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.32, 0.08, 18), plainMat('#3a3f48'));
    socket.position.copy(socketP);
    this.cityGroup.add(socket);
    const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.4, 4), new THREE.MeshBasicMaterial({ color: '#ffde3b' }));
    arrow.rotation.x = Math.PI;
    arrow.position.copy(socketP).add(V(0, 1.2, 0));
    this.group.add(arrow);
    // cable from generator to lift
    const cable = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(gx + 0.5, y + 1.1, gz - 0.2), V((gx + lx) / 2, y + 0.05, gz - 0.6), V(lx - 0.5, y + 0.3, cur.z - 0.4)]), 20, 0.04, 6), plainMat('#1d1f24'));
    this.cityGroup.add(cable);
    // battery somewhere on the roof
    const bspots = [V(x - w / 2 + 1.4, y + 0.02, cur.z - 9), V(x + w / 2 - 1.4, y + 0.02, cur.z - 10), V(x - w / 2 + 1.5, y + 0.02, cur.z - 5)];
    const bp = bspots[Math.floor(r() * bspots.length)];
    const batt = this.addMeshObj(new THREE.Mesh(propGeos().battery, M.vcFlat()), bp, null, [{ type: 'cyl', hh: 0.36, r: 0.22, p: [0, 0.36, 0] }], { density: 120, angDamp: 0.5 }, { type: 'battery', grabbable: true, nailable: false });
    // shield crates around battery
    this.crate(bp.clone().add(V(0.9, 0.46, 0.3)));
    this.crate(bp.clone().add(V(-0.2, 0.46, 1.0)));
    // live wire hazard
    if (d >= 1) this.zapZone(V(x + 0.4, y, cur.z - 5.5), 1.0);
    const o1 = this.objective('Find a battery and plug in the generator');
    o1.hint = 'grab';
    let powered = false, rising = false, liftY = ly0, atTop = false;
    this.updaters.push((dt) => {
      arrow.position.y = socketP.y + 1.2 + Math.sin(this.time * 4) * 0.15;
      arrow.visible = !powered;
      if (!powered && !batt.removed) {
        const bpos = batt.currP;
        if (bpos.distanceTo(socketP) < 1.35) {
          powered = true;
          if (ctx.player.holding === batt) ctx.player.drop();
          this.physics.remove(batt);
          const bm = new THREE.Mesh(propGeos().battery, M.vcFlat());
          bm.position.copy(socketP).add(V(0, 0.02, 0));
          this.cityGroup.add(bm);
          lampM.material = new THREE.MeshStandardMaterial({ color: '#3aff6a', emissive: '#00ff40', emissiveIntensity: 1.2 });
          ctx.fx.burst(socketP.clone().add(V(0, 0.8, 0)), 'spark', 30);
          ctx.audio.play('powerup');
          this.completeObjective(o1);
          this.emit('event', 'powered');
        }
      }
    });
    this.fixedUpdaters.push((dt) => {
      if (powered && !atTop) {
        const pp = ctx.player.pos;
        const on = Math.abs(pp.x - lx) < 1.25 && Math.abs(pp.z - lz) < 1.15 && pp.y > liftY - 0.3 && pp.y < liftY + 1.5;
        if (on) rising = true;
        if (rising) {
          liftY = Math.min(h + 0.08, liftY + dt * 2.6);
          if (liftY >= h + 0.08) atTop = true;
        }
      }
      lift.body.setNextKinematicTranslation({ x: lx, y: liftY, z: lz });
    });
    this.addBoltSpot(V(x - w / 2 + 1.5, h + 0.8, cur.z + dd - 1.5));
    this.reachObjective(last ? reachText(this.job.target) : 'Ride the lift to the top', this.boxTrigger(x - w / 2, x + w / 2, h - 0.5, h + 6, cur.z + 0.4, cur.z + dd));
    Object.assign(cur, { x, z: cur.z + dd, y: h, w, b });
  }

  zapZone(p, radius) {
    // sparking cable coil in a puddle
    const g = new THREE.Group();
    g.position.copy(p);
    const puddle = new THREE.Mesh(new THREE.CircleGeometry(radius + 0.3, 24), new THREE.MeshStandardMaterial({ color: '#4fb8ff', roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.6 }));
    puddle.rotation.x = -Math.PI / 2;
    puddle.position.y = 0.02;
    g.add(puddle);
    const coil = new THREE.Mesh(new THREE.TorusGeometry(0.35, 0.05, 8, 24), plainMat('#1d1f24'));
    coil.rotation.x = Math.PI / 2;
    coil.position.y = 0.06;
    g.add(coil);
    const light = new THREE.PointLight('#7fe9ff', 2, 5);
    light.position.y = 0.5;
    g.add(light);
    this.cityGroup.add(g);
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.4), new THREE.MeshStandardMaterial({ map: TX.signTex('ZAP!', '#ffde3b', '#26282c'), side: THREE.DoubleSide }));
    sign.position.copy(p).add(V(0, 1.0, -0.04));
    sign.rotation.y = Math.PI;
    this.cityGroup.add(sign);
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.0, 6), plainMat('#59606b'));
    post.position.copy(p).add(V(0, 0.5, 0));
    this.cityGroup.add(post);
    this.zaps.push({ p: p.clone(), r: radius, light, t: 0 });
  }

  // drawbridge with lever (plunger)
  seg_drawbridge(cur, d, last) {
    const r = this.rnd;
    const y = cur.y;
    const gap = [6, 6.6, 7.2, 7.8][Math.min(3, d)];
    const z0 = cur.z, z1 = cur.z + gap;
    this.toolPickup('plunger', V(cur.x + 2.5, y, cur.z - 4), 4);
    this.addCheckpoint(V(cur.x, y, cur.z - 5));
    const w = 11 + Math.floor(r() * 3), dd = 13 + Math.floor(r() * 3);
    const b = this.pathBuilding(cur.x, z1 + dd / 2, w, dd, y, { nz: 0 });
    // bridge plate hinged at z1
    const L = gap + 0.6;
    const bg = new GB();
    bg.add(new RoundedBoxGeometry(2.6, 0.16, L, 2, 0.04), '#8592a3', [0, 0, -L / 2]);
    for (let i = 0; i < L; i += 0.6) bg.add(new THREE.BoxGeometry(2.4, 0.04, 0.06), '#6a7686', [0, 0.1, -i - 0.3]);
    for (const sx of [-1, 1]) bg.add(new THREE.BoxGeometry(0.1, 0.2, L), '#f5c518', [sx * 1.3, 0.1, -L / 2]);
    const bm = new THREE.Group();
    const bmesh = new THREE.Mesh(bg.build(), M.vcMetal());
    bmesh.castShadow = true; bmesh.receiveShadow = true;
    bm.add(bmesh);
    this.group.add(bm);
    const bridge = new PObj({ mesh: bm, type: 'platform' });
    const hinge = V(cur.x, y - 0.08, z1 + 0.05);
    this.physics.createBody(bridge, hinge, new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0)), [{ type: 'box', h: [1.3, 0.08, L / 2], p: [0, 0, -L / 2] }], { kind: 'kinematic' });
    // lever on far roof
    const G = propGeos();
    const lv = new THREE.Group();
    lv.position.set(cur.x + 2.6, y, z1 + 1.4);
    const base = new THREE.Mesh(G.lever.base, M.vcFlat());
    lv.add(base);
    const stick = new THREE.Mesh(G.lever.stick, M.vcFlat());
    stick.position.y = 0.32;
    stick.rotation.x = 0.6;
    lv.add(stick);
    lv.rotation.y = Math.PI;
    this.cityGroup.add(lv);
    const lobj = this.addMeshObj(new THREE.Group(), lv.position.clone().add(V(0, 0.55, 0)), null, [{ type: 'box', h: [0.3, 0.4, 0.3] }], { kind: 'fixed' }, { type: 'lever' });
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 0.5), new THREE.MeshStandardMaterial({ map: TX.signTex('PULL ME', '#e3404a', '#ffffff') }));
    sign.position.copy(lv.position).add(V(0, 1.4, -0.1));
    sign.rotation.y = Math.PI;
    this.cityGroup.add(sign);
    let ang = -Math.PI / 2, lowering = false;
    const o1 = this.objective('Yank the lever with the Plunger Gun');
    o1.hint = 'plunger';
    lobj.onPull = () => {
      if (lowering) return;
      lowering = true;
      stick.rotation.x = -0.6;
      ctx.audio.play('clank');
      ctx.audio.play('powerup');
      this.completeObjective(o1);
    };
    this.levers.push(lobj);
    this.fixedUpdaters.push((dt) => {
      if (lowering && ang < 0) ang = Math.min(0, ang + dt * 1.4);
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(ang, 0, 0));
      bridge.body.setNextKinematicRotation(q);
    });
    this.addBoltSpot(V(cur.x - 3.5, y + 1.0, z1 + 2));
    this.reachObjective(last ? reachText(this.job.target) : 'Cross the drawbridge', this.boxTrigger(cur.x - w / 2, cur.x + w / 2, y - 0.5, y + 5, z1 + 0.8, z1 + dd));
    Object.assign(cur, { z: z1 + dd, w, b });
  }

  // spring pad jump to a lower roof
  seg_spring(cur, d, last) {
    const r = this.rnd;
    const y = cur.y;
    const gap = [9, 9.6, 10.2, 10.8][Math.min(3, d)];
    this.toolPickup('spring', V(cur.x - 2.5, y, cur.z - 4.5), 2);
    this.addCheckpoint(V(cur.x, y, cur.z - 6));
    const z0 = cur.z + gap;
    const w = 12 + Math.floor(r() * 2), dd = 14;
    const h = y - 2.5;
    const b = this.pathBuilding(cur.x, z0 + dd / 2, w, dd, h);
    this.addBoltSpot(V(cur.x, y + 6, cur.z + gap * 0.45));
    this.reachObjective(last ? reachText(this.job.target) : 'Bounce across with the Spring Pad', this.boxTrigger(cur.x - w / 2, cur.x + w / 2, h - 0.5, h + 8, z0 + 0.5, z0 + dd));
    this.objectives[this.objectives.length - 1].hint = 'spring';
    Object.assign(cur, { z: z0 + dd, y: h, w, b });
  }

  // pressure plate gate
  seg_plate(cur, d, last) {
    const r = this.rnd;
    const y = cur.y;
    const w = cur.w, dd = 12 + Math.floor(r() * 3), x = cur.x;
    this.addCheckpoint(V(x, y, cur.z - 4));
    const b = this.pathBuilding(x, cur.z + dd / 2, w, dd, y, { nz: 0 });
    const gz = cur.z + 0.3;
    // wall with gate
    const gateW = 2.6, H = 3.4, T = 0.4;
    const sideW = (w - gateW) / 2;
    for (const sx of [-1, 1]) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(sideW, H, T), facadeMat('concrete'));
      m.position.set(x + sx * (gateW / 2 + sideW / 2), y + H / 2, gz);
      m.castShadow = true;
      this.cityGroup.add(m);
      this.physics.addStaticBox(m.position.x, m.position.y, gz, sideW / 2, H / 2, T / 2);
    }
    const gg = new GB();
    for (let i = 0; i < 9; i++) gg.add(new THREE.CylinderGeometry(0.04, 0.04, H, 8), '#3a3f48', [-gateW / 2 + 0.15 + i * 0.29, H / 2, 0]);
    for (const yy of [0.3, H / 2, H - 0.3]) gg.add(new THREE.BoxGeometry(gateW, 0.12, 0.1), '#f5c518', [0, yy, 0]);
    const gm = new THREE.Group();
    gm.add(new THREE.Mesh(gg.build(), M.vcMetal()));
    this.group.add(gm);
    const gate = new PObj({ mesh: gm, type: 'gate' });
    this.physics.createBody(gate, V(x, y, gz), null, [{ type: 'box', h: [gateW / 2, H / 2, 0.08], p: [0, H / 2, 0] }], { kind: 'kinematic' });
    // plate
    const px = x + (r() > 0.5 ? 2.6 : -2.6), pz = cur.z - 2.6;
    const plate = new THREE.Mesh(new RoundedBoxGeometry(1.4, 0.12, 1.4, 2, 0.04), plainMat('#e3404a', { roughness: 0.5 }));
    plate.position.set(px, y + 0.06, pz);
    this.cityGroup.add(plate);
    const plateRim = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.04, 1.7), plainMat('#f5c518'));
    plateRim.position.set(px, y + 0.02, pz);
    this.cityGroup.add(plateRim);
    // heavy crate
    const cp = V(x + (px > x ? -3.5 : 3.5), y + 0.56, cur.z - 7.5);
    const heavy = this.crate(cp, 1.1, true);
    heavy.data.heavy = true;
    const o1 = this.objective('Weigh down the pressure plate');
    o1.hint = 'grab';
    let open = 0, opened = false;
    this.updaters.push(() => {
      const hp = heavy.currP;
      const on = !heavy.removed && Math.abs(hp.x - px) < 0.95 && Math.abs(hp.z - pz) < 0.95 && hp.y < y + 1.4 && ctx.player.holding !== heavy;
      plate.position.y = y + (on ? 0.02 : 0.06);
      if (on && !opened) {
        opened = true;
        ctx.audio.play('powerup');
        this.completeObjective(o1);
      }
    });
    this.fixedUpdaters.push((dt) => {
      if (opened) open = Math.min(1, open + dt * 0.8);
      gate.body.setNextKinematicTranslation({ x, y: y + open * (H - 0.2), z: gz });
    });
    this.reachObjective(last ? reachText(this.job.target) : 'Head through the gate', this.boxTrigger(x - w / 2, x + w / 2, y - 0.5, y + 4, gz + 1.0, cur.z + dd));
    Object.assign(cur, { z: cur.z + dd, y, w, b });
  }

  // ------------------------------------------------------------------ finale
  buildFinale(cur) {
    const y = cur.y;
    const b = cur.b;
    // sign letters on the far edge of the last roof
    const text = this.job.target;
    const tg = new TextGeometry(text, { font, size: 2.2, depth: 0.5, curveSegments: 4, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.06, bevelSegments: 2 });
    tg.computeBoundingBox();
    const tw = tg.boundingBox.max.x - tg.boundingBox.min.x;
    tg.translate(-tw / 2, 0, 0);
    const letters = new THREE.Mesh(tg, new THREE.MeshStandardMaterial({ color: '#ffd23f', roughness: 0.35, metalness: 0.2, emissive: '#7a4a00', emissiveIntensity: 0.35 }));
    letters.position.set(b.x, y + 1.6, b.z + b.d / 2 - 0.9);
    letters.rotation.y = Math.PI;
    letters.castShadow = true;
    this.cityGroup.add(letters);
    // sign frame
    const fr = new GB();
    for (let i = -1; i <= 1; i++) fr.add(new THREE.BoxGeometry(0.18, 4.2, 0.18), '#59606b', [i * (tw / 2), 2.1, 0.5]);
    fr.add(new THREE.BoxGeometry(tw + 1, 0.16, 0.16), '#59606b', [0, 1.5, 0.5]);
    fr.add(new THREE.BoxGeometry(tw + 1, 0.16, 0.16), '#59606b', [0, 3.9, 0.5]);
    const frm = new THREE.Mesh(fr.build(), M.vcMetal());
    frm.position.set(b.x, y, b.z + b.d / 2 - 0.9);
    this.cityGroup.add(frm);
    // bulbs
    const bulbMat = new THREE.MeshStandardMaterial({ color: '#fff4c2', emissive: '#ffde8a', emissiveIntensity: 1.5 });
    const bulbG = new THREE.SphereGeometry(0.07, 8, 6);
    const nb = Math.floor(tw / 0.45);
    const bulbs = new THREE.InstancedMesh(bulbG, bulbMat, nb * 2);
    const mm = new THREE.Matrix4();
    for (let i = 0; i < nb; i++) {
      mm.setPosition(b.x - tw / 2 + i * 0.45, y + 1.35, b.z + b.d / 2 - 1.2);
      bulbs.setMatrixAt(i * 2, mm);
      mm.setPosition(b.x - tw / 2 + i * 0.45, y + 4.1, b.z + b.d / 2 - 1.2);
      bulbs.setMatrixAt(i * 2 + 1, mm);
    }
    this.cityGroup.add(bulbs);
    // punch clock
    const pc = new THREE.Mesh(propGeos().punchclock, M.vcFlat());
    const pcp = V(b.x + 2.5, y, b.z + b.d / 2 - 3.2);
    pc.position.copy(pcp);
    pc.rotation.y = Math.PI;
    pc.castShadow = true;
    this.cityGroup.add(pc);
    this.physics.addStaticBox(pcp.x, y + 1.0, pcp.z, 0.3, 1.0, 0.2);
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 0.45), new THREE.MeshStandardMaterial({ map: TX.signTex('CLOCK OUT', '#1f8a80', '#ffffff') }));
    sign.position.copy(pcp).add(V(0, 2.05, -0.01));
    sign.rotation.y = Math.PI;
    this.cityGroup.add(sign);
    this.punchClock = { p: pcp.clone(), mesh: pc };
    const flag = new THREE.Mesh(propGeos().flag, M.vcFlat());
    flag.position.copy(pcp).add(V(1.2, 0, 0));
    this.cityGroup.add(flag);
    const cloth = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.55, 8, 4), new THREE.MeshStandardMaterial({ map: TX.hazardTex('#2fb3a8', '#ffffff', 'flagc'), side: THREE.DoubleSide }));
    cloth.position.copy(pcp).add(V(1.65, 1.85, 0));
    this.cityGroup.add(cloth);
    this.updaters.push(() => {
      const p = cloth.geometry.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const xx = p.getX(i);
        p.setZ(i, Math.sin(this.time * 6 + xx * 5) * 0.08 * (xx + 0.45));
      }
      p.needsUpdate = true;
    });
    this.objective('Clock out at the punch clock').punch = true;
    this.finaleZ = b.z;
  }

  // ------------------------------------------------------------------ background city
  buildBackground() {
    const r = this.rnd;
    const T = this.theme;
    const zMin = -50, zMax = this.length ? this.length + 50 : 300;
    const end = this.objectives.length ? 0 : 0;
    const maxZ = (this.reserved.reduce((m, q) => Math.max(m, q[1]), 0)) + 50;
    const blocked = (z0, z1) => this.reserved.some((q) => q[2] > 900 && z1 > q[0] && z0 < q[1]);
    for (const side of [-1, 1]) {
      // row 1: close, either tall walls or low roofs
      let z = zMin;
      while (z < maxZ) {
        const d = 9 + r() * 8;
        if (!blocked(z, z + d)) {
          const pathH = Math.max(this.pathHeightAt(z), this.pathHeightAt(z + d / 2), this.pathHeightAt(z + d));
          const tall = r() < 0.55;
          const h = Math.max(8, tall ? pathH + 6 + r() * 16 : pathH - 14 - r() * 10);
          const w = 6 + r() * 3;
          const style = T.bg[Math.floor(r() * T.bg.length)];
          makeBuilding(this, side * (10 + w / 2), z + d / 2, w, d, h, { style, rnd: r, decor: r() < 0.6, decorCount: 2, frames: null, collide: true, fireEscape: false });
        }
        z += d + 1 + r() * 2.5;
      }
      // row 2 beyond the avenue
      z = zMin - 20;
      while (z < maxZ + 20) {
        const d = 14 + r() * 14;
        if (!blocked(z, z + d)) {
          const h = 25 + r() * 60;
          const w = 14 + r() * 12;
          const style = T.bg[Math.floor(r() * T.bg.length)];
          makeBuilding(this, side * (30 + w / 2), z + d / 2, w, d, h, { style, rnd: r, decor: r() < 0.5, decorCount: 1, frames: null, collide: false, fireEscape: r() < 0.3 });
        }
        z += d + 3 + r() * 4;
      }
    }
    // giant Havoc Tower (long-term goal) in the distance
    this.towerAnchor = V(-70, 0, maxZ * 0.55);
  }
  pathHeightAt(z) {
    let best = -1e9, near = null, nd = 1e9;
    for (const q of this.reserved) {
      if (z >= q[0] - 0.5 && z <= q[1] + 0.5) best = Math.max(best, q[3]);
      const dz = Math.min(Math.abs(z - q[0]), Math.abs(z - q[1]));
      if (dz < nd) { nd = dz; near = q; }
    }
    if (best > -1e9) return best;
    return near ? near[3] : this.theme.heightBase;
  }
  // activate checkpoints the player walks past
  updateCheckpoints(pl) {
    if (this.activeCP === undefined) this.activeCP = 0;
    for (let i = this.activeCP + 1; i < this.checkpoints.length; i++) {
      const c = this.checkpoints[i].p;
      if (pl.grounded && Math.hypot(pl.pos.x - c.x, pl.pos.z - c.z) < 5 && Math.abs(pl.pos.y - c.y) < 1.8) {
        this.activeCP = i;
        this.emit('checkpoint', i);
      }
    }
  }
  respawnPoint() {
    return this.checkpoints[this.activeCP || 0];
  }

  // ------------------------------------------------------------------ bolts
  placeBolts() {
    const r = this.rnd;
    const spots = this.boltSpots.slice();
    const chosen = [];
    while (chosen.length < 3 && spots.length) chosen.push(spots.splice(Math.floor(r() * spots.length), 1)[0]);
    const G = propGeos();
    chosen.forEach((p, i) => {
      const m = new THREE.Mesh(G.bolt, M.gold());
      m.position.copy(p);
      m.scale.setScalar(1.6);
      m.castShadow = true;
      this.group.add(m);
      const glow = new THREE.PointLight('#ffcf4a', 2.5, 3.5);
      m.add(glow);
      this.bolts.push({ m, p: p.clone(), i, taken: false });
    });
  }

  // ------------------------------------------------------------------ update
  fixedUpdate(dt) {
    for (const f of this.fixedUpdaters) f(dt, this.time);
  }
  update(dt) {
    this.time += dt;
    for (const f of this.updaters) f(dt);
    const pl = ctx.player;
    const pp = pl.pos;
    // triggers
    for (const t of this.triggers) {
      if (t.fired && t.once) continue;
      const b = t.box;
      if (pp.x > b.min.x && pp.x < b.max.x && pp.y > b.min.y && pp.y < b.max.y && pp.z > b.min.z && pp.z < b.max.z) {
        t.fired = true;
        if (pl.alive) t.fn();
      }
    }
    // wall broken objective helper
    if (this.wallBroken && !this._wallDone) {
      this._wallDone = true;
    }
    // pickups
    for (const k of this.pickups) {
      if (k.taken) continue;
      k.g.rotation.y += dt * 1.6;
      k.tm.position.y = -0.2 + Math.sin(this.time * 2.5) * 0.08;
      k.ring.scale.setScalar(1 + Math.sin(this.time * 4) * 0.08);
      if (pl.alive && pp.distanceTo(k.pos) < 1.9) {
        k.taken = true;
        this.group.remove(k.g);
        pl.giveTool(k.tool, k.charges);
      }
    }
    // bolts
    const magnet = ctx.save && ctx.save.data.upgrades.magnet ? 3.2 : 1.4;
    for (const b of this.bolts) {
      if (b.taken) continue;
      b.m.rotation.y += dt * 2.2;
      b.m.position.y = b.p.y + Math.sin(this.time * 2 + b.i) * 0.12;
      const d = pp.clone().add(V(0, 0.9, 0)).distanceTo(b.m.position);
      if (pl.alive && d < magnet) {
        if (d > 1.0) b.m.position.lerp(pp.clone().add(V(0, 0.9, 0)), Math.min(1, dt * 8));
        else {
          b.taken = true;
          this.group.remove(b.m);
          this.emit('bolt', b);
        }
      }
    }
    // zaps
    for (const z of this.zaps) {
      z.t -= dt;
      if (z.t < 0) {
        z.t = 0.15 + Math.random() * 0.5;
        z.light.intensity = 1 + Math.random() * 4;
        if (ctx.fx) ctx.fx.zap(z.p.clone().add(V(0, 0.1, 0)), 0.9);
      }
      if (pl.alive && Math.hypot(pp.x - z.p.x, pp.z - z.p.z) < z.r && Math.abs(pp.y - z.p.y) < 0.6) pl.hurt(999, 'zap');
    }
    // punch clock
    if (this.punchClock && pl.alive && !this.done) {
      const d = Math.hypot(pp.x - this.punchClock.p.x, pp.z - this.punchClock.p.z);
      const o = this.currentObjective();
      this.nearClock = d < 2.3 && Math.abs(pp.y - this.punchClock.p.y) < 2;
      if (this.nearClock && o && o.punch) {
        if (ctx.input.consume('interact') || d < 1.15) {
          this.done = true;
          this.completeObjective(o);
          this.emit('complete');
        }
      }
    }
  }

  dispose() {
    this.group.traverse((o) => {
      if (o.isInstancedMesh) o.dispose();
    });
    if (this.group.parent) this.group.parent.remove(this.group);
  }
}

const matStore = {};
function mat(key, make) {
  if (!matStore[key]) matStore[key] = make();
  return matStore[key];
}
function ease(t) {
  return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
}
export function reachText(t) {
  const n = titleCase(t);
  return 'Reach ' + (n.startsWith('The ') ? n : 'the ' + n);
}
export function titleCase(s) {
  return s.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
}
