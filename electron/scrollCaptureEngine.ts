import path from 'path';
import { execFile } from 'child_process';
import { promisify } from 'util';
import sharp from 'sharp';
import { ensureLocalExecutableDir, getWinHelperPaths } from './paths';
import {
  PAPER_RATIOS,
  type CropRect,
  type ScrollCaptureConfig,
} from './types';

const execFileAsync = promisify(execFile);

export interface RawRgbFrame {
  data: Buffer; // 3-channel RGB (width * height * 3)
  width: number;
  height: number;
}

export interface ScrollShiftMatch {
  dy: number;
  stickyTop: number;
  stickyBottom: number;
  verified: boolean;
  didNotMove: boolean;
  matchError: number;
}

interface FrameRowProfiles {
  xStart: number;
  xEnd: number;
  rowLum: Float32Array;
  rowEnergy: Float32Array;
  segLum: Float32Array; // height * NUM_SEGS
  dominantPaperLum: number;
}

const NUM_SEGS = 8;

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

export async function sendNativeWheelScroll(
  physScreenX: number,
  physScreenY: number,
  wheelDelta: number,
  ensureWindowFocus = false
): Promise<{ escPressed: boolean }> {
  const helper = getWinHelperPaths();
  if (!helper.available) {
    throw new Error('Utilitário nativo win_scroll_helper.exe não encontrado.');
  }
  const localDir = ensureLocalExecutableDir('winhelper');
  const exe = path.join(localDir, 'win_scroll_helper.exe');
  const args = [
    'scroll',
    String(Math.round(physScreenX)),
    String(Math.round(physScreenY)),
    String(Math.round(wheelDelta)),
  ];
  if (ensureWindowFocus) {
    args.push('focus');
  }
  const { stdout } = await execFileAsync(exe, args, {
    timeout: 6000,
    windowsHide: true,
  });
  return { escPressed: stdout.trim().includes('ESC') };
}

export async function isNativeEscPressed(): Promise<boolean> {
  const helper = getWinHelperPaths();
  if (!helper.available) return false;
  try {
    const localDir = ensureLocalExecutableDir('winhelper');
    const exe = path.join(localDir, 'win_scroll_helper.exe');
    const { stdout } = await execFileAsync(exe, ['check-esc'], {
      timeout: 2000,
      windowsHide: true,
    });
    return stdout.trim() === '1';
  } catch {
    return false;
  }
}

export async function extractRgbFrame(
  fullDisplayPng: Buffer,
  rect: CropRect
): Promise<RawRgbFrame> {
  const { data, info } = await sharp(fullDisplayPng)
    .extract({
      left: rect.x,
      top: rect.y,
      width: rect.width,
      height: rect.height,
    })
    .flatten({ background: '#ffffff' })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  return {
    data,
    width: info.width,
    height: info.height,
  };
}

/**
 * Computes dense horizontal profiles for every row of `frame`, ignoring outer borders and
 * right-hand scrollbar thumbs:
 *  - `rowLum[y]`: mean luminance (0..255)
 *  - `rowEnergy[y]`: mean horizontal gradient |L(x) - L(x-2)| (0 on blank paper, high on text/graphics)
 *  - `segLum[y * 8 + s]`: 8 horizontal segment luminances so short 1-2 word lines still stand out clearly!
 */
function computeFrameRowProfiles(frame: RawRgbFrame): FrameRowProfiles {
  const W = frame.width;
  const H = frame.height;
  const xStart = Math.min(12, Math.floor(W * 0.05));
  const xEnd = Math.max(xStart + 16, W - Math.min(30, Math.floor(W * 0.08)));
  const span = Math.max(8, xEnd - xStart);

  const rowLum = new Float32Array(H);
  const rowEnergy = new Float32Array(H);
  const segLum = new Float32Array(H * NUM_SEGS);
  const lumSamples: number[] = [];

  for (let y = 0; y < H; y++) {
    const rowOff = y * W * 3;
    let lumSum = 0;
    let lumCount = 0;
    let gradSum = 0;
    let gradCount = 0;

    for (let s = 0; s < NUM_SEGS; s++) {
      const sx0 = xStart + Math.floor((span * s) / NUM_SEGS);
      const sx1 = Math.max(sx0 + 1, xStart + Math.floor((span * (s + 1)) / NUM_SEGS));
      let sSum = 0;
      let sCnt = 0;
      let prevL = -1;

      for (let x = sx0; x < sx1; x += 2) {
        const i = rowOff + x * 3;
        const l = (77 * frame.data[i] + 150 * frame.data[i + 1] + 29 * frame.data[i + 2]) >> 8;
        sSum += l;
        sCnt++;
        if (prevL >= 0) {
          gradSum += Math.abs(l - prevL);
          gradCount++;
        }
        prevL = l;
      }

      const sMean = sCnt > 0 ? sSum / sCnt : 255;
      segLum[y * NUM_SEGS + s] = sMean;
      lumSum += sSum;
      lumCount += sCnt;
    }

    const rMean = lumCount > 0 ? lumSum / lumCount : 255;
    rowLum[y] = rMean;
    rowEnergy[y] = gradCount > 0 ? gradSum / gradCount : 0;

    if (y % 4 === 0) {
      lumSamples.push(rMean);
    }
  }

  lumSamples.sort((a, b) => a - b);
  const dominantPaperLum =
    lumSamples.length > 0 ? lumSamples[Math.floor(lumSamples.length * 0.65)] : 255;

  return {
    xStart,
    xEnd,
    rowLum,
    rowEnergy,
    segLum,
    dominantPaperLum,
  };
}

/**
 * Dense RGB Mean Absolute Difference between `frameA` row `yA` and `frameB` row `yB`
 * sampling every 2nd pixel across `[xStart .. xEnd)` (catches every single character stem).
 */
function denseRowDiff(
  frameA: RawRgbFrame,
  yA: number,
  frameB: RawRgbFrame,
  yB: number,
  xStart: number,
  xEnd: number
): number {
  const W = frameA.width;
  const offA = yA * W * 3;
  const offB = yB * W * 3;
  let sum = 0;
  let count = 0;

  for (let x = xStart; x < xEnd; x += 2) {
    const iA = offA + x * 3;
    const iB = offB + x * 3;
    sum +=
      Math.abs(frameA.data[iA] - frameB.data[iB]) +
      Math.abs(frameA.data[iA + 1] - frameB.data[iB + 1]) +
      Math.abs(frameA.data[iA + 2] - frameB.data[iB + 2]);
    count += 3;
  }
  return count > 0 ? sum / count : 255;
}

/**
 * Fast motion check between two snapshots 85ms apart to verify that smooth-scroll inertia
 * (Chrome, Edge, PDF readers, Word) has completely come to rest before capturing/stitching!
 */
export function framesAreStationary(frameA: RawRgbFrame, frameB: RawRgbFrame): boolean {
  if (frameA.width !== frameB.width || frameA.height !== frameB.height) return false;
  const H = frameA.height;
  const W = frameA.width;
  const xStart = Math.min(12, Math.floor(W * 0.06));
  const xEnd = Math.max(xStart + 16, W - Math.min(30, Math.floor(W * 0.09)));

  let movingRows = 0;
  let checked = 0;
  for (let y = Math.floor(H * 0.06); y < Math.floor(H * 0.94); y += 6) {
    checked++;
    if (denseRowDiff(frameA, y, frameB, y, xStart, xEnd) > 1.3) {
      movingRows++;
    }
  }
  return movingRows <= Math.max(1, Math.floor(checked * 0.02));
}

/**
 * Full-Overlap 2D Band Matcher with zero false positives on sparse black-on-white text:
 *
 * 1. Never confuses blank white paragraph gaps with sticky headers/footers (requires real UI
 *    texture or distinct bar background color for `stickyTop` / `stickyBottom`).
 * 2. Evaluates the ENTIRE overlap window `[activeTop + dy .. activeBot - 1]` using 8-segment
 *    luminance + horizontal gradient energy, weighting textured/text rows so blank white paper
 *    cannot dilute mismatched text lines.
 * 3. Verifies top candidate shifts with dense 2-pixel RGB sampling across all textured rows
 *    and NEVER invents a blind fallback `dy` when overlap was lost (`verified = false`).
 */
