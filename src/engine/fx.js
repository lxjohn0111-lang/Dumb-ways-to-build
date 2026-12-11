// Particles & one-shot effects: puffy cartoon dust/smoke, sparks, wood chips, confetti, stars,
// explosions with shockwave, electric zaps, tracers and the plunger projectile.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ctx } from './ctx.js';
import { propGeos, TOOL_GEO, M } from '../models/props.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3();
const _e = new THREE.Euler();
const _c = new THREE.Color();

function starGeo() {
  const sh = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
    const r = i % 2 ? 0.45 : 1;
    if (i === 0) sh.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    else sh.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  const g = new THREE.ExtrudeGeometry(sh, { depth: 0.3, bevelEnabled: true, bevelThickness: 0.12, bevelSize: 0.1, bevelSegments: 2 });
  g.center();
  g.scale(0.5, 0.5, 0.5);
  return g;
}

// kinds: geometry, material, gravity, drag, behaviour
const KINDS = {
  dust: { geo: () => new THREE.IcosahedronGeometry(0.5, 1), mat: () => new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 1, flatShading: false }), cap: 260, grav: -0.6, drag: 3.2, puff: true },
  smoke: { geo: () => new THREE.IcosahedronGeometry(0.5, 1), mat: () => new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 1 }), cap: 200, grav: -1.4, drag: 2.2, puff: true },
  fire: { geo: () => new THREE.IcosahedronGeometry(0.5, 1), mat: () => new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false }), cap: 120, grav: -2.5, drag: 3.5, puff: true },
  spark: { geo: () => new THREE.BoxGeometry(0.03, 0.03, 0.22), mat: () => new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false }), cap: 300, grav: 14, drag: 0.6, stretch: true },
  chip: { geo: () => new THREE.BoxGeometry(0.09, 0.035, 0.16), mat: () => new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.8 }), cap: 260, grav: 16, drag: 0.3, spin: true, bounce: true },
  confetti: { geo: () => new THREE.PlaneGeometry(0.09, 0.13), mat: () => new THREE.MeshBasicMaterial({ color: '#ffffff', side: THREE.DoubleSide }), cap: 500, grav: 3.2, drag: 2.2, spin: true, flutter: true },
  star: { geo: starGeo, mat: () => new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.35, emissive: '#7a5a00', emissiveIntensity: 0.5 }), cap: 80, grav: 3, drag: 2.5, spin: true },
  ember: { geo: () => new THREE.IcosahedronGeometry(0.03, 0), mat: () => new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false }), cap: 160, grav: -1.5, drag: 1.5 },
  feather: { geo: () => new THREE.PlaneGeometry(0.08, 0.2), mat: () => new THREE.MeshStandardMaterial({ color: '#ffffff', side: THREE.DoubleSide, roughness: 1 }), cap: 80, grav: 1.2, drag: 3, spin: true, flutter: true },
  splash: { geo: () => new THREE.IcosahedronGeometry(0.08, 0), mat: () => new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.3 }), cap: 160, grav: 14, drag: 0.4 },
  bolt: { geo: () => propGeos().bolt, mat: () => M.gold(), cap: 60, grav: 9, drag: 0.2, spin: true, bounce: true },
};

const DEFAULT_COLORS = {
  dust: ['#f4efe6', '#e8e0d2', '#ffffff'],
  smoke: ['#d8d3cc', '#c4beb6', '#eeeae4', '#b2aca5'],
  fire: ['#ffd23f', '#ff9a1a', '#ff6a1a', '#fff1a6'],
  spark: ['#fff3a0', '#ffd23f', '#ffb030'],
  chip: ['#d9a066'],
  confetti: ['#ff5fa8', '#ffde3b', '#3fd0ff', '#7b5cff', '#4cd964', '#ff7a1a', '#ffffff'],
  star: ['#ffde3b', '#ffd23f', '#fff1a6'],
  ember: ['#ffb030', '#ffd23f', '#ff7a1a'],
  feather: ['#cfd3da', '#b9bec7', '#ffffff'],
  splash: ['#3fd0ff'],
  bolt: ['#ffffff'],
};

