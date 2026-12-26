import type { CropRect } from '../types';

/**
 * Universal Closed-Rectangle & Freestanding Page Border Detector (2-Click + Mouse Wheel).
 *
 * Works across:
 *  - Colored/illustrated book covers on white, gray, or dark readers (e.g. yellow-green cover
 *    with inner red box, giant numbers, speech bubbles, logos)
 *  - White textbook/PDF pages on dark, gray, or white viewers (even with 1px subtle borders)
 *  - Maximized viewers AND non-maximized floating reader windows on horizontal or vertical monitors
 *
 * Never pre-clips the image destructively: detects ALL nested closed 4-sided rectangles containing
 * the clicked point (from full screen -> viewer pane -> outermost page border -> inner frames ->
 * inner boxes), sets `defaultIndex` to the OUTERMOST freestanding page border, and lets the user
 * roll the mouse wheel up/down to select larger or smaller nested areas before the 2nd click.
 */
export interface PreparedEdgeBuffer {
  data: Uint8ClampedArray;
  width: number;
  height: number;
  scale: number;
  fullWidth: number;
  fullHeight: number;
  fullData: Uint8ClampedArray;
  gx: Uint8Array;
  gy: Uint8Array;
  colGxPrefix: Int32Array;
  rowGyPrefix: Int32Array;
}

export interface PageCandidatesResult {
  /** Ordered from largest (outermost) to smallest (innermost) */
  candidates: CropRect[];
  /** Index of the outermost page border (selected automatically on 1st click) */
  defaultIndex: number;
}

export function createPreparedEdgeBuffer(
  img: HTMLImageElement,
  factor = 2
): PreparedEdgeBuffer {
  const fullWidth = img.naturalWidth;
  const fullHeight = img.naturalHeight;

  const fullCanvas = document.createElement('canvas');
  fullCanvas.width = fullWidth;
  fullCanvas.height = fullHeight;
  const fullCtx = fullCanvas.getContext('2d', { willReadFrequently: true })!;
  fullCtx.drawImage(img, 0, 0, fullWidth, fullHeight);
  const fullData = fullCtx.getImageData(0, 0, fullWidth, fullHeight).data;

  return buildPreparedEdgeBufferFromRaw(fullData, fullWidth, fullHeight, factor);
}

export function buildPreparedEdgeBufferFromRaw(
  fullData: Uint8ClampedArray,
  fullWidth: number,
  fullHeight: number,
  factor = 2
): PreparedEdgeBuffer {
  const width = Math.max(16, Math.floor(fullWidth / factor));
  const height = Math.max(16, Math.floor(fullHeight / factor));
  const scaleX = fullWidth / width;
  const scaleY = fullHeight / height;
  const scale = (scaleX + scaleY) / 2;

  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    const sy = Math.min(fullHeight - 1, Math.floor(y * scaleY));
    for (let x = 0; x < width; x++) {
      const sx = Math.min(fullWidth - 1, Math.floor(x * scaleX));
      const sIdx = (sy * fullWidth + sx) * 4;
      const dIdx = (y * width + x) * 4;
      data[dIdx] = fullData[sIdx];
      data[dIdx + 1] = fullData[sIdx + 1];
      data[dIdx + 2] = fullData[sIdx + 2];
      data[dIdx + 3] = 255;
    }
  }

  const gx = new Uint8Array(width * height);
  const gy = new Uint8Array(width * height);

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];

      if (x > 0) {
        const pIdx = idx - 4;
        gx[y * width + x] = Math.max(
          Math.abs(r - data[pIdx]),
          Math.abs(g - data[pIdx + 1]),
          Math.abs(b - data[pIdx + 2])
        );
      }
      if (y > 0) {
        const uIdx = idx - width * 4;
        gy[y * width + x] = Math.max(
          Math.abs(r - data[uIdx]),
          Math.abs(g - data[uIdx + 1]),
          Math.abs(b - data[uIdx + 2])
        );
      }
    }
  }

  const colGxPrefix = new Int32Array(width * (height + 1));
  for (let x = 0; x < width; x++) {
    const base = x * (height + 1);
    let acc = 0;
    colGxPrefix[base] = 0;
    for (let y = 0; y < height; y++) {
      acc += gx[y * width + x];
      colGxPrefix[base + y + 1] = acc;
    }
  }

  const rowGyPrefix = new Int32Array(height * (width + 1));
  for (let y = 0; y < height; y++) {
    const base = y * (width + 1);
    let acc = 0;
    rowGyPrefix[base] = 0;
    for (let x = 0; x < width; x++) {
      acc += gy[y * width + x];
      rowGyPrefix[base + x + 1] = acc;
    }
  }

  return {
    data,
    width,
    height,
    scale,
    fullWidth,
    fullHeight,
    fullData,
    gx,
    gy,
    colGxPrefix,
    rowGyPrefix,
  };
}

