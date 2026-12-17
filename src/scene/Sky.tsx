import { Sky as DreiSky } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { clock, lerp, rng, smooth, stage } from '../timeline';
import type { WordSurface } from '../words/types';
import { beamTexture, cloudTexture } from './textures';

/**
 * Sky progress: a slow dawn during the build, then stage 10 lifts it to a
 * bright summer afternoon.
 */
export function skyProgress(t: number) {
  const s = stage('sky');
  return 0.35 * smooth(0, s.start, t) + 0.65 * smooth(s.start, s.end, t);
}

// sun from the upper left and slightly in front of the cottage
const SUN_DAWN = new THREE.Vector3(-0.85, 0.08, 0.3).normalize();
const SUN_NOON = new THREE.Vector3(-0.55, 0.74, 0.4).normalize();
const TARGET = new THREE.Vector3(0, 0, 5);

/** Word surface for the sky: the inside of a far dome in front of the camera. */
export function buildSkyWords(): WordSurface[] {
  const rand = rng(5);
  const s = stage('sky');
  // phi around Y, theta from the zenith; covers the frame's sky
  const dome = new THREE.SphereGeometry(140, 40, 16, Math.PI * 0.18, Math.PI * 0.64, Math.PI * 0.16, Math.PI * 0.32);
  dome.rotateY(Math.PI); // face -z (in front of the camera)
  dome.translate(0, -6, 10);
  const n = dome.getAttribute('normal') as THREE.BufferAttribute;
  for (let i = 0; i < n.count; i++) n.setXYZ(i, -n.getX(i), -n.getY(i), -n.getZ(i)); // face inward
  const pale = new THREE.Color('#cfe2f5');
  const blue = new THREE.Color('#7fb2e6');
  return [
    {
      element: 'sky', geometry: dome, weight: 1,
      time: () => s.start + 0.4 + rand() * (s.end - s.start - 2.5),
      color: (p) => pale.clone().lerp(blue, smooth(20, 70, p.y)),
    },
  ];
}

