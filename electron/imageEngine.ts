import path from 'path';
import fs from 'fs';
import { execFile } from 'child_process';
import { promisify } from 'util';
import sharp from 'sharp';
import {
  ensureLocalExecutableDir,
  getFastWorkDir,
  getRealEsrganPaths,
} from './paths';
import type {
  AnnotationItem,
  CropRect,
  ScannerCleanConfig,
  SharpenStrength,
  UpscaleConfig,
  UpscaleProfile,
} from './types';

const execFileAsync = promisify(execFile);

let cachedGpuName: string | null = null;

export async function detectGpuName(): Promise<string> {
  if (cachedGpuName !== null) return cachedGpuName;
  try {
    const { stdout } = await execFileAsync(
      'powershell.exe',
      [
        '-NoProfile',
        '-Command',
        '(Get-CimInstance Win32_VideoController | Select-Object -ExpandProperty Name) -join " / "',
      ],
      { timeout: 5000, windowsHide: true }
    );
    cachedGpuName = stdout.trim() || 'GPU Padrão do Sistema';
  } catch {
    cachedGpuName = 'GPU / CPU Padrão';
  }
  return cachedGpuName;
}

export async function getImageDimensions(
  filePath: string
): Promise<{ width: number; height: number }> {
  const meta = await sharp(filePath).metadata();
  return {
    width: meta.width || 1,
    height: meta.height || 1,
  };
}

export async function createThumbnailDataUrl(filePath: string): Promise<string> {
  const buf = await sharp(filePath)
    .resize({ width: 320, height: 240, fit: 'inside', withoutEnlargement: true })
    .jpeg({ quality: 82, mozjpeg: true })
    .toBuffer();
  return `data:image/jpeg;base64,${buf.toString('base64')}`;
}

export async function cropImageFile(
  inputPath: string,
  outputPath: string,
  rect: CropRect
): Promise<{ width: number; height: number }> {
  const meta = await sharp(inputPath).metadata();
  const imgW = meta.width || 1;
  const imgH = meta.height || 1;

  const left = Math.max(0, Math.min(imgW - 4, Math.round(rect.x)));
  const top = Math.max(0, Math.min(imgH - 4, Math.round(rect.y)));
  const width = Math.max(4, Math.min(imgW - left, Math.round(rect.width)));
  const height = Math.max(4, Math.min(imgH - top, Math.round(rect.height)));

  await sharp(inputPath)
    .extract({ left, top, width, height })
    .png({ compressionLevel: 6 })
    .toFile(outputPath);

  return { width, height };
}

export async function rotateImageFile(
  inputPath: string,
  outputPath: string,
  angle: 90 | -90 | 180
): Promise<{ width: number; height: number }> {
  await sharp(inputPath).rotate(angle).png({ compressionLevel: 6 }).toFile(outputPath);
  return getImageDimensions(outputPath);
}

/**
 * Scanner / Document Page Cleanup Filter (Pre-OCR):
 * Whitens light gray, cream, sepia, or shadowed paper backgrounds to pure #FFFFFF
 * and deepens dark glyph strokes for cleaner PDFs, lighter files, and higher OCR accuracy,
 * while optionally preserving colorful illustrations, charts, and highlights ('color' mode)
 * or converting to crisp anti-aliased high-contrast grayscale ('bw' mode).
 */
