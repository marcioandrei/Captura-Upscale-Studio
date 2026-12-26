import path from 'path';
import fs from 'fs';
import {
  app,
  BrowserWindow,
  clipboard,
  desktopCapturer,
  dialog,
  globalShortcut,
  ipcMain,
  Menu,
  nativeImage,
  net,
  protocol,
  screen,
  shell,
} from 'electron';
import { pathToFileURL } from 'url';
import sharp from 'sharp';
import {
  ensureLocalExecutableDir,
  getAppSettingsPath,
  getOpenJpegPaths,
  getPdfiumPaths,
  getRealEsrganPaths,
  getSessionManifestPath,
  getSessionStorageDir,
  getTesseractPaths,
} from './paths';
import {
  cleanScannerEffectFile,
  createThumbnailDataUrl,
  cropImageFile,
  detectGpuName,
  getImageDimensions,
  renderAnnotationsOntoImage,
  rotateImageFile,
  upscaleImageFile,
} from './imageEngine';
import {
  cleanupTempPdfDir,
  renderPdfPagesToTempPngs,
} from './pdfImportEngine';
import {
  exportImagesWorkflow,
  exportIndividualPdfsWorkflow,
  exportSinglePdfWorkflow,
  extractOcrTextFromImage,
} from './exportEngine';
import {
  executeScrollingCaptureLoop,
  sliceStitchedScrollIntoPages,
} from './scrollCaptureEngine';
import { AutoSequenceController } from './autoSequenceEngine';
import {
  PAPER_RATIOS,
  type ActiveProjectInfo,
  type AnnotationItem,
  type AppPreferences,
  type AutoSequenceConfig,
  type AutoSequenceStatus,
  type CaptureConfig,
  type CaptureHistorySnapshot,
  type CaptureItem,
  type CropRect,
  type ExportConfig,
  type ExportResult,
  type OcrLanguage,
  type OverlayCompletePayload,
  type OverlayInitPayload,
  type OverlayPurpose,
  type ProgressUpdate,
  type RecentProjectEntry,
  type ScannerCleanConfig,
  type ScrollCaptureConfig,
  type SystemCapabilities,
  type ToastPayload,
  type UpscaleConfig,
} from './types';

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'local-media',
    privileges: {
      secure: true,
      standard: true,
      supportFetchAPI: true,
      bypassCSP: true,
      stream: true,
    },
  },
]);

const isDev = process.env.CAPTURA_DEV === '1';
const DEV_URL = 'http://127.0.0.1:5175';

let mainWindow: BrowserWindow | null = null;
const overlayWindows = new Map<number, BrowserWindow>();
const overlayPayloads = new Map<number, OverlayInitPayload>();
const overlayPngBuffers = new Map<number, Buffer>();
let activeOverlayDisplayId: number | null = null;

let toastWindow: BrowserWindow | null = null;
let toastHideTimer: NodeJS.Timeout | null = null;

let restoreMainWindowAfterOverlay = false;
let hotkeyPaused = false;
let captureInProgress = false;
let scrollAbortRequested = false;

const autoSeqController = new AutoSequenceController();

let sessionItems: CaptureItem[] = [];
let activeAnchorItemId: string | null = null;

const DEFAULT_SCROLL_CONFIG: ScrollCaptureConfig = {
  sliceMode: 'standard',
  standardPaper: 'A4',
  orientation: 'portrait',
  customWidth: 1240,
  customHeight: 1754,
  marginMm: 15,
  marginColorMode: 'auto',
  avoidSplittingLines: true,
  scrollStepNotches: 2,
  scrollSettleMs: 260,
  maxFrames: 160,
};

const DEFAULT_AUTOSEQ_CONFIG: AutoSequenceConfig = {
  triggerMode: 'page-change',
  intervalSec: 5,
  skipUnchangedInTimer: true,
  delayAfterChangeSec: 1.2,
  changeSensitivity: 'normal',
  captureInitialOnStart: true,
};

const DEFAULT_CAPTURE_CONFIG: CaptureConfig = {
  mode: 'free',
  standardPaper: 'A4',
  orientation: 'portrait',
  standardHeightPct: 82,
  lockedStandardWidth: 0,
  lockedStandardHeight: 0,
  customWidth: 1024,
  customHeight: 1372,
  lockPosition: false,
  lockedX: 120,
  lockedY: 60,
  lockedDisplayId: undefined,
  hotkey: 'F9',
  showSeriesToast: true,
  scrollConfig: DEFAULT_SCROLL_CONFIG,
  autoSeqConfig: DEFAULT_AUTOSEQ_CONFIG,
};

let captureConfig: CaptureConfig = { ...DEFAULT_CAPTURE_CONFIG };
let activeProject: ActiveProjectInfo | null = null;
let appPreferences: AppPreferences = {
  showWelcomeOnStartup: true,
  lastProjectParentDir: '',
  recentProjects: [],
};
// Tracks last activePath synced per projectSyncedPath so we only write changed files!
const lastSyncedSourceByDest = new Map<string, string>();

async function loadRendererWindow(win: BrowserWindow, params = ''): Promise<void> {
  if (isDev) {
    await win.loadURL(`${DEV_URL}${params ? `#${params}` : ''}`);
    return;
  }
  const indexHtml = path.join(__dirname, '..', 'dist', 'index.html');
  if (params) {
    await win.loadFile(indexHtml, { hash: params });
  } else {
    await win.loadFile(indexHtml);
  }
}

function loadPersistedState(): void {
  try {
    const defaultDocs = app.getPath('documents');
    appPreferences.lastProjectParentDir = defaultDocs;

    const settingsFile = getAppSettingsPath();
    if (fs.existsSync(settingsFile)) {
      const parsed = JSON.parse(fs.readFileSync(settingsFile, 'utf-8'));
      const rawCfg = parsed.captureConfig || {};
      captureConfig = {
        ...DEFAULT_CAPTURE_CONFIG,
        ...rawCfg,
        scrollConfig: { ...DEFAULT_SCROLL_CONFIG, ...(rawCfg.scrollConfig || {}) },
        autoSeqConfig: { ...DEFAULT_AUTOSEQ_CONFIG, ...(rawCfg.autoSeqConfig || {}) },
      };
      if (parsed.activeProject && parsed.activeProject.folderPath) {
        if (fs.existsSync(parsed.activeProject.folderPath)) {
          activeProject = parsed.activeProject;
        }
      }
      if (parsed.preferences) {
        const rawRecents: RecentProjectEntry[] = Array.isArray(
          parsed.preferences.recentProjects
        )
          ? parsed.preferences.recentProjects.filter(
              (r: RecentProjectEntry) =>
                r &&
                typeof r.folderPath === 'string' &&
                r.folderPath.length > 0 &&
                fs.existsSync(r.folderPath)
            )
          : [];
        appPreferences = {
          showWelcomeOnStartup:
            typeof parsed.preferences.showWelcomeOnStartup === 'boolean'
              ? parsed.preferences.showWelcomeOnStartup
              : true,
          lastProjectParentDir:
            parsed.preferences.lastProjectParentDir || defaultDocs,
          recentProjects: rawRecents.slice(0, 8),
        };
      }
      if (activeProject && fs.existsSync(activeProject.folderPath)) {
        const normActive = path.resolve(activeProject.folderPath).toLowerCase();
        const filtered = appPreferences.recentProjects.filter(
          (r) => path.resolve(r.folderPath).toLowerCase() !== normActive
        );
        appPreferences.recentProjects = [
          { ...activeProject, lastOpenedAt: Date.now() },
          ...filtered,
        ].slice(0, 8);
      }
    }
  } catch (err) {
    console.warn('Failed to load settings:', err);
  }

  try {
    const manifest = getSessionManifestPath();
    if (fs.existsSync(manifest)) {
      const parsed = JSON.parse(fs.readFileSync(manifest, 'utf-8')) as CaptureItem[];
      if (Array.isArray(parsed)) {
        sessionItems = parsed.filter((it) => it && it.activePath && fs.existsSync(it.activePath));
        for (const it of sessionItems) {
          if (it.projectSyncedPath && fs.existsSync(it.projectSyncedPath)) {
            lastSyncedSourceByDest.set(it.projectSyncedPath, it.activePath);
          }
        }
        activeAnchorItemId =
          sessionItems.length > 0 ? sessionItems[sessionItems.length - 1].id : null;
      }
    }
  } catch (err) {
    console.warn('Failed to load session manifest:', err);
  }
}

function persistSettings(): void {
  try {
    fs.writeFileSync(
      getAppSettingsPath(),
      JSON.stringify(
        {
          captureConfig,
          activeProject,
          preferences: appPreferences,
        },
        null,
        2
      ),
      'utf-8'
    );
  } catch (err) {
    console.warn('Failed to save settings:', err);
  }
}

function recordRecentProject(proj: ActiveProjectInfo): void {
  const norm = path.resolve(proj.folderPath).toLowerCase();
  const existing = (appPreferences.recentProjects || []).filter(
    (r) =>
      r &&
      r.folderPath &&
      path.resolve(r.folderPath).toLowerCase() !== norm &&
      fs.existsSync(r.folderPath)
  );
  appPreferences.recentProjects = [
    {
      name: proj.name,
      parentDir: proj.parentDir,
      folderPath: proj.folderPath,
      lastOpenedAt: Date.now(),
    },
    ...existing,
  ].slice(0, 8);
}

function sanitizeFolderOrFileStem(raw: string): string {
  return raw
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, '_')
    .replace(/\s+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^[._]+|[._]+$/g, '');
}

