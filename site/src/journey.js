import * as THREE from 'three';
import { boxGeometry, boxMaterial, hash } from './boxes.js';
import { degree, ctf, cloud, scales, switches, TRAY } from './models.js';
import { clamp, lerp, span, smooth, outCubic, INK, BONE, HAZARD } from './util.js';

const TAU = Math.PI * 2, FOV = 34;
// The shaft: rings of deposit boxes. Each stop replaces a block of 5 by 6 boxes with a door.
const R = 18, COLS = 54, ROW = 1.4, STEP_A = TAU / COLS;
const BAND = 5;                                       // row of every 12 that is a light band
const TURN = 15 * STEP_A, DROP = 12 * ROW;           // per stop
const OPEN_A = 2.5 * STEP_A, OPEN_H = 3 * ROW, FACE = R * Math.cos(OPEN_A);
const OPEN_W = 2 * R * Math.sin(OPEN_A);
// Scroll distances in vh
const DWELL = 120, TRAVEL = 60, LEG = DWELL + TRAVEL;
// Scrolling says where to go; these say how fast things may get there.
const DWELL_SPEED = 130, TRAVEL_SPEED = 45;           // vh per second, faster when far behind
const INTRO = 2;                                      // seconds for door, drawer and build
const CUES = 1.6;                                     // least seconds for a full set of caption lines

function boxWall(small) {
  const geo = boxGeometry(STEP_A * R, ROW);
  const cols = 27, rows = small ? 40 : 24;
  const mesh = new THREE.InstancedMesh(geo, boxMaterial(), cols * rows);
  mesh.frustumCulled = false;
  mesh.castShadow = mesh.receiveShadow = true;
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), pos = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
  const up = new THREE.Vector3(0, 1, 0), tone = new THREE.Color(), yellow = new THREE.Color(HAZARD).multiplyScalar(2.2);
  mesh.setColorAt(0, tone);
  return {
    mesh,
    /** Only the boxes facing the camera exist; they are re-dealt as it descends. */
    update(angle, y, time, still, count, opened) {
      const c0 = Math.round(angle / STEP_A) - (cols >> 1), r0 = Math.round(y / ROW) - Math.round(rows * (small ? 0.62 : 0.5));
      let n = 0;
      for (let r = r0; r < r0 + rows; r++) {
        const by = (r + 0.5) * ROW;
        const stop = clamp(Math.round(-by / DROP), 0, count - 1), dy = by + stop * DROP;
        if ((((r % 12) + 12) % 12) === BAND) continue;              // a light band runs here
        for (let c = c0; c < c0 + cols; c++) {
          const a = c * STEP_A, da = a - stop * TURN;
          if (Math.abs(da) < OPEN_A && Math.abs(dy) < OPEN_H) continue;
          const h = hash(((c % COLS) + COLS) % COLS, r);
          // Some boxes sit ajar, and the ones around a door shuffle as it opens.
          let out = h > 0.93 ? 0.35 + (h - 0.93) * 9 : 0;
          if (!still) {
            const d = Math.hypot(da * R, dy), wave = opened[stop] * 26 - d;
            out += 0.95 * Math.exp(-((wave / 2.4) ** 2)) * (opened[stop] < 1 ? 1 : 0) + Math.sin(time * 0.7 + h * 40) * 0.05;
          }
          pos.set(Math.sin(a) * (R - out), by, Math.cos(a) * (R - out));
          mesh.setMatrixAt(n, m.compose(pos, q.setFromAxisAngle(up, a + Math.PI), one));
          mesh.setColorAt(n, h > 0.45 && h < 0.468 ? yellow : tone.setScalar(0.62 + hash(r, c % COLS) * 0.45));
          n++;
        }
      }
      mesh.count = n;
      mesh.instanceMatrix.needsUpdate = mesh.instanceColor.needsUpdate = true;
    },
  };
}

