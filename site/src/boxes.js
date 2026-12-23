import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const tint = (geo, hex) => {
  const c = new THREE.Color(hex), n = geo.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(a, i * 3);
  return geo.setAttribute('color', new THREE.BufferAttribute(a, 3));
};

/** One deposit box, front face at z = 0: body, raised door, label holder and keyhole. */
export const boxGeometry = (w, h, depth = 1.4) => mergeGeometries([
  tint(new THREE.BoxGeometry(w - 0.1, h - 0.1, depth).translate(0, 0, -depth / 2), 0x727275),
  tint(new THREE.BoxGeometry(w - 0.42, h - 0.42, 0.06), 0x5b5b5f),
  tint(new THREE.BoxGeometry(w * 0.3, h * 0.17, 0.08).translate(-w * 0.17, h * 0.14, 0.02), 0xc4c1b6),
  tint(new THREE.CylinderGeometry(h * 0.093, h * 0.093, 0.1, 10).rotateX(Math.PI / 2).translate(w * 0.26, -h * 0.086, 0.04), 0x111112),
]);
export const boxMaterial = () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.45 });
export const hash = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };
