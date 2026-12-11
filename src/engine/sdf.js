// SDF sculpting + surface-nets polygonizer.
// Every organic model in the game (workers, hats, cars, trees, tools) is sculpted from
// smoothly blended signed-distance primitives and meshed into ONE continuous surface,
// so limbs, necks and joints flow into each other instead of being glued-together parts.
import * as THREE from 'three';

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

function smin(a, b, k) {
  if (k <= 0) return a < b ? a : b;
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
}
function smax(a, b, k) { return -smin(-a, -b, k); }

const _c = new THREE.Color();
function toRGB(c) {
  if (Array.isArray(c)) return c;
  _c.set(c);
  return [_c.r, _c.g, _c.b];
}

// Rotation helper: returns inverse 3x3 (as array) for transforming world point into local frame
function invRot(euler) {
  if (!euler) return null;
  const m = new THREE.Matrix4().makeRotationFromEuler(
    euler.isEuler ? euler : new THREE.Euler(euler[0] || 0, euler[1] || 0, euler[2] || 0, euler[3] || 'XYZ')
  );
  m.invert();
  const e = m.elements;
  return [e[0], e[4], e[8], e[1], e[5], e[9], e[2], e[6], e[10]];
}

export class Sculpt {
  constructor() {
    this.prims = []; // shape prims (add/sub) in order
    this.paints = []; // paint-only prims (color regions)
  }

  _push(f, aabb, o = {}) {
    const p = {
      f,
      min: aabb[0],
      max: aabb[1],
      k: o.k ?? 0,
      sub: !!o.sub,
      inter: !!o.inter,
      color: o.color !== undefined ? o.color : 0xffffff,
      region: o.region,
      bone: o.bone ?? 0,
      onlyOver: o.onlyOver,
      onBones: o.onBones,
      noColor: !!o.noColor,
    };
    if (o.paint) this.paints.push(p);
    else this.prims.push(p);
    return this;
  }

  // ---- primitives ---------------------------------------------------------
  sphere(c, r, o) {
    const [cx, cy, cz] = c;
    return this._push(
      (x, y, z) => Math.hypot(x - cx, y - cy, z - cz) - r,
      [[cx - r, cy - r, cz - r], [cx + r, cy + r, cz + r]],
      o
    );
  }

  // Approximate ellipsoid distance (iq), optional rotation
  ellipsoid(c, rad, o = {}) {
    const [cx, cy, cz] = c;
    const [rx, ry, rz] = rad;
    const R = invRot(o.rot);
    const m = Math.max(rx, ry, rz);
    return this._push(
      (x, y, z) => {
        let px = x - cx, py = y - cy, pz = z - cz;
        if (R) {
          const tx = R[0] * px + R[1] * py + R[2] * pz;
          const ty = R[3] * px + R[4] * py + R[5] * pz;
          const tz = R[6] * px + R[7] * py + R[8] * pz;
          px = tx; py = ty; pz = tz;
        }
        const k0 = Math.hypot(px / rx, py / ry, pz / rz);
        const k1 = Math.hypot(px / (rx * rx), py / (ry * ry), pz / (rz * rz));
        if (k1 < 1e-9) return -Math.min(rx, ry, rz);
        return (k0 * (k0 - 1.0)) / k1;
      },
      [[cx - m, cy - m, cz - m], [cx + m, cy + m, cz + m]],
      o
    );
  }

  // capsule between a and b
  capsule(a, b, r, o) {
    return this.cone(a, b, r, r, o);
  }