export function findScrollShiftBetweenFrames(
  prev: RawRgbFrame,
  curr: RawRgbFrame
): ScrollShiftMatch {
  const H = prev.height;
  const profP = computeFrameRowProfiles(prev);
  const profC = computeFrameRowProfiles(curr);
  const { xStart, xEnd } = profP;

  // 1. Did the frame actually move at all?
  let changedRows = 0;
  let checkedRows = 0;
  for (let y = Math.floor(H * 0.06); y < Math.floor(H * 0.94); y += 3) {
    checkedRows++;
    if (denseRowDiff(prev, y, curr, y, xStart, xEnd) > 1.8) {
      changedRows++;
    }
  }
  if (changedRows <= Math.max(1, Math.floor(checkedRows * 0.025))) {
    return {
      dy: 0,
      stickyTop: 0,
      stickyBottom: 0,
      verified: true,
      didNotMove: true,
      matchError: 0,
    };
  }

  // 2. Detect genuine sticky header at top (up to 20% of H):
  //    CRITICAL: Blank white paper at the top of two frames also has diff === 0, so a band is ONLY
  //    a real sticky header if it contains actual UI texture/borders OR a distinct bar color!
  let rawTopSame = 0;
  const maxTop = Math.floor(H * 0.20);
  while (
    rawTopSame < maxTop &&
    denseRowDiff(prev, rawTopSame, curr, rawTopSame, xStart, xEnd) <= 1.5
  ) {
    rawTopSame++;
  }
  let stickyTop = 0;
  if (rawTopSame >= 6) {
    let maxEnergy = 0;
    let maxPaperColorDiff = 0;
    for (let y = 0; y < rawTopSame; y++) {
      if (profP.rowEnergy[y] > maxEnergy) maxEnergy = profP.rowEnergy[y];
      const bgDiff = Math.abs(profP.rowLum[y] - profP.dominantPaperLum);
      if (bgDiff > maxPaperColorDiff) maxPaperColorDiff = bgDiff;
    }
    if (maxEnergy > 5.5 || maxPaperColorDiff > 14) {
      stickyTop = rawTopSame;
    }
  }

  // 3. Detect genuine sticky footer at bottom (up to 18% of H) — NEVER chop blank paragraph paper!
  let rawBotSame = 0;
  const maxBot = Math.floor(H * 0.18);
  while (
    rawBotSame < maxBot &&
    denseRowDiff(prev, H - 1 - rawBotSame, curr, H - 1 - rawBotSame, xStart, xEnd) <= 1.5
  ) {
    rawBotSame++;
  }
  let stickyBottom = 0;
  if (rawBotSame >= 6) {
    let maxEnergy = 0;
    let maxPaperColorDiff = 0;
    for (let y = H - rawBotSame; y < H; y++) {
      if (profP.rowEnergy[y] > maxEnergy) maxEnergy = profP.rowEnergy[y];
      const bgDiff = Math.abs(profP.rowLum[y] - profP.dominantPaperLum);
      if (bgDiff > maxPaperColorDiff) maxPaperColorDiff = bgDiff;
    }
    if (maxEnergy > 5.5 || maxPaperColorDiff > 14) {
      stickyBottom = rawBotSame;
    }
  }

  const activeTop = stickyTop;
  const activeBot = H - stickyBottom;
  const activeH = activeBot - activeTop;
  const minOverlap = Math.max(36, Math.floor(activeH * 0.10));

  if (activeH < minOverlap + 16) {
    return {
      dy: 0,
      stickyTop,
      stickyBottom,
      verified: false,
      didNotMove: false,
      matchError: 255,
    };
  }

  const minShift = 3;
  const maxShift = activeH - minOverlap;

  // 4. Stage 1: Fast 1D full-overlap profile scan over all dy in [minShift .. maxShift]
  const coarseScores = new Float32Array(maxShift + 1);
  coarseScores.fill(1e9);

  for (let dy = minShift; dy <= maxShift; dy++) {
    const overlapH = activeH - dy;
    const rowStep = overlapH > 320 ? 2 : 1;

    let weightedErr = 0;
    let weightSum = 0;
    let texturedCount = 0;
    let texturedErr = 0;

    for (let k = 0; k < overlapH; k += rowStep) {
      const yP = activeTop + dy + k;
      const yC = activeTop + k;

      const eP = profP.rowEnergy[yP];
      const eC = profC.rowEnergy[yC];
      const maxE = eP > eC ? eP : eC;

      let segDiff = 0;
      const baseP = yP * NUM_SEGS;
      const baseC = yC * NUM_SEGS;
      for (let s = 0; s < NUM_SEGS; s++) {
        segDiff += Math.abs(profP.segLum[baseP + s] - profC.segLum[baseC + s]);
      }
      segDiff /= NUM_SEGS;

      const rowScore = segDiff + Math.abs(eP - eC) * 1.4;
      const isTextured = maxE > 2.8;
      const w = isTextured ? 5.0 : 1.0;

      weightedErr += rowScore * w;
      weightSum += w;

      if (isTextured) {
        texturedCount++;
        texturedErr += rowScore;
      }
    }

    const avgWeighted = weightSum > 0 ? weightedErr / weightSum : 1e9;
    const avgTextured = texturedCount >= 3 ? texturedErr / texturedCount : avgWeighted + 8;
    // Slight preference (~0.4%) for larger overlap (smaller dy) only to break ties on identical repeating patterns
    coarseScores[dy] = avgWeighted * 0.4 + avgTextured * 0.6 + (dy / activeH) * 0.35;
  }

  // Collect top local minima from Stage 1 (separated by at least 5 px) plus their ±2 neighbors
  const localPeaks: Array<{ dy: number; score: number }> = [];
  for (let dy = minShift; dy <= maxShift; dy++) {
    const sc = coarseScores[dy];
    const prevSc = dy > minShift ? coarseScores[dy - 1] : Infinity;
    const nextSc = dy < maxShift ? coarseScores[dy + 1] : Infinity;
    if (sc <= prevSc && sc <= nextSc) {
      localPeaks.push({ dy, score: sc });
    }
  }
  localPeaks.sort((a, b) => a.score - b.score);

  const fineCandidates = new Set<number>();
  for (let i = 0; i < Math.min(8, localPeaks.length); i++) {
    const center = localPeaks[i].dy;
    for (let d = -2; d <= 2; d++) {
      const cand = center + d;
      if (cand >= minShift && cand <= maxShift) {
        fineCandidates.add(cand);
      }
    }
  }

  // Count how many textured rows exist in the whole active area of prev & curr
  let totalPrevTextured = 0;
  for (let y = activeTop; y < activeBot; y++) {
    if (profP.rowEnergy[y] > 2.8) totalPrevTextured++;
  }

  // 5. Stage 2: Dense 2-pixel RGB verification across the FULL overlap band!
  let bestDy = 0;
  let bestCombinedScore = Infinity;
  let bestVerified = false;

  for (const dy of fineCandidates) {
    const overlapH = activeH - dy;
    // Sample up to 140 rows across the entire overlap window, ALWAYS prioritizing textured rows!
    const step = Math.max(1, Math.floor(overlapH / 140));

    let allSum = 0;
    let allCnt = 0;
    let texSum = 0;
    let texCnt = 0;
    const rowErrs: number[] = [];

    for (let k = 0; k < overlapH; k += step) {
      const yP = activeTop + dy + k;
      const yC = activeTop + k;
      const err = denseRowDiff(prev, yP, curr, yC, xStart, xEnd);

      allSum += err;
      allCnt++;
      rowErrs.push(err);

      if (profP.rowEnergy[yP] > 2.8 || profC.rowEnergy[yC] > 2.8) {
        texSum += err;
        texCnt++;
      }
    }

    if (allCnt === 0) continue;

    rowErrs.sort((a, b) => a - b);
    const p90Err = rowErrs[Math.min(rowErrs.length - 1, Math.floor(rowErrs.length * 0.9))];
    const allMad = allSum / allCnt;
    const texMad = texCnt > 0 ? texSum / texCnt : allMad;

    // Strict verification criteria:
    // - If the page has normal text/graphics, the overlap MUST align on textured rows with <= 6.2 RGB MAD
    //   and 90th-percentile row error <= 9.5 (prevents ANY short text line from matching blank paper!).
    let isCandidateValid = false;
    if (texCnt >= 4) {
      isCandidateValid = texMad <= 6.2 && allMad <= 4.0 && p90Err <= 9.5;
    } else if (totalPrevTextured < 8) {
      // Truly blank/minimal page
      isCandidateValid = overlapH >= Math.floor(activeH * 0.35) && allMad <= 2.2 && p90Err <= 4.0;
    } else {
      // The page has plenty of text, yet this candidate overlap has < 4 textured rows (pure white gap at edge):
      // only trust if overlap is large (>= 30% of activeH) and virtually noiseless
      isCandidateValid = overlapH >= Math.floor(activeH * 0.30) && allMad <= 1.6 && p90Err <= 3.0;
    }

    const combined = texCnt >= 4 ? texMad * 0.65 + allMad * 0.2 + p90Err * 0.15 : allMad + 4;
    if (isCandidateValid && combined < bestCombinedScore) {
      bestCombinedScore = combined;
      bestDy = dy;
      bestVerified = true;
    }
  }

  if (!bestVerified || bestDy <= 0) {
    return {
      dy: 0,
      stickyTop,
      stickyBottom,
      verified: false,
      didNotMove: false,
      matchError: bestCombinedScore,
    };
  }

  return {
    dy: bestDy,
    stickyTop,
    stickyBottom,
    verified: true,
    didNotMove: false,
    matchError: bestCombinedScore,
  };
}

/**
 * Picks the cleanest low-energy inter-line whitespace row inside the verified overlap
 * (looking back up to `maxLookback` rows above `activeBot`) so the stitch seam never
 * sits on a half-cut line or bottom viewport shadow!
 */
