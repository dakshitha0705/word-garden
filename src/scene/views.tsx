import { getWorld } from './world';

// Thin React wrappers around the imperatively-built scene parts.
export const Cottage = () => <primitive object={getWorld().cottage.object} />;
export const PathStones = () => <primitive object={getWorld().path.object} />;
export const Garden = () => <primitive object={getWorld().garden.object} />;
export const Trees = () => <primitive object={getWorld().trees.object} />;
export const Ground = () => <primitive object={getWorld().garden.ground!} />;
