import { Bloom, DepthOfField, EffectComposer, N8AO, Noise, ToneMapping, Vignette } from '@react-three/postprocessing';
import { BlendFunction, ToneMappingMode } from 'postprocessing';
import { DOOR_FOCUS } from './scene/Cottage';
import { useUI } from './store';

/**
 * SSAO (N8AO) → bloom → DOF on the door → ACES filmic → vignette → grain.
 * Lower quality tiers drop SSAO, then depth of field, then MSAA.
 */
export function Effects() {
  const tier = useUI((s) => s.tier);
  const ao = tier <= 1;
  const dof = tier <= 2;
  return (
    <EffectComposer key={`fx${tier}`} multisampling={tier >= 4 ? 0 : 4}>
      <N8AO halfRes aoRadius={0.6} distanceFalloff={0.8} intensity={ao ? 2 : 0} quality="performance" color="#1c1a14" enabled={ao} />
      <Bloom mipmapBlur luminanceThreshold={0.92} luminanceSmoothing={0.25} intensity={0.5} radius={0.7} />
      <DepthOfField target={DOOR_FOCUS} worldFocusRange={8} bokehScale={dof ? 2 : 0} resolutionScale={0.5} />
      <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
      <Vignette offset={0.28} darkness={0.42} />
      <Noise opacity={0.045} premultiply blendFunction={BlendFunction.SCREEN} />
    </EffectComposer>
  );
}
