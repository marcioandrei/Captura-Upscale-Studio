import sharp from 'sharp';
import { isNativeEscPressed } from './scrollCaptureEngine';
import type { AutoSequenceConfig, AutoSequenceStatus, CropRect } from './types';

const SIG_SIZE = 128;

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

export async function computeRegionSignature(
  fullDisplayPng: Buffer,
  rect: CropRect
): Promise<Buffer> {
  return sharp(fullDisplayPng)
    .extract({
      left: rect.x,
      top: rect.y,
      width: rect.width,
      height: rect.height,
    })
    .resize(SIG_SIZE, SIG_SIZE, { fit: 'fill', kernel: sharp.kernel.nearest })
    .removeAlpha()
    .raw()
    .toBuffer();
}

/**
 * Returns percentage (0..100) of sampled pixels that changed by > 18 RGB units.
 */
export function computeSignatureDiffPercent(sigA: Buffer, sigB: Buffer): number {
  const totalPixels = Math.min(sigA.length, sigB.length) / 3;
  if (totalPixels <= 0) return 0;

  let changed = 0;
  for (let i = 0; i < totalPixels * 3; i += 3) {
    const d = Math.max(
      Math.abs(sigA[i] - sigB[i]),
      Math.abs(sigA[i + 1] - sigB[i + 1]),
      Math.abs(sigA[i + 2] - sigB[i + 2])
    );
    if (d > 18) {
      changed++;
    }
  }
  return (changed / totalPixels) * 100;
}

function getSensitivityThresholdPct(sens: AutoSequenceConfig['changeSensitivity']): number {
  if (sens === 'high') return 1.5;
  if (sens === 'low') return 6.0;
  return 2.8;
}

export class AutoSequenceController {
  private active = false;
  private stopRequested = false;
  private capturedCount = 0;
  private mode: AutoSequenceStatus['mode'] = 'idle';

  public isRunning(): boolean {
    return this.active;
  }

  public requestStop(): void {
    this.stopRequested = true;
  }

  public getStatus(statusText = ''): AutoSequenceStatus {
    return {
      running: this.active,
      mode: this.active ? this.mode : 'idle',
      capturedCount: this.capturedCount,
      statusText,
    };
  }

