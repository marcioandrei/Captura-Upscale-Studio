import path from 'path';
import fs from 'fs';
import { execFile } from 'child_process';
import { promisify } from 'util';
import sharp from 'sharp';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import {
  ensureLocalExecutableDir,
  getFastWorkDir,
  getOpenJpegPaths,
  getTesseractPaths,
} from './paths';
import {
  PAPER_RATIOS,
  type CaptureItem,
  type ExportConfig,
  type OcrLanguage,
  type PdfPageNumberFormat,
  type ProgressUpdate,
} from './types';

const execFileAsync = promisify(execFile);

const TARGET_DPI = 300;

function mmToPixelsAt300Dpi(mm: number): number {
  return Math.round((mm / 25.4) * TARGET_DPI);
}

function pdfPointsToPixelsAt300Dpi(pt: number): number {
  return Math.round((pt / 72) * TARGET_DPI);
}

/**
 * Prepares a uniform 300-DPI PNG page buffer/file so all pages in a merged PDF
 * share exact uniform physical dimensions and clean margins.
 */
async function prepareNormalizedPagePng(
  item: CaptureItem,
  refW: number,
  refH: number,
  config: ExportConfig,
  outPngPath: string
): Promise<{ widthPx: number; heightPx: number; widthPt: number; heightPt: number }> {
  const marginPx = mmToPixelsAt300Dpi(Math.max(0, config.pdfMarginMm || 0));

  let canvasW = refW;
  let canvasH = refH;

  if (config.pdfPageLayout !== 'uniform-image') {
    const paper = PAPER_RATIOS[config.pdfPageLayout];
    const isLandscape = refW > refH;
    const [ptShort, ptLong] = paper.pdfPoints;
    const ptW = isLandscape ? ptLong : ptShort;
    const ptH = isLandscape ? ptShort : ptLong;
    canvasW = pdfPointsToPixelsAt300Dpi(ptW);
    canvasH = pdfPointsToPixelsAt300Dpi(ptH);
  }

  const innerW = Math.max(32, canvasW - marginPx * 2);
  const innerH = Math.max(32, canvasH - marginPx * 2);

  // Fast path: exact match with zero margin
  if (
    marginPx === 0 &&
    config.pdfPageLayout === 'uniform-image' &&
    item.width === canvasW &&
    item.height === canvasH
  ) {
    await sharp(item.activePath)
      .flatten({ background: '#ffffff' })
      .withMetadata({ density: TARGET_DPI })
      .png({ compressionLevel: 6 })
      .toFile(outPngPath);
  } else {
    const resizedBuf = await sharp(item.activePath)
      .flatten({ background: '#ffffff' })
      .resize(innerW, innerH, {
        fit: 'contain',
        background: '#ffffff',
        kernel: sharp.kernel.lanczos3,
      })
      .png()
      .toBuffer();

    await sharp({
      create: {
        width: canvasW,
        height: canvasH,
        channels: 3,
        background: { r: 255, g: 255, b: 255 },
      },
    })
      .composite([{ input: resizedBuf, left: marginPx, top: marginPx }])
      .withMetadata({ density: TARGET_DPI })
      .png({ compressionLevel: 6 })
      .toFile(outPngPath);
  }

  return {
    widthPx: canvasW,
    heightPx: canvasH,
    widthPt: (canvasW / TARGET_DPI) * 72,
    heightPt: (canvasH / TARGET_DPI) * 72,
  };
}

export function formatPdfPageNumberLabel(
  pageNumber: number,
  lastNumber: number,
  format: PdfPageNumberFormat
): string {
  if (format === 'page-x') {
    return `Pág. ${pageNumber}`;
  }
  if (format === 'x-of-y') {
    return `${pageNumber} / ${lastNumber}`;
  }
  return String(pageNumber);
}

/**
 * Stamps crisp vector page numbers onto a PDFDocument (both clean PDFs and Tesseract OCR PDFs),
 * supporting custom starting values, 6 page positions, optional cover skip, and automatic
 * readability pill when margins are narrow (< 8 mm).
 */
