// The Havoc Tower: the player's own skyscraper. It grows one floor at a time and stands
// in the skyline of every job as the long-term goal.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { facadeMat, trimMat, plainMat } from './buildings.js';
import * as TX from '../engine/textures.js';
import { TOWER_GOAL } from '../game/data.js';

const FH = 2.6; // visual floor height

export class HavocTower {
  constructor() {
    this.group = new THREE.Group();
    this.floors = -1;
    this.beacon = null;
  }
  build(floors) {
    if (floors === this.floors) return;
    this.floors = floors;
    this.group.clear();
    const g = this.group;
    const done = Math.min(floors, TOWER_GOAL);
    // plinth
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(34, 6, 34), facadeMat('concrete'));
    plinth.position.y = 3;
    g.add(plinth);
    // tiers with setbacks every 25 floors
    let y = 6;
    let w = 26;
    const glass = facadeMat('glass');
    const glass2 = facadeMat('glass2');
    const trim = trimMat('glass');
    for (let f = 0; f < done; ) {
      const n = Math.min(25 - (f % 25), done - f);
      const h = n * FH;
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, w), (Math.floor(f / 25) % 2 ? glass2 : glass));
      // scale uvs so windows look right
      const uv = m.geometry.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (w / 3), uv.getY(i) * (h / 3.2));
      m.position.y = y + h / 2;
      g.add(m);
      y += h;
      f += n;
      if (f % 25 === 0 && f < TOWER_GOAL) {
        const band = new THREE.Mesh(new THREE.BoxGeometry(w + 1.2, 1.2, w + 1.2), trim);
        band.position.y = y + 0.6;
        g.add(band);
        y += 1.2;
        w -= 4;
      }
    }
    // steel frame of the floors under construction
    if (done < TOWER_GOAL) {
      const steel = plainMat('#e2603f', { roughness: 0.6, metalness: 0.3 });
      const frameFloors = 3;
      const cols = [];
      for (let i = 0; i <= 3; i++) for (let j = 0; j <= 3; j++) if (i === 0 || i === 3 || j === 0 || j === 3) cols.push([-w / 2 + (i * w) / 3, -w / 2 + (j * w) / 3]);
      for (const [cx, cz] of cols) {
        const c = new THREE.Mesh(new THREE.BoxGeometry(0.6, frameFloors * FH, 0.6), steel);
        c.position.set(cx, y + (frameFloors * FH) / 2, cz);
        g.add(c);
      }
      for (let f = 1; f <= frameFloors; f++) {
        for (const s of [-1, 1]) {
          const bx = new THREE.Mesh(new THREE.BoxGeometry(w, 0.5, 0.5), steel);
          bx.position.set(0, y + f * FH, (s * w) / 2);
          g.add(bx);
          const bz = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, w), steel);
          bz.position.set((s * w) / 2, y + f * FH, 0);
          g.add(bz);
        }
      }
      // tower crane on top
      const crane = plainMat('#ffc21a', { roughness: 0.5 });
      const mast = new THREE.Mesh(new THREE.BoxGeometry(1.4, 26, 1.4), crane);
      mast.position.set(w / 4, y + 13, w / 4);
      g.add(mast);
      const jib = new THREE.Mesh(new THREE.BoxGeometry(1.0, 1.0, 34), crane);
      jib.position.set(w / 4, y + 26, w / 4 + 8);
      g.add(jib);
      const cab = new THREE.Mesh(new RoundedBoxGeometry(2.2, 1.8, 2.2, 2, 0.2), plainMat('#ffffff'));
      cab.position.set(w / 4, y + 24.6, w / 4);
      g.add(cab);
      const cw = new THREE.Mesh(new THREE.BoxGeometry(2.2, 2.2, 3), plainMat('#8a929c'));
      cw.position.set(w / 4, y + 25.4, w / 4 - 7.5);
      g.add(cw);
      this.craneTop = y + 26;
    }
    // sign + beacon
    const top = done >= TOWER_GOAL ? y : y + 3 * FH;
    const signTex = TX.signTex('HAVOC TOWER', '#1d2b3a', '#ffd23f', 'havoctower');
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(22, 5.5), new THREE.MeshBasicMaterial({ map: signTex, fog: false }));
    sign.position.set(0, Math.max(14, Math.min(top - 4, 40)), 17.05);
    g.add(sign);
    const sign2 = sign.clone();
    sign2.rotation.y = Math.PI / 2;
    sign2.position.set(17.05, sign.position.y, 0);
    g.add(sign2);
    if (done >= TOWER_GOAL) {
      // golden spire!
      const spire = new THREE.Mesh(new THREE.ConeGeometry(4, 30, 8), plainMat('#ffd23f', { metalness: 0.6, roughness: 0.25, emissive: '#7a5a00', emissiveIntensity: 0.4 }));
      spire.position.y = y + 15;
      g.add(spire);
    }
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(1.4, 16, 10), new THREE.MeshBasicMaterial({ color: '#ff4a4a', fog: false, toneMapped: false }));
    beacon.position.y = top + (done >= TOWER_GOAL ? 31 : 28);
    g.add(beacon);
    this.beacon = beacon;
    this.height = beacon.position.y;
    g.traverse((o) => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; } });
  }
  update(t) {
    if (this.beacon) this.beacon.visible = Math.sin(t * 3) > -0.2;
  }
}