/** Door halves carry one stencilled numeral between them. */
function numberPlate(n) {
  const c = document.createElement('canvas');
  c.width = 1024; c.height = 800;
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  const draw = () => {
    const g = c.getContext('2d'), css = (h) => `#${h.toString(16).padStart(6, '0')}`;
    g.fillStyle = '#434346'; g.fillRect(0, 0, 1024, 800);
    for (const y of [0, 740]) {
      g.fillStyle = css(INK); g.fillRect(0, y, 1024, 60);
      g.fillStyle = css(HAZARD);
      for (let x = -60; x < 1100; x += 96) { g.beginPath(); g.moveTo(x, y + 60); g.lineTo(x + 48, y + 60); g.lineTo(x + 96, y); g.lineTo(x + 48, y); g.fill(); }
    }
    g.fillStyle = css(BONE);
    g.font = "900 680px 'Archivo', sans-serif";
    g.textAlign = 'center'; g.textBaseline = 'alphabetic';
    g.fillText(n, 512, 640);
    g.fillStyle = '#434346'; g.fillRect(0, 385, 1024, 22);     // stencil bridge
    map.needsUpdate = true;
  };
  draw();
  document.fonts?.load("900 100px 'Archivo'").then(draw);
  return map;
}

export function createJourney(small, cueCounts, env) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(INK);
  scene.fog = new THREE.Fog(INK, 20, 60);
  scene.environment = env;
  scene.environmentIntensity = 0.35;
  const camera = new THREE.PerspectiveCamera(FOV, 1, 1, 400);

  scene.add(new THREE.HemisphereLight(0xf2f3f7, 0x26262b, 1));
  const sun = new THREE.DirectionalLight(0xfffaf0, 2.8);
  sun.castShadow = true;
  sun.shadow.mapSize.setScalar(small ? 1024 : 2048);
  Object.assign(sun.shadow.camera, { left: -15, right: 15, top: 15, bottom: -15, near: 1, far: 70 });
  sun.shadow.normalBias = 0.05;
  scene.add(sun, sun.target);

  const wall = boxWall(small);
  scene.add(wall.mesh);

  // Between levels a lit steel band runs round the shaft in place of one row.
  const bandSteel = new THREE.MeshStandardMaterial({ color: 0x4a4a4e, roughness: 0.4, metalness: 0.6, side: THREE.BackSide });
  const bandLight = new THREE.MeshBasicMaterial({ color: 0xfff1c4, side: THREE.BackSide });
  for (let i = -1; i <= 5; i++) {
    const y = -i * DROP + (BAND - 12 + 0.5) * ROW;
    const steel = new THREE.Mesh(new THREE.CylinderGeometry(R - 0.1, R - 0.1, ROW, 108, 1, true), bandSteel);
    const strip = new THREE.Mesh(new THREE.CylinderGeometry(R - 0.16, R - 0.16, 0.16, 108, 1, true), bandLight);
    steel.position.y = strip.position.y = y;
    steel.receiveShadow = true;
    scene.add(steel, strip);
  }

  const inside = new THREE.MeshStandardMaterial({ color: 0x222225, roughness: 0.9, side: THREE.BackSide });
  const rim = new THREE.MeshBasicMaterial({ color: HAZARD });
  const stops = [degree(), ctf(), cloud(), scales(), switches()].map((model, i) => {
    const bay = new THREE.Group();
    bay.position.set(Math.sin(i * TURN) * FACE, -i * DROP, Math.cos(i * TURN) * FACE);
    bay.rotation.y = i * TURN + Math.PI;                      // local +z points into the shaft
    const w = OPEN_W, h = OPEN_H * 2;
    const recess = new THREE.Mesh(new THREE.BoxGeometry(w, h, 11).translate(0, 0, -5.5), inside);
    recess.receiveShadow = true;
    bay.add(recess);
    for (const s of [-1, 1]) {
      const v = new THREE.Mesh(new THREE.BoxGeometry(0.12, h, 0.12), rim), u = new THREE.Mesh(new THREE.BoxGeometry(w, 0.12, 0.12), rim);
      v.position.set(s * (w / 2 - 0.06), 0, 0.1);
      u.position.set(0, s * (h / 2 - 0.06), 0.1);
      bay.add(v, u);
    }
    const map = numberPlate(String(i + 2));
    const doors = [0, 1].map((side) => {
      const geo = new THREE.PlaneGeometry(w / 2, h), uv = geo.attributes.uv;
      for (let n = 0; n < uv.count; n++) uv.setX(n, uv.getX(n) / 2 + side / 2);
      const d = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map, roughness: 0.55, metalness: 0.2 }));
      d.receiveShadow = true;
      bay.add(d);
      return d;
    });
    model.group.position.y = -h / 2 + 0.9;
    bay.add(model.group);
    scene.add(bay);
    return { model, bay, doors, w };
  });
  const N = stops.length, length = N * DWELL + (N - 1) * TRAVEL;

  const target = new THREE.Vector3();
  let dist = 24, wide = true, vw = 1, vh = 1;
  let eased = 0, q = 0;                                      // smoothed scroll, then camera position
  const intro = stops.map(() => 0), raised = stops.map(() => 0);
  const local = (i) => (q - i * LEG) / DWELL;                // 0 to 1 while stopped at i
  const cueGoal = (i) => span(local(i), 0.3, 0.85) * cueCounts[i];
  const toward = (v, goal, step) => v + clamp(goal - v, -step, step);

  /** Move the camera and each stop's own animation on by dt seconds. */
  function advance(goal, dt, arrived) {
    const f = 1 - Math.exp(-dt * 9);
    eased += (goal - eased) * f;
    const gap = eased - q, inLeg = q % LEG;
    const travelling = q < (N - 1) * LEG && (inLeg > DWELL || (inLeg === DWELL && gap > 0));
    const cap = (travelling ? TRAVEL_SPEED : DWELL_SPEED) * (1 + Math.abs(gap) / LEG) * dt;
    let next = q + clamp(gap * f, -cap, cap);
    // Do not carry dwell speed across into a camera move.
    const edge = Math.floor(q / LEG) * LEG + DWELL;
    if (q < edge && next > edge) next = edge;
    q = clamp(next, 0, length);
    stops.forEach((_, i) => {
      const t = local(i), on = i ? t > -0.12 : arrived || q > 1;
      intro[i] = clamp(intro[i] + (on ? dt : -dt * 1.6) / INTRO);
      raised[i] = toward(raised[i], intro[i] > 0.85 ? cueGoal(i) : 0, (cueCounts[i] / CUES) * dt);
    });
  }

  return {
    scene, camera, length,
    resize(width, height) {
      vw = width; vh = height;
      const aspect = vw / vh, t = Math.tan((FOV * Math.PI) / 360);
      wide = vw > 560 && aspect > 1;
      camera.aspect = aspect;
      dist = wide ? Math.max(23, 12.6 / (t * aspect)) : Math.max(26, 6.9 / (t * aspect));
      scene.fog.near = dist + 1;
      scene.fog.far = dist + 27;
    },
    /** Jump to p with nothing left to play, for when the section is off screen. */
    snap(p) {
      eased = q = p * length;
      stops.forEach((_, i) => { intro[i] = Number(i ? local(i) > -0.12 : q > 1); raised[i] = cueGoal(i); });
    },
    /** Arrive at stop i as if from the level above, so its door still opens. */
    jump(i) {
      this.snap(Math.max(0, i * LEG - 22) / length);
      for (let n = i; n < N; n++) intro[n] = raised[n] = 0;
    },
    /** Scroll position, 0 to 1, at which every caption line of stop i is lit. */
    seat: (i) => (i * LEG + DWELL * 0.88) / length,
    /** Draw everything once so nothing has to load in the middle of the tour. */
    warm(renderer) {
      const shown = [], culled = [];
      scene.traverse((o) => {
        if (!o.visible) { shown.push(o); o.visible = true; }
        if (o.frustumCulled) { culled.push(o); o.frustumCulled = false; }
      });
      const rt = new THREE.WebGLRenderTarget(8, 8, { samples: 4 });
      renderer.compile(scene, camera);
      renderer.setRenderTarget(rt);
      renderer.render(scene, camera);
      renderer.setRenderTarget(null);
      rt.dispose();
      shown.forEach((o) => { o.visible = false; });
      culled.forEach((o) => { o.frustumCulled = true; });
    },
    /** p is 0 to 1 through the section. Returns caption visibility, cue counts and the current stop. */
    update(p, dt, time, pointer, still, arrived) {
      if (still) this.snap(p); else advance(p * length, dt, arrived);
      const leg = Math.min(N - 1, Math.floor(q / LEG));
      const go = leg === N - 1 ? 0 : still ? Number(q - leg * LEG > DWELL + TRAVEL / 2) : smooth(span(q - leg * LEG, DWELL, LEG));
      const at = leg + go, near = Math.round(at);
      const arc = Math.sin(go * Math.PI);

      // Corkscrew down the shaft, looking out at the wall.
      const a = at * TURN, y = -at * DROP;
      const swing = still ? -0.12 : lerp(-0.2, 0.2, clamp(local(leg))) * (1 - go) - 0.2 * go;
      const az = a + Math.PI + swing + pointer.x * 0.06;
      const el = 0.24 + pointer.y * 0.04 - arc * 0.1;
      const d = dist * (still ? 1 : lerp(1.12, 1, smooth(span(q, 0, 40)))) * (1 - arc * 0.12);
      target.set(Math.sin(a) * (FACE - 4), y - 0.3, Math.cos(a) * (FACE - 4));
      camera.position.set(target.x + Math.sin(az) * Math.cos(el) * d, target.y + Math.sin(el) * d, target.z + Math.cos(az) * Math.cos(el) * d);
      camera.lookAt(target);
      // The drawer sits opposite its caption, and captions swap sides from stop to stop.
      const side = lerp(leg % 2 ? 1 : -1, (leg + 1) % 2 ? 1 : -1, go);
      if (wide) camera.setViewOffset(vw, vh, side * vw * 0.2, 0, vw, vh);
      else camera.setViewOffset(vw, vh, 0, vh * 0.2, vw, vh);

      sun.target.position.copy(target);
      sun.position.set(target.x - Math.sin(a - 0.7) * 17, target.y + 19, target.z - Math.cos(a - 0.7) * 17);

      const show = [], opened = [];
      stops.forEach(({ model, bay, doors, w }, i) => {
        const t = local(i), k = still ? 1 : intro[i];
        opened[i] = span(k, 0, 0.36);
        show[i] = still ? Number(i === near) : smooth(span(k, 0.25, 0.5)) * (i ? smooth(span(t, -0.1, 0)) : 1) * (i === N - 1 ? 1 : 1 - smooth(span(t, 1, 1.12)));
        bay.visible = Math.abs(i - at) < 1.05;
        if (!bay.visible) return;
        const gap = smooth(opened[i]) * w * 0.52;
        doors.forEach((o, s) => { o.position.x = (s ? 1 : -1) * (w / 4 + gap); o.position.z = -0.35 * Math.min(1, opened[i] * 6); });
        const out = still ? 1 : outCubic(span(k, 0.18, 0.6));
        model.group.visible = out > 0;
        model.group.position.z = lerp(-TRAY.d / 2 - 1.4, TRAY.d / 2 + 0.6, out);
        model.update(span(k, 0.4, 1), raised[i], time, still);
      });
      wall.update(a, y, time, still, N, opened);
      return { show, raised, at: !still && intro[0] < 0.3 ? 0 : near + 1 };
    },
  };
}
