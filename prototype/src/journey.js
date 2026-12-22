import * as THREE from 'three';
import { cloud, bank, insurer, campus, arena, HALF } from './models.js';
import { clamp, lerp, span, smooth, INK, HAZARD } from './util.js';

const FOV = 30;
const STEP = new THREE.Vector3(36, 0, -20);   // from one stop to the next
// Scroll distances in vh
const DWELL = 120, TRAVEL = 60, LEG = DWELL + TRAVEL;

export function createJourney(small, cueCounts) {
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

  const stops = [campus(), arena(), cloud(), bank(), insurer()];
  const N = stops.length, length = N * DWELL + (N - 1) * TRAVEL;
  const entry = stops.map((_, i) => (i === 0 ? 1.2 : 0));     // the campus path is off centre
  stops.forEach((s, i) => { s.group.position.copy(STEP).multiplyScalar(i); scene.add(s.group); });

  // The data cable
  const v = (x, z) => new THREE.Vector3(x, 0.2, z);
  const cableMat = new THREE.MeshBasicMaterial({ color: HAZARD });
  const cable = (pts, from, to) => {
    const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
    const geo = new THREE.TubeGeometry(curve, 160, 0.17, 6);
    const mesh = new THREE.Mesh(geo, cableMat);
    scene.add(mesh);
    return { mesh, curve, geo, from, to, total: geo.index.count };
  };
  // from and to are scroll positions in vh. Each leg leaves a side edge and arrives at the next front path.
  const cables = [
    cable([v(14, 60), v(8, 40), v(-1, 26), v(entry[0], 15), v(entry[0], HALF)], -40, 8),
    ...stops.slice(1).map((_, n) => {
      const p = (x, z) => v(x + STEP.x * n, z + STEP.z * n), e = STEP.x + entry[n + 1];
      return cable([p(HALF, 4.6), p(13, 5), p(19, 9), p(28, 9), p(e, 5), p(e, -5), p(e, STEP.z + HALF)], n * LEG + DWELL * 0.85, (n + 1) * LEG - 12);
    }),
  ];
  const packets = cables.flatMap((c) => [0, 0.33, 0.66].map((o) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 0.5), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    scene.add(m);
    return { m, c, o };
  }));

  const target = new THREE.Vector3();
  let dist = 40, wide = true, w = 1, h = 1;

  return {
    scene, camera, length,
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
    /** p is 0 to 1 through the section. Returns caption visibility, cue counts and the current stop. */
    update(p, time, pointer, still) {
      const q = p * length;
      const leg = Math.min(N - 1, Math.floor(q / LEG));
      const go = leg === N - 1 ? 0 : still ? Number(q - leg * LEG > DWELL + TRAVEL / 2) : smooth(span(q - leg * LEG, DWELL, LEG));
      const at = leg + go, near = Math.round(at);
      const arc = Math.sin(go * Math.PI);
      const local = (i) => (q - i * LEG) / DWELL;               // 0 to 1 while stopped at i

      target.copy(STEP).multiplyScalar(at);
      target.z += arc * 16;                 // swing out to follow the cable
      target.y = 2.6 - arc * 1.6;
      const swing = still ? 0.45 : lerp(lerp(0.12, 0.66, clamp(local(leg))), 0.12, go);
      const az = swing + pointer.x * 0.07;
      const el = lerp(0.5, 0.3, arc) + pointer.y * 0.04;
      const d = dist * (1 - arc * 0.35) * (still ? 1 : lerp(1.18, 1, smooth(span(q, 0, 40))));
      camera.position.set(
        target.x + Math.sin(az) * Math.cos(el) * d,
        target.y + Math.sin(el) * d,
        target.z + Math.cos(az) * Math.cos(el) * d,
      );
      camera.lookAt(target);
      sun.target.position.set(target.x, 0, target.z);
      sun.position.set(target.x - 14, 26, target.z + 16);

      const show = [], raised = [];
      stops.forEach((s, i) => {
        const t = local(i);
        raised[i] = span(t, 0.3, 0.88) * cueCounts[i];
        show[i] = still ? Number(i === near) : smooth(span(t, 0.03, 0.13)) * (i === N - 1 ? 1 : 1 - smooth(span(t, 1, 1.12)));
        s.group.visible = Math.abs(i - at) < 1.3;
        if (s.group.visible) s.update(still ? 1 : i ? span(t, -0.28, 0.24) : span(t, 0, 0.27), raised[i], time, still);
      });

      cables.forEach((c, i) => {
        c.drawn = still ? 1 : span(q, c.from, c.to);
        c.mesh.visible = c.drawn > 0 && Math.abs(i - 0.5 - at) < 1.8;
        c.geo.setDrawRange(0, Math.floor((c.drawn * c.total) / 36) * 36);
      });
      for (const { m, c, o } of packets) {
        const t = (o + time * 0.16) % 1;
        m.visible = !still && c.mesh.visible && t < c.drawn;
        if (m.visible) { c.curve.getPointAt(clamp(t), m.position); m.rotation.y = time * 2; }
      }
      return { show, raised, at: q < 8 ? 0 : near + 1 };
    },
  };
}
