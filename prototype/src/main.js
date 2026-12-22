import * as THREE from 'three';
import gsap from 'gsap';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createVault } from './vault.js';
import { createJourney } from './journey.js';
import { clamp, reduced, setAccent } from './util.js';
import resumeUrl from './Resume_Sau_Cheng_Hao.pdf?url';

const $ = (s) => document.querySelector(s);
const root = document.documentElement;
const canvas = $('#stage'), bar = $('#bar'), level = $('#level');
const hero = $('#top'), journeyEl = $('#journey'), afterEl = $('#method');
const stops = [...document.querySelectorAll('.stop')];
const cueItems = stops.map((s) => [...s.querySelectorAll('.cues li')]);
const pointer = { x: 0, y: 0, tx: 0, ty: 0, px: -1, py: -1 };

document.querySelectorAll('.resume').forEach((a) => { a.href = resumeUrl; a.hidden = false; });

/* ---------- Requirement to evidence ---------- */
const TOPICS = {
  access: null,   // filled from the page
  continuity: [
    'Critical services keep running, or recover in time, when something fails.',
    'Recovery targets are set for each critical system, and the recovery plan is tested regularly.',
    'The approved plan, the business impact analysis, and the last test report with its follow-up actions.',
    'Compare the recovery time achieved in the last test with the target. Was any miss followed up?',
  ],
  cloud: [
    'Risks of using a cloud provider are understood and managed before and after moving.',
    'A risk assessment is approved before onboarding, and each security responsibility has a named owner.',
    'The signed risk assessment, the shared responsibility matrix, and the provider\'s independent assurance reports.',
    'Take one responsibility that belongs to the customer. Who owns it, and can they show it is being done?',
  ],
};
const chain = [...document.querySelectorAll('.chain p')];
TOPICS.access = chain.map((p) => p.textContent);
const topicButtons = [...document.querySelectorAll('.topics button')];
topicButtons.forEach((b) => b.addEventListener('click', () => {
  topicButtons.forEach((o) => o.setAttribute('aria-pressed', o === b));
  chain.forEach((p, i) => { p.textContent = TOPICS[b.dataset.topic][i]; });
  if (!reduced) gsap.fromTo(chain, { clipPath: 'inset(0 100% 0 0)' }, { clipPath: 'inset(0 0% 0 0)', duration: 0.55, stagger: 0.14, ease: 'power2.out', overwrite: true });
}));

/* ---------- Name: each letter stretches near the pointer ---------- */
const name = $('.name');
name.setAttribute('aria-label', 'Sau Cheng Hao');
const letters = [...document.querySelectorAll('.row')].flatMap((row) => {
  const chars = [...row.textContent];
  row.textContent = '';
  row.setAttribute('aria-hidden', 'true');
  return chars.map((c) => {
    const el = document.createElement('span');
    el.className = 'ch';
    el.textContent = c;
    row.append(el);
    return { el, v: 1 };
  });
});
const nameState = { base: 1 };
function updateName(time) {
  const boxes = letters.map((l) => l.el.getBoundingClientRect());   // read first, write after
  letters.forEach((l, i) => {
    const b = boxes[i];
    let want;
    if (pointer.px >= 0) {
      const d = Math.hypot(pointer.px - (b.left + b.width / 2), pointer.py - (b.top + b.height / 2));
      want = 1 - 0.8 * Math.max(0, 1 - d / (innerWidth * 0.2));
    } else {
      want = 1 - 0.55 * Math.max(0, Math.sin(time * 1.3 - i * 0.55)) ** 4;
    }
    l.v += (want * nameState.base - l.v) * 0.12;
    l.el.style.setProperty('--w', (62 + 63 * l.v).toFixed(1));
    l.el.style.setProperty('--g', Math.round(300 + 600 * l.v));
  });
}

/* ---------- Headings decode when their stop arrives ---------- */
const GLYPHS = '#%&/=+*<>[]{}0123456789';
const headings = stops.map((s) => {
  const h = s.querySelector('h2'), text = h.textContent;
  h.setAttribute('aria-label', text);
  h.innerHTML = '';
  const words = text.split(' ').map((w, i) => {
    if (i) h.append(' ');
    const el = document.createElement('span');
    el.className = 'word';
    el.setAttribute('aria-hidden', 'true');
    el.textContent = w;
    h.append(el);
    return { el, w };
  });
  return { words, on: false };
});
function decode({ words }) {
  const o = { t: 0 };
  gsap.to(o, {
    t: 1, duration: 0.9, ease: 'none',
    onUpdate: () => words.forEach(({ el, w }) => {
      const done = Math.floor(o.t * (w.length + 1));
      el.textContent = w.slice(0, done) + [...w.slice(done)].map(() => GLYPHS[(Math.random() * GLYPHS.length) | 0]).join('');
    }),
    onComplete: () => words.forEach(({ el, w }) => { el.textContent = w; }),
  });
}

/* ---------- Renderer. Without WebGL the page stays a normal document ---------- */
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
} catch { /* static page */ }
if (renderer) start();

