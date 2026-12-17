import { OrbitControls } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import type { OrbitControls as OrbitImpl } from 'three-stdlib';
import { DOOR_FOCUS } from './scene/Cottage';
import { clock, easeInOutCubic, lerp, smooth, TOTAL } from './timeline';
import { useUI } from './store';

const PUSH_START = 57;
const PUSH_POS = new THREE.Vector3(0.05, 1.2, 11.2);
const PUSH_LOOK = DOOR_FOCUS.clone().add(new THREE.Vector3(0, 0.25, 0));

/**
 * Slow dolly up the path with a little handheld drift; at the end a gentle
 * push towards the door. After the film, OrbitControls take over (with limits).
 */
export function CameraRig() {
  const { camera } = useThree();
  const orbit = useUI((s) => s.orbit);
  const controls = useRef<OrbitImpl>(null);
  const pos = new THREE.Vector3();
  const look = new THREE.Vector3();
  const lastLook = useRef(new THREE.Vector3().copy(PUSH_LOOK));

  useEffect(() => {
    if (orbit && controls.current) {
      controls.current.target.copy(lastLook.current);
      controls.current.update();
    }
  }, [orbit]);

  useFrame(() => {
    if (orbit) return;
    const t = clock.t;
    const w = clock.wall;
    // dolly: travel a short way up the path during the build
    const b = easeInOutCubic(Math.min(1, t / PUSH_START));
    pos.set(lerp(0.3, -0.1, b), lerp(0.85, 1.05, b), lerp(17.6, 15.3, b));
    // gaze: from the bare ground ahead up to the cottage as it rises
    const lift = smooth(3, 15, t);
    look.set(lerp(0.1, 0, lift), lerp(0.25, 2.35, lift), lerp(pos.z - 5, 2.5, lift));
    // final push
    const k = easeInOutCubic(smooth(PUSH_START, TOTAL - 1, t));
    pos.lerp(PUSH_POS, k);
    look.lerp(PUSH_LOOK, k);
    // handheld drift
    pos.x += Math.sin(w * 0.71) * 0.025 + Math.sin(w * 1.9) * 0.006;
    pos.y += Math.sin(w * 1.13 + 1) * 0.016;
    look.x += Math.sin(w * 0.47) * 0.05;
    look.y += Math.sin(w * 0.83 + 2) * 0.035;
    camera.position.copy(pos);
    camera.lookAt(look);
    lastLook.current.copy(look);
  });

  return (
    <OrbitControls
      ref={controls as never}
      enabled={orbit}
      enableDamping
      dampingFactor={0.08}
      minDistance={2.5}
      maxDistance={16}
      minPolarAngle={0.75}
      maxPolarAngle={1.52}
      minAzimuthAngle={-1.0}
      maxAzimuthAngle={1.0}
      enablePan={false}
    />
  );
}