export async function cleanScannerEffectFile(
  inputPath: string,
  outputPath: string,
  config: ScannerCleanConfig
): Promise<{ width: number; height: number }> {
  const { data, info } = await sharp(inputPath)
    .flatten({ background: '#ffffff' })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const width = info.width;
  const height = info.height;
  const out = Buffer.allocUnsafe(data.length);

  const whitePoint =
    config.intensity === 'soft' ? 226 : config.intensity === 'strong' ? 192 : 210;
  const blackPoint =
    config.intensity === 'soft' ? 30 : config.intensity === 'strong' ? 66 : 46;
  const invRange = 1 / Math.max(1, whitePoint - blackPoint);
  const gamma = config.intensity === 'strong' ? 0.82 : 0.9;

  // Precompute 256-entry LUT for neutral luminance remapping -> ultra fast (~10ms for 4MP!)
  const neutralLut = new Uint8Array(256);
  for (let l = 0; l < 256; l++) {
    if (l >= whitePoint) {
      neutralLut[l] = 255;
    } else if (l <= blackPoint) {
      // Keep tiny proportional detail in dark strokes for smooth anti-aliasing
      neutralLut[l] = Math.round((l / Math.max(1, blackPoint)) * 14);
    } else {
      const t = (l - blackPoint) * invRange;
      neutralLut[l] = Math.min(255, Math.max(0, Math.round(255 * Math.pow(t, gamma))));
    }
  }

  const isBw = config.mode === 'bw';
  const len = data.length;

  if (isBw) {
    for (let i = 0; i < len; i += 3) {
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const lum = (77 * r + 150 * g + 29 * b) >> 8;
      const v = neutralLut[lum];
      out[i] = v;
      out[i + 1] = v;
      out[i + 2] = v;
    }
  } else {
    for (let i = 0; i < len; i += 3) {
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];

      const maxC = r > g ? (r > b ? r : b) : g > b ? g : b;
      const minC = r < g ? (r < b ? r : b) : g < b ? g : b;
      const chroma = maxC - minC;
      const lum = (77 * r + 150 * g + 29 * b) >> 8;
      const cleanNeutral = neutralLut[lum];

      // Low-chroma pixels (white/gray/cream/sepia paper & black/gray text) snap cleanly to pure paper & crisp ink
      if (chroma <= 24) {
        out[i] = cleanNeutral;
        out[i + 1] = cleanNeutral;
        out[i + 2] = cleanNeutral;
      } else {
        // Colorful pixels (charts, photos, colored headings, highlights):
        // smoothly preserve original color saturation while gently brightening very bright pastel haze
        const colorWeight = chroma >= 56 ? 1 : (chroma - 24) / 32;
        const boost = lum > whitePoint ? 1.04 : 1.02;
        const cr = Math.min(255, Math.round(r * boost));
        const cg = Math.min(255, Math.round(g * boost));
        const cb = Math.min(255, Math.round(b * boost));

        out[i] = Math.round(cleanNeutral * (1 - colorWeight) + cr * colorWeight);
        out[i + 1] = Math.round(cleanNeutral * (1 - colorWeight) + cg * colorWeight);
        out[i + 2] = Math.round(cleanNeutral * (1 - colorWeight) + cb * colorWeight);
      }
    }
  }

  const sharpenSigma = config.intensity === 'soft' ? 0.85 : 0.95;
  const sharpenM2 = config.intensity === 'strong' ? 2.6 : 2.0;

  await sharp(out, {
    raw: {
      width,
      height,
      channels: 3,
    },
  })
    .sharpen({
      sigma: sharpenSigma,
      m1: 0.25,
      m2: sharpenM2,
    })
    .withMetadata({ density: 300 })
    .png({ compressionLevel: 6 })
    .toFile(outputPath);

  return { width, height };
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function buildAnnotationsSvg(
  annotations: AnnotationItem[],
  width: number,
  height: number
): string {
  const parts: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
  ];

  const minDim = Math.min(width, height);

  for (const ann of annotations) {
    if (ann.type === 'arrow') {
      const x1 = ann.x1 * width;
      const y1 = ann.y1 * height;
      const x2 = ann.x2 * width;
      const y2 = ann.y2 * height;
      const sw = Math.max(2, (ann.strokeWidth / 1000) * minDim);
      const angle = Math.atan2(y2 - y1, x2 - x1);
      const headLen = Math.max(14, sw * 3.8);
      const headAng = Math.PI / 6.2;

      const hx1 = x2 - headLen * Math.cos(angle - headAng);
      const hy1 = y2 - headLen * Math.sin(angle - headAng);
      const hx2 = x2 - headLen * Math.cos(angle + headAng);
      const hy2 = y2 - headLen * Math.sin(angle + headAng);
      const lineEndX = x2 - headLen * 0.65 * Math.cos(angle);
      const lineEndY = y2 - headLen * 0.65 * Math.sin(angle);

      parts.push(
        `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${lineEndX.toFixed(1)}" y2="${lineEndY.toFixed(1)}" stroke="${ann.color}" stroke-width="${sw.toFixed(1)}" stroke-linecap="round" />`,
        `<polygon points="${x2.toFixed(1)},${y2.toFixed(1)} ${hx1.toFixed(1)},${hy1.toFixed(1)} ${hx2.toFixed(1)},${hy2.toFixed(1)}" fill="${ann.color}" />`
      );
    } else if (ann.type === 'shape') {
      const x = ann.x * width;
      const y = ann.y * height;
      const w = Math.max(4, ann.w * width);
      const h = Math.max(4, ann.h * height);
      const sw = Math.max(2, (ann.strokeWidth / 1000) * minDim);

      if (ann.shapeKind === 'highlight') {
        parts.push(
          `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" rx="4" fill="${ann.color}" fill-opacity="0.36" />`
        );
      } else if (ann.shapeKind === 'rect') {
        parts.push(
          `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" rx="6" fill="none" stroke="${ann.color}" stroke-width="${sw.toFixed(1)}" />`
        );
      } else if (ann.shapeKind === 'ellipse') {
        const cx = x + w / 2;
        const cy = y + h / 2;
        parts.push(
          `<ellipse cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" rx="${(w / 2).toFixed(1)}" ry="${(h / 2).toFixed(1)}" fill="none" stroke="${ann.color}" stroke-width="${sw.toFixed(1)}" />`
        );
      } else if (ann.shapeKind === 'callout') {
        const tailX = x + Math.min(w * 0.25, 28);
        const tailTipX = Math.max(0, x - Math.min(w * 0.12, 18));
        const tailTipY = y + h + Math.min(h * 0.35, 26);
        const tailX2 = tailX + Math.min(w * 0.2, 22);
        const fontSize = Math.max(13, Math.round(height * 0.022));
        const lines = (ann.text || 'Nota').split('\n');

        parts.push(
          `<polygon points="${tailX.toFixed(1)},${(y + h - 2).toFixed(1)} ${tailTipX.toFixed(1)},${tailTipY.toFixed(1)} ${tailX2.toFixed(1)},${(y + h - 2).toFixed(1)}" fill="${ann.color}" />`,
          `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" rx="10" fill="${ann.color}" />`
        );
        lines.forEach((ln, idx) => {
          const ty = y + fontSize * 1.25 + idx * (fontSize * 1.25);
          parts.push(
            `<text x="${(x + 12).toFixed(1)}" y="${ty.toFixed(1)}" fill="#ffffff" font-family="Segoe UI, Arial, sans-serif" font-weight="bold" font-size="${fontSize}">${escapeXml(ln)}</text>`
          );
        });
      }
    } else if (ann.type === 'text') {
      const x = ann.x * width;
      const y = ann.y * height;
      const fontSize = Math.max(14, Math.round((ann.fontSizePct / 100) * height));
      const lines = (ann.text || '').split('\n');
      const maxChars = Math.max(1, ...lines.map((l) => l.length));
      const padX = Math.round(fontSize * 0.48);
      const padY = Math.round(fontSize * 0.35);
      const boxW = Math.round(maxChars * fontSize * 0.6 + padX * 2);
      const boxH = Math.round(lines.length * fontSize * 1.26 + padY * 2);

      if (ann.hasBg) {
        parts.push(
          `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${boxW}" height="${boxH}" rx="7" fill="${ann.bgColor || '#0f172a'}" fill-opacity="0.88" stroke="${ann.color}" stroke-width="2" />`
        );
      }

      lines.forEach((ln, idx) => {
        const ty = y + padY + fontSize * 0.92 + idx * (fontSize * 1.26);
        parts.push(
          `<text x="${(x + padX).toFixed(1)}" y="${ty.toFixed(1)}" fill="${ann.color}" font-family="Segoe UI, Arial, sans-serif" font-weight="bold" font-size="${fontSize}">${escapeXml(ln)}</text>`
        );
      });
    } else if (ann.type === 'stamp') {
      const cx = ann.x * width;
      const cy = ann.y * height;
      const r = Math.max(14, Math.round(((ann.sizePct / 100) * height) / 2));
      const fontSize = Math.round(r * 1.18);
      const sw = Math.max(2, Math.round(r * 0.14));

      parts.push(
        `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${r}" fill="${ann.color}" stroke="#ffffff" stroke-width="${sw}" />`,
        `<text x="${cx.toFixed(1)}" y="${(cy + fontSize * 0.36).toFixed(1)}" text-anchor="middle" fill="#ffffff" font-family="Segoe UI, Arial, sans-serif" font-weight="bold" font-size="${fontSize}">${escapeXml(ann.label)}</text>`
      );
    }
  }

  parts.push('</svg>');
  return parts.join('');
}

