import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clamp, outCubic, BONE, HAZARD } from './util.js';

const TAU = Math.PI * 2;
const std = (color, extra) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, flatShading: true, ...extra });
const M = {
  base: std(0x2a2925), bone: std(BONE), stone: std(0xb9b5a8), grey: std(0x7b786f), dark: std(0x33322d),
  glass: std(0x35373a, { roughness: 0.4 }),
  leaf: std(0x8a8779), leaf2: std(0xa09c8c),
  hazard: std(HAZARD, { emissive: HAZARD, emissiveIntensity: 0.25 }),
  hazardBoth: std(HAZARD, { emissive: HAZARD, emissiveIntensity: 0.25, side: THREE.DoubleSide }),
  lit: new THREE.MeshBasicMaterial({ color: HAZARD }),
};
export const TOP = 0.8;      // height of the plinth, where every model stands
export const HALF = 8;       // half the plinth's width

/** Collects parts that grow out of the plinth in order, over a drawn blueprint. */
class Kit {
  constructor() {
    this.group = new THREE.Group();
    this.parts = [];
    this.edges = [];
    this.cues = [];
    this.cue = null;       // while set, new parts wait for that caption line
    const base = new THREE.Mesh(new THREE.BoxGeometry(HALF * 2, TOP, HALF * 2), M.base);
    base.position.y = TOP / 2;
    base.receiveShadow = true;
    const rim = new THREE.Mesh(new THREE.BoxGeometry(HALF * 2 + 0.06, 0.1, HALF * 2 + 0.06), M.hazard);
    rim.position.y = 0.16;
    this.group.add(base, rim);
  }
  add(geo, mat, x, y, z, order, ry = 0) {
    geo.computeBoundingBox();
    const base = geo.boundingBox.min.y;
    geo.translate(0, -base, 0);
    const m = new THREE.Mesh(geo, M[mat]);
    m.position.set(x, TOP + y, z);
    m.rotation.y = ry;
    m.castShadow = m.receiveShadow = true;
    m.updateMatrix();
    this.group.add(m);
    if (this.cue !== null) { this.cues.push({ m, i: this.cue, order }); m.visible = false; return m; }
    const e = new THREE.EdgesGeometry(geo, 30).applyMatrix4(m.matrix);
    this.edges.push(e);
    this.parts.push({ m, order });
    return m;
  }
  box(w, h, d, mat, x, y, z, order, ry) { return this.add(new THREE.BoxGeometry(w, h, d), mat, x, y, z, order, ry); }
  cyl(r0, r1, h, seg, mat, x, y, z, order) { return this.add(new THREE.CylinderGeometry(r0, r1, h, seg), mat, x, y, z, order); }
  ring(r0, r1, h, a0, a1, mat, x, y, z, order) {
    const s = new THREE.Shape();
    s.absarc(0, 0, r1, a0, a1, false);
    if (r0 > 0) s.absarc(0, 0, r0, a1, a0, true); else s.lineTo(0, 0);
    return this.add(new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: false, curveSegments: 28 }).rotateX(-Math.PI / 2), mat, x, y, z, order);
  }
  tree(x, z, s, order) {
    this.cyl(0.05, 0.07, 0.5 * s, 5, 'grey', x, 0, z, order);
    this.add(new THREE.IcosahedronGeometry(0.55 * s, 0), order * 100 % 2 > 1 ? 'leaf' : 'leaf2', x, 0.4 * s, z, order, x * 3);
  }
  finish() {
    this.wire = new THREE.LineBasicMaterial({ color: HAZARD, transparent: true });
    this.group.add(new THREE.LineSegments(mergeGeometries(this.edges), this.wire));
    this.edges.length = 0;
    // Once built, hundreds of parts are swapped for one mesh per material.
    const byMat = new Map();
    for (const { m } of this.parts) {
      m.updateMatrix();
      const g = (m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone()).applyMatrix4(m.matrix);
      g.deleteAttribute('uv');
      byMat.set(m.material, [...(byMat.get(m.material) ?? []), g]);
    }
    this.solid = new THREE.Group();
    for (const [mat, geos] of byMat) {
      const m = new THREE.Mesh(mergeGeometries(geos), mat);
      m.castShadow = m.receiveShadow = true;
      this.solid.add(m);
    }
    this.group.add(this.solid);
    this.build(0);
  }
  /** raised counts caption lines reached, e.g. 1.5 is halfway through the second. */
  raise(raised, built) {
    for (const { m, i, order } of this.cues) {
      const t = built ? outCubic(clamp((raised - i - order * 0.5) / 0.5)) : 0;
      m.visible = t > 0.001;
      m.scale.y = Math.max(t, 0.001);
    }
  }
  build(p) {
    if (p === this.last) return;
    this.last = p;
    const done = p >= 1;
    this.solid.visible = done;
    for (const { m, order } of this.parts) {
      const t = outCubic(clamp((p - order * 0.7) / 0.3));
      m.visible = !done && t > 0.001;
      m.scale.y = Math.max(t, 0.001);
    }
    this.wire.opacity = 0.55 * (1 - p) ** 1.5;
    this.wire.visible = p < 0.999;
  }
}

