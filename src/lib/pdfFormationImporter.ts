import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { FormationSet, Personnel, PersonnelPose } from './types';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export interface RawDetectedDot {
  cx: number;
  cy: number;
  radius: number;
  hex: string;
  r: number;
  g: number;
  b: number;
  /** Probability/similarity score per digit string ("1".."N") */
  charCount: 1 | 2;
  glyphScores: Map<string, number>;
}

export interface ImportedFormationPage {
  pageNumber: number;
  name: string;
  thumbnailDataUrl: string;
  posesByLabel: Record<string, { x: number; y: number }>;
  dotCount: number;
}

export interface ImportedFormationPdfResult {
  suggestedTitle: string;
  pageCount: number;
  detectedMemberCount: number;
  detectedColor: string;
  labels: string[];
  pages: ImportedFormationPage[];
  warnings: string[];
  sourceSummary: string;
  fieldWidth: number;
  fieldHeight: number;
}

export type MarkerColorMode = 'pdf' | 'sky' | 'palette';

const PALETTE_COLORS = [
  '#38BDF8',
  '#8B5CF6',
  '#EC4899',
  '#10B981',
  '#F59E0B',
  '#06B6D4',
  '#6366F1',
  '#F43F5E',
];

function rgbToHex(r: number, g: number, b: number): string {
  const c = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
  return `#${c(r)}${c(g)}${c(b)}`.toUpperCase();
}

function rgbToHsv(r: number, g: number, b: number): { h: number; s: number; v: number } {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;
  const s = max === 0 ? 0 : d / max;
  const v = max;
  let h = 0;
  if (d !== 0) {
    if (max === rn) h = ((gn - bn) / d) % 6;
    else if (max === gn) h = (bn - rn) / d + 2;
    else h = (rn - gn) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  return { h, s, v };
}

// ─── Offline Sans-Serif Digit Template Library (0..9) ───
const TMPL_W = 14;
const TMPL_H = 20;

interface DigitTemplate {
  digit: string;
  vec: Float32Array;
  aspect: number; // width / height of original tight glyph bbox
}

let cachedTemplates: DigitTemplate[] | null = null;

function blurAndNormalize(grid: Float32Array, w: number, h: number): Float32Array {
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let sum = 0;
      let wt = 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
          const k = dx === 0 && dy === 0 ? 4 : dx === 0 || dy === 0 ? 2 : 1;
          sum += grid[ny * w + nx] * k;
          wt += k;
        }
      }
      out[y * w + x] = sum / wt;
    }
  }
  // L2-normalize for cosine similarity
  let mag = 0;
  for (let i = 0; i < out.length; i++) mag += out[i] * out[i];
  mag = Math.sqrt(mag) || 1;
  for (let i = 0; i < out.length; i++) out[i] /= mag;
  return out;
}

function rasterizeGlyphToVector(
  src: Uint8Array,
  srcW: number,
  srcH: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number
): { vec: Float32Array; aspect: number } {
  const bw = Math.max(1, x1 - x0 + 1);
  const bh = Math.max(1, y1 - y0 + 1);
  const aspect = bw / bh;
  const grid = new Float32Array(TMPL_W * TMPL_H);

  // Fit inside TMPL_W x TMPL_H preserving aspect ratio with 1px inner pad
  const availW = TMPL_W - 2;
  const availH = TMPL_H - 2;
  const scale = Math.min(availW / bw, availH / bh);
  const drawW = Math.max(1, bw * scale);
  const drawH = Math.max(1, bh * scale);
  const offX = (TMPL_W - drawW) / 2;
  const offY = (TMPL_H - drawH) / 2;

  for (let ty = 0; ty < TMPL_H; ty++) {
    const syF = (ty + 0.5 - offY) / scale + y0 - 0.5;
    if (syF < y0 - 0.5 || syF > y1 + 0.5) continue;
    const sy0 = Math.max(0, Math.min(srcH - 1, Math.floor(syF)));
    const sy1 = Math.max(0, Math.min(srcH - 1, sy0 + 1));
    const fy = Math.max(0, Math.min(1, syF - sy0));

    for (let tx = 0; tx < TMPL_W; tx++) {
      const sxF = (tx + 0.5 - offX) / scale + x0 - 0.5;
      if (sxF < x0 - 0.5 || sxF > x1 + 0.5) continue;
      const sx0 = Math.max(0, Math.min(srcW - 1, Math.floor(sxF)));
      const sx1 = Math.max(0, Math.min(srcW - 1, sx0 + 1));
      const fx = Math.max(0, Math.min(1, sxF - sx0));

      const v00 = src[sy0 * srcW + sx0];
      const v10 = src[sy0 * srcW + sx1];
      const v01 = src[sy1 * srcW + sx0];
      const v11 = src[sy1 * srcW + sx1];
      const val =
        (v00 * (1 - fx) + v10 * fx) * (1 - fy) +
        (v01 * (1 - fx) + v11 * fx) * fy;
      grid[ty * TMPL_W + tx] = val / 255;
    }
  }

  return { vec: blurAndNormalize(grid, TMPL_W, TMPL_H), aspect };
}

