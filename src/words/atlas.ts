import * as THREE from 'three';
import type { WordEntry } from './types';

/**
 * Word-level SDF atlas.
 *
 * Indic, Arabic and Thai scripts need complex shaping (conjuncts, joining,
 * stacked marks), which a per-glyph atlas cannot reproduce. So the browser
 * shapes each *whole word* with the Noto fonts, we rasterise it once, and turn
 * it into a signed distance field with a Felzenszwalb EDT (the tiny-sdf
 * approach). The result is one single-channel texture holding every word:
 * crisp up close and correct in every script.
 */

/** Noto family per language. */
export const FONT_FOR: Record<string, string> = {
  ar: 'Noto Sans Arabic', fa: 'Noto Sans Arabic', ur: 'Noto Sans Arabic',
  he: 'Noto Sans Hebrew',
  hi: 'Noto Sans Devanagari', mr: 'Noto Sans Devanagari',
  bn: 'Noto Sans Bengali', ta: 'Noto Sans Tamil', te: 'Noto Sans Telugu',
  kn: 'Noto Sans Kannada', ml: 'Noto Sans Malayalam', gu: 'Noto Sans Gujarati',
  pa: 'Noto Sans Gurmukhi', ja: 'Noto Sans JP', zh: 'Noto Sans SC', ko: 'Noto Sans KR',
  th: 'Noto Sans Thai',
};
const RTL = new Set(['ar', 'fa', 'ur', 'he']);
const familyFor = (lang: string) => FONT_FOR[lang] ?? 'Noto Sans';

const FONT_PX = 30; // raster size of a word
const RADIUS = 6; // SDF spread in pixels
const CELL_H = Math.ceil(FONT_PX * 1.55) + RADIUS * 2; // row height
const ATLAS_W = 4096;

export interface AtlasRect {
  /** uv rect: u0, v0 (top), u1, v1 (bottom) */
  uv: [number, number, number, number];
  /** width / height of the cell, for sizing the quad */
  aspect: number;
}

export interface WordAtlas {
  texture: THREE.DataTexture;
  rects: AtlasRect[]; // parallel to the entries array
}

/** Make sure every Noto subset needed by the vocabulary is downloaded. */
async function loadFonts(entries: WordEntry[]) {
  const byFamily = new Map<string, string>();
  for (const e of entries) {
    const f = familyFor(e.lang);
    byFamily.set(f, (byFamily.get(f) ?? '') + e.text);
  }
  await Promise.all(
    [...byFamily].map(([family, text]) =>
      document.fonts.load(`500 ${FONT_PX}px "${family}"`, text).catch(() => []),
    ),
  );
  await document.fonts.ready;
}

// ---- Felzenszwalb & Huttenlocher 1D/2D squared EDT (as in mapbox/tiny-sdf) ----
const INF = 1e20;
function edt1d(grid: Float64Array, offset: number, stride: number, length: number, f: Float64Array, v: Uint16Array, z: Float64Array) {
  v[0] = 0;
  z[0] = -INF;
  z[1] = INF;
  f[0] = grid[offset];
  for (let q = 1, k = 0, s = 0; q < length; q++) {
    f[q] = grid[offset + q * stride];
    const q2 = q * q;
    do {
      const r = v[k];
      s = (f[q] - f[r] + q2 - r * r) / (q - r) / 2;
    } while (s <= z[k] && --k > -1);
    k++;
    v[k] = q;
    z[k] = s;
    z[k + 1] = INF;
  }
  for (let q = 0, k = 0; q < length; q++) {
    while (z[k + 1] < q) k++;
    const r = v[k];
    const qr = q - r;
    grid[offset + q * stride] = f[r] + qr * qr;
  }
}
function edt(grid: Float64Array, w: number, h: number, f: Float64Array, v: Uint16Array, z: Float64Array) {
  for (let x = 0; x < w; x++) edt1d(grid, x, w, h, f, v, z);
  for (let y = 0; y < h; y++) edt1d(grid, y * w, 1, w, f, v, z);
}

