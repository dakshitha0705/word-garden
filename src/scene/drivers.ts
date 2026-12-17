import * as THREE from 'three';
import type { WordSurface } from '../words/types';

/** Per-frame animation callbacks (build time t, wall time w). */
export type Driver = (t: number, w: number) => void;

/** What each scene builder returns. */
export interface Built {
  object: THREE.Object3D;
  surfaces: WordSurface[];
  drivers: Driver[];
  /** always-visible floor (stays in "words only" mode) */
  ground?: THREE.Object3D;
}

/** Bake a mesh's world transform into a copy of its geometry (for sampling). */
export function bake(mesh: THREE.Object3D & { geometry: THREE.BufferGeometry }) {
  mesh.updateWorldMatrix(true, false);
  return mesh.geometry.clone().applyMatrix4(mesh.matrixWorld);
}

/** Constant colour function for a word surface. */
export const solid = (hex: string) => {
  const c = new THREE.Color(hex);
  return () => c;
};