function getDigitTemplates(): DigitTemplate[] {
  if (cachedTemplates) return cachedTemplates;
  const templates: DigitTemplate[] = [];
  const c = document.createElement('canvas');
  c.width = 48;
  c.height = 48;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;

  const fontVariants = [
    '500 28px Roboto, "Helvetica Neue", Arial, sans-serif',
    '600 28px "Plus Jakarta Sans", Arial, sans-serif',
    '700 28px Arial, sans-serif',
  ];

  for (const font of fontVariants) {
    for (let d = 0; d <= 9; d++) {
      const digit = String(d);
      ctx.clearRect(0, 0, 48, 48);
      ctx.fillStyle = '#FFFFFF';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = font;
      ctx.fillText(digit, 24, 24);
      const data = ctx.getImageData(0, 0, 48, 48).data;
      const gray = new Uint8Array(48 * 48);
      let x0 = 48;
      let y0 = 48;
      let x1 = 0;
      let y1 = 0;
      for (let y = 0; y < 48; y++) {
        for (let x = 0; x < 48; x++) {
          const a = data[(y * 48 + x) * 4 + 3];
          gray[y * 48 + x] = a;
          if (a > 90) {
            if (x < x0) x0 = x;
            if (x > x1) x1 = x;
            if (y < y0) y0 = y;
            if (y > y1) y1 = y;
          }
        }
      }
      if (x1 > x0 && y1 > y0) {
        const { vec, aspect } = rasterizeGlyphToVector(gray, 48, 48, x0, y0, x1, y1);
        templates.push({ digit, vec, aspect });
      }
    }
  }
  cachedTemplates = templates;
  return templates;
}

function scoreSingleGlyph(vec: Float32Array, aspect: number): Record<string, number> {
  const templates = getDigitTemplates();
  const best: Record<string, number> = {};
  for (let d = 0; d <= 9; d++) best[String(d)] = -1;

  for (const tmpl of templates) {
    let dot = 0;
    for (let i = 0; i < vec.length; i++) dot += vec[i] * tmpl.vec[i];
    // Mild aspect-ratio penalty helps cleanly distinguish narrow '1' from '7' / '4' / '0'
    const aspectDiff = Math.abs(Math.log((aspect + 0.05) / (tmpl.aspect + 0.05)));
    const score = dot - aspectDiff * 0.22;
    if (score > best[tmpl.digit]) {
      best[tmpl.digit] = score;
    }
  }
  return best;
}

/**
 * Extracts white digit glyph(s) inside a detected colored circular marker
 * and computes similarity scores for every candidate label "1".."maxLabel".
 */