export function campus() {
  const k = new Kit();
  // Paths
  k.box(2, 0.06, 16, 'stone', 1.2, 0, 0, 0);
  k.box(16, 0.06, 1.6, 'stone', 0, 0, 4.6, 0);
  k.box(0.14, 0.09, 6.6, 'lit', 1.2, 0, 4.7, 0.02);
  // Long teaching block, left
  for (let f = 0; f < 5; f++) {
    const o = 0.08 + f * 0.09, y = f * 1.12;
    k.box(3.9, 0.9, 8.4, 'glass', -5, y, -2.2, o);
    k.box(4.4, 0.22, 9, 'bone', -5, y + 0.9, -2.2, o + 0.03);
    for (let i = 0; i < 9; i++) k.box(0.1, 0.9, 0.12, 'stone', -2.98, y, -6 + i * 0.95, o + 0.02);
  }
  k.box(2, 0.7, 2.6, 'grey', -5.2, 5.6, -3.6, 0.6);
  // Curved block, right
  for (let f = 0; f < 4; f++) {
    const o = 0.14 + f * 0.1, y = f * 1.12;
    k.ring(1.9, 4.3, 0.9, -0.5, Math.PI * 0.86, 'glass', 2.9, y, -2.4, o);
    k.ring(1.7, 4.6, 0.22, -0.54, Math.PI * 0.88, 'bone', 2.9, y + 0.9, -2.4, o + 0.03);
  }
  // Atrium tower between them
  k.cyl(1.5, 1.5, 7.4, 10, 'glass', -0.9, 0, -3.4, 0.4);
  for (let i = 0; i < 6; i++) k.cyl(1.62, 1.62, 0.12, 10, 'bone', -0.9, 1.1 + i * 1.12, -3.4, 0.45 + i * 0.05);
  k.cyl(1.75, 1.75, 0.3, 10, 'hazard', -0.9, 7.4, -3.4, 0.82);
  // Entrance canopy and steps
  for (let i = 0; i < 3; i++) k.box(4.4 - i * 0.5, 0.14, 1.5 - i * 0.4, 'stone', 1.2, i * 0.14, 1.7 - i * 0.2, 0.3);
  for (const x of [-0.5, 2.9]) k.cyl(0.08, 0.08, 1.9, 6, 'bone', x, 0, 2, 0.5);
  k.box(4.4, 0.16, 2.6, 'hazard', 1.2, 1.9, 1.2, 0.62);
  // Flagpoles
  for (let i = 0; i < 3; i++) {
    k.cyl(0.04, 0.04, 3, 5, 'bone', 4.4 + i * 0.9, 0, 6.4, 0.7);
    k.box(0.75, 0.42, 0.04, i === 1 ? 'hazard' : 'bone', 4.8 + i * 0.9, 2.5, 6.4, 0.85);
  }
  // Trees, benches, students
  const trees = [[-7, 3.2], [-5.4, 3.3], [-3.6, 3], [-1.8, 3.4], [-6.6, 6.4], [-4.8, 6.9], [-2.9, 6.3], [-1, 6.8], [3.4, 3.2], [5, 3.1], [6.7, 3.3], [7.2, 0.8], [3.2, 6.7], [7, -6.8], [5.3, -7.2]];
  trees.forEach(([x, z], i) => k.tree(x, z, 1 + (i * 37 % 10) / 16, 0.62 + (i % 8) * 0.045));
  [[0.6, 5.6], [1.8, 3.2], [2, 6.9], [-3.2, 4.7], [4.6, 4.5], [-5.8, 4.4], [0.8, 2.6]].forEach(([x, z], i) => {
    k.cyl(0.09, 0.12, 0.42, 6, i % 3 ? 'bone' : 'hazard', x, 0.06, z, 0.95);
    k.add(new THREE.IcosahedronGeometry(0.1, 0), 'stone', x, 0.5, z, 0.97);
  });
  k.finish();
  return { group: k.group, update: (p) => k.build(p) };
}