  // round cone (iq sdRoundCone between two points with radii r1, r2)
  cone(a, b, r1, r2, o) {
    const [ax, ay, az] = a;
    const [bx, by, bz] = b;
    const bax = bx - ax, bay = by - ay, baz = bz - az;
    const l2 = bax * bax + bay * bay + baz * baz;
    const rr = r1 - r2;
    const a2 = l2 - rr * rr;
    const il2 = 1.0 / l2;
    const m = Math.max(r1, r2);
    return this._push(
      (x, y, z) => {
        const pax = x - ax, pay = y - ay, paz = z - az;
        const yv = pax * bax + pay * bay + paz * baz;
        const zv = yv - l2;
        const qx = pax * l2 - bax * yv, qy = pay * l2 - bay * yv, qz = paz * l2 - baz * yv;
        const x2 = qx * qx + qy * qy + qz * qz;
        const y2 = yv * yv * l2;
        const z2 = zv * zv * l2;
        const k = Math.sign(rr) * rr * rr * x2;
        if (Math.sign(zv) * a2 * z2 > k) return Math.sqrt(x2 + z2) * il2 - r2;
        if (Math.sign(yv) * a2 * y2 < k) return Math.sqrt(x2 + y2) * il2 - r1;
        return (Math.sqrt(x2 * a2 * il2) + yv * rr) * il2 - r1;
      },
      [
        [Math.min(ax, bx) - m, Math.min(ay, by) - m, Math.min(az, bz) - m],
        [Math.max(ax, bx) + m, Math.max(ay, by) + m, Math.max(az, bz) + m],
      ],
      o
    );
  }

  // rounded box: c center, h half extents, r rounding, optional rot
  box(c, h, r = 0, o = {}) {
    const [cx, cy, cz] = c;
    const [hx, hy, hz] = h;
    const R = invRot(o.rot);
    const ex = hx, ey = hy, ez = hz;
    const ix = hx - r, iy = hy - r, iz = hz - r;
    const m = R ? Math.hypot(ex, ey, ez) : 0;
    return this._push(
      (x, y, z) => {
        let px = x - cx, py = y - cy, pz = z - cz;
        if (R) {
          const tx = R[0] * px + R[1] * py + R[2] * pz;
          const ty = R[3] * px + R[4] * py + R[5] * pz;
          const tz = R[6] * px + R[7] * py + R[8] * pz;
          px = tx; py = ty; pz = tz;
        }
        const qx = Math.abs(px) - ix, qy = Math.abs(py) - iy, qz = Math.abs(pz) - iz;
        const ox = qx > 0 ? qx : 0, oy = qy > 0 ? qy : 0, oz = qz > 0 ? qz : 0;
        return Math.hypot(ox, oy, oz) + Math.min(Math.max(qx, qy, qz), 0) - r;
      },
      R
        ? [[cx - m, cy - m, cz - m], [cx + m, cy + m, cz + m]]
        : [[cx - ex, cy - ey, cz - ez], [cx + ex, cy + ey, cz + ez]],
      o
    );
  }

  // torus in local XZ plane (axis = local Y), optional rot
  torus(c, R0, r, o = {}) {
    const [cx, cy, cz] = c;
    const R = invRot(o.rot);
    const m = R0 + r;
    return this._push(
      (x, y, z) => {
        let px = x - cx, py = y - cy, pz = z - cz;
        if (R) {
          const tx = R[0] * px + R[1] * py + R[2] * pz;
          const ty = R[3] * px + R[4] * py + R[5] * pz;
          const tz = R[6] * px + R[7] * py + R[8] * pz;
          px = tx; py = ty; pz = tz;
        }
        const q = Math.hypot(px, pz) - R0;
        return Math.hypot(q, py) - r;
      },
      [[cx - m, cy - m, cz - m], [cx + m, cy + m, cz + m]],
      o
    );
  }

