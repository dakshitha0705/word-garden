import * as THREE from 'three';
import { MeshSurfaceSampler } from 'three/examples/jsm/math/MeshSurfaceSampler.js';
import { seeded } from '../scene/foliage';
import { rng } from '../timeline';
import type { AtlasRect } from './atlas';
import { ELEMENTS, STYLE, type Element, type WordEntry, type WordSurface } from './types';

/** Instance attributes for one word-group (one instanced mesh). */
export interface WordGroup {
  element: Element;
  count: number;
  iPos: Float32Array; // landing position
  iNrm: Float32Array; // surface normal
  iTan: Float32Array; // text direction along the surface
  iFrom: Float32Array; // scattered start position
  iUV: Float32Array; // atlas rect
  iSize: Float32Array; // width, height in metres
  iCol: Float32Array; // settled colour
  iTime: Float32Array; // start, duration, random seed
  entry: Uint16Array; // index into words.json
  land: Float32Array; // landing time
}

// MeshSurfaceSampler keeps face sampling private; we need the face index to
// read per-face data such as a stone's start time.
type FaceSampler = MeshSurfaceSampler & {
  _sampleFaceIndex(): number;
  _sampleFace(i: number, p: THREE.Vector3, n: THREE.Vector3, c?: THREE.Color, uv?: THREE.Vector2): void;
  indexAttribute: THREE.BufferAttribute | null;
};

const UP = new THREE.Vector3(0, 1, 0);

