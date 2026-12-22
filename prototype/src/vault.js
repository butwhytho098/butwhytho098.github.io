import * as THREE from 'three';
import gsap from 'gsap';
import { clamp, INK, BONE, HAZARD } from './util.js';

const TAU = Math.PI * 2;
const R = 3;
const SPEED = 2.5;           // needle, radians per second
const FOV = 40;
const HITS = 3;
const wrap = (a) => ((a % TAU) + TAU) % TAU;

/** The vault door. It starts as a wireframe and each lock hit turns one layer solid. */
export function createVault(env) {
  const scene = new THREE.Scene();
  scene.environment = env;
  scene.environmentIntensity = 0.5;
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 200);

  const key = new THREE.DirectionalLight(0xffffff, 2.4);
  key.position.set(-6, 9, 12);
  const spill = new THREE.PointLight(HAZARD, 0, 30, 1.2);
  spill.position.set(0, 0, -1.5);
  scene.add(key, spill);

  // Each layer is revealed by a clipping plane that sweeps upward.
  const layers = Array.from({ length: HITS }, () => {
    const plane = new THREE.Plane(new THREE.Vector3(0, -1, 0), -14);
    const steel = (color, rough, metal) => new THREE.MeshStandardMaterial({
      color, roughness: rough, metalness: metal, clippingPlanes: [plane], side: THREE.DoubleSide,
    });
    return {
      plane,
      wire: new THREE.LineBasicMaterial({ color: BONE, transparent: true, opacity: 0.42 }),
      dark: steel(0x23231f, 0.62, 0.55),
      steel: steel(0x8d8b84, 0.36, 0.85),
      pale: steel(0xc9c6bb, 0.32, 0.8),
      yellow: steel(HAZARD, 0.55, 0.05),
      black: steel(INK, 0.7, 0.1),
    };
  });

  const add = (parent, geo, layer, mat, place) => {
    const m = new THREE.Mesh(geo, layers[layer][mat]);
    m.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo, 25), layers[layer].wire));
    place?.(m);
    parent.add(m);
    return m;
  };
  const arc = (r0, r1, a0, a1, depth) => {
    const s = new THREE.Shape();
    s.absarc(0, 0, r1, a0, a1, false);
    s.absarc(0, 0, r0, a1, a0, true);
    return new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false, curveSegments: 10 });
  };

  // Layer 0: hazard-striped frame
  const N = 28;
  for (let i = 0; i < N; i++) {
    add(scene, arc(R + 0.12, R + 0.62, (i / N) * TAU, ((i + 1) / N) * TAU, 0.3), 0, i % 2 ? 'black' : 'yellow');
  }

  // Layer 1: the door, hung on a hinge at its left edge
  const hinge = new THREE.Group();
  hinge.position.set(-R - 0.3, 0, 0.3);
  scene.add(hinge);
  const door = new THREE.Group();
  door.position.x = R + 0.3;
  hinge.add(door);
  const disc = (r, h, z, layer, mat, seg = 72) => add(door, new THREE.CylinderGeometry(r, r, h, seg).rotateX(Math.PI / 2), layer, mat, (m) => { m.position.z = z; });
  disc(R + 0.02, 0.9, -0.2, 1, 'steel');
  disc(R - 0.42, 0.2, 0.32, 1, 'dark');
  disc(1.35, 0.3, 0.42, 1, 'steel');
  const bolts = [];
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU;
    const b = add(door, new THREE.CylinderGeometry(0.15, 0.15, 0.9, 14).rotateZ(Math.PI / 2), 1, 'pale');
    b.rotation.z = a;
    b.userData.a = a;
    bolts.push(b);
  }
  const setBolts = (r) => bolts.forEach((b) => b.position.set(Math.cos(b.userData.a) * r, Math.sin(b.userData.a) * r, 0.33));
  setBolts(R - 0.2);
  for (const y of [-1.5, 1.5]) {
    add(hinge, new THREE.CylinderGeometry(0.2, 0.2, 1, 16), 1, 'pale', (m) => m.position.set(0, y, 0.15));
  }

  // Layer 2: the wall and the wheel
  const wall = new THREE.Shape();
  wall.moveTo(-70, -70); wall.lineTo(70, -70); wall.lineTo(70, 70); wall.lineTo(-70, 70);
  const hole = new THREE.Path();
  hole.absarc(0, 0, R + 0.1, 0, TAU, true);
  wall.holes.push(hole);
  add(scene, new THREE.ExtrudeGeometry(wall, { depth: 1.2, bevelEnabled: false, curveSegments: 72 }), 2, 'dark', (m) => { m.position.z = -1.2; });
  for (let i = 0; i < 8; i++) {
    const a = ((i + 0.5) / 8) * TAU;
    add(scene, new THREE.BoxGeometry(9, 0.09, 0.09), 2, 'steel', (m) => { m.position.set(Math.cos(a) * 8.6, Math.sin(a) * 8.6, 0.04); m.rotation.z = a; });
  }
  const wheel = new THREE.Group();
  wheel.position.z = 0.95;
  door.add(wheel);
  add(wheel, new THREE.TorusGeometry(1, 0.1, 12, 48), 2, 'pale');
  add(wheel, new THREE.CylinderGeometry(0.3, 0.36, 0.7, 24).rotateX(Math.PI / 2), 2, 'pale', (m) => { m.position.z = -0.1; });
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * TAU;
    add(wheel, new THREE.CylinderGeometry(0.07, 0.07, 1, 10).rotateZ(Math.PI / 2), 2, 'pale', (m) => { m.position.set(Math.cos(a) * 0.5, Math.sin(a) * 0.5, 0); m.rotation.z = a; });
  }

  // The dial
  const dial = new THREE.Group();
  dial.position.z = 0.5;
  door.add(dial);
  const flat = (color, opacity = 1) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity });
  const tickMat = flat(BONE, 0.8);
  for (let i = 0; i < 60; i++) {
    const a = (i / 60) * TAU, len = i % 5 ? 0.12 : 0.24;
    const t = new THREE.Mesh(new THREE.PlaneGeometry(len, 0.025), tickMat);
    t.position.set(Math.cos(a) * (2.3 - len / 2), Math.sin(a) * (2.3 - len / 2), 0);
    t.rotation.z = a;
    dial.add(t);
  }
  const gateMat = flat(HAZARD);
  const gate = new THREE.Mesh(new THREE.BufferGeometry(), gateMat);
  gate.position.z = 0.01;
  const needleMat = flat(0xffffff);
  const needle = new THREE.Group();
  const tip = new THREE.Mesh(new THREE.PlaneGeometry(1.02, 0.07), needleMat);
  tip.position.set(1.9, 0, 0.03);
  needle.add(tip);
  dial.add(gate, needle);

  const state = { hits: 0, half: 0.34, gateAt: 0, angle: Math.PI / 2, spinning: true, dolly: 0, startZ: 12 };
  const placeGate = () => {
    gate.geometry.dispose();
    gate.geometry = new THREE.RingGeometry(1.5, 2.36, 40, 1, -state.half, state.half * 2);
    gate.rotation.z = state.gateAt;
  };
  // The needle runs clockwise, so the next gate always sits a beat ahead of it.
  const nextGate = () => { state.gateAt = state.angle - (1.9 + Math.random() * 0.9); placeGate(); };
  nextGate();

  const aligned = () => {
    const d = wrap(state.angle - state.gateAt + Math.PI) - Math.PI;
    return Math.abs(d) < state.half + 0.05;
  };
  const solidify = (i, dur = 0.75) => {
    const L = layers[i];
    gsap.to(L.plane, { constant: 14, duration: dur, ease: 'power2.inOut' });
    gsap.to(L.wire, { opacity: 0, duration: dur, delay: dur * 0.4 });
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
        gsap.fromTo(door.position, { y: 0.12 }, { y: 0, duration: 0.5, ease: 'elastic.out(1.4, .3)' });
        return 'miss';
      }
      solidify(state.hits++);
      if (state.hits === HITS) { state.spinning = false; return 'open'; }
      nextGate();
      return 'hit';
    },
    /** Finish solidifying, swing the door and fly through. onReveal fires once the wall hides the page. */
    open(onReveal) {
      state.spinning = false;
      const o = { bolt: R - 0.2 };
      return gsap.timeline()
        .to([gateMat, needleMat, tickMat], { opacity: 0, duration: 0.3 })
        .to(wheel.rotation, { z: -TAU * 1.25, duration: 1.1, ease: 'power3.inOut' }, 0.35)
        .to(o, { bolt: R - 0.75, duration: 0.5, ease: 'power3.in', onUpdate: () => setBolts(o.bolt) }, 0.95)
        .add(onReveal, 1.4)
        .to(spill, { intensity: 60, duration: 1 }, 1.45)
        .to(hinge.rotation, { y: -2.05, duration: 1.7, ease: 'power3.inOut' }, 1.45)
        .to(state, { dolly: 1, duration: 1.7, ease: 'power3.in' }, 2.1);
    },
    resize(aspect) {
      camera.aspect = aspect;
      state.startZ = Math.max(12.5, 4 / (Math.tan((FOV * Math.PI) / 360) * aspect));
      camera.updateProjectionMatrix();
    },
    update(dt, pointer) {
      if (state.spinning) { state.angle -= SPEED * dt; needle.rotation.z = state.angle; }
      gateMat.color.setHex(state.spinning && aligned() ? 0xffffff : HAZARD);
      const k = 1 - state.dolly;
      camera.position.set(pointer.x * 1.3 * k, pointer.y * 0.8 * k, state.startZ * k - 2 * clamp(state.dolly));
      if (k > 0.35) camera.lookAt(0, 0, 0); else camera.rotation.set(0, 0, 0);
    },
    dispose() {
      scene.traverse((n) => { n.geometry?.dispose(); });
      layers.forEach((L) => Object.values(L).forEach((m) => m.dispose?.()));
    },
  };
}