export function arena() {
  const k = new Kit();
  const open = 0.62, a0 = -Math.PI / 2 + open, a1 = Math.PI * 1.5 - open;   // gap faces the camera
  k.cyl(3.7, 3.7, 0.12, 40, 'dark', 0, 0, 0, 0);
  k.ring(3.3, 3.42, 0.15, 0, TAU - 0.001, 'lit', 0, 0, 0, 0.03);
  k.box(1.9, 0.07, 4.4, 'stone', 0, 0, 5.8, 0);
  for (let i = 0; i < 5; i++) {
    const r = 3.85 + i * 0.68, h = 0.5 + i * 0.52, o = 0.08 + i * 0.09;
    k.ring(r, r + 0.72, h, a0, a1, i % 2 ? 'stone' : 'bone', 0, 0, 0, o);
    const n = 24 + i * 5;
    for (let s = 0; s < n; s++) {
      const a = a0 + 0.06 + (s / (n - 1)) * (a1 - a0 - 0.12);
      if ((s * 7 + i * 3) % 11 === 0) continue;
      const seat = k.box(0.2, 0.3, 0.3, (s * 5 + i * 7) % 13 === 0 ? 'hazard' : 'dark', Math.cos(a) * (r + 0.42), h, -Math.sin(a) * (r + 0.42), o + 0.12, a);
      seat.castShadow = false;
    }
  }
  // Six stations facing the middle
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU + 0.52, c = Math.cos(a), s = Math.sin(a);
    k.box(0.6, 0.5, 1.3, 'bone', c * 2.35, 0.12, -s * 2.35, 0.5 + i * 0.03, a);
    k.box(0.06, 0.5, 0.9, 'dark', c * 2.2, 0.62, -s * 2.2, 0.56 + i * 0.03, a);
    k.box(0.03, 0.38, 0.78, 'lit', c * 2.25, 0.68, -s * 2.25, 0.6 + i * 0.03, a);
    k.cyl(0.13, 0.16, 0.6, 6, 'grey', c * 2.95, 0.1, -s * 2.95, 0.7, 0);
  }
  // Scoreboard on four legs
  for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) k.cyl(0.05, 0.05, 4.4, 5, 'grey', x * 0.95, 0.1, z * 0.95, 0.5);
  k.box(2.3, 1.5, 2.3, 'dark', 0, 4.4, 0, 0.72);
  for (let f = 0; f < 4; f++) {
    const a = (f * Math.PI) / 2, c = Math.cos(a), s = Math.sin(a);
    [1.6, 1.1, 1.35, 0.7].forEach((w, i) => k.box(0.05, 0.16, w, i ? 'bone' : 'lit', c * 1.17 + s * (0.8 - w / 2), 5.45 - i * 0.28, -s * 1.17 + c * (0.8 - w / 2), 0.85, a));
  }
  k.box(2.5, 0.14, 2.5, 'hazard', 0, 5.9, 0, 0.9);

  // One flag per competition, raised on cue
  const flags = [];
  const flagMat = std(HAZARD, { side: THREE.DoubleSide, emissive: HAZARD, emissiveIntensity: 0.35, flatShading: false });
  for (let i = 0; i < 6; i++) {
    const a = a0 + 0.2 + (i / 5) * (a1 - a0 - 0.4);
    const x = Math.cos(a) * 7.5, z = -Math.sin(a) * 7.5;
    k.cyl(0.05, 0.06, 6.2, 6, 'bone', x, 0, z, 0.45 + i * 0.05);
    const geo = new THREE.PlaneGeometry(1.7, 1, 12, 1).translate(0.85, 0, 0);
    const f = new THREE.Mesh(geo, flagMat);
    f.position.set(x, 0, z);
    f.castShadow = true;
    k.group.add(f);
    flags.push({ f, up: 0 });
  }
  k.finish();

  return {
    group: k.group,
    /** p builds the arena, raised is how many flags are up (fractional). */
    update(p, raised, time, still) {
      k.build(p);
      flags.forEach(({ f }, i) => {
        const t = outCubic(clamp(raised - i));
        f.visible = p > 0.8 && t > 0;
        if (!f.visible) return;
        f.position.y = TOP + 0.6 + t * 4.95;
        if (still) return;
        const pos = f.geometry.attributes.position;
        for (let v = 0; v < pos.count; v++) {
          const x = pos.getX(v);
          pos.setZ(v, Math.sin(x * 3.4 - time * 5 + i) * 0.16 * x);
        }
        pos.needsUpdate = true;
        f.geometry.computeVertexNormals();
      });
    },
  };
}

