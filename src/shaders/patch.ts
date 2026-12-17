import * as THREE from 'three';
import { uTime, uWall } from '../timeline';

/**
 * Small GLSL library shared by every patched material: hashing, value noise,
 * fbm and easing. Injected into both vertex and fragment shaders.
 */
export const GLSL_COMMON = /* glsl */ `
uniform float uTime;
uniform float uWall;
varying vec3 vWPos;   // world position
varying vec3 vOPos;   // object-space position (before instancing)
varying vec3 vWNrm;   // world normal (approx., colour pass only)

float hash11(float p){ p = fract(p * .1031); p *= p + 33.33; p *= p + p; return fract(p); }
float hash13(vec3 p3){ p3 = fract(p3 * .1031); p3 += dot(p3, p3.zyx + 31.32); return fract((p3.x + p3.y) * p3.z); }
float vnoise(vec3 p){
  vec3 i = floor(p); vec3 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash13(i), hash13(i + vec3(1,0,0)), f.x),
                 mix(hash13(i + vec3(0,1,0)), hash13(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(hash13(i + vec3(0,0,1)), hash13(i + vec3(1,0,1)), f.x),
                 mix(hash13(i + vec3(0,1,1)), hash13(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float fbm(vec3 p){ float a = .5, s = 0.; for (int i = 0; i < 3; i++){ s += a * vnoise(p); p *= 2.03; a *= .5; } return s * 1.14; }
float easeOutCubic(float x){ return 1.0 - pow(1.0 - x, 3.0); }
float easeOutBack(float x){ float c1 = 1.70158; float c3 = c1 + 1.0; return 1.0 + c3 * pow(x - 1.0, 3.0) + c1 * pow(x - 1.0, 2.0); }
float prog(float start, float dur){ return clamp((uTime - start) / dur, 0.0, 1.0); }
`;

export interface Patch {
  /** extra uniforms (objects are shared by reference, so animate `.value`) */
  uniforms?: Record<string, THREE.IUniform>;
  /** declarations for the vertex shader (attributes, varyings, functions) */
  vHead?: string;
  /** runs right after <begin_vertex>: modify `transformed` (object space) */
  vertex?: string;
  /** colour pass only, after <beginnormal_vertex>: modify `objectNormal` */
  normal?: string;
  /** declarations for the fragment shader */
  fHead?: string;
  /** runs at the top of main() in colour AND depth passes; may `discard` */
  discard?: string;
  /** after <color_fragment>: modify `diffuseColor` */
  fragment?: string;
  /** after <roughnessmap_fragment>: modify `roughnessFactor` */
  roughness?: string;
  /** after <emissivemap_fragment>: modify `totalEmissiveRadiance` */
  emissive?: string;
  /** at the very end of main() (debug overrides of gl_FragColor) */
  end?: string;
}

let cacheId = 0;

/** Patch a built-in material (standard or depth) with custom GLSL snippets. */
export function patchMaterial<T extends THREE.Material>(mat: T, p: Patch, isDepth = false): T {
  const key = `patch-${cacheId++}`;
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uTime, uWall }, p.uniforms ?? {});
    let vs = sh.vertexShader
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>\nvOPos = position;\n${p.vertex ?? ''}\n`,
      )
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        {
          vec4 wp_ = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
            wp_ = instanceMatrix * wp_;
          #endif
          vWPos = (modelMatrix * wp_).xyz;
        }`,
      );
    if (!isDepth) {
      vs = vs.replace(
        '#include <beginnormal_vertex>',
        `#include <beginnormal_vertex>\n${p.normal ?? ''}\n
        {
          vec3 n_ = objectNormal;
          #ifdef USE_INSTANCING
            n_ = mat3(instanceMatrix) * n_;
          #endif
          vWNrm = normalize(mat3(modelMatrix) * n_);
        }`,
      );
    }
    sh.vertexShader = `${GLSL_COMMON}\n${p.vHead ?? ''}\n${vs}`;

    let fs = sh.fragmentShader.replace(
      '#include <clipping_planes_fragment>',
      `#include <clipping_planes_fragment>\n${p.discard ?? ''}\n`,
    );
    if (!isDepth) {
      fs = fs
        .replace('#include <color_fragment>', `#include <color_fragment>\n${p.fragment ?? ''}\n`)
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${p.roughness ?? ''}\n`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${p.emissive ?? ''}\n`)
        .replace('#include <dithering_fragment>', `#include <dithering_fragment>\n${p.end ?? ''}\n`);
    }
    sh.fragmentShader = `${GLSL_COMMON}\n${p.fHead ?? ''}\n${fs}`;
  };
  mat.customProgramCacheKey = () => key;
  return mat;
}

/** A depth material for shadow casting that runs the same vertex/discard code. */
export function depthMaterial(p: Patch, opts: { alphaMap?: THREE.Texture; alphaTest?: number } = {}) {
  const m = new THREE.MeshDepthMaterial({
    depthPacking: THREE.RGBADepthPacking,
    map: opts.alphaMap ?? null,
    alphaTest: opts.alphaTest ?? 0,
    side: THREE.DoubleSide,
  });
  return patchMaterial(m, { ...p, fragment: undefined, roughness: undefined, emissive: undefined, normal: undefined }, true);
}

/** Make a patched MeshStandardMaterial and attach a matching depth material to the mesh. */
export function standard(
  params: THREE.MeshStandardMaterialParameters,
  p: Patch,
): { mat: THREE.MeshStandardMaterial; depth: THREE.MeshDepthMaterial } {
  const mat = patchMaterial(new THREE.MeshStandardMaterial(params), p);
  const depth = depthMaterial(p, { alphaMap: params.alphaMap ?? params.map ?? undefined, alphaTest: params.alphaTest });
  return { mat, depth };
}

/** Configure a mesh for shadows with a custom depth material. */
export function shadowed<M extends THREE.Mesh>(mesh: M, depth?: THREE.Material, cast = true, receive = true): M {
  mesh.castShadow = cast;
  mesh.receiveShadow = receive;
  if (depth) mesh.customDepthMaterial = depth;
  return mesh;
}

/** GLSL: organic dither dissolve. `r` in [0,1] = revealed fraction. */
export const DISSOLVE = (r: string) => /* glsl */ `
  {
    float n_ = vnoise(vWPos * 7.0) * 0.65 + hash13(floor(vWPos * 90.0)) * 0.35;
    if (n_ > ${r} * 1.08 - 0.02) discard;
  }
`;
