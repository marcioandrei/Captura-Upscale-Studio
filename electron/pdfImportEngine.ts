import path from 'path';
import fs from 'fs';
import { spawn } from 'child_process';
import {
  ensureLocalExecutableDir,
  getFastWorkDir,
  getPdfiumPaths,
} from './paths';

export interface RenderedPdfResult {
  tempDir: string;
  pagePngPaths: string[];
}

/**
 * Renders every page of an existing PDF file into crisp PNGs on local SSD
 * using bundled PDFium (`vendor/pdfium/win_pdf_helper.exe` + `pdfium.dll`).
 */
export async function renderPdfPagesToTempPngs(
  pdfFilePath: string,
  dpi = 200,
  onPageProgress?: (current: number, total: number, pngPath: string) => void
): Promise<RenderedPdfResult> {
  const pdfiumInfo = getPdfiumPaths();
  if (!pdfiumInfo.available) {
    throw new Error(
      'Motor PDFium nativo não encontrado em vendor/pdfium para importar arquivos PDF.'
    );
  }

  const localEngineDir = ensureLocalExecutableDir('pdfium');
  const exePath = path.join(localEngineDir, 'win_pdf_helper.exe');

  const workDir = getFastWorkDir();
  const uid = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const tempDir = path.join(workDir, `pdf_import_${uid}`);
  fs.mkdirSync(tempDir, { recursive: true });

  // If the source PDF sits on a slow virtual drive (e.g. Z:\), stage a local temp copy
  // if <= 250 MB so PDFium renders at full NVMe SSD speed without virtual file locks.
  let localPdfInput = pdfFilePath;
  let stagedPdfCopy: string | null = null;
  try {
    if (!pdfFilePath.toUpperCase().startsWith('C:')) {
      const stat = fs.statSync(pdfFilePath);
      if (stat.size <= 250 * 1024 * 1024) {
        stagedPdfCopy = path.join(tempDir, '_source_input.pdf');
        fs.copyFileSync(pdfFilePath, stagedPdfCopy);
        localPdfInput = stagedPdfCopy;
      }
    }
  } catch {
    localPdfInput = pdfFilePath;
  }

  const pagePngPaths: string[] = [];

  await new Promise<void>((resolve, reject) => {
    const child = spawn(exePath, [localPdfInput, tempDir, String(dpi)], {
      cwd: localEngineDir,
      windowsHide: true,
    });

    let stdoutRemainder = '';
    let stderrBuf = '';

    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');

    child.stdout.on('data', (chunk: string) => {
      stdoutRemainder += chunk;
      const lines = stdoutRemainder.split(/\r?\n/);
      stdoutRemainder = lines.pop() || '';

      for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line) continue;
        if (line.startsWith('PAGE:')) {
          // Format: PAGE:<idx>:<total>:<fullPath>
          const firstColon = line.indexOf(':');
          const secondColon = line.indexOf(':', firstColon + 1);
          const thirdColon = line.indexOf(':', secondColon + 1);
          if (secondColon > 0 && thirdColon > 0) {
            const cur = Number(line.slice(firstColon + 1, secondColon)) || 1;
            const tot = Number(line.slice(secondColon + 1, thirdColon)) || 1;
            const outPath = line.slice(thirdColon + 1).trim();
            if (outPath && fs.existsSync(outPath)) {
              pagePngPaths.push(outPath);
              onPageProgress?.(cur, tot, outPath);
            }
          }
        }
      }
    });

    child.stderr.on('data', (chunk: string) => {
      stderrBuf += chunk;
    });

    child.on('error', (err) => {
      reject(err);
    });

    child.on('close', (code) => {
      // Flush any trailing line
      const tail = stdoutRemainder.trim();
      if (tail.startsWith('PAGE:')) {
        const parts = tail.split(':');
        if (parts.length >= 4) {
          const cur = Number(parts[1]) || 1;
          const tot = Number(parts[2]) || 1;
          const outPath = parts.slice(3).join(':').trim();
          if (outPath && fs.existsSync(outPath)) {
            pagePngPaths.push(outPath);
            onPageProgress?.(cur, tot, outPath);
          }
        }
      }

      if (stagedPdfCopy && fs.existsSync(stagedPdfCopy)) {
        try {
          fs.unlinkSync(stagedPdfCopy);
        } catch {
          // ignore
        }
      }

      if (code !== 0 && pagePngPaths.length === 0) {
        cleanupTempPdfDir(tempDir);
        reject(
          new Error(
            stderrBuf.trim() || `Falha ao renderizar PDF (código ${code ?? -1}).`
          )
        );
        return;
      }
      resolve();
    });
  });

  return { tempDir, pagePngPaths };
}

export function cleanupTempPdfDir(tempDir: string): void {
  if (!tempDir || !fs.existsSync(tempDir)) return;
  try {
    fs.rmSync(tempDir, { recursive: true, force: true });
  } catch {
    // ignore file locks
  }
}
