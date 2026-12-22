import * as THREE from 'three';
import { campus, arena, HALF } from './models.js';
import { clamp, lerp, span, smooth, INK, HAZARD } from './util.js';

const FOV = 30;
const A = new THREE.Vector3(0, 0, 0);
const B = new THREE.Vector3(36, 0, -20);
// Scroll windows, as fractions of the journey section
export const T = { build0: [0, 0.2], stay0: [0.04, 0.42], travel: [0.42, 0.62], build1: [0.5, 0.7], flags: [0.7, 0.93] };

export function createJourney(small) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(INK);
  scene.fog = new THREE.Fog(INK, 40, 90);
  const camera = new THREE.PerspectiveCamera(FOV, 1, 1, 400);

  scene.add(new THREE.HemisphereLight(0xf4f1e6, 0x25241f, 1.15));
  const sun = new THREE.DirectionalLight(0xfff3d6, 3);
  sun.castShadow = true;
  sun.shadow.mapSize.setScalar(small ? 1024 : 2048);
  Object.assign(sun.shadow.camera, { left: -15, right: 15, top: 15, bottom: -15, near: 1, far: 70 });
  sun.shadow.normalBias = 0.05;
  scene.add(sun, sun.target);

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(600, 600).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x151518, roughness: 1 }));
  ground.receiveShadow = true;
  scene.add(ground);

  const stops = [campus(), arena()];
  stops[0].group.position.copy(A);
  stops[1].group.position.copy(B);
  stops.forEach((s) => scene.add(s.group));

  // The data cable
  const v = (x, z) => new THREE.Vector3(x, 0.2, z);
  const cableMat = new THREE.MeshBasicMaterial({ color: HAZARD });
  const cable = (pts, from, to) => {
    const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
    const geo = new THREE.TubeGeometry(curve, 160, 0.17, 6);
    const mesh = new THREE.Mesh(geo, cableMat);
    scene.add(mesh);
    return { curve, geo, from, to, total: geo.index.count };
  };
  const cables = [
    cable([v(14, 60), v(8, 40), v(-1, 26), v(1.2, 15), v(1.2, HALF)], -0.12, 0.04),
    cable([v(HALF, 4.6), v(13, 5), v(19, 9), v(28, 9), v(36, 5), v(36, -5), v(B.x, B.z + HALF)], 0.36, 0.56),
    cable([v(B.x + HALF, B.z + 1), v(50, -20), v(56, -30), v(72, -34), v(100, -60)], 0.9, 1.05),
  ];
  const packets = cables.flatMap((c) => [0, 0.33, 0.66].map((o) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 0.5), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    scene.add(m);
    return { m, c, o };
  }));

  const target = new THREE.Vector3();
  let dist = 40, wide = true, w = 1, h = 1;

  return {
    scene, camera,
    resize(width, height) {
      w = width; h = height;
      const aspect = w / h;
      wide = w > 760 && aspect > 1;
      camera.aspect = aspect;
      const t = Math.tan((FOV * Math.PI) / 360);
      dist = wide ? Math.max(42, 17 / (t * aspect)) : Math.max(46, 11.5 / (t * aspect));
      // Shift the picture so the model sits clear of the caption.
      if (wide) camera.setViewOffset(w, h, -w * 0.2, 0, w, h);
      else camera.setViewOffset(w, h, 0, h * 0.21, w, h);
      camera.updateProjectionMatrix();
      scene.fog.near = dist * 1.05;
      scene.fog.far = dist * 2.3;
    },
    update(p, time, pointer, still) {
      const go = still ? Number(p > 0.52) : smooth(span(p, ...T.travel));
      const arc = Math.sin(go * Math.PI);
      target.lerpVectors(A, B, go);
      target.z += arc * 16;                 // swing out to follow the cable
      target.y = 2.6 - arc * 1.6;
      const swing = still ? 0.45 : lerp(0.15, 0.75, span(p, ...T.stay0)) - go * 0.75 + span(p, 0.62, 1) * 0.5;
      const az = swing + pointer.x * 0.07;
      const el = lerp(0.5, 0.3, arc) + pointer.y * 0.04;
      const d = dist * (1 - arc * 0.35) * (still ? 1 : lerp(1.18, 1, smooth(span(p, 0, 0.16))));
      camera.position.set(
        target.x + Math.sin(az) * Math.cos(el) * d,
        target.y + Math.sin(el) * d,
        target.z + Math.cos(az) * Math.cos(el) * d,
      );
      camera.lookAt(target);
      sun.target.position.set(target.x, 0, target.z);
      sun.position.set(target.x - 14, 26, target.z + 16);

      stops[0].update(still ? 1 : span(p, ...T.build0));
      const raised = span(p, ...T.flags) * 6;
      stops[1].update(still ? 1 : span(p, ...T.build1), raised, time, still);

      for (const c of cables) {
        c.drawn = still ? 1 : span(p, c.from, c.to);
        c.geo.setDrawRange(0, Math.floor((c.drawn * c.total) / 36) * 36);
      }
      for (const { m, c, o } of packets) {
        const t = (o + time * 0.16) % 1;
        m.visible = !still && t < c.drawn;
        if (m.visible) { c.curve.getPointAt(clamp(t), m.position); m.rotation.y = time * 2; }
      }
      return raised;
    },
  };
}
