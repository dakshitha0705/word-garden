import * as THREE from 'three';
import { COTTAGE, lerp, rng, smooth, stage } from '../timeline';
import type { WordSurface } from '../words/types';
import { bake, solid, type Built } from './drivers';
import { revealMaterial, slateMaterial, u, wallMaterial, woodMaterial } from './materials';
import { flowerGeometry, flowerMaterial, instanced, leafGeometry, leafMaterial, orient, Y, hsl, type Inst } from './plants';
import { leafTexture } from './textures';

/*
  Layout (metres): main block x ∈ [-4.5, 4.5], z ∈ [-3, 3], eaves 3.0, ridge 5.3.
  A front cross-gable (x ∈ [-1.7, 1.7]) projects to z = 3.8 and holds the
  arched door; two windows sit either side on the main facade.
*/
export const DOOR_Z = 3.8;
export const DOOR_FOCUS = new THREE.Vector3(0, 1.45, DOOR_Z);
const EAVE = 3.0;
const RIDGE = 5.3;
const HALF_D = 3.0;
const PITCH = Math.atan((RIDGE - EAVE) / HALF_D);
const CG = { half: 1.7, eave: 3.0, ridge: 4.7, front: DOOR_Z };
const DOOR = { w: 1.0, rect: 1.72, base: 0.45 };
const WIN = { xs: [-3.0, 3.0], y: 1.7, w: 1.15, h: 1.3 };

function archShape(w: number, rect: number) {
  const s = new THREE.Shape();
  s.moveTo(-w / 2, 0);
  s.lineTo(w / 2, 0);
  s.lineTo(w / 2, rect);
  s.absarc(0, rect, w / 2, 0, Math.PI, false);
  s.lineTo(-w / 2, 0);
  return s;
}

function pentagon(half: number, eave: number, ridge: number) {
  const s = new THREE.Shape();
  s.moveTo(-half, 0);
  s.lineTo(half, 0);
  s.lineTo(half, eave);
  s.lineTo(0, ridge);
  s.lineTo(-half, eave);
  s.lineTo(-half, 0);
  return s;
}

/** Height of the main roof's top surface at depth z (for hiding hidden samples). */
const mainRoofY = (z: number) => RIDGE + 0.14 - Math.abs(z) * Math.tan(PITCH);

