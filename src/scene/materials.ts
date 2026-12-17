import * as THREE from 'three';
import { DISSOLVE, standard, type Patch } from '../shaders/patch';

/**
 * Procedural PBR surface materials. Patterns are computed in the shader from
 * world/object positions (box-projected), so nothing needs UVs or image files.
 * Each takes a "reveal" uniform object that the timeline animates.
 */

export type U = { value: number };
export const u = (v = 0): U => ({ value: v });

/** Painted brick / render, rising bottom-up to height uWallH. */
export function wallMaterial(uWallH: U) {
  const p: Patch = {
    uniforms: { uWallH },
    fHead: 'uniform float uWallH;',
    discard: /* glsl */ `
      if (vWPos.y > uWallH + (vnoise(vWPos * 6.0) - 0.5) * 0.18) discard;
    `,
    fragment: /* glsl */ `
      vec3 an = abs(vWNrm);
      vec2 q = an.x > an.z ? vec2(vWPos.z, vWPos.y) : vec2(vWPos.x, vWPos.y);
      vec2 b = q / vec2(0.225, 0.077);
      float row = floor(b.y);
      b.x += mod(row, 2.0) * 0.5;
      vec2 f = fract(b);
      float brick = smoothstep(0.0, 0.07, f.y) * smoothstep(1.0, 0.93, f.y) * smoothstep(0.0, 0.025, f.x) * smoothstep(1.0, 0.975, f.x);
      float id = hash13(vec3(floor(b), 3.0));
      float n = fbm(vWPos * 3.0);
      vec3 c = diffuseColor.rgb;
      c *= mix(0.86, 1.0, brick);          // mortar lines read through the paint
      c *= 0.96 + 0.05 * id;
      c *= 0.92 + 0.11 * n;                // weathered limewash
      c = mix(c, c * vec3(0.72, 0.74, 0.64), smoothstep(0.5, 0.0, vWPos.y) * 0.55); // damp plinth
      diffuseColor.rgb = c;
    `,
    roughness: `roughnessFactor = mix(0.95, 0.8, brick);`,
    emissive: /* glsl */ `
      totalEmissiveRadiance += vec3(1.0, 0.82, 0.55) * smoothstep(0.14, 0.0, abs(vWPos.y - uWallH)) * 0.5 * step(uWallH, 5.6);
    `,
  };
  return standard({ color: '#efe9dc', roughness: 0.92 }, p);
}

/** Slate tiles in object space; `axis` picks which local axis runs down-slope. */
export function slateMaterial(uRoofY: U, axis: 'x' | 'z') {
  const sl = axis === 'z' ? 'vOPos.x, vOPos.z' : 'vOPos.z, vOPos.x';
  const p: Patch = {
    uniforms: { uRoofY },
    fHead: 'uniform float uRoofY;',
    discard: `if (vWPos.y > uRoofY + (vnoise(vWPos * 5.0) - 0.5) * 0.25) discard;`,
    fragment: /* glsl */ `
      vec2 q = vec2(${sl}) / vec2(0.3, 0.19);
      float row = floor(q.y);
      q.x += mod(row, 2.0) * 0.5 + hash11(row) * 0.2;
      vec2 f = fract(q);
      vec2 id = floor(q);
      float h = hash13(vec3(id, 7.0));
      float gap = smoothstep(0.0, 0.035, f.x) * smoothstep(1.0, 0.965, f.x) * smoothstep(0.0, 0.12, f.y);
      vec3 c = diffuseColor.rgb * (0.8 + 0.35 * h) * (0.88 + 0.18 * fbm(vWPos * 6.0));
      c *= mix(0.45, 1.0, gap);
      c = mix(c, vec3(0.42, 0.42, 0.3), smoothstep(0.62, 0.82, fbm(vWPos * 1.9)) * 0.35); // lichen
      diffuseColor.rgb = c;
    `,
    roughness: `roughnessFactor = 0.5 + 0.35 * h;`,
    emissive: `totalEmissiveRadiance += vec3(1.0, 0.8, 0.55) * smoothstep(0.15, 0.0, abs(vWPos.y - uRoofY)) * 0.45 * step(uRoofY, 5.8);`,
  };
  return standard({ color: '#4f555e', roughness: 0.65, metalness: 0.05 }, p);
}

/** Flat stepping stones: per-vertex colour + start time (aStart). */
export function stoneMaterial(extraDissolve?: U) {
  const p: Patch = {
    uniforms: extraDissolve ? { uDis: extraDissolve } : {},
    vHead: 'attribute float aStart; varying float vGrow;',
    vertex: /* glsl */ `
      vGrow = prog(aStart, 1.0);
      transformed.y -= (1.0 - easeOutBack(vGrow)) * 0.22;
    `,
    fHead: 'varying float vGrow;' + (extraDissolve ? 'uniform float uDis;' : ''),
    discard: `if (vGrow <= 0.0) discard;` + (extraDissolve ? DISSOLVE('uDis') : ''),
    fragment: /* glsl */ `
      float n = fbm(vWPos * 4.0);
      float n2 = fbm(vWPos * 19.0);
      vec3 c = diffuseColor.rgb * (0.78 + 0.38 * n) * (0.9 + 0.14 * n2);
      float lic = smoothstep(0.66, 0.78, fbm(vWPos * 8.0 + 3.0));
      c = mix(c, vec3(0.55, 0.54, 0.36), lic * 0.45);
      c *= mix(0.6, 1.0, smoothstep(0.2, 0.9, vWNrm.y));
      diffuseColor.rgb = c;
    `,
    roughness: `roughnessFactor = 0.8 + 0.15 * n2;`,
    emissive: `totalEmissiveRadiance += vec3(1.0, 0.85, 0.6) * (1.0 - smoothstep(0.0, 1.0, vGrow)) * 0.6;`,
  };
  return standard({ vertexColors: true, roughness: 0.85 }, p);
}