/**
 * Automatically mirrors the active pages in the tray into the active project's folder
 * (e.g. <Localização>\<NomeDoProjeto>\001_Captura.png, 002_Captura.png...)
 * writing only new/modified/reordered files for instant performance even on 100+ pages!
 */
function syncActiveProjectFolder(): void {
  if (!activeProject || !activeProject.folderPath) return;
  try {
    if (!fs.existsSync(activeProject.folderPath)) {
      fs.mkdirSync(activeProject.folderPath, { recursive: true });
    }

    const previousPaths = new Set<string>();
    for (const key of lastSyncedSourceByDest.keys()) {
      if (key.startsWith(activeProject.folderPath)) {
        previousPaths.add(key);
      }
    }
    for (const it of sessionItems) {
      if (it.projectSyncedPath && it.projectSyncedPath.startsWith(activeProject.folderPath)) {
        previousPaths.add(it.projectSyncedPath);
      }
    }

    const padDigits = Math.max(3, String(sessionItems.length).length);
    const desiredByIndex: Array<{ item: CaptureItem; destPath: string }> = [];
    const desiredPaths = new Set<string>();

    sessionItems.forEach((item, idx) => {
      const cleanStem =
        sanitizeFolderOrFileStem(item.name.replace(/^\d{3,}_/, '')) || 'Pagina';
      const idxPrefix = String(idx + 1).padStart(padDigits, '0');
      const fileName = `${idxPrefix}_${cleanStem}.png`;
      let destPath = path.join(activeProject!.folderPath, fileName);
      if (desiredPaths.has(destPath)) {
        destPath = path.join(
          activeProject!.folderPath,
          `${idxPrefix}_${cleanStem}_${item.id.slice(-4)}.png`
        );
      }
      desiredPaths.add(destPath);
      desiredByIndex.push({ item, destPath });
    });

    // Phase 1: Collision-safe 2-phase rename for unchanged images that only shifted index!
    // Avoids copying hundreds of megabytes when inserting or moving pages in 500+ page projects.
    const unchangedInPlace = new Set<string>();
    const pendingRenames: Array<{
      item: CaptureItem;
      tempPath: string;
      destPath: string;
    }> = [];

    for (const { item, destPath } of desiredByIndex) {
      const oldPath = item.projectSyncedPath;
      const isAlreadySyncedContent =
        Boolean(oldPath) &&
        oldPath!.startsWith(activeProject.folderPath) &&
        lastSyncedSourceByDest.get(oldPath!) === item.activePath &&
        fs.existsSync(oldPath!);

      if (!isAlreadySyncedContent) continue;

      if (oldPath === destPath) {
        unchangedInPlace.add(destPath);
      } else {
        const tempPath = path.join(
          activeProject.folderPath,
          `.__sync_mv_${item.id}.png`
        );
        try {
          fs.renameSync(oldPath!, tempPath);
          lastSyncedSourceByDest.delete(oldPath!);
          pendingRenames.push({ item, tempPath, destPath });
        } catch {
          // Fallback to copy in Phase 3 if file was temporarily locked
        }
      }
    }

    // Remove deleted/stale project PNGs that are not staying in place
    for (const oldP of previousPaths) {
      if (!unchangedInPlace.has(oldP)) {
        lastSyncedSourceByDest.delete(oldP);
        if (fs.existsSync(oldP)) {
          try {
            fs.unlinkSync(oldP);
          } catch {
            // ignore file lock
          }
        }
      }
    }

    // Phase 2: Finalize metadata-only renames into their new numbered slots
    for (const { item, tempPath, destPath } of pendingRenames) {
      try {
        fs.renameSync(tempPath, destPath);
        lastSyncedSourceByDest.set(destPath, item.activePath);
        item.projectSyncedPath = destPath;
        unchangedInPlace.add(destPath);
      } catch {
        if (fs.existsSync(tempPath)) {
          try {
            fs.unlinkSync(tempPath);
          } catch {
            // ignore
          }
        }
      }
    }

    // Phase 3: Copy only genuinely new or modified page PNGs
    for (const { item, destPath } of desiredByIndex) {
      if (!unchangedInPlace.has(destPath)) {
        const alreadySame =
          lastSyncedSourceByDest.get(destPath) === item.activePath &&
          fs.existsSync(destPath);
        if (!alreadySame && fs.existsSync(item.activePath)) {
          fs.copyFileSync(item.activePath, destPath);
          lastSyncedSourceByDest.set(destPath, item.activePath);
        }
      }
      item.projectSyncedPath = destPath;
    }
  } catch (err) {
    console.warn('Project folder auto-sync warning:', err);
  }
}

function persistSession(): void {
  syncActiveProjectFolder();
  try {
    fs.writeFileSync(
      getSessionManifestPath(),
      JSON.stringify(sessionItems, null, 2),
      'utf-8'
    );
  } catch (err) {
    console.warn('Failed to save session manifest:', err);
  }
}

function registerCaptureHotkey(): boolean {
  globalShortcut.unregisterAll();
  if (hotkeyPaused || !captureConfig.hotkey) return false;
  try {
    const ok = globalShortcut.register(captureConfig.hotkey, () => {
      void handleHotkeyTriggered();
    });
    return ok;
  } catch (err) {
    console.warn('Invalid hotkey:', captureConfig.hotkey, err);
    return false;
  }
}

function sendProgress(p: ProgressUpdate | null): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('app:progress', p);
  }
}

function sendAutoSeqStatus(s: AutoSequenceStatus): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('autoseq:status', s);
  }
}

function computeStandardPixelSize(
  cfg: CaptureConfig,
  physScreenW: number,
  physScreenH: number
): { width: number; height: number } {
  if (cfg.lockedStandardWidth > 32 && cfg.lockedStandardHeight > 32) {
    return {
      width: Math.min(physScreenW, cfg.lockedStandardWidth),
      height: Math.min(physScreenH, cfg.lockedStandardHeight),
    };
  }
  const paper = PAPER_RATIOS[cfg.standardPaper] || PAPER_RATIOS.A4;
  const ratio =
    cfg.orientation === 'portrait' ? paper.ratioPortrait : 1 / paper.ratioPortrait;
  const pct = Math.max(30, Math.min(96, cfg.standardHeightPct || 82)) / 100;

  let h = Math.round(physScreenH * pct);
  let w = Math.round(h * ratio);

  if (w > Math.round(physScreenW * 0.94)) {
    w = Math.round(physScreenW * 0.94);
    h = Math.round(w / ratio);
  }

  return { width: Math.max(64, w), height: Math.max(64, h) };
}

async function grabAllDisplaysScreenshots(): Promise<
  Array<{
    pngBuffer: Buffer;
    display: Electron.Display;
    physicalWidth: number;
    physicalHeight: number;
    monitorLabel: string;
  }>
> {
  const allDisplays = screen.getAllDisplays();
  const maxW = Math.max(
    ...allDisplays.map((d) => Math.round(d.bounds.width * (d.scaleFactor || 1)))
  );
  const maxH = Math.max(
    ...allDisplays.map((d) => Math.round(d.bounds.height * (d.scaleFactor || 1)))
  );

  const sources = await desktopCapturer.getSources({
    types: ['screen'],
    thumbnailSize: { width: maxW, height: maxH },
  });

  return allDisplays.map((display, idx) => {
    const matched =
      sources.find((s) => s.display_id === String(display.id)) ||
      sources[idx] ||
      sources[0];
    if (!matched) {
      throw new Error('Não foi possível capturar a imagem dos monitores.');
    }

    const thumbSize = matched.thumbnail.getSize();
    const sf = display.scaleFactor || 1;
    const physicalWidth = thumbSize.width || Math.round(display.bounds.width * sf);
    const physicalHeight = thumbSize.height || Math.round(display.bounds.height * sf);
    const isVertical = physicalHeight > physicalWidth;
    const monitorLabel = `Monitor ${idx + 1}${isVertical ? ' (Vertical)' : ''} • ${physicalWidth}×${physicalHeight}`;

    return {
      pngBuffer: matched.thumbnail.toPNG(),
      display,
      physicalWidth,
      physicalHeight,
      monitorLabel,
    };
  });
}