function findCleanOverlapTrimBack(
  currFrame: RawRgbFrame,
  seamInCurrBase: number,
  activeTop: number,
  activeBot: number,
  prevStripRows: number
): number {
  const maxLookback = Math.min(
    42,
    Math.max(0, seamInCurrBase - activeTop - 8),
    Math.max(0, prevStripRows - 20)
  );
  if (maxLookback <= 2) return 0;

  const profC = computeFrameRowProfiles(currFrame);

  let bestTrim = 0;
  let bestEnergy = Infinity;

  for (let trim = 0; trim <= maxLookback; trim++) {
    const yC = seamInCurrBase - trim;
    if (yC < activeTop + 2 || yC >= activeBot - 2) continue;
    const e = profC.rowEnergy[yC];
    if (e < bestEnergy) {
      bestEnergy = e;
      bestTrim = trim;
      if (e <= 0.4 && trim >= 4) {
        // Found a pure blank inter-line gap inside the verified overlap!
        break;
      }
    }
  }
  return bestTrim;
}

/**
 * Captures a frame from the target monitor AFTER verifying that smooth-scroll animation
 * (in Chrome, Edge, PDF viewers, Word, etc.) has completely come to a stop!
 */
async function grabMotionSettledFrame(
  grabFullDisplayPng: () => Promise<Buffer>,
  rect: CropRect,
  initialSettleMs: number,
  shouldStop: () => Promise<boolean>
): Promise<RawRgbFrame | null> {
  await sleep(initialSettleMs);
  if (await shouldStop()) return null;

  let frameA = await extractRgbFrame(await grabFullDisplayPng(), rect);

  // Poll up to 6 times (85ms apart) if smooth-scroll inertia is still moving pixels
  for (let poll = 0; poll < 6; poll++) {
    await sleep(85);
    if (await shouldStop()) return frameA;
    const frameB = await extractRgbFrame(await grabFullDisplayPng(), rect);
    if (framesAreStationary(frameA, frameB)) {
      return frameB;
    }
    frameA = frameB;
  }

  return frameA;
}

/**
 * Closed-loop, adaptive automatic scrolling capture loop:
 *  - Starts with a gentle 1-notch (-120) calibration step so small regions never overshoot.
 *  - Waits for smooth-scroll inertia to stop completely before each snapshot (prevents OS wheel acceleration).
 *  - Dynamically adapts wheel delta to keep shifts around ~38-45% of active height (~55-62% overlap!).
 *  - If an app ever jumps too far and loses overlap (`!match.verified`), automatically scrolls BACK UP
 *    (`+wheelDelta`) and retries with smaller micro-steps so paragraphs are NEVER skipped!
 */
export async function executeScrollingCaptureLoop(params: {
  rect: CropRect;
  scrollPointScreenPhys: { x: number; y: number };
  config: ScrollCaptureConfig;
  grabFullDisplayPng: () => Promise<Buffer>;
  shouldStopExternal: () => boolean;
  onStatus: (frameCount: number, totalHeightPx: number, msg: string) => void;
}): Promise<RawRgbFrame> {
  const {
    rect,
    scrollPointScreenPhys,
    config,
    grabFullDisplayPng,
    shouldStopExternal,
    onStatus,
  } = params;

  const checkStop = async (): Promise<boolean> => {
    return shouldStopExternal() || (await isNativeEscPressed());
  };

  const firstPng = await grabFullDisplayPng();
  let prevFrame = await extractRgbFrame(firstPng, rect);

  const strips: Array<{ buf: Buffer; rows: number }> = [
    { buf: prevFrame.data, rows: prevFrame.height },
  ];
  let totalRows = prevFrame.height;
  let prevWrittenBottom = prevFrame.height;
  let stalledCount = 0;

  const maxFrames = Math.max(4, Math.min(300, config.maxFrames || 140));
  const maxConfiguredDelta = 120 * Math.max(1, Math.min(8, config.scrollStepNotches || 2));
  const baseSettleMs = Math.max(150, Math.min(1500, config.scrollSettleMs || 240));

  // Always start Step 1 with a single 1-notch (-120) step (or -60 if selection height < 260px)
  // to calibrate exact pixels-per-notch without risking an initial paragraph-skipping jump!
  let currentDeltaMag = prevFrame.height < 260 ? 60 : 120;

  onStatus(1, totalRows, `Rolando e capturando... Quadro 1 (${totalRows} px) • [ESC] Finalizar`);

  for (let frameIdx = 2; frameIdx <= maxFrames; frameIdx++) {
    if (await checkStop()) break;

    const ensureFocus = strips.length === 1 && stalledCount === 0;
    const { escPressed } = await sendNativeWheelScroll(
      scrollPointScreenPhys.x,
      scrollPointScreenPhys.y,
      -currentDeltaMag,
      ensureFocus
    );
    if (escPressed || shouldStopExternal()) break;

    const currSettled = await grabMotionSettledFrame(
      grabFullDisplayPng,
      rect,
      strips.length === 1 ? Math.max(260, baseSettleMs) : baseSettleMs,
      checkStop
    );
    if (!currSettled) break;

    let currFrame = currSettled;
    let match = findScrollShiftBetweenFrames(prevFrame, currFrame);

    // Case 1: Did not move at all
    if (match.didNotMove) {
      // If we were attempting a sub-notch (-60) on a legacy Win32 app that requires full 120 notches, bump to 120
      if (currentDeltaMag < 120) {
        currentDeltaMag = 120;
        continue;
      }
      stalledCount++;
      const maxStalls = strips.length === 1 ? 3 : 2;
      if (stalledCount >= maxStalls) {
        break;
      }
      continue;
    }

    // Case 2: Overshoot recovery! The viewport changed, but scrolled too far and lost verified overlap.
    // Scroll BACK UP (+delta) and retry with a smaller step so NO paragraphs are ever skipped!
    if (!match.verified) {
      let recovered = false;
      let lastattemptedDown = currentDeltaMag;

      for (let retry = 0; retry < 3; retry++) {
        if (await checkStop()) break;

        // Scroll back UP by ~75% of the last jump (minimum 60) to bring the skipped lines back into view!
        const upDelta = Math.max(60, Math.round(lastattemptedDown * 0.75));
        const upRes = await sendNativeWheelScroll(
          scrollPointScreenPhys.x,
          scrollPointScreenPhys.y,
          +upDelta,
          false
        );
        if (upRes.escPressed || shouldStopExternal()) break;

        const backFrame = await grabMotionSettledFrame(
          grabFullDisplayPng,
          rect,
          baseSettleMs,
          checkStop
        );
        if (!backFrame) break;

        const backMatch = findScrollShiftBetweenFrames(prevFrame, backFrame);
        if (backMatch.verified && !backMatch.didNotMove && backMatch.dy > 2) {
          // Recovered exact pixel overlap!
          currFrame = backFrame;
          match = backMatch;
          currentDeltaMag = Math.max(60, Math.floor(lastattemptedDown / 2));
          recovered = true;
          break;
        }

        if (backMatch.didNotMove) {
          // We scrolled all the way back to prevFrame — now step down gently with half the delta!
          const smallerDown = Math.max(40, Math.floor(lastattemptedDown / 2));
          lastattemptedDown = smallerDown;
          const downRes = await sendNativeWheelScroll(
            scrollPointScreenPhys.x,
            scrollPointScreenPhys.y,
            -smallerDown,
            false
          );
          if (downRes.escPressed || shouldStopExternal()) break;

          const gentleFrame = await grabMotionSettledFrame(
            grabFullDisplayPng,
            rect,
            baseSettleMs,
            checkStop
          );
          if (!gentleFrame) break;

          const gentleMatch = findScrollShiftBetweenFrames(prevFrame, gentleFrame);
          if (gentleMatch.verified && !gentleMatch.didNotMove && gentleMatch.dy > 2) {
            currFrame = gentleFrame;
            match = gentleMatch;
            currentDeltaMag = smallerDown;
            recovered = true;
            break;
          }
        } else {
          // Still too far down — scroll up once more on next retry iteration
          lastattemptedDown = upDelta;
        }
      }

      if (!recovered) {
        // Discrete full-page viewer mode (where even 1 micro-notch flips 100% of a page with zero overlap):
        // Append full active area (activeBot - activeTop) rather than 0.45 * activeH so full page is kept!
        const activeTop = match.stickyTop;
        const activeBot = currFrame.height - match.stickyBottom;
        const fullRows = Math.max(0, activeBot - activeTop);
        if (fullRows > 0) {
          const byteStart = activeTop * currFrame.width * 3;
          const byteEnd = activeBot * currFrame.width * 3;
          strips.push({
            buf: Buffer.from(currFrame.data.subarray(byteStart, byteEnd)),
            rows: fullRows,
          });
          totalRows += fullRows;
          prevFrame = currFrame;
          prevWrittenBottom = activeBot;
          currentDeltaMag = 60;
        }
        continue;
      }
    }

    stalledCount = 0;

    const { dy, stickyTop, stickyBottom } = match;
    if (dy <= 2) continue;

    const currActiveBot = currFrame.height - stickyBottom;
    const activeH = Math.max(60, currActiveBot - stickyTop);

    // If Frame 1 included a genuine sticky footer at the bottom, trim it off strips[0] once
    if (
      strips.length === 1 &&
      stickyBottom > 0 &&
      prevWrittenBottom > currActiveBot &&
      strips[0].rows > stickyBottom + 40
    ) {
      const dropFooterRows = prevWrittenBottom - currActiveBot;
      const keepRows = strips[0].rows - dropFooterRows;
      strips[0] = {
        buf: strips[0].buf.subarray(0, keepRows * prevFrame.width * 3),
        rows: keepRows,
      };
      totalRows -= dropFooterRows;
      prevWrittenBottom = currActiveBot;
    }

    // Exact row in currFrame corresponding to the last row already written into `strips`!
    const seamInCurrBase = prevWrittenBottom - dy;
    if (seamInCurrBase >= currActiveBot) {
      // Nothing new exposed above stickyBottom yet
      prevFrame = currFrame;
      prevWrittenBottom = Math.min(prevWrittenBottom, currFrame.height);
      continue;
    }

    // Place the stitch seam cleanly in an inter-line whitespace gap inside the verified overlap
    // (removes any half-cut line at the bottom edge of prevFrame and takes the uncut line from currFrame!)
    const lastStrip = strips[strips.length - 1];
    const rawTrim =
      seamInCurrBase > stickyTop + 8
        ? findCleanOverlapTrimBack(
            currFrame,
            seamInCurrBase,
            stickyTop,
            currActiveBot,
            lastStrip.rows
          )
        : 0;
    const actualTrim =
      rawTrim > 0 && lastStrip.rows > rawTrim + 16 ? rawTrim : 0;

    if (actualTrim > 0) {
      const keptRows = lastStrip.rows - actualTrim;
      strips[strips.length - 1] = {
        buf: lastStrip.buf.subarray(0, keptRows * currFrame.width * 3),
        rows: keptRows,
      };
      totalRows -= actualTrim;
    }

    const copyStartRow = Math.max(stickyTop, seamInCurrBase - actualTrim);
    const copyRows = currActiveBot - copyStartRow;

    if (copyRows > 0) {
      const byteStart = copyStartRow * currFrame.width * 3;
      const byteEnd = currActiveBot * currFrame.width * 3;
      const sliceBuf = Buffer.from(currFrame.data.subarray(byteStart, byteEnd));
      strips.push({ buf: sliceBuf, rows: copyRows });
      totalRows += copyRows;
    }

    prevFrame = currFrame;
    prevWrittenBottom = currActiveBot;

    // Closed-loop adaptive wheel delta tuning for the next step:
    // Aim to scroll ~38% of `activeH` per step (keeping ~62% verified overlap safety margin!)
    const pxPerDeltaUnit = dy / Math.max(1, currentDeltaMag);
    const targetShiftPx = activeH * 0.38;
    const rawIdealDelta = targetShiftPx / Math.max(0.05, pxPerDeltaUnit);

    let nextDelta: number;
    if (120 * pxPerDeltaUnit > activeH * 0.58) {
      // Even 1 full notch (-120) scrolls > 58% of the selection height -> use smooth 60 sub-notches!
      nextDelta = 60;
    } else {
      // Snap to clean 120-unit notches, growing by at most +120 per frame and capped by user config
      const idealNotches = Math.max(1, Math.floor(rawIdealDelta / 120));
      const maxGrowDelta = currentDeltaMag + 120;
      nextDelta = Math.min(maxConfiguredDelta, maxGrowDelta, idealNotches * 120);
    }
    currentDeltaMag = Math.max(60, nextDelta);

    onStatus(
      frameIdx,
      totalRows,
      `Rolando e capturando... Quadro ${frameIdx} (${totalRows} px) • [ESC] Finalizar`
    );
  }

  const fullData = Buffer.concat(strips.map((s) => s.buf));
  return {
    data: fullData,
    width: prevFrame.width,
    height: totalRows,
  };
}

