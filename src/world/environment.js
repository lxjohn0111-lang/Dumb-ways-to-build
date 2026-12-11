// Sky, lighting, fog, clouds, distant skyline, streets far below.
import * as THREE from 'three';
import * as TX from '../engine/textures.js';
import { cloudGeo, treeGeo, carGeo, wheelGeo, propGeos, M } from '../models/props.js';

export const THEMES = {
  brickside: {
    name: 'Brickside', skyTop: '#1aa9e6', skyHorizon: '#8fe6f3', skyBottom: '#7fd7ea', fog: '#9fe4f0', fogNear: 70, fogFar: 420,
    sun: '#fff1d6', sunI: 2.6, hemiSky: '#c8f2ff', hemiGround: '#e0b48a', hemiI: 1.55, sunDir: [0.55, 0.9, 0.35],
    styles: ['brick', 'blue', 'brick2', 'cream', 'teal', 'pink'], bg: ['brick', 'blue', 'cream', 'teal', 'brick2', 'concrete'], far: '#7fcfe6', heightBase: 30,
  },
  steel: {
    name: 'Steel Heights', skyTop: '#2c8fe0', skyHorizon: '#a8ecf7', skyBottom: '#9fe0ef', fog: '#aee8f2', fogNear: 80, fogFar: 460,
    sun: '#ffffff', sunI: 2.7, hemiSky: '#d2f0ff', hemiGround: '#b8a890', hemiI: 1.5, sunDir: [-0.4, 1.0, 0.45],
    styles: ['glass', 'concrete', 'glass2', 'blue', 'concrete'], bg: ['glass', 'glass2', 'concrete', 'blue'], far: '#8fd6ea', heightBase: 46,
  },
  sunset: {
    name: 'Sunset Docks', skyTop: '#5b4bd1', skyHorizon: '#ffb36b', skyBottom: '#ff9a6a', fog: '#ffb889', fogNear: 60, fogFar: 380,
    sun: '#ffc48a', sunI: 2.4, hemiSky: '#ffd0a8', hemiGround: '#a06a7a', hemiI: 1.35, sunDir: [-0.8, 0.35, 0.5],
    styles: ['sunset', 'brick2', 'container', 'cream', 'pink'], bg: ['sunset', 'brick', 'cream', 'pink'], far: '#e99a8a', heightBase: 32,
  },
  storm: {
    name: 'Storm Spire', skyTop: '#1d1446', skyHorizon: '#5a3c9c', skyBottom: '#3a2a70', fog: '#4a3488', fogNear: 40, fogFar: 260,
    sun: '#b9a8ff', sunI: 1.3, hemiSky: '#8f7cff', hemiGround: '#3a2a5a', hemiI: 1.2, sunDir: [0.3, 1.0, -0.4],
    styles: ['night', 'night2', 'concrete', 'night'], bg: ['night', 'night2'], far: '#5a4294', heightBase: 40, rain: true, lightning: true,
  },
};