export async function buildAtlas(
  entries: WordEntry[],
  onProgress: (p: number, label: string) => void,
): Promise<WordAtlas> {
  onProgress(0, 'loading Noto fonts');
  await loadFonts(entries);

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;

  // 1. measure & shelf-pack
  type Item = { key: string; lang: string; text: string; w: number; scale: number; x: number; y: number };
  const unique = new Map<string, Item>();
  const keys: string[] = [];
  for (const e of entries) {
    const key = `${familyFor(e.lang)}|${e.text}`;
    keys.push(key);
    if (unique.has(key)) continue;
    ctx.font = `500 ${FONT_PX}px "${familyFor(e.lang)}", "Noto Sans"`;
    const m = ctx.measureText(e.text);
    const tall = m.actualBoundingBoxAscent + m.actualBoundingBoxDescent;
    const scale = Math.min(1, (CELL_H - RADIUS * 2 - 2) / Math.max(1, tall));
    const w = Math.ceil((m.actualBoundingBoxLeft + m.actualBoundingBoxRight) * scale) + RADIUS * 2 + 2;
    unique.set(key, { key, lang: e.lang, text: e.text, w, scale, x: 0, y: 0 });
  }
  let x = 0;
  let y = 0;
  for (const it of unique.values()) {
    if (x + it.w > ATLAS_W) {
      x = 0;
      y += CELL_H;
    }
    it.x = x;
    it.y = y;
    x += it.w;
  }
  const usedH = y + CELL_H;
  let H = 256;
  while (H < usedH) H *= 2;
  const data = new Uint8Array(ATLAS_W * H);

  // 2. rasterise each word and convert to SDF
  const maxW = Math.max(...[...unique.values()].map((i) => i.w));
  canvas.width = maxW;
  canvas.height = CELL_H;
  const n = maxW * CELL_H;
  const outer = new Float64Array(n);
  const inner = new Float64Array(n);
  const f = new Float64Array(Math.max(maxW, CELL_H));
  const z = new Float64Array(Math.max(maxW, CELL_H) + 1);
  const v = new Uint16Array(Math.max(maxW, CELL_H));

  let done = 0;
  const items = [...unique.values()];
  for (const it of items) {
    const { w } = it;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.font = `500 ${FONT_PX}px "${familyFor(it.lang)}", "Noto Sans"`;
    ctx.direction = RTL.has(it.lang) ? 'rtl' : 'ltr';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#fff';
    const m = ctx.measureText(it.text);
    // centre the ink box inside the cell
    const inkH = (m.actualBoundingBoxAscent + m.actualBoundingBoxDescent) * it.scale;
    const baseY = (CELL_H - inkH) / 2 + m.actualBoundingBoxAscent * it.scale;
    ctx.setTransform(it.scale, 0, 0, it.scale, RADIUS + 1 + m.actualBoundingBoxLeft * it.scale, baseY);
    // with direction rtl + textAlign left the text still starts at x=0
    ctx.fillText(it.text, 0, 0);

    const img = ctx.getImageData(0, 0, w, CELL_H).data;
    for (let i = 0; i < w * CELL_H; i++) {
      const a = img[i * 4 + 3] / 255;
      if (a === 1) {
        outer[i] = 0;
        inner[i] = INF;
      } else if (a === 0) {
        outer[i] = INF;
        inner[i] = 0;
      } else {
        const d = 0.5 - a;
        outer[i] = d > 0 ? d * d : 0;
        inner[i] = d < 0 ? d * d : 0;
      }
    }
    edt(outer, w, CELL_H, f, v, z);
    edt(inner, w, CELL_H, f, v, z);
    for (let yy = 0; yy < CELL_H; yy++) {
      for (let xx = 0; xx < w; xx++) {
        const i = yy * w + xx;
        const d = Math.sqrt(outer[i]) - Math.sqrt(inner[i]);
        const val = 0.5 - d / (2 * RADIUS);
        data[(it.y + yy) * ATLAS_W + it.x + xx] = Math.max(0, Math.min(255, Math.round(val * 255)));
      }
    }
    done++;
    if (done % 60 === 0) {
      onProgress(done / items.length, 'baking SDF word atlas');
      await new Promise((r) => setTimeout(r, 0));
    }
  }

  const texture = new THREE.DataTexture(data, ATLAS_W, H, THREE.RedFormat, THREE.UnsignedByteType);
  texture.unpackAlignment = 1;
  texture.flipY = false;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 8;
  texture.colorSpace = THREE.NoColorSpace;
  texture.needsUpdate = true;

  const rects: AtlasRect[] = keys.map((k) => {
    const it = unique.get(k)!;
    return {
      uv: [it.x / ATLAS_W, it.y / H, (it.x + it.w) / ATLAS_W, (it.y + CELL_H) / H],
      aspect: it.w / CELL_H,
    };
  });
  onProgress(1, 'atlas ready');
  return { texture, rects };
}