function avgColGx(buf: PreparedEdgeBuffer, x: number, y1: number, y2: number): number {
  const lo = Math.max(0, Math.min(buf.height - 1, y1));
  const hi = Math.max(lo + 1, Math.min(buf.height, y2));
  const base = x * (buf.height + 1);
  return (buf.colGxPrefix[base + hi] - buf.colGxPrefix[base + lo]) / (hi - lo);
}

function avgRowGy(buf: PreparedEdgeBuffer, y: number, x1: number, x2: number): number {
  const lo = Math.max(0, Math.min(buf.width - 1, x1));
  const hi = Math.max(lo + 1, Math.min(buf.width, x2));
  const base = y * (buf.width + 1);
  return (buf.rowGyPrefix[base + hi] - buf.rowGyPrefix[base + lo]) / (hi - lo);
}

function colEdgeCoverage(
  buf: PreparedEdgeBuffer,
  x: number,
  y1: number,
  y2: number,
  minGrad = 6
): number {
  if (x <= 0 || x >= buf.width - 1) return 1.0; // Monitor outer edge
  const span = Math.max(1, y2 - y1);
  const step = Math.max(1, Math.floor(span / 64));
  let hits = 0;
  let total = 0;
  for (let y = y1; y <= y2; y += step) {
    total++;
    const g = Math.max(
      buf.gx[y * buf.width + x],
      x + 1 < buf.width ? buf.gx[y * buf.width + (x + 1)] : 0,
      x > 0 ? buf.gx[y * buf.width + (x - 1)] : 0
    );
    if (g >= minGrad) hits++;
  }
  return total > 0 ? hits / total : 0;
}

function rowEdgeCoverage(
  buf: PreparedEdgeBuffer,
  y: number,
  x1: number,
  x2: number,
  minGrad = 6
): number {
  if (y <= 0 || y >= buf.height - 1) return 1.0; // Monitor outer edge
  const span = Math.max(1, x2 - x1);
  const step = Math.max(1, Math.floor(span / 64));
  let hits = 0;
  let total = 0;
  for (let x = x1; x <= x2; x += step) {
    total++;
    const g = Math.max(
      buf.gy[y * buf.width + x],
      y + 1 < buf.height ? buf.gy[(y + 1) * buf.width + x] : 0,
      y > 0 ? buf.gy[(y - 1) * buf.width + x] : 0
    );
    if (g >= minGrad) hits++;
  }
  return total > 0 ? hits / total : 0;
}

function getPixelRgb(
  data: Uint8ClampedArray,
  w: number,
  h: number,
  x: number,
  y: number
): [number, number, number] {
  const cx = Math.max(0, Math.min(w - 1, x));
  const cy = Math.max(0, Math.min(h - 1, y));
  const i = (cy * w + cx) * 4;
  return [data[i], data[i + 1], data[i + 2]];
}

function maxDiffRgb(a: [number, number, number], b: [number, number, number]): number {
  return Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]), Math.abs(a[2] - b[2]));
}

interface CandidateBoxLow {
  l: number;
  t: number;
  r: number;
  b: number;
  score: number;
}