async function grabDisplayScreenshot(targetDisplayId?: number): Promise<{
  pngBuffer: Buffer;
  display: Electron.Display;
  physicalWidth: number;
  physicalHeight: number;
}> {
  const allSnaps = await grabAllDisplaysScreenshots();
  let chosen =
    targetDisplayId !== undefined
      ? allSnaps.find((s) => s.display.id === targetDisplayId)
      : undefined;

  if (!chosen) {
    const cursor = screen.getCursorScreenPoint();
    const nearest = screen.getDisplayNearestPoint(cursor);
    chosen = allSnaps.find((s) => s.display.id === nearest.id) || allSnaps[0];
  }

  return chosen;
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

interface CreatedCaptureResult {
  item: CaptureItem;
  insertAfterId: string | null;
  insertedIndex: number;
}

async function createCaptureItemFromPngBuffer(
  pngBuffer: Buffer,
  customLabel?: string,
  deferPersist = false,
  explicitInsertAfterId?: string | null
): Promise<CreatedCaptureResult> {
  const dir = getSessionStorageDir();
  const id = `cap_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const origPath = path.join(dir, `${id}_orig.png`);
  const basePath = path.join(dir, `${id}_base.png`);

  await sharp(pngBuffer)
    .flatten({ background: '#ffffff' })
    .removeAlpha()
    .png({ compressionLevel: 6 })
    .toFile(origPath);
  fs.copyFileSync(origPath, basePath);

  const dims = await getImageDimensions(basePath);
  const thumbDataUrl = await createThumbnailDataUrl(basePath);
  const nextNum = String(sessionItems.length + 1).padStart(3, '0');

  const item: CaptureItem = {
    id,
    name: customLabel || `Captura_${nextNum}`,
    createdAt: Date.now(),
    originalPath: origPath,
    basePath,
    cleanPath: basePath,
    activePath: basePath,
    thumbDataUrl,
    width: dims.width,
    height: dims.height,
    baseWidth: dims.width,
    baseHeight: dims.height,
    annotations: [],
    history: [],
    future: [],
  };

  const targetAnchorId =
    explicitInsertAfterId !== undefined ? explicitInsertAfterId : activeAnchorItemId;
  const anchorIdx = targetAnchorId
    ? sessionItems.findIndex((i) => i.id === targetAnchorId)
    : -1;
  const insertIdx = anchorIdx >= 0 ? anchorIdx + 1 : sessionItems.length;
  const usedAnchorId = anchorIdx >= 0 ? sessionItems[anchorIdx].id : null;

  sessionItems.splice(insertIdx, 0, item);
  activeAnchorItemId = item.id;

  if (!deferPersist) {
    persistSession();
  }
  return {
    item,
    insertAfterId: usedAnchorId,
    insertedIndex: insertIdx,
  };
}

function showFloatingToast(
  payload: ToastPayload,
  targetDisplayId?: number,
  persistent = false
): void {
  if (!persistent && !captureConfig.showSeriesToast) return;

  const allDisplays = screen.getAllDisplays();
  const targetDisplay =
    (targetDisplayId !== undefined
      ? allDisplays.find((d) => d.id === targetDisplayId)
      : undefined) || screen.getPrimaryDisplay();

  const width = 340;
  const height = 58;
  const x = targetDisplay.workArea.x + targetDisplay.workArea.width - width - 20;
  const y = targetDisplay.workArea.y + 20;

  if (!toastWindow || toastWindow.isDestroyed()) {
    toastWindow = new BrowserWindow({
      x,
      y,
      width,
      height,
      frame: false,
      transparent: true,
      alwaysOnTop: true,
      skipTaskbar: true,
      focusable: false,
      resizable: false,
      movable: false,
      show: false,
      webPreferences: {
        preload: path.join(__dirname, 'preload.js'),
        contextIsolation: true,
        nodeIntegration: false,
      },
    });
    toastWindow.setIgnoreMouseEvents(true);
    void loadRendererWindow(toastWindow, 'window=toast');
    toastWindow.webContents.once('did-finish-load', () => {
      if (toastWindow && !toastWindow.isDestroyed()) {
        toastWindow.webContents.send('toast:show', payload);
        toastWindow.showInactive();
      }
    });
  } else {
    toastWindow.setBounds({ x, y, width, height });
    toastWindow.webContents.send('toast:show', payload);
    toastWindow.showInactive();
  }

  if (toastHideTimer) {
    clearTimeout(toastHideTimer);
    toastHideTimer = null;
  }

  if (!persistent) {
    toastHideTimer = setTimeout(() => {
      if (toastWindow && !toastWindow.isDestroyed()) {
        toastWindow.hide();
      }
    }, 1500);
  }
}

function hideFloatingToast(): void {
  if (toastHideTimer) {
    clearTimeout(toastHideTimer);
    toastHideTimer = null;
  }
  if (toastWindow && !toastWindow.isDestroyed()) {
    toastWindow.hide();
  }
}

function hasVisibleOverlay(): boolean {
  for (const w of overlayWindows.values()) {
    if (!w.isDestroyed() && w.isVisible()) return true;
  }
  return false;
}

async function handleHotkeyTriggered(): Promise<void> {
  if (autoSeqController.isRunning()) {
    autoSeqController.requestStop();
    return;
  }
  if (captureInProgress) {
    scrollAbortRequested = true;
    return;
  }
  if (hasVisibleOverlay()) {
    return;
  }

  if (captureConfig.mode === 'scroll') {
    await launchInteractiveOverlay('scroll-capture');
    return;
  }

  if (captureConfig.mode === 'auto-seq') {
    await startAutoSequenceCapture();
    return;
  }

  if (
    captureConfig.lockPosition &&
    (captureConfig.mode === 'custom' || captureConfig.mode === 'standard')
  ) {
    await executeInstantLockedCapture(false);
    return;
  }

  await launchInteractiveOverlay('capture');
}

async function executeInstantLockedCapture(triggeredFromInsideEditor: boolean): Promise<void> {
  if (captureInProgress) return;
  captureInProgress = true;

  let hidMain = false;
  try {
    if (
      triggeredFromInsideEditor &&
      mainWindow &&
      !mainWindow.isDestroyed() &&
      mainWindow.isVisible()
    ) {
      const mainDisplay = screen.getDisplayMatching(mainWindow.getBounds());
      const sameMonitor =
        captureConfig.lockedDisplayId === undefined ||
        mainDisplay.id === captureConfig.lockedDisplayId;
      if (sameMonitor) {
        mainWindow.hide();
        hidMain = true;
        await sleep(165);
      }
    }

    const { pngBuffer, display, physicalWidth, physicalHeight } =
      await grabDisplayScreenshot(captureConfig.lockedDisplayId);

    let boxW = captureConfig.customWidth;
    let boxH = captureConfig.customHeight;
    if (captureConfig.mode === 'standard') {
      const std = computeStandardPixelSize(captureConfig, physicalWidth, physicalHeight);
      boxW = std.width;
      boxH = std.height;
    }

    const left = Math.max(0, Math.min(physicalWidth - 16, Math.round(captureConfig.lockedX)));
    const top = Math.max(0, Math.min(physicalHeight - 16, Math.round(captureConfig.lockedY)));
    const width = Math.max(16, Math.min(physicalWidth - left, Math.round(boxW)));
    const height = Math.max(16, Math.min(physicalHeight - top, Math.round(boxH)));

    const croppedBuf = await sharp(pngBuffer)
      .extract({ left, top, width, height })
      .png()
      .toBuffer();

    const { item, insertAfterId, insertedIndex } =
      await createCaptureItemFromPngBuffer(croppedBuf);

    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('capture:newItem', item, insertAfterId);
    }

    showFloatingToast(
      {
        title: `Página ${insertedIndex + 1} capturada!`,
        subtitle: `Total: ${sessionItems.length} pág. • ${item.width} × ${item.height} px`,
        variant: 'capture',
      },
      display.id,
      false
    );
  } catch (err) {
    console.error('Instant locked capture failed:', err);
  } finally {
    if (hidMain && mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.show();
      mainWindow.focus();
    }
    captureInProgress = false;
  }
}

async function executeScrollCaptureWorkflow(
  rect: CropRect,
  displayId: number
): Promise<void> {
  captureInProgress = true;
  scrollAbortRequested = false;

  const allDisplays = screen.getAllDisplays();
  const display =
    allDisplays.find((d) => d.id === displayId) || screen.getPrimaryDisplay();
  const sf = display.scaleFactor || 1;

  // Convert center of selected rectangle to exact physical global Windows coordinates for SetCursorPos!
  const dipCenterX = display.bounds.x + Math.round((rect.x + rect.width / 2) / sf);
  const dipCenterY = display.bounds.y + Math.round((rect.y + rect.height / 2) / sf);
  const physCursorPt = screen.dipToScreenPoint({ x: dipCenterX, y: dipCenterY });

  try {
    // Allow overlay windows to finish closing cleanly before first frame
    await sleep(160);

    const stitched = await executeScrollingCaptureLoop({
      rect,
      scrollPointScreenPhys: physCursorPt,
      config: captureConfig.scrollConfig,
      grabFullDisplayPng: async () => {
        const snap = await grabDisplayScreenshot(display.id);
        return snap.pngBuffer;
      },
      shouldStopExternal: () => scrollAbortRequested,
      onStatus: (frameCount, totalHeightPx, msg) => {
        showFloatingToast(
          {
            title: `Rolagem automática • Quadro ${frameCount}`,
            subtitle: `Altura acumulada: ${totalHeightPx} px • [ESC] Finalizar`,
            variant: 'live',
          },
          display.id,
          true
        );
        sendAutoSeqStatus({
          running: true,
          mode: 'scrolling',
          capturedCount: frameCount,
          statusText: msg,
        });
      },
    });

    showFloatingToast(
      {
        title: 'Dividindo páginas sem cortar linhas...',
        subtitle: `Processando ${stitched.width} × ${stitched.height} px`,
        variant: 'live',
      },
      display.id,
      true
    );

    const slicedPngBuffers = await sliceStitchedScrollIntoPages(
      stitched,
      captureConfig.scrollConfig
    );

    for (let i = 0; i < slicedPngBuffers.length; i++) {
      const label =
        slicedPngBuffers.length > 1
          ? `Rolagem_P${String(i + 1).padStart(2, '0')}`
          : undefined;
      const isLastSlice = i === slicedPngBuffers.length - 1;
      const { item, insertAfterId } = await createCaptureItemFromPngBuffer(
        slicedPngBuffers[i],
        label,
        !isLastSlice
      );
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('capture:newItem', item, insertAfterId);
      }
    }
  } catch (err) {
    console.error('Scrolling capture failed:', err);
  } finally {
    hideFloatingToast();
    sendAutoSeqStatus({
      running: false,
      mode: 'idle',
      capturedCount: 0,
      statusText: '',
    });
    captureInProgress = false;
    scrollAbortRequested = false;

    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.show();
      mainWindow.focus();
    }
  }
}

async function startAutoSequenceCapture(): Promise<{ ok: boolean; error?: string }> {
  if (autoSeqController.isRunning()) {
    return { ok: true };
  }
  if (captureInProgress) {
    return { ok: false, error: 'Outra captura já está em andamento.' };
  }

  const { display, physicalWidth, physicalHeight } = await grabDisplayScreenshot(
    captureConfig.lockedDisplayId
  );

  let boxW = captureConfig.customWidth;
  let boxH = captureConfig.customHeight;
  if (captureConfig.mode === 'standard') {
    const std = computeStandardPixelSize(captureConfig, physicalWidth, physicalHeight);
    boxW = std.width;
    boxH = std.height;
  }

  const left = Math.max(0, Math.min(physicalWidth - 16, Math.round(captureConfig.lockedX)));
  const top = Math.max(0, Math.min(physicalHeight - 16, Math.round(captureConfig.lockedY)));
  const width = Math.max(16, Math.min(physicalWidth - left, Math.round(boxW)));
  const height = Math.max(16, Math.min(physicalHeight - top, Math.round(boxH)));

  // Minimize mainWindow ONLY if it sits on the same monitor as the target capture region
  if (mainWindow && !mainWindow.isDestroyed() && mainWindow.isVisible()) {
    const mainDisplay = screen.getDisplayMatching(mainWindow.getBounds());
    if (mainDisplay.id === display.id) {
      mainWindow.minimize();
      await sleep(180);
    }
  }

  void autoSeqController
    .run({
      config: captureConfig.autoSeqConfig,
      rect: { x: left, y: top, width, height },
      grabFullDisplayPng: async () => {
        const snap = await grabDisplayScreenshot(display.id);
        return snap.pngBuffer;
      },
      onCaptureCroppedPng: async (croppedPng) => {
        const { item, insertAfterId } =
          await createCaptureItemFromPngBuffer(croppedPng);
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('capture:newItem', item, insertAfterId);
        }
      },
      onStatusUpdate: (st) => {
        sendAutoSeqStatus(st);
        if (st.running) {
          showFloatingToast(
            {
              title:
                st.mode === 'timer'
                  ? `Sequência por Tempo (${captureConfig.autoSeqConfig.intervalSec}s)`
                  : 'Sequência por Mudança de Página',
              subtitle: st.statusText,
              variant: 'live',
            },
            display.id,
            true
          );
        } else {
          hideFloatingToast();
        }
      },
    })
    .finally(() => {
      hideFloatingToast();
    });

  return { ok: true };
}

function destroyAllOverlayWindows(): void {
  for (const w of overlayWindows.values()) {
    if (!w.isDestroyed()) {
      w.removeAllListeners('closed');
      w.destroy();
    }
  }
  overlayWindows.clear();
  overlayPayloads.clear();
  overlayPngBuffers.clear();
  activeOverlayDisplayId = null;
}

async function launchInteractiveOverlay(purpose: OverlayPurpose): Promise<void> {
  if (captureInProgress) return;
  captureInProgress = true;

  try {
    restoreMainWindowAfterOverlay = Boolean(
      mainWindow && !mainWindow.isDestroyed() && mainWindow.isVisible()
    );

    if (restoreMainWindowAfterOverlay && mainWindow) {
      mainWindow.hide();
      await sleep(170);
    }

    destroyAllOverlayWindows();

    const cursorPoint = screen.getCursorScreenPoint();
    const cursorDisplay = screen.getDisplayNearestPoint(cursorPoint);
    activeOverlayDisplayId = cursorDisplay.id;

    const allSnaps = await grabAllDisplaysScreenshots();

    for (const snap of allSnaps) {
      const { pngBuffer, display, physicalWidth, physicalHeight, monitorLabel } = snap;

      const cfgForDisplay = { ...captureConfig };
      if (cfgForDisplay.mode === 'standard' && cfgForDisplay.lockedStandardWidth <= 0) {
        const std = computeStandardPixelSize(cfgForDisplay, physicalWidth, physicalHeight);
        cfgForDisplay.lockedStandardWidth = std.width;
        cfgForDisplay.lockedStandardHeight = std.height;
      }

      const payload: OverlayInitPayload = {
        screenshotDataUrl: `data:image/png;base64,${pngBuffer.toString('base64')}`,
        physicalWidth,
        physicalHeight,
        scaleFactor: display.scaleFactor || 1,
        displayId: display.id,
        monitorLabel,
        isInitialActive: display.id === cursorDisplay.id,
        overlayPurpose: purpose,
        captureConfig: cfgForDisplay,
      };

      overlayPngBuffers.set(display.id, pngBuffer);
      overlayPayloads.set(display.id, payload);

      const win = new BrowserWindow({
        x: display.bounds.x,
        y: display.bounds.y,
        width: display.bounds.width,
        height: display.bounds.height,
        frame: false,
        enableLargerThanScreen: true,
        alwaysOnTop: true,
        skipTaskbar: true,
        resizable: false,
        movable: false,
        minimizable: false,
        maximizable: false,
        fullscreenable: false,
        hasShadow: false,
        backgroundColor: '#000000',
        show: false,
        webPreferences: {
          preload: path.join(__dirname, 'preload.js'),
          contextIsolation: true,
          nodeIntegration: false,
        },
      });

      win.setBounds(display.bounds);
      win.setAlwaysOnTop(true, 'screen-saver');
      overlayWindows.set(display.id, win);

      void loadRendererWindow(win, `window=overlay&displayId=${display.id}`);

      win.once('ready-to-show', () => {
        if (!win.isDestroyed()) {
          win.setBounds(display.bounds);
          if (display.id === activeOverlayDisplayId) {
            win.show();
            win.focus();
          } else {
            win.showInactive();
          }
          win.webContents.send('overlay:init', payload);
        }
      });

      win.on('closed', () => {
        overlayWindows.delete(display.id);
        if (overlayWindows.size === 0) {
          captureInProgress = false;
        }
      });
    }
  } catch (err) {
    console.error('Failed to launch multi-monitor capture overlay:', err);
    destroyAllOverlayWindows();
    captureInProgress = false;
    if (restoreMainWindowAfterOverlay && mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.show();
    }
  }
}

function closeOverlayAndRestoreEditor(restoreEditor = true, focusEditor = true): void {
  destroyAllOverlayWindows();
  captureInProgress = false;

  if (restoreEditor && mainWindow && !mainWindow.isDestroyed()) {
    if (focusEditor) {
      mainWindow.show();
      mainWindow.focus();
    } else {
      // Crucial during Scrolling Capture: showInactive() keeps mainWindow visible on another
      // monitor WITHOUT stealing foreground wheel focus from the document being scrolled!
      mainWindow.showInactive();
    }
  }
}

function pushSnapshot(item: CaptureItem): CaptureHistorySnapshot {
  return {
    basePath: item.basePath,
    upscaledPath: item.upscaledPath,
    cleanPath: item.cleanPath || item.upscaledPath || item.basePath,
    activePath: item.activePath,
    width: item.width,
    height: item.height,
    baseWidth: item.baseWidth,
    baseHeight: item.baseHeight,
    upscaleInfo: item.upscaleInfo,
    cropApplied: item.cropApplied,
    scannerCleaned: item.scannerCleaned,
    annotations: item.annotations ? JSON.parse(JSON.stringify(item.annotations)) : [],
  };
}

function createMainWindow(): void {
  Menu.setApplicationMenu(null);

  const iconPath = app.isPackaged
    ? path.join(process.resourcesPath, '..', 'build', 'icon.ico')
    : path.join(__dirname, '..', 'build', 'icon.ico');

  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 760,
    minHeight: 620,
    title: 'Captura & Upscale Studio',
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    backgroundColor: '#141619',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  void loadRendererWindow(mainWindow);

  mainWindow.on('closed', () => {
    autoSeqController.requestStop();
    scrollAbortRequested = true;
    mainWindow = null;
    destroyAllOverlayWindows();
    if (toastWindow && !toastWindow.isDestroyed()) toastWindow.destroy();
  });
}

function setupIpcHandlers(): void {
  ipcMain.handle('system:getCapabilities', async (): Promise<SystemCapabilities> => {
    const esrgan = getRealEsrganPaths();
    const opj = getOpenJpegPaths();
    const tess = getTesseractPaths();
    const pdfium = getPdfiumPaths();
    const gpuName = await detectGpuName();
    const primary = screen.getPrimaryDisplay();
    const sf = primary.scaleFactor || 1;

    return {
      hasVulkanBinary: esrgan.available,
      hasOpenJpegBinary: opj.available,
      hasTesseractBinary: tess.available,
      hasPdfiumBinary: pdfium.available,
      gpuName,
      availableOcrLanguages: tess.languages,
      primaryScreenWidth: Math.round(primary.bounds.width * sf),
      primaryScreenHeight: Math.round(primary.bounds.height * sf),
      primaryScaleFactor: sf,
    };
  });

  ipcMain.handle('session:load', async () => {
    return {
      items: sessionItems,
      captureConfig,
      activeProject,
      preferences: appPreferences,
    };
  });

  ipcMain.handle(
    'app:updatePreferences',
    async (_e, patch: Partial<AppPreferences>) => {
      appPreferences = { ...appPreferences, ...patch };
      persistSettings();
      return appPreferences;
    }
  );

  ipcMain.handle('project:pickParentDir', async (_e, initialDir?: string) => {
    if (!mainWindow) return null;
    const res = await dialog.showOpenDialog(mainWindow, {
      title: 'Selecionar Localização para a Pasta do Projeto',
      defaultPath: initialDir || appPreferences.lastProjectParentDir || app.getPath('documents'),
      properties: ['openDirectory', 'createDirectory'],
    });
    if (res.canceled || res.filePaths.length === 0) return null;
    appPreferences.lastProjectParentDir = res.filePaths[0];
    persistSettings();
    return res.filePaths[0];
  });

  ipcMain.handle(
    'project:create',
    async (
      _e,
      params: { name: string; parentDir: string; clearCurrentTray: boolean }
    ) => {
      try {
        const cleanName = sanitizeFolderOrFileStem(params.name.trim());
        if (!cleanName) {
          return { ok: false, error: 'Informe um nome válido para o projeto.' };
        }
        const parentDir = params.parentDir?.trim();
        if (!parentDir || !fs.existsSync(parentDir)) {
          return { ok: false, error: 'Selecione uma pasta de localização válida.' };
        }

        const folderPath = path.join(parentDir, cleanName);
        if (!fs.existsSync(folderPath)) {
          fs.mkdirSync(folderPath, { recursive: true });
        }

        appPreferences.lastProjectParentDir = parentDir;
        activeProject = {
          name: cleanName,
          parentDir,
          folderPath,
        };
        recordRecentProject(activeProject);
        lastSyncedSourceByDest.clear();

        if (params.clearCurrentTray) {
          sessionItems = [];
          activeAnchorItemId = null;
        } else {
          for (const it of sessionItems) {
            it.projectSyncedPath = undefined;
          }
        }

        persistSettings();
        persistSession();
        return {
          ok: true,
          project: activeProject,
          items: sessionItems,
          preferences: appPreferences,
        };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : String(err),
        };
      }
    }
  );

  async function openProjectFolderByPath(folderPath: string) {
    if (!folderPath || !fs.existsSync(folderPath)) {
      const normMissing = folderPath ? path.resolve(folderPath).toLowerCase() : '';
      appPreferences.recentProjects = (appPreferences.recentProjects || []).filter(
        (r) => path.resolve(r.folderPath).toLowerCase() !== normMissing
      );
      persistSettings();
      return {
        ok: false,
        error: 'A pasta selecionada não foi encontrada no computador.',
        preferences: appPreferences,
      };
    }

    const name = path.basename(folderPath);
    const parentDir = path.dirname(folderPath);

    const entries = fs
      .readdirSync(folderPath)
      .filter((f) =>
        ['.png', '.jpg', '.jpeg', '.webp', '.bmp', '.tif', '.tiff'].includes(
          path.extname(f).toLowerCase()
        )
      )
      .sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }))
      .map((f) => path.join(folderPath, f));

    activeProject = { name, parentDir, folderPath };
    appPreferences.lastProjectParentDir = parentDir;
    recordRecentProject(activeProject);
    lastSyncedSourceByDest.clear();
    sessionItems = [];
    activeAnchorItemId = null;

    if (entries.length > 0) {
      await importFilesIntoSession(entries);
    } else {
      persistSession();
    }
    persistSettings();

    return {
      ok: true,
      project: activeProject,
      items: sessionItems,
      preferences: appPreferences,
    };
  }

  ipcMain.handle('project:openFolderDialog', async () => {
    if (!mainWindow) return { ok: false, canceled: true };
    const res = await dialog.showOpenDialog(mainWindow, {
      title: 'Abrir Pasta de Projeto (Importar Imagens da Pasta)',
      defaultPath: appPreferences.lastProjectParentDir || app.getPath('documents'),
      properties: ['openDirectory'],
    });
    if (res.canceled || res.filePaths.length === 0) {
      return { ok: false, canceled: true };
    }

    try {
      return await openProjectFolderByPath(res.filePaths[0]);
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      };
    }
  });

  ipcMain.handle('project:openByPath', async (_e, folderPath: string) => {
    try {
      return await openProjectFolderByPath(folderPath);
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : String(err),
        preferences: appPreferences,
      };
    }
  });

  ipcMain.handle('project:removeRecent', async (_e, folderPath: string) => {
    const norm = folderPath ? path.resolve(folderPath).toLowerCase() : '';
    appPreferences.recentProjects = (appPreferences.recentProjects || []).filter(
      (r) => path.resolve(r.folderPath).toLowerCase() !== norm
    );
    persistSettings();
    return appPreferences;
  });

  ipcMain.handle('project:closeQuickMode', async () => {
    activeProject = null;
    lastSyncedSourceByDest.clear();
    for (const it of sessionItems) {
      it.projectSyncedPath = undefined;
    }
    persistSettings();
    persistSession();
    return true;
  });

  ipcMain.handle('shell:openFolder', async (_e, folderPath: string) => {
    if (folderPath && fs.existsSync(folderPath)) {
      await shell.openPath(folderPath);
    }
  });

  ipcMain.handle('session:saveItems', async (_e, items: CaptureItem[]) => {
    sessionItems = items;
    if (
      activeAnchorItemId &&
      !sessionItems.some((i) => i.id === activeAnchorItemId)
    ) {
      activeAnchorItemId =
        sessionItems.length > 0 ? sessionItems[sessionItems.length - 1].id : null;
    }
    persistSession();
    return true;
  });

  ipcMain.handle('session:setActiveItem', async (_e, itemId: string | null) => {
    activeAnchorItemId = itemId;
    return true;
  });

  ipcMain.handle('capture:updateConfig', async (_e, nextConfig: CaptureConfig) => {
    const prevPaper = captureConfig.standardPaper;
    const prevOrient = captureConfig.orientation;
    const prevPct = captureConfig.standardHeightPct;

    captureConfig = {
      ...captureConfig,
      ...nextConfig,
      scrollConfig: {
        ...captureConfig.scrollConfig,
        ...(nextConfig.scrollConfig || {}),
      },
      autoSeqConfig: {
        ...captureConfig.autoSeqConfig,
        ...(nextConfig.autoSeqConfig || {}),
      },
    };

    if (
      prevPaper !== captureConfig.standardPaper ||
      prevOrient !== captureConfig.orientation ||
      prevPct !== captureConfig.standardHeightPct ||
      captureConfig.lockedStandardWidth <= 0
    ) {
      const primary = screen.getPrimaryDisplay();
      const sf = primary.scaleFactor || 1;
      const physW = Math.round(primary.bounds.width * sf);
      const physH = Math.round(primary.bounds.height * sf);
      const tempCfg = { ...captureConfig, lockedStandardWidth: 0, lockedStandardHeight: 0 };
      const std = computeStandardPixelSize(tempCfg, physW, physH);
      captureConfig.lockedStandardWidth = std.width;
      captureConfig.lockedStandardHeight = std.height;
    }

    persistSettings();
    const hotkeyRegistered = registerCaptureHotkey();
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('capture:configUpdated', captureConfig);
    }
    return { ok: true, hotkeyRegistered };
  });

  ipcMain.handle('capture:pauseHotkey', async (_e, paused: boolean) => {
    hotkeyPaused = paused;
    if (paused) {
      globalShortcut.unregisterAll();
    } else {
      registerCaptureHotkey();
    }
  });

  ipcMain.handle('capture:start', async (_e, purpose: OverlayPurpose) => {
    if (purpose === 'scroll-capture') {
      await launchInteractiveOverlay('scroll-capture');
      return;
    }
    if (
      purpose === 'capture' &&
      captureConfig.mode === 'scroll'
    ) {
      await launchInteractiveOverlay('scroll-capture');
      return;
    }
    if (
      purpose === 'capture' &&
      captureConfig.mode === 'auto-seq'
    ) {
      await startAutoSequenceCapture();
      return;
    }
    if (
      purpose === 'capture' &&
      captureConfig.lockPosition &&
      (captureConfig.mode === 'custom' || captureConfig.mode === 'standard')
    ) {
      await executeInstantLockedCapture(true);
      return;
    }
    await launchInteractiveOverlay(purpose);
  });

  ipcMain.handle('autoseq:start', async () => {
    return startAutoSequenceCapture();
  });

  ipcMain.handle('autoseq:stop', async () => {
    autoSeqController.requestStop();
    scrollAbortRequested = true;
  });

  ipcMain.handle('overlay:getInitData', async (_e, displayId?: number) => {
    if (displayId !== undefined && overlayPayloads.has(displayId)) {
      return overlayPayloads.get(displayId)!;
    }
    const first = overlayPayloads.values().next();
    return first.done ? null : first.value;
  });

  ipcMain.handle('overlay:activateDisplay', async (_e, displayId: number) => {
    if (activeOverlayDisplayId === displayId) return;
    activeOverlayDisplayId = displayId;
    const targetWin = overlayWindows.get(displayId);
    if (targetWin && !targetWin.isDestroyed()) {
      targetWin.focus();
    }
    for (const w of overlayWindows.values()) {
      if (!w.isDestroyed()) {
        w.webContents.send('overlay:activeDisplayChanged', displayId);
      }
    }
  });

  ipcMain.handle('overlay:setAutoDetect', async (_e, enabled: boolean) => {
    for (const w of overlayWindows.values()) {
      if (!w.isDestroyed()) {
        w.webContents.send('overlay:autoDetectSynced', enabled);
      }
    }
  });

  ipcMain.handle('overlay:cancel', async () => {
    closeOverlayAndRestoreEditor(true);
  });

  ipcMain.handle('overlay:complete', async (_e, payload: OverlayCompletePayload) => {
    const pngBuf = overlayPngBuffers.get(payload.displayId);
    const initData = overlayPayloads.get(payload.displayId);
    if (!pngBuf || !initData) {
      closeOverlayAndRestoreEditor(true);
      return;
    }

    const physW = initData.physicalWidth;
    const physH = initData.physicalHeight;
    const left = Math.max(0, Math.min(physW - 8, Math.round(payload.x)));
    const top = Math.max(0, Math.min(physH - 8, Math.round(payload.y)));
    const width = Math.max(8, Math.min(physW - left, Math.round(payload.width)));
    const height = Math.max(8, Math.min(physH - top, Math.round(payload.height)));

    // Feature A: Scrolling Capture launches right after closing overlays!
    if (payload.purpose === 'scroll-capture') {
      let showMainDuringScroll = false;
      if (mainWindow && !mainWindow.isDestroyed()) {
        const mainDisplay = screen.getDisplayMatching(mainWindow.getBounds());
        showMainDuringScroll = mainDisplay.id !== payload.displayId;
      }
      // Pass focusEditor = false so mainWindow does NOT steal foreground wheel focus!
      closeOverlayAndRestoreEditor(showMainDuringScroll, false);
      void executeScrollCaptureWorkflow(
        { x: left, y: top, width, height },
        payload.displayId
      );
      return;
    }

    try {
      if (payload.purpose === 'detect-drag' || payload.purpose === 'detect-auto') {
        captureConfig = {
          ...captureConfig,
          mode: captureConfig.mode === 'auto-seq' ? 'auto-seq' : 'custom',
          customWidth: width,
          customHeight: height,
          lockedX: left,
          lockedY: top,
          lockedDisplayId: payload.displayId,
          lockPosition:
            payload.lockPositionForSeries !== undefined
              ? payload.lockPositionForSeries
              : payload.purpose === 'detect-auto'
                ? true
                : captureConfig.lockPosition,
        };
        persistSettings();
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('capture:configUpdated', captureConfig);
        }

        if (payload.alsoCaptureNow) {
          const cropped = await sharp(pngBuf)
            .extract({ left, top, width, height })
            .png()
            .toBuffer();
          const { item, insertAfterId } =
            await createCaptureItemFromPngBuffer(cropped);
          if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.webContents.send('capture:newItem', item, insertAfterId);
          }
        }
      } else if (payload.purpose === 'reposition-lock') {
        captureConfig = {
          ...captureConfig,
          lockedX: left,
          lockedY: top,
          lockedDisplayId: payload.displayId,
          lockPosition: true,
        };
        if (captureConfig.mode === 'custom' || captureConfig.mode === 'auto-seq') {
          captureConfig.customWidth = width;
          captureConfig.customHeight = height;
        } else if (captureConfig.mode === 'standard') {
          captureConfig.lockedStandardWidth = width;
          captureConfig.lockedStandardHeight = height;
        }
        persistSettings();
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('capture:configUpdated', captureConfig);
        }
      } else {
        if (captureConfig.mode === 'standard') {
          captureConfig.lockedStandardWidth = width;
          captureConfig.lockedStandardHeight = height;
        }
        captureConfig.lockedX = left;
        captureConfig.lockedY = top;
        captureConfig.lockedDisplayId = payload.displayId;
        persistSettings();

        const cropped = await sharp(pngBuf)
          .extract({ left, top, width, height })
          .png()
          .toBuffer();
        const { item, insertAfterId } =
          await createCaptureItemFromPngBuffer(cropped);
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('capture:configUpdated', captureConfig);
          mainWindow.webContents.send('capture:newItem', item, insertAfterId);
        }
      }
    } catch (err) {
      console.error('Overlay completion error:', err);
    } finally {
      closeOverlayAndRestoreEditor(true);
    }
  });

  ipcMain.handle('session:importDialog', async (_e, onlyPdf?: boolean): Promise<CaptureItem[]> => {
    if (!mainWindow) return [];
    const filters = onlyPdf
      ? [{ name: 'Documento PDF', extensions: ['pdf'] }]
      : [
          {
            name: 'Imagens e Documentos PDF',
            extensions: ['png', 'jpg', 'jpeg', 'webp', 'bmp', 'tif', 'tiff', 'pdf'],
          },
          {
            name: 'Documento PDF',
            extensions: ['pdf'],
          },
          {
            name: 'Imagens',
            extensions: ['png', 'jpg', 'jpeg', 'webp', 'bmp', 'tif', 'tiff'],
          },
        ];
    const res = await dialog.showOpenDialog(mainWindow, {
      title: onlyPdf
        ? 'Importar Páginas de PDF para a Bandeja'
        : 'Importar Imagens ou PDF para a Bandeja',
      properties: ['openFile', 'multiSelections'],
      filters,
    });
    if (res.canceled || res.filePaths.length === 0) return [];
    return importFilesIntoSession(res.filePaths);
  });

  ipcMain.handle('session:importPaths', async (_e, paths: string[]) => {
    return importFilesIntoSession(paths);
  });

  ipcMain.handle('session:importDataUrl', async (_e, dataUrl: string) => {
    try {
      const base64 = dataUrl.replace(/^data:image\/\w+;base64,/, '');
      const buf = Buffer.from(base64, 'base64');
      const { item } = await createCaptureItemFromPngBuffer(buf);
      return item;
    } catch (err) {
      console.error('Clipboard import failed:', err);
      return null;
    }
  });

  ipcMain.handle('item:duplicate', async (_e, itemId: string) => {
    const src = sessionItems.find((i) => i.id === itemId);
    if (!src || !fs.existsSync(src.activePath)) return null;
    const buf = fs.readFileSync(src.activePath);
    const { item } = await createCaptureItemFromPngBuffer(
      buf,
      `${src.name}_copia`,
      false,
      src.id
    );
    return item;
  });

  ipcMain.handle('item:deleteMany', async (_e, itemIds: string[]) => {
    const idSet = new Set(itemIds);
    const prevAnchorIdx = activeAnchorItemId
      ? sessionItems.findIndex((i) => i.id === activeAnchorItemId)
      : -1;
    sessionItems = sessionItems.filter((i) => !idSet.has(i.id));
    if (activeAnchorItemId && idSet.has(activeAnchorItemId)) {
      if (sessionItems.length === 0) {
        activeAnchorItemId = null;
      } else {
        const fallbackIdx = Math.max(
          0,
          Math.min(sessionItems.length - 1, prevAnchorIdx - 1)
        );
        activeAnchorItemId = sessionItems[fallbackIdx].id;
      }
    }
    persistSession();
    return true;
  });

  ipcMain.handle('session:clear', async () => {
    sessionItems = [];
    activeAnchorItemId = null;
    persistSession();
    try {
      const dir = getSessionStorageDir();
      for (const f of fs.readdirSync(dir)) {
        fs.unlinkSync(path.join(dir, f));
      }
    } catch {
      // ignore locked files
    }
    return true;
  });

  // Feature D: Bake Snagit-style vector annotations onto full-res image while keeping editable vector array!
  ipcMain.handle(
    'item:updateAnnotations',
    async (_e, itemId: string, annotations: AnnotationItem[]) => {
      const item = sessionItems.find((i) => i.id === itemId);
      if (!item) return null;

      const dir = getSessionStorageDir();
      const snap = pushSnapshot(item);
      const cleanSrc = item.cleanPath || item.upscaledPath || item.basePath;

      item.history.push(snap);
      item.future = [];
      item.cleanPath = cleanSrc;
      item.annotations = annotations;

      if (!annotations || annotations.length === 0) {
        item.activePath = cleanSrc;
      } else {
        const bakedPath = path.join(dir, `${item.id}_ann_${Date.now()}.png`);
        await renderAnnotationsOntoImage(cleanSrc, bakedPath, annotations);
        item.activePath = bakedPath;
      }

      item.thumbDataUrl = await createThumbnailDataUrl(item.activePath);
      persistSession();
      return { ...item };
    }
  );

  ipcMain.handle(
    'item:cropMany',
    async (_e, itemIds: string[], rect: CropRect) => {
      const dir = getSessionStorageDir();
      const updatedItems: CaptureItem[] = [];
      const targets = sessionItems.filter((i) => itemIds.includes(i.id));

      for (let idx = 0; idx < targets.length; idx++) {
        const item = targets[idx];
        sendProgress({
          stage: 'crop',
          current: idx + 1,
          total: targets.length,
          message: `Recortando página ${idx + 1} de ${targets.length}...`,
        });

        const snap = pushSnapshot(item);
        const croppedPath = path.join(dir, `${item.id}_crop_${Date.now()}.png`);
        const dims = await cropImageFile(item.activePath, croppedPath, rect);
        const thumb = await createThumbnailDataUrl(croppedPath);

        item.history.push(snap);
        item.future = [];
        item.basePath = croppedPath;
        item.cleanPath = croppedPath;
        item.upscaledPath = undefined;
        item.upscaleInfo = undefined;
        item.annotations = [];
        item.activePath = croppedPath;
        item.width = dims.width;
        item.height = dims.height;
        item.baseWidth = dims.width;
        item.baseHeight = dims.height;
        item.cropApplied = true;
        item.thumbDataUrl = thumb;

        updatedItems.push({ ...item });
      }

      sendProgress(null);
      persistSession();
      return { updatedItems };
    }
  );

  ipcMain.handle(
    'item:rotate',
    async (_e, itemId: string, angle: 90 | -90 | 180) => {
      const item = sessionItems.find((i) => i.id === itemId);
      if (!item) return null;

      const dir = getSessionStorageDir();
      const snap = pushSnapshot(item);
      const rotPath = path.join(dir, `${item.id}_rot_${Date.now()}.png`);
      const dims = await rotateImageFile(item.activePath, rotPath, angle);
      const thumb = await createThumbnailDataUrl(rotPath);

      item.history.push(snap);
      item.future = [];
      item.basePath = rotPath;
      item.cleanPath = rotPath;
      item.upscaledPath = undefined;
      item.upscaleInfo = undefined;
      item.annotations = [];
      item.activePath = rotPath;
      item.width = dims.width;
      item.height = dims.height;
      item.baseWidth = dims.width;
      item.baseHeight = dims.height;
      item.thumbDataUrl = thumb;

      persistSession();
      return { ...item };
    }
  );

  ipcMain.handle(
    'item:rotateMany',
    async (_e, itemIds: string[], angle: 90 | -90 | 180) => {
      const dir = getSessionStorageDir();
      const updatedItems: CaptureItem[] = [];
      const targets = sessionItems.filter((i) => itemIds.includes(i.id));

      for (let idx = 0; idx < targets.length; idx++) {
        const item = targets[idx];
        const snap = pushSnapshot(item);
        const rotPath = path.join(dir, `${item.id}_rot_${Date.now()}_${idx}.png`);
        const dims = await rotateImageFile(item.activePath, rotPath, angle);
        const thumb = await createThumbnailDataUrl(rotPath);

        item.history.push(snap);
        item.future = [];
        item.basePath = rotPath;
        item.cleanPath = rotPath;
        item.upscaledPath = undefined;
        item.upscaleInfo = undefined;
        item.annotations = [];
        item.activePath = rotPath;
        item.width = dims.width;
        item.height = dims.height;
        item.baseWidth = dims.width;
        item.baseHeight = dims.height;
        item.thumbDataUrl = thumb;

        updatedItems.push({ ...item });
      }

      persistSession();
      return { updatedItems };
    }
  );

  ipcMain.handle(
    'item:scannerCleanMany',
    async (_e, itemIds: string[], config: ScannerCleanConfig) => {
      const dir = getSessionStorageDir();
      const updatedItems: CaptureItem[] = [];
      const targets = sessionItems.filter((i) => itemIds.includes(i.id));

      try {
        for (let idx = 0; idx < targets.length; idx++) {
          const item = targets[idx];
          sendProgress({
            stage: 'scanner',
            current: idx + 1,
            total: targets.length,
            message: `Limpando fundo (Efeito Scanner) — página ${idx + 1} de ${targets.length}...`,
          });

          const snap = pushSnapshot(item);
          const cleanSrc = item.cleanPath || item.upscaledPath || item.basePath;
          const outCleanPath = path.join(
            dir,
            `${item.id}_scan_${config.mode}_${Date.now()}_${idx}.png`
          );

          const dims = await cleanScannerEffectFile(cleanSrc, outCleanPath, config);

          let finalActivePath = outCleanPath;
          if (item.annotations && item.annotations.length > 0) {
            const annPath = path.join(
              dir,
              `${item.id}_scan_ann_${Date.now()}_${idx}.png`
            );
            await renderAnnotationsOntoImage(outCleanPath, annPath, item.annotations);
            finalActivePath = annPath;
          }

          const thumb = await createThumbnailDataUrl(finalActivePath);

          item.history.push(snap);
          item.future = [];
          if (item.upscaledPath) {
            item.upscaledPath = outCleanPath;
          } else {
            item.basePath = outCleanPath;
          }
          item.cleanPath = outCleanPath;
          item.activePath = finalActivePath;
          item.width = dims.width;
          item.height = dims.height;
          item.scannerCleaned = true;
          item.thumbDataUrl = thumb;

          updatedItems.push({ ...item });
        }
      } finally {
        sendProgress(null);
      }

      persistSession();
      return { updatedItems };
    }
  );

  ipcMain.handle(
    'item:upscaleMany',
    async (_e, itemIds: string[], config: UpscaleConfig) => {
      const dir = getSessionStorageDir();
      const updatedItems: CaptureItem[] = [];
      const targets = sessionItems.filter((i) => itemIds.includes(i.id));

      try {
        for (let idx = 0; idx < targets.length; idx++) {
          const item = targets[idx];
          sendProgress({
            stage: 'upscale',
            current: idx + 1,
            total: targets.length,
            message: `Aplicando Upscaling ${config.scale}x (${idx + 1} de ${targets.length})...`,
          });

          const snap = pushSnapshot(item);
          const upPath = path.join(dir, `${item.id}_up_${config.scale}x_${Date.now()}.png`);
          const res = await upscaleImageFile(item.basePath, upPath, config);

          let finalActivePath = upPath;
          if (item.annotations && item.annotations.length > 0) {
            const upAnnPath = path.join(
              dir,
              `${item.id}_up_ann_${config.scale}x_${Date.now()}.png`
            );
            await renderAnnotationsOntoImage(upPath, upAnnPath, item.annotations);
            finalActivePath = upAnnPath;
          }

          const thumb = await createThumbnailDataUrl(finalActivePath);

          item.history.push(snap);
          item.future = [];
          item.upscaledPath = upPath;
          item.cleanPath = upPath;
          item.activePath = finalActivePath;
          item.width = res.width;
          item.height = res.height;
          item.upscaleInfo = {
            engine: res.engineUsed,
            profile: config.profile,
            scale: config.scale,
          };
          if (config.autoScannerClean) {
            item.scannerCleaned = true;
          }
          item.thumbDataUrl = thumb;

          updatedItems.push({ ...item });
        }
      } finally {
        sendProgress(null);
      }

      persistSession();
      return { updatedItems };
    }
  );

  ipcMain.handle('item:restoreOriginalMany', async (_e, itemIds: string[]) => {
    const updatedItems: CaptureItem[] = [];
    const targets = sessionItems.filter((i) => itemIds.includes(i.id));

    for (const item of targets) {
      if (!fs.existsSync(item.originalPath)) continue;
      const snap = pushSnapshot(item);
      const dims = await getImageDimensions(item.originalPath);
      const thumb = await createThumbnailDataUrl(item.originalPath);

      item.history.push(snap);
      item.future = [];
      item.basePath = item.originalPath;
      item.cleanPath = item.originalPath;
      item.activePath = item.originalPath;
      item.upscaledPath = undefined;
      item.upscaleInfo = undefined;
      item.annotations = [];
      item.cropApplied = false;
      item.scannerCleaned = false;
      item.width = dims.width;
      item.height = dims.height;
      item.baseWidth = dims.width;
      item.baseHeight = dims.height;
      item.thumbDataUrl = thumb;

      updatedItems.push({ ...item });
    }

    persistSession();
    return { updatedItems };
  });

  ipcMain.handle('item:undo', async (_e, itemId: string) => {
    const item = sessionItems.find((i) => i.id === itemId);
    if (!item || item.history.length === 0) return null;

    const prev = item.history.pop()!;
    item.future.push(pushSnapshot(item));

    item.basePath = prev.basePath;
    item.upscaledPath = prev.upscaledPath;
    item.cleanPath = prev.cleanPath || prev.upscaledPath || prev.basePath;
    item.activePath = prev.activePath;
    item.width = prev.width;
    item.height = prev.height;
    item.baseWidth = prev.baseWidth;
    item.baseHeight = prev.baseHeight;
    item.upscaleInfo = prev.upscaleInfo;
    item.cropApplied = prev.cropApplied;
    item.scannerCleaned = prev.scannerCleaned;
    item.annotations = prev.annotations || [];
    item.thumbDataUrl = await createThumbnailDataUrl(item.activePath);

    persistSession();
    return { ...item };
  });

  ipcMain.handle('item:redo', async (_e, itemId: string) => {
    const item = sessionItems.find((i) => i.id === itemId);
    if (!item || item.future.length === 0) return null;

    const next = item.future.pop()!;
    item.history.push(pushSnapshot(item));

    item.basePath = next.basePath;
    item.upscaledPath = next.upscaledPath;
    item.cleanPath = next.cleanPath || next.upscaledPath || next.basePath;
    item.activePath = next.activePath;
    item.width = next.width;
    item.height = next.height;
    item.baseWidth = next.baseWidth;
    item.baseHeight = next.baseHeight;
    item.upscaleInfo = next.upscaleInfo;
    item.cropApplied = next.cropApplied;
    item.scannerCleaned = next.scannerCleaned;
    item.annotations = next.annotations || [];
    item.thumbDataUrl = await createThumbnailDataUrl(item.activePath);

    persistSession();
    return { ...item };
  });

  ipcMain.handle('item:copyClipboard', async (_e, imagePath: string) => {
    if (!fs.existsSync(imagePath)) return false;
    const img = nativeImage.createFromPath(imagePath);
    clipboard.writeImage(img);
    return true;
  });

  ipcMain.handle(
    'ocr:extractText',
    async (_e, imagePath: string, languages: OcrLanguage[]) => {
      return extractOcrTextFromImage(imagePath, languages);
    }
  );

  ipcMain.handle(
    'export:run',
    async (_e, itemIds: string[], config: ExportConfig): Promise<ExportResult> => {
      if (!mainWindow) return { ok: false, outputPaths: [], error: 'Janela indisponível.' };

      const idSet = new Set(itemIds);
      const targets = sessionItems.filter((i) => idSet.has(i.id));
      if (targets.length === 0) {
        return { ok: false, outputPaths: [], error: 'Nenhuma captura disponível para exportar.' };
      }

      try {
        if (config.target === 'single-pdf') {
          const defaultPdfPath = activeProject
            ? path.join(activeProject.folderPath, `${activeProject.name}.pdf`)
            : 'Capturas_Documento.pdf';
          const saveRes = await dialog.showSaveDialog(mainWindow, {
            title: config.enableOcr
              ? `Salvar PDF (será gerado com sufixo ${config.ocrSuffix || '_ocr'})`
              : 'Salvar PDF Único',
            defaultPath: defaultPdfPath,
            filters: [{ name: 'Documento PDF', extensions: ['pdf'] }],
          });
          if (saveRes.canceled || !saveRes.filePath) {
            return { ok: false, canceled: true, outputPaths: [] };
          }

          const { outputPaths, ocrOutputPaths } = await exportSinglePdfWorkflow(
            targets,
            saveRes.filePath,
            config,
            sendProgress
          );
          return { ok: true, outputPaths, ocrOutputPaths };
        }

        if (config.target === 'multi-pdf') {
          const dirRes = await dialog.showOpenDialog(mainWindow, {
            title: 'Escolher Pasta para os PDFs Individuais',
            properties: ['openDirectory', 'createDirectory'],
          });
          if (dirRes.canceled || dirRes.filePaths.length === 0) {
            return { ok: false, canceled: true, outputPaths: [] };
          }

          const { outputPaths, ocrOutputPaths } = await exportIndividualPdfsWorkflow(
            targets,
            dirRes.filePaths[0],
            'Pagina',
            config,
            sendProgress
          );
          return { ok: true, outputPaths, ocrOutputPaths };
        }

        const ext = config.imageFormat;
        const formatLabel =
          ext === 'png'
            ? 'Imagem PNG'
            : ext === 'jpg'
              ? 'Imagem JPEG'
              : 'Imagem JPEG 2000 (JPX)';

        if (targets.length === 1) {
          const saveRes = await dialog.showSaveDialog(mainWindow, {
            title: `Exportar ${formatLabel}`,
            defaultPath: `${targets[0].name}.${ext}`,
            filters: [{ name: formatLabel, extensions: [ext] }],
          });
          if (saveRes.canceled || !saveRes.filePath) {
            return { ok: false, canceled: true, outputPaths: [] };
          }
          const paths = await exportImagesWorkflow(
            targets,
            saveRes.filePath,
            true,
            targets[0].name,
            config,
            sendProgress
          );
          return { ok: true, outputPaths: paths };
        } else {
          const dirRes = await dialog.showOpenDialog(mainWindow, {
            title: `Escolher Pasta para Exportar ${targets.length} Imagens (${ext.toUpperCase()})`,
            properties: ['openDirectory', 'createDirectory'],
          });
          if (dirRes.canceled || dirRes.filePaths.length === 0) {
            return { ok: false, canceled: true, outputPaths: [] };
          }
          const paths = await exportImagesWorkflow(
            targets,
            dirRes.filePaths[0],
            false,
            'Captura',
            config,
            sendProgress
          );
          return { ok: true, outputPaths: paths };
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        console.error('Export failed:', err);
        return { ok: false, outputPaths: [], error: msg };
      } finally {
        sendProgress(null);
      }
    }
  );

  ipcMain.handle('shell:showInFolder', async (_e, filePath: string) => {
    if (filePath && fs.existsSync(filePath)) {
      shell.showItemInFolder(filePath);
    }
  });
}

async function importFilesIntoSession(filePaths: string[]): Promise<CaptureItem[]> {
  const created: CaptureItem[] = [];
  const validExts = ['.png', '.jpg', '.jpeg', '.webp', '.bmp', '.tif', '.tiff', '.pdf'];
  const candidates = filePaths.filter(
    (fp) => fs.existsSync(fp) && validExts.includes(path.extname(fp).toLowerCase())
  );
  const showImageProgress = candidates.length > 6;

  try {
    for (let idx = 0; idx < candidates.length; idx++) {
      const fp = candidates[idx];
      const ext = path.extname(fp).toLowerCase();
      const baseName = path.basename(fp, ext);

      if (ext === '.pdf') {
        sendProgress({
          stage: 'pdf-import',
          current: 0,
          total: 1,
          message: `Abrindo PDF "${baseName}"...`,
        });

        let tempDirToClean = '';
        try {
          const rendered = await renderPdfPagesToTempPngs(
            fp,
            200,
            (cur, tot) => {
              sendProgress({
                stage: 'pdf-import',
                current: cur,
                total: tot,
                message: `Renderizando PDF "${baseName}" — página ${cur} de ${tot}...`,
              });
            }
          );
          tempDirToClean = rendered.tempDir;

          for (let pIdx = 0; pIdx < rendered.pagePngPaths.length; pIdx++) {
            const pagePngPath = rendered.pagePngPaths[pIdx];
            sendProgress({
              stage: 'pdf-import',
              current: pIdx + 1,
              total: rendered.pagePngPaths.length,
              message: `Adicionando página ${pIdx + 1} de ${rendered.pagePngPaths.length} à bandeja...`,
            });
            const pngBuf = fs.readFileSync(pagePngPath);
            const pageLabel = `${baseName}_P${String(pIdx + 1).padStart(3, '0')}`;
            const { item } = await createCaptureItemFromPngBuffer(
              pngBuf,
              pageLabel,
              true
            );
            created.push(item);
          }
        } catch (pdfErr) {
          console.error('Failed to import PDF:', fp, pdfErr);
          if (mainWindow && !mainWindow.isDestroyed()) {
            dialog.showErrorBox(
              'Erro ao Importar PDF',
              pdfErr instanceof Error ? pdfErr.message : String(pdfErr)
            );
          }
        } finally {
          if (tempDirToClean) {
            cleanupTempPdfDir(tempDirToClean);
          }
        }
        continue;
      }

      try {
        if (showImageProgress) {
          sendProgress({
            stage: 'pdf-import',
            current: idx + 1,
            total: candidates.length,
            message: `Importando imagem ${idx + 1} de ${candidates.length}...`,
          });
        }
        const pngBuf = await sharp(fp).png().toBuffer();
        const { item } = await createCaptureItemFromPngBuffer(
          pngBuf,
          baseName,
          true
        );
        created.push(item);
      } catch (err) {
        console.warn('Skipping unreadable image file:', fp, err);
      }
    }
  } finally {
    sendProgress(null);
  }

  if (created.length > 0) {
    persistSession();
  }
  return created;
}

app.whenReady().then(() => {
  protocol.handle('local-media', (request) => {
    try {
      const url = new URL(request.url);
      const filePath = url.searchParams.get('path');
      if (!filePath || !fs.existsSync(filePath)) {
        return new Response('Not found', { status: 404 });
      }
      return net.fetch(pathToFileURL(filePath).toString());
    } catch {
      return new Response('Bad request', { status: 400 });
    }
  });

  // Pre-warm local C: executable cache for Win32 scroll & PDFium helpers
  try {
    ensureLocalExecutableDir('winhelper');
    ensureLocalExecutableDir('pdfium');
  } catch {
    // ignore prewarm errors
  }

  loadPersistedState();
  setupIpcHandlers();
  createMainWindow();
  registerCaptureHotkey();
});

app.on('will-quit', () => {
  autoSeqController.requestStop();
  globalShortcut.unregisterAll();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
