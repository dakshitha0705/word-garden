import * as THREE from 'three';
import { rng } from '../timeline';

/** Leaf silhouette with a soft midrib, used as colour+alpha for leaf quads. */
export function leafTexture(kind: 'broad' | 'rose' = 'broad') {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 128;
  const g = c.getContext('2d')!;
  g.translate(32, 124);
  const w = kind === 'rose' ? 26 : 22;
  g.beginPath();
  g.moveTo(0, 0);
  g.bezierCurveTo(w, -30, w + 4, -80, 0, -120);
  g.bezierCurveTo(-w - 4, -80, -w, -30, 0, 0);
  g.closePath();
  const grad = g.createLinearGradient(-w, 0, w, 0);
  grad.addColorStop(0, '#cfd8c0');
  grad.addColorStop(0.5, '#ffffff');
  grad.addColorStop(1, '#c4cfb6');
  g.fillStyle = grad;
  g.fill();
  // midrib and veins
  g.strokeStyle = 'rgba(235,245,215,0.9)';
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(0, -2);
  g.lineTo(0, -112);
  g.stroke();
  g.lineWidth = 1;
  for (let i = 1; i < 6; i++) {
    const y = -i * 18;
    g.beginPath();
    g.moveTo(0, y);
    g.lineTo(w * 0.7, y - 14);
    g.moveTo(0, y);
    g.lineTo(-w * 0.7, y - 14);
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** Soft cumulus puff built from many radial blobs. */
export function cloudTexture(seed: number) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const g = c.getContext('2d')!;
  const r = rng(seed);
  for (let i = 0; i < 70; i++) {
    const x = 90 + r() * 330;
    const base = 170 - Math.sin(((x - 90) / 330) * Math.PI) * (60 + r() * 50);
    const y = base + r() * 50;
    const rad = 28 + r() * 55;
    const grd = g.createRadialGradient(x, y - rad * 0.25, rad * 0.1, x, y, rad);
    const shade = 230 + Math.floor(r() * 25);
    grd.addColorStop(0, `rgba(${shade},${shade},${shade + 2},0.55)`);
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd;
    g.beginPath();
    g.arc(x, y, rad, 0, Math.PI * 2);
    g.fill();
  }
  // grey-blue undersides
  g.globalCompositeOperation = 'source-atop';
  const under = g.createLinearGradient(0, 120, 0, 240);
  under.addColorStop(0, 'rgba(255,255,255,0)');
  under.addColorStop(1, 'rgba(170,185,205,0.55)');
  g.fillStyle = under;
  g.fillRect(0, 0, 512, 256);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Vertical soft gradient used for fake volumetric sunbeams. */
export function beamTexture() {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 256;
  const g = c.getContext('2d')!;
  const gx = g.createLinearGradient(0, 0, 64, 0);
  gx.addColorStop(0, 'rgba(255,255,255,0)');
  gx.addColorStop(0.5, 'rgba(255,255,255,1)');
  gx.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gx;
  g.fillRect(0, 0, 64, 256);
  g.globalCompositeOperation = 'destination-in';
  const gy = g.createLinearGradient(0, 0, 0, 256);
  gy.addColorStop(0, 'rgba(0,0,0,0)');
  gy.addColorStop(0.25, 'rgba(0,0,0,1)');
  gy.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gy;
  g.fillRect(0, 0, 64, 256);
  return new THREE.CanvasTexture(c);
}

export interface ClusterTex {
  texture: THREE.CanvasTexture;
  /** true where the card has leaf (uv in 0..1) – used to keep words on leaves */
  solid: (u: number, v: number) => boolean;
}

/**
 * A twig with several leaves painted on one card. Rendering clusters instead of
 * single leaves gives lush, overlapping foliage with far fewer instances.
 * Leaves are near-white so per-instance colour tints them.
 */
export function leafClusterTexture(kind: 'broad' | 'rose' | 'fine', seed: number): ClusterTex {
  const S = 256;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const g = c.getContext('2d')!;
  const r = rng(seed);
  const n = kind === 'fine' ? 22 : kind === 'rose' ? 13 : 15;
  // twig
  g.strokeStyle = 'rgba(120,110,90,1)';
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(S / 2, S);
  g.quadraticCurveTo(S / 2 + 10, S * 0.55, S / 2 - 6, S * 0.12);
  g.stroke();
  for (let i = 0; i < n; i++) {
    const t = 0.15 + (i / n) * 0.8;
    // leaves along the twig plus a few on side shoots for a fuller spray
    const shoot = kind !== 'rose' && r() < 0.45 ? (r() - 0.5) * 120 : (r() - 0.5) * 14;
    const x = S / 2 + shoot;
    const y = S * (1 - t) + (Math.abs(shoot) > 20 ? 20 : 0);
    const side = shoot > 20 ? 1 : shoot < -20 ? -1 : i % 2 ? 1 : -1;
    const ang = side * (0.4 + r() * 0.8) - (r() - 0.5) * 0.4;
    const len = (kind === 'fine' ? 34 : kind === 'rose' ? 42 : 50) * (0.75 + r() * 0.45) * (1.1 - t * 0.35);
    const wid = len * (kind === 'fine' ? 0.28 : kind === 'rose' ? 0.5 : 0.42);
    g.save();
    g.translate(x, y);
    g.rotate(ang);
    const shade = 200 + Math.floor(r() * 55);
    const grad = g.createLinearGradient(-wid, 0, wid, 0);
    grad.addColorStop(0, `rgb(${shade - 40},${shade - 30},${shade - 45})`);
    grad.addColorStop(0.5, `rgb(${shade},${shade},${shade})`);
    grad.addColorStop(1, `rgb(${shade - 25},${shade - 20},${shade - 30})`);
    g.fillStyle = grad;
    g.beginPath();
    g.moveTo(0, 0);
    if (kind === 'rose') {
      // serrated edge
      for (let k = 0; k <= 8; k++) {
        const yy = -(k / 8) * len;
        const ww = Math.sin((k / 8) * Math.PI) * wid * (k % 2 ? 1 : 0.85);
        g.lineTo(ww, yy);
      }
      for (let k = 8; k >= 0; k--) {
        const yy = -(k / 8) * len;
        const ww = Math.sin((k / 8) * Math.PI) * wid * (k % 2 ? 1 : 0.85);
        g.lineTo(-ww, yy);
      }
    } else {
      g.bezierCurveTo(wid, -len * 0.25, wid * 0.9, -len * 0.75, 0, -len);
      g.bezierCurveTo(-wid * 0.9, -len * 0.75, -wid, -len * 0.25, 0, 0);
    }
    g.fill();
    g.strokeStyle = `rgba(255,255,240,0.5)`;
    g.lineWidth = 1.2;
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(0, -len * 0.92);
    g.stroke();
    g.restore();
  }
  const data = g.getImageData(0, 0, S, S).data;
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return {
    texture: t,
    solid: (u, v) => {
      const x = Math.min(S - 1, Math.max(0, Math.floor(u * S)));
      const y = Math.min(S - 1, Math.max(0, Math.floor((1 - v) * S)));
      return data[(y * S + x) * 4 + 3] > 160;
    },
  };
}