async function applyPageNumbersToPdfDocument(
  pdfDoc: PDFDocument,
  config: ExportConfig,
  batchStartIndex = 0,
  batchTotalPages?: number
): Promise<void> {
  if (!config.enablePageNumbers) return;

  const pages = pdfDoc.getPages();
  if (pages.length === 0) return;

  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const startVal = Number.isFinite(config.pageNumberStart)
    ? Math.max(0, Math.trunc(config.pageNumberStart))
    : 1;
  const totalInBatch = batchTotalPages ?? pages.length;
  const numberedTotal = config.pageNumberSkipFirst
    ? Math.max(1, totalInBatch - 1)
    : totalInBatch;
  const lastNumber = startVal + numberedTotal - 1;

  const pos = config.pageNumberPosition || 'bottom-center';
  const fmt = config.pageNumberFormat || 'number';
  const marginMm = Math.max(0, config.pdfMarginMm || 0);
  const marginPt = (marginMm / 25.4) * 72;
  const needsBackdropPill = marginMm < 8;

  for (let idx = 0; idx < pages.length; idx++) {
    const globalIdx = batchStartIndex + idx;
    if (config.pageNumberSkipFirst && globalIdx === 0) {
      continue;
    }

    const effectiveOffset = config.pageNumberSkipFirst ? globalIdx - 1 : globalIdx;
    const currentNumber = startVal + effectiveOffset;
    const label = formatPdfPageNumberLabel(currentNumber, lastNumber, fmt);

    const page = pages[idx];
    const { width, height } = page.getSize();

    // Scale font size relative to page height (~11pt on A4 842pt) so visual size is uniform across any DPI/resolution
    const fontSize = Math.max(4.5, Math.min(48, height * 0.0132));
    const textWidth = font.widthOfTextAtSize(label, fontSize);
    const textHeight = font.heightAtSize(fontSize);

    const sideInset = Math.max(marginPt, width * 0.042, fontSize * 1.4);
    const isTop = pos.startsWith('top-');
    const isLeft = pos.endsWith('-left');
    const isRight = pos.endsWith('-right');

    let x: number;
    if (isLeft) {
      x = sideInset;
    } else if (isRight) {
      x = Math.max(fontSize, width - sideInset - textWidth);
    } else {
      x = (width - textWidth) / 2;
    }

    let y: number;
    if (marginMm >= 8 && marginPt > textHeight * 1.3) {
      // Center cleanly inside the white outer margin band so it never touches page content
      if (isTop) {
        y = height - marginPt / 2 - textHeight * 0.35;
      } else {
        y = marginPt / 2 - textHeight * 0.32;
      }
    } else {
      const edgePad = Math.max(height * 0.018, fontSize * 1.05);
      y = isTop ? height - edgePad - textHeight * 0.85 : edgePad;
    }

    if (needsBackdropPill) {
      const padX = fontSize * 0.55;
      const padY = fontSize * 0.28;
      page.drawRectangle({
        x: x - padX,
        y: y - padY,
        width: textWidth + padX * 2,
        height: textHeight * 0.88 + padY * 2,
        color: rgb(1, 1, 1),
        opacity: 0.88,
        borderColor: rgb(0.82, 0.85, 0.89),
        borderWidth: Math.max(0.4, fontSize * 0.05),
      });
    }

    page.drawText(label, {
      x,
      y,
      size: fontSize,
      font,
      color: rgb(0.14, 0.16, 0.2),
    });
  }
}

async function buildCleanPdfFromNormalizedPages(
  normalizedPages: Array<{ pngPath: string; widthPt: number; heightPt: number }>,
  destPdfPath: string,
  config: ExportConfig,
  batchStartIndex = 0,
  batchTotalPages?: number
): Promise<void> {
  const pdfDoc = await PDFDocument.create();
  const jpgQuality = config.jpgQuality ?? 93;

  for (const p of normalizedPages) {
    // Embed high-quality MozJPEG inside PDF to keep 50+ upscaled pages compact yet crisp
    const jpgBuf = await sharp(p.pngPath)
      .jpeg({ quality: Math.max(80, Math.min(100, jpgQuality)), mozjpeg: true })
      .toBuffer();
    const embedded = await pdfDoc.embedJpg(jpgBuf);
    const page = pdfDoc.addPage([p.widthPt, p.heightPt]);
    page.drawImage(embedded, {
      x: 0,
      y: 0,
      width: p.widthPt,
      height: p.heightPt,
    });
  }

  await applyPageNumbersToPdfDocument(
    pdfDoc,
    config,
    batchStartIndex,
    batchTotalPages ?? normalizedPages.length
  );

  const bytes = await pdfDoc.save();
  fs.writeFileSync(destPdfPath, bytes);
}

function resolveOcrLangArg(requested: OcrLanguage[]): string {
  const tess = getTesseractPaths();
  const valid = requested.filter((l) => tess.languages.includes(l));
  if (valid.length > 0) return valid.join('+');
  if (tess.languages.length > 0) return tess.languages.join('+');
  return 'por+eng+spa';
}

