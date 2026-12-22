import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clamp, lerp, smooth, outCubic, BONE, HAZARD } from './util.js';

const TAU = Math.PI * 2;
const std = (color, extra) => new THREE.MeshStandardMaterial({ color, roughness: 0.8, flatShading: true, ...extra });
const glow = { emissive: HAZARD, emissiveIntensity: 0.25 };
const M = {
  tray: std(0x6a6a6c, { metalness: 0.15, roughness: 0.55 }), felt: std(0x222224),
  bone: std(BONE), stone: std(0xb9b5a8), grey: std(0x7b786f), dark: std(0x2b2a27),
  hazard: std(HAZARD, glow), hazardBoth: std(HAZARD, { ...glow, side: THREE.DoubleSide }),
  lit: new THREE.MeshBasicMaterial({ color: HAZARD }),
};
export const TRAY = { w: 10, d: 8 };
const FLOOR = 0.2;

/** A drawer and its contents. Parts grow in order over a drawn blueprint; cue parts wait for a caption line. */
class Kit {
  constructor() {
    this.group = new THREE.Group();
    this.parts = []; this.live = []; this.cues = []; this.edges = [];
    this.cue = null;      // caption line that new parts wait for
    this.parent = null;   // moving sub-group that new parts belong to
    const { w, d } = TRAY;
    const put = (x, y, z, sx, sy, sz, mat) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), M[mat]);
      m.position.set(x, y, z);
      m.castShadow = m.receiveShadow = true;
      this.group.add(m);
    };
    put(0, 0, 0, w, 0.3, d, 'tray');
    put(0, 0.16, 0, w - 0.4, 0.06, d - 0.4, 'felt');
    for (const s of [-1, 1]) put(s * (w / 2 - 0.1), 0.45, 0, 0.2, 0.7, d, 'tray');
    // Front plate with a striped lip and a pull handle
    put(0, 0, d / 2 + 0.1, w + 0.3, 1.5, 0.24, 'tray');
    for (let i = 0; i < 12; i++) put(-w / 2 + 0.42 + i * 0.833, 0.72, d / 2 + 0.12, 0.42, 0.14, 0.3, 'hazard');
    for (const s of [-1, 1]) put(s * 1.1, -0.1, d / 2 + 0.42, 0.18, 0.18, 0.5, 'bone');
    put(0, -0.1, d / 2 + 0.68, 2.6, 0.2, 0.2, 'bone');
  }
  add(geo, mat, x, y, z, order = 0, ry = 0) {
    geo.computeBoundingBox();
    geo.translate(0, -geo.boundingBox.min.y, 0);
    const m = new THREE.Mesh(geo, M[mat]);
    m.position.set(x, this.parent ? y : FLOOR + y, z);
    m.rotation.y = ry;
    m.castShadow = m.receiveShadow = true;
    (this.parent ?? this.group).add(m);
    if (this.cue !== null) { this.cues.push({ m, i: this.cue, order }); m.visible = false; return m; }
    if (this.parent) { this.live.push({ m, order }); return m; }
    m.updateMatrix();
    this.edges.push(new THREE.EdgesGeometry(geo, 30).applyMatrix4(m.matrix));
    this.parts.push({ m, order });
    return m;
  }
  box(w, h, d, mat, x, y, z, order, ry) { return this.add(new THREE.BoxGeometry(w, h, d), mat, x, y, z, order, ry); }
  cyl(r0, r1, h, seg, mat, x, y, z, order) { return this.add(new THREE.CylinderGeometry(r0, r1, h, seg), mat, x, y, z, order); }
  sub(x, y, z) {
    const g = new THREE.Group();
    g.position.set(x, FLOOR + y, z);
    this.group.add(g);
    return g;
  }
  finish(extra) {
    this.wire = new THREE.LineBasicMaterial({ color: HAZARD, transparent: true });
    this.group.add(new THREE.LineSegments(mergeGeometries(this.edges), this.wire));
    // Once built, the separate parts are swapped for one mesh per material.
    const byMat = new Map();
    for (const { m } of this.parts) {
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
    return {
      group: this.group,
      /** p builds the object; raised counts caption lines reached, e.g. 1.5 is halfway through the second. */
      update: (p, raised, time, still) => {
        const grow = (m, t) => { m.visible = t > 0.001; m.scale.y = Math.max(t, 0.001); };
        const part = (o) => outCubic(clamp((p - o * 0.7) / 0.3));
        this.solid.visible = p >= 1;
        for (const { m, order } of this.parts) { grow(m, part(order)); if (p >= 1) m.visible = false; }
        for (const { m, order } of this.live) grow(m, part(order));
        for (const { m, i, order } of this.cues) grow(m, p > 0.8 ? outCubic(clamp((raised - i - order * 0.5) / 0.5)) : 0);
        this.wire.opacity = 0.6 * (1 - p) ** 1.5;
        this.wire.visible = p > 0 && p < 0.999;
        extra?.(p, raised, time, still);
      },
    };
  }
}

