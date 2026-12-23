import * as THREE from 'three';
import gsap from 'gsap';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { boxGeometry, boxMaterial, hash } from './boxes.js';
import { clamp, lerp, smooth, INK, BONE, HAZARD } from './util.js';

const TAU = Math.PI * 2, UP = Math.PI / 2;
const HOLE = 3.12, FRAME = 4;
const SPEED = 2.5;           // needle, radians per second
const FOV = 40;
const HITS = 3;
const NOTCH = 0.17;          // half-width of the slot in each ring, radians
const wrap = (a) => ((a % TAU) + TAU) % TAU;

/** Fine streaks that run around a turned part, as if it came off a lathe. */
function brushed() {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d');
  g.fillStyle = '#d6d6d6'; g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 2600; i++) {
    const v = 150 + hash(i, 1) * 105, w = 60 + hash(i, 2) * 450;
    g.fillStyle = `rgba(${v},${v},${v},.35)`;
    g.fillRect(hash(i, 3) * 620 - 100, hash(i, 4) * 512, w, 1);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

/** Revolve a profile of [radius, z] corners, with crisp faces and a small chamfer on every corner. */
function turned(corners, chamfer = 0.025, seg = 120) {
  const pts = [];
  corners.forEach((p, i) => {
    if (!i || i === corners.length - 1) { pts.push(p); return; }
    for (const q of [corners[i - 1], corners[i + 1]]) {
      const d = Math.hypot(q[0] - p[0], q[1] - p[1]), k = Math.min(chamfer, d * 0.4) / d;
      pts.push([lerp(p[0], q[0], k), lerp(p[1], q[1], k)]);
    }
  });
  return mergeGeometries(pts.slice(1).map((p, i) =>
    new THREE.LatheGeometry([pts[i], p].map(([r, z]) => new THREE.Vector2(Math.max(r, 0.001), z)), seg))).rotateX(Math.PI / 2);
}

/** Part of a ring. skew slants its ends, for hazard stripes. */
function arc(r0, r1, a0, a1, depth, bevel = 0, skew = 0) {
  const s = new THREE.Shape();
  s.absarc(0, 0, r1 - bevel, a0 + skew, a1 + skew, false);
  s.absarc(0, 0, r0 + bevel, a1, a0, true);
  return new THREE.ExtrudeGeometry(s, { depth: depth - bevel, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2, curveSegments: Math.ceil((a1 - a0) * 14) + 2 });
}

function dialFace() {
  const c = document.createElement('canvas');
  c.width = c.height = 1536;
  const map = new THREE.CanvasTexture(c), S = 1536 / 5;     // the plane is 5 units wide
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const draw = () => {
    const g = c.getContext('2d');
    g.clearRect(0, 0, 1536, 1536);
    g.save();
    g.translate(768, 768);
    g.fillStyle = `#${BONE.toString(16)}`;
    g.font = "700 40px 'Archivo', sans-serif";
    g.textAlign = 'center'; g.textBaseline = 'middle';
    for (let i = 0; i < 120; i++) {
      const big = i % 10 === 0, len = (big ? 0.15 : i % 5 ? 0.06 : 0.1) * S;
      g.fillRect(-(big ? 3 : 1.5), -2.44 * S, big ? 6 : 3, len);
      if (big) g.fillText(String(i / 2).padStart(2, '0'), 0, -2.17 * S);
      g.rotate(TAU / 120);
    }
    g.restore();
    map.needsUpdate = true;
  };
  draw();
  document.fonts?.load("700 40px 'Archivo'").then(draw);
  return map;
}

/** The vault door. Each lock hit turns one ring into line and brings the lights up. */
export function createVault(env) {
  const scene = new THREE.Scene();
  scene.environment = env;
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 200);

  const key = new THREE.DirectionalLight(0xfffaf0, 1);
  key.position.set(-9, 10, 9);
  key.castShadow = true;
  key.shadow.mapSize.setScalar(2048);
  Object.assign(key.shadow.camera, { left: -11, right: 11, top: 11, bottom: -11, near: 1, far: 40 });
  key.shadow.normalBias = 0.03;
  const warm = new THREE.PointLight(HAZARD, 30, 22, 1.6);
  warm.position.set(6.5, -4.5, 4);
  const spill = new THREE.PointLight(HAZARD, 0, 40, 1);
  spill.position.set(0.8, 0, -5);
  scene.add(key, warm, spill);

  const grain = brushed();
  const steel = (color, roughness, metalness = 0.9, extra) => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });
  const lathe = (color, roughness) => new THREE.MeshPhysicalMaterial({ color, roughness, metalness: 0.95, map: grain, roughnessMap: grain, anisotropy: 0.75 });
  const M = {
    door: lathe(0xa3a3a6, 0.5), frame: lathe(0x6c6c70, 0.58), edge: steel(0x3c3c40, 0.55, 0.6), band: steel(0x1a1a1c, 0.55, 0.5),
    pale: steel(0xd2d0c8, 0.24), mid: steel(0x828286, 0.36), dark: steel(0x37373a, 0.5, 0.7),
    yellow: steel(HAZARD, 0.5, 0), black: steel(INK, 0.6, 0.2),
  };
  const add = (parent, geo, mat, x = 0, y = 0, z = 0, rz = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.rotation.z = rz;
    m.castShadow = m.receiveShadow = true;
    parent.add(m);
    return m;
  };
  /** n copies of one part, placed around a circle. */
  const ringOf = (parent, geo, mat, n, r, z, offset = 0) => {
    const m = new THREE.InstancedMesh(geo, mat, n), o = new THREE.Object3D();
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + offset;
      o.position.set(Math.cos(a) * r, Math.sin(a) * r, z);
      o.rotation.z = a;
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
    }
    m.castShadow = m.receiveShadow = true;
    parent.add(m);
    return m;
  };
  const stud = (r) => new THREE.SphereGeometry(r, 14, 8, 0, TAU, 0, UP).rotateX(UP).scale(1, 1, 0.7);

  /* Wall of deposit boxes, the same ones that line the shaft */
  const plate = new THREE.Shape();
  plate.moveTo(-70, -70); plate.lineTo(70, -70); plate.lineTo(70, 70); plate.lineTo(-70, 70);
  const hole = new THREE.Path();
  hole.absarc(0, 0, HOLE + 0.4, 0, TAU, true);
  plate.holes.push(hole);
  add(scene, new THREE.ShapeGeometry(plate, 90), M.black, 0, 0, -0.35);
  const BW = 1.62, BH = 1.12, cells = [];
  for (let r = -13; r <= 13; r++) for (let c = -13; c <= 13; c++) {
    const x = c * BW, y = r * BH;
    if (Math.hypot(Math.max(0, Math.abs(x) - BW / 2), Math.max(0, Math.abs(y) - BH / 2)) > FRAME - 0.75) cells.push([x, y, hash(c, r)]);
  }
  const boxes = new THREE.InstancedMesh(boxGeometry(BW, BH, 0.9), boxMaterial(), cells.length);
  const at = new THREE.Matrix4(), tone = new THREE.Color(), gold = new THREE.Color(HAZARD).multiplyScalar(2.2);
  cells.forEach(([x, y, h], i) => {
    const near = Math.hypot(x, y) < FRAME + 1.6;
    boxes.setMatrixAt(i, at.makeTranslation(x, y, !near && h > 0.9 ? 0.25 + (h - 0.9) * 5 : 0));
    boxes.setColorAt(i, h > 0.4 && h < 0.425 ? gold : tone.setScalar((0.3 + h * 0.3) * clamp(1.25 - Math.hypot(x, y) / 22, 0.4, 1)));
  });
  boxes.castShadow = boxes.receiveShadow = true;
  scene.add(boxes);

  /* Frame */
  add(scene, turned([[FRAME + 0.25, -0.3], [FRAME + 0.25, 0.2], [FRAME, 0.2], [FRAME, 0.42], [3.74, 0.42], [3.74, 0.3], [3.34, 0.3], [3.34, 0.42], [HOLE, 0.42], [HOLE, -1.4]]), M.frame);
  add(scene, new THREE.RingGeometry(3.35, 3.73, 120), M.black, 0, 0, 0.305);
  for (let i = 0; i < 30; i++) add(scene, arc(3.37, 3.71, (i / 30) * TAU, ((i + 0.5) / 30) * TAU, 0.03, 0, 0.09), M.yellow, 0, 0, 0.3);
  ringOf(scene, stud(0.06), M.pale, 40, 3.87, 0.42);
  ringOf(scene, stud(0.05), M.mid, 56, FRAME + 0.125, 0.2);

  /* Door, hung on a hinge outside the frame */
  const PIVOT = -FRAME - 0.42;
  const hinge = new THREE.Group();
  hinge.position.set(PIVOT, 0, 0.55);
  scene.add(hinge);
  const door = new THREE.Group();
  door.position.set(-PIVOT, 0, -0.55);
  hinge.add(door);
  add(door, turned([[0, -1.1], [2.6, -1.1], [2.98, -0.6], [2.98, 0.1]]), M.edge);
  add(door, turned([[2.98, 0.05], [2.98, 0.12], [2.56, 0.12], [2.56, 0.3], [2.48, 0.3], [2.48, 0.13], [1.99, 0.13], [1.99, 0.3], [1.92, 0.3], [1.92, 0.04], [0.98, 0.04], [0.98, 0.4], [0.8, 0.52], [0, 0.52]]), M.door);
  add(door, new THREE.RingGeometry(2, 2.47, 120), M.band, 0, 0, 0.14);
  add(door, new THREE.RingGeometry(0.99, 1.91, 90), M.black, 0, 0, 0.05);
  ringOf(door, stud(0.045), M.pale, 48, 2.52, 0.3);
  // Inner face, seen as the door swings away
  add(door, turned([[0, -1.25], [1.7, -1.25], [1.7, -1.05]]), M.frame);
  ringOf(door, new THREE.BoxGeometry(1.1, 0.16, 0.16), M.mid, 12, 2.05, -1.16);

  // Locking bolts slide out of their housings into the frame
  ringOf(door, new THREE.BoxGeometry(0.34, 0.42, 0.34), M.dark, 12, 2.78, 0.27, TAU / 24);
  const bolts = new THREE.Group();
  door.add(bolts);
  for (let i = 0; i < 12; i++) {
    const b = add(bolts, new THREE.CylinderGeometry(0.125, 0.125, 0.72, 20).rotateZ(UP), M.pale, 0, 0, 0, ((i + 0.5) / 12) * TAU);
    b.userData.a = b.rotation.z;
  }
  const setBolts = (r) => bolts.children.forEach((b) => b.position.set(Math.cos(b.userData.a) * r, Math.sin(b.userData.a) * r, 0.33));
  setBolts(3);

  for (const y of [-1.25, 1.25]) {
    add(hinge, new THREE.CylinderGeometry(0.3, 0.3, 1.1, 28), M.mid, 0, y, 0.05);
    for (const s of [-1, 1]) add(hinge, new THREE.CylinderGeometry(0.36, 0.36, 0.14, 28), M.pale, 0, y + s * 0.6, 0.05);
    const arm = new THREE.Shape();
    arm.moveTo(0, -0.38); arm.lineTo(1.5, -0.24); arm.absarc(1.75, 0, 0.24, -UP, UP); arm.lineTo(0, 0.38);
    add(hinge, new THREE.ExtrudeGeometry(arm, { depth: 0.2, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 2 }), M.dark, 0, y, 0.02);
    for (const x of [0.75, 1.65]) add(hinge, stud(0.09), M.pale, x, y, 0.25);
  }

  /* Three rings, one per control. Lined up, their slots uncover a lit channel. */
  const lit = new THREE.MeshBasicMaterial({ color: HAZARD });
  add(door, new THREE.PlaneGeometry(0.2, 0.94), lit, 0, 1.45, 0.07).castShadow = false;
  const START = [2.2, -1.7, 1.1];
  const rings = [[1.63, 1.9], [1.32, 1.59], [1.01, 1.28]].map(([r0, r1], i) => {
    const g = new THREE.Group();
    g.position.z = 0.09;
    g.rotation.z = START[i];
    door.add(g);
    add(g, arc(r0, r1, UP + NOTCH, UP + TAU - NOTCH, 0.17 + i * 0.03, 0.025), M.mid);
    ringOf(g, new THREE.CylinderGeometry(0.03, 0.03, 0.02, 12).rotateX(UP), M.black, 24, (r0 + r1) / 2, 0.18 + i * 0.03, TAU / 48);
    const inlay = new THREE.MeshBasicMaterial({ color: HAZARD, transparent: true, opacity: 0 });
    add(g, new THREE.RingGeometry(r1 - 0.055, r1 - 0.025, 100, 1, UP + NOTCH + 0.05, TAU - NOTCH * 2 - 0.1), inlay, 0, 0, 0.176 + i * 0.03).castShadow = false;
    return { g, inlay };
  });

  /* Handwheel */
  const wheel = new THREE.Group();
  wheel.position.z = 0.98;
  door.add(wheel);
  add(wheel, new THREE.TorusGeometry(0.68, 0.075, 16, 64), M.pale);
  add(wheel, turned([[0.24, -0.5], [0.24, 0.02], [0.15, 0.1], [0, 0.1]]), M.mid);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * TAU + UP;
    add(wheel, new THREE.CylinderGeometry(0.045, 0.06, 0.95, 14).rotateZ(-UP), M.pale, Math.cos(a) * 0.52, Math.sin(a) * 0.52, 0, a);
    add(wheel, new THREE.CapsuleGeometry(0.085, 0.2, 6, 16).rotateZ(UP), M.dark, Math.cos(a) * 1.02, Math.sin(a) * 1.02, 0, a);
  }

  /* Dial */
  const dial = new THREE.Group();
  dial.position.z = 0.15;
  door.add(dial);
  const faceMat = new THREE.MeshBasicMaterial({ map: dialFace(), transparent: true, opacity: 0.85 });
  dial.add(new THREE.Mesh(new THREE.PlaneGeometry(5, 5), faceMat));
  const gateMat = new THREE.MeshBasicMaterial({ color: HAZARD, transparent: true, toneMapped: false });
  const gate = new THREE.Mesh(new THREE.BufferGeometry(), gateMat);
  gate.position.z = 0.01;
  const needleMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true });
  const needle = new THREE.Group();
  const tip = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.075), needleMat);
  tip.position.set(2.27, 0, 0.2);                 // rides over the rims either side
  needle.add(tip);
  dial.add(gate, needle);

  const state = { hits: 0, half: 0.34, gateAt: 0, angle: UP, spinning: true, dolly: 0, power: 0, startZ: 13, w: 1, h: 1, wide: true };
  const placeGate = () => {
    gate.geometry.dispose();
    gate.geometry = new THREE.RingGeometry(2.01, 2.46, 40, 1, -state.half, state.half * 2);
    gate.rotation.z = state.gateAt;
  };
  // The needle runs clockwise, so the next gate always sits a beat ahead of it.
  const nextGate = () => { state.gateAt = state.angle - (1.9 + Math.random() * 0.9); placeGate(); };
  nextGate();

  const aligned = () => {
    const d = wrap(state.angle - state.gateAt + Math.PI) - Math.PI;
    return Math.abs(d) < state.half + 0.05;
  };
  const engage = (i) => {
    const { g, inlay } = rings[i];
    gsap.to(g.rotation, { z: START[i] > 0 ? 0 : -TAU, duration: 0.85, ease: 'back.out(1.3)' });
    gsap.to(inlay, { opacity: 1, duration: 0.3, delay: 0.5 });
    gsap.to(state, { power: i + 1, duration: 0.8, delay: 0.25, ease: 'power2.out' });
  };

  return {
    scene, camera, aligned,
    hits: () => state.hits,
    /** Returns 'hit', 'miss' or 'open'. */
    attempt() {
      if (!state.spinning) return 'open';
      if (!aligned()) {
        state.half = Math.min(1.1, state.half * 1.4);
        placeGate();
        gsap.fromTo(wheel.rotation, { z: 0.22 }, { z: 0, duration: 0.6, ease: 'elastic.out(1.4, .3)' });
        return 'miss';
      }
      engage(state.hits++);
      if (state.hits === HITS) { state.spinning = false; return 'open'; }
      nextGate();
      return 'hit';
    },
    /** Spin the wheel, draw the bolts, swing the door and fly through. onReveal fires while the door still hides the page. */
    open(onReveal) {
      state.spinning = false;
      const o = { bolt: 3 };
      return gsap.timeline()
        .to([gateMat, needleMat], { opacity: 0, duration: 0.3 })
        .to(wheel.rotation, { z: -TAU * 1.2, duration: 1.1, ease: 'power3.inOut' }, 0.35)
        .to(o, { bolt: 2.68, duration: 0.45, ease: 'power3.in', onUpdate: () => setBolts(o.bolt) }, 0.95)
        .add(onReveal, 1.35)
        .to(spill, { intensity: 45, duration: 1 }, 1.45)
        .to(hinge.position, { z: 0.95, duration: 0.45, ease: 'power2.out' }, 1.4)
        .to(hinge.rotation, { y: -2.05, duration: 1.7, ease: 'power3.inOut' }, 1.5)
        .to(state, { dolly: 1, duration: 1.7, ease: 'power3.in' }, 2.1);
    },
    resize(w, h) {
      Object.assign(state, { w, h, wide: w > h });
      camera.aspect = w / h;
      state.startZ = Math.max(13.2, (FRAME + 0.7) / (Math.tan((FOV * Math.PI) / 360) * camera.aspect));
    },
    update(dt, pointer) {
      if (state.spinning) { state.angle -= SPEED * dt; needle.rotation.z = state.angle; }
      gateMat.color.setHex(state.spinning && aligned() ? 0xffffff : HAZARD);
      key.intensity = 1.5 + state.power * 0.5;
      scene.environmentIntensity = 0.32 + state.power * 0.1;
      const k = 1 - state.dolly, rest = smooth(clamp(k * 1.6 - 0.6));
      camera.position.set((pointer.x * 1.5 - (state.wide ? 4.6 : 2.6)) * k * rest, (pointer.y * 0.9 + 1.3) * k * rest, state.startZ * k - 2 * clamp(state.dolly));
      if (k > 0.35) camera.lookAt(0, 0, 0); else camera.rotation.set(0, 0, 0);
      // Beside the title on wide screens, above it on tall ones; centred again for the flight through.
      const { w, h, wide } = state;
      camera.setViewOffset(w, h, wide ? -w * 0.15 * rest : 0, wide ? 0 : h * 0.07 * rest, w, h);
    },
    dispose() {
      scene.traverse((n) => { n.geometry?.dispose(); if (n.isInstancedMesh) n.dispose(); n.material?.map?.dispose(); n.material?.dispose(); });
      key.shadow.map?.dispose();
    },
  };
}