export class Environment {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    scene.add(this.group);
    this.hemi = new THREE.HemisphereLight('#ffffff', '#ffffff', 1.5);
    this.sun = new THREE.DirectionalLight('#ffffff', 2.5);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const sc = this.sun.shadow.camera;
    sc.left = -38; sc.right = 38; sc.top = 38; sc.bottom = -38; sc.near = 1; sc.far = 220;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.04;
    scene.add(this.hemi, this.sun, this.sun.target);
    this.sunDir = new THREE.Vector3(0.5, 0.9, 0.3).normalize();
    this.clouds = [];
    this.cars = [];
    this.flash = 0;
    this.lightningT = 6;
  }

  setTheme(name, levelLen = 200) {
    const T = THEMES[name] || THEMES.brickside;
    this.theme = T;
    this.themeName = name;
    // clear
    this.group.clear();
    this.clouds = [];
    this.cars = [];
    const scene = this.scene;
    scene.fog = new THREE.Fog(T.fog, T.fogNear, T.fogFar);
    scene.background = new THREE.Color(T.skyHorizon);
    this.hemi.color.set(T.hemiSky);
    this.hemi.groundColor.set(T.hemiGround);
    this.hemi.intensity = T.hemiI;
    this.sun.color.set(T.sun);
    this.sun.intensity = T.sunI;
    this.baseSunI = T.sunI;
    this.baseHemiI = T.hemiI;
    this.sunDir.set(...T.sunDir).normalize();
    this.buildSky(T);
    this.buildClouds(T, levelLen);
    this.buildGround(T, levelLen);
    this.buildSkyline(T, levelLen);
    if (T.rain) this.buildRain();
    else this.rain = null;
  }

  buildSky(T) {
    const geo = new THREE.SphereGeometry(1400, 32, 16);
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: {
        top: { value: new THREE.Color(T.skyTop) }, hor: { value: new THREE.Color(T.skyHorizon) }, bot: { value: new THREE.Color(T.skyBottom) },
        sunDir: { value: this.sunDir.clone() }, sunCol: { value: new THREE.Color(T.sun) },
      },
      vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); vec4 p = modelViewMatrix * vec4(position,1.0); gl_Position = projectionMatrix * p; gl_Position.z = gl_Position.w; }`,
      fragmentShader: `uniform vec3 top; uniform vec3 hor; uniform vec3 bot; uniform vec3 sunDir; uniform vec3 sunCol; varying vec3 vDir;
        void main(){ float h = vDir.y; vec3 c = h > 0.0 ? mix(hor, top, pow(clamp(h,0.0,1.0), 0.55)) : mix(hor, bot, clamp(-h*3.0,0.0,1.0));
        float s = max(dot(normalize(vDir), normalize(sunDir)), 0.0);
        c += sunCol * (pow(s, 900.0) * 3.0 + pow(s, 14.0) * 0.22);
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        }`,
    });
    this.sky = new THREE.Mesh(geo, mat);
    this.sky.renderOrder = -10;
    this.sky.frustumCulled = false;
    this.group.add(this.sky);
  }

  buildClouds(T, len) {
    const mat = new THREE.MeshStandardMaterial({ color: T.rain ? '#6a5aa8' : '#ffffff', emissive: T.rain ? '#2a2050' : '#dff6ff', emissiveIntensity: T.rain ? 0.5 : 0.55, roughness: 1, fog: true });
    for (let i = 0; i < 16; i++) {
      const m = new THREE.Mesh(cloudGeo(i % 4), mat);
      const a = Math.random() * Math.PI * 2;
      const r = 160 + Math.random() * 380;
      m.position.set(Math.cos(a) * r, 70 + Math.random() * 90, len / 2 + Math.sin(a) * r);
      m.scale.setScalar(0.8 + Math.random() * 1.4);
      m.rotation.y = Math.random() * Math.PI;
      this.group.add(m);
      this.clouds.push(m);
    }
  }

  buildGround(T, len) {
    // asphalt plane
    const asph = TX.asphaltTex();
    const gm = new THREE.MeshStandardMaterial({ map: asph, roughness: 0.95 });
    asph.repeat.set(160, 160);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(1600, 1600), gm);
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(0, 0, len / 2);
    ground.receiveShadow = true;
    this.group.add(ground);
    // sidewalks along the avenues
    const sw = TX.sidewalkTex();
    const swm = new THREE.MeshStandardMaterial({ map: sw, roughness: 0.9 });
    sw.repeat.set(2, (len + 400) / 2);
    // avenues run between the first and second row of background buildings (|x| 19..30)
    for (const x of [-24.5, 24.5]) {
      for (const side of [-1, 1]) {
        const s = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.25, len + 400), swm);
        s.position.set(x + side * 4.6, 0.12, len / 2);
        s.receiveShadow = true;
        this.group.add(s);
      }
      // lane markings
      const lm = new THREE.Mesh(new THREE.PlaneGeometry(0.25, len + 400), new THREE.MeshBasicMaterial({ color: '#ffd23f' }));
      lm.rotation.x = -Math.PI / 2;
      lm.position.set(x, 0.03, len / 2);
      this.group.add(lm);
    }
    // trees + lamps along sidewalks
    const G = propGeos();
    const lampMat = M.vcMetal();
    for (let z = -60; z < len + 80; z += 14) {
      for (const x of [-29.1, -19.9, 19.9, 29.1]) {
        if (Math.random() < 0.65) {
          const t = new THREE.Mesh(treeGeo(Math.floor(Math.random() * 3)), M.vc());
          t.position.set(x, 0.25, z + Math.random() * 4);
          t.scale.setScalar(0.6 + Math.random() * 0.25);
          t.castShadow = false;
          this.group.add(t);
        } else {
          const l = new THREE.Mesh(G.lamp, lampMat);
          l.position.set(x, 0.25, z);
          l.rotation.y = x > 0 ? Math.PI : 0;
          this.group.add(l);
        }
      }
    }
    // traffic far below
    const kinds = ['sedan', 'taxi', 'beetle', 'red', 'green', 'van'];
    for (let i = 0; i < 18; i++) {
      const car = this.makeCar(kinds[i % kinds.length]);
      const lane = i % 4;
      const x = [-26.4, -22.6, 22.6, 26.4][lane];
      const dir = lane % 2 === 0 ? 1 : -1;
      car.position.set(x, 0, Math.random() * (len + 300) - 150);
      car.rotation.y = dir > 0 ? 0 : Math.PI;
      this.group.add(car);
      this.cars.push({ m: car, dir, speed: 9 + Math.random() * 6, min: -150, max: len + 150 });
    }
  }

  makeCar(kind) {
    const g = new THREE.Group();
    const body = new THREE.Mesh(carGeo(kind), M.vc());
    body.castShadow = true;
    g.add(body);
    const L = kind === 'van' ? 2.3 : kind === 'beetle' ? 1.8 : 2.1;
    for (const sx of [1, -1]) for (const sz of [1, -1]) {
      const w = new THREE.Mesh(wheelGeo(), M.vcFlat());
      w.position.set(sx * 0.88, 0.38, sz * (L - 0.55));
      g.add(w);
    }
    return g;
  }

  buildSkyline(T, len) {
    // mid-distance filler blocks + far silhouettes, merged per material
    const far = TX.farFacadeTex();
    far.repeat.set(1, 1);
    const farMat = new THREE.MeshStandardMaterial({ map: far, color: T.far, roughness: 1, fog: true });
    const geos = [];
    for (let i = 0; i < 140; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 230 + Math.random() * 420;
      const w = 18 + Math.random() * 30, d = 18 + Math.random() * 30, h = 30 + Math.random() * 120;
      const g = new THREE.BoxGeometry(w, h, d);
      const uv = g.attributes.uv;
      for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * (w / 12), uv.getY(k) * (h / 12));
      g.translate(Math.cos(a) * r, h / 2, len / 2 + Math.sin(a) * r);
      geos.push(g);
    }
    const merged = mergeBoxes(geos);
    const m = new THREE.Mesh(merged, farMat);
    this.group.add(m);
  }

  buildRain() {
    const n = 1500;
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(n * 6);
    for (let i = 0; i < n; i++) {
      const x = (Math.random() - 0.5) * 60, y = Math.random() * 40, z = (Math.random() - 0.5) * 60;
      pos.set([x, y, z, x + 0.05, y - 0.9, z], i * 6);
    }
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const lines = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: '#b8b0ff', transparent: true, opacity: 0.45, fog: true }));
    lines.frustumCulled = false;
    this.group.add(lines);
    this.rain = lines;
  }

  update(dt, camPos) {
    // sun follows camera for shadows
    this.sun.position.copy(camPos).addScaledVector(this.sunDir, 90);
    this.sun.target.position.copy(camPos);
    this.sky.position.copy(camPos);
    for (const c of this.clouds) c.position.x += dt * 1.2;
    for (const c of this.cars) {
      c.m.position.z += c.dir * c.speed * dt;
      if (c.m.position.z > c.max) c.m.position.z = c.min;
      if (c.m.position.z < c.min) c.m.position.z = c.max;
    }
    if (this.rain) {
      this.rain.position.set(camPos.x, camPos.y - 20 - ((performance.now() * 0.03) % 1) * 0, camPos.z);
      const p = this.rain.geometry.attributes.position;
      for (let i = 0; i < p.count; i += 2) {
        let y = p.getY(i) - dt * 28;
        if (y < 0) y += 40;
        p.setY(i, y);
        p.setY(i + 1, y - 0.9);
      }
      p.needsUpdate = true;
    }
    if (this.theme && this.theme.lightning) {
      this.lightningT -= dt;
      if (this.lightningT < 0) {
        this.lightningT = 5 + Math.random() * 9;
        this.flash = 1;
        if (this.onLightning) this.onLightning();
      }
    }
    if (this.flash > 0) {
      this.flash = Math.max(0, this.flash - dt * 3);
      const f = this.flash > 0.6 || (this.flash > 0.2 && this.flash < 0.35) ? 1 : 0;
      this.hemi.intensity = this.baseHemiI + f * 2.5;
      this.sun.intensity = this.baseSunI + f * 2;
    }
  }
}

function mergeBoxes(geos) {
  let count = 0, icount = 0;
  for (const g of geos) { count += g.attributes.position.count; icount += g.index.count; }
  const pos = new Float32Array(count * 3), nrm = new Float32Array(count * 3), uv = new Float32Array(count * 2);
  const idx = new Uint32Array(icount);
  let vo = 0, io = 0;
  for (const g of geos) {
    pos.set(g.attributes.position.array, vo * 3);
    nrm.set(g.attributes.normal.array, vo * 3);
    uv.set(g.attributes.uv.array, vo * 2);
    const gi = g.index.array;
    for (let i = 0; i < gi.length; i++) idx[io + i] = gi[i] + vo;
    vo += g.attributes.position.count;
    io += gi.length;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  out.setIndex(new THREE.BufferAttribute(idx, 1));
  out.computeBoundingSphere();
  return out;
}
