export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const span = (v, a, b) => clamp((v - a) / (b - a));
export const smooth = (t) => t * t * (3 - 2 * t);
export const outCubic = (t) => 1 - (1 - t) ** 3;
export const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
export const INK = 0x0c0c0b, BONE = 0xedeae0;

// The accent. Importers see changes because ES module bindings are live.
export let HAZARD = 0xffc800;
export function setAccent(hex, scenes) {
  const old = HAZARD;
  HAZARD = hex;
  document.documentElement.style.setProperty('--hazard', `#${hex.toString(16).padStart(6, '0')}`);
  const swap = (c) => { if (c?.getHex?.() === old) c.setHex(hex); };
  for (const s of scenes) s.traverse((o) => {
    if (o.isLight) swap(o.color);
    if (o.material) { swap(o.material.color); swap(o.material.emissive); }
  });
}