export async function renderAnnotationsOntoImage(
  cleanImagePath: string,
  outputPath: string,
  annotations: AnnotationItem[]
): Promise<{ width: number; height: number }> {
  const dims = await getImageDimensions(cleanImagePath);
  if (!annotations || annotations.length === 0) {
    await sharp(cleanImagePath).png({ compressionLevel: 6 }).toFile(outputPath);
    return dims;
  }

  const svg = buildAnnotationsSvg(annotations, dims.width, dims.height);
  await sharp(cleanImagePath)
    .composite([{ input: Buffer.from(svg, 'utf-8'), top: 0, left: 0 }])
    .withMetadata({ density: 300 })
    .png({ compressionLevel: 6 })
    .toFile(outputPath);

  return dims;
}

function getSharpenParams(
  profile: UpscaleProfile,
  strength: SharpenStrength
): { sigma: number; m1: number; m2: number } {
  const mult = strength === 'soft' ? 0.65 : strength === 'strong' ? 1.35 : 1.0;
  if (profile === 'text') {
    // Low m1 keeps white paper clean; higher m2 sharpens glyph stems and curves
    return {
      sigma: 0.95,
      m1: 0.35 * mult,
      m2: 2.8 * mult,
    };
  }
  if (profile === 'mixed') {
    return {
      sigma: 1.0,
      m1: 0.55 * mult,
      m2: 2.0 * mult,
    };
  }
  return {
    sigma: 1.1,
    m1: 0.7 * mult,
    m2: 1.4 * mult,
  };
}