class Pool {
  constructor(scene, name, def) {
    this.def = def;
    this.name = name;
    this.mesh = new THREE.InstancedMesh(def.geo(), def.mat(), def.cap);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = name === 'chip' || name === 'bolt';
    this.mesh.count = 0;
    this.mesh.setColorAt(0, _c.set('#ffffff'));
    scene.add(this.mesh);
    this.p = [];
  }
  spawn(pos, vel, size, life, color, extra) {
    if (this.p.length >= this.def.cap) this.p.shift();
    const rot = new THREE.Euler(Math.random() * 6, Math.random() * 6, Math.random() * 6);
    this.p.push({
      pos: pos.clone(), vel: vel.clone(), size, life, max: life, color: new THREE.Color(color), rot,
      av: V((Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14), ...extra,
    });
  }
  update(dt, camQ) {
    const d = this.def;
    const ps = this.p;
    let n = 0;
    for (let i = ps.length - 1; i >= 0; i--) {
      const p = ps[i];
      p.life -= dt;
      if (p.life <= 0) { ps.splice(i, 1); continue; }
    }
    for (const p of ps) {
      const k = 1 - p.life / p.max; // 0..1 age
      p.vel.y -= d.grav * dt;
      p.vel.multiplyScalar(Math.max(0, 1 - d.drag * dt));
      if (d.flutter) { p.vel.x += Math.sin(p.life * 9 + p.size * 50) * dt * 3; p.vel.z += Math.cos(p.life * 7 + p.size * 30) * dt * 3; }
      p.pos.addScaledVector(p.vel, dt);
      if (d.bounce && p.floor !== undefined && p.pos.y < p.floor) { p.pos.y = p.floor; p.vel.y *= -0.35; p.vel.x *= 0.6; p.vel.z *= 0.6; p.av.multiplyScalar(0.5); }
      let sc = p.size;
      if (d.puff) {
        // grow fast, then shrink away
        const g = k < 0.2 ? 0.45 + (k / 0.2) * 0.55 : 1 - Math.pow((k - 0.2) / 0.8, 2) * 0.95;
        sc = p.size * g * (1 + k * (p.grow || 0.6));
      } else if (k > 0.7) sc *= 1 - (k - 0.7) / 0.3;
      if (d.spin) { p.rot.x += p.av.x * dt; p.rot.y += p.av.y * dt; p.rot.z += p.av.z * dt; }
      if (d.stretch) {
        const sp = p.vel.length();
        _q.setFromUnitVectors(V(0, 0, 1), p.vel.clone().normalize());
        _s.set(sc, sc, sc * Math.min(3, 0.4 + sp * 0.12));
      } else {
        _q.setFromEuler(p.rot);
        _s.set(sc, sc, sc);
      }
      _m.compose(p.pos, _q, _s);
      this.mesh.setMatrixAt(n, _m);
      let col = p.color;
      if (this.name === 'fire') {
        _c.copy(p.color).lerp(_c.clone().set('#5a5450'), Math.max(0, k - 0.35) * 1.4);
        col = _c;
      }
      this.mesh.setColorAt(n, col);
      n++;
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
  clear() { this.p.length = 0; this.mesh.count = 0; }
}

export class FX {
  constructor(scene) {
    this.scene = scene;
    this.pools = {};
    for (const k in KINDS) this.pools[k] = new Pool(scene, k, KINDS[k]);
    this.temps = []; // {obj, t, max, update(k), done}
    this.lights = [];
    // shared shockwave material
    this.ringMat = new THREE.MeshBasicMaterial({ color: '#fff4d0', transparent: true, opacity: 0.8, depthWrite: false, toneMapped: false });
    this.ringGeo = new THREE.TorusGeometry(1, 0.08, 6, 40);
    this.flashGeo = new THREE.IcosahedronGeometry(1, 2);
    this.zapMat = new THREE.LineBasicMaterial({ color: '#bff3ff', toneMapped: false });
    this.zapMat2 = new THREE.LineBasicMaterial({ color: '#6fd8ff', toneMapped: false });
    this.tracerMat = new THREE.LineBasicMaterial({ color: '#fff3c0', transparent: true, opacity: 0.8, toneMapped: false });
    // a few reusable point lights for flashes (avoid shader recompiles)
    for (let i = 0; i < 3; i++) {
      const l = new THREE.PointLight('#ffb050', 0, 12, 1.5);
      scene.add(l);
      this.lights.push({ l, t: 0, max: 1, peak: 0 });
    }
  }

  floorAt(p) {
    if (!ctx.physics || !ctx.physics.world) return p.y - 5;
    const h = ctx.physics.raycast(V(p.x, p.y + 0.3, p.z), V(0, -1, 0), 6, { predicate: (o) => !o || (o.type !== 'player' && !o.crew) });
    return h ? h.point.y + 0.02 : p.y - 6;
  }

  burst(p, kind, n = 10, color) {
    const pool = this.pools[kind];
    if (!pool) return;
    const cols = color ? [color] : DEFAULT_COLORS[kind];
    const floor = KINDS[kind].bounce ? this.floorAt(p) : undefined;
    for (let i = 0; i < n; i++) {
      const c = cols[Math.floor(Math.random() * cols.length)];
      const dir = V(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize();
      let vel, size, life;
      switch (kind) {
        case 'dust': vel = dir.multiplyScalar(1.5 + Math.random() * 2); vel.y = Math.abs(vel.y) * 0.5 + 0.3; size = 0.22 + Math.random() * 0.25; life = 0.6 + Math.random() * 0.5; break;
        case 'smoke': vel = dir.multiplyScalar(2 + Math.random() * 4); vel.y = Math.abs(vel.y) + 1; size = 0.7 + Math.random() * 0.8; life = 1.4 + Math.random() * 1.2; break;
        case 'fire': vel = dir.multiplyScalar(3 + Math.random() * 6); vel.y = Math.abs(vel.y) * 0.8 + 1; size = 0.6 + Math.random() * 0.7; life = 0.45 + Math.random() * 0.4; break;
        case 'spark': vel = dir.multiplyScalar(4 + Math.random() * 7); vel.y += 2.5; size = 0.6 + Math.random() * 0.6; life = 0.25 + Math.random() * 0.35; break;
        case 'chip': vel = dir.multiplyScalar(2 + Math.random() * 4); vel.y = Math.abs(vel.y) * 1.5 + 2; size = 0.6 + Math.random() * 0.8; life = 1.6 + Math.random() * 1.2; break;
        case 'confetti': vel = dir.multiplyScalar(3 + Math.random() * 5); vel.y = Math.abs(vel.y) * 2 + 3; size = 0.8 + Math.random() * 0.6; life = 2 + Math.random() * 1.5; break;
        case 'star': vel = dir.multiplyScalar(2.5 + Math.random() * 3); vel.y = Math.abs(vel.y) + 1.5; size = 0.12 + Math.random() * 0.1; life = 0.7 + Math.random() * 0.4; break;
        case 'ember': vel = dir.multiplyScalar(0.6); vel.y = Math.abs(vel.y) + 0.8; size = 1 + Math.random(); life = 0.4 + Math.random() * 0.4; break;
        case 'feather': vel = dir.multiplyScalar(1 + Math.random() * 2); vel.y = Math.abs(vel.y) + 0.5; size = 0.8 + Math.random() * 0.5; life = 2 + Math.random(); break;
        case 'splash': vel = dir.multiplyScalar(2 + Math.random() * 4); vel.y = Math.abs(vel.y) * 2 + 2; size = 0.6 + Math.random() * 0.8; life = 0.8 + Math.random() * 0.4; break;
        case 'bolt': vel = dir.multiplyScalar(2 + Math.random() * 3); vel.y = Math.abs(vel.y) * 2 + 5; size = 1.3; life = 2.5; break;
        default: vel = dir; size = 0.3; life = 1;
      }
      pool.spawn(p, vel, size, life, c, { floor });
    }
  }

  // smoke trail puff (used by many things)
  puff(p, size = 0.4, color = '#f4efe6', vel = V(0, 0.6, 0)) {
    this.pools.dust.spawn(p, vel, size, 0.7, color, {});
  }

  flash(p, color = '#ffb050', intensity = 40, dur = 0.35, dist = 14) {
    const L = this.lights.reduce((a, b) => (a.t < b.t ? a : b));
    L.l.position.copy(p);
    L.l.color.set(color);
    L.l.distance = dist;
    L.peak = intensity;
    L.t = dur;
    L.max = dur;
  }

  explosion(p, scale = 1) {
    this.burst(p, 'fire', Math.round(16 * scale));
    this.burst(p, 'smoke', Math.round(18 * scale));
    this.burst(p, 'spark', Math.round(30 * scale));
    this.burst(p, 'chip', Math.round(10 * scale), '#6b5f55');
    this.burst(p, 'star', Math.round(6 * scale));
    this.flash(p, '#ffb050', 80 * scale, 0.5, 18);
    // white core flash sphere
    const core = new THREE.Mesh(this.flashGeo, new THREE.MeshBasicMaterial({ color: '#fff7d6', transparent: true, toneMapped: false, depthWrite: false }));
    core.position.copy(p);
    this.scene.add(core);
    this.temp(core, 0.22, (k) => { core.scale.setScalar((0.5 + k * 2.4) * scale); core.material.opacity = 1 - k; }, () => core.material.dispose());
    // shockwave ring on ground
    const ring = new THREE.Mesh(this.ringGeo, this.ringMat.clone());
    ring.rotation.x = Math.PI / 2;
    ring.position.copy(p).add(V(0, 0.15, 0));
    this.scene.add(ring);
    this.temp(ring, 0.5, (k) => { const s = (0.5 + k * 6) * scale; ring.scale.set(s, s, 1 + k * 3); ring.material.opacity = 0.85 * (1 - k); }, () => ring.material.dispose());
  }

  zap(p, r = 1) {
    const n = 2 + Math.floor(Math.random() * 2);
    for (let b = 0; b < n; b++) {
      const pts = [];
      let cur = p.clone().add(V((Math.random() - 0.5) * 0.3 * r, 0, (Math.random() - 0.5) * 0.3 * r));
      const dir = V(Math.random() - 0.5, Math.random() * 1.2 - 0.2, Math.random() - 0.5).normalize();
      pts.push(cur.clone());
      const seg = 6;
      for (let i = 0; i < seg; i++) {
        cur = cur.clone().addScaledVector(dir, (0.25 * r)).add(V((Math.random() - 0.5) * 0.35 * r, (Math.random() - 0.5) * 0.35 * r, (Math.random() - 0.5) * 0.35 * r));
        pts.push(cur.clone());
      }
      const g = new THREE.BufferGeometry().setFromPoints(pts);
      const line = new THREE.Line(g, b % 2 ? this.zapMat : this.zapMat2);
      this.scene.add(line);
      this.temp(line, 0.08 + Math.random() * 0.08, null, () => g.dispose());
    }
    this.burst(p, 'spark', 4, '#bff3ff');
    this.flash(p, '#6fd8ff', 14, 0.12, 6);
  }

  tracer(a, b) {
    const g = new THREE.BufferGeometry().setFromPoints([a, b]);
    const line = new THREE.Line(g, this.tracerMat);
    this.scene.add(line);
    this.temp(line, 0.05, null, () => g.dispose());
  }

  // plunger projectile flying out, sticking, then onHit
  plungerShot(from, to, onHit) {
    const g = new THREE.Group();
    const m = new THREE.Mesh(TOOL_GEO.plunger || new THREE.BoxGeometry(0.1, 0.1, 0.3), M.vc());
    m.scale.setScalar(1.3);
    g.add(m);
    const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 1, 4), new THREE.MeshBasicMaterial({ color: '#e7f0f2' }));
    this.scene.add(g, rope);
    const dist = from.distanceTo(to);
    const dur = Math.max(0.12, dist / 45);
    const dir = to.clone().sub(from).normalize();
    g.quaternion.setFromUnitVectors(V(0, 0, -1), dir);
    let hitDone = false;
    const total = dur * 2 + 0.15;
    this.temp(g, total, (k) => {
      const t = k * total;
      let s;
      if (t < dur) s = t / dur;
      else if (t < dur + 0.15) { s = 1; if (!hitDone) { hitDone = true; onHit && onHit(); } }
      else s = 1 - (t - dur - 0.15) / dur;
      const src = ctx.player ? ctx.player.camera.position.clone().add(V(0, -0.2, 0)) : from;
      const pos = src.clone().lerp(to, Math.max(0, s));
      g.position.copy(pos);
      const mid = src.clone().add(pos).multiplyScalar(0.5);
      rope.position.copy(mid);
      rope.scale.y = Math.max(0.01, src.distanceTo(pos));
      rope.lookAt(pos);
      rope.rotateX(Math.PI / 2);
    }, () => { this.scene.remove(rope); rope.geometry.dispose(); });
  }

  // generic temporary object with an update(k in 0..1)
  temp(obj, dur, upd, done) {
    this.temps.push({ obj, t: 0, dur, upd, done });
  }

  update(dt) {
    for (const k in this.pools) this.pools[k].update(dt);
    for (let i = this.temps.length - 1; i >= 0; i--) {
      const e = this.temps[i];
      e.t += dt;
      const k = Math.min(1, e.t / e.dur);
      if (e.upd) e.upd(k);
      if (k >= 1) {
        if (e.obj.parent) e.obj.parent.remove(e.obj);
        if (e.done) e.done();
        this.temps.splice(i, 1);
      }
    }
    for (const L of this.lights) {
      if (L.t > 0) {
        L.t -= dt;
        const k = Math.max(0, L.t / L.max);
        L.l.intensity = L.peak * k * k;
      } else L.l.intensity = 0;
    }
  }

  clear() {
    for (const k in this.pools) this.pools[k].clear();
    for (const e of this.temps) { if (e.obj.parent) e.obj.parent.remove(e.obj); if (e.done) e.done(); }
    this.temps.length = 0;
  }
}
