import * as THREE from 'three';
import gsap from 'gsap';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createVault } from './vault.js';
import { createJourney } from './journey.js';
import { clamp, reduced } from './util.js';

const $ = (s) => document.querySelector(s);
const root = document.documentElement;
const canvas = $('#stage'), bar = $('#bar'), level = $('#level');
const hero = $('#top'), journeyEl = $('#journey'), afterEl = $('#method'), endEl = $('#end');
const stops = [...document.querySelectorAll('.stop')];
const cueItems = stops.map((s) => [...s.querySelectorAll('.cues li')]);
const pointer = { x: 0, y: 0, tx: 0, ty: 0, px: -1, py: -1 };

/* ---------- Section links ---------- */
const menu = $('#menu'), navLinks = [...document.querySelectorAll('#nav a')];
const phone = matchMedia('(max-width: 860px)');
const setMenu = (open) => {
  root.classList.toggle('menu-open', open);
  menu.setAttribute('aria-expanded', open);
  menu.textContent = open ? 'Close' : 'Menu';
  $('main').inert = open;
};
root.classList.add('js');
menu.hidden = false;
menu.addEventListener('click', () => setMenu(!root.classList.contains('menu-open')));
addEventListener('keydown', (e) => { if (e.key === 'Escape' && root.classList.contains('menu-open')) { setMenu(false); menu.focus(); } });
phone.addEventListener('change', () => setMenu(false));