async function runTesseractSinglePagePdf(
  pngPath: string,
  outBaseNoExt: string,
  langArg: string
): Promise<string> {
  const tessInfo = getTesseractPaths();
  if (!tessInfo.available) {
    throw new Error('Motor Tesseract OCR não encontrado.');
  }

  // Run from local NTFS cache if workspace is on virtual drive (Z:)
  let exePath = tessInfo.exe;
  let tessdataDir = tessInfo.tessdataDir;
  if (!exePath.toUpperCase().startsWith('C:')) {
    const localTessDir = ensureLocalExecutableDir('tesseract');
    exePath = path.join(localTessDir, 'tesseract.exe');
    tessdataDir = path.join(localTessDir, 'tessdata');
  }

  await execFileAsync(
    exePath,
    [
      pngPath,
      outBaseNoExt,
      '--tessdata-dir',
      tessdataDir,
      '-l',
      langArg,
      '--dpi',
      String(TARGET_DPI),
      'pdf',
    ],
    {
      cwd: path.dirname(exePath),
      timeout: 180_000,
      windowsHide: true,
    }
  );

  const outPdf = `${outBaseNoExt}.pdf`;
  if (!fs.existsSync(outPdf)) {
    throw new Error('Falha ao gerar camada de OCR PDF pelo Tesseract.');
  }
  return outPdf;
}

export async function extractOcrTextFromImage(
  imagePath: string,
  languages: OcrLanguage[]
): Promise<string> {
  const tessInfo = getTesseractPaths();
  if (!tessInfo.available) {
    throw new Error('Motor Tesseract OCR não encontrado.');
  }

  let exePath = tessInfo.exe;
  let tessdataDir = tessInfo.tessdataDir;
  if (!exePath.toUpperCase().startsWith('C:')) {
    const localTessDir = ensureLocalExecutableDir('tesseract');
    exePath = path.join(localTessDir, 'tesseract.exe');
    tessdataDir = path.join(localTessDir, 'tessdata');
  }

  const workDir = getFastWorkDir();
  const tmpIn = path.join(workDir, `ocr_txt_${Date.now()}.png`);
  fs.copyFileSync(imagePath, tmpIn);

  try {
    const langArg = resolveOcrLangArg(languages);
    const { stdout } = await execFileAsync(
      exePath,
      [tmpIn, 'stdout', '--tessdata-dir', tessdataDir, '-l', langArg],
      {
        cwd: path.dirname(exePath),
        timeout: 90_000,
        windowsHide: true,
        maxBuffer: 16 * 1024 * 1024,
      }
    );
    return stdout.trim();
  } finally {
    if (fs.existsSync(tmpIn)) fs.unlinkSync(tmpIn);
  }
}

export function buildOcrFilePath(basePdfPath: string, suffixRaw: string): string {
  const suffix = (suffixRaw || '_ocr').trim() || '_ocr';
  const dir = path.dirname(basePdfPath);
  const ext = path.extname(basePdfPath) || '.pdf';
  const stem = path.basename(basePdfPath, ext);
  if (stem.toLowerCase().endsWith(suffix.toLowerCase())) {
    return path.join(dir, `${stem}${ext}`);
  }
  return path.join(dir, `${stem}${suffix}${ext}`);
}

function computeMedianPageDimensions(items: CaptureItem[]): { refW: number; refH: number } {
  if (items.length === 0) return { refW: 1240, refH: 1754 };
  const ws = items.map((i) => i.width).sort((a, b) => a - b);
  const hs = items.map((i) => i.height).sort((a, b) => a - b);
  const mid = Math.floor(items.length / 2);
  return {
    refW: ws[mid],
    refH: hs[mid],
  };
}