/** Books, a mortarboard, a scroll and a medal. */
export function degree() {
  const k = new Kit();
  let y = 0;
  [[5.4, 0.85, 3.9, 'dark', 0.1], [5, 0.7, 3.6, 'hazard', -0.12], [5.1, 0.95, 3.5, 'stone', 0.16], [4.4, 0.6, 3.2, 'dark', -0.05]].forEach(([w, h, d, mat, ry], i) => {
    const x = -1.1, z = -0.6, o = i * 0.12;
    k.box(w, 0.1, d, mat, x, y, z, o, ry);
    k.box(w - 0.3, h - 0.2, d - 0.25, 'bone', x + 0.05, y + 0.1, z, o + 0.02, ry);
    k.box(w, 0.1, d, mat, x, y + h - 0.1, z, o + 0.04, ry);
    k.box(0.14, h, d, mat, x - Math.cos(ry) * (w / 2), y, z + Math.sin(ry) * (w / 2), o + 0.02, ry);
    y += h;
  });
  k.cyl(1.35, 1.5, 0.85, 20, 'dark', -1.1, y, -0.6, 0.55);
  k.box(4, 0.16, 4, 'dark', -1.1, y + 0.85, -0.6, 0.68, 0.6);
  k.box(4.08, 0.05, 4.08, 'hazard', -1.1, y + 0.83, -0.6, 0.7, 0.6);
  k.cyl(0.18, 0.18, 0.12, 12, 'hazard', -1.1, y + 1.01, -0.6, 0.78);
  k.box(0.07, 0.05, 2.3, 'hazard', -0.12, y + 1.02, -0.02, 0.82, 1.03);
  k.cyl(0.05, 0.05, 1.3, 6, 'hazard', 0.88, y - 0.28, 0.58, 0.86);
  k.cyl(0.1, 0.22, 0.6, 8, 'hazard', 0.88, y - 0.85, 0.58, 0.9);
  // Scroll
  const roll = (r, l) => new THREE.CylinderGeometry(r, r, l, 18).rotateZ(Math.PI / 2);
  k.add(roll(0.42, 3.4), 'bone', 2.2, 0, 2.7, 0.6, 0.35);
  k.add(roll(0.47, 0.5), 'hazard', 2.2, -0.02, 2.7, 0.68, 0.35);
  // Medal on a stand
  k.box(1.7, 0.25, 1, 'stone', 3.4, 0, -1.4, 0.4);
  k.box(0.7, 2.1, 0.12, 'bone', 3.4, 0.25, -1.55, 0.5);
  k.add(new THREE.CylinderGeometry(0.85, 0.85, 0.2, 28).rotateX(Math.PI / 2), 'hazard', 3.4, 1.4, -1.4, 0.75);
  k.add(new THREE.CylinderGeometry(0.58, 0.58, 0.08, 5).rotateX(Math.PI / 2), 'bone', 3.4, 1.7, -1.27, 0.88);
  return k.finish();
}

