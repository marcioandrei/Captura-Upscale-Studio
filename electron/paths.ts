import path from 'path';
import fs from 'fs';
import os from 'os';
import { app } from 'electron';

export function getVendorRoot(): string {
  if (app.isPackaged) {
    return path.join(process.resourcesPath, 'vendor');
  }
  return path.resolve(__dirname, '..', 'vendor');
}

export function getRealEsrganPaths(): {
  exe: string;
  modelsDir: string;
  available: boolean;
} {
  const dir = path.join(getVendorRoot(), 'realesrgan');
  const exe = path.join(dir, 'realesrgan-ncnn-vulkan.exe');
  const modelsDir = path.join(dir, 'models');
  return {
    exe,
    modelsDir,
    available: fs.existsSync(exe) && fs.existsSync(modelsDir),
  };
}

export function getOpenJpegPaths(): {
  exe: string;
  available: boolean;
} {
  const exe = path.join(getVendorRoot(), 'openjpeg', 'opj_compress.exe');
  return {
    exe,
    available: fs.existsSync(exe),
  };
}

export function getTesseractPaths(): {
  exe: string;
  tessdataDir: string;
  available: boolean;
  languages: string[];
} {
  const vendorDir = path.join(getVendorRoot(), 'tesseract');
  const vendorExe = path.join(vendorDir, 'tesseract.exe');
  const vendorTessdata = path.join(vendorDir, 'tessdata');

  let exe = vendorExe;
  let tessdataDir = vendorTessdata;

  if (!fs.existsSync(exe)) {
    const sysDir = 'C:\\Program Files\\Tesseract-OCR';
    const sysExe = path.join(sysDir, 'tesseract.exe');
    const sysTessdata = path.join(sysDir, 'tessdata');
    if (fs.existsSync(sysExe)) {
      exe = sysExe;
      tessdataDir = sysTessdata;
    }
  }

  const available = fs.existsSync(exe) && fs.existsSync(tessdataDir);
  const languages: string[] = [];
  if (available) {
    for (const lang of ['por', 'eng', 'spa']) {
      if (fs.existsSync(path.join(tessdataDir, `${lang}.traineddata`))) {
        languages.push(lang);
      }
    }
  }

  return { exe, tessdataDir, available, languages };
}

export function getWinHelperPaths(): {
  exe: string;
  available: boolean;
} {
  const exe = path.join(getVendorRoot(), 'winhelper', 'win_scroll_helper.exe');
  return {
    exe,
    available: fs.existsSync(exe),
  };
}

export function getPdfiumPaths(): {
  exe: string;
  dll: string;
  available: boolean;
} {
  const dir = path.join(getVendorRoot(), 'pdfium');
  const exe = path.join(dir, 'win_pdf_helper.exe');
  const dll = path.join(dir, 'pdfium.dll');
  return {
    exe,
    dll,
    available: fs.existsSync(exe) && fs.existsSync(dll),
  };
}

export function getSessionStorageDir(): string {
  const dir = path.join(app.getPath('userData'), 'session_captures');
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}

export function getSessionManifestPath(): string {
  return path.join(app.getPath('userData'), 'session_manifest_v1.json');
}

export function getAppSettingsPath(): string {
  return path.join(app.getPath('userData'), 'app_settings_v1.json');
}

/**
 * Local NTFS temp directory on C: for fast native binary execution
 * (avoids Google Drive Z: virtual filesystem locks and overhead).
 */
export function getFastWorkDir(): string {
  const dir = path.join(os.tmpdir(), 'captura_upscale_work');
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}

/**
 * Ensures native binaries inside vendor/ run from a local NTFS cache folder
 * if the project is currently sitting on a virtual drive like Google Drive (Z:).
 */
let cachedLocalVendorDir: string | null = null;

export function ensureLocalExecutableDir(
  subFolder: 'realesrgan' | 'openjpeg' | 'tesseract' | 'winhelper' | 'pdfium'
): string {
  const srcDir = path.join(getVendorRoot(), subFolder);
  if (!fs.existsSync(srcDir)) return srcDir;

  // If already on C: (e.g., installed app), run directly without copying
  if (srcDir.toUpperCase().startsWith('C:')) {
    return srcDir;
  }

  if (!cachedLocalVendorDir) {
    cachedLocalVendorDir = path.join(app.getPath('userData'), 'native_engines_cache_v1');
  }
  const destDir = path.join(cachedLocalVendorDir, subFolder);

  const markerFile =
    subFolder === 'realesrgan'
      ? 'realesrgan-ncnn-vulkan.exe'
      : subFolder === 'openjpeg'
        ? 'opj_compress.exe'
        : subFolder === 'winhelper'
          ? 'win_scroll_helper.exe'
          : subFolder === 'pdfium'
            ? 'win_pdf_helper.exe'
            : 'tesseract.exe';

  const srcMarker = path.join(srcDir, markerFile);
  const destMarker = path.join(destDir, markerFile);

  let needsCopy = !fs.existsSync(destMarker);
  if (!needsCopy && fs.existsSync(srcMarker)) {
    const sStat = fs.statSync(srcMarker);
    const dStat = fs.statSync(destMarker);
    if (sStat.size !== dStat.size || sStat.mtimeMs > dStat.mtimeMs + 1000) {
      needsCopy = true;
    }
  }

  if (needsCopy) {
    copyDirRecursiveSync(srcDir, destDir);
  }
  return destDir;
}

function copyDirRecursiveSync(src: string, dest: string): void {
  if (!fs.existsSync(dest)) {
    fs.mkdirSync(dest, { recursive: true });
  }
  const entries = fs.readdirSync(src, { withFileTypes: true });
  for (const entry of entries) {
    const s = path.join(src, entry.name);
    const d = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyDirRecursiveSync(s, d);
    } else {
      fs.copyFileSync(s, d);
    }
  }
}
