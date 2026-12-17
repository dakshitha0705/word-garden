import { Stats } from '@react-three/drei';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { create } from 'zustand';
import wordsJson from './data/words.json';
import { CameraRig } from './CameraRig';
import { Effects } from './Effects';
import { SkyAndLight } from './scene/Sky';
import { getWorld } from './scene/world';
import { Cottage, Garden, Ground, PathStones, Trees } from './scene/views';
import { TIER_DPR, useUI } from './store';
import { clock, STAGES, TOTAL, uTime, uWall } from './timeline';
import { Overlay } from './ui/Overlay';
import { buildAtlas } from './words/atlas';
import { buildStats, sampleWords, type WordGroup, type WordStats } from './words/sampling';
import type { WordEntry } from './words/types';
import { WordLayer } from './words/WordLayer';

const entries = wordsJson as WordEntry[];
const params = new URLSearchParams(location.search);

// ---- one-time preparation: fonts → SDF atlas → geometry → word sampling -------
const useLoad = create<{ p: number; label: string }>(() => ({ p: 0, label: 'starting' }));
interface Prepared {
  groups: WordGroup[];
  atlas: THREE.Texture;
  stats: WordStats;
}
let prepared: Promise<Prepared> | null = null;
function prepare() {
  prepared ??= (async () => {
    const atlas = await buildAtlas(entries, (p, label) => useLoad.setState({ p: p * 0.8, label }));
    useLoad.setState({ p: 0.85, label: 'modelling the garden' });
    await new Promise((r) => setTimeout(r, 0));
    const world = getWorld();
    useLoad.setState({ p: 0.95, label: 'sampling surfaces for 60,000 words' });
    await new Promise((r) => setTimeout(r, 0));
    const groups = sampleWords(world.surfaces, entries, atlas.rects);
    return { groups, atlas: atlas.texture, stats: buildStats(groups, entries) };
  })();
  return prepared;
}

/** Advances the shared build clock and runs every timeline driver. */
function ClockDriver() {
  const setOrbit = useUI((s) => s.setOrbit);
  const frame = useRef(0);
  const shadowsDoneAt = useRef(-1);
  useFrame(({ gl }, delta) => {
    const dt = Math.min(delta, 0.1);
    const { speed, orbit } = useUI.getState();
    if (!clock.frozen) clock.t = Math.min(TOTAL + 1, clock.t + dt * speed);
    clock.wall += dt;
    uTime.value = clock.t;
    uWall.value = clock.wall;
    for (const d of getWorld().drivers) d(clock.t, clock.wall);
    // Shadows are the most expensive pass: refresh them every other frame while
    // the garden grows, then freeze them once everything (and the sun) is still.
    gl.shadowMap.autoUpdate = false;
    const building = clock.t < STAGES[STAGES.length - 1].end + 1;
    if (building) {
      shadowsDoneAt.current = -1;
      gl.shadowMap.needsUpdate = frame.current++ % 2 === 0;
    } else if (shadowsDoneAt.current < 0 || frame.current - shadowsDoneAt.current < 3) {
      if (shadowsDoneAt.current < 0) shadowsDoneAt.current = frame.current;
      frame.current++;
      gl.shadowMap.needsUpdate = true;
    }
    if (clock.t >= TOTAL && !orbit && !clock.frozen) setOrbit(true);
  }, -1);
  return null;
}

/**
 * Keeps the film smooth: measures fps over 1.5 s windows and steps the quality
 * tier (resolution, SSAO, depth of field) down when slow, back up when there is
 * headroom. A fixed ?tier=N disables it.
 */
function AdaptiveQuality() {
  const acc = useRef({ frames: 0, time: 0, good: 0 });
  const setDpr = useThree((s) => s.setDpr);
  const tier = useUI((s) => s.tier);
  useEffect(() => {
    setDpr(Math.min(window.devicePixelRatio, TIER_DPR[tier]));
  }, [tier, setDpr]);
  useFrame((_, delta) => {
    if (params.has('tier')) return;
    const a = acc.current;
    a.frames++;
    a.time += delta;
    if (a.time < 1.5) return;
    const fps = a.frames / a.time;
    a.frames = 0;
    a.time = 0;
    const { tier, setTier } = useUI.getState();
    if (fps < 46 && tier < 4) setTier(tier + 1);
    else if (fps > 58) {
      if (++a.good >= 3 && tier > 0) {
        setTier(tier - 1);
        a.good = 0;
      }
    } else a.good = 0;
  });
  return null;
}

function Scene({ data }: { data: Prepared }) {
  const showSurfaces = useUI((s) => s.showSurfaces);
  return (
    <>
      <ClockDriver />
      <AdaptiveQuality />
      <SkyAndLight />
      <Ground />
      <group visible={showSurfaces}>
        <PathStones />
        <Cottage />
        <Garden />
        <Trees />
      </group>
      {!params.has('nowords') && <WordLayer groups={data.groups} atlas={data.atlas} />}
      <CameraRig />
      {!params.has('nofx') && <Effects />}
      {params.has('stats') && <Stats />}
    </>
  );
}

export default function App() {
  const [data, setData] = useState<Prepared | null>(null);
  const load = useLoad();
  useEffect(() => {
    prepare().then(setData);
  }, []);

  return (
    <>
      {data && (
        <Canvas
          shadows={params.has('noshadow') ? false : 'percentage'}
          flat
          dpr={params.has('dpr') ? Number(params.get('dpr')) : 1}
          camera={{ fov: 40, near: 0.05, far: 900, position: [0.3, 0.85, 17.6] }}
          gl={(defaults) =>
            // an opaque drawing buffer: words write partial alpha (alpha-to-coverage),
            // which would otherwise let the page show through and wash them out
            new THREE.WebGLRenderer({
              ...(defaults as THREE.WebGLRendererParameters),
              alpha: false,
              antialias: false,
              stencil: false,
              powerPreference: 'high-performance',
              preserveDrawingBuffer: params.has('shot'),
            })
          }
          onCreated={({ gl, scene }) => {
            gl.toneMappingExposure = 1.0;
            if (params.has('debug')) Object.assign(window, { __gl: gl, __scene: scene });
          }}
        >
          <Scene data={data} />
        </Canvas>
      )}
      {data ? (
        <Overlay stats={data.stats} entries={entries} />
      ) : (
        <div className="loading">
          <div className="loading-title">a garden written in words</div>
          <div className="bar">
            <div style={{ width: `${Math.round(load.p * 100)}%` }} />
          </div>
          <div className="loading-label">{load.label}…</div>
        </div>
      )}
    </>
  );
}