/** An old terminal, with one flag raised for each competition. */
export function ctf() {
  const k = new Kit();
  k.box(4.4, 0.5, 3.2, 'stone', 0, 0, -0.9, 0);
  k.box(4.1, 3.3, 2.5, 'bone', 0, 0.6, -0.9, 0.12);
  k.box(3, 2.5, 1.2, 'stone', 0, 1, -2.6, 0.2);
  k.box(3.5, 2.5, 0.14, 'grey', 0, 1.05, 0.38, 0.3);
  k.box(3.1, 2.1, 0.1, 'dark', 0, 1.25, 0.46, 0.36);
  [1.1, 2.3, 1.6, 0.7].forEach((w, i) => k.box(w, 0.17, 0.05, i === 3 ? 'lit' : 'bone', -1.3 + w / 2, 2.9 - i * 0.42, 0.53, 0.55 + i * 0.08));
  k.box(0.24, 0.24, 0.05, 'lit', -0.3, 1.6, 0.53, 0.9);
  k.box(4.2, 0.3, 1.5, 'stone', 0, 0, 2.3, 0.3);
  for (let r = 0; r < 3; r++) for (let c = 0; c < 10; c++) k.box(0.3, 0.14, 0.3, (r * 10 + c) % 11 === 3 ? 'hazard' : 'dark', -1.75 + c * 0.39, 0.3, 1.88 + r * 0.4, 0.45 + c * 0.03);
  const flagMat = std(HAZARD, { ...glow, side: THREE.DoubleSide, flatShading: false });
  const flags = [[-4.1, 1.9], [-3.5, -0.7], [-2.7, -3.1], [2.3, -3.1], [3, -0.7], [3.4, 1.9]].map(([x, z], i) => {
    const h = 4 + (z < -2 ? 2.4 : z < 0 ? 1.3 : 0);
    k.cyl(0.32, 0.4, 0.28, 8, 'grey', x, 0, z, 0.4 + i * 0.04);
    k.cyl(0.055, 0.07, h, 6, 'bone', x, 0.2, z, 0.5 + i * 0.05);
    const f = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.95, 12, 1).translate(0.75, 0, 0), flagMat);
    f.position.set(x, 0, z);
    f.castShadow = true;
    k.group.add(f);
    return { f, h };
  });
  return k.finish((p, raised, time, still) => flags.forEach(({ f, h }, i) => {
    const t = outCubic(clamp(raised - i));
    f.visible = p > 0.8 && t > 0;
    if (!f.visible) return;
    f.position.y = lerp(0.9, h - 0.15, t);
    if (still) return;
    const pos = f.geometry.attributes.position;
    for (let v = 0; v < pos.count; v++) { const x = pos.getX(v); pos.setZ(v, Math.sin(x * 3.6 - time * 5 + i) * 0.15 * x); }
    pos.needsUpdate = true;
    f.geometry.computeVertexNormals();
  }));
}