/** Generic dissolving material with optional fbm tint (pots, frames, metal…). */
export function revealMaterial(params: THREE.MeshStandardMaterialParameters, uReveal: U, grain = 0.12) {
  const p: Patch = {
    uniforms: { uReveal },
    fHead: 'uniform float uReveal;',
    discard: DISSOLVE('uReveal'),
    fragment: `diffuseColor.rgb *= ${(1 - grain).toFixed(3)} + ${(grain * 2).toFixed(3)} * fbm(vWPos * 5.0);`,
    emissive: `totalEmissiveRadiance += vec3(1.0, 0.85, 0.6) * (1.0 - smoothstep(0.6, 1.0, uReveal)) * step(0.001, uReveal) * 0.35;`,
  };
  return standard(params, p);
}

/** Dark stained oak planks for the door. */
export function woodMaterial(uReveal: U) {
  const p: Patch = {
    uniforms: { uReveal },
    fHead: 'uniform float uReveal;',
    discard: DISSOLVE('uReveal'),
    fragment: /* glsl */ `
      float plank = fract(vWPos.x / 0.155 + 0.5);
      float seam = smoothstep(0.0, 0.05, plank) * smoothstep(1.0, 0.95, plank);
      float id = hash11(floor(vWPos.x / 0.155 + 0.5));
      float grain = fbm(vec3(vWPos.x * 40.0, vWPos.y * 2.5, id * 10.0));
      vec3 c = diffuseColor.rgb * (0.8 + 0.25 * id) * (0.8 + 0.35 * grain);
      c *= mix(0.45, 1.0, seam);
      diffuseColor.rgb = c;
    `,
    roughness: `roughnessFactor = 0.5 + 0.25 * grain;`,
  };
  return standard({ color: '#5a3820', roughness: 0.55 }, p);
}

/**
 * Bark with vertical fissures. Each vertex carries its tree's start time and
 * full height, so every trunk grows upward from the ground on its own clock.
 */
export function barkMaterial() {
  const p: Patch = {
    vHead: 'attribute float aStart; attribute float aTop; varying float vReveal; varying float vTop;',
    vertex: `vReveal = aTop * easeOutCubic(prog(aStart, 3.5)) * 1.08 - 0.02; vTop = aTop;`,
    fHead: 'varying float vReveal; varying float vTop;',
    discard: `if (vWPos.y > vReveal) discard;`,
    fragment: /* glsl */ `
      float a = atan(vOPos.z, vOPos.x);
      float fis = fbm(vec3(a * 2.5, vWPos.y * 1.4, vOPos.x * 0.5));
      float fine = fbm(vWPos * 14.0);
      vec3 c = diffuseColor.rgb * (0.6 + 0.6 * fis) * (0.85 + 0.25 * fine);
      c = mix(c, vec3(0.3, 0.34, 0.18), smoothstep(0.6, 0.8, fbm(vWPos * 2.5 + 7.0)) * 0.4); // green algae
      diffuseColor.rgb = c;
    `,
    emissive: `totalEmissiveRadiance += vec3(1.0, 0.8, 0.5) * smoothstep(0.3, 0.0, abs(vWPos.y - vReveal)) * 0.5 * step(vReveal, vTop);`,
  };
  return standard({ color: '#5b4c3d', roughness: 0.95 }, p);
}

/** Ground: bare soil that greens over as grass spreads (uGrass 0→1). */
export function groundMaterial(uGrass: U) {
  const p: Patch = {
    uniforms: { uGrass },
    fHead: 'uniform float uGrass;',
    fragment: /* glsl */ `
      float n = fbm(vWPos * 0.45);
      float n2 = fbm(vWPos * 2.7);
      float n3 = vnoise(vWPos * 11.0);
      vec3 soil = vec3(0.17, 0.11, 0.065) * (0.75 + 0.5 * n2) * (0.9 + 0.2 * n3);
      vec3 grass = mix(vec3(0.07, 0.13, 0.03), vec3(0.17, 0.24, 0.07), n) * (0.75 + 0.45 * n2) * (0.9 + 0.2 * n3);
      float cover = smoothstep(0.0, 0.18, uGrass * 1.35 - n * 0.55 - n2 * 0.25);
      diffuseColor.rgb = mix(soil, grass, cover);
    `,
    roughness: `roughnessFactor = 0.97;`,
  };
  return standard({ color: '#ffffff', roughness: 0.97 }, p);
}