/**
 * Estimates dominant background color of a slice (e.g. white paper [255,255,255] or dark theme [24,26,30])
 * so custom page margins blend seamlessly!
 */
function estimateDominantBackgroundRgb(
  stitched: RawRgbFrame,
  yStart: number,
  yEnd: number
): { r: number; g: number; b: number } {
  const W = stitched.width;
  const rs: number[] = [];
  const gs: number[] = [];
  const bs: number[] = [];

  const stepY = Math.max(2, Math.floor((yEnd - yStart) / 36));
  const stepX = Math.max(4, Math.floor(W / 24));

  for (let y = yStart; y < yEnd; y += stepY) {
    const rowOff = y * W * 3;
    for (let x = 4; x < W - 4; x += stepX) {
      const i = rowOff + x * 3;
      rs.push(stitched.data[i]);
      gs.push(stitched.data[i + 1]);
      bs.push(stitched.data[i + 2]);
    }
  }

  if (rs.length === 0) return { r: 255, g: 255, b: 255 };
  rs.sort((a, b) => a - b);
  gs.sort((a, b) => a - b);
  bs.sort((a, b) => a - b);
  const mid = Math.floor(rs.length * 0.65);
  return { r: rs[mid], g: gs[mid], b: bs[mid] };
}

export interface DetectedVisualBlock {
  yTop: number;
  yBottom: number; // exclusive
  kind: 'framed-box' | 'table' | 'graphic';
}

/**
 * Detects non-breakable visual blocks in a stitched scrolling capture:
 *  1. Framed boxes / Quadros / Bordered Figures (e.g. DSM-5-TR flowcharts with 1px outer frames,
 *     even when the interior top has large blank white padding!)
 *  2. Vertical-spine diagrams, blockquotes/callouts, and bordered tables
 *  3. Borderless academic tables (APA / ABNT style with top, header, and bottom horizontal rules)
 *  4. Photos, charts, shaded boxes, and illustrations
 *  5. Automatically attaches tight titles ("Tabela 1...") above and captions ("Figura 1...", "Fonte:...") below!
 */