export function buildCottage(): Built {
  const root = new THREE.Group();
  root.name = 'cottage';
  const surfaces: WordSurface[] = [];
  const r = rng(77);

  // ---- reveal uniforms ------------------------------------------------------
  const uWallH = u(-1);
  const uRoofY = u(0);
  const uWin = u(0);
  const uDoor = u(0);
  const uSteps = u(0);
  const uDetail = u(0);
  const uLamp = u(0);

  const wall = wallMaterial(uWallH);
  const add = (geo: THREE.BufferGeometry, m: { mat: THREE.Material; depth: THREE.Material }, cast = true) => {
    const mesh = new THREE.Mesh(geo, m.mat);
    mesh.customDepthMaterial = m.depth;
    mesh.castShadow = cast;
    mesh.receiveShadow = true;
    root.add(mesh);
    return mesh;
  };

  // ---- walls ----------------------------------------------------------------
  // main block: house profile extruded along x
  const mainGeo = new THREE.ExtrudeGeometry(pentagon(HALF_D, EAVE, RIDGE), { depth: 9, bevelEnabled: false });
  mainGeo.rotateY(Math.PI / 2).translate(-4.5, 0, 0);
  add(mainGeo, wall);
  // cross gable
  const cgGeo = new THREE.ExtrudeGeometry(pentagon(CG.half, CG.eave, CG.ridge), { depth: CG.front, bevelEnabled: false });
  add(cgGeo, wall);
  // chimney
  const chim = add(new THREE.BoxGeometry(0.7, 2.4, 0.62), wall);
  chim.position.set(3.0, 4.75, -0.7);
  const pot = add(new THREE.CylinderGeometry(0.09, 0.11, 0.3, 10), revealMaterial({ color: '#9a5536', roughness: 0.8 }, uDetail));
  pot.position.set(3.1, 6.1, -0.7);

  // word surfaces on the visible walls
  const wallTime = (p: THREE.Vector3) => COTTAGE.walls[0] + ((p.y + 0.1) / 6.0) * (COTTAGE.walls[1] - COTTAGE.walls[0]) + 0.35;
  const wallCol = solid('#e9e2d2');
  const facade = new THREE.Mesh(new THREE.PlaneGeometry(9, EAVE));
  facade.position.set(0, EAVE / 2, HALF_D + 0.002);
  const inWindow = (p: THREE.Vector3) => WIN.xs.some((x) => Math.abs(p.x - x) < WIN.w / 2 + 0.14 && Math.abs(p.y - WIN.y) < WIN.h / 2 + 0.12);
  surfaces.push({
    element: 'walls', geometry: bake(facade), weight: 9 * 3, time: wallTime, color: wallCol,
    reject: (p) => inWindow(p) || Math.abs(p.x) < CG.half + 0.02 || (p.y > 0.7 && p.y < 1.05 && WIN.xs.some((x) => Math.abs(p.x - x) < 0.72)),
  });
  for (const side of [-1, 1]) {
    const g = new THREE.ShapeGeometry(pentagon(HALF_D, EAVE, RIDGE));
    const m = new THREE.Mesh(g);
    m.rotation.y = (side * Math.PI) / 2;
    m.position.x = side * 4.502;
    surfaces.push({ element: 'walls', geometry: bake(m), weight: 21, time: wallTime, color: wallCol });
    const cs = new THREE.Mesh(new THREE.PlaneGeometry(CG.front - HALF_D, CG.eave));
    cs.rotation.y = (side * Math.PI) / 2;
    cs.position.set(side * (CG.half + 0.002), CG.eave / 2, (CG.front + HALF_D) / 2);
    surfaces.push({ element: 'walls', geometry: bake(cs), weight: 2.4, time: wallTime, color: wallCol });
  }
  const cgFront = new THREE.Mesh(new THREE.ShapeGeometry(pentagon(CG.half, CG.eave, CG.ridge)));
  cgFront.position.z = CG.front + 0.002;
  surfaces.push({
    element: 'walls', geometry: bake(cgFront), weight: 13, time: wallTime, color: wallCol,
    reject: (p) => (Math.abs(p.x) < DOOR.w / 2 + 0.16 && p.y < DOOR.base + DOOR.rect + DOOR.w / 2 + 0.16) || (Math.abs(Math.abs(p.x) - 0.95) < 0.16 && Math.abs(p.y - 2.0) < 0.25),
  });

  // ---- roof -----------------------------------------------------------------
  const slateMain = slateMaterial(uRoofY, 'z');
  const slateCG = slateMaterial(uRoofY, 'x');
  const roofCol = solid('#4c525b');
  const roofTime = (p: THREE.Vector3) => COTTAGE.roof[0] + ((p.y - 2.75) / 3.0) * (COTTAGE.roof[1] - COTTAGE.roof[0]) + 0.4;
  const L = Math.hypot(HALF_D, RIDGE - EAVE);
  const over = 0.38;
  const thick = 0.12;
  for (const side of [1, -1]) {
    const len = L + over + 0.06;
    const slab = add(new THREE.BoxGeometry(9.7, thick, len), slateMain);
    const sc = (len / 2) - 0.06; // centre distance from ridge along the slope
    slab.position.set(0, RIDGE - sc * Math.sin(PITCH) + (thick / 2) * Math.cos(PITCH), side * (sc * Math.cos(PITCH) + (thick / 2) * Math.sin(PITCH)));
    slab.rotation.x = side * PITCH;
    if (side === 1) {
      surfaces.push({
        element: 'roof', geometry: slabTop(slab, 9.7, len, thick), weight: 3, time: roofTime, color: roofCol,
        // hidden where the cross-gable roof rides over the main slope
        reject: (p) => Math.abs(p.x) < CG.half + over && p.y < CG.ridge + 0.14 - Math.abs(p.x),
      });
    }
  }
  // cross gable roof
  const CGP = Math.atan((CG.ridge - CG.eave) / CG.half);
  const L2 = Math.hypot(CG.half, CG.ridge - CG.eave);
  for (const side of [1, -1]) {
    const len = L2 + over;
    const depth = CG.front + over - 0.6;
    const slab = add(new THREE.BoxGeometry(len, thick, depth), slateCG);
    const sc = len / 2 - 0.04;
    slab.position.set(
      side * (sc * Math.cos(CGP) + (thick / 2) * Math.sin(CGP)),
      CG.ridge - sc * Math.sin(CGP) + (thick / 2) * Math.cos(CGP),
      0.6 + depth / 2,
    );
    slab.rotation.z = -side * CGP;
    surfaces.push({
      element: 'roof', geometry: slabTop(slab, len, depth, thick), weight: 1.1, time: roofTime, color: roofCol,
      reject: (p) => p.y < mainRoofY(p.z),
    });
    // white bargeboard on the gable front
    const barge = add(new THREE.BoxGeometry(len + 0.05, 0.2, 0.05), revealMaterial({ color: '#f3f1ea', roughness: 0.55 }, uDetail));
    barge.position.set(side * (sc * Math.cos(CGP)), CG.ridge - sc * Math.sin(CGP) - 0.02, CG.front + over - 0.03);
    barge.rotation.z = -side * CGP;
  }
  // ridge caps
  const capMat = revealMaterial({ color: '#3a3d42', roughness: 0.6 }, uDetail);
  const cap = add(new THREE.CylinderGeometry(0.09, 0.09, 9.75, 8), capMat);
  cap.rotation.z = Math.PI / 2;
  cap.position.set(0, RIDGE + 0.15, 0);
  const cap2 = add(new THREE.CylinderGeometry(0.08, 0.08, CG.front + over - 1.6, 8), capMat);
  cap2.rotation.x = Math.PI / 2;
  cap2.position.set(0, CG.ridge + 0.14, 1.6 + (CG.front + over - 1.6) / 2);
  // white fascia along the front eave
  const fascia = add(new THREE.BoxGeometry(9.8, 0.16, 0.05), revealMaterial({ color: '#f3f1ea', roughness: 0.55 }, uDetail));
  fascia.position.set(0, EAVE - over * Math.sin(PITCH) - 0.04, HALF_D + over * Math.cos(PITCH) + 0.05);

  // ---- door -------------------------------------------------------------------
  const doorTime = () => lerp(COTTAGE.door[0] + 0.6, COTTAGE.door[1], r());
  const frameMat = revealMaterial({ color: '#d9d2c2', roughness: 0.85 }, uDoor, 0.2);
  const frameShape = archShape(DOOR.w + 0.3, DOOR.rect);
  frameShape.holes.push(archShape(DOOR.w, DOOR.rect) as unknown as THREE.Path);
  const frame = add(new THREE.ExtrudeGeometry(frameShape, { depth: 0.11, bevelEnabled: true, bevelThickness: 0.015, bevelSize: 0.015, bevelSegments: 1 }), frameMat);
  frame.position.set(0, DOOR.base, CG.front - 0.01);
  const door = add(new THREE.ExtrudeGeometry(archShape(DOOR.w, DOOR.rect), { depth: 0.05, bevelEnabled: false }), woodMaterial(uDoor));
  door.position.set(0, DOOR.base, CG.front);
  const doorFace = new THREE.Mesh(new THREE.ShapeGeometry(archShape(DOOR.w - 0.02, DOOR.rect), 12));
  doorFace.position.set(0, DOOR.base, CG.front + 0.052);
  surfaces.push({ element: 'door', geometry: bake(doorFace), weight: 1, time: doorTime, color: solid('#5e3c22'),
    reject: (p) => Math.hypot(p.x, p.y - (DOOR.base + 1.55)) < 0.3 });
  // iron ring handle + strap hinges
  const iron = revealMaterial({ color: '#1f1d1c', roughness: 0.45, metalness: 0.8 }, uDoor, 0.05);
  const knob = add(new THREE.TorusGeometry(0.05, 0.01, 6, 16), iron);
  knob.position.set(0.32, DOOR.base + 0.95, CG.front + 0.07);
  for (const y of [0.35, 1.35]) {
    const hinge = add(new THREE.BoxGeometry(0.55, 0.045, 0.012), iron);
    hinge.position.set(-0.2, DOOR.base + y, CG.front + 0.058);
  }

  // wreath: torus base covered with instanced leaves and red berries
  const wreathC = new THREE.Vector3(0, DOOR.base + 1.55, CG.front + 0.1);
  const wreathMat = revealMaterial({ color: '#2f4421', roughness: 0.9 }, uDetail);
  const wreath = add(new THREE.TorusGeometry(0.21, 0.05, 8, 24), wreathMat);
  wreath.position.copy(wreathC);
  const wLeaves: Inst[] = [];
  const fl = stage('flowers');
  for (let i = 0; i < 160; i++) {
    const a = r() * Math.PI * 2;
    const tube = r() * Math.PI * 2;
    const pos = new THREE.Vector3(Math.cos(a) * (0.21 + Math.cos(tube) * 0.05), Math.sin(a) * (0.21 + Math.cos(tube) * 0.05), Math.sin(tube) * 0.05 + 0.02).add(wreathC);
    const nrm = new THREE.Vector3(Math.cos(a) * Math.cos(tube), Math.sin(a) * Math.cos(tube), Math.sin(tube) + 0.6);
    wLeaves.push({
      matrix: orient(pos, nrm, a + Math.PI / 2 + (r() - 0.5) * 1.2, 0.075 + r() * 0.03),
      start: fl.start + 0.5 + (i / 160) * 2.5,
      color: hsl(0.27 + r() * 0.05, 0.45, 0.22 + r() * 0.1),
    });
  }
  const tex = leafTexture('broad');
  root.add(instanced(leafGeometry(0.1, 0.1), leafMaterial(tex, 0), wLeaves, false));
  const berries: Inst[] = [];
  for (let i = 0; i < 26; i++) {
    const a = r() * Math.PI * 2;
    berries.push({
      matrix: orient(new THREE.Vector3(Math.cos(a) * 0.21, Math.sin(a) * 0.21, 0.07).add(wreathC), new THREE.Vector3(0, 0, 1), 0, 0.016),
      start: fl.start + 2.5 + r() * 1.5,
      color: new THREE.Color('#b8312f'),
    });
  }
  const berryGeo = new THREE.SphereGeometry(1, 6, 4);
  root.add(instanced(paintWhite(berryGeo), flowerMaterial(), berries, false));

  // ---- lanterns -----------------------------------------------------------------
  const lampGlass = revealMaterial({ color: '#fff3d6', emissive: '#ffc070', emissiveIntensity: 0, roughness: 0.2 }, uDetail, 0);
  const lampFrame = revealMaterial({ color: '#202022', roughness: 0.5, metalness: 0.7 }, uDetail, 0.05);
  const lights: THREE.PointLight[] = [];
  for (const side of [-1, 1]) {
    const x = side * 0.95;
    const bracket = add(new THREE.BoxGeometry(0.04, 0.04, 0.22), lampFrame);
    bracket.position.set(x, 2.22, CG.front + 0.11);
    const body = add(new THREE.BoxGeometry(0.17, 0.26, 0.17), lampGlass, false);
    body.position.set(x, 2.02, CG.front + 0.2);
    const roof = add(new THREE.ConeGeometry(0.15, 0.1, 4), lampFrame);
    roof.rotation.y = Math.PI / 4;
    roof.position.set(x, 2.2, CG.front + 0.2);
    for (const dx of [-1, 1]) for (const dz of [-1, 1]) {
      const bar = add(new THREE.BoxGeometry(0.018, 0.27, 0.018), lampFrame);
      bar.position.set(x + dx * 0.085, 2.02, CG.front + 0.2 + dz * 0.085);
    }
  }
  // one warm light for both lanterns (each extra light costs every pixel)
  const light = new THREE.PointLight('#ffb35c', 0, 4.5, 1.5);
  light.position.set(0, 2.0, CG.front + 0.4);
  root.add(light);
  lights.push(light);

  // ---- windows ----------------------------------------------------------------
  const white = revealMaterial({ color: '#f4f2ec', roughness: 0.45 }, uWin, 0.05);
  const glass = revealMaterial({ color: '#1b2730', roughness: 0.04, metalness: 0.3, envMapIntensity: 1.6, emissive: '#ffd08a', emissiveIntensity: 0 }, uWin, 0);
  const sillMat = revealMaterial({ color: '#cfc8b8', roughness: 0.85 }, uWin, 0.2);
  const boxMat = revealMaterial({ color: '#4f5a3e', roughness: 0.8 }, uDetail, 0.15);
  const winTime = () => lerp(COTTAGE.windows[0] + 0.5, COTTAGE.windows[1], r());
  const boxFlowers: Inst[] = [];
  const boxLeaves: Inst[] = [];
  for (const x of WIN.xs) {
    const z = HALF_D;
    const g = add(new THREE.PlaneGeometry(WIN.w, WIN.h), glass, false);
    g.position.set(x, WIN.y, z + 0.02);
    const fr = 0.08;
    const bar = (w: number, h: number, px: number, py: number, d = 0.1) => {
      const m = add(new THREE.BoxGeometry(w, h, d), white);
      m.position.set(px, py, z + d / 2);
    };
    bar(WIN.w + fr * 2, fr, x, WIN.y + WIN.h / 2 + fr / 2);
    bar(WIN.w + fr * 2, fr, x, WIN.y - WIN.h / 2 - fr / 2);
    bar(fr, WIN.h, x - WIN.w / 2 - fr / 2, WIN.y);
    bar(fr, WIN.h, x + WIN.w / 2 + fr / 2, WIN.y);
    for (const k of [-1, 1]) bar(0.03, WIN.h, x + (k * WIN.w) / 6, WIN.y, 0.06); // mullions → 3 columns
    for (const k of [-1, 1]) bar(WIN.w, 0.03, x, WIN.y + (k * WIN.h) / 6, 0.06); // glazing bars → 3 rows
    const sill = add(new THREE.BoxGeometry(WIN.w + 0.3, 0.06, 0.2), sillMat);
    sill.position.set(x, WIN.y - WIN.h / 2 - fr - 0.03, z + 0.1);
    const box = add(new THREE.BoxGeometry(WIN.w + 0.2, 0.22, 0.24), boxMat);
    box.position.set(x, 0.86, z + 0.14);

    const pane = new THREE.Mesh(new THREE.PlaneGeometry(WIN.w + 0.16, WIN.h + 0.16));
    pane.position.set(x, WIN.y, z + 0.1);
    surfaces.push({ element: 'windows', geometry: bake(pane), weight: 1, time: winTime, color: (p) => {
      const inFrame = Math.abs(p.x - x) > WIN.w / 2 - 0.01 || Math.abs(p.y - WIN.y) > WIN.h / 2 - 0.01;
      return inFrame ? new THREE.Color('#f1efe8') : new THREE.Color('#8fa7b8');
    } });

    // trailing petunias and leaves in the window box
    for (let i = 0; i < 70; i++) {
      const px = x + (r() - 0.5) * (WIN.w + 0.1);
      const spill = r();
      const pos = new THREE.Vector3(px, 0.98 - spill * spill * 0.3, z + 0.2 + spill * 0.1 + r() * 0.06);
      const nrm = new THREE.Vector3((r() - 0.5) * 0.8, 0.8, 0.8);
      const purple = r() < 0.55;
      boxFlowers.push({
        matrix: orient(pos, nrm, r() * 6.28, 0.6 + r() * 0.4, Y),
        start: fl.start + 0.4 + r() * 3,
        color: purple ? hsl(0.76 + r() * 0.03, 0.55, 0.42) : hsl(0.9 + r() * 0.04, 0.7, 0.62),
      });
    }
    for (let i = 0; i < 90; i++) {
      const pos = new THREE.Vector3(x + (r() - 0.5) * (WIN.w + 0.15), 0.96 - r() * 0.25, z + 0.18 + r() * 0.1);
      boxLeaves.push({
        matrix: orient(pos, new THREE.Vector3((r() - 0.5), 0.5, 1), r() * 6.28, 0.06 + r() * 0.03),
        start: fl.start + r() * 2.5,
        color: hsl(0.25 + r() * 0.05, 0.45, 0.2 + r() * 0.1),
      });
    }
  }
  const petunia = flowerGeometry({ petals: 5, len: 0.04, wid: 0.045, cup: 0.5, petalColor: '#ffffff', centerColor: '#f3e7a0', center: 0.008 });
  const petMesh = instanced(petunia, flowerMaterial(), boxFlowers, false);
  root.add(petMesh);
  root.add(instanced(leafGeometry(0.15, 0.1), leafMaterial(tex, 0.01), boxLeaves, false));
  surfaces.push({
    element: 'flowers', geometry: petunia, weight: 70,
    instances: boxFlowers.map((b) => ({ matrix: b.matrix, start: b.start, color: b.color })),
    time: (_p, _s, inst) => inst!.start + 1.2, color: (_p, _n, inst) => inst!.color!,
  });

  // ---- steps & pots ---------------------------------------------------------------
  const stepMat = revealMaterial({ color: '#aaa294', roughness: 0.9 }, uSteps, 0.25);
  const stepCol = solid('#a39b8d');
  for (let i = 0; i < 3; i++) {
    const depth = 1.05 - i * 0.35;
    const w = 1.9 - i * 0.2;
    const s = add(new THREE.BoxGeometry(w, 0.15, depth), stepMat);
    s.position.set(0, 0.075 + i * 0.15, CG.front + depth / 2);
    const top = new THREE.Mesh(new THREE.PlaneGeometry(w, depth).rotateX(-Math.PI / 2));
    top.position.set(0, 0.152 + i * 0.15, CG.front + depth / 2);
    const st = stage('stones');
    surfaces.push({ element: 'stones', geometry: bake(top), weight: 0.08, time: () => st.end + 0.3 + r() * 1.2, color: stepCol });
  }
  const potProfile = [
    [0, 0], [0.12, 0], [0.13, 0.02], [0.17, 0.3], [0.2, 0.31], [0.2, 0.36], [0.17, 0.36], [0.15, 0.33], [0, 0.33],
  ].map(([x, y]) => new THREE.Vector2(x, y));
  const terracotta = revealMaterial({ color: '#b5653f', roughness: 0.88 }, uDetail, 0.2);
  const potSpots = [
    [-1.25, 0, 4.45, 1.25], [1.25, 0, 4.45, 1.25], [-0.7, 0.45, 4.0, 0.7], [0.7, 0.45, 4.0, 0.7],
    [-2.3, 0, 4.0, 1.0], [2.25, 0, 3.95, 0.95],
  ];
  const potFlowers: Inst[] = [];
  const potLeaves: Inst[] = [];
  for (const [x, y, z, s] of potSpots) {
    const pm = add(new THREE.LatheGeometry(potProfile, 20), terracotta);
    pm.position.set(x, y, z);
    pm.scale.setScalar(s);
    const top = y + 0.33 * s;
    for (let i = 0; i < 80; i++) {
      const a = r() * Math.PI * 2;
      const rr = Math.sqrt(r()) * 0.2 * s;
      const pos = new THREE.Vector3(x + Math.cos(a) * rr, top + 0.05 + r() * 0.18 * s, z + Math.sin(a) * rr);
      potLeaves.push({
        matrix: orient(pos, new THREE.Vector3(Math.cos(a), 1, Math.sin(a)), r() * 6.28, 0.07 * s + r() * 0.03),
        start: fl.start + r() * 2,
        color: hsl(0.26 + r() * 0.05, 0.45, 0.2 + r() * 0.1),
      });
    }
    const hue = [0.92, 0.8, 0.12, 0.97][Math.floor(r() * 4)];
    for (let i = 0; i < 20; i++) {
      const a = r() * Math.PI * 2;
      const rr = Math.sqrt(r()) * 0.18 * s;
      potFlowers.push({
        matrix: orient(new THREE.Vector3(x + Math.cos(a) * rr, top + 0.16 * s + r() * 0.08, z + Math.sin(a) * rr), new THREE.Vector3(Math.cos(a) * 0.5, 1, Math.sin(a) * 0.5 + 0.3), r() * 6.28, 0.7 + r() * 0.5, Y),
        start: fl.start + 1 + r() * 3,
        color: hsl(hue + (r() - 0.5) * 0.03, 0.75, 0.55 + r() * 0.1),
      });
    }
  }
  root.add(instanced(leafGeometry(0.15, 0.1), leafMaterial(tex, 0.02), potLeaves, false));
  root.add(instanced(petunia, flowerMaterial(), potFlowers, false));

  // ---- timeline drivers -----------------------------------------------------------
  const drivers = [
    (t: number) => {
      uWallH.value = lerp(-0.1, 6.0, smooth(COTTAGE.walls[0], COTTAGE.walls[1], t));
      uRoofY.value = lerp(2.7, 6.0, smooth(COTTAGE.roof[0], COTTAGE.roof[1], t));
      uWin.value = smooth(COTTAGE.windows[0], COTTAGE.windows[1], t);
      uDoor.value = smooth(COTTAGE.door[0], COTTAGE.door[1], t);
      const st = stage('stones');
      uSteps.value = smooth(st.end - 1.5, st.end + 1, t);
      uDetail.value = smooth(COTTAGE.roof[1] - 2, COTTAGE.roof[1] + 2, t);
      // lanterns switch on in stage 9, with a little flicker
      uLamp.value = smooth(fl.start + 3, fl.start + 4.5, t);
    },
    (_t: number, w: number) => {
      const flick = 1 + Math.sin(w * 13) * 0.04 + Math.sin(w * 31) * 0.03;
      lampGlass.mat.emissiveIntensity = uLamp.value * 3.2 * flick;
      lights.forEach((l) => (l.intensity = uLamp.value * 3.6 * flick));
      glass.mat.emissiveIntensity = uLamp.value * 0.06;
    },
  ];

  return { object: root, surfaces, drivers };
}

/** World-space plane on top of a roof slab (for sampling only; never rendered). */
function slabTop(slab: THREE.Object3D, w: number, d: number, thick: number) {
  slab.updateMatrixWorld(true);
  return new THREE.PlaneGeometry(w, d)
    .rotateX(-Math.PI / 2)
    .translate(0, thick / 2 + 0.002, 0)
    .applyMatrix4(slab.matrixWorld);
}

function paintWhite(g: THREE.BufferGeometry) {
  const n = g.getAttribute('position').count;
  g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).fill(1), 3));
  return g;
}