function analyzeMarkerDigits(
  imgData: ImageData,
  cx: number,
  cy: number,
  radius: number,
  fillRgb: [number, number, number],
  maxCandidateLabel: number
): { charCount: 1 | 2; scores: Map<string, number> } {
  const { width, height, data } = imgData;
  const rInner = Math.max(5, Math.floor(radius * 0.78));
  const xStart = Math.max(0, Math.floor(cx - rInner));
  const xEnd = Math.min(width - 1, Math.ceil(cx + rInner));
  const yStart = Math.max(0, Math.floor(cy - rInner));
  const yEnd = Math.min(height - 1, Math.ceil(cy + rInner));

  const pw = xEnd - xStart + 1;
  const ph = yEnd - yStart + 1;
  const gray = new Uint8Array(pw * ph);
  const bgLum = (fillRgb[0] + fillRgb[1] + fillRgb[2]) / 3;

  for (let y = yStart; y <= yEnd; y++) {
    for (let x = xStart; x <= xEnd; x++) {
      if (Math.hypot(x - cx, y - cy) > radius * 0.8) continue;
      const i = (y * width + x) * 4;
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      // Whiteness score relative to marker fill color
      const minC = Math.min(r, g, b);
      const lum = (r + g + b) / 3;
      const { s } = rgbToHsv(r, g, b);
      // Strong white foreground pixels inside a saturated colored dot
      const wScore = Math.max(
        0,
        Math.min(
          255,
          ((lum - bgLum * 0.92) * 2.1 + (1 - s) * 145 + (minC - 80) * 0.9) * 0.6
        )
      );
      const idx = (y - yStart) * pw + (x - xStart);
      gray[idx] = s < 0.56 && lum > Math.max(132, bgLum + 26) ? Math.round(wScore) : 0;
    }
  }

  // Extract connected white glyph components
  const visited = new Uint8Array(pw * ph);
  interface Comp {
    x0: number;
    y0: number;
    x1: number;
    y1: number;
    area: number;
  }
  const comps: Comp[] = [];
  for (let y = 0; y < ph; y++) {
    for (let x = 0; x < pw; x++) {
      const idx = y * pw + x;
      if (visited[idx] || gray[idx] < 95) continue;
      const stack = [idx];
      visited[idx] = 1;
      let x0 = x;
      let x1 = x;
      let y0 = y;
      let y1 = y;
      let area = 0;
      while (stack.length > 0) {
        const cur = stack.pop()!;
        const cx2 = cur % pw;
        const cy2 = (cur - cx2) / pw;
        area++;
        if (cx2 < x0) x0 = cx2;
        if (cx2 > x1) x1 = cx2;
        if (cy2 < y0) y0 = cy2;
        if (cy2 > y1) y1 = cy2;
        const nbs = [
          cx2 > 0 ? cur - 1 : -1,
          cx2 < pw - 1 ? cur + 1 : -1,
          cy2 > 0 ? cur - pw : -1,
          cy2 < ph - 1 ? cur + pw : -1,
        ];
        for (const n of nbs) {
          if (n >= 0 && !visited[n] && gray[n] >= 95) {
            visited[n] = 1;
            stack.push(n);
          }
        }
      }
      if (area >= 4 && y1 - y0 >= 3) {
        comps.push({ x0, y0, x1, y1, area });
      }
    }
  }

  // Sort left-to-right & split wide merged double-digit component via vertical projection valley
  comps.sort((a, b) => a.x0 - b.x0);
  const finalBoxes: Array<{ x0: number; y0: number; x1: number; y1: number }> = [];
  for (const comp of comps) {
    const bw = comp.x1 - comp.x0 + 1;
    const bh = comp.y1 - comp.y0 + 1;
    if (bw / bh > 0.96 && bw >= 8) {
      // Find lowest vertical ink column in central 40%
      const midStart = comp.x0 + Math.floor(bw * 0.3);
      const midEnd = comp.x0 + Math.ceil(bw * 0.7);
      let bestSplit = Math.round((comp.x0 + comp.x1) / 2);
      let minInk = Infinity;
      for (let x = midStart; x <= midEnd; x++) {
        let ink = 0;
        for (let y = comp.y0; y <= comp.y1; y++) ink += gray[y * pw + x];
        if (ink < minInk) {
          minInk = ink;
          bestSplit = x;
        }
      }
      finalBoxes.push({ x0: comp.x0, y0: comp.y0, x1: bestSplit - 1, y1: comp.y1 });
      finalBoxes.push({ x0: bestSplit + 1, y0: comp.y0, x1: comp.x1, y1: comp.y1 });
    } else {
      finalBoxes.push({ x0: comp.x0, y0: comp.y0, x1: comp.x1, y1: comp.y1 });
    }
  }

  // Keep up to 2 largest components left-to-right
  if (finalBoxes.length > 2) {
    finalBoxes.sort((a, b) => (b.x1 - b.x0 + 1) * (b.y1 - b.y0 + 1) - (a.x1 - a.x0 + 1) * (a.y1 - a.y0 + 1));
    finalBoxes.length = 2;
    finalBoxes.sort((a, b) => a.x0 - b.x0);
  }

  const scores = new Map<string, number>();
  if (finalBoxes.length === 0) {
    return { charCount: 1, scores };
  }

  if (finalBoxes.length === 1) {
    const b = finalBoxes[0];
    const g0 = rasterizeGlyphToVector(gray, pw, ph, b.x0, b.y0, b.x1, b.y1);
    const s0 = scoreSingleGlyph(g0.vec, g0.aspect);
    for (let n = 1; n <= Math.min(9, maxCandidateLabel); n++) {
      scores.set(String(n), s0[String(n)] ?? -1);
    }
    return { charCount: 1, scores };
  }

  // Two digits detected
  const b0 = finalBoxes[0];
  const b1 = finalBoxes[1];
  const g0 = rasterizeGlyphToVector(gray, pw, ph, b0.x0, b0.y0, b0.x1, b0.y1);
  const g1 = rasterizeGlyphToVector(gray, pw, ph, b1.x0, b1.y0, b1.x1, b1.y1);
  const s0 = scoreSingleGlyph(g0.vec, g0.aspect);
  const s1 = scoreSingleGlyph(g1.vec, g1.aspect);
  for (let n = 10; n <= maxCandidateLabel; n++) {
    const lbl = String(n);
    const d0 = lbl[0];
    const d1 = lbl[1];
    scores.set(lbl, ((s0[d0] ?? -1) + (s1[d1] ?? -1)) / 2);
  }
  return { charCount: 2, scores };
}