export function detectVisualBlocksInScroll(
  stitched: RawRgbFrame,
  maxSrcSliceH: number
): DetectedVisualBlock[] {
  const W = stitched.width;
  const H = stitched.height;
  if (W < 80 || H < 120) return [];

  const xLo = Math.min(10, Math.floor(W * 0.025));
  const xHi = Math.max(xLo + 20, W - Math.min(26, Math.floor(W * 0.045)));
  const spanW = xHi - xLo;

  // Estimate dominant background color per 512px vertical band so theme/section shifts work seamlessly
  const bandSize = 512;
  const numBands = Math.max(1, Math.ceil(H / bandSize));
  const bandBgs: Array<{ r: number; g: number; b: number }> = [];
  for (let b = 0; b < numBands; b++) {
    const y0 = b * bandSize;
    const y1 = Math.min(H, y0 + bandSize);
    bandBgs.push(estimateDominantBackgroundRgb(stitched, y0, y1));
  }

  // Mask persistent full-scroll vertical border columns (e.g. browser/PDF viewer container border
  // accidentally included along the edge of the user's selection across multiple pages)
  const persistentCol = new Uint8Array(W);
  if (H > Math.max(400, Math.floor(maxSrcSliceH * 1.35))) {
    const sampleRows = 120;
    const colHits = new Uint16Array(W);
    for (let s = 0; s < sampleRows; s++) {
      const y = Math.min(H - 1, Math.floor(((s + 0.5) * H) / sampleRows));
      const bg = bandBgs[Math.min(numBands - 1, Math.floor(y / bandSize))];
      const rowOff = y * W * 3;
      for (let x = xLo; x < xHi; x++) {
        const i = rowOff + x * 3;
        const d = Math.max(
          Math.abs(stitched.data[i] - bg.r),
          Math.abs(stitched.data[i + 1] - bg.g),
          Math.abs(stitched.data[i + 2] - bg.b)
        );
        if (d > 12) colHits[x]++;
      }
    }
    const maxHits = Math.floor(sampleRows * 0.88);
    for (let x = xLo; x < xHi; x++) {
      if (colHits[x] >= maxHits) {
        persistentCol[x] = 1;
      }
    }
  }

  // Per-row structural metrics at full 1-pixel horizontal resolution (catches 1px hairline borders!)
  const fgCount = new Int32Array(H);
  const shadedOrColorCount = new Int32Array(H);
  const maxHorizRun = new Int32Array(H);
  const horizRunL = new Int32Array(H);
  const horizRunR = new Int32Array(H);

  for (let y = 0; y < H; y++) {
    const bg = bandBgs[Math.min(numBands - 1, Math.floor(y / bandSize))];
    const rowOff = y * W * 3;

    let fg = 0;
    let shaded = 0;
    let bestLen = 0;
    let bestL = 0;
    let bestR = 0;

    let curL = -1;
    let curLast = -1;
    let gapBudget = 0;

    for (let x = xLo; x < xHi; x++) {
      if (persistentCol[x]) continue;
      const i = rowOff + x * 3;
      const r = stitched.data[i];
      const g = stitched.data[i + 1];
      const b = stitched.data[i + 2];

      const diffBg = Math.max(
        Math.abs(r - bg.r),
        Math.abs(g - bg.g),
        Math.abs(b - bg.b)
      );

      if (diffBg > 11) {
        fg++;
        const maxC = r > g ? (r > b ? r : b) : g > b ? g : b;
        const minC = r < g ? (r < b ? r : b) : g < b ? g : b;
        if (maxC - minC > 20 || diffBg < 85) {
          shaded++;
        }

        if (curL === -1) {
          curL = x;
        }
        curLast = x;
        gapBudget = 2;
      } else if (curL !== -1) {
        if (gapBudget > 0) {
          gapBudget--;
        } else {
          const len = curLast - curL + 1;
          if (len > bestLen) {
            bestLen = len;
            bestL = curL;
            bestR = curLast;
          }
          curL = -1;
        }
      }
    }

    if (curL !== -1) {
      const len = curLast - curL + 1;
      if (len > bestLen) {
        bestLen = len;
        bestL = curL;
        bestR = curLast;
      }
    }

    fgCount[y] = fg;
    shadedOrColorCount[y] = shaded;
    maxHorizRun[y] = bestLen;
    horizRunL[y] = bestL;
    horizRunR[y] = bestR;
  }

  const rawBlocks: DetectedVisualBlock[] = [];
  const minVisualBlockH = Math.max(60, Math.round(spanW * 0.072));
  const maxOversizeTrackH = Math.round(maxSrcSliceH * 3.0);

  // 1. Collect wide horizontal rules/bars — BOTH solid rules AND dotted/dashed box borders!
  //    A dotted/dashed horizontal border (like "PARA SABER MAIS..." with `border: 1px dotted` and rounded corners)
  //    has dots/dashes separated by up to ~16px horizontally, AND is vertically thin (rows y-5 and y+5 in the
  //    interior flat span are quiet background, unlike 16-24px tall lines of text!).
  interface HorizRule {
    yTop: number;
    yBottom: number; // inclusive
    xL: number;
    xR: number;
    width: number;
    isDottedOrDashed?: boolean;
  }
  const minRuleW = Math.max(64, Math.floor(spanW * 0.26));
  const rules: HorizRule[] = [];

  // First add solid horizontal rules/bars
  let ry = 0;
  while (ry < H) {
    if (maxHorizRun[ry] >= minRuleW) {
      let ryEnd = ry;
      let xL = horizRunL[ry];
      let xR = horizRunR[ry];
      while (ryEnd + 1 < H && maxHorizRun[ryEnd + 1] >= minRuleW && ryEnd - ry < 14) {
        ryEnd++;
        xL = Math.min(xL, horizRunL[ryEnd]);
        xR = Math.max(xR, horizRunR[ryEnd]);
      }
      rules.push({
        yTop: ry,
        yBottom: ryEnd,
        xL,
        xR,
        width: xR - xL + 1,
        isDottedOrDashed: false,
      });
      ry = ryEnd + 1;
    } else {
      ry++;
    }
  }

  // Next detect dotted/dashed thin horizontal border lines (gaps up to 16px between dots/dashes)
  const isRowInSolidRule = (y: number): boolean =>
    rules.some((r) => y >= r.yTop - 2 && y <= r.yBottom + 2);

  for (let y = 2; y < H - 2; y++) {
    if (isRowInSolidRule(y)) continue;
    const bg = bandBgs[Math.min(numBands - 1, Math.floor(y / bandSize))];

    // Combine 3-px vertical band [y-1 .. y+1] to capture anti-aliased / subpixel dots cleanly
    let bestDotL = 0;
    let bestDotR = 0;
    let bestDotHits = 0;

    let curL = -1;
    let curLast = -1;
    let curHits = 0;
    let hGap = 0;

    for (let x = xLo; x < xHi; x++) {
      if (persistentCol[x]) continue;
      let hasDot = false;
      for (let dy = -1; dy <= 1; dy++) {
        const i = ((y + dy) * W + x) * 3;
        if (
          Math.abs(stitched.data[i] - bg.r) > 9 ||
          Math.abs(stitched.data[i + 1] - bg.g) > 9 ||
          Math.abs(stitched.data[i + 2] - bg.b) > 9
        ) {
          hasDot = true;
          break;
        }
      }

      if (hasDot) {
        if (curL === -1) {
          curL = x;
          curHits = 0;
        }
        curLast = x;
        curHits++;
        hGap = 16; // allow up to 16px spacing between dots or dashes
      } else if (curL !== -1) {
        if (hGap > 0) {
          hGap--;
        } else {
          if (curLast - curL > bestDotR - bestDotL) {
            bestDotL = curL;
            bestDotR = curLast;
            bestDotHits = curHits;
          }
          curL = -1;
        }
      }
    }
    if (curL !== -1 && curLast - curL > bestDotR - bestDotL) {
      bestDotL = curL;
      bestDotR = curLast;
      bestDotHits = curHits;
    }

    const spanLen = bestDotR - bestDotL + 1;
    if (spanLen < minRuleW || bestDotHits < Math.floor(spanLen * 0.14)) {
      continue;
    }

    // Thin-band vertical isolation test across interior flat span [bestDotL + 22 .. bestDotR - 22]:
    // True border lines (solid/dashed/dotted, even with rounded corners at the ends) have quiet background
    // 5-6px above AND 5-6px below the flat middle segment, whereas 16-24px text lines have heavy glyph ink!
    const midL = bestDotL + Math.min(24, Math.floor(spanLen * 0.12));
    const midR = bestDotR - Math.min(24, Math.floor(spanLen * 0.12));
    if (midR - midL < 40) continue;

    const countMidInk = (testY: number): number => {
      if (testY < 0 || testY >= H) return 0;
      const tBg = bandBgs[Math.min(numBands - 1, Math.floor(testY / bandSize))];
      const off = testY * W * 3;
      let cnt = 0;
      for (let x = midL; x <= midR; x++) {
        const idx = off + x * 3;
        if (
          Math.abs(stitched.data[idx] - tBg.r) > 12 ||
          Math.abs(stitched.data[idx + 1] - tBg.g) > 12 ||
          Math.abs(stitched.data[idx + 2] - tBg.b) > 12
        ) {
          cnt++;
        }
      }
      return cnt;
    };

    const midWidth = midR - midL + 1;
    const aboveQuiet =
      countMidInk(y - 5) <= Math.floor(midWidth * 0.04) ||
      countMidInk(y - 6) <= Math.floor(midWidth * 0.04);
    const belowQuiet =
      countMidInk(y + 5) <= Math.floor(midWidth * 0.04) ||
      countMidInk(y + 6) <= Math.floor(midWidth * 0.04);

    if (aboveQuiet && belowQuiet) {
      rules.push({
        yTop: Math.max(0, y - 1),
        yBottom: Math.min(H - 1, y + 1),
        xL: bestDotL,
        xR: bestDotR,
        width: spanLen,
        isDottedOrDashed: true,
      });
      y += 4; // skip past this 3px border band
    }
  }

  rules.sort((a, b) => a.yTop - b.yTop);

  // Helper: checks whether a solid, dashed, or dotted vertical border wall exists inside `[xSearchLo .. xSearchHi]`
  // connecting `[y0 .. y1]` (accounting for rounded corners up to 32px radius!).
  const hasVerticalWallInRange = (
    xSearchLo: number,
    xSearchHi: number,
    y0: number,
    y1: number
  ): boolean => {
    const rawSpan = y1 - y0 + 1;
    if (rawSpan < 24) return false;
    // Inset vertically past rounded corner arcs (up to 26px) so we test the straight vertical wall segment
    const cornerInset = Math.min(26, Math.floor(rawSpan * 0.16));
    const wy0 = y0 + cornerInset;
    const wy1 = y1 - cornerInset;
    const wallH = wy1 - wy0 + 1;
    if (wallH < 16) return false;

    const sLo = Math.max(xLo, xSearchLo);
    const sHi = Math.min(xHi - 1, xSearchHi);

    for (let x = sLo; x <= sHi; x++) {
      if (persistentCol[x]) continue;
      let hits = 0;
      let curGap = 0;
      let maxGap = 0;
      let quietFlankRows = 0;

      for (let y = wy0; y <= wy1; y++) {
        const bg = bandBgs[Math.min(numBands - 1, Math.floor(y / bandSize))];
        const rowOff = y * W * 3;
        let hit = false;
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx;
          if (xx < xLo || xx >= xHi || persistentCol[xx]) continue;
          const i = rowOff + xx * 3;
          if (
            Math.abs(stitched.data[i] - bg.r) > 9 ||
            Math.abs(stitched.data[i + 1] - bg.g) > 9 ||
            Math.abs(stitched.data[i + 2] - bg.b) > 9
          ) {
            hit = true;
            break;
          }
        }

        if (hit) {
          hits++;
          curGap = 0;
        } else {
          curGap++;
          if (curGap > maxGap) maxGap = curGap;
        }

        // Check vertical smoothness 5px to left & right of wall (uniform paper or uniform box shading, no text letters)
        if (y > wy0 + 1) {
          const prevOff = (y - 2) * W * 3;
          const xl = Math.max(0, x - 5);
          const xr = Math.min(W - 1, x + 5);
          const gradL = Math.abs(stitched.data[rowOff + xl * 3] - stitched.data[prevOff + xl * 3]);
          const gradR = Math.abs(stitched.data[rowOff + xr * 3] - stitched.data[prevOff + xr * 3]);
          if (gradL <= 14 && gradR <= 14) {
            quietFlankRows++;
          }
        }
      }

      const hitRatio = hits / wallH;
      const quietRatio = quietFlankRows / Math.max(1, wallH - 2);

      // Solid wall (>= 76% ink) OR dotted/dashed wall (>= 14% periodic dots/dashes, max gap <= 20px, quiet flanks)
      if (hitRatio >= 0.76) {
        return true;
      }
      if (hitRatio >= 0.14 && maxGap <= 20 && quietRatio >= 0.78) {
        return true;
      }
    }
    return false;
  };

  // 2. Detector A: Framed Boxes / Quadros — Solid, Dashed, OR Dotted, with Sharp OR Rounded Corners!
  for (let i = 0; i < rules.length; i++) {
    const rTop = rules[i];
    for (let j = i + 1; j < rules.length; j++) {
      const rBot = rules[j];
      const boxH = rBot.yBottom - rTop.yTop + 1;
      if (boxH < minVisualBlockH) continue;
      if (boxH > maxOversizeTrackH) break;

      if (
        Math.abs(rTop.xL - rBot.xL) <= 26 &&
        Math.abs(rTop.xR - rBot.xR) <= 26
      ) {
        const approxTopL = Math.min(rTop.xL, rBot.xL);
        const approxTopR = Math.max(rTop.xR, rBot.xR);

        // With rounded corners (border-radius up to 32px), the vertical left wall sits up to 32px LEFT of rTop.xL,
        // and the vertical right wall sits up to 32px RIGHT of rTop.xR!
        const leftWall = hasVerticalWallInRange(
          approxTopL - 32,
          approxTopL + 6,
          rTop.yBottom,
          rBot.yTop
        );
        const rightWall = hasVerticalWallInRange(
          approxTopR - 6,
          approxTopR + 32,
          rTop.yBottom,
          rBot.yTop
        );

        // For dotted/dashed rules, require BOTH left and right vertical walls to guarantee a true closed box;
        // for solid rules, either wall (or both) suffices.
        const isValidBox =
          rTop.isDottedOrDashed || rBot.isDottedOrDashed
            ? leftWall && rightWall
            : leftWall || rightWall;

        if (isValidBox) {
          rawBlocks.push({
            yTop: rTop.yTop,
            yBottom: rBot.yBottom + 1,
            kind: 'framed-box',
          });
        }
      }
    }
  }

  // 3. Detector B: Borderless Academic Tables (APA / ABNT horizontal rules without side walls)
  const tableMinW = Math.floor(spanW * 0.34);
  const maxRuleGap = Math.max(220, Math.floor(maxSrcSliceH * 0.42));
  let ri = 0;
  while (ri < rules.length) {
    const first = rules[ri];
    if (first.isDottedOrDashed || first.width < tableMinW) {
      ri++;
      continue;
    }
    let lastIdx = ri;
    let matchedRules = 1;
    for (let rj = ri + 1; rj < rules.length; rj++) {
      const cand = rules[rj];
      if (cand.isDottedOrDashed) continue;
      const prev = rules[lastIdx];
      if (cand.yTop - prev.yBottom > maxRuleGap) break;
      if (cand.yBottom - first.yTop > maxOversizeTrackH) break;
      if (
        cand.width >= tableMinW &&
        Math.abs(cand.xL - first.xL) <= 28 &&
        Math.abs(cand.xR - first.xR) <= 28
      ) {
        lastIdx = rj;
        matchedRules++;
      }
    }
    if (matchedRules >= 2 && rules[lastIdx].yBottom - first.yTop + 1 >= minVisualBlockH) {
      rawBlocks.push({
        yTop: first.yTop,
        yBottom: rules[lastIdx].yBottom + 1,
        kind: 'table',
      });
      ri = lastIdx + 1;
    } else {
      ri++;
    }
  }

  // 4. Detector C: Vertical Border / Flowchart Spine / Callout Bar Scanner
  //    Catches vertical box walls, chart Y-axes, callout sidebars, and vertical flowchart connector spines!
  const minSpineH = Math.max(64, Math.round(spanW * 0.075));
  for (let x = xLo + 1; x < xHi - 1; x += 2) {
    if (persistentCol[x]) continue;
    let runStart = -1;
    let runLast = -1;
    let vGap = 0;

    for (let y = 0; y < H; y++) {
      const bg = bandBgs[Math.min(numBands - 1, Math.floor(y / bandSize))];
      const rowOff = y * W * 3;
      let hasInk = false;
      for (let dx = -1; dx <= 1; dx++) {
        const xx = x + dx;
        if (persistentCol[xx]) continue;
        const idx = rowOff + xx * 3;
        if (
          Math.abs(stitched.data[idx] - bg.r) > 12 ||
          Math.abs(stitched.data[idx + 1] - bg.g) > 12 ||
          Math.abs(stitched.data[idx + 2] - bg.b) > 12
        ) {
          hasInk = true;
          break;
        }
      }

      if (hasInk) {
        if (runStart === -1) runStart = y;
        runLast = y;
        vGap = 2;
      } else if (runStart !== -1) {
        if (vGap > 0) {
          vGap--;
        } else {
          const h = runLast - runStart + 1;
          if (h >= minSpineH && h <= maxOversizeTrackH) {
            rawBlocks.push({
              yTop: runStart,
              yBottom: runLast + 1,
              kind: 'framed-box',
            });
          }
          runStart = -1;
        }
      }
    }
    if (runStart !== -1) {
      const h = runLast - runStart + 1;
      if (h >= minSpineH && h <= maxOversizeTrackH) {
        rawBlocks.push({
          yTop: runStart,
          yBottom: runLast + 1,
          kind: 'framed-box',
        });
      }
    }
  }

  // 5. Detector D: Photos, Illustrations, Shaded Boxes & Charts (contiguous non-blank graphic regions)
  const minFgPixelsForGraphicRow = Math.max(4, Math.floor(spanW * 0.008));
  let gy = 0;
  while (gy < H) {
    if (fgCount[gy] >= minFgPixelsForGraphicRow) {
      let gyEnd = gy;
      let gap = 0;
      while (gyEnd + 1 < H) {
        if (fgCount[gyEnd + 1] >= minFgPixelsForGraphicRow) {
          gyEnd++;
          gap = 0;
        } else if (gap < 2 && gyEnd + 2 < H && fgCount[gyEnd + 2] >= minFgPixelsForGraphicRow) {
          gyEnd++;
          gap++;
        } else {
          break;
        }
      }

      const h = gyEnd - gy + 1;
      if (h >= minVisualBlockH && h <= maxOversizeTrackH) {
        // Confirm it's genuinely a graphic/photo/shaded card and not 3 touching lines of ultra-tight text
        let shadedSum = 0;
        let maxRunInSpan = 0;
        let minInteriorFg = Infinity;
        for (let k = gy + 3; k <= gyEnd - 3; k++) {
          shadedSum += shadedOrColorCount[k];
          if (maxHorizRun[k] > maxRunInSpan) maxRunInSpan = maxHorizRun[k];
          if (fgCount[k] < minInteriorFg) minInteriorFg = fgCount[k];
        }
        const avgShaded = shadedSum / Math.max(1, h - 6);
        if (
          avgShaded >= spanW * 0.045 ||
          maxRunInSpan >= spanW * 0.2 ||
          minInteriorFg >= Math.floor(spanW * 0.035)
        ) {
          rawBlocks.push({
            yTop: gy,
            yBottom: gyEnd + 1,
            kind: 'graphic',
          });
        }
      }
      gy = gyEnd + 1;
    } else {
      gy++;
    }
  }

  if (rawBlocks.length === 0) return [];

  // 6. Merge overlapping or closely-grouped sub-blocks (gap <= 28px, e.g. chart + legend)
  rawBlocks.sort((a, b) => a.yTop - b.yTop || b.yBottom - a.yBottom);
  const merged: DetectedVisualBlock[] = [];
  for (const blk of rawBlocks) {
    if (merged.length === 0) {
      merged.push({ ...blk });
      continue;
    }
    const last = merged[merged.length - 1];
    if (
      blk.yTop <= last.yBottom + 28 &&
      Math.max(last.yBottom, blk.yBottom) - last.yTop <= maxOversizeTrackH
    ) {
      last.yBottom = Math.max(last.yBottom, blk.yBottom);
      if (blk.kind === 'framed-box' || blk.kind === 'table') {
        last.kind = blk.kind;
      }
    } else if (blk.yTop > last.yBottom) {
      merged.push({ ...blk });
    }
  }

  // 7. Segment compact text lines so we can attach tight Figure/Table captions & titles
  //    (e.g. "Figura 1 Especificadores no TEAp..." right below the box, or "Tabela 1..." right above!)
  interface TextLineSpan {
    yTop: number;
    yBottom: number; // exclusive
  }
  const textLines: TextLineSpan[] = [];
  let ty = 0;
  while (ty < H) {
    if (fgCount[ty] >= 3) {
      let tyEnd = ty;
      while (tyEnd + 1 < H && fgCount[tyEnd + 1] >= 3) {
        tyEnd++;
      }
      const lh = tyEnd - ty + 1;
      if (lh >= 7 && lh <= 48) {
        textLines.push({ yTop: ty, yBottom: tyEnd + 1 });
      }
      ty = tyEnd + 1;
    } else {
      ty++;
    }
  }

  for (let bIdx = 0; bIdx < merged.length; bIdx++) {
    const blk = merged[bIdx];
    const prevBlkBottom = bIdx > 0 ? merged[bIdx - 1].yBottom : 0;
    const nextBlkTop = bIdx + 1 < merged.length ? merged[bIdx + 1].yTop : H;

    // Attach tight title lines immediately ABOVE the block (e.g. "Tabela 1 — ...", "Quadro 2 — ...")
    const linesAbove = textLines.filter(
      (ln) => ln.yTop >= prevBlkBottom && ln.yBottom <= blk.yTop
    );
    if (linesAbove.length > 0) {
      const closestAbove = linesAbove[linesAbove.length - 1];
      const gapToBlock = blk.yTop - closestAbove.yBottom;
      if (gapToBlock >= 2 && gapToBlock <= 28) {
        let firstIdx = linesAbove.length - 1;
        while (
          firstIdx > 0 &&
          linesAbove.length - firstIdx < 2 &&
          linesAbove[firstIdx].yTop - linesAbove[firstIdx - 1].yBottom <= 16
        ) {
          firstIdx--;
        }
        const titleTop = linesAbove[firstIdx].yTop;
        const gapBeforeTitle =
          firstIdx > 0 ? titleTop - linesAbove[firstIdx - 1].yBottom : titleTop;
        if (
          blk.yBottom - titleTop <= maxOversizeTrackH &&
          (gapBeforeTitle >= Math.max(18, gapToBlock + 4) || titleTop <= 36)
        ) {
          blk.yTop = Math.max(prevBlkBottom, titleTop - 4);
        }
      }
    }

    // Attach tight caption / source lines immediately BELOW the block (e.g. "Figura 1 ...", "Fonte: ...")
    const linesBelow = textLines.filter(
      (ln) => ln.yTop >= blk.yBottom && ln.yBottom <= nextBlkTop
    );
    if (linesBelow.length > 0) {
      const firstBelow = linesBelow[0];
      const gapFromBlock = firstBelow.yTop - blk.yBottom;
      if (gapFromBlock >= 2 && gapFromBlock <= 34) {
        let lastIdx = 0;
        while (
          lastIdx + 1 < linesBelow.length &&
          lastIdx < 2 &&
          linesBelow[lastIdx + 1].yTop - linesBelow[lastIdx].yBottom <= 16
        ) {
          lastIdx++;
        }
        const capBottom = linesBelow[lastIdx].yBottom;
        const gapAfterCap =
          lastIdx + 1 < linesBelow.length
            ? linesBelow[lastIdx + 1].yTop - capBottom
            : H - capBottom;
        if (
          capBottom - blk.yTop <= maxOversizeTrackH &&
          (gapAfterCap >= Math.max(18, gapFromBlock + 4) || H - capBottom <= 40)
        ) {
          blk.yBottom = Math.min(nextBlkTop, capBottom + 4);
        }
      }
    }
  }

  return merged;
}

