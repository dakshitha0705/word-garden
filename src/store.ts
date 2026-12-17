import { create } from 'zustand';

interface UIState {
  speed: 1 | 2 | 4;
  showSurfaces: boolean;
  orbit: boolean;
  /** render quality tier, 0 = best … 4 = lightest (adapts to measured fps) */
  tier: number;
  setTier: (t: number) => void;
  setSpeed: (s: 1 | 2 | 4) => void;
  toggleSurfaces: () => void;
  setOrbit: (o: boolean) => void;
}

export const useUI = create<UIState>((set) => ({
  speed: 1,
  showSurfaces: !new URLSearchParams(location.search).has('wordsonly'),
  orbit: false,
  tier: Number(new URLSearchParams(location.search).get('tier') ?? 1),
  setTier: (tier) => set({ tier: Math.max(0, Math.min(4, tier)) }),
  setSpeed: (speed) => set({ speed }),
  toggleSurfaces: () => set((s) => ({ showSurfaces: !s.showSurfaces })),
  setOrbit: (orbit) => set({ orbit }),
}));

/** Device-pixel-ratio for each quality tier. */
export const TIER_DPR = [1.5, 1, 0.85, 0.72, 0.6];