/**
 * Finds the rectangular stage area inside a rendered blocking PDF page.
 * Works accurately with ArrangeUs dark rounded stage boxes AND fallback white-margin blocking charts.
 */
function detectStageBounds(
  imgData: ImageData
): { x0: number; y0: number; x1: number; y1: number; width: number; height: number } {
  const { width, height, data } = imgData;
  const rowCounts = new Uint32Array(height);
  const colCounts = new Uint32Array(width);

  // Dark stage background pixels (ArrangeUs uses #2a2a2c .. #3d3d40)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const a = data[i + 3];
      if (a < 200) continue;
      const lum = (r + g + b) / 3;
      const { s } = rgbToHsv(r, g, b);
      // Either dark neutral stage floor OR saturated dancer dot inside stage
      if ((lum >= 18 && lum <= 115 && s < 0.25) || (s > 0.36 && lum > 60)) {
        rowCounts[y]++;
        colCounts[x]++;
      }
    }
  }

  let y0 = 0;
  let y1 = height - 1;
  let x0 = 0;
  let x1 = width - 1;
  const rowThr = width * 0.32;
  const colThr = height * 0.32;

  while (y0 < height && rowCounts[y0] < rowThr) y0++;
  while (y1 > y0 && rowCounts[y1] < rowThr) y1--;
  while (x0 < width && colCounts[x0] < colThr) x0++;
  while (x1 > x0 && colCounts[x1] < colThr) x1--;

  // Sanity fallback if page has a light/white stage background
  if (x1 - x0 < width * 0.35 || y1 - y0 < height * 0.25) {
    return {
      x0: Math.round(width * 0.04),
      y0: Math.round(height * 0.14),
      x1: Math.round(width * 0.9),
      y1: Math.round(height * 0.88),
      width: Math.round(width * 0.86),
      height: Math.round(height * 0.74),
    };
  }

  return { x0, y0, x1, y1, width: x1 - x0 + 1, height: y1 - y0 + 1 };
}

/**
 * Detects all circular colored dancer markers inside the stage bounds.
 */