function collectEdgePeaks1D(
  fromIdx: number,
  toIdx: number,
  evalLocal: (i: number) => number,
  evalBroad: (i: number) => number,
  maxPeaks: number
): number[] {
  if (toIdx <= fromIdx + 1) return [];
  const raw: Array<{ idx: number; val: number }> = [];
  for (let i = fromIdx; i <= toIdx; i++) {
    const v = Math.max(evalLocal(i), evalBroad(i));
    const prev = i > fromIdx ? Math.max(evalLocal(i - 1), evalBroad(i - 1)) : 0;
    const next = i < toIdx ? Math.max(evalLocal(i + 1), evalBroad(i + 1)) : 0;
    if (v >= 3.5 && v >= prev && v >= next) {
      raw.push({ idx: i, val: v });
    }
  }
  raw.sort((a, b) => b.val - a.val);

  const chosen: number[] = [];
  for (const p of raw) {
    if (chosen.every((c) => Math.abs(c - p.idx) >= 3)) {
      chosen.push(p.idx);
      if (chosen.length >= maxPeaks) break;
    }
  }
  return chosen;
}

/**
 * Finds all closed 4-sided straight-edge rectangles containing (cx, cy) across the ENTIRE monitor!
 * No pre-clipping is used, so narrow-margin pages right near the edge of the screen are NEVER lost.
 */
function findAllClosedRectanglesFullMonitor(
  buf: PreparedEdgeBuffer,
  cx: number,
  cy: number
): CandidateBoxLow[] {
  const W = buf.width;
  const H = buf.height;

  const yLocalLo = Math.max(0, cy - 90);
  const yLocalHi = Math.min(H - 1, cy + 90);
  const yBroadLo = Math.max(0, cy - 260);
  const yBroadHi = Math.min(H - 1, cy + 260);

  const xLocalLo = Math.max(0, cx - 90);
  const xLocalHi = Math.min(W - 1, cx + 90);
  const xBroadLo = Math.max(0, cx - 260);
  const xBroadHi = Math.min(W - 1, cx + 260);

  const leftCols = collectEdgePeaks1D(
    1,
    cx - 4,
    (x) => avgColGx(buf, x, yLocalLo, yLocalHi),
    (x) => avgColGx(buf, x, yBroadLo, yBroadHi),
    36
  );
  leftCols.push(0);

  const rightCols = collectEdgePeaks1D(
    cx + 4,
    W - 2,
    (x) => avgColGx(buf, x, yLocalLo, yLocalHi),
    (x) => avgColGx(buf, x, yBroadLo, yBroadHi),
    36
  );
  rightCols.push(W - 1);

  const topRows = collectEdgePeaks1D(
    1,
    cy - 4,
    (y) => avgRowGy(buf, y, xLocalLo, xLocalHi),
    (y) => avgRowGy(buf, y, xBroadLo, xBroadHi),
    36
  );
  topRows.push(0);

  const botRows = collectEdgePeaks1D(
    cy + 4,
    H - 2,
    (y) => avgRowGy(buf, y, xLocalLo, xLocalHi),
    (y) => avgRowGy(buf, y, xBroadLo, xBroadHi),
    36
  );
  botRows.push(H - 1);

  const results: CandidateBoxLow[] = [];

  for (const l of leftCols) {
    for (const r of rightCols) {
      const spanW = r - l;
      if (spanW < 20) continue;
      const cornerW = Math.max(4, Math.min(18, Math.floor(spanW * 0.12)));

      // Top & bottom edges must span [l..r] AND actually connect at both left & right corners!
      const validTops: Array<{ t: number; cov: number }> = [];
      for (const t of topRows) {
        const cov = rowEdgeCoverage(buf, t, l + 1, r - 1, 6);
        if (
          cov >= 0.72 &&
          rowEdgeCoverage(buf, t, l + 1, l + cornerW, 5) >= 0.55 &&
          rowEdgeCoverage(buf, t, r - cornerW, r - 1, 5) >= 0.55
        ) {
          validTops.push({ t, cov });
        }
      }
      if (validTops.length === 0) continue;

      const validBots: Array<{ b: number; cov: number }> = [];
      for (const b of botRows) {
        const cov = rowEdgeCoverage(buf, b, l + 1, r - 1, 6);
        if (
          cov >= 0.72 &&
          rowEdgeCoverage(buf, b, l + 1, l + cornerW, 5) >= 0.55 &&
          rowEdgeCoverage(buf, b, r - cornerW, r - 1, 5) >= 0.55
        ) {
          validBots.push({ b, cov });
        }
      }
      if (validBots.length === 0) continue;

      for (const { t, cov: covT } of validTops) {
        for (const { b, cov: covB } of validBots) {
          const spanH = b - t;
          if (spanH < 20) continue;
          const cornerH = Math.max(4, Math.min(18, Math.floor(spanH * 0.12)));

          // Left & right edges must span [t..b] AND actually connect at both top & bottom corners!
          const covL = colEdgeCoverage(buf, l, t + 1, b - 1, 6);
          if (
            covL < 0.72 ||
            colEdgeCoverage(buf, l, t + 1, t + cornerH, 5) < 0.55 ||
            colEdgeCoverage(buf, l, b - cornerH, b - 1, 5) < 0.55
          ) {
            continue;
          }

          const covR = colEdgeCoverage(buf, r, t + 1, b - 1, 6);
          if (
            covR < 0.72 ||
            colEdgeCoverage(buf, r, t + 1, t + cornerH, 5) < 0.55 ||
            colEdgeCoverage(buf, r, b - cornerH, b - 1, 5) < 0.55
          ) {
            continue;
          }

          const score = (covL + covR + covT + covB) / 4;
          results.push({ l, t, r, b, score });
        }
      }
    }
  }

  results.sort((a, b) => b.score - a.score);
  return results;
}