  // capped cylinder along local Y with rounding r, radius ra, half height hh
  cylinder(c, ra, hh, r = 0, o = {}) {
    const [cx, cy, cz] = c;
    const R = invRot(o.rot);
    const m = Math.hypot(ra, hh);
    return this._push(
      (x, y, z) => {
        let px = x - cx, py = y - cy, pz = z - cz;
        if (R) {
          const tx = R[0] * px + R[1] * py + R[2] * pz;
          const ty = R[3] * px + R[4] * py + R[5] * pz;
          const tz = R[6] * px + R[7] * py + R[8] * pz;
          px = tx; py = ty; pz = tz;
        }
        const dx = Math.hypot(px, pz) - ra + r;
        const dy = Math.abs(py) - hh + r;
        return Math.min(Math.max(dx, dy), 0) + Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) - r;
      },
      R ? [[cx - m, cy - m, cz - m], [cx + m, cy + m, cz + m]] : [[cx - ra, cy - hh, cz - ra], [cx + ra, cy + hh, cz + ra]],
      o
    );
  }

  // half-space: keeps points where dot(p - point, n) < 0 (use with inter / sub)
  plane(point, n, o = {}) {
    const [px0, py0, pz0] = point;
    const l = Math.hypot(n[0], n[1], n[2]);
    const nx = n[0] / l, ny = n[1] / l, nz = n[2] / l;
    const B = 100;
    return this._push(
      (x, y, z) => (x - px0) * nx + (y - py0) * ny + (z - pz0) * nz,
      [[-B, -B, -B], [B, B, B]],
      o
    );
  }

  // generic custom distance function with explicit bounds
  custom(f, min, max, o) {
    return this._push(f, [min, max], o);
  }

  // ---- evaluation -----------------------------------------------------------
  dist(x, y, z) {
    let d = 1e9;
    const P = this.prims;
    for (let i = 0; i < P.length; i++) {
      const p = P[i];
      if (p.inter) {
        d = smax(d, p.f(x, y, z), p.k);
        continue;
      }
      // AABB early-out
      const ax = x < p.min[0] ? p.min[0] - x : x > p.max[0] ? x - p.max[0] : 0;
      const ay = y < p.min[1] ? p.min[1] - y : y > p.max[1] ? y - p.max[1] : 0;
      const az = z < p.min[2] ? p.min[2] - z : z > p.max[2] ? z - p.max[2] : 0;
      const bd = ax || ay || az ? Math.sqrt(ax * ax + ay * ay + az * az) : 0;
      if (p.sub) {
        if (bd >= p.k - d && bd > 0) continue;
        d = smax(d, -p.f(x, y, z), p.k);
      } else {
        if (bd >= d + p.k && bd > 0) continue;
        d = smin(d, p.f(x, y, z), p.k);
      }
    }
    return d;
  }

  bounds() {
    const min = [1e9, 1e9, 1e9], max = [-1e9, -1e9, -1e9];
    for (const p of this.prims) {
      if (p.sub || p.inter) continue;
      for (let i = 0; i < 3; i++) {
        min[i] = Math.min(min[i], p.min[i] - p.k);
        max[i] = Math.max(max[i], p.max[i] + p.k);
      }
    }
    return { min, max };
  }

  // color / region / bone info for a surface point
  surfaceInfo(x, y, z) {
    let best = null, bd = 1e9;
    for (const p of this.prims) {
      if (p.sub || p.inter || p.noColor) continue;
      const d = p.f(x, y, z);
      if (d < bd) { bd = d; best = p; }
    }
    let color = best ? best.color : 0xffffff;
    let region = best ? best.region : undefined;
    for (const p of this.paints) {
      if (p.f(x, y, z) < 0) {
        if (p.onlyOver && region !== p.onlyOver) continue;
        if (p.onBones && best && !p.onBones.includes(best.bone)) continue;
        if (p.color !== undefined && p.region === undefined) { color = p.color; region = undefined; }
        else { region = p.region; color = p.color; }
      }
    }
    return { color, region };
  }

  // Ray march to find a surface point from origin along dir; returns {p, n} or null
  raycast(origin, dir, maxDist = 2) {
    let t = 0;
    for (let i = 0; i < 128 && t < maxDist; i++) {
      const x = origin[0] + dir[0] * t, y = origin[1] + dir[1] * t, z = origin[2] + dir[2] * t;
      const d = this.dist(x, y, z);
      if (d < 0.0005) {
        const n = this.grad(x, y, z, 0.002);
        return { p: [x, y, z], n };
      }
      t += Math.max(d * 0.9, 0.0008);
    }
    return null;
  }

  grad(x, y, z, e) {
    const dx = this.dist(x + e, y, z) - this.dist(x - e, y, z);
    const dy = this.dist(x, y + e, z) - this.dist(x, y - e, z);
    const dz = this.dist(x, y, z + e) - this.dist(x, y, z - e);
    const l = Math.hypot(dx, dy, dz) || 1;
    return [dx / l, dy / l, dz / l];
  }
}

