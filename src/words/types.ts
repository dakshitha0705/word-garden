import type * as THREE from 'three';

export type Element =
  | 'stones'
  | 'grass'
  | 'walls'
  | 'roof'
  | 'door'
  | 'windows'
  | 'trees'
  | 'lavender'
  | 'roses'
  | 'flowers'
  | 'sky';

export const ELEMENTS: Element[] = [
  'stones', 'grass', 'walls', 'roof', 'door', 'windows', 'trees', 'lavender', 'roses', 'flowers', 'sky',
];

export interface WordEntry {
  element: Element;
  lang: string;
  concept: string;
  text: string;
}

/** One instance of a mesh that words can land on (for instanced plants). */
export interface SurfaceInstance {
  matrix: THREE.Matrix4;
  start: number;
  color?: THREE.Color;
}

/**
 * Describes where words of one element can land. The geometry is sampled with
 * MeshSurfaceSampler; for instanced plants we sample the base geometry and move
 * the point by a random instance's matrix.
 */
export interface WordSurface {
  element: Element;
  /** world-space geometry (or local geometry when `instances` is given) */
  geometry: THREE.BufferGeometry;
  instances?: SurfaceInstance[];
  /** relative share of this element's word budget */
  weight: number;
  /** landing time (build seconds) for a sample */
  time: (p: THREE.Vector3, faceStart: number, inst?: SurfaceInstance) => number;
  /** base colour of the surface at a sample */
  color: (p: THREE.Vector3, n: THREE.Vector3, inst?: SurfaceInstance) => THREE.Color;
  /** optional rejection test (e.g. skip wall under a window) */
  reject?: (p: THREE.Vector3, n: THREE.Vector3) => boolean;
  /** name of a per-vertex float attribute passed to `time` as faceStart */
  startAttr?: string;
  /** alpha-mask test on the geometry's uv (keeps words on painted leaves) */
  solidAt?: (u: number, v: number) => boolean;
}

/** Per-element word styling. */
export interface ElementStyle {
  count: number;
  /** word height in metres */
  size: number;
  /** max word width in metres (long phrases are shrunk to fit) */
  maxWidth: number;
  /** extra lift off the surface */
  lift: number;
  /** how far words fly from */
  scatter: number;
}

export const STYLE: Record<Element, ElementStyle> = {
  stones: { count: 6500, size: 0.034, maxWidth: 0.26, lift: 0.004, scatter: 3 },
  grass: { count: 7500, size: 0.042, maxWidth: 0.3, lift: 0.006, scatter: 3 },
  walls: { count: 9000, size: 0.06, maxWidth: 0.42, lift: 0.006, scatter: 5 },
  roof: { count: 5500, size: 0.075, maxWidth: 0.5, lift: 0.008, scatter: 6 },
  door: { count: 1200, size: 0.034, maxWidth: 0.24, lift: 0.004, scatter: 3 },
  windows: { count: 2000, size: 0.032, maxWidth: 0.2, lift: 0.004, scatter: 3 },
  trees: { count: 9500, size: 0.05, maxWidth: 0.2, lift: 0.006, scatter: 5 },
  lavender: { count: 5000, size: 0.02, maxWidth: 0.05, lift: 0.004, scatter: 2.5 },
  roses: { count: 5500, size: 0.018, maxWidth: 0.07, lift: 0.003, scatter: 2.5 },
  flowers: { count: 5300, size: 0.022, maxWidth: 0.08, lift: 0.003, scatter: 2.5 },
  sky: { count: 3000, size: 1.5, maxWidth: 9, lift: 0, scatter: 20 },
};

export const TOTAL_WORDS = Object.values(STYLE).reduce((s, e) => s + e.count, 0);