/**
 * Checks whether there is actual visible text/graphic content in `[yFrom .. yTo)`
 * (as opposed to pure blank margin whitespace above a figure/box).
 */
function hasVisibleContentInRange(
  stitched: RawRgbFrame,
  yFrom: number,
  yTo: number,
  bgColor: { r: number; g: number; b: number }
): boolean {
  const W = stitched.width;
  const H = stitched.height;
  const lo = Math.max(0, yFrom);
  const hi = Math.min(H, yTo);
  if (hi - lo < 6) return false;

  const xLo = Math.min(8, Math.floor(W * 0.03));
  const xHi = Math.max(xLo + 8, W - Math.min(24, Math.floor(W * 0.05)));
  let contentRows = 0;

  for (let y = lo; y < hi; y++) {
    const rowOff = y * W * 3;
    let ink = 0;
    for (let x = xLo; x < xHi; x += 2) {
      const i = rowOff + x * 3;
      if (
        Math.abs(stitched.data[i] - bgColor.r) > 15 ||
        Math.abs(stitched.data[i + 1] - bgColor.g) > 15 ||
        Math.abs(stitched.data[i + 2] - bgColor.b) > 15
      ) {
        ink++;
        if (ink >= 4) break;
      }
    }
    if (ink >= 4) {
      contentRows++;
      if (contentRows >= 4) return true;
    }
  }
  return false;
}
function findCleanRowAtOrAbove(
  stitched: RawRgbFrame,
  minY: number,
  targetY: number,
  bgColor: { r: number; g: number; b: number }
): number {
  const W = stitched.width;
  const H = stitched.height;
  const hi = Math.min(H - 1, Math.max(0, targetY - 1));
  const lo = Math.max(0, Math.min(hi, minY));
  const xLo = Math.min(8, Math.floor(W * 0.03));
  const xHi = Math.max(xLo + 8, W - Math.min(24, Math.floor(W * 0.05)));

  let bestY = hi;
  let bestInk = Infinity;
  let blankGapEnd = -1;

  for (let y = hi; y >= lo; y--) {
    const rowOff = y * W * 3;
    let ink = 0;
    for (let x = xLo; x < xHi; x++) {
      const i = rowOff + x * 3;
      if (
        Math.abs(stitched.data[i] - bgColor.r) > 14 ||
        Math.abs(stitched.data[i + 1] - bgColor.g) > 14 ||
        Math.abs(stitched.data[i + 2] - bgColor.b) > 14
      ) {
        ink++;
      }
    }
    if (ink === 0) {
      if (blankGapEnd === -1) blankGapEnd = y;
      // Leave up to 6px of clean white cushion above the block's top border on the next page
      if (blankGapEnd - y >= 5) {
        return y;
      }
    } else if (blankGapEnd !== -1) {
      return y + 1;
    }

    if (ink < bestInk) {
      bestInk = ink;
      bestY = y;
    }
  }
  if (blankGapEnd !== -1) {
    return Math.max(lo, blankGapEnd - 5);
  }
  return bestY;
}

