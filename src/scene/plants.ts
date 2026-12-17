import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { standard, type Patch } from '../shaders/patch';
import { rng } from '../timeline';

// ---------------------------------------------------------------------------
// Geometry builders. All plant parts are unit-sized with their base at the
// origin so instance matrices can place/scale them and shaders can grow them.
// ---------------------------------------------------------------------------

/** Tapered, slightly curved grass blade (height 1). */
export function grassBladeGeometry() {
  const seg = 3;
  const pos: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= seg; i++) {
    const v = i / seg;
    const w = 0.5 * (1 - v) ** 0.9;
    const z = v * v * 0.25;
    pos.push(-w, v, z, w, v, z);
  }
  for (let i = 0; i < seg; i++) {
    const a = i * 2;
    idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Curved leaf quad, base at origin, length along +y, facing +z. */
export function leafGeometry(curl = 0.18, fold = 0.12, sx = 2, sy = 3) {
  const g = new THREE.PlaneGeometry(0.5, 1, sx, sy);
  g.translate(0, 0.5, 0);
  const p = g.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    p.setZ(i, -curl * y * y + fold * Math.abs(x) * 2);
  }
  g.computeVertexNormals();
  return g;
}

/** Leaf-cluster card: a unit quad (base at origin) with a gentle bend. */
export function cardGeometry() {
  const g = new THREE.PlaneGeometry(1, 1, 1, 2);
  g.translate(0, 0.5, 0);
  const p = g.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) p.setZ(i, -0.18 * p.getY(i) ** 2);
  g.computeVertexNormals();
  return g;
}

/**
 * A clump of lavender stems with buds (height ~1). Vertex colours: grey-green
 * stems, violet buds. `aH` = normalised height used to grow it upward.
 */
export function lavenderGeometry(seed: number) {
  const r = rng(seed);
  const parts: THREE.BufferGeometry[] = [];
  const stemCol = new THREE.Color('#7f8f6a');
  const budCols = ['#8a6fd1', '#7b62c4', '#9a7fdc', '#7458b8'].map((c) => new THREE.Color(c));
  const stems = 6;
  for (let s = 0; s < stems; s++) {
    const lean = new THREE.Vector3((r() - 0.5) * 0.5, 1, (r() - 0.5) * 0.5).normalize();
    const h = 0.75 + r() * 0.3;
    const stem = new THREE.CylinderGeometry(0.006, 0.009, h, 4, 1, true);
    stem.translate(0, h / 2, 0);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), lean);
    stem.applyQuaternion(q);
    paint(stem, stemCol);
    parts.push(stem);
    // buds along the top 35%, in whorls
    const buds = 9;
    const budCol = budCols[Math.floor(r() * budCols.length)];
    for (let b = 0; b < buds; b++) {
      const v = 0.65 + (b / buds) * 0.35;
      const bud = new THREE.OctahedronGeometry(0.016 * (1.15 - 0.5 * (b / buds)), 0);
      bud.scale(1, 1.6, 1);
      const a = b * 2.4;
      const p = lean.clone().multiplyScalar(v * h);
      bud.translate(p.x + Math.cos(a) * 0.012, p.y, p.z + Math.sin(a) * 0.012);
      paint(bud, budCol.clone().multiplyScalar(0.85 + r() * 0.3));
      parts.push(bud);
    }
  }
  const g = mergeGeometries(parts.map((p) => (p.index ? p.toNonIndexed() : p)))!;
  // normalised height attribute
  const pos = g.getAttribute('position');
  const aH = new Float32Array(pos.count);
  for (let i = 0; i < pos.count; i++) aH[i] = Math.min(1, pos.getY(i) / 1.05);
  g.setAttribute('aH', new THREE.BufferAttribute(aH, 1));
  return g;
}

/**
 * Rose bloom from layered cupped petals (radius ~1). Each vertex knows its
 * petal hinge, hinge axis, opening order and closed angle so the shader can
 * open the flower petal by petal.
 */
