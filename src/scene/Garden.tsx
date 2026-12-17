import * as THREE from 'three';
import { lerp, rng, smooth, stage } from '../timeline';
import type { WordSurface } from '../words/types';
import { solid, type Built } from './drivers';
import { Foliage, type LeafKind } from './foliage';
import { groundMaterial, revealMaterial, u } from './materials';
import { onStone, pathDistance } from './Path';
import {
  flowerGeometry, flowerMaterial, grassBladeGeometry, grassMaterial, growMaterial, hsl, instanced,
  lavenderGeometry, lavenderMaterial, paint, upright, type Inst,
} from './plants';

/*
  Garden layout (camera looks up -z from z ≈ 15):
    left  (x < 0): white picket fence at x = -5, big pink rose bushes, the
                    yellow/peach roses and daisies in the foreground.
    right (x > 0): a deep bank of tall lavender, magenta/pink azaleas in front,
                    golden-yellow flowers and orange-red zinnias at the front.
*/

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const inCottage = (x: number, z: number) => Math.abs(x) < 4.7 && z < 3.4 || (Math.abs(x) < 1.95 && z < 4.95);

interface BushDef {
  c: THREE.Vector3;
  r: THREE.Vector3;
  roses?: string[];
  azalea?: string[];
  blooms?: number;
  /** leaf-card density per m² of bush surface */
  leaves?: number;
  kind?: LeafKind;
}