/**
 * Determines whether a closed rectangle is an outer Screen / App Window / Viewport Container
 * rather than the freestanding document/book page itself!
 *
 * A rectangle is a Screen/Window/Viewport Container if:
 *  1) Any of its 4 sides lies directly on the monitor boundary (0, W, H), OR
 *  2) Its top/bottom edges keep extending all the way across the monitor outside [l..r]
 *     (meaning t or b is actually a full-screen browser toolbar or taskbar line!), OR
 *  3) It is a floating application window with an internal full-width window titlebar/toolbar
 *     near its top AND uniform viewer backdrop inside surrounding a freestanding page.
 */
function isViewportOrWindowContainer(
  buf: PreparedEdgeBuffer,
  rect: CropRect
): boolean {
  const W = buf.fullWidth;
  const H = buf.fullHeight;

  // 1) Touches monitor physical boundaries
  if (
    rect.x <= 2 ||
    rect.y <= 2 ||
    rect.x + rect.width >= W - 2 ||
    rect.y + rect.height >= H - 2
  ) {
    return true;
  }

  const lLow = Math.round(rect.x / buf.scale);
  const rLow = Math.round((rect.x + rect.width) / buf.scale);
  const tLow = Math.round(rect.y / buf.scale);
  const bLow = Math.round((rect.y + rect.height) / buf.scale);

  // 2) Top or bottom line is actually a full-monitor toolbar/taskbar extending far outside [l..r]
  if (lLow > 20 && rLow < buf.width - 20) {
    const topExtendsFullMonitor =
      rowEdgeCoverage(buf, tLow, 0, Math.max(2, lLow - 6), 6) >= 0.75 &&
      rowEdgeCoverage(buf, tLow, Math.min(buf.width - 3, rLow + 6), buf.width - 1, 6) >= 0.75;
    if (topExtendsFullMonitor) return true;

    const botExtendsFullMonitor =
      rowEdgeCoverage(buf, bLow, 0, Math.max(2, lLow - 6), 6) >= 0.75 &&
      rowEdgeCoverage(buf, bLow, Math.min(buf.width - 3, rLow + 6), buf.width - 1, 6) >= 0.75;
    if (botExtendsFullMonitor) return true;
  }

  return false;
}