export function roseGeometry(seed: number) {
  const r = rng(seed);
  const parts: THREE.BufferGeometry[] = [];
  const up = new THREE.Vector3(0, 1, 0);
  const layers = [
    { n: 4, ring: 0.08, len: 0.5, wid: 0.5, tilt: 0.12, close: 0.25, order: 0.85, shade: 0.6 },
    { n: 5, ring: 0.17, len: 0.62, wid: 0.6, tilt: 0.32, close: 0.45, order: 0.6, shade: 0.72 },
    { n: 6, ring: 0.28, len: 0.72, wid: 0.7, tilt: 0.6, close: 0.75, order: 0.3, shade: 0.86 },
    { n: 7, ring: 0.38, len: 0.78, wid: 0.74, tilt: 0.95, close: 1.1, order: 0.0, shade: 1.0 },
  ];
  // tight centre
  const core = new THREE.SphereGeometry(0.16, 6, 4);
  core.scale(1, 1.3, 1).translate(0, 0.16, 0);
  addPetalAttrs(core, new THREE.Vector3(), new THREE.Vector3(1, 0, 0), 1, 0, 0.5);
  parts.push(core);

  layers.forEach((L) => {
    const off = r() * Math.PI;
    for (let i = 0; i < L.n; i++) {
      const a = off + (i / L.n) * Math.PI * 2 + (r() - 0.5) * 0.3;
      const radial = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
      const petal = new THREE.PlaneGeometry(L.wid, L.len, 2, 2);
      petal.translate(0, L.len / 2, 0);
      const p = petal.getAttribute('position') as THREE.BufferAttribute;
      for (let k = 0; k < p.count; k++) {
        const x = p.getX(k);
        const y = p.getY(k) / L.len;
        // rounded petal outline + cup + rolled-back tip
        p.setX(k, x * Math.sin(Math.min(1, y * 1.15 + 0.12) * Math.PI) ** 0.6);
        p.setZ(k, (x / L.wid) ** 2 * 0.35 * L.wid - y * y * 0.08);
      }
      petal.computeVertexNormals();
      // orient: local +y tilts outward from vertical by L.tilt, local +z faces centre
      const m = new THREE.Matrix4().lookAt(new THREE.Vector3(), radial.clone().negate(), up);
      petal.applyMatrix4(m);
      const tiltAxis = new THREE.Vector3().crossVectors(radial, up).normalize();
      petal.applyMatrix4(new THREE.Matrix4().makeRotationAxis(tiltAxis, -L.tilt));
      const hinge = radial.clone().multiplyScalar(L.ring).setY(0.05);
      petal.translate(hinge.x, hinge.y, hinge.z);
      addPetalAttrs(petal, hinge, tiltAxis, L.order + (i / L.n) * 0.08, L.close, L.shade);
      parts.push(petal);
    }
  });
  return mergeGeometries(parts.map((p) => (p.index ? p.toNonIndexed() : p)))!;
}

function addPetalAttrs(g: THREE.BufferGeometry, hinge: THREE.Vector3, axis: THREE.Vector3, order: number, close: number, shade: number) {
  const n = g.getAttribute('position').count;
  const h = new Float32Array(n * 3);
  const ax = new Float32Array(n * 3);
  const o = new Float32Array(n * 2);
  const col = new Float32Array(n * 3);
  const pos = g.getAttribute('position');
  for (let i = 0; i < n; i++) {
    h.set([hinge.x, hinge.y, hinge.z], i * 3);
    ax.set([axis.x, axis.y, axis.z], i * 3);
    o.set([order, close], i * 2);
    // darker throat, light edges
    const d = Math.min(1, pos.getY(i) * 1.6 + 0.35);
    const s = shade * (0.7 + 0.3 * d);
    col.set([s, s, s], i * 3);
  }
  g.setAttribute('aHinge', new THREE.BufferAttribute(h, 3));
  g.setAttribute('aAxis', new THREE.BufferAttribute(ax, 3));
  g.setAttribute('aOrder', new THREE.BufferAttribute(o, 2));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
}