const model = (k) => ({ group: k.group, update: (p, raised) => { k.build(p); k.raise(raised, p > 0.8); } });

/** Data hall: documents line up, racks light, gaps get beacons, then a route to fix them. */
export function cloud() {
  const k = new Kit();
  k.box(15, 0.08, 8.6, 'stone', 0, 0, -2.6, 0);
  k.box(2, 0.06, 6.3, 'stone', 0, 0, 4.85, 0);
  k.box(15, 3.4, 0.3, 'bone', 0, 0, -6.9, 0.1);
  k.box(0.3, 3.4, 8.6, 'bone', -7.4, 0, -2.6, 0.14);
  for (let i = 0; i < 6; i++) k.box(1.6, 1.2, 0.08, 'glass', -5.6 + i * 2.25, 1.5, -6.72, 0.3);
  const racks = [];
  for (let r = 0; r < 2; r++) for (let i = 0; i < 6; i++) {
    if (i === 3) continue;                              // aisle for the mast
    const x = -5.3 + i * 2.05, z = -4.6 + r * 3.6, o = 0.25 + i * 0.05 + r * 0.1;
    k.box(1.5, 2.6, 1.3, 'dark', x, 0.08, z, o);
    k.box(1.6, 0.14, 1.4, 'bone', x, 2.68, z, o + 0.08);
    for (let s = 0; s < 5; s++) k.box(1.2, 0.07, 0.05, 'grey', x, 0.45 + s * 0.45, z + 0.67, o + 0.1);
    racks.push({ x, z, r });
  }
  for (let i = 0; i < 3; i++) {
    k.box(1.3, 1.1, 1.3, 'grey', 6.5, 0.08, -5.4 + i * 2.4, 0.5);
    k.cyl(0.45, 0.45, 0.12, 12, 'dark', 6.5, 1.18, -5.4 + i * 2.4, 0.6);
  }
  // The cloud itself, on a mast
  k.cyl(0.12, 0.2, 5.4, 8, 'bone', 0.85, 0, -2.8, 0.55);
  [[0, 0, 1.35], [-1.45, -0.25, 1], [1.45, -0.2, 1.05], [-0.7, 0.55, 1], [0.75, 0.5, 1.05], [-2.4, -0.45, 0.6], [2.4, -0.4, 0.62]]
    .forEach(([x, y, r], i) => k.add(new THREE.IcosahedronGeometry(r, 1), 'bone', 0.85 + x, 5.9 + y - r, -2.8, 0.75 + i * 0.03));
  // 1. Policy documents
  k.cue = 0;
  for (let i = 0; i < 10; i++) {
    const x = (i < 5 ? -6.9 : 1.9) + (i % 5) * 1.25, o = i / 10;
    k.box(0.9, 1.25, 0.07, 'bone', x, 0.3, 4.3, o, 0.18);
    k.cyl(0.05, 0.05, 0.3, 5, 'grey', x, 0, 4.3, o);
    for (let l = 0; l < 3; l++) k.box(0.6 - (l === 0 ? 0.2 : 0), 0.07, 0.09, l === 2 ? 'hazard' : 'dark', x, 0.6 + l * 0.28, 4.32, o, 0.18);
  }
  // 2. Evidence for Part A, then Part B
  k.cue = 1;
  for (const { x, z, r } of racks) for (let s = 0; s < 4; s++) k.box(1.2, 0.16, 0.06, 'lit', x, 0.56 + s * 0.45, z + 0.67, r * 0.6 + s * 0.08);
  // 3. Gaps
  const gaps = [racks[1], racks[8], racks[4]];
  k.cue = 2;
  gaps.forEach(({ x, z }, i) => {
    k.cyl(0.05, 0.05, 1.5, 6, 'bone', x, 2.8, z, i * 0.35);
    k.add(new THREE.OctahedronGeometry(0.42, 0), 'hazard', x, 4.2, z, i * 0.35);
  });
  // 4. Route from the entrance to each gap
  k.cue = 3;
  k.box(0.16, 0.05, 5.6, 'lit', 0, 0.08, 5.15, 0);
  k.box(10.6, 0.05, 0.16, 'lit', -0.05, 0.09, 2.4, 0.4);
  gaps.forEach(({ x, z }, i) => k.box(0.16, 0.05, 2.4 - z - 0.65, 'lit', x, 0.09, (2.4 + z + 0.65) / 2, 0.6 + i * 0.1));
  k.cue = null;
  k.finish();
  return model(k);
}