export function sampleWords(surfaces: WordSurface[], entries: WordEntry[], rects: AtlasRect[]): WordGroup[] {
  const rand = rng(1234);
  const byElement = new Map<Element, number[]>();
  entries.forEach((e, i) => {
    if (!byElement.has(e.element)) byElement.set(e.element, []);
    byElement.get(e.element)!.push(i);
  });

  const p = new THREE.Vector3();
  const n = new THREE.Vector3();
  const t = new THREE.Vector3();
  const uv = new THREE.Vector2();
  const nm = new THREE.Matrix3();
  const hsl = { h: 0, s: 0, l: 0 };
  const col = new THREE.Color();

  return ELEMENTS.map((element) => {
    const style = STYLE[element];
    const list = surfaces.filter((s) => s.element === element);
    const pool = byElement.get(element) ?? [];
    const count = list.length ? style.count : 0;
    const g: WordGroup = {
      element,
      count,
      iPos: new Float32Array(count * 3),
      iNrm: new Float32Array(count * 3),
      iTan: new Float32Array(count * 3),
      iFrom: new Float32Array(count * 3),
      iUV: new Float32Array(count * 4),
      iSize: new Float32Array(count * 2),
      iCol: new Float32Array(count * 3),
      iTime: new Float32Array(count * 3),
      entry: new Uint16Array(count),
      land: new Float32Array(count),
    };
    if (!count) return g;

    // split the element's budget between its surfaces by weight
    const wsum = list.reduce((s, x) => s + x.weight, 0);
    let k = 0;
    list.forEach((surf, si) => {
      const quota = si === list.length - 1 ? count - k : Math.round((count * surf.weight) / wsum);
      const sampler = seeded(new MeshSurfaceSampler(new THREE.Mesh(surf.geometry)), rand).build() as FaceSampler;
      const startAttr = surf.startAttr ? (surf.geometry.getAttribute(surf.startAttr) as THREE.BufferAttribute) : null;

      for (let q = 0; q < quota && k < count; q++, k++) {
        let inst = undefined;
        let faceStart = 0;
        for (let tries = 0; tries < 24; tries++) {
          const face = sampler._sampleFaceIndex();
          sampler._sampleFace(face, p, n, undefined, uv);
          if (surf.solidAt && tries < 23 && !surf.solidAt(uv.x, uv.y)) continue;
          if (startAttr) {
            const vi = sampler.indexAttribute ? sampler.indexAttribute.getX(face * 3) : face * 3;
            faceStart = startAttr.getX(vi);
          }
          if (surf.instances) {
            inst = surf.instances[Math.floor(rand() * surf.instances.length)];
            p.applyMatrix4(inst.matrix);
            n.applyMatrix3(nm.getNormalMatrix(inst.matrix)).normalize();
          }
          if (!surf.reject || !surf.reject(p, n)) break;
        }

        // text direction: horizontal on walls, facing the camera on flat ground,
        // with a little random yaw so it feels hand-placed
        if (Math.abs(n.y) < 0.85) t.crossVectors(UP, n).normalize();
        else t.set(1, 0, 0).addScaledVector(n, -n.x).normalize();
        const yaw = (rand() - 0.5) * (element === 'walls' || element === 'roof' || element === 'sky' ? 0.12 : 0.9);
        t.applyAxisAngle(n, yaw);

        // pick a random entry (uniform across languages)
        const ei = pool[Math.floor(rand() * pool.length)];
        const r = rects[ei];
        let h = style.size * (0.8 + rand() * 0.45);
        let w = h * r.aspect;
        if (w > style.maxWidth) {
          h *= style.maxWidth / w;
          w = style.maxWidth;
        }

        // colour = surface colour with slight variation in lightness and hue
        col.copy(surf.color(p, n, inst));
        col.getHSL(hsl);
        col.setHSL(
          hsl.h + (rand() - 0.5) * 0.025,
          Math.min(1, hsl.s * (0.9 + rand() * 0.25)),
          Math.min(0.97, Math.max(0.02, hsl.l * (0.72 + rand() * 0.36))),
        );

        const land = surf.time(p, faceStart, inst) + rand() * 0.6;
        const dur = 1.5 + rand() * 1.4;

        // scattered start: up and out, biased towards the camera side (+z)
        const a = rand() * Math.PI * 2;
        const rad = style.scatter * (0.5 + rand() * 0.7);
        const off = p.clone().set(Math.cos(a) * rad, style.scatter * (0.3 + rand() * 0.6), Math.sin(a) * rad * 0.6 + rad * 0.4);

        g.iPos.set([p.x + n.x * style.lift, p.y + n.y * style.lift, p.z + n.z * style.lift], k * 3);
        g.iNrm.set([n.x, n.y, n.z], k * 3);
        g.iTan.set([t.x, t.y, t.z], k * 3);
        g.iFrom.set([p.x + off.x, p.y + off.y, p.z + off.z], k * 3);
        g.iUV.set(r.uv, k * 4);
        g.iSize.set([w, h], k * 2);
        g.iCol.set([col.r, col.g, col.b], k * 3);
        g.iTime.set([land - dur, dur, rand()], k * 3);
        g.entry[k] = ei;
        g.land[k] = land;
      }
    });
    return g;
  });
}

/** Summary used by the UI: sorted landing times, languages, the JSON feed. */
export interface WordStats {
  total: number;
  sortedLand: Float32Array;
  order: Uint32Array; // global instance order by landing time -> entry index
  langFirst: Map<string, number>;
  langCount: number;
}

export function buildStats(groups: WordGroup[], entries: WordEntry[]): WordStats {
  const all: { t: number; e: number }[] = [];
  for (const g of groups) for (let i = 0; i < g.count; i++) all.push({ t: g.land[i], e: g.entry[i] });
  all.sort((a, b) => a.t - b.t);
  const langFirst = new Map<string, number>();
  for (const a of all) {
    const l = entries[a.e].lang;
    if (!langFirst.has(l)) langFirst.set(l, a.t);
  }
  return {
    total: all.length,
    sortedLand: Float32Array.from(all, (a) => a.t),
    order: Uint32Array.from(all, (a) => a.e),
    langFirst,
    langCount: new Set(entries.map((e) => e.lang)).size,
  };
}

/** Number of words landed by time t (binary search). */
export function landedBy(stats: WordStats, t: number) {
  let lo = 0;
  let hi = stats.sortedLand.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (stats.sortedLand[mid] <= t) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}