/** Simple radial flower head (daisy, zinnia, azalea, petunia) on an optional stem. */
export function flowerGeometry(opts: {
  petals: number;
  layers?: number;
  len: number;
  wid: number;
  cup: number;
  petalColor: string;
  centerColor: string;
  center: number;
  stem?: number;
}) {
  const parts: THREE.BufferGeometry[] = [];
  const pc = new THREE.Color(opts.petalColor);
  const cc = new THREE.Color(opts.centerColor);
  const top = opts.stem ?? 0;
  const layers = opts.layers ?? 1;
  for (let l = 0; l < layers; l++) {
    for (let i = 0; i < opts.petals; i++) {
      const a = (i / opts.petals) * Math.PI * 2 + l * 0.35;
      const len = opts.len * (1 - l * 0.22);
      const petal = new THREE.PlaneGeometry(opts.wid, len, 1, 1);
      petal.translate(0, len / 2, 0);
      const p = petal.getAttribute('position') as THREE.BufferAttribute;
      for (let k = 0; k < p.count; k++) {
        const y = p.getY(k) / len;
        p.setX(k, p.getX(k) * Math.sin(Math.min(1, y + 0.2) * Math.PI) ** 0.5);
      }
      petal.rotateX(-Math.PI / 2 + opts.cup + l * 0.3); // lie outwards, cupped up
      petal.rotateY(a);
      petal.translate(0, top + l * 0.004, 0);
      paint(petal, pc.clone().multiplyScalar(1 - l * 0.12));
      parts.push(petal.index ? petal.toNonIndexed() : petal);
    }
  }
  const disc = new THREE.SphereGeometry(opts.center, 6, 2, 0, Math.PI * 2, 0, Math.PI / 2);
  disc.scale(1, 0.5, 1).translate(0, top, 0);
  paint(disc, cc);
  parts.push(disc.index ? disc.toNonIndexed() : disc);
  if (opts.stem) {
    const stem = new THREE.CylinderGeometry(0.004, 0.005, opts.stem, 3, 1, true);
    stem.translate(0, opts.stem / 2, 0);
    paint(stem, new THREE.Color('#4f6b33'));
    parts.push(stem.index ? stem.toNonIndexed() : stem);
  }
  const g = mergeGeometries(parts)!;
  g.computeVertexNormals();
  return g;
}

export function paint(g: THREE.BufferGeometry, c: THREE.Color) {
  const n = g.getAttribute('position').count;
  const a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}

// ---------------------------------------------------------------------------
// Plant materials: per-instance `aStart` drives growth from 0 → full size.
// ---------------------------------------------------------------------------

const WIND = /* glsl */ `
  vec3 ip_ = vec3(instanceMatrix[3]);
  float wind_ = sin(uWall * 1.6 + ip_.x * 0.6 + ip_.z * 0.45) * 0.55
              + sin(uWall * 2.7 + ip_.x * 1.7 - ip_.z * 0.9) * 0.25
              + (vnoise(vec3(ip_.xz * 0.35 + uWall * 0.5, 0.0)) - 0.5) * 0.9;
`;

/** Grass: grows up, sways in the wind, darker at the base. */
export function grassMaterial() {
  const p: Patch = {
    vHead: 'attribute float aStart; varying float vG; varying float vH;',
    vertex: /* glsl */ `
      vG = prog(aStart, 1.6);
      vH = position.y;
      transformed.y *= easeOutCubic(vG);
      ${WIND}
      transformed.x += wind_ * vH * vH * 0.22;
      transformed.z += wind_ * vH * vH * 0.12;
    `,
    fHead: 'varying float vG; varying float vH;',
    discard: 'if (vG <= 0.0) discard;',
    fragment: 'diffuseColor.rgb *= mix(0.35, 1.15, vH);',
    emissive: 'totalEmissiveRadiance += diffuseColor.rgb * 0.08 * vH;', // light through blades
  };
  return standard({ color: '#ffffff', roughness: 0.75, side: THREE.DoubleSide }, p);
}