/** Bank: clause tablets go up, columns gain control bands, evidence boxes and a seal follow. */
export function bank() {
  const k = new Kit();
  k.box(2.2, 0.06, 5, 'stone', 0, 0, 5.5, 0);
  for (let i = 0; i < 4; i++) k.box(12.6 - i * 0.7, 0.28, 10.4 - i * 0.7, i % 2 ? 'stone' : 'bone', 0, i * 0.28, -2, 0.04 + i * 0.05);
  const y = 1.12;
  k.box(9.4, 4.6, 6.2, 'stone', 0, y, -3.1, 0.25);
  k.box(1.7, 3, 0.1, 'dark', 0, y, 0.03, 0.4);
  for (const x of [-3.3, 3.3]) k.box(1.3, 2.2, 0.1, 'glass', x, y + 1, 0.03, 0.4);
  for (const s of [-1, 1]) for (let i = 0; i < 3; i++) k.box(0.1, 2.4, 1, 'glass', s * 4.72, y + 1, -5 + i * 1.9, 0.42);
  const cols = [-4.3, -2.6, -0.95, 0.95, 2.6, 4.3];
  cols.forEach((x, i) => {
    const o = 0.35 + i * 0.05;
    k.cyl(0.5, 0.5, 0.22, 8, 'bone', x, y, 1.55, o);
    k.cyl(0.34, 0.4, 4.1, 12, 'bone', x, y + 0.22, 1.55, o + 0.03);
    k.box(0.95, 0.28, 0.95, 'bone', x, y + 4.32, 1.55, o + 0.1);
  });
  k.box(10.6, 0.75, 8.8, 'bone', 0, y + 4.6, -2, 0.72);
  const tri = new THREE.Shape();
  tri.moveTo(-5.6, 0); tri.lineTo(5.6, 0); tri.lineTo(0, 2.1);
  k.add(new THREE.ExtrudeGeometry(tri, { depth: 9.2, bevelEnabled: false }).translate(0, 0, -4.6), 'bone', 0, y + 5.35, -2, 0.85);
  const inner = new THREE.Shape();
  inner.moveTo(-4.2, 0); inner.lineTo(4.2, 0); inner.lineTo(0, 1.55);
  k.add(new THREE.ExtrudeGeometry(inner, { depth: 0.06, bevelEnabled: false }), 'grey', 0, y + 5.55, 2.6, 0.92);
  for (const [x, z, s] of [[-7, 0], [-7, -3], [-7, -6], [7, 0], [7, -3], [7, -6]].map((t, i) => [...t, 1.1 + i % 3 * 0.2])) k.tree(x, z, s, 0.8);
  // 1. Clauses
  k.cue = 0;
  [-6.6, -5.1, -3.6, -2.1, 2.1].forEach((x, i) => {
    k.box(1.05, 1.7, 0.2, 'bone', x, 0, 5.2, i / 5);
    for (let l = 0; l < 4; l++) k.box(l ? 0.7 : 0.4, 0.09, 0.24, l ? 'dark' : 'hazard', x - (l ? 0 : 0.15), 1.35 - l * 0.3, 5.2, i / 5);
  });
  // 2. One control per column
  k.cue = 1;
  cols.forEach((x, i) => [0.9, 2.1, 3.3].forEach((h) => k.cyl(0.46, 0.46, 0.34, 12, 'hazard', x, y + h, 1.55, i / 6)));
  // 3. Evidence, boxed and sealed
  k.cue = 2;
  [[0, 0], [1.1, 0], [2.2, 0], [0.55, 1], [1.65, 1], [1.1, 2]].forEach(([dx, l], i) => {
    k.box(0.98, 0.72, 1.2, i % 2 ? 'bone' : 'stone', 3.9 + dx, l * 0.84, 5.4, i / 7);
    k.box(1.04, 0.12, 1.26, 'hazard', 3.9 + dx, l * 0.84 + 0.72, 5.4, i / 7);
  });
  k.add(new THREE.CylinderGeometry(0.55, 0.55, 0.16, 20).rotateX(Math.PI / 2), 'lit', 0, y + 5.65, 2.72, 0.9);
  k.cue = null;
  k.finish();
  return model(k);
}

