import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { rng, stage } from '../timeline';
import { type Built } from './drivers';
import { stoneMaterial } from './materials';

/** Centre line of the winding path, from the camera end (t=0) to the steps (t=1). */
export const PATH_CURVE = new THREE.CatmullRomCurve3(
  [
    new THREE.Vector3(0.35, 0, 15.6),
    new THREE.Vector3(-0.45, 0, 13.4),
    new THREE.Vector3(-0.35, 0, 11.4),
    new THREE.Vector3(0.55, 0, 9.4),
    new THREE.Vector3(0.75, 0, 7.6),
    new THREE.Vector3(0.05, 0, 6.0),
    new THREE.Vector3(0.0, 0, 4.9),
  ],
  false,
  'centripetal',
);

export interface Stone {
  x: number;
  z: number;
  r: number;
}
export const STONES: Stone[] = [];

/** Distance from (x,z) to the path centre line (approximate, by sampling). */
const pathPts = PATH_CURVE.getSpacedPoints(200);
export function pathDistance(x: number, z: number) {
  let best = Infinity;
  for (const p of pathPts) best = Math.min(best, (p.x - x) ** 2 + (p.z - z) ** 2);
  return Math.sqrt(best);
}
export function onStone(x: number, z: number, pad = 0) {
  return STONES.some((s) => (s.x - x) ** 2 + (s.z - z) ** 2 < (s.r + pad) ** 2);
}

/** Irregular flat slab outline: noisy ellipse. */
function stoneShape(r: number, rand: () => number) {
  const n = 11 + Math.floor(rand() * 5);
  const sx = 0.85 + rand() * 0.35;
  const sz = 0.85 + rand() * 0.3;
  const pts: THREE.Vector2[] = [];
  const offs = Array.from({ length: n }, () => 0.82 + rand() * 0.3);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    // smooth the radius with neighbours so the edges stay pebble-like
    const k = (offs[i] * 2 + offs[(i + 1) % n] + offs[(i + n - 1) % n]) / 4;
    pts.push(new THREE.Vector2(Math.cos(a) * r * k * sx, Math.sin(a) * r * k * sz));
  }
  return new THREE.Shape(pts);
}

export function buildPath(): Built {
  const rand = rng(9);
  const st = stage('stones');
  const palette = ['#9a8f7c', '#8a8274', '#a39780', '#7f7a70', '#958870', '#9c9486'].map((c) => new THREE.Color(c));
  const parts: THREE.BufferGeometry[] = [];
  STONES.length = 0;

  const len = PATH_CURVE.getLength();
  const step = 0.58;
  const rows = Math.floor(len / step);
  for (let i = 0; i <= rows; i++) {
    const t = Math.min(1, (i * step + 0.2) / len);
    const c = PATH_CURVE.getPointAt(t);
    const tan = PATH_CURVE.getTangentAt(t);
    const side = new THREE.Vector3(-tan.z, 0, tan.x);
    const pair = rand() < 0.55 && t < 0.93;
    const items = pair
      ? [
          { off: -0.27 - rand() * 0.05, r: 0.26 + rand() * 0.05 },
          { off: 0.28 + rand() * 0.05, r: 0.25 + rand() * 0.06 },
        ]
      : [{ off: (rand() - 0.5) * 0.15, r: 0.34 + rand() * 0.07 }];
    for (const it of items) {
      const x = c.x + side.x * it.off + (rand() - 0.5) * 0.06;
      const z = c.z + side.z * it.off + (rand() - 0.5) * 0.06;
      STONES.push({ x, z, r: it.r * 0.9 });
      const geo = new THREE.ExtrudeGeometry(stoneShape(it.r, rand), {
        depth: 0.05,
        bevelEnabled: true,
        bevelThickness: 0.018,
        bevelSize: 0.025,
        bevelSegments: 2,
        curveSegments: 4,
      });
      geo.rotateX(-Math.PI / 2);
      geo.rotateY(rand() * Math.PI * 2);
      // a gentle tilt so not every stone is perfectly level
      geo.rotateX((rand() - 0.5) * 0.04);
      geo.rotateZ((rand() - 0.5) * 0.04);
      geo.translate(x, -0.028, z);
      // per-stone colour and "laid at" time: from the camera towards the door
      const col = palette[Math.floor(rand() * palette.length)].clone().multiplyScalar(0.9 + rand() * 0.2);
      const start = st.start + t * (st.end - st.start - 1.6) + rand() * 0.3;
      const n = geo.getAttribute('position').count;
      const cols = new Float32Array(n * 3);
      const starts = new Float32Array(n).fill(start);
      for (let k = 0; k < n; k++) cols.set([col.r, col.g, col.b], k * 3);
      geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
      geo.setAttribute('aStart', new THREE.BufferAttribute(starts, 1));
      parts.push(geo.index ? geo.toNonIndexed() : geo);
    }
  }
  const merged = mergeGeometries(parts)!;
  const m = stoneMaterial();
  const mesh = new THREE.Mesh(merged, m.mat);
  mesh.customDepthMaterial = m.depth;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.name = 'stones';

  // words land on each stone shortly after it is laid; colour follows the stone
  const colorAttr = merged.getAttribute('color');
  return {
    object: mesh,
    surfaces: [
      {
        element: 'stones',
        geometry: merged,
        weight: 1,
        startAttr: 'aStart',
        time: (_p, s) => s + 0.9 + rand() * 1.6,
        color: (p) => {
          // nearest vertex colour (stones are uniformly coloured)
          let best = 0;
          let bd = Infinity;
          for (let k = 0; k < colorAttr.count; k += 37) {
            const dx = merged.getAttribute('position').getX(k) - p.x;
            const dz = merged.getAttribute('position').getZ(k) - p.z;
            const d = dx * dx + dz * dz;
            if (d < bd) {
              bd = d;
              best = k;
            }
          }
          return new THREE.Color(colorAttr.getX(best), colorAttr.getY(best), colorAttr.getZ(best));
        },
        reject: (_p, n) => n.y < 0.5, // keep words on the top faces
      },
    ],
    drivers: [],
  };
}