/** Racks under a cloud: documents, evidence lights, gap markers, then a priority chart. */
export function cloud() {
  const k = new Kit();
  const xs = [-3.5, -1.75, 0, 1.75];
  xs.forEach((x, i) => {
    k.box(1.5, 3.4, 1.5, 'dark', x, 0, -2.1, i * 0.08);
    k.box(1.6, 0.14, 1.6, 'bone', x, 3.4, -2.1, 0.2 + i * 0.08);
    for (let s = 0; s < 6; s++) k.box(1.2, 0.3, 0.06, 'grey', x, 0.25 + s * 0.51, -1.33, 0.3 + i * 0.05);
  });
  const floating = k.sub(-0.9, 0, -2.1);
  k.parent = floating;
  [[0, 0, 1.2], [-1.35, -0.2, 0.9], [1.35, -0.15, 0.95], [-0.6, 0.5, 0.9], [0.7, 0.45, 0.95], [-2.2, -0.4, 0.55], [2.2, -0.35, 0.58]]
    .forEach(([x, y, r], i) => k.add(new THREE.IcosahedronGeometry(r, 1), 'bone', x, 5.3 + y - r, 0, 0.6 + i * 0.05));
  k.parent = null;
  k.cue = 0;
  for (let i = 0; i < 10; i++) {
    const x = -4 + (i % 5) * 1.2, z = i < 5 ? 0.7 : 2.5, o = i / 10;
    k.box(0.92, 1.2, 0.08, 'bone', x, 0, z, o, 0.12);
    for (let l = 0; l < 3; l++) k.box(l ? 0.62 : 0.4, 0.08, 0.1, l ? 'dark' : 'hazard', x + 0.01, 0.88 - l * 0.26, z + 0.02, o, 0.12);
  }
  k.cue = 1;
  xs.forEach((x, i) => { for (let s = 0; s < 6; s++) k.box(0.86, 0.12, 0.05, 'lit', x - 0.1, 0.34 + s * 0.51, -1.28, i * 0.2 + s * 0.04); });
  k.cue = 2;
  [[xs[0], 0], [xs[2], 0.35], [xs[3], 0.7]].forEach(([x, o]) => {
    k.box(1.62, 0.36, 0.5, 'hazard', x, 1.24, -1.2, o);
    k.box(0.12, 0.2, 0.06, 'dark', x, 1.36, -0.94, o);
  });
  k.cue = 3;
  [2.7, 1.8, 1].forEach((h, i) => {
    k.box(0.7, h, 0.7, i ? 'bone' : 'hazard', 2.6 + i * 0.85, 0, 1.6, i * 0.3);
    k.box(0.74, 0.1, 0.74, 'hazard', 2.6 + i * 0.85, h, 1.6, i * 0.3 + 0.1);
  });
  k.cue = null;
  return k.finish((p, r, time, still) => { floating.position.y = FLOOR + (still ? 0 : Math.sin(time * 1.1) * 0.13); });
}

/** Scales: clauses weigh one side down until controls and evidence bring it level. */
export function scales() {
  const k = new Kit();
  k.box(4, 0.35, 3, 'stone', 0, 0, -0.8, 0);
  k.box(3, 0.35, 2.2, 'bone', 0, 0.35, -0.8, 0.08);
  k.cyl(0.24, 0.42, 5.2, 12, 'bone', 0, 0.7, -0.8, 0.2);
  k.cyl(0.62, 0.62, 0.2, 16, 'stone', 0, 0.7, -0.8, 0.15);
  const ARM = 3.15, beam = k.sub(0, 5.75, -0.8), pans = [-1, 1].map(() => k.sub(0, 0, -0.8));
  k.parent = beam;
  k.box(ARM * 2 + 0.3, 0.22, 0.26, 'bone', 0, -0.11, 0, 0.55);
  k.add(new THREE.CylinderGeometry(0.42, 0.42, 0.5, 20).rotateX(Math.PI / 2), 'hazard', 0, -0.42, 0, 0.6);
  pans.forEach((pan) => {
    k.parent = pan;
    k.cyl(1.55, 1.25, 0.22, 24, 'stone', 0, -3.5, 0, 0.72);
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * TAU + 0.5, rod = new THREE.CylinderGeometry(0.028, 0.028, 3.58, 5).rotateX(-Math.atan(1.4 / 3.3));
      k.add(rod.translate(0, 0, 0.7), 'grey', 0, -3.3, 0, 0.7, a);
    }
  });
  // 1. Clauses
  k.cue = 0; k.parent = pans[0];
  for (let i = 0; i < 5; i++) {
    k.box(1.7, 0.2, 1.25, i % 2 ? 'stone' : 'bone', 0, -3.28 + i * 0.26, 0, i / 5, (i % 3 - 1) * 0.13);
    k.box(0.3, 0.21, 1.27, 'hazard', -0.45, -3.28 + i * 0.26, 0, i / 5, (i % 3 - 1) * 0.13);
  }
  // 2. Controls
  k.cue = 1; k.parent = null;
  for (let i = 0; i < 5; i++) k.cyl(0.5, 0.5, 0.3, 14, 'hazard', 0, 1.3 + i * 0.75, -0.8, i / 5);
  // 3. Evidence
  k.cue = 2; k.parent = pans[1];
  [[-0.5, 0], [0.5, 0], [0, 1]].forEach(([x, l], i) => {
    k.box(0.94, 0.62, 1.1, i % 2 ? 'stone' : 'bone', x, -3.28 + l * 0.74, 0, i / 3);
    k.box(1, 0.12, 1.16, 'hazard', x, -2.66 + l * 0.74, 0, i / 3);
  });
  k.cue = null; k.parent = null;
  return k.finish((p, raised) => {
    const tilt = 0.3 * smooth(clamp(raised)) - 0.1 * smooth(clamp(raised - 1)) - 0.2 * smooth(clamp(raised - 2));
    beam.rotation.z = tilt;
    pans.forEach((pan, i) => { const s = i ? 1 : -1; pan.position.x = s * Math.cos(tilt) * ARM; pan.position.y = FLOOR + 5.75 + s * Math.sin(tilt) * ARM; });
  });
}

/** A control board: each review throws a switch. The last opens the insurer's umbrella. */
export function switches() {
  const k = new Kit();
  k.box(8.6, 0.4, 2.6, 'stone', 0, 0, -1.4, 0);
  k.box(8.2, 4, 0.7, 'bone', 0, 0.4, -1.7, 0.12);
  k.box(8.5, 0.2, 1, 'grey', 0, 4.4, -1.7, 0.3);
  const levers = [];
  for (let i = 0; i < 4; i++) {
    const x = -3 + i * 2, o = 0.3 + i * 0.1;
    k.box(1.55, 3.4, 0.1, 'stone', x, 0.7, -1.32, o);
    k.box(0.42, 2, 0.1, 'dark', x, 0.95, -1.26, o + 0.05);
    k.add(new THREE.CylinderGeometry(0.3, 0.3, 0.12, 16).rotateX(Math.PI / 2), 'dark', x, 3.25, -1.25, o + 0.1);
    k.box(0.9, 0.1, 0.05, 'grey', x, 3.02, -1.24, o + 0.12);
    const g = k.sub(x, 1.95, -1.2);
    k.parent = g;
    k.add(new THREE.CylinderGeometry(0.11, 0.13, 1.5, 8).rotateX(Math.PI / 2).translate(0, 0, 0.75), 'grey', 0, -0.12, 0, o + 0.2);
    k.add(new THREE.CylinderGeometry(0.27, 0.27, 0.95, 14).rotateZ(Math.PI / 2), 'hazard', 0, -0.27, 1.5, o + 0.24);
    k.parent = null;
    levers.push(g);
    k.cue = i;
    k.add(new THREE.CylinderGeometry(0.24, 0.24, 0.08, 16).rotateX(Math.PI / 2), 'lit', x, 3.31, -1.18, 0.7);
    k.cue = null;
  }
  // Policy, recovery and continuity folders waiting on the drawer floor
  for (let i = 0; i < 3; i++) {
    k.box(1.7, 0.22, 1.2, i === 1 ? 'hazard' : 'stone', -2.6 + i * 2.6, 0, 2, 0.6 + i * 0.06, 0.15 - i * 0.12);
    k.box(1.1, 0.24, 0.12, 'dark', -2.6 + i * 2.6, 0, 1.85, 0.66 + i * 0.06, 0.15 - i * 0.12);
  }
  k.cue = 3;
  k.cyl(0.08, 0.08, 1.5, 8, 'bone', 0, 4.5, -1.7, 0.2);
  k.add(new THREE.ConeGeometry(3.6, 1.35, 8, 1, true), 'hazardBoth', 0, 5.4, -1.7, 0.6);
  k.cyl(0.05, 0.09, 0.35, 8, 'bone', 0, 6.7, -1.7, 0.9);
  k.cue = null;
  return k.finish((p, raised) => levers.forEach((g, i) => { g.rotation.x = lerp(0.6, -0.6, smooth(clamp(raised - i))); }));
}