/** Insurance office: each review lights two floors, then the umbrella opens. */
export function insurer() {
  const k = new Kit();
  k.box(2.2, 0.06, 5.6, 'stone', 0, 0, 5.2, 0);
  k.box(9.4, 0.3, 7.6, 'stone', 0, 0, -1.6, 0.02);
  const F = 6, H = 1.2;
  for (let f = 0; f < F; f++) {
    const o = 0.08 + f * 0.1, y = 0.3 + f * H;
    k.box(2.4, H - 0.2, 5, 'grey', -2.6, y, -2, o);                    // lift core
    k.box(7.2, H - 0.2, 0.1, 'glass', 0.2, y, -4.6, o);
    for (let c = 0; c < 4; c++) k.box(0.14, H - 0.2, 0.14, 'bone', -0.9 + c * 1.6, y, 1.2, o);
    k.box(8.4, 0.2, 6.4, 'bone', 0, y + H - 0.2, -1.7, o + 0.05);
    if (f) for (let d = 0; d < 3; d++) {                              // desks on the open side
      k.box(0.9, 0.34, 0.5, 'stone', -0.3 + d * 1.6, y, 0.2, o + 0.08);
      k.box(0.4, 0.26, 0.05, 'dark', -0.3 + d * 1.6, y + 0.34, 0.1, o + 0.09);
    }
  }
  const roof = 0.3 + F * H;
  k.box(1.6, 0.6, 1.4, 'grey', -2.8, roof, -3.2, 0.8);
  // Backup generators and the recovery site next door
  for (let i = 0; i < 2; i++) { k.box(1.3, 0.9, 2, 'grey', 6.5, 0, -5 + i * 2.6, 0.6); k.cyl(0.14, 0.14, 0.7, 8, 'bone', 6.5, 0.9, -5.4 + i * 2.6, 0.7); }
  k.box(2.4, 1.6, 2.4, 'stone', -6.6, 0, -5.4, 0.55);
  k.box(2.6, 0.16, 2.6, 'bone', -6.6, 1.6, -5.4, 0.62);
  [[-6.8, 0.6], [-6.4, 3.4], [-4.2, 5.4], [-6.9, 6.3], [4.4, 5.2], [6.6, 3.6], [6.8, 6.4]].forEach(([x, z], i) => k.tree(x, z, 1 + (i % 3) * 0.25, 0.75));
  // 1 to 3. Two floors per review
  for (let f = 0; f < F; f++) {
    k.cue = Math.floor(f / 2);
    const y = 0.3 + f * H;
    k.box(8.52, 0.26, 6.52, 'hazard', 0, y + H - 0.23, -1.7, (f % 2) * 0.6);
    k.box(5.4, H - 0.32, 0.06, 'lit', 1.35, y + 0.04, -4.45, (f % 2) * 0.6);
  }
  // 4. Entry gates and the umbrella
  k.cue = 3;
  for (let i = 0; i < 4; i++) k.box(0.22, 0.75, 1, 'hazard', -1.05 + i * 0.7, 0.06, 3.6, i * 0.1);
  k.cyl(0.09, 0.09, 2.6, 8, 'bone', 0.4, roof, -1.6, 0.3);
  k.add(new THREE.ConeGeometry(3.7, 1.5, 8, 1, true), 'hazardBoth', 0.4, roof + 2, -1.6, 0.6);
  k.cyl(0.06, 0.1, 0.4, 8, 'bone', 0.4, roof + 3.4, -1.6, 0.9);
  k.cue = null;
  k.finish();
  return model(k);
}