export async function exportSinglePdfWorkflow(
  items: CaptureItem[],
  chosenPdfPath: string,
  config: ExportConfig,
  onProgress: (p: ProgressUpdate) => void
): Promise<{ outputPaths: string[]; ocrOutputPaths: string[] }> {
  const workDir = getFastWorkDir();
  const sessionTag = `pdf_${Date.now()}`;
  const tempFiles: string[] = [];

  // Reference uniform dimensions from median page size so oversized single figures/tables
  // are automatically scaled down proportionally to fit the uniform book page!
  const { refW, refH } = computeMedianPageDimensions(items);

  try {
    const normalized: Array<{ pngPath: string; widthPt: number; heightPt: number }> = [];
    for (let i = 0; i < items.length; i++) {
      onProgress({
        stage: 'pdf',
        current: i + 1,
        total: items.length,
        message: `Preparando página uniforme ${i + 1} de ${items.length}...`,
      });
      const tmpPng = path.join(workDir, `${sessionTag}_norm_${i}.png`);
      tempFiles.push(tmpPng);
      const info = await prepareNormalizedPagePng(items[i], refW, refH, config, tmpPng);
      normalized.push({ pngPath: tmpPng, widthPt: info.widthPt, heightPt: info.heightPt });
    }

    const outputPaths: string[] = [];
    const ocrOutputPaths: string[] = [];

    if (!config.enableOcr) {
      await buildCleanPdfFromNormalizedPages(normalized, chosenPdfPath, config);
      outputPaths.push(chosenPdfPath);
      return { outputPaths, ocrOutputPaths };
    }

    // Step 4 & 5: Build base PDF first (kept on disk if keepNonOcrPdf is checked, else staged in temp),
    // then run multilingual OCR (por + eng + spa) and save final PDF with _ocr suffix!
    const basePdfTarget = config.keepNonOcrPdf
      ? chosenPdfPath
      : path.join(workDir, `${sessionTag}_base.pdf`);
    if (!config.keepNonOcrPdf) {
      tempFiles.push(basePdfTarget);
    }

    await buildCleanPdfFromNormalizedPages(normalized, basePdfTarget, config);
    if (config.keepNonOcrPdf) {
      outputPaths.push(basePdfTarget);
    }

    const langArg = resolveOcrLangArg(config.ocrLanguages);
    const mergedOcrPdf = await PDFDocument.create();

    for (let i = 0; i < normalized.length; i++) {
      onProgress({
        stage: 'ocr',
        current: i + 1,
        total: normalized.length,
        message: `Aplicando OCR (${langArg}) na página ${i + 1} de ${normalized.length}...`,
      });
      const outBase = path.join(workDir, `${sessionTag}_ocr_p${i}`);
      const pageOcrPdfPath = await runTesseractSinglePagePdf(
        normalized[i].pngPath,
        outBase,
        langArg
      );
      tempFiles.push(pageOcrPdfPath);

      const pageBytes = fs.readFileSync(pageOcrPdfPath);
      const srcDoc = await PDFDocument.load(pageBytes);
      const [copiedPage] = await mergedOcrPdf.copyPages(srcDoc, [0]);
      mergedOcrPdf.addPage(copiedPage);
    }

    await applyPageNumbersToPdfDocument(mergedOcrPdf, config, 0, normalized.length);

    const finalOcrPath = buildOcrFilePath(chosenPdfPath, config.ocrSuffix);
    const finalBytes = await mergedOcrPdf.save();
    fs.writeFileSync(finalOcrPath, finalBytes);
    ocrOutputPaths.push(finalOcrPath);
    outputPaths.push(finalOcrPath);

    return { outputPaths, ocrOutputPaths };
  } finally {
    for (const f of tempFiles) {
      if (fs.existsSync(f)) {
        try {
          fs.unlinkSync(f);
        } catch {
          // ignore cleanup locks
        }
      }
    }
  }
}

export async function exportIndividualPdfsWorkflow(
  items: CaptureItem[],
  destFolder: string,
  basePrefix: string,
  config: ExportConfig,
  onProgress: (p: ProgressUpdate) => void
): Promise<{ outputPaths: string[]; ocrOutputPaths: string[] }> {
  const workDir = getFastWorkDir();
  const sessionTag = `mpdf_${Date.now()}`;
  const tempFiles: string[] = [];
  const outputPaths: string[] = [];
  const ocrOutputPaths: string[] = [];

  const { refW, refH } = computeMedianPageDimensions(items);
  const langArg = resolveOcrLangArg(config.ocrLanguages);

  try {
    for (let i = 0; i < items.length; i++) {
      const num = String(i + 1).padStart(3, '0');
      const tmpPng = path.join(workDir, `${sessionTag}_norm_${i}.png`);
      tempFiles.push(tmpPng);

      onProgress({
        stage: config.enableOcr ? 'ocr' : 'pdf',
        current: i + 1,
        total: items.length,
        message: config.enableOcr
          ? `Gerando PDF + OCR (${langArg}) ${i + 1} de ${items.length}...`
          : `Gerando PDF individual ${i + 1} de ${items.length}...`,
      });

      const info = await prepareNormalizedPagePng(items[i], refW, refH, config, tmpPng);
      const cleanName = `${basePrefix}_${num}.pdf`;
      const cleanDest = path.join(destFolder, cleanName);

      if (!config.enableOcr || config.keepNonOcrPdf) {
        await buildCleanPdfFromNormalizedPages(
          [{ pngPath: tmpPng, widthPt: info.widthPt, heightPt: info.heightPt }],
          cleanDest,
          config,
          i,
          items.length
        );
        outputPaths.push(cleanDest);
      }

      if (config.enableOcr) {
        const tmpOcrBase = path.join(workDir, `${sessionTag}_ocr_${i}`);
        const singleOcrPdf = await runTesseractSinglePagePdf(tmpPng, tmpOcrBase, langArg);
        tempFiles.push(singleOcrPdf);

        const finalOcrDest = buildOcrFilePath(cleanDest, config.ocrSuffix);
        if (config.enablePageNumbers) {
          const ocrDoc = await PDFDocument.load(fs.readFileSync(singleOcrPdf));
          await applyPageNumbersToPdfDocument(ocrDoc, config, i, items.length);
          fs.writeFileSync(finalOcrDest, await ocrDoc.save());
        } else {
          fs.copyFileSync(singleOcrPdf, finalOcrDest);
        }
        ocrOutputPaths.push(finalOcrDest);
        outputPaths.push(finalOcrDest);
      }
    }

    return { outputPaths, ocrOutputPaths };
  } finally {
    for (const f of tempFiles) {
      if (fs.existsSync(f)) {
        try {
          fs.unlinkSync(f);
        } catch {
          // ignore
        }
      }
    }
  }
}