/** Leaves (trees, bushes, wreath): pop out on their stalk, flutter lightly. */
export function leafMaterial(tex: THREE.Texture, flutter = 0.03) {
  const p: Patch = {
    vHead: 'attribute float aStart; varying float vG;',
    vertex: /* glsl */ `
      vG = prog(aStart, 1.3);
      transformed *= easeOutBack(vG);
      ${WIND}
      transformed.z += sin(uWall * 3.1 + ip_.x * 4.0 + ip_.y * 3.0) * ${flutter.toFixed(3)} * position.y * (0.5 + wind_);
    `,
    fHead: 'varying float vG;',
    discard: 'if (vG <= 0.0) discard;',
    emissive: 'totalEmissiveRadiance += diffuseColor.rgb * 0.07;',
  };
  return standard(
    { map: tex, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.65, color: '#ffffff' },
    p,
  );
}

/** Lavender: stems shoot up, buds appear as the growth front passes. */
export function lavenderMaterial() {
  const p: Patch = {
    vHead: 'attribute float aStart; attribute float aH; varying float vG; varying float vHgt;',
    vertex: /* glsl */ `
      vG = prog(aStart, 2.4);
      vHgt = aH;
      transformed.y *= mix(0.12, 1.0, easeOutCubic(vG));
      ${WIND}
      transformed.x += wind_ * aH * aH * 0.035;
      transformed.z += wind_ * aH * aH * 0.02;
    `,
    fHead: 'varying float vG; varying float vHgt;',
    discard: 'if (vG <= 0.0 || vHgt > vG * 1.06 + 0.02) discard;',
    emissive: 'totalEmissiveRadiance += vec3(0.6, 0.45, 1.0) * smoothstep(0.08, 0.0, abs(vHgt - vG)) * 0.6 * (1.0 - step(1.0, vG));',
  };
  return standard({ vertexColors: true, roughness: 0.8 }, p);
}

const ROSE_OPEN = /* glsl */ `
  float rg_ = prog(aStart, 3.2);
  float open_ = smoothstep(aOrder.x * 0.55, aOrder.x * 0.55 + 0.45, rg_);
  float ang_ = (1.0 - open_) * aOrder.y;
  float sc_ = easeOutBack(smoothstep(0.0, 0.3, rg_));
`;
const ROT = 'vec3 rotA(vec3 v, vec3 k, float a){ return v * cos(a) + cross(k, v) * sin(a) + k * dot(k, v) * (1.0 - cos(a)); }';

/** Roses: bud swells, then petals unfurl from the outside in. */
export function roseMaterial() {
  const p: Patch = {
    vHead: `attribute float aStart; attribute vec3 aHinge; attribute vec3 aAxis; attribute vec2 aOrder; varying float vG; ${ROT}`,
    normal: `${ROSE_OPEN} objectNormal = rotA(objectNormal, normalize(aAxis), ang_);`,
    vertex: /* glsl */ `
      ${ROSE_OPEN.replace(/_\b/g, 'V')}
      vG = rgV;
      transformed = (rotA(transformed - aHinge, normalize(aAxis), angV) + aHinge) * scV;
    `,
    fHead: 'varying float vG;',
    discard: 'if (vG <= 0.0) discard;',
    emissive: 'totalEmissiveRadiance += diffuseColor.rgb * 0.1;', // petals glow a bit in sun
  };
  return standard({ vertexColors: true, roughness: 0.55, side: THREE.DoubleSide }, p);
}

/** Small flowers: pop up with a little overshoot. */
export function flowerMaterial() {
  const p: Patch = {
    vHead: 'attribute float aStart; varying float vG;',
    vertex: /* glsl */ `
      vG = prog(aStart, 1.4);
      transformed *= easeOutBack(vG);
      ${WIND}
      transformed.x += wind_ * position.y * 0.05;
    `,
    fHead: 'varying float vG;',
    discard: 'if (vG <= 0.0) discard;',
    emissive: 'totalEmissiveRadiance += diffuseColor.rgb * 0.08;',
  };
  return standard({ vertexColors: true, roughness: 0.6, side: THREE.DoubleSide }, p);
}

