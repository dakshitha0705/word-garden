import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { MeshSurfaceSampler } from 'three/examples/jsm/math/MeshSurfaceSampler.js';
import type { Element, WordSurface } from '../words/types';
import {
  blobMaterial, cardGeometry, flowerGeometry, flowerMaterial, hsl, instanced, leafMaterial,
  orient, roseGeometry, roseMaterial, Y, type Inst,
} from './plants';
import { leafClusterTexture } from './textures';

export type LeafKind = 'broad' | 'rose' | 'fine';

/** A displaced, squashed sphere: the dense dark core of a bush or canopy clump. */
export function blobGeometry(center: THREE.Vector3, radii: THREE.Vector3, seed: number, detail = 3) {
  const g = new THREE.IcosahedronGeometry(1, detail);
  const p = g.getAttribute('position') as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const n =
      Math.sin(v.x * 3.1 + seed) * Math.sin(v.y * 2.7 + seed * 1.3) * Math.sin(v.z * 3.3 + seed * 0.7) * 0.22 +
      Math.sin(v.x * 7.0 + seed * 2.0) * Math.sin(v.z * 6.0) * 0.06;
    v.multiplyScalar(1 + n).multiply(radii).add(center);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}

/** setRandomGenerator exists at runtime but is missing from @types/three. */
export function seeded(s: MeshSurfaceSampler, rand: () => number) {
  (s as unknown as { setRandomGenerator(f: () => number): void }).setRandomGenerator(rand);
  return s;
}

interface SurfacePoint {
  p: THREE.Vector3;
  n: THREE.Vector3;
}
function scatter(geo: THREE.BufferGeometry, count: number, rand: () => number, filter?: (s: SurfacePoint) => boolean) {
  const s = seeded(new MeshSurfaceSampler(new THREE.Mesh(geo)), rand).build();
  const out: SurfacePoint[] = [];
  let guard = 0;
  while (out.length < count && guard++ < count * 6) {
    const p = new THREE.Vector3();
    const n = new THREE.Vector3();
    s.sample(p, n);
    const sp = { p, n };
    if (!filter || filter(sp)) out.push(sp);
  }
  return out;
}

export interface LeafOpts {
  count: number;
  size: [number, number];
  /** [hue, sat, light] ranges in sRGB HSL */
  hue: [number, number];
  sat: [number, number];
  light: [number, number];
  start: (p: THREE.Vector3) => number;
  /** how far leaves sit outside the core */
  out?: number;
  kind?: LeafKind;
}

export interface BloomOpts {
  count: number;
  size: [number, number];
  colors: THREE.Color[];
  start: (p: THREE.Vector3) => number;
  /** prefer blossoms facing the camera (+z) and up */
  facing?: number;
}

/**
 * Collects cores, leaves and blossoms for many plants, then emits a handful
 * of instanced meshes (one per part type) plus their word surfaces.
 */
export class Foliage {
  cores: THREE.BufferGeometry[] = [];
  leaves: Record<LeafKind, Inst[]> = { broad: [], rose: [], fine: [] };
  roses: Inst[] = [];
  azaleas: Inst[] = [];
  private rand: () => number;
  constructor(rand: () => number) {
    this.rand = rand;
  }

  /** Add a core blob (grows from `base`) and return its geometry for scattering. */
  blob(center: THREE.Vector3, radii: THREE.Vector3, start: number, base?: THREE.Vector3, detail = 3) {
    const g = blobGeometry(center, radii, this.rand() * 10, detail);
    const n = g.getAttribute('position').count;
    const c = base ?? new THREE.Vector3(center.x, center.y - radii.y, center.z);
    g.setAttribute('aStart', new THREE.BufferAttribute(new Float32Array(n).fill(start), 1));
    g.setAttribute('aCenter', new THREE.BufferAttribute(new Float32Array(n * 3).map((_, i) => [c.x, c.y, c.z][i % 3]), 3));
    this.cores.push(g);
    return g;
  }