function outdoorEnvScene() {
  const scene = new THREE.Scene();
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: { uSun: { value: SUN_NOON } },
    vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `
      uniform vec3 uSun; varying vec3 vP;
      void main(){
        float h = vP.y;
        vec3 sky = mix(vec3(0.75, 0.82, 0.9), vec3(0.22, 0.42, 0.78), smoothstep(0.0, 0.8, h));
        vec3 ground = mix(vec3(0.16, 0.18, 0.1), vec3(0.05, 0.08, 0.03), smoothstep(0.0, -0.5, h));
        vec3 c = h > 0.0 ? sky : ground;
        c += vec3(1.0, 0.92, 0.8) * pow(max(dot(vP, uSun), 0.0), 48.0) * 6.0;
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
  scene.add(new THREE.Mesh(new THREE.SphereGeometry(10, 48, 24), mat));
  return scene;
}

export function SkyAndLight() {
  const sky = useRef<THREE.Mesh & { material: THREE.ShaderMaterial }>(null!);
  const sun = useRef<THREE.DirectionalLight>(null!);
  const hemi = useRef<THREE.HemisphereLight>(null!);
  const { scene, gl } = useThree();

  // outdoor image-based fill: blue sky above, green garden below, warm sun glow
  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    const env = pmrem.fromScene(outdoorEnvScene(), 0.02).texture;
    scene.environment = env;
    scene.fog = new THREE.FogExp2('#cfdde8', 0.012);
    // three's Sky is authored for exposure ≈ 0.5; scale its output instead of
    // darkening the whole frame, so the sky reads as a clear summer blue
    const m = sky.current.material;
    if (!m.uniforms.uSkyGain) {
      m.uniforms.uSkyGain = { value: 0.5 };
      m.fragmentShader = m.fragmentShader
        .replace('void main', 'uniform float uSkyGain;\nvoid main')
        .replace('gl_FragColor = vec4( retColor, 1.0 );', 'gl_FragColor = vec4( retColor * uSkyGain, 1.0 );');
      m.needsUpdate = true;
    }
    // the light's target must live in the scene so its matrix updates
    scene.add(sun.current.target);
    sun.current.target.position.copy(TARGET);
    return () => {
      env.dispose();
      pmrem.dispose();
    };
  }, [gl, scene]);

  // clouds: soft painted puffs that drift in during stage 10
  const clouds = useMemo(() => {
    const r = rng(12);
    return Array.from({ length: 9 }, (_, i) => {
      const mat = new THREE.MeshBasicMaterial({ map: cloudTexture(i + 3), transparent: true, depthWrite: false, fog: false, opacity: 0 });
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 0.5), mat);
      const w = 18 + r() * 20;
      m.scale.set(w, w, 1);
      m.userData = { x: -70 + i * 17 + (r() - 0.5) * 8, y: 34 + r() * 30, z: -95 - r() * 20, speed: 0.15 + r() * 0.2, delay: r() * 3 };
      m.renderOrder = -1;
      return m;
    });
  }, []);

  // sunbeams: faint additive shafts slanting down through the left canopy
  const beams = useMemo(() => {
    const tex = beamTexture();
    const spots = [
      [-3.6, 3.8, 9.0, 1.2], [-2.2, 4.4, 7.2, 0.8], [-1.0, 4.6, 5.6, 1.0], [-4.6, 3.6, 5.8, 0.7], [-2.6, 4.0, 11.0, 0.6],
    ];
    return spots.map(([x, y, z, w]) => {
      const mat = new THREE.MeshBasicMaterial({ map: tex, color: '#fff2d6', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, side: THREE.DoubleSide });
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, 9), mat);
      m.position.set(x, y, z);
      m.rotation.z = Math.atan2(SUN_NOON.x, SUN_NOON.y) * -1;
      m.rotation.y = 0.25;
      return m;
    });
  }, []);

  const dir = new THREE.Vector3();
  const cDawn = new THREE.Color('#ffb98a');
  const cNoon = new THREE.Color('#fff1dc');
  const fogDawn = new THREE.Color('#d7c7bb');
  const fogNoon = new THREE.Color('#d3e2ee');

  useFrame(() => {
    const t = clock.t;
    const p = skyProgress(t);
    dir.copy(SUN_DAWN).lerp(SUN_NOON, p).normalize();
    const u = sky.current?.material?.uniforms;
    if (u) {
      u.sunPosition.value.copy(dir).multiplyScalar(1000);
      u.turbidity.value = lerp(8, 1.2, p);
      u.rayleigh.value = lerp(2.6, 3.2, p);
      u.mieCoefficient.value = lerp(0.012, 0.0015, p);
      u.mieDirectionalG.value = 0.8;
      if (u.uSkyGain) u.uSkyGain.value = lerp(0.75, 0.42, p);
    }
    sun.current.position.copy(TARGET).addScaledVector(dir, 30);
    sun.current.intensity = lerp(0.5, 3.4, p);
    sun.current.color.copy(cDawn).lerp(cNoon, smooth(0.2, 1, p));
    hemi.current.intensity = lerp(0.2, 0.55, p);
    scene.environmentIntensity = lerp(0.25, 0.9, p);
    if (scene.fog) (scene.fog as THREE.FogExp2).color.copy(fogDawn).lerp(fogNoon, p);

    const s = stage('sky');
    clouds.forEach((m) => {
      const d = m.userData;
      const k = smooth(s.start + d.delay, s.start + d.delay + 5, t);
      (m.material as THREE.MeshBasicMaterial).opacity = 0.15 + k * 0.7;
      m.position.set(d.x - (1 - k) * 35 + clock.wall * d.speed, d.y, d.z);
    });
    const bk = smooth(s.start + 3, s.end, t);
    beams.forEach((m, i) => ((m.material as THREE.MeshBasicMaterial).opacity = bk * (0.05 + 0.025 * Math.sin(clock.wall * 0.4 + i * 1.7))));
  });

  return (
    <>
      <DreiSky ref={sky as never} distance={4500} sunPosition={[-1, 0.1, 0.3]} mieDirectionalG={0.85} />
      <directionalLight
        ref={sun}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-bias={-0.0004}
        shadow-normalBias={0.03}
        shadow-radius={5}
        shadow-camera-left={-17}
        shadow-camera-right={17}
        shadow-camera-top={17}
        shadow-camera-bottom={-17}
        shadow-camera-near={1}
        shadow-camera-far={70}
      />
      <hemisphereLight ref={hemi} args={['#c4dcf5', '#5d6b3c', 0.5]} />
      {clouds.map((m, i) => (
        <primitive key={`c${i}`} object={m} />
      ))}
      {beams.map((m, i) => (
        <primitive key={`b${i}`} object={m} />
      ))}
    </>
  );
}