export async function upscaleImageFile(
  inputPath: string,
  outputPath: string,
  config: UpscaleConfig
): Promise<{ width: number; height: number; engineUsed: 'vulkan-gpu' | 'cpu-fast' }> {
  const orig = await getImageDimensions(inputPath);
  const targetW = Math.round(orig.width * config.scale);
  const targetH = Math.round(orig.height * config.scale);

  const applyPostScannerIfRequested = async () => {
    if (!config.autoScannerClean) return;
    const workDir = getFastWorkDir();
    const tmpClean = path.join(
      workDir,
      `scan_post_${Date.now()}_${Math.random().toString(36).slice(2, 7)}.png`
    );
    try {
      await cleanScannerEffectFile(outputPath, tmpClean, {
        mode: config.scannerCleanMode || 'color',
        intensity: config.sharpenStrength,
      });
      fs.copyFileSync(tmpClean, outputPath);
    } finally {
      if (fs.existsSync(tmpClean)) fs.unlinkSync(tmpClean);
    }
  };

  // 1x: crisp cleanup & contrast-adaptive sharpening without changing resolution
  if (config.scale === 1) {
    await runCpuFastUpscale(inputPath, outputPath, config, targetW, targetH);
    await applyPostScannerIfRequested();
    return { width: targetW, height: targetH, engineUsed: 'cpu-fast' };
  }

  const esrgan = getRealEsrganPaths();
  const wantGpu =
    (config.engine === 'vulkan-gpu' || config.engine === 'auto') && esrgan.available;

  if (wantGpu) {
    try {
      await runVulkanUpscale(inputPath, outputPath, config, targetW, targetH);
      await applyPostScannerIfRequested();
      const dims = await getImageDimensions(outputPath);
      return { width: dims.width, height: dims.height, engineUsed: 'vulkan-gpu' };
    } catch (err) {
      console.warn('Vulkan GPU upscale failed, falling back to fast CPU engine:', err);
      // Automatic fallback for notebooks without Vulkan 1.1 compatible drivers
    }
  }

  await runCpuFastUpscale(inputPath, outputPath, config, targetW, targetH);
  await applyPostScannerIfRequested();
  const dims = await getImageDimensions(outputPath);
  return { width: dims.width, height: dims.height, engineUsed: 'cpu-fast' };
}