function detectCircularMarkers(
  imgData: ImageData,
  stage: { x0: number; y0: number; x1: number; y1: number; width: number; height: number }
): RawDetectedDot[] {
  const { width, height, data } = imgData;
  const vis = new Uint8Array(width * height);
  const rawBlobs: Array<{
    cx: number;
    cy: number;
    bw: number;
    bh: number;
    area: number;
    r: number;
    g: number;
    b: number;
  }> = [];

  // Exclude outer 4px thin border line of the stage frame
  const sx0 = stage.x0 + 4;
  const sx1 = stage.x1 - 4;
  const sy0 = stage.y0 + 4;
  const sy1 = stage.y1 - 4;

  // Dynamic size bounds relative to stage width (works across any resolution / zoom)
  const minDim = Math.max(10, stage.width * 0.012);
  const maxDim = Math.max(40, stage.width * 0.085);

  for (let y = sy0; y <= sy1; y++) {
    for (let x = sx0; x <= sx1; x++) {
      const idx = y * width + x;
      if (vis[idx]) continue;
      const pi = idx * 4;
      const r = data[pi];
      const g = data[pi + 1];
      const b = data[pi + 2];
      const { s, v } = rgbToHsv(r, g, b);
      if (s < 0.35 || v < 0.32) continue;

      // BFS flood-fill connected saturated marker ring (white digits inside are bridged easily since outer circle is connected)
      const queue = [idx];
      vis[idx] = 1;
      let sumX = 0;
      let sumY = 0;
      let sumR = 0;
      let sumG = 0;
      let sumB = 0;
      let area = 0;
      let minX = x;
      let maxX = x;
      let minY = y;
      let maxY = y;

      while (queue.length > 0) {
        const cur = queue.pop()!;
        const cx = cur % width;
        const cy = (cur - cx) / width;
        const cpi = cur * 4;
        sumX += cx;
        sumY += cy;
        sumR += data[cpi];
        sumG += data[cpi + 1];
        sumB += data[cpi + 2];
        area++;
        if (cx < minX) minX = cx;
        if (cx > maxX) maxX = cx;
        if (cy < minY) minY = cy;
        if (cy > maxY) maxY = cy;

        const nbs = [
          cx > sx0 ? cur - 1 : -1,
          cx < sx1 ? cur + 1 : -1,
          cy > sy0 ? cur - width : -1,
          cy < sy1 ? cur + width : -1,
        ];
        for (const n of nbs) {
          if (n >= 0 && !vis[n]) {
            const npi = n * 4;
            const hsv = rgbToHsv(data[npi], data[npi + 1], data[npi + 2]);
            if (hsv.s >= 0.3 && hsv.v >= 0.28) {
              vis[n] = 1;
              queue.push(n);
            }
          }
        }
      }

      const bw = maxX - minX + 1;
      const bh = maxY - minY + 1;
      const aspect = bw / Math.max(1, bh);
      // Filter strictly to circular markers (rejects thin frame borders & text specks)
      if (
        bw >= minDim &&
        bh >= minDim &&
        bw <= maxDim &&
        bh <= maxDim &&
        aspect >= 0.65 &&
        aspect <= 1.5 &&
        area >= bw * bh * 0.28
      ) {
        rawBlobs.push({
          cx: (minX + maxX) / 2,
          cy: (minY + maxY) / 2,
          bw,
          bh,
          area,
          r: sumR / area,
          g: sumG / area,
          b: sumB / area,
        });
      }
    }
  }

  // Filter out outliers far from median marker diameter (if there are >= 3 markers)
  let filtered = rawBlobs;
  if (rawBlobs.length >= 3) {
    const diams = rawBlobs.map((bl) => (bl.bw + bl.bh) / 2).sort((a, b) => a - b);
    const medD = diams[Math.floor(diams.length / 2)];
    filtered = rawBlobs.filter((bl) => {
      const d = (bl.bw + bl.bh) / 2;
      return d >= medD * 0.62 && d <= medD * 1.48;
    });
  }

  // Score white digits inside each detected circle
  const maxCandidate = Math.max(25, filtered.length + 5);
  return filtered.map((bl) => {
    const radius = (bl.bw + bl.bh) / 4;
    const { charCount, scores } = analyzeMarkerDigits(
      imgData,
      bl.cx,
      bl.cy,
      radius,
      [bl.r, bl.g, bl.b],
      maxCandidate
    );
    return {
      cx: bl.cx,
      cy: bl.cy,
      radius,
      hex: rgbToHex(bl.r, bl.g, bl.b),
      r: bl.r,
      g: bl.g,
      b: bl.b,
      charCount,
      glyphScores: scores,
    };
  });
}

/**
 * Globally assigns unique dancer labels ("1".."N") to all detected circular markers on a page.
 * Uses OCR similarity + smooth previous-page proximity fallback for any ambiguous marker.
 */
