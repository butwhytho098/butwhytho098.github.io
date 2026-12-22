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
    const e = new THREE.EdgesGeometry(geo, 30).applyMatrix4(m.matrix);
    this.edges.push(e);
    this.parts.push({ m, order });
    this.group.add(m);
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
    this.build(0);
  }
  build(p) {
    if (p === this.last) return;
    this.last = p;
    for (const { m, order } of this.parts) {
      const t = outCubic(clamp((p - order * 0.7) / 0.3));
      m.visible = t > 0.001;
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