export function buildGarden(): Built {
  const root = new THREE.Group();
  root.name = 'garden';
  const surfaces: WordSurface[] = [];
  const rand = rng(31);
  const S = {
    ground: stage('ground'), fence: stage('fence'), bushes: stage('bushes'),
    lavender: stage('lavender'), roses: stage('roses'), flowers: stage('flowers'),
  };

  // ---- ground ---------------------------------------------------------------
  const uGrass = u(0);
  const gm = groundMaterial(uGrass);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(160, 160).rotateX(-Math.PI / 2), gm.mat);
  ground.receiveShadow = true;

  // grass/moss words on the ground, mostly near the path
  const wordGround = new THREE.PlaneGeometry(13, 13, 1, 1).rotateX(-Math.PI / 2).translate(0, 0.004, 9.6);
  surfaces.push({
    element: 'grass', geometry: wordGround, weight: 1,
    time: (p) => S.ground.start + 1.2 + ((15.8 - p.z) / 12) * 5 + rand() * 1.2,
    color: (p) => (pathDistance(p.x, p.z) < 0.8 ? hsl(0.24, 0.42, 0.3) : hsl(0.23, 0.45, 0.38)),
    reject: (p) => inCottage(p.x, p.z) || onStone(p.x, p.z, 0.02) || (pathDistance(p.x, p.z) > 1.4 && rand() > 0.3),
  });

  // ---- grass blades ---------------------------------------------------------
  const blades: Inst[] = [];
  const addBlade = (x: number, z: number, short: boolean) => {
    const h = short ? 0.03 + rand() * 0.05 : 0.07 + rand() * 0.12;
    const w = short ? 0.02 + rand() * 0.012 : 0.016 + rand() * 0.012;
    blades.push({
      matrix: upright(V(x, 0, z), rand() * Math.PI * 2, V(w, h, w), rand() * 0.35, rand() * 6.28),
      start: S.ground.start + 0.3 + ((15.8 - z) / 15) * 4.5 + rand() * 1.2,
      color: short ? hsl(0.22 + rand() * 0.05, 0.5, 0.2 + rand() * 0.1) : hsl(0.2 + rand() * 0.07, 0.45 + rand() * 0.15, 0.27 + rand() * 0.16),
    });
  };
  // dense band along the path (moss in the gaps between stones)
  for (let i = 0; i < 26000; i++) {
    const x = -2.2 + rand() * 4.6;
    const z = 4.6 + rand() * 11.5;
    const d = pathDistance(x, z);
    if (d > 1.7 || inCottage(x, z) || onStone(x, z, -0.02)) continue;
    addBlade(x, z, d < 0.72);
  }
  // sparser lawn everywhere else in view
  for (let i = 0; i < 9000; i++) {
    const x = -7 + rand() * 14;
    const z = 3 + rand() * 14;
    if (inCottage(x, z) || pathDistance(x, z) < 1.7) continue;
    addBlade(x, z, false);
  }
  const gmat = grassMaterial();
  root.add(instanced(grassBladeGeometry(), gmat, blades, false));

  // ---- picket fence (left) ----------------------------------------------------
  // A polyline from the cottage corner, angling out to run beside the path
  // towards the camera. Pickets are placed one by one from the camera end.
  const FENCE = [V(-4.75, 0, 4.5), V(-2.35, 0, 9.8), V(-2.35, 0, 16.8)];
  const SP = 0.14;
  const segs = FENCE.slice(1).map((B, i) => {
    const A = FENCE[i];
    const len = A.distanceTo(B);
    const d = B.clone().sub(A).normalize();
    const n = V(d.z, 0, -d.x); // faces the path (+x side)
    return { A, B, len, d, n };
  });
  const fenceLen = segs.reduce((sum, sg) => sum + sg.len, 0);
  // distance from the camera end of the fence -> start time
  const fenceStart = (fromCam: number) => S.fence.start + (fromCam / fenceLen) * (S.fence.end - S.fence.start - 1.2);
  const pick = new THREE.Shape();
  pick.moveTo(-0.0375, 0);
  pick.lineTo(0.0375, 0);
  pick.lineTo(0.0375, 0.94);
  pick.lineTo(0, 1.0);
  pick.lineTo(-0.0375, 0.94);
  pick.lineTo(-0.0375, 0);
  const picketGeo = paint(new THREE.ExtrudeGeometry(pick, { depth: 0.022, bevelEnabled: false }).rotateY(Math.PI / 2), new THREE.Color('#fff'));
  const pickets: Inst[] = [];
  const posts: Inst[] = [];
  let along = 0;
  segs.forEach((sg) => {
    const yaw = Math.atan2(sg.d.x, sg.d.z);
    const n = Math.floor(sg.len / SP);
    for (let i = 0; i < n; i++) {
      const pos = sg.A.clone().addScaledVector(sg.d, i * SP + SP / 2);
      pickets.push({
        matrix: upright(pos, yaw, V(1, 1 + (rand() - 0.5) * 0.03, 1), (rand() - 0.5) * 0.03, yaw),
        start: fenceStart(fenceLen - (along + i * SP)),
        color: new THREE.Color('#f3f1ea').multiplyScalar(0.95 + rand() * 0.06),
      });
    }
    for (let x = 0; x <= sg.len; x += 2.0) {
      const pos = sg.A.clone().addScaledVector(sg.d, x).addScaledVector(sg.n, -0.07);
      posts.push({ matrix: upright(pos, yaw, V(0.09, 1.08, 0.09)), start: fenceStart(fenceLen - (along + x)), color: new THREE.Color('#eeece4') });
    }
    along += sg.len;
  });
  const paintMat = growMaterial({ vertexColors: true, roughness: 0.55 });
  root.add(instanced(picketGeo, paintMat, pickets));
  root.add(instanced(paint(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), new THREE.Color('#fff')), paintMat, posts));
  const uRail = u(0);
  const railMat = revealMaterial({ color: '#ecebe3', roughness: 0.6 }, uRail, 0.06);
  along = 0;
  segs.forEach((sg) => {
    const basis = new THREE.Matrix4().makeBasis(sg.n, V(0, 1, 0), sg.d); // right-handed: n × up = d
    for (const y of [0.28, 0.74]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.085, sg.len), railMat.mat);
      rail.quaternion.setFromRotationMatrix(basis);
      rail.position.copy(sg.A.clone().lerp(sg.B, 0.5).addScaledVector(sg.n, -0.04)).setY(y);
      rail.castShadow = rail.receiveShadow = true;
      rail.customDepthMaterial = railMat.depth;
      root.add(rail);
    }
    // word surface: the path-facing side of the pickets
    const face = new THREE.PlaneGeometry(sg.len, 1).applyMatrix4(new THREE.Matrix4().makeBasis(sg.d, V(0, 1, 0), sg.n));
    const mid = sg.A.clone().lerp(sg.B, 0.5).addScaledVector(sg.n, 0.024);
    face.translate(mid.x, 0.5, mid.z);
    const off = along;
    surfaces.push({
      element: 'walls', geometry: face, weight: sg.len * 0.55, color: solid('#efede6'),
      time: (p) => fenceStart(fenceLen - (off + p.clone().sub(sg.A).dot(sg.d))) + 1.1 + rand() * 0.8,
      reject: (p) => {
        const f = (p.clone().sub(sg.A).dot(sg.d) % SP) - SP / 2;
        return Math.abs(f) > 0.03 || p.y > 0.93;
      },
    });
    along += sg.len;
  });

  // ---- bushes -------------------------------------------------------------------
  const pinks = ['#e88aa6', '#f2a7bd', '#d96a8f', '#f5b8c8', '#ea7d9d'];
  const yellows = ['#f5c542', '#f2b631', '#f7d36b'];
  const peaches = ['#f6b38e', '#f4a582', '#f8c6a4', '#f3b79a'];
  const magentas = ['#c2287a', '#d23c8c', '#b81f6e'];
  const softPinks = ['#e85a9a', '#ef7fb0', '#e46aa2'];
  const bushes: BushDef[] = [
    // big pink rose bushes behind the fence, spilling over it
    { c: V(-3.55, 0.9, 11.4), r: V(1.0, 0.95, 1.05), roses: pinks, blooms: 80, kind: 'rose' },
    { c: V(-3.75, 0.95, 9.4), r: V(1.1, 1.0, 1.0), roses: pinks, blooms: 90, kind: 'rose' },
    { c: V(-4.6, 0.95, 7.6), r: V(1.1, 1.0, 1.05), roses: pinks, blooms: 80, kind: 'rose' },
    { c: V(-3.4, 0.85, 13.6), r: V(0.95, 0.85, 1.0), roses: pinks, blooms: 60, kind: 'rose' },
    // a smaller pink rose in front of the angled fence
    { c: V(-1.75, 0.55, 7.1), r: V(0.7, 0.58, 0.62), roses: pinks, blooms: 34, kind: 'rose' },
    // yellow & peach roses in the left foreground, in front of the fence
    { c: V(-1.55, 0.45, 12.3), r: V(0.6, 0.48, 0.55), roses: yellows, blooms: 34, kind: 'rose' },
    { c: V(-1.5, 0.42, 14.2), r: V(0.55, 0.45, 0.5), roses: peaches, blooms: 30, kind: 'rose' },
    { c: V(-1.65, 0.36, 15.9), r: V(0.5, 0.4, 0.45), roses: [...peaches, ...yellows], blooms: 18, kind: 'rose' },
    // azaleas on the right, in front of the lavender
    { c: V(1.8, 0.5, 11.4), r: V(0.8, 0.52, 0.7), azalea: magentas, blooms: 380 },
    { c: V(2.95, 0.55, 12.75), r: V(0.78, 0.55, 0.65), azalea: softPinks, blooms: 360 },
    { c: V(1.55, 0.38, 9.85), r: V(0.55, 0.4, 0.5), azalea: magentas, blooms: 180 },
    { c: V(3.55, 0.55, 10.9), r: V(0.75, 0.55, 0.6), azalea: [...softPinks, ...magentas], blooms: 300 },
    // green shrub by the right corner of the cottage
    { c: V(3.3, 0.55, 3.75), r: V(1.0, 0.6, 0.45), kind: 'fine' },
    { c: V(-2.6, 0.45, 3.95), r: V(0.6, 0.45, 0.35), kind: 'fine' },
  ];
  // hedges beyond the fence and on the right boundary
  for (let z = 3.5; z < 17; z += 2.1) bushes.push({ c: V(-6.3, 1.0, z), r: V(1.1, 1.25, 1.35), kind: 'fine', leaves: 38 });
  for (let z = 2.5; z < 17; z += 2.1) bushes.push({ c: V(6.6, 1.0, z), r: V(1.1, 1.2, 1.35), kind: 'fine', leaves: 38 });

  const fol = new Foliage(rand);
  bushes.forEach((b, i) => {
    const t0 = S.bushes.start + (i / bushes.length) * (S.bushes.end - S.bushes.start - 2.5) + rand() * 0.4;
    const geo = fol.blob(b.c, b.r, t0, V(b.c.x, 0, b.c.z));
    const area = 4 * Math.PI * ((b.r.x * b.r.y + b.r.y * b.r.z + b.r.x * b.r.z) / 3);
    const kind = b.kind ?? 'fine';
    const rose = kind === 'rose';
    fol.leavesOn(geo, {
      count: Math.floor(area * (b.leaves ?? (rose ? 55 : 50))),
      size: rose ? [0.22, 0.32] : [0.28, 0.42],
      hue: rose ? [0.25, 0.31] : [0.22, 0.3],
      sat: [0.3, 0.5],
      light: rose ? [0.2, 0.32] : [0.22, 0.36],
      out: 0.03,
      start: (p) => t0 + 0.6 + (p.y / (b.c.y + b.r.y)) * 1.4 + rand() * 0.8,
      kind,
    });
    if (b.roses) {
      fol.bloomsOn(geo, 'rose', {
        count: b.blooms!, size: [0.05, 0.068], colors: b.roses.map((c) => new THREE.Color(c)),
        start: () => S.roses.start + rand() * (S.roses.end - S.roses.start - 3.4), facing: 0.7,
      });
    }
    if (b.azalea) {
      fol.bloomsOn(geo, 'azalea', {
        count: b.blooms!, size: [0.85, 1.2], colors: b.azalea.map((c) => new THREE.Color(c)),
        start: () => S.flowers.start + 0.3 + rand() * (S.flowers.end - S.flowers.start - 1.8), facing: 0.6,
      });
    }
  });
  fol.build(root, surfaces, { leaves: 'trees', leafWeight: 0.1, roseWeight: 1, azaleaWeight: 0.4 });

  // ---- lavender bank (right) -------------------------------------------------------
  const lav: Inst[][] = [[], [], [], []];
  const avoid = bushes.filter((b) => b.azalea || b.c.x > 3 && b.c.z < 4.5);
  const lavBase: Inst[] = [];
  for (let gx = 1.1; gx < 5.6; gx += 0.26) {
    for (let gz = 4.2; gz < 10.9; gz += 0.26) {
      const x = gx + (rand() - 0.5) * 0.2;
      const z = gz + (rand() - 0.5) * 0.2;
      if (pathDistance(x, z) < 0.95 || inCottage(x, z)) continue;
      if (avoid.some((b) => Math.hypot(b.c.x - x, b.c.z - z) < Math.max(b.r.x, b.r.z) * 0.95)) continue;
      const back = smooth(10.5, 4.5, z); // taller towards the cottage
      const s = 0.95 + rand() * 0.25 + back * 0.2;
      const start = S.lavender.start + ((x - 1.1) / 4.5) * 2.6 + (1 - (z - 4.2) / 6.7) * 1.5 + rand() * 0.8;
      lav[Math.floor(rand() * 4)].push({
        matrix: upright(V(x, 0, z), rand() * 6.28, V(s * 1.1, s, s * 1.1), rand() * 0.06, rand() * 6.28),
        start,
        color: new THREE.Color(1, 1, 1).multiplyScalar(0.9 + rand() * 0.2),
      });
      // silvery grey-green leaves at the foot of each clump
      for (let k = 0; k < 7; k++) {
        const a = rand() * 6.28;
        const h = 0.22 + rand() * 0.16;
        lavBase.push({
          matrix: upright(V(x + Math.cos(a) * 0.08, 0, z + Math.sin(a) * 0.08), a, V(0.035, h, 0.035), 0.3 + rand() * 0.4, a),
          start: start - 0.4 + rand() * 0.6,
          color: hsl(0.24 + rand() * 0.04, 0.18 + rand() * 0.1, 0.42 + rand() * 0.12),
        });
      }
    }
  }
  root.add(instanced(grassBladeGeometry(), gmat, lavBase, false));
  const lm = lavenderMaterial();
  lav.forEach((list, k) => {
    const g = lavenderGeometry(100 + k);
    root.add(instanced(g, lm, list));
    surfaces.push({
      element: 'lavender', geometry: g, weight: list.length, instances: list,
      time: (_p, _s, i) => i!.start + 2.3 + rand() * 1.2,
      color: (p, _n, i) => {
        const base = new THREE.Vector3().setFromMatrixPosition(i!.matrix).y;
        const sc = new THREE.Vector3().setFromMatrixScale(i!.matrix).y;
        return (p.y - base) / sc > 0.62 ? hsl(0.71 + rand() * 0.03, 0.5, 0.6) : hsl(0.22, 0.18, 0.52);
      },
    });
  });

  // ---- flowers: daisies, yellow flowers, zinnias ------------------------------
  const flowerBed = (
    n: number,
    area: (r: () => number) => [number, number],
    geo: THREE.BufferGeometry,
    colorFn: () => THREE.Color,
    size: [number, number],
    startOff: number,
    wordColor?: THREE.Color,
  ) => {
    const list: Inst[] = [];
    let guard = 0;
    while (list.length < n && guard++ < n * 20) {
      const [x, z] = area(rand);
      if (pathDistance(x, z) < 0.8 || inCottage(x, z)) continue;
      const s = size[0] + rand() * (size[1] - size[0]);
      list.push({
        matrix: upright(V(x, 0, z), rand() * 6.28, s, 0.05 + rand() * 0.2, Math.PI / 2 + (rand() - 0.5) * 1.5),
        start: S.flowers.start + startOff + rand() * 3.5,
        color: colorFn(),
      });
    }
    root.add(instanced(geo, flowerMaterial(), list, true));
    surfaces.push({
      element: 'flowers', geometry: geo, weight: list.length, instances: list,
      time: (_p, _s, i) => i!.start + 1.3 + rand() * 1.2, color: (_p, _n, i) => wordColor ?? i!.color!,
      reject: (_p, nn) => nn.y < 0.35,
    });
  };
  const daisy = flowerGeometry({ petals: 16, len: 0.034, wid: 0.011, cup: 0.12, petalColor: '#ffffff', centerColor: '#f0b428', center: 0.011, stem: 0.42 });
  const yellow = flowerGeometry({ petals: 11, len: 0.042, wid: 0.017, cup: 0.05, petalColor: '#f6c431', centerColor: '#4a2c10', center: 0.013, stem: 0.5 });
  const zinnia = flowerGeometry({ petals: 14, layers: 3, len: 0.045, wid: 0.019, cup: 0.18, petalColor: '#ffffff', centerColor: '#e3b02a', center: 0.01, stem: 0.5 });
  // daisies in the left foreground and along the path edge
  flowerBed(300, (r) => [lerp(-2.25, -0.8, r()), lerp(9.6, 16.4, r())], daisy, () => new THREE.Color(1, 1, 1).multiplyScalar(0.92 + rand() * 0.08), [0.85, 1.25], 0);
  flowerBed(60, (r) => [lerp(0.9, 2.4, r()), lerp(6.0, 9.0, r())], daisy, () => new THREE.Color(1, 1, 1), [0.9, 1.2], 0.5);
  // golden yellow flowers on the right
  const yPatch = [[1.2, 12.9], [2.5, 13.9], [4.2, 12.4], [1.15, 8.3], [4.9, 9.9]];
  flowerBed(260, (r) => {
    const c = yPatch[Math.floor(r() * yPatch.length)];
    return [c[0] + (r() - 0.5) * 1.3, c[1] + (r() - 0.5) * 1.1];
  }, yellow, () => new THREE.Color(1, 1, 1).multiplyScalar(0.9 + rand() * 0.15), [0.85, 1.15], 0.8, new THREE.Color('#f2c230'));
  // orange-red zinnias at the front right
  const zPatch = [[1.45, 13.9], [3.55, 13.3], [1.1, 15.0], [2.6, 14.9]];
  flowerBed(130, (r) => {
    const c = zPatch[Math.floor(r() * zPatch.length)];
    return [c[0] + (r() - 0.5) * 1.1, c[1] + (r() - 0.5) * 0.9];
  }, zinnia, () => hsl(0.015 + rand() * 0.045, 0.85, 0.5 + rand() * 0.08), [0.9, 1.25], 1.4);

  const drivers = [
    (t: number) => {
      uGrass.value = smooth(S.ground.start, S.ground.end, t);
      uRail.value = smooth(S.fence.start + 1, S.fence.end, t);
    },
  ];
  return { object: root, surfaces, drivers, ground };
}