function assignUniqueLabels(
  dots: RawDetectedDot[],
  canonicalLabels: string[],
  prevNormPoses: Record<string, { x: number; y: number }> | null,
  toNorm: (cx: number, cy: number) => { x: number; y: number }
): Record<string, { x: number; y: number }> {
  const result: Record<string, { x: number; y: number }> = {};
  const assignedDots = new Set<number>();
  const assignedLabels = new Set<string>();

  // Build candidate score pairs combining OCR similarity + smooth proximity prior (if previous page exists)
  const pairs: Array<{ dotIdx: number; label: string; score: number }> = [];
  for (let i = 0; i < dots.length; i++) {
    const dot = dots[i];
    const norm = toNorm(dot.cx, dot.cy);
    for (const label of canonicalLabels) {
      // Match digit length cleanly (1-digit blobs -> "1".."9", 2-digit blobs -> "10".."60")
      if (label.length !== dot.charCount) continue;
      const ocrScore = dot.glyphScores.get(label) ?? -0.5;
      let bonus = 0;
      if (prevNormPoses && prevNormPoses[label]) {
        const dist = Math.hypot(norm.x - prevNormPoses[label].x, norm.y - prevNormPoses[label].y);
        // Gentle motion continuity prior helps disambiguate tricky fonts like 6/8 or 3/8
        bonus = Math.max(-0.18, 0.14 - dist * 0.04);
      }
      pairs.push({ dotIdx: i, label, score: ocrScore + bonus });
    }
  }

  pairs.sort((a, b) => b.score - a.score);
  for (const p of pairs) {
    if (assignedDots.has(p.dotIdx) || assignedLabels.has(p.label)) continue;
    assignedDots.add(p.dotIdx);
    assignedLabels.add(p.label);
    result[p.label] = toNorm(dots[p.dotIdx].cx, dots[p.dotIdx].cy);
  }

  // Fallback: assign any remaining dots by nearest previous-page position (or remaining label order)
  const remDots = dots.map((d, i) => i).filter((i) => !assignedDots.has(i));
  const remLabels = canonicalLabels.filter((l) => !assignedLabels.has(l));

  if (remDots.length > 0 && remLabels.length > 0) {
    if (prevNormPoses) {
      const distPairs: Array<{ dotIdx: number; label: string; dist: number }> = [];
      for (const di of remDots) {
        const norm = toNorm(dots[di].cx, dots[di].cy);
        for (const lbl of remLabels) {
          const prev = prevNormPoses[lbl];
          if (!prev) continue;
          distPairs.push({ dotIdx: di, label: lbl, dist: Math.hypot(norm.x - prev.x, norm.y - prev.y) });
        }
      }
      distPairs.sort((a, b) => a.dist - b.dist);
      for (const p of distPairs) {
        if (assignedDots.has(p.dotIdx) || assignedLabels.has(p.label)) continue;
        assignedDots.add(p.dotIdx);
        assignedLabels.add(p.label);
        result[p.label] = toNorm(dots[p.dotIdx].cx, dots[p.dotIdx].cy);
      }
    }

    // Final catch-all for any still unassigned dot
    const leftDots = dots.map((d, i) => i).filter((i) => !assignedDots.has(i));
    const leftLabels = canonicalLabels.filter((l) => !assignedLabels.has(l));
    for (let k = 0; k < Math.min(leftDots.length, leftLabels.length); k++) {
      result[leftLabels[k]] = toNorm(dots[leftDots[k]].cx, dots[leftDots[k]].cy);
    }
  }

  return result;
}

function roundToQuarter(v: number): number {
  return Math.round(v * 4) / 4;
}

function cleanFileNameToTitle(fileName: string): string {
  return fileName
    .replace(/\.pdf$/i, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\b\w/g, (m) => m.toUpperCase());
}

/**
 * Parses a multi-page ArrangeUs / Stage Blocking PDF into structured Vafor3d formation steps.
 * Runs 100% locally in the browser with zero external API calls.
 */