  public async run(params: {
    config: AutoSequenceConfig;
    rect: CropRect;
    grabFullDisplayPng: () => Promise<Buffer>;
    onCaptureCroppedPng: (croppedPng: Buffer) => Promise<void>;
    onStatusUpdate: (status: AutoSequenceStatus) => void;
  }): Promise<void> {
    if (this.active) return;
    this.active = true;
    this.stopRequested = false;
    this.capturedCount = 0;
    this.mode = params.config.triggerMode;

    const { config, rect, grabFullDisplayPng, onCaptureCroppedPng, onStatusUpdate } = params;

    const emitStatus = (text: string) => {
      onStatusUpdate({
        running: this.active,
        mode: this.active ? this.mode : 'idle',
        capturedCount: this.capturedCount,
        statusText: text,
      });
    };

    const extractCroppedPng = async (fullPng: Buffer): Promise<Buffer> => {
      return sharp(fullPng)
        .extract({
          left: rect.x,
          top: rect.y,
          width: rect.width,
          height: rect.height,
        })
        .flatten({ background: '#ffffff' })
        .removeAlpha()
        .png()
        .toBuffer();
    };

    // Wait while polling ESC every 150ms so user can stop immediately at any moment
    const waitInterruptible = async (totalMs: number, tickMsg?: (remSec: number) => string) => {
      const start = Date.now();
      while (Date.now() - start < totalMs) {
        if (this.stopRequested || (await isNativeEscPressed())) {
          this.stopRequested = true;
          return false;
        }
        if (tickMsg) {
          const rem = Math.max(0, (totalMs - (Date.now() - start)) / 1000);
          emitStatus(tickMsg(rem));
        }
        await sleep(Math.min(180, Math.max(40, totalMs - (Date.now() - start))));
      }
      return !this.stopRequested;
    };

    try {
      let baselineSig: Buffer | null = null;

      // Initial capture or initial baseline
      const firstFull = await grabFullDisplayPng();
      baselineSig = await computeRegionSignature(firstFull, rect);

      if (config.captureInitialOnStart) {
        const cropped = await extractCroppedPng(firstFull);
        await onCaptureCroppedPng(cropped);
        this.capturedCount++;
        emitStatus(`Página inicial capturada (#${this.capturedCount}) • [ESC] Parar`);
      }

      if (config.triggerMode === 'timer') {
        const intervalMs = Math.max(1000, Math.round((config.intervalSec || 5) * 1000));

        while (!this.stopRequested) {
          const ok = await waitInterruptible(
            intervalMs,
            (rem) =>
              `Auto (${config.intervalSec}s) • ${this.capturedCount} capturas • Próxima em ${rem.toFixed(1)}s • [ESC] Parar`
          );
          if (!ok) break;

          const snapFull = await grabFullDisplayPng();
          const nextSig = await computeRegionSignature(snapFull, rect);

          if (config.skipUnchangedInTimer && baselineSig) {
            const diffPct = computeSignatureDiffPercent(baselineSig, nextSig);
            if (diffPct < 0.8 && this.capturedCount > 0) {
              emitStatus(
                `Auto (${config.intervalSec}s) • Tela sem alteração, aguardando... (${this.capturedCount} cap.) • [ESC] Parar`
              );
              continue;
            }
          }

          baselineSig = nextSig;
          const cropped = await extractCroppedPng(snapFull);
          await onCaptureCroppedPng(cropped);
          this.capturedCount++;
          emitStatus(`Capturada #${this.capturedCount} (Intervalo ${config.intervalSec}s) • [ESC] Parar`);
        }
      } else {
        // Mode 2: Automatic Page-Change Detection + Pre-configured Delay!
        const thresholdPct = getSensitivityThresholdPct(config.changeSensitivity);
        const delayAfterMs = Math.max(150, Math.round((config.delayAfterChangeSec || 1.0) * 1000));

        emitStatus(
          `Aguardando mudança de página... (${this.capturedCount} capturadas) • [ESC] Parar`
        );

        while (!this.stopRequested) {
          const ok = await waitInterruptible(240);
          if (!ok) break;

          const probeFull = await grabFullDisplayPng();
          const probeSig = await computeRegionSignature(probeFull, rect);
          const diffPct = baselineSig
            ? computeSignatureDiffPercent(baselineSig, probeSig)
            : 100;

          if (diffPct >= thresholdPct) {
            // Page change detected! Wait the pre-configured delay so page turn / rendering settles
            const waited = await waitInterruptible(
              delayAfterMs,
              (rem) =>
                `Mudança de página detectada! Capturando em ${rem.toFixed(1)}s... • [ESC] Parar`
            );
            if (!waited) break;

            const finalFull = await grabFullDisplayPng();
            const finalSig = await computeRegionSignature(finalFull, rect);

            // Confirm page actually changed compared to last captured baseline (not just a transient popup that closed)
            const finalDiff = baselineSig
              ? computeSignatureDiffPercent(baselineSig, finalSig)
              : 100;

            if (finalDiff >= thresholdPct * 0.65) {
              baselineSig = finalSig;
              const cropped = await extractCroppedPng(finalFull);
              await onCaptureCroppedPng(cropped);
              this.capturedCount++;
              emitStatus(
                `Página #${this.capturedCount} capturada! Aguardando próxima virada... • [ESC] Parar`
              );
            } else {
              emitStatus(
                `Aguardando mudança de página... (${this.capturedCount} capturadas) • [ESC] Parar`
              );
            }
          }
        }
      }
    } finally {
      this.active = false;
      this.stopRequested = false;
      onStatusUpdate({
        running: false,
        mode: 'idle',
        capturedCount: this.capturedCount,
        statusText: `Sequência finalizada (${this.capturedCount} capturas).`,
      });
    }
  }
}