/**
 * Requirement A.3: Smart Line-Safe Page Break Finder!
 *
 * Searches UPWARD from `idealCutY` (down to 52% of `maxSliceHeight`) for a clean horizontal
 * inter-line whitespace gap (zero text ink / ascenders / descenders) so NO line of text
 * is ever cut in half across two pages!
 */
export function findLineSafeCutRow(
  stitched: RawRgbFrame,
  yStart: number,
  idealCutY: number,
  bgColor: { r: number; g: number; b: number },
  protectedBlocks: DetectedVisualBlock[] = []
): number {
  const H = stitched.height;
  const W = stitched.width;
  if (idealCutY >= H) return H;

  const maxSliceH = idealCutY - yStart;
  const minLeadingTextH = Math.min(48, Math.floor(maxSliceH * 0.07));

  // First check if `idealCutY` cuts through any protected Figure / Quadro / Table!
  const straddlingBlock = protectedBlocks.find(
    (b) => b.yTop < idealCutY && b.yBottom > idealCutY
  );
  if (
    straddlingBlock &&
    hasVisibleContentInRange(stitched, yStart, straddlingBlock.yTop - 3, bgColor)
  ) {
    // End the current page cleanly right BEFORE this visual block so it starts intact on the next page!
    return findCleanRowAtOrAbove(
      stitched,
      Math.max(yStart + 16, straddlingBlock.yTop - 40),
      straddlingBlock.yTop,
      bgColor
    );
  }

  const minSearchY = Math.max(yStart + 40, yStart + Math.floor(maxSliceH * 0.52));
  const xLo = Math.min(8, Math.floor(W * 0.03));
  const xHi = Math.max(xLo + 8, W - Math.min(24, Math.floor(W * 0.05)));
  const spanX = Math.max(1, xHi - xLo);

  // Build quick lookup of rows inside protected visual blocks so we never pick an "empty-looking" row
  // inside a framed box (like `│          │` padding inside Figura 1)!
  const isInsideBlock = (y: number): boolean => {
    for (const b of protectedBlocks) {
      if (y > b.yTop && y < b.yBottom) return true;
    }
    return false;
  };

  // Measure "ink fraction" + horizontal character transition count for each row in [minSearchY .. idealCutY]
  const rowCount = idealCutY - minSearchY + 1;
  const isCleanRow = new Uint8Array(rowCount);
  const rowPenalty = new Float32Array(rowCount);

  for (let y = minSearchY; y <= idealCutY; y++) {
    if (isInsideBlock(y)) {
      rowPenalty[y - minSearchY] = 1e6;
      continue;
    }

    const rowOff = y * W * 3;
    let inkPixels = 0;
    let transitions = 0;

    for (let x = xLo; x < xHi; x++) {
      const i = rowOff + x * 3;
      const diffBg = Math.max(
        Math.abs(stitched.data[i] - bgColor.r),
        Math.abs(stitched.data[i + 1] - bgColor.g),
        Math.abs(stitched.data[i + 2] - bgColor.b)
      );
      if (diffBg > 16) {
        inkPixels++;
      }
      if (x > xLo) {
        const p = i - 3;
        const stepGrad = Math.max(
          Math.abs(stitched.data[i] - stitched.data[p]),
          Math.abs(stitched.data[i + 1] - stitched.data[p + 1]),
          Math.abs(stitched.data[i + 2] - stitched.data[p + 2])
        );
        if (stepGrad > 22) transitions++;
      }
    }

    const inkRatio = inkPixels / Math.max(1, spanX);
    const transRatio = transitions / Math.max(1, spanX);

    rowPenalty[y - minSearchY] = inkRatio * 100 + transRatio * 150;
    // Require true blank paper row (0 ink pixels, ignoring at most 1 isolated dust pixel)
    if (inkPixels <= 1 && transitions <= 2) {
      isCleanRow[y - minSearchY] = 1;
    }
  }

  // Search upward from idealCutY for the closest contiguous clean whitespace gap of >= 3 rows!
  let runEnd = -1;
  for (let idx = rowCount - 1; idx >= 0; idx--) {
    if (isCleanRow[idx] === 1) {
      if (runEnd === -1) runEnd = idx;
    } else {
      if (runEnd !== -1) {
        const runLen = runEnd - idx;
        if (runLen >= 3) {
          const midIdx = idx + 1 + Math.floor(runLen / 2);
          return minSearchY + midIdx;
        }
        runEnd = -1;
      }
    }
  }
  if (runEnd !== -1 && runEnd >= 2) {
    return minSearchY + Math.floor(runEnd / 2);
  }

  // Fallback: pick minimum-penalty row outside protected blocks (or overall minimum if a giant block fills [minSearchY..idealCutY])
  let bestY = idealCutY;
  let minPen = Infinity;
  for (let idx = rowCount - 1; idx >= 0; idx--) {
    if (rowPenalty[idx] < minPen) {
      minPen = rowPenalty[idx];
      bestY = minSearchY + idx;
    }
  }
  return bestY;
}