export async function parseFormationPdf(
  file: File,
  options?: {
    targetFieldWidth?: number;
    targetFieldHeight?: number;
    onProgress?: (page: number, total: number) => void;
  }
): Promise<ImportedFormationPdfResult> {
  const fieldW = options?.targetFieldWidth ?? 22;
  const fieldH = options?.targetFieldHeight ?? 15;
  const buffer = await file.arrayBuffer();
  const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(buffer) });
  const pdf = await loadingTask.promise;
  const pageCount = pdf.numPages;

  const warnings: string[] = [];
  const rawPages: Array<{
    pageNumber: number;
    name: string;
    thumbnailDataUrl: string;
    dots: RawDetectedDot[];
    stage: { x0: number; y0: number; x1: number; y1: number; width: number; height: number };
  }> = [];

  const renderCanvas = document.createElement('canvas');
  const renderCtx = renderCanvas.getContext('2d', { willReadFrequently: true })!;
  const thumbCanvas = document.createElement('canvas');
  const thumbCtx = thumbCanvas.getContext('2d')!;

  let maxDots = 0;
  let sumR = 0;
  let sumG = 0;
  let sumB = 0;
  let colorSamples = 0;

  for (let p = 1; p <= pageCount; p++) {
    options?.onProgress?.(p, pageCount);
    const page = await pdf.getPage(p);

    // 1. Read formation title from PDF text layer (e.g. "Formation 1", "Formasi 2")
    let detectedName = `Step ${p}`;
    try {
      const tc = await page.getTextContent();
      const strings = tc.items
        .map((it) => ('str' in it ? it.str.trim() : ''))
        .filter((s) => s.length > 0);
      const joined = strings.join(' ');
      const titleMatch = joined.match(/\b(Formation|Formasi|Set|Step)\s*(\d+)\b/i);
      if (titleMatch) {
        detectedName = `${titleMatch[1]} ${titleMatch[2]}`;
      } else {
        const firstMeaningful = strings.find(
          (s) =>
            s.length >= 3 &&
            !/^(AUDIENCE|BACKSTAGE|DEPAN|BELAKANG|STAGE|GRID|\d+)$/i.test(s)
        );
        if (firstMeaningful) detectedName = firstMeaningful;
      }
    } catch {
      // ignore missing text layer
    }

    // 2. Render page at sharp native-friendly scale (cap max dim at 1600px for crisp speed)
    const baseVp = page.getViewport({ scale: 1 });
    const targetScale = Math.min(1.5, Math.max(0.9, 1300 / Math.max(baseVp.width, baseVp.height)));
    const vp = page.getViewport({ scale: targetScale });
    renderCanvas.width = Math.round(vp.width);
    renderCanvas.height = Math.round(vp.height);
    renderCtx.fillStyle = '#FFFFFF';
    renderCtx.fillRect(0, 0, renderCanvas.width, renderCanvas.height);

    await page.render({
      canvas: renderCanvas,
      canvasContext: renderCtx,
      viewport: vp,
    }).promise;

    const imgData = renderCtx.getImageData(0, 0, renderCanvas.width, renderCanvas.height);
    const stage = detectStageBounds(imgData);
    const dots = detectCircularMarkers(imgData, stage);

    if (dots.length === 0) {
      warnings.push(`Halaman ${p} (${detectedName}): tidak ditemukan titik peserta.`);
    }

    maxDots = Math.max(maxDots, dots.length);
    for (const d of dots) {
      sumR += d.r;
      sumG += d.g;
      sumB += d.b;
      colorSamples++;
    }

    // Compact preview thumbnail cropped to the stage box
    const thumbW = 240;
    const thumbH = Math.max(120, Math.round((stage.height / Math.max(1, stage.width)) * thumbW));
    thumbCanvas.width = thumbW;
    thumbCanvas.height = thumbH;
    thumbCtx.drawImage(
      renderCanvas,
      stage.x0,
      stage.y0,
      stage.width,
      stage.height,
      0,
      0,
      thumbW,
      thumbH
    );

    rawPages.push({
      pageNumber: p,
      name: detectedName,
      thumbnailDataUrl: thumbCanvas.toDataURL('image/jpeg', 0.72),
      dots,
      stage,
    });
  }

  if (maxDots === 0) {
    throw new Error(
      'Tidak ada marker peserta yang terdeteksi pada PDF. Pastikan file adalah ekspor formasi (contoh: ArrangeUs PDF) dengan titik peserta berwarna.'
    );
  }

  const canonicalLabels = Array.from({ length: maxDots }, (_, i) => String(i + 1));
  const detectedColor =
    colorSamples > 0 ? rgbToHex(sumR / colorSamples, sumG / colorSamples, sumB / colorSamples) : '#E92E67';

  // Second pass: globally assign unique labels "1".."maxDots" across pages with smooth tracking
  const pages: ImportedFormationPage[] = [];
  let prevPoses: Record<string, { x: number; y: number }> | null = null;

  for (const rp of rawPages) {
    const cxStage = (rp.stage.x0 + rp.stage.x1) / 2;
    const cyStage = (rp.stage.y0 + rp.stage.y1) / 2;
    const halfW = Math.max(1, rp.stage.width / 2);
    const halfH = Math.max(1, rp.stage.height / 2);

    const toFieldMeters = (px: number, py: number) => {
      const nx = (px - cxStage) / halfW; // -1 .. +1
      const ny = (cyStage - py) / halfH; // +1 (AUDIENCE) .. -1 (BACKSTAGE)
      const x = roundToQuarter(nx * (fieldW / 2));
      const y = roundToQuarter(ny * (fieldH / 2));
      return { x, y };
    };

    const posesByLabel = assignUniqueLabels(rp.dots, canonicalLabels, prevPoses, toFieldMeters);
    // Carry forward any missing label from previous page so roster stays intact
    if (prevPoses) {
      for (const lbl of canonicalLabels) {
        if (!posesByLabel[lbl] && prevPoses[lbl]) {
          posesByLabel[lbl] = { ...prevPoses[lbl] };
        }
      }
    }
    if (Object.keys(posesByLabel).length > 0) {
      prevPoses = posesByLabel;
    }

    pages.push({
      pageNumber: rp.pageNumber,
      name: rp.name,
      thumbnailDataUrl: rp.thumbnailDataUrl,
      posesByLabel,
      dotCount: rp.dots.length,
    });
  }

  return {
    suggestedTitle: cleanFileNameToTitle(file.name),
    pageCount,
    detectedMemberCount: maxDots,
    detectedColor,
    labels: canonicalLabels,
    pages,
    warnings,
    sourceSummary: `${pageCount} halaman · ${maxDots} peserta terdeteksi`,
    fieldWidth: fieldW,
    fieldHeight: fieldH,
  };
}