// ---- Surface nets polygonizer ---------------------------------------------
// options: cell (size), regions (map region->color, for initial vertex colors),
// bones: [{weightBlend}] enabling skin weights from prim.bone
export function polygonize(sculpt, opts = {}) {
  const cell = opts.cell ?? 0.01;
  const b = sculpt.bounds();
  const pad = cell * 2;
  const min = [b.min[0] - pad, b.min[1] - pad, b.min[2] - pad];
  const nx = Math.ceil((b.max[0] + pad - min[0]) / cell) + 1;
  const ny = Math.ceil((b.max[1] + pad - min[1]) / cell) + 1;
  const nz = Math.ceil((b.max[2] + pad - min[2]) / cell) + 1;
  const N = nx * ny * nz;
  const vals = new Float32Array(N);
  const idx = (i, j, k) => i + nx * (j + ny * k);

  // coarse pass
  const C = 4;
  const cnx = Math.floor((nx - 1) / C) + 1, cny = Math.floor((ny - 1) / C) + 1, cnz = Math.floor((nz - 1) / C) + 1;
  const coarse = new Float32Array(cnx * cny * cnz);
  for (let k = 0; k < cnz; k++)
    for (let j = 0; j < cny; j++)
      for (let i = 0; i < cnx; i++) {
        coarse[i + cnx * (j + cny * k)] = sculpt.dist(min[0] + i * C * cell, min[1] + j * C * cell, min[2] + k * C * cell);
      }
  const thresh = cell * (C * 0.5 * 1.7321 + 2.2);
  for (let k = 0; k < nz; k++) {
    const ck = Math.min(Math.round(k / C), cnz - 1);
    const z = min[2] + k * cell;
    for (let j = 0; j < ny; j++) {
      const cj = Math.min(Math.round(j / C), cny - 1);
      const y = min[1] + j * cell;
      for (let i = 0; i < nx; i++) {
        const ci = Math.min(Math.round(i / C), cnx - 1);
        const dc = coarse[ci + cnx * (cj + cny * ck)];
        const id = i + nx * (j + ny * k);
        if (Math.abs(dc) > thresh) vals[id] = dc;
        else vals[id] = sculpt.dist(min[0] + i * cell, y, z);
      }
    }
  }

  // vertices
  const cellIdx = new Int32Array((nx - 1) * (ny - 1) * (nz - 1)).fill(-1);
  const cid = (i, j, k) => i + (nx - 1) * (j + (ny - 1) * k);
  const pos = [];
  const cornerOff = [
    [0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0],
    [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1],
  ];
  const edges = [
    [0, 1], [2, 3], [4, 5], [6, 7],
    [0, 2], [1, 3], [4, 6], [5, 7],
    [0, 4], [1, 5], [2, 6], [3, 7],
  ];
  const cv = new Float32Array(8);
  for (let k = 0; k < nz - 1; k++)
    for (let j = 0; j < ny - 1; j++)
      for (let i = 0; i < nx - 1; i++) {
        let mask = 0;
        for (let c = 0; c < 8; c++) {
          const o = cornerOff[c];
          const v = vals[idx(i + o[0], j + o[1], k + o[2])];
          cv[c] = v;
          if (v < 0) mask |= 1 << c;
        }
        if (mask === 0 || mask === 255) continue;
        let sx = 0, sy = 0, sz = 0, n = 0;
        for (const [a, bb] of edges) {
          const va = cv[a], vb = cv[bb];
          if (va < 0 === vb < 0) continue;
          const t = va / (va - vb);
          const oa = cornerOff[a], ob = cornerOff[bb];
          sx += oa[0] + (ob[0] - oa[0]) * t;
          sy += oa[1] + (ob[1] - oa[1]) * t;
          sz += oa[2] + (ob[2] - oa[2]) * t;
          n++;
        }
        cellIdx[cid(i, j, k)] = pos.length / 3;
        pos.push(min[0] + (i + sx / n) * cell, min[1] + (j + sy / n) * cell, min[2] + (k + sz / n) * cell);
      }

  // faces
  const indices = [];
  const quad = (a, b2, c, d, flip) => {
    if (a < 0 || b2 < 0 || c < 0 || d < 0) return;
    if (flip) indices.push(a, d, c, a, c, b2);
    else indices.push(a, b2, c, a, c, d);
  };
  for (let k = 1; k < nz - 1; k++)
    for (let j = 1; j < ny - 1; j++)
      for (let i = 1; i < nx - 1; i++) {
        const v0 = vals[idx(i, j, k)];
        const s0 = v0 < 0;
        // x edge
        if (i < nx - 1) {
          const v1 = vals[idx(i + 1, j, k)];
          if (s0 !== v1 < 0)
            quad(cellIdx[cid(i, j - 1, k - 1)], cellIdx[cid(i, j, k - 1)], cellIdx[cid(i, j, k)], cellIdx[cid(i, j - 1, k)], !s0);
        }
        if (j < ny - 1) {
          const v1 = vals[idx(i, j + 1, k)];
          if (s0 !== v1 < 0)
            quad(cellIdx[cid(i - 1, j, k - 1)], cellIdx[cid(i - 1, j, k)], cellIdx[cid(i, j, k)], cellIdx[cid(i, j, k - 1)], !s0);
        }
        if (k < nz - 1) {
          const v1 = vals[idx(i, j, k + 1)];
          if (s0 !== v1 < 0)
            quad(cellIdx[cid(i - 1, j - 1, k)], cellIdx[cid(i, j - 1, k)], cellIdx[cid(i, j, k)], cellIdx[cid(i - 1, j, k)], !s0);
        }
      }

  // project vertices onto surface + normals from gradient
  const vc = pos.length / 3;
  const P = new Float32Array(pos);
  const Nrm = new Float32Array(vc * 3);
  const e = cell * 0.5;
  for (let v = 0; v < vc; v++) {
    let x = P[v * 3], y = P[v * 3 + 1], z = P[v * 3 + 2];
    for (let it = 0; it < 2; it++) {
      const d = sculpt.dist(x, y, z);
      const g = sculpt.grad(x, y, z, e);
      const step = clamp(d, -cell, cell);
      x -= g[0] * step; y -= g[1] * step; z -= g[2] * step;
    }
    const g = sculpt.grad(x, y, z, e);
    P[v * 3] = x; P[v * 3 + 1] = y; P[v * 3 + 2] = z;
    Nrm[v * 3] = g[0]; Nrm[v * 3 + 1] = g[1]; Nrm[v * 3 + 2] = g[2];
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(P, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(Nrm, 3));
  geo.setIndex(vc > 65535 ? new THREE.Uint32BufferAttribute(indices, 1) : new THREE.Uint16BufferAttribute(indices, 1));

  // colors + regions (supersampled in the tangent plane for anti-aliased paint edges)
  const cols = new Float32Array(vc * 3);
  const regions = new Array(vc);
  const regionMap = opts.regions || {};
  const ss = opts.supersample ?? cell * 0.45;
  const offs = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [0.7, 0.7], [-0.7, -0.7], [0.7, -0.7], [-0.7, 0.7]];
  for (let v = 0; v < vc; v++) {
    const x = P[v * 3], y = P[v * 3 + 1], z = P[v * 3 + 2];
    const nx0 = Nrm[v * 3], ny0 = Nrm[v * 3 + 1], nz0 = Nrm[v * 3 + 2];
    // tangent basis
    let tx = 0, ty = 0, tz = 0;
    if (Math.abs(ny0) < 0.9) { tx = nz0; ty = 0; tz = -nx0; } else { tx = 0; ty = -nz0; tz = ny0; }
    let tl = Math.hypot(tx, ty, tz) || 1; tx /= tl; ty /= tl; tz /= tl;
    const bx = ny0 * tz - nz0 * ty, by = nz0 * tx - nx0 * tz, bz = nx0 * ty - ny0 * tx;
    const entries = [];
    for (const [a, b2] of offs) {
      const info = sculpt.surfaceInfo(x + (tx * a + bx * b2) * ss, y + (ty * a + by * b2) * ss, z + (tz * a + bz * b2) * ss);
      const key = info.region !== undefined ? info.region : info.color;
      let e = entries.find((q) => q.k === key);
      if (!e) {
        const c = toRGB(info.region !== undefined && regionMap[info.region] !== undefined ? regionMap[info.region] : info.color);
        e = { k: key, r: info.region, c: [srgbToLinear(c[0]), srgbToLinear(c[1]), srgbToLinear(c[2])], w: 0 };
        entries.push(e);
      }
      e.w += 1 / offs.length;
    }
    regions[v] = entries;
    let r = 0, g = 0, bb = 0;
    for (const e of entries) { r += e.c[0] * e.w; g += e.c[1] * e.w; bb += e.c[2] * e.w; }
    cols[v * 3] = r; cols[v * 3 + 1] = g; cols[v * 3 + 2] = bb;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  geo.userData.regions = regions;

  // skin weights: rigid to the nearest prim's bone, blended only inside joint spheres
  if (opts.skin) {
    const blend = opts.skinBlend ?? 0.05;
    const joints = opts.joints || [];
    const si = new Uint16Array(vc * 4);
    const sw = new Float32Array(vc * 4);
    const shapePrims = sculpt.prims.filter((p) => !p.sub && !p.inter);
    const ds = new Float32Array(shapePrims.length);
    const jointBetween = (a, b2) => {
      if (joints[b2] && joints[b2].parent === a) return joints[b2];
      if (joints[a] && joints[a].parent === b2) return joints[a];
      return null;
    };
    for (let v = 0; v < vc; v++) {
      const x = P[v * 3], y = P[v * 3 + 1], z = P[v * 3 + 2];
      let dmin = 1e9, b0 = 0;
      for (let i = 0; i < shapePrims.length; i++) {
        const d = shapePrims[i].f(x, y, z);
        ds[i] = d;
        if (d < dmin) { dmin = d; b0 = shapePrims[i].bone; }
      }
      const acc = new Map();
      acc.set(b0, 1);
      for (let i = 0; i < shapePrims.length; i++) {
        const bn = shapePrims[i].bone;
        if (bn === b0) continue;
        const t = 1 - (ds[i] - dmin) / blend;
        if (t <= 0) continue;
        const j = jointBetween(b0, bn);
        if (!j) continue;
        const dj = Math.hypot(x - j.pos[0], y - j.pos[1], z - j.pos[2]);
        const f = 1 - dj / j.r;
        if (f <= 0) continue;
        const w = t * t * (f * f * (3 - 2 * f));
        acc.set(bn, Math.max(acc.get(bn) || 0, w));
      }
      const arr = [...acc.entries()].sort((a, c) => c[1] - a[1]).slice(0, 4);
      let sum = 0;
      for (const a of arr) sum += a[1];
      for (let q = 0; q < 4; q++) {
        si[v * 4 + q] = arr[q] ? arr[q][0] : 0;
        sw[v * 4 + q] = arr[q] ? arr[q][1] / sum : 0;
      }
    }
    geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
    geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
  }
  geo.computeBoundingSphere();
  geo.computeBoundingBox();
  return geo;
}

export function srgbToLinear(c) {
  return c < 0.04045 ? c * 0.0773993808 : Math.pow(c * 0.9478672986 + 0.0521327014, 2.4);
}

// recolor a geometry built with regions (returns a NEW color attribute)
export function regionColors(geo, palette) {
  const regions = geo.userData.regions;
  const n = regions.length;
  const out = new Float32Array(n * 3);
  const cache = {};
  for (const key in palette) {
    const c = toRGB(palette[key]);
    cache[key] = [srgbToLinear(c[0]), srgbToLinear(c[1]), srgbToLinear(c[2])];
  }
  for (let v = 0; v < n; v++) {
    let r = 0, g = 0, b = 0;
    for (const e of regions[v]) {
      const c = e.r !== undefined && cache[e.r] ? cache[e.r] : e.c;
      r += c[0] * e.w; g += c[1] * e.w; b += c[2] * e.w;
    }
    out[v * 3] = r; out[v * 3 + 1] = g; out[v * 3 + 2] = b;
  }
  return new THREE.BufferAttribute(out, 3);
}

// Convenience: sculpt -> mesh geometry (cached by key)
const geoCache = new Map();
export function sculptGeo(key, build, opts = {}) {
  if (geoCache.has(key)) return geoCache.get(key);
  const s = new Sculpt();
  build(s);
  const g = polygonize(s, opts);
  g.userData.sculpt = opts.keepSculpt ? s : null;
  geoCache.set(key, g);
  return g;
}
