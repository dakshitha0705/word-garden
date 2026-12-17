import { buildCottage } from './Cottage';
import type { Built, Driver } from './drivers';
import { buildGarden } from './Garden';
import { buildPath } from './Path';
import { buildSkyWords } from './Sky';
import { buildTrees } from './Trees';
import type { WordSurface } from '../words/types';

export interface World {
  cottage: Built;
  path: Built;
  garden: Built;
  trees: Built;
  surfaces: WordSurface[];
  drivers: Driver[];
}

let world: World | null = null;

/** Build every mesh once (the path first: the garden avoids its stones). */
export function getWorld(): World {
  if (world) return world;
  const path = buildPath();
  const cottage = buildCottage();
  const garden = buildGarden();
  const trees = buildTrees();
  const parts = [path, cottage, garden, trees];
  world = {
    cottage, path, garden, trees,
    surfaces: [...parts.flatMap((p) => p.surfaces), ...buildSkyWords()],
    drivers: parts.flatMap((p) => p.drivers),
  };
  return world;
}