const shutter = document.createElement('div');
shutter.id = 'shutter';
document.body.append(shutter);
let toStop = null, sweep = null;                                // toStop is set once the 3D tour is running
function land(target) {
  const i = stops.indexOf(target);
  if (i >= 0 && toStop) toStop(i); else target.scrollIntoView({ behavior: 'instant' });
  target.tabIndex = -1;
  target.focus({ preventScroll: true });
}
/** Jump behind a shutter, so the page never races past everything in between. */
function go(target) {
  setMenu(false);
  if (reduced) { land(target); return; }
  sweep?.kill();
  sweep = gsap.timeline()
    .set(shutter, { yPercent: -101, visibility: 'visible' })
    .to(shutter, { yPercent: 0, duration: 0.3, ease: 'power3.in' })
    .add(() => land(target))
    .to(shutter, { yPercent: 101, duration: 0.45, ease: 'power3.out' }, '+=0.08')
    .set(shutter, { visibility: 'hidden' });
}
document.querySelectorAll('#bar a').forEach((a) => a.addEventListener('click', (e) => {
  if (e.metaKey || e.ctrlKey || e.shiftKey) return;
  e.preventDefault();
  if (location.hash !== a.hash) history.pushState(null, '', a.hash);
  go($(a.hash));
}));
// Back and forward: a drawer has no fixed place on the page, so find it again.
addEventListener('popstate', () => {
  const target = stops.find((s) => s.id && `#${s.id}` === location.hash);
  if (target) requestAnimationFrame(() => requestAnimationFrame(() => land(target)));
});
const SECTION = ['#education', '#ctfs', '#grc', '#grc', '#grc'];  // the link that covers each stop
let here = '';
function mark(hash) {
  if (hash === here) return;
  here = hash;
  navLinks.forEach((a) => { if (a.hash === hash) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current'); });
}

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
if (renderer) start(); else root.classList.remove('boot');

function start() {
  root.classList.add('live');
  const small = Math.min(innerWidth, innerHeight) < 700;
  let ratio = Math.min(devicePixelRatio, small ? 1.5 : 2);
  renderer.setPixelRatio(ratio);
  renderer.shadowMap.enabled = true;
  renderer.toneMapping = THREE.NeutralToneMapping;
  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  pmrem.dispose();

  const journey = createJourney(small, cueItems.map((c) => c.length), env);
  root.style.setProperty('--tour', `${journey.length + 100}vh`);
  let vault = null, opening = null, level3d = 0;
  const setLevel = (n) => {
    level3d = n;
    if (level.textContent !== String(n + 1)) level.textContent = n + 1;
  };
  toStop = (i) => {
    const top = journeyEl.getBoundingClientRect().top + scrollY;
    scrollTo({ top: top + (journeyEl.offsetHeight - innerHeight) * journey.seat(i), behavior: 'instant' });
    journey.jump(i);
  };

  const resize = () => {
    renderer.setSize(innerWidth, innerHeight, false);
    vault?.resize(innerWidth, innerHeight);
    journey.resize(innerWidth, innerHeight);
  };

  /* Lock */
  const lock = $('#lock'), status = $('#lock-status'), hit = $('#lock-hit');
  const locked = () => root.classList.contains('locked');
  const setInert = (v) => [bar, $('main'), $('.skip-link')].forEach((el) => { el.inert = v; });
  function showLock() {
    scrollTo({ top: 0, behavior: 'instant' });
    vault = createVault(env);
    vault.resize(innerWidth, innerHeight);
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

  /* If frames keep arriving late, draw fewer pixels rather than fewer frames */
  let slow = 0, frames = 0;
  function pace(ms) {
    if (ms > 250) return;                                       // tab was in the background
    slow += ms; frames++;
    if (frames < 40) return;
    const mean = slow / frames;
    slow = frames = 0;
    if (mean < 21 || ratio <= 0.8) return;
    ratio = Math.max(0.8, ratio * 0.8);
    renderer.setPixelRatio(ratio);
    resize();
  }

  resize();
  journey.update(0, 0, 0, pointer, reduced, false);
  journey.warm(renderer);
  // Uncover the page now, so it can scroll and take focus. The first render still lands before the next paint.
  const covered = root.classList.contains('boot'), uncover = () => root.classList.remove('boot');
  const linked = stops.find((s) => `#${s.id}` === location.hash);
  if (linked) {
    // Browsers scroll to a link's target themselves once the page has loaded, so go after that.
    const arrive = () => requestAnimationFrame(() => requestAnimationFrame(() => { uncover(); land(linked); }));
    if (document.readyState === 'complete') arrive(); else addEventListener('load', arrive, { once: true });
  } else uncover();
  // If the page has already been shown, leave it alone rather than drop a vault door on it.
  if (!reduced && !location.hash && scrollY < 10 && covered) showLock();

  let last = performance.now();
  renderer.setAnimationLoop((now) => {
    const ms = now - last, dt = Math.min(0.05, ms / 1000), time = now / 1000;
    last = now;
    const ease = 1 - Math.exp(-dt * 3.7);
    pointer.x += (pointer.tx - pointer.x) * ease;
    pointer.y += (pointer.ty - pointer.y) * ease;

    if (vault) {
      if (!opening) pace(ms);                                   // never resize in the middle of the door opening
      if (root.classList.contains('opening')) updateName(time);
      canvas.style.clipPath = 'none';
      canvas.style.visibility = 'visible';
      vault.update(dt, pointer);
      hit.dataset.aligned = vault.aligned();
      renderer.render(vault.scene, vault.camera);
      return;
    }

    const j = journeyEl.getBoundingClientRect(), e = afterEl.getBoundingClientRect();
    const end = endEl.getBoundingClientRect().top, mid = 32, half = innerHeight / 2;
    bar.dataset.on = j.top > mid || (e.top <= mid && end > mid) ? 'yellow' : end <= mid ? 'bone' : 'dark';
    mark(end <= half ? '#end' : e.top <= half ? '#method' : j.top <= half ? SECTION[Math.max(0, level3d - 1)] : '');
    if (hero.getBoundingClientRect().bottom > 0 && !reduced) updateName(time);

    const visible = j.top < innerHeight && e.top > 0;
    canvas.style.visibility = visible ? 'visible' : 'hidden';
    const goal = clamp(-j.top / (j.height - innerHeight));
    if (!visible) { journey.snap(goal); setLevel(goal > 0 ? stops.length : 0); slow = frames = 0; return; }
    if (!reduced) pace(ms);
    // The scene is uncovered by the hero's edge as it scrolls away.
    canvas.style.clipPath = `inset(${Math.max(0, j.top)}px 0 0 0)`;

    const { show, raised, at } = journey.update(goal, dt, time, reduced ? { x: 0, y: 0 } : pointer, reduced, j.top < innerHeight * 0.25);
    stops.forEach((s, i) => {
      s.style.setProperty('--o', show[i].toFixed(3));
      s.style.setProperty('--y', reduced ? '0px' : `${((1 - show[i]) * 40).toFixed(1)}px`);
      const on = show[i] > 0.15;
      if (on && !headings[i].on && !reduced) decode(headings[i]);
      headings[i].on = on;
      cueItems[i].forEach((li, c) => li.classList.toggle('up', raised[i] > c + 0.3));
    });
    setLevel(at);

    renderer.render(journey.scene, journey.camera);
  });
}