export async function exportImagesWorkflow(
  items: CaptureItem[],
  destFolderOrSingleFile: string,
  isSingleFile: boolean,
  basePrefix: string,
  config: ExportConfig,
  onProgress: (p: ProgressUpdate) => void
): Promise<string[]> {
  const outputPaths: string[] = [];
  const ext = config.imageFormat;

  for (let i = 0; i < items.length; i++) {
    onProgress({
      stage: 'export-img',
      current: i + 1,
      total: items.length,
      message: `Exportando ${ext.toUpperCase()} (${i + 1} de ${items.length})...`,
    });

    const num = String(i + 1).padStart(3, '0');
    const destPath = isSingleFile
      ? destFolderOrSingleFile
      : path.join(destFolderOrSingleFile, `${basePrefix}_${num}.${ext}`);

    if (ext === 'png') {
      await sharp(items[i].activePath)
        .withMetadata({ density: TARGET_DPI })
        .png({ compressionLevel: 6 })
        .toFile(destPath);
    } else if (ext === 'jpg') {
      await sharp(items[i].activePath)
        .flatten({ background: '#ffffff' })
        .withMetadata({ density: TARGET_DPI })
        .jpeg({ quality: Math.max(60, Math.min(100, config.jpgQuality)), mozjpeg: true })
        .toFile(destPath);
    } else if (ext === 'jpx') {
      await encodeJpeg2000Jpx(items[i].activePath, destPath, config.jpgQuality);
    }

    outputPaths.push(destPath);
  }

  return outputPaths;
}

async function encodeJpeg2000Jpx(
  inputPath: string,
  destJpxPath: string,
  qualityHint: number
): Promise<void> {
  const opj = getOpenJpegPaths();
  if (!opj.available) {
    throw new Error('Codificador OpenJPEG (JPX/JPEG 2000) não encontrado em vendor/openjpeg.');
  }

  const localOpjDir = ensureLocalExecutableDir('openjpeg');
  const exePath = path.join(localOpjDir, 'opj_compress.exe');
  const workDir = getFastWorkDir();
  const uid = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const tmpInPng = path.join(workDir, `jpx_in_${uid}.png`);
  // Note: opj_compress requires .jp2/.j2k temporary extension, producing ISO JPEG 2000 box format
  const tmpOutJp2 = path.join(workDir, `jpx_out_${uid}.jp2`);

  try {
    await sharp(inputPath)
      .flatten({ background: '#ffffff' })
      .png({ compressionLevel: 3 })
      .toFile(tmpInPng);

    // Compression ratio: 1 = lossless, 2..4 = visually lossless studio quality
    const ratio = qualityHint >= 98 ? '1' : qualityHint >= 90 ? '2' : '4';

    await execFileAsync(exePath, ['-i', tmpInPng, '-o', tmpOutJp2, '-r', ratio], {
      cwd: localOpjDir,
      timeout: 90_000,
      windowsHide: true,
    });

    if (!fs.existsSync(tmpOutJp2)) {
      throw new Error('OpenJPEG não gerou o arquivo JPEG 2000.');
    }

    fs.copyFileSync(tmpOutJp2, destJpxPath);
  } finally {
    if (fs.existsSync(tmpInPng)) fs.unlinkSync(tmpInPng);
    if (fs.existsSync(tmpOutJp2)) fs.unlinkSync(tmpOutJp2);
  }
}