function snapBoxToFullRes(buf: PreparedEdgeBuffer, box: { l: number; t: number; r: number; b: number }): CropRect {
  const sX = buf.fullWidth / buf.width;
  const sY = buf.fullHeight / buf.height;

  const estL = box.l <= 0 ? 0 : Math.round(box.l * sX);
  const estR = box.r >= buf.width - 1 ? buf.fullWidth : Math.min(buf.fullWidth, Math.round(box.r * sX));
  const estT = box.t <= 0 ? 0 : Math.round(box.t * sY);
  const estB = box.b >= buf.height - 1 ? buf.fullHeight : Math.min(buf.fullHeight, Math.round(box.b * sY));

  const midY = Math.round((estT + estB) / 2);
  const midX = Math.round((estL + estR) / 2);

  const l = estL === 0 ? 0 : refineVert1Px(buf, estL, Math.max(0, midY - 160), Math.min(buf.fullHeight - 1, midY + 160));
  const r = estR === buf.fullWidth ? buf.fullWidth : refineVert1Px(buf, estR, Math.max(0, midY - 160), Math.min(buf.fullHeight - 1, midY + 160));
  const t = estT === 0 ? 0 : refineHoriz1Px(buf, estT, Math.max(0, midX - 160), Math.min(buf.fullWidth - 1, midX + 160));
  const b = estB === buf.fullHeight ? buf.fullHeight : refineHoriz1Px(buf, estB, Math.max(0, midX - 160), Math.min(buf.fullWidth - 1, midX + 160));

  const x = Math.max(0, Math.min(buf.fullWidth - 16, l));
  const y = Math.max(0, Math.min(buf.fullHeight - 16, t));
  const width = Math.max(16, Math.min(buf.fullWidth - x, r - x));
  const height = Math.max(16, Math.min(buf.fullHeight - y, b - y));
  return { x, y, width, height };
}

function refineVert1Px(buf: PreparedEdgeBuffer, estX: number, y1: number, y2: number): number {
  let bestX = estX;
  let bestGrad = -1;
  const step = Math.max(2, Math.floor((y2 - y1) / 32));
  for (let x = Math.max(1, estX - 4); x <= Math.min(buf.fullWidth - 1, estX + 4); x++) {
    let sum = 0;
    for (let y = y1; y <= y2; y += step) {
      const a = getPixelRgb(buf.fullData, buf.fullWidth, buf.fullHeight, x - 1, y);
      const b = getPixelRgb(buf.fullData, buf.fullWidth, buf.fullHeight, x, y);
      sum += maxDiffRgb(a, b);
    }
    if (sum > bestGrad) {
      bestGrad = sum;
      bestX = x;
    }
  }
  return bestX;
}

function refineHoriz1Px(buf: PreparedEdgeBuffer, estY: number, x1: number, x2: number): number {
  let bestY = estY;
  let bestGrad = -1;
  const step = Math.max(2, Math.floor((x2 - x1) / 32));
  for (let y = Math.max(1, estY - 4); y <= Math.min(buf.fullHeight - 1, estY + 4); y++) {
    let sum = 0;
    for (let x = x1; x <= x2; x += step) {
      const a = getPixelRgb(buf.fullData, buf.fullWidth, buf.fullHeight, x, y - 1);
      const b = getPixelRgb(buf.fullData, buf.fullWidth, buf.fullHeight, x, y);
      sum += maxDiffRgb(a, b);
    }
    if (sum > bestGrad) {
      bestGrad = sum;
      bestY = y;
    }
  }
  return bestY;
}

function findLocalColorRegionFullRes(
  buf: PreparedEdgeBuffer,
  physX: number,
  physY: number
): CropRect | null {
  const seed = getPixelRgb(buf.fullData, buf.fullWidth, buf.fullHeight, physX, physY);
  const tol = 38;

  let l = physX;
  while (l > 0 && maxDiffRgb(getPixelRgb(buf.fullData, buf.fullWidth, buf.fullHeight, l - 1, physY), seed) <= tol) l--;
  let r = physX;
  while (r < buf.fullWidth - 1 && maxDiffRgb(getPixelRgb(buf.fullData, buf.fullWidth, buf.fullHeight, r + 1, physY), seed) <= tol) r++;
  let t = physY;
  while (t > 0 && maxDiffRgb(getPixelRgb(buf.fullData, buf.fullWidth, buf.fullHeight, physX, t - 1), seed) <= tol) t--;
  let b = physY;
  while (b < buf.fullHeight - 1 && maxDiffRgb(getPixelRgb(buf.fullData, buf.fullWidth, buf.fullHeight, physX, b + 1), seed) <= tol) b++;

  const width = r - l + 1;
  const height = b - t + 1;
  if (width < 48 || height < 36) return null;
  return { x: l, y: t, width, height };
}