/** Merged blob meshes (bush cores, canopy cores) that grow from their base. */
export function blobMaterial(color: string) {
  const p: Patch = {
    vHead: 'attribute float aStart; attribute vec3 aCenter; varying float vG;',
    vertex: /* glsl */ `
      vG = prog(aStart, 1.6);
      transformed = aCenter + (transformed - aCenter) * easeOutCubic(vG);
    `,
    fHead: 'varying float vG;',
    discard: 'if (vG <= 0.0) discard;',
    fragment: 'diffuseColor.rgb *= 0.6 + 0.6 * fbm(vWPos * 9.0);',
  };
  return standard({ color, roughness: 0.9 }, p);
}

// ---------------------------------------------------------------------------
// Instancing helpers
// ---------------------------------------------------------------------------

export interface Inst {
  matrix: THREE.Matrix4;
  start: number;
  color: THREE.Color;
}

/** Build an InstancedMesh with per-instance colour and `aStart`. */
export function instanced(geo: THREE.BufferGeometry, mat: { mat: THREE.Material; depth: THREE.Material }, list: Inst[], cast = true) {
  const g = geo.clone();
  const mesh = new THREE.InstancedMesh(g, mat.mat, list.length);
  const starts = new Float32Array(list.length);
  list.forEach((it, i) => {
    mesh.setMatrixAt(i, it.matrix);
    mesh.setColorAt(i, it.color);
    starts[i] = it.start;
  });
  g.setAttribute('aStart', new THREE.InstancedBufferAttribute(starts, 1));
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.castShadow = cast;
  mesh.receiveShadow = true;
  mesh.customDepthMaterial = mat.depth;
  mesh.frustumCulled = false;
  return mesh;
}

/** HSL colour specified in sRGB terms (what a designer would pick). */
export const hsl = (h: number, s: number, l: number) => new THREE.Color().setHSL(((h % 1) + 1) % 1, s, l, THREE.SRGBColorSpace);

export const Z = new THREE.Vector3(0, 0, 1);
export const Y = new THREE.Vector3(0, 1, 0);

/**
 * Matrix that places a unit part at `pos` with its `axis` (Z for leaves, Y for
 * flower heads) along `normal`, rolled about that axis and scaled.
 */
export function orient(pos: THREE.Vector3, normal: THREE.Vector3, roll: number, scale: number | THREE.Vector3, axis = Z) {
  const q = new THREE.Quaternion().setFromUnitVectors(axis, normal.clone().normalize());
  q.multiply(new THREE.Quaternion().setFromAxisAngle(axis, roll));
  const s = typeof scale === 'number' ? new THREE.Vector3(scale, scale, scale) : scale;
  return new THREE.Matrix4().compose(pos, q, s);
}

/** Matrix for an upright part at `pos` with yaw, slight lean and scale. */
export function upright(pos: THREE.Vector3, yaw: number, scale: number | THREE.Vector3, lean = 0, leanDir = 0) {
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0));
  if (lean) q.premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(Math.cos(leanDir), 0, Math.sin(leanDir)), lean));
  const s = typeof scale === 'number' ? new THREE.Vector3(scale, scale, scale) : scale;
  return new THREE.Matrix4().compose(pos, q, s);
}

/** Rigid parts (fence pickets, posts) that rise out of the ground with overshoot. */
export function growMaterial(params: THREE.MeshStandardMaterialParameters) {
  const p: Patch = {
    vHead: 'attribute float aStart; varying float vG;',
    vertex: /* glsl */ `
      vG = prog(aStart, 0.9);
      transformed.y *= easeOutBack(vG);
    `,
    fHead: 'varying float vG;',
    discard: 'if (vG <= 0.0) discard;',
    fragment: 'diffuseColor.rgb *= 0.93 + 0.1 * fbm(vWPos * 6.0);',
    emissive: 'totalEmissiveRadiance += vec3(1.0, 0.85, 0.6) * (1.0 - vG) * 0.5;',
  };
  return standard(params, p);
}