  leavesOn(geo: THREE.BufferGeometry, o: LeafOpts) {
    const r = this.rand;
    const list = this.leaves[o.kind ?? 'broad'];
    for (const { p, n } of scatter(geo, o.count, r)) {
      const pos = p.clone().addScaledVector(n, (o.out ?? 0.04) * (0.3 + r()));
      // leaves face outwards and a little up, with a random roll
      const nrm = n.clone().add(new THREE.Vector3((r() - 0.5) * 0.9, 0.25 + (r() - 0.5) * 0.6, (r() - 0.5) * 0.9)).normalize();
      list.push({
        matrix: orient(pos, nrm, r() * Math.PI * 2, o.size[0] + r() * (o.size[1] - o.size[0])),
        start: o.start(p),
        color: hsl(lerpR(o.hue, r()), lerpR(o.sat, r()), lerpR(o.light, r()) * (0.75 + 0.45 * Math.max(0, n.y * 0.5 + 0.5))),
      });
    }
  }

  bloomsOn(geo: THREE.BufferGeometry, kind: 'rose' | 'azalea', o: BloomOpts) {
    const r = this.rand;
    const facing = o.facing ?? 0.4;
    const pts = scatter(geo, o.count, r, ({ n }) => n.y > -0.3 && r() < 0.35 + facing * (n.z * 0.5 + 0.5) + n.y * 0.3);
    for (const { p, n } of pts) {
      const nrm = n.clone().add(new THREE.Vector3(0, 0.5, 0.25 * facing)).normalize();
      const pos = p.clone().addScaledVector(n, kind === 'rose' ? 0.09 : 0.06);
      (kind === 'rose' ? this.roses : this.azaleas).push({
        matrix: orient(pos, nrm, r() * Math.PI * 2, o.size[0] + r() * (o.size[1] - o.size[0]), Y),
        start: o.start(p),
        color: o.colors[Math.floor(r() * o.colors.length)].clone().multiplyScalar(0.88 + r() * 0.24),
      });
    }
  }

  /** Emit meshes into `root` and word surfaces. */
  build(root: THREE.Object3D, surfaces: WordSurface[], words: { leaves: Element; leafWeight: number; roseWeight: number; azaleaWeight: number }) {
    if (this.cores.length) {
      const m = blobMaterial('#2a3f20');
      const core = new THREE.Mesh(mergeGeometries(this.cores)!, m.mat);
      core.customDepthMaterial = m.depth;
      core.castShadow = true;
      core.receiveShadow = true;
      root.add(core);
    }
    // one instanced mesh per leaf-cluster kind
    const card = cardGeometry();
    (Object.keys(this.leaves) as LeafKind[]).forEach((kind, k) => {
      const list = this.leaves[kind];
      if (!list.length) return;
      const tex = leafClusterTexture(kind, 40 + k);
      root.add(instanced(card, leafMaterial(tex.texture, 0.03), list));
      surfaces.push({
        element: words.leaves, geometry: card, weight: words.leafWeight * list.length,
        instances: list, solidAt: tex.solid,
        time: (_p, _s, i) => i!.start + 1.0 + Math.random() * 1.5, color: (_p, _n, i) => i!.color!,
        reject: (_p, n) => n.z < -0.5, // mostly the side facing the camera
      });
    });

    if (this.roses.length) {
      const g = roseGeometry(3);
      root.add(instanced(g, roseMaterial(), this.roses));
      surfaces.push({
        element: 'roses', geometry: g, weight: words.roseWeight * this.roses.length, instances: this.roses,
        time: (_p, _s, i) => i!.start + 3.0 + Math.random() * 1.6, color: (_p, _n, i) => i!.color!,
      });
    }
    if (this.azaleas.length) {
      const g = flowerGeometry({ petals: 5, len: 0.034, wid: 0.032, cup: 0.75, petalColor: '#ffffff', centerColor: '#fbe3ee', center: 0.006 });
      root.add(instanced(g, flowerMaterial(), this.azaleas, false));
      surfaces.push({
        element: 'flowers', geometry: g, weight: words.azaleaWeight * this.azaleas.length, instances: this.azaleas,
        time: (_p, _s, i) => i!.start + 1.2 + Math.random() * 1.2, color: (_p, _n, i) => i!.color!,
      });
    }
  }
}

const lerpR = (r: [number, number], t: number) => r[0] + (r[1] - r[0]) * t;
