import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { rng, stage } from '../timeline';
import type { WordSurface } from '../words/types';
import { type Built } from './drivers';
import { Foliage } from './foliage';
import { barkMaterial } from './materials';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

interface TreeDef {
  base: THREE.Vector3;
  height: number;
  radius: number;
  lean: THREE.Vector3;
  blobs: { c: THREE.Vector3; r: THREE.Vector3 }[];
  density: number;
  leaf: [number, number];
  roses?: number;
}

/*
  Two big framing trees with canopies reaching into the top corners of the
  frame, three taller trees behind the cottage for a leafy backdrop, and a
  small tree near the cottage corner smothered in pink climbing roses.
*/
const TREES: TreeDef[] = [
  {
    base: V(-7.4, 0, 7.8), height: 4.4, radius: 0.3, lean: V(0.6, 0, 0),
    blobs: [
      { c: V(-6.3, 6.1, 7.6), r: V(2.6, 1.7, 2.2) },
      { c: V(-4.5, 7.1, 8.7), r: V(2.0, 1.3, 1.8) },
      { c: V(-7.6, 7.7, 6.4), r: V(2.3, 1.7, 2.1) },
      { c: V(-4.9, 5.5, 9.9), r: V(1.5, 1.0, 1.3) },
    ],
    density: 22, leaf: [0.45, 0.65],
  },
  {
    base: V(7.6, 0, 6.6), height: 4.6, radius: 0.32, lean: V(-0.6, 0, 0.2),
    blobs: [
      { c: V(6.1, 6.4, 6.7), r: V(2.6, 1.7, 2.3) },
      { c: V(4.4, 7.4, 7.9), r: V(1.9, 1.3, 1.7) },
      { c: V(7.8, 7.9, 5.5), r: V(2.3, 1.7, 2.2) },
      { c: V(5.0, 5.6, 9.2), r: V(1.4, 1.0, 1.3) },
    ],
    density: 22, leaf: [0.45, 0.65],
  },
  {
    base: V(-5.8, 0, -5.6), height: 5.2, radius: 0.36, lean: V(0.2, 0, 0),
    blobs: [
      { c: V(-5.8, 8.2, -5.6), r: V(3.2, 2.6, 3.0) },
      { c: V(-3.4, 7.1, -4.4), r: V(2.2, 1.8, 2.0) },
    ],
    density: 13, leaf: [0.6, 0.85],
  },
  {
    base: V(5.4, 0, -6.6), height: 5.4, radius: 0.38, lean: V(-0.2, 0, 0),
    blobs: [
      { c: V(5.2, 8.5, -6.6), r: V(3.4, 2.8, 3.0) },
      { c: V(2.8, 7.4, -5.4), r: V(2.2, 1.8, 2.0) },
    ],
    density: 13, leaf: [0.6, 0.85],
  },
  {
    base: V(0.8, 0, -11), height: 6, radius: 0.42, lean: V(0, 0, 0),
    blobs: [
      { c: V(0.6, 9.4, -11), r: V(4.0, 3.0, 3.5) },
      { c: V(-2.6, 8.6, -10), r: V(3.0, 2.5, 3.0) },
    ],
    density: 10, leaf: [0.7, 1.0],
  },
  {
    base: V(-4.0, 0, 5.6), height: 2.1, radius: 0.1, lean: V(0.15, 0, -0.1),
    blobs: [
      { c: V(-3.85, 2.65, 5.5), r: V(1.15, 0.85, 1.0) },
      { c: V(-3.4, 3.25, 5.15), r: V(0.8, 0.6, 0.7) },
    ],
    density: 40, leaf: [0.22, 0.3], roses: 150,
  },
];

/** Bent, flared cylinder from `from` to `to`, tagged with growth attributes. */
function limb(from: THREE.Vector3, to: THREE.Vector3, r0: number, r1: number, lean: THREE.Vector3, start: number, top: number, flare = false) {
  const len = from.distanceTo(to);
  const g = new THREE.CylinderGeometry(r1, r0, len, 12, 10, true);
  g.translate(0, len / 2, 0);
  const p = g.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i) / len;
    let x = p.getX(i);
    let z = p.getZ(i);
    if (flare) {
      const f = 1 + 0.7 * Math.max(0, 0.18 - y) / 0.18;
      x *= f;
      z *= f;
    }
    // knobbly bark
    const k = 1 + 0.06 * Math.sin(y * 23 + Math.atan2(z, x) * 3);
    p.setXYZ(i, x * k + lean.x * y * y * len * 0.15, p.getY(i), z * k + lean.z * y * y * len * 0.15);
  }
  const dir = to.clone().sub(from).normalize();
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), dir));
  g.translate(from.x, from.y, from.z);
  g.computeVertexNormals();
  const n = p.count;
  g.setAttribute('aStart', new THREE.BufferAttribute(new Float32Array(n).fill(start), 1));
  g.setAttribute('aTop', new THREE.BufferAttribute(new Float32Array(n).fill(top), 1));
  return g;
}