async function runVulkanUpscale(
  inputPath: string,
  outputPath: string,
  config: UpscaleConfig,
  targetW: number,
  targetH: number
): Promise<void> {
  const localEngineDir = ensureLocalExecutableDir('realesrgan');
  const exePath = path.join(localEngineDir, 'realesrgan-ncnn-vulkan.exe');
  const modelsDir = path.join(localEngineDir, 'models');

  const workDir = getFastWorkDir();
  const uid = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const tmpIn = path.join(workDir, `esr_in_${uid}.png`);
  const tmpOut = path.join(workDir, `esr_out_${uid}.png`);

  try {
    // Convert to 24-bit RGB (3 channels) before invoking realesrgan-ncnn-vulkan:
    // 32-bit RGBA screenshots trigger a Vulkan alpha-shader fence error (-4) on some GPUs.
    await sharp(inputPath)
      .flatten({ background: '#ffffff' })
      .removeAlpha()
      .png({ compressionLevel: 3 })
      .toFile(tmpIn);

    // Choose model and native scale:
    // - 'text': realesr-animevideov3 supports native 2x, 3x, 4x with ultra-clean font strokes & lines
    // - 'mixed' / 'photo': realesrgan-x4plus runs at 4x, then Lanczos3 downsamples if user picked 2x or 3x
    let modelName = 'realesrgan-x4plus';
    let nativeScale = 4;

    if (config.profile === 'text') {
      modelName = 'realesr-animevideov3';
      nativeScale = config.scale;
    } else {
      modelName = 'realesrgan-x4plus';
      nativeScale = 4;
    }

    const { stderr } = await execFileAsync(
      exePath,
      [
        '-i',
        tmpIn,
        '-o',
        tmpOut,
        '-n',
        modelName,
        '-s',
        String(nativeScale),
        '-m',
        modelsDir,
        '-f',
        'png',
      ],
      {
        cwd: localEngineDir,
        timeout: 180_000,
        windowsHide: true,
      }
    );

    if (
      !fs.existsSync(tmpOut) ||
      /vkWaitForFences failed|vkQueueSubmit failed|failed/i.test(stderr || '')
    ) {
      throw new Error(`Real-ESRGAN Vulkan falhou: ${stderr || 'sem arquivo de saída'}`);
    }

    const sharpenParams = getSharpenParams(config.profile, config.sharpenStrength);
    let pipeline = sharp(tmpOut);

    if (nativeScale !== config.scale) {
      pipeline = pipeline.resize(targetW, targetH, {
        kernel: sharp.kernel.lanczos3,
        fit: 'fill',
      });
    }

    // Subtle edge polish so fonts & lines stay razor crisp
    pipeline = pipeline.sharpen({
      sigma: sharpenParams.sigma,
      m1: sharpenParams.m1 * 0.6,
      m2: sharpenParams.m2 * 0.65,
    });

    await pipeline.withMetadata({ density: 300 }).png({ compressionLevel: 6 }).toFile(outputPath);
  } finally {
    if (fs.existsSync(tmpIn)) fs.unlinkSync(tmpIn);
    if (fs.existsSync(tmpOut)) fs.unlinkSync(tmpOut);
  }
}

async function runCpuFastUpscale(
  inputPath: string,
  outputPath: string,
  config: UpscaleConfig,
  targetW: number,
  targetH: number
): Promise<void> {
  const sharpenParams = getSharpenParams(config.profile, config.sharpenStrength);
  let pipeline = sharp(inputPath);

  if (config.scale > 1) {
    pipeline = pipeline.resize(targetW, targetH, {
      kernel: sharp.kernel.lanczos3,
      fit: 'fill',
    });
  }

  if (config.profile === 'text') {
    // Micro-contrast boost cleans faint compression haze around dark characters on light pages
    pipeline = pipeline.linear(1.035, -4);
  }

  pipeline = pipeline.sharpen({
    sigma: sharpenParams.sigma,
    m1: sharpenParams.m1,
    m2: sharpenParams.m2,
  });

  await pipeline.withMetadata({ density: 300 }).png({ compressionLevel: 6 }).toFile(outputPath);
}