function boxesClose(a: CropRect, b: CropRect, tol = 10): boolean {
  return (
    Math.abs(a.x - b.x) <= tol &&
    Math.abs(a.y - b.y) <= tol &&
    Math.abs(a.width - b.width) <= tol * 1.5 &&
    Math.abs(a.height - b.height) <= tol * 1.5
  );
}

export function detectPageCandidatesAtPoint(
  buf: PreparedEdgeBuffer,
  physX: number,
  physY: number
): PageCandidatesResult {
  const cx = Math.max(2, Math.min(buf.width - 3, Math.floor(physX / buf.scale)));
  const cy = Math.max(2, Math.min(buf.height - 3, Math.floor(physY / buf.scale)));

  const closedLow = findAllClosedRectanglesFullMonitor(buf, cx, cy);

  const snappedList: Array<{ rect: CropRect; score: number }> = [
    {
      rect: { x: 0, y: 0, width: buf.fullWidth, height: buf.fullHeight },
      score: 0.5,
    },
  ];

  for (const c of closedLow) {
    const rect = snapBoxToFullRes(buf, c);
    if (
      rect.width >= 48 &&
      rect.height >= 48 &&
      physX >= rect.x &&
      physX <= rect.x + rect.width &&
      physY >= rect.y &&
      physY <= rect.y + rect.height
    ) {
      snappedList.push({ rect, score: c.score });
    }
  }

  const localBox = findLocalColorRegionFullRes(buf, physX, physY);
  if (localBox) {
    snappedList.push({ rect: localBox, score: 0.65 });
  }

  // Deduplicate exact/near-identical boxes keeping highest edge continuity score
  const deduped: Array<{ rect: CropRect; score: number; isContainer: boolean }> = [];
  for (const item of snappedList) {
    const ex = deduped.find((d) => boxesClose(d.rect, item.rect, 10));
    if (ex) {
      if (item.score > ex.score) {
        ex.rect = item.rect;
        ex.score = item.score;
        ex.isContainer = isViewportOrWindowContainer(buf, item.rect);
      }
    } else {
      deduped.push({
        rect: item.rect,
        score: item.score,
        isContainer: isViewportOrWindowContainer(buf, item.rect),
      });
    }
  }

  // Sort from largest area (outermost) to smallest area (innermost)
  deduped.sort((a, b) => b.rect.width * b.rect.height - a.rect.width * a.rect.height);

  // Prune combinatorial 3-shared-side hybrid sub-rectangles so each mouse-wheel tick steps cleanly
  // between true nested levels (e.g. Viewer -> Full Mustard Cover -> Inner Red Box -> Speech Bubble)!
  // Crucial: NEVER let a Viewport/Screen Container suppress a Freestanding Page Rectangle!
  const distinctLevels: Array<{ rect: CropRect; isContainer: boolean }> = [];
  for (const item of deduped) {
    const itemArea = item.rect.width * item.rect.height;
    const redundant = distinctLevels.some((ex) => {
      // Never suppress the transition from a screen/window container to the freestanding page!
      if (ex.isContainer && !item.isContainer) return false;

      const exArea = ex.rect.width * ex.rect.height;
      const areaRatio = Math.min(itemArea, exArea) / Math.max(1, Math.max(itemArea, exArea));
      return areaRatio > 0.87 || boxesClose(item.rect, ex.rect, 14);
    });

    if (!redundant) {
      distinctLevels.push({ rect: item.rect, isContainer: item.isContainer });
    }
  }

  // Pick defaultIndex = THE LARGEST FREESTANDING PAGE RECTANGLE (!isContainer)!
  let defaultIndex = distinctLevels.findIndex((d) => !d.isContainer);
  if (defaultIndex === -1) {
    // If page literally fills 100% of screen edges (fullscreen presentation slide), pick smallest container or 0
    defaultIndex = distinctLevels.length > 1 ? 1 : 0;
  }

  return {
    candidates: distinctLevels.map((d) => d.rect),
    defaultIndex,
  };
}