export function buildTrees(): Built {
  const root = new THREE.Group();
  root.name = 'trees';
  const surfaces: WordSurface[] = [];
  const rand = rng(55);
  const st = stage('trees');
  const roses = stage('roses');
  const fol = new Foliage(rand);
  const wood: THREE.BufferGeometry[] = [];

  TREES.forEach((tr, i) => {
    const t0 = st.start + i * 0.7;
    const top = tr.base.clone().add(V(tr.lean.x, tr.height, tr.lean.z));
    const crown = Math.max(...tr.blobs.map((b) => b.c.y + b.r.y));
    wood.push(limb(tr.base, top, tr.radius, tr.radius * 0.7, tr.lean, t0, crown));
    // branches from the top of the trunk towards each canopy clump
    for (const b of tr.blobs) {
      const end = top.clone().lerp(b.c, 0.75);
      wood.push(limb(top.clone().add(V(0, -0.3, 0)), end, tr.radius * 0.55, tr.radius * 0.2, V(0, 0, 0), t0 + 0.4, crown));
      // a couple of side branches for the silhouette
      for (let k = 0; k < 2; k++) {
        const s = top.clone().lerp(end, 0.4 + rand() * 0.3);
        const e = s.clone().add(V((rand() - 0.5) * b.r.x, 0.4 + rand() * b.r.y * 0.6, (rand() - 0.5) * b.r.z));
        wood.push(limb(s, e, tr.radius * 0.18, tr.radius * 0.06, V(0, 0, 0), t0 + 0.6, crown));
      }
    }
    const span = Math.max(...tr.blobs.map((b) => b.c.distanceTo(top) + b.r.length()));
    tr.blobs.forEach((b) => {
      // break each declared clump into a few irregular sub-clumps (cumulus canopy)
      const subs = tr.roses ? 1 : 4;
      for (let k = 0; k < subs; k++) {
        const c = subs === 1 ? b.c : b.c.clone().add(V((rand() - 0.5) * b.r.x * 0.9, (rand() - 0.3) * b.r.y * 0.7, (rand() - 0.5) * b.r.z * 0.9));
        const rr = subs === 1 ? b.r : b.r.clone().multiplyScalar(0.55 + rand() * 0.2);
        const geo = fol.blob(c, rr, t0 + 2.6, top, subs === 1 ? 3 : 2);
        const area = 4 * Math.PI * ((rr.x * rr.y + rr.y * rr.z + rr.x * rr.z) / 3);
        fol.leavesOn(geo, {
          count: Math.floor(area * tr.density),
          size: tr.leaf,
          hue: [0.2, 0.3],
          sat: [0.35, 0.58],
          light: tr.roses ? [0.2, 0.32] : [0.22, 0.38],
          out: tr.roses ? 0.04 : 0.28,
          // leaves unfurl outward from the trunk top
          start: (p) => t0 + 2.4 + (p.distanceTo(top) / span) * 3.2 + rand() * 1.0,
          kind: tr.roses ? 'rose' : 'broad',
        });
        if (tr.roses) {
          fol.bloomsOn(geo, 'rose', {
            count: Math.floor(tr.roses / tr.blobs.length),
            size: [0.05, 0.07],
            colors: ['#f08fb0', '#e8789f', '#f6a9c3', '#ee82a8'].map((cc) => new THREE.Color(cc)),
            start: () => roses.start + rand() * (roses.end - roses.start - 3.4),
            facing: 0.8,
          });
        }
      }
    });
  });

  const bark = barkMaterial();
  const woodGeo = mergeGeometries(wood)!;
  const trunks = new THREE.Mesh(woodGeo, bark.mat);
  trunks.customDepthMaterial = bark.depth;
  trunks.castShadow = trunks.receiveShadow = true;
  root.add(trunks);
  surfaces.push({
    element: 'trees', geometry: woodGeo, weight: 4000, startAttr: 'aStart',
    time: (p, s) => s + (p.y / 6) * 3.5 + 0.6 + rand(),
    color: () => new THREE.Color('#6a5846'),
  });
  fol.build(root, surfaces, { leaves: 'trees', leafWeight: 1, roseWeight: 1, azaleaWeight: 0.2 });
  return { object: root, surfaces, drivers: [] };
}