function start() {
  root.classList.add('live');
  const small = Math.min(innerWidth, innerHeight) < 700;
  renderer.setPixelRatio(Math.min(devicePixelRatio, small ? 1.5 : 2));
  renderer.localClippingEnabled = true;
  renderer.shadowMap.enabled = true;
  renderer.toneMapping = THREE.NeutralToneMapping;
  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  pmrem.dispose();

  const journey = createJourney(small, cueItems.map((c) => c.length));
  root.style.setProperty('--tour', `${journey.length + 100}vh`);
  let vault = null, opening = null, progress = 0;

  const resize = () => {
    renderer.setSize(innerWidth, innerHeight, false);
    vault?.resize(innerWidth / innerHeight);
    journey.resize(innerWidth, innerHeight);
  };

  /* Colour preview */
  const ACCENTS = { 'Hazard yellow': 0xffc800, 'Signal orange': 0xff6b2c, 'Audit green': 0x3ad48a, 'Seal red': 0xff4f42, 'Vault copper': 0xe3a06a, 'Ice blue': 0x9cc9ff };
  const swatches = $('#swatches');
  swatches.hidden = false;
  for (const [label, hex] of Object.entries(ACCENTS)) {
    const b = document.createElement('button');
    b.type = 'button';
    b.title = label;
    b.setAttribute('aria-label', label);
    b.setAttribute('aria-pressed', hex === 0xffc800);
    b.style.background = `#${hex.toString(16)}`;
    b.addEventListener('click', () => {
      setAccent(hex, [journey.scene, ...(vault ? [vault.scene] : [])]);
      [...swatches.children].forEach((o) => o.setAttribute('aria-pressed', o === b));
    });
    swatches.append(b);
  }

  /* Lock */
  const lock = $('#lock'), status = $('#lock-status'), hit = $('#lock-hit');
  const locked = () => root.classList.contains('locked');
  const setInert = (v) => [bar, $('main'), $('.skip-link')].forEach((el) => { el.inert = v; });
  function showLock() {
    scrollTo({ top: 0, behavior: 'instant' });
    vault = createVault(env);
    vault.resize(innerWidth / innerHeight);
    root.classList.add('locked');
    root.style.overflow = 'hidden';
    setInert(true);
    status.textContent = '';
    lock.hidden = false;
    hit.focus({ preventScroll: true });
  }
  function enter() {
    opening?.kill();
    opening = null;
    lock.hidden = true;
    root.classList.remove('locked', 'opening');
    root.style.overflow = '';
    setInert(false);
    vault?.dispose();
    vault = null;
  }
  function openVault() {
    hit.hidden = true;
    status.textContent = '3 of 3 tested. Access granted';
    nameState.base = 0;
    letters.forEach((l) => { l.v = 0; });
    opening = vault.open(() => root.classList.add('opening'));
    opening.to(nameState, { base: 1, duration: 0.6 }, 2.9).add(() => { hit.hidden = false; enter(); });
  }
  hit.addEventListener('click', () => {
    if (!vault || opening) return;
    const r = vault.attempt();
    if (r === 'open') openVault();
    else status.textContent = r === 'hit' ? `${vault.hits()} of 3 tested. Again.` : 'Exception noted. The gate just got wider.';
  });
  $('#lock-skip').addEventListener('click', () => { hit.hidden = false; nameState.base = 1; enter(); });
  const replay = $('#replay');
  replay.hidden = false;
  replay.addEventListener('click', showLock);

  addEventListener('resize', resize);
  addEventListener('pointermove', (e) => {
    pointer.tx = (e.clientX / innerWidth) * 2 - 1;
    pointer.ty = 1 - (e.clientY / innerHeight) * 2;
    if (e.pointerType === 'mouse') { pointer.px = e.clientX; pointer.py = e.clientY; }
  });

  if (!reduced && !location.hash && scrollY < 10) showLock();
  resize();

  let last = performance.now();
  renderer.setAnimationLoop((now) => {
    const dt = Math.min(0.05, (now - last) / 1000), time = now / 1000;
    last = now;
    pointer.x += (pointer.tx - pointer.x) * 0.06;
    pointer.y += (pointer.ty - pointer.y) * 0.06;

    if (vault) {
      if (root.classList.contains('opening')) updateName(time);
      canvas.style.clipPath = 'none';
      canvas.style.visibility = 'visible';
      vault.update(dt, pointer);
      hit.dataset.aligned = vault.aligned();
      renderer.render(vault.scene, vault.camera);
      return;
    }

    const j = journeyEl.getBoundingClientRect(), e = afterEl.getBoundingClientRect();
    const mid = 32;
    bar.dataset.on = j.top <= mid && e.top > mid ? 'dark' : 'light';
    bar.classList.toggle('away', (scrollY > 24 && j.top > mid) || e.top < -24);   // keep clear of the big type
    if (hero.getBoundingClientRect().bottom > 0 && !reduced) updateName(time);

    const visible = j.top < innerHeight && e.top > 0;
    canvas.style.visibility = visible ? 'visible' : 'hidden';
    if (!visible) return;
    // The scene is uncovered by the hero's edge as it scrolls away.
    canvas.style.clipPath = `inset(${Math.max(0, j.top)}px 0 0 0)`;
    const goal = clamp(-j.top / (j.height - innerHeight));
    progress = reduced ? goal : progress + (goal - progress) * (1 - Math.exp(-dt * 7));

    const { show, raised, at } = journey.update(progress, time, reduced ? { x: 0, y: 0 } : pointer, reduced);
    stops.forEach((s, i) => {
      s.style.setProperty('--o', show[i].toFixed(3));
      s.style.setProperty('--y', reduced ? '0px' : `${((1 - show[i]) * 40).toFixed(1)}px`);
      const on = show[i] > 0.15;
      if (on && !headings[i].on && !reduced) decode(headings[i]);
      headings[i].on = on;
      cueItems[i].forEach((li, c) => li.classList.toggle('up', raised[i] > c + 0.3));
    });
    const lv = String(at + 1);
    if (level.textContent !== lv) level.textContent = lv;

    renderer.render(journey.scene, journey.camera);
  });
}
