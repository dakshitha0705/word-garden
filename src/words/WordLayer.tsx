import { useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import { useUI } from '../store';
import * as THREE from 'three';
import { patchMaterial } from '../shaders/patch';
import type { WordGroup } from './sampling';

/**
 * Lit, instanced words. Each word is a unit quad laid flat on its surface
 * (built from the stored normal + tangent, never a billboard). It flies in
 * along a quadratic Bézier from its scattered start, spins down onto the
 * surface, glows on arrival and then settles into the surface colour.
 * Lighting, shadows and fog come from MeshStandardMaterial via onBeforeCompile.
 */
/** 1 in "show only words" mode: words grow and embolden so they read without a surface under them. */
export const uWordsOnly = { value: 0 };

function makeWordMaterial(atlas: THREE.Texture, sky: boolean) {
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: sky ? 1 : 0.82,
    metalness: 0,
    side: THREE.DoubleSide,
    alphaToCoverage: true,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -4,
    fog: !sky,
  });
  return patchMaterial(mat, {
    uniforms: { uAtlas: { value: atlas }, uSelfLit: { value: sky ? 0.55 : 0.0 }, uWordsOnly },
    vHead: /* glsl */ `
      attribute vec2 aUv;
      attribute vec3 iPos; attribute vec3 iNrm; attribute vec3 iTan; attribute vec3 iFrom;
      attribute vec4 iUV; attribute vec2 iSize; attribute vec3 iCol; attribute vec3 iTime;
      uniform float uWordsOnly;
      varying vec2 vAUv; varying vec3 vCol; varying float vGlow;
      vec3 rotAxis(vec3 v, vec3 k, float a){ return v * cos(a) + cross(k, v) * sin(a) + k * dot(k, v) * (1.0 - cos(a)); }
    `,
    normal: `objectNormal = normalize(iNrm);`,
    vertex: /* glsl */ `
      float tt = clamp((uTime - iTime.x) / iTime.y, 0.0, 1.0);
      float e = easeOutCubic(tt);
      vec3 N = normalize(iNrm);
      vec3 T = rotAxis(normalize(iTan), N, (1.0 - e) * (iTime.z - 0.5) * 9.0);
      vec3 B = cross(N, T);
      float sc = (tt <= 0.0 ? 0.0 : mix(0.3, 1.0, smoothstep(0.0, 0.75, tt))) * (1.0 + 0.35 * uWordsOnly);
      vec3 ctrl = mix(iFrom, iPos, 0.5) + vec3(0.0, length(iFrom - iPos) * 0.35, 0.0);
      vec3 pp = mix(mix(iFrom, ctrl, e), mix(ctrl, iPos, e), e);
      transformed = pp + (T * position.x * iSize.x + B * position.y * iSize.y) * sc;
      vAUv = vec2(mix(iUV.x, iUV.z, aUv.x), mix(iUV.w, iUV.y, aUv.y));
      float landed = uTime - (iTime.x + iTime.y);
      vGlow = tt <= 0.0 ? 0.0 : (landed < 0.0 ? 0.25 + 0.6 * tt : exp(-landed * 1.3));
      vCol = mix(vec3(1.0, 0.92, 0.75), iCol, clamp(landed * 0.7, 0.0, 1.0));
    `,
    fHead: /* glsl */ `
      uniform sampler2D uAtlas; uniform float uSelfLit; uniform float uWordsOnly;
      varying vec2 vAUv; varying vec3 vCol; varying float vGlow;
    `,
    fragment: /* glsl */ `
      float d = texture2D(uAtlas, vAUv).r;
      float w = max(fwidth(d) * 0.75, 0.015);
      // Far away a glyph's strokes are thinner than a pixel and would vanish:
      // embolden in proportion to the pixel footprint so coverage is preserved.
      float edge = 0.5 - min(0.12, w * (0.5 + 0.4 * uWordsOnly)) - 0.015 * uWordsOnly;
      float a = smoothstep(edge - w, edge + w, d);
      if (a < 0.02) discard;
      diffuseColor = vec4(vCol, a);
    `,
    emissive: `totalEmissiveRadiance += vCol * (vGlow * 0.9 + uSelfLit + 0.22 * uWordsOnly);`,
  });
}

function makeGeometry(g: WordGroup) {
  const base = new THREE.PlaneGeometry(1, 1);
  const geo = new THREE.InstancedBufferGeometry();
  geo.index = base.index;
  geo.setAttribute('position', base.getAttribute('position'));
  geo.setAttribute('normal', base.getAttribute('normal'));
  geo.setAttribute('aUv', base.getAttribute('uv'));
  const add = (name: string, arr: Float32Array, size: number) =>
    geo.setAttribute(name, new THREE.InstancedBufferAttribute(arr, size));
  add('iPos', g.iPos, 3);
  add('iNrm', g.iNrm, 3);
  add('iTan', g.iTan, 3);
  add('iFrom', g.iFrom, 3);
  add('iUV', g.iUV, 4);
  add('iSize', g.iSize, 2);
  add('iCol', g.iCol, 3);
  add('iTime', g.iTime, 3);
  geo.instanceCount = g.count;
  return geo;
}

export function WordLayer({ groups, atlas }: { groups: WordGroup[]; atlas: THREE.Texture }) {
  // ease the words-only boost in/out when the surfaces toggle changes
  useFrame((_, dt) => {
    const target = useUI.getState().showSurfaces ? 0 : 1;
    uWordsOnly.value += (target - uWordsOnly.value) * Math.min(1, dt * 4);
  });
  // one InstancedBufferGeometry + one draw call per word-group
  const meshes = useMemo(
    () =>
      groups
        .filter((g) => g.count > 0)
        .map((g) => {
          const mesh = new THREE.Mesh(makeGeometry(g), makeWordMaterial(atlas, g.element === 'sky'));
          mesh.frustumCulled = false;
          mesh.receiveShadow = g.element !== 'sky';
          mesh.renderOrder = 1;
          mesh.name = `words:${g.element}`;
          return mesh;
        }),
    [groups, atlas],
  );
  return (
    <group>
      {meshes.map((m) => (
        <primitive key={m.name} object={m} />
      ))}
    </group>
  );
}