/**
 * Converts a parsed PDF result into ready-to-save Vafor3d Personnel[] & FormationSet[].
 */
export function buildProjectFromPdfImport(
  parsed: ImportedFormationPdfResult,
  options: {
    colorMode: MarkerColorMode;
    countsPerSet: number;
    importMode: 'all' | 'first';
    fieldWidth: number;
    fieldHeight: number;
  }
): { members: Personnel[]; sets: FormationSet[] } {
  const members: Personnel[] = parsed.labels.map((label, idx) => {
    const color =
      options.colorMode === 'pdf'
        ? parsed.detectedColor
        : options.colorMode === 'sky'
        ? '#38BDF8'
        : PALETTE_COLORS[idx % PALETTE_COLORS.length];
    return {
      id: `m-${label}`,
      label,
      code: label,
      name: `Peserta ${label}`,
      color,
      shape: 'circle',
      group: null,
      indexNumber: idx + 1,
    };
  });

  const scaleX = options.fieldWidth / Math.max(1, parsed.fieldWidth);
  const scaleY = options.fieldHeight / Math.max(1, parsed.fieldHeight);
  const sourcePages = options.importMode === 'first' ? parsed.pages.slice(0, 1) : parsed.pages;
  const safeCounts = Math.max(1, Math.min(64, Math.round(options.countsPerSet || 8)));

  const sets: FormationSet[] = sourcePages.map((pg, idx) => {
    const poses: Record<string, PersonnelPose> = {};
    for (const m of members) {
      const pt = pg.posesByLabel[m.label];
      const x = pt ? Number((pt.x * scaleX).toFixed(2)) : 0;
      const y = pt ? Number((pt.y * scaleY).toFixed(2)) : 0;
      poses[m.id] = {
        x,
        y,
        facing: 0, // Face AUDIENCE (+Y) by default
        isBackstage: y < -options.fieldHeight / 2,
      };
    }

    return {
      id: `pdf-set-${idx + 1}-${Date.now()}`,
      name: pg.name || `Formation ${idx + 1}`,
      command:
        idx === 0
          ? `Acuan awal dari PDF (${pg.name})`
          : `Transisi menuju ${pg.name} (acuan PDF)`,
      stepType: 'Formasi',
      counts: idx === 0 ? safeCounts : safeCounts,
      holdCounts: 0,
      poses,
      comments: [],
    };
  });

  return { members, sets };
}