/**
 * Requirement A.1 & A.3: Slices the tall stitched scrolling capture into uniform Standard (A4, A5, Carta...)
 * or Custom pages with custom margins, ensuring lines of text are NEVER cut across page boundaries!
 */
export async function sliceStitchedScrollIntoPages(
  stitched: RawRgbFrame,
  config: ScrollCaptureConfig
): Promise<Buffer[]> {
  if (config.sliceMode === 'continuous') {
    const singlePng = await sharp(stitched.data, {
      raw: { width: stitched.width, height: stitched.height, channels: 3 },
    })
      .png({ compressionLevel: 6 })
      .toBuffer();
    return [singlePng];
  }

  const srcW = stitched.width;
  const srcH = stitched.height;

  // Compute uniform target page canvas (pageW x pageH) and margin (marginPx) at native horizontal resolution!
  let pageW: number;
  let pageH: number;
  let marginPx: number;

  if (config.sliceMode === 'standard') {
    const paper = PAPER_RATIOS[config.standardPaper] || PAPER_RATIOS.A4;
    const [shortMm, longMm] = paper.mm;
    const paperWmm = config.orientation === 'portrait' ? shortMm : longMm;
    const paperHmm = config.orientation === 'portrait' ? longMm : shortMm;
    const mMm = Math.max(0, Math.min(45, config.marginMm || 0));

    const printableWmm = Math.max(40, paperWmm - 2 * mMm);
    const pxPerMm = srcW / printableWmm;

    marginPx = Math.round(mMm * pxPerMm);
    pageW = srcW + 2 * marginPx;
    pageH = Math.max(marginPx * 2 + 80, Math.round(paperHmm * pxPerMm));
  } else {
    // Custom pixel page dimensions (customWidth x customHeight) + marginMm converted at 96/150 DPI equivalent
    pageW = Math.max(120, Math.round(config.customWidth || 1240));
    pageH = Math.max(120, Math.round(config.customHeight || 1754));
    const mMm = Math.max(0, Math.min(45, config.marginMm || 0));
    marginPx = Math.min(Math.floor(Math.min(pageW, pageH) * 0.22), Math.round((mMm / 210) * pageW));
  }

  const innerW = Math.max(40, pageW - 2 * marginPx);
  const innerH = Math.max(60, pageH - 2 * marginPx);

  // Scale factor between srcW and innerW so max source slice height maps cleanly into innerH
  const horizScale = innerW / srcW;
  const maxSrcSliceH = Math.max(60, Math.round(innerH / horizScale));

  const protectedBlocks = config.avoidSplittingLines
    ? detectVisualBlocksInScroll(stitched, maxSrcSliceH)
    : [];

  const pagesOut: Buffer[] = [];
  let yStart = 0;

  while (yStart < srcH) {
    const remaining = srcH - yStart;
    if (remaining <= 12) break;

    const sampleEnd = Math.min(srcH, yStart + maxSrcSliceH);
    const detectedBg = estimateDominantBackgroundRgb(stitched, yStart, sampleEnd);
    const fillBg =
      config.marginColorMode === 'white'
        ? { r: 255, g: 255, b: 255 }
        : detectedBg;

    // Check if the current page starts at (or only has blank margin above) an oversized Figure / Quadro / Table
    // (including tall dotted/dashed text boxes like "PARA SABER MAIS..." up to 3.0x page height!):
    // if so, capture the ENTIRE block intact and scale it down proportionally onto this single configured page (e.g. A4)!
    const leadingOversizedBlock = config.avoidSplittingLines
      ? protectedBlocks.find(
          (b) =>
            b.yTop >= yStart - 6 &&
            b.yTop < yStart + maxSrcSliceH &&
            !hasVisibleContentInRange(stitched, yStart, b.yTop - 3, detectedBg) &&
            b.yBottom - Math.max(yStart, b.yTop - 6) > maxSrcSliceH &&
            b.yBottom - Math.max(yStart, b.yTop - 6) <= Math.round(maxSrcSliceH * 3.0)
        )
      : undefined;

    if (leadingOversizedBlock && leadingOversizedBlock.yTop > yStart + 6) {
      // Trim excess blank paper above the oversized box before scaling it to fit the page
      yStart = leadingOversizedBlock.yTop - 6;
    }

    let yCut: number;
    if (leadingOversizedBlock) {
      yCut = Math.min(srcH, leadingOversizedBlock.yBottom);
    } else if (remaining <= maxSrcSliceH) {
      yCut = srcH;
    } else if (config.avoidSplittingLines) {
      yCut = findLineSafeCutRow(
        stitched,
        yStart,
        yStart + maxSrcSliceH,
        detectedBg,
        protectedBlocks
      );
    } else {
      yCut = yStart + maxSrcSliceH;
    }

    if (yCut <= yStart) {
      yCut = Math.min(srcH, yStart + maxSrcSliceH);
    }

    const sliceH = yCut - yStart;
    // Skip trailing purely blank slice if at the very end of the scroll
    if (yCut === srcH && pagesOut.length > 0 && sliceH < maxSrcSliceH * 0.08) {
      break;
    }

    const byteOffset = yStart * srcW * 3;
    const byteLen = sliceH * srcW * 3;
    const rawSlice = stitched.data.subarray(byteOffset, byteOffset + byteLen);

    let slicePipeline = sharp(rawSlice, {
      raw: { width: srcW, height: sliceH, channels: 3 },
    });

    let targetSliceDrawW: number;
    let targetSliceDrawH: number;
    let compositeLeft = marginPx;

    if (sliceH > maxSrcSliceH) {
      // Oversized Figure / Quadro / Table: scale down proportionally (preserving 100% aspect ratio)
      // to fit inside `innerW x innerH` and center horizontally on the A4 / configured page!
      const fitScale = Math.min(innerW / srcW, innerH / sliceH);
      targetSliceDrawW = Math.max(1, Math.min(innerW, Math.round(srcW * fitScale)));
      targetSliceDrawH = Math.max(1, Math.min(innerH, Math.round(sliceH * fitScale)));
      compositeLeft = marginPx + Math.max(0, Math.round((innerW - targetSliceDrawW) / 2));
    } else {
      targetSliceDrawW = innerW;
      targetSliceDrawH = Math.max(1, Math.min(innerH, Math.round(sliceH * horizScale)));
    }

    if (targetSliceDrawW !== srcW || targetSliceDrawH !== sliceH) {
      slicePipeline = slicePipeline.resize(targetSliceDrawW, targetSliceDrawH, {
        fit: 'fill',
        kernel: sharp.kernel.lanczos3,
      });
    }

    const slicePngBuf = await slicePipeline.png().toBuffer();

    const pageBuf = await sharp({
      create: {
        width: pageW,
        height: pageH,
        channels: 3,
        background: fillBg,
      },
    })
      .composite([{ input: slicePngBuf, left: compositeLeft, top: marginPx }])
      .removeAlpha()
      .withMetadata({ density: 300 })
      .png({ compressionLevel: 6 })
      .toBuffer();

    pagesOut.push(pageBuf);
    yStart = yCut;
  }

  return pagesOut;
}
