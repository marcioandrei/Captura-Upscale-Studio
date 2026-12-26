export type CaptureMode = 'free' | 'standard' | 'custom' | 'scroll' | 'auto-seq';

export type StandardPaper =
  | 'A4'
  | 'A5'
  | 'Letter'
  | 'Legal'
  | 'B5'
  | 'Slide16_9'
  | 'Slide4_3';

export type PaperOrientation = 'portrait' | 'landscape';

export type UpscaleEngine = 'auto' | 'vulkan-gpu' | 'cpu-fast';
export type UpscaleProfile = 'text' | 'mixed' | 'photo';
export type SharpenStrength = 'soft' | 'normal' | 'strong';
export type ScannerCleanMode = 'color' | 'bw';

export interface ScannerCleanConfig {
  mode: ScannerCleanMode;
  intensity: SharpenStrength;
}

export type ExportTarget = 'single-pdf' | 'multi-pdf' | 'images';
export type ExportScope = 'all' | 'selected';
export type ExportImageFormat = 'png' | 'jpg' | 'jpx';
export type PdfPageLayout = 'uniform-image' | 'A4' | 'A5' | 'Letter' | 'Legal';
export type OcrLanguage = 'por' | 'eng' | 'spa';

export type PdfPageNumberPosition =
  | 'bottom-center'
  | 'bottom-right'
  | 'bottom-left'
  | 'top-right'
  | 'top-center'
  | 'top-left';

export type PdfPageNumberFormat = 'number' | 'page-x' | 'x-of-y';

export type OverlayPurpose =
  | 'capture'
  | 'detect-drag'
  | 'detect-auto'
  | 'reposition-lock'
  | 'scroll-capture';

export interface ScrollCaptureConfig {
  sliceMode: 'standard' | 'custom' | 'continuous';
  standardPaper: StandardPaper;
  orientation: PaperOrientation;
  customWidth: number;
  customHeight: number;
  marginMm: number;
  marginColorMode: 'auto' | 'white';
  avoidSplittingLines: boolean;
  scrollStepNotches: number;
  scrollSettleMs: number;
  maxFrames: number;
}

export interface AutoSequenceConfig {
  triggerMode: 'timer' | 'page-change';
  intervalSec: number;
  skipUnchangedInTimer: boolean;
  delayAfterChangeSec: number;
  changeSensitivity: 'high' | 'normal' | 'low';
  captureInitialOnStart: boolean;
}

export interface AutoSequenceStatus {
  running: boolean;
  mode: 'timer' | 'page-change' | 'scrolling' | 'idle';
  capturedCount: number;
  statusText: string;
}

export interface CaptureConfig {
  mode: CaptureMode;
  standardPaper: StandardPaper;
  orientation: PaperOrientation;
  standardHeightPct: number;
  lockedStandardWidth: number;
  lockedStandardHeight: number;
  customWidth: number;
  customHeight: number;
  lockPosition: boolean;
  lockedX: number;
  lockedY: number;
  lockedDisplayId?: number;
  hotkey: string;
  showSeriesToast: boolean;
  scrollConfig: ScrollCaptureConfig;
  autoSeqConfig: AutoSequenceConfig;
}

export interface UpscaleInfo {
  engine: 'vulkan-gpu' | 'cpu-fast';
  profile: UpscaleProfile;
  scale: number;
}

// ==================== SNAGIT-STYLE VECTOR ANNOTATIONS ====================
export type AnnotationToolType =
  | 'move'
  | 'crop'
  | 'arrow'
  | 'text'
  | 'shape'
  | 'stamp';

export type AnnotationShapeKind = 'highlight' | 'rect' | 'ellipse' | 'callout';

export interface BaseAnnotation {
  id: string;
  color: string;
}

export interface ArrowAnnotation extends BaseAnnotation {
  type: 'arrow';
  /** Normalized [0..1] coordinates relative to image width & height */
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  strokeWidth: number;
}

export interface TextAnnotation extends BaseAnnotation {
  type: 'text';
  x: number;
  y: number;
  text: string;
  fontSizePct: number; // % of image height (e.g. 2.6)
  hasBg: boolean;
  bgColor: string;
}

export interface ShapeAnnotation extends BaseAnnotation {
  type: 'shape';
  shapeKind: AnnotationShapeKind;
  x: number;
  y: number;
  w: number;
  h: number;
  strokeWidth: number;
  text?: string; // used for callout balloons
}

export interface StampAnnotation extends BaseAnnotation {
  type: 'stamp';
  x: number;
  y: number;
  label: string; // '1', '2', '3', '✓', '✗', '★', '!', '?', '❤'
  sizePct: number; // % of image height (e.g. 3.8)
}

export type AnnotationItem =
  | ArrowAnnotation
  | TextAnnotation
  | ShapeAnnotation
  | StampAnnotation;

export interface CaptureHistorySnapshot {
  basePath: string;
  upscaledPath?: string;
  cleanPath?: string;
  activePath: string;
  width: number;
  height: number;
  baseWidth: number;
  baseHeight: number;
  upscaleInfo?: UpscaleInfo;
  cropApplied?: boolean;
  scannerCleaned?: boolean;
  annotations?: AnnotationItem[];
}

export interface ActiveProjectInfo {
  name: string;
  parentDir: string;
  folderPath: string;
}

export interface RecentProjectEntry extends ActiveProjectInfo {
  lastOpenedAt: number;
}

export interface AppPreferences {
  showWelcomeOnStartup: boolean;
  lastProjectParentDir: string;
  recentProjects: RecentProjectEntry[];
}

export interface CaptureItem {
  id: string;
  name: string;
  createdAt: number;
  originalPath: string;
  basePath: string;
  upscaledPath?: string;
  /** Unannotated active image (equals upscaledPath || basePath); activePath has baked SVG annotations */
  cleanPath?: string;
  activePath: string;
  /** Path of the auto-saved PNG inside the active project folder, if a project is active */
  projectSyncedPath?: string;
  thumbDataUrl: string;
  width: number;
  height: number;
  baseWidth: number;
  baseHeight: number;
  upscaleInfo?: UpscaleInfo;
  cropApplied?: boolean;
  scannerCleaned?: boolean;
  annotations?: AnnotationItem[];
  history: CaptureHistorySnapshot[];
  future: CaptureHistorySnapshot[];
}

export interface UpscaleConfig {
  engine: UpscaleEngine;
  profile: UpscaleProfile;
  scale: 1 | 2 | 3 | 4;
  sharpenStrength: SharpenStrength;
  autoScannerClean?: boolean;
  scannerCleanMode?: ScannerCleanMode;
}

export interface CropRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ExportConfig {
  target: ExportTarget;
  scope: ExportScope;
  imageFormat: ExportImageFormat;
  jpgQuality: number;
  pdfPageLayout: PdfPageLayout;
  pdfMarginMm: number;
  enablePageNumbers: boolean;
  pageNumberStart: number;
  pageNumberPosition: PdfPageNumberPosition;
  pageNumberFormat: PdfPageNumberFormat;
  pageNumberSkipFirst: boolean;
  enableOcr: boolean;
  ocrLanguages: OcrLanguage[];
  ocrSuffix: string;
  keepNonOcrPdf: boolean;
}

export interface SystemCapabilities {
  hasVulkanBinary: boolean;
  hasOpenJpegBinary: boolean;
  hasTesseractBinary: boolean;
  hasPdfiumBinary?: boolean;
  gpuName: string;
  availableOcrLanguages: string[];
  primaryScreenWidth: number;
  primaryScreenHeight: number;
  primaryScaleFactor: number;
}

export interface OverlayInitPayload {
  screenshotDataUrl: string;
  physicalWidth: number;
  physicalHeight: number;
  scaleFactor: number;
  displayId: number;
  monitorLabel: string;
  isInitialActive: boolean;
  overlayPurpose: OverlayPurpose;
  captureConfig: CaptureConfig;
}

export interface OverlayCompletePayload {
  purpose: OverlayPurpose;
  x: number;
  y: number;
  width: number;
  height: number;
  displayId: number;
  alsoCaptureNow?: boolean;
  lockPositionForSeries?: boolean;
}

export interface ToastPayload {
  title: string;
  subtitle: string;
  variant?: 'capture' | 'live';
}

export interface ProgressUpdate {
  stage:
    | 'upscale'
    | 'pdf'
    | 'ocr'
    | 'export-img'
    | 'crop'
    | 'scroll'
    | 'pdf-import'
    | 'scanner';
  current: number;
  total: number;
  message: string;
}

export interface ExportResult {
  ok: boolean;
  canceled?: boolean;
  outputPaths: string[];
  ocrOutputPaths?: string[];
  error?: string;
}

export const PAPER_RATIOS: Record<
  StandardPaper,
  {
    label: string;
    ratioPortrait: number;
    desc: string;
    pdfPoints: [number, number];
    mm: [number, number];
  }
> = {
  A4: {
    label: 'A4 (210 × 297 mm)',
    ratioPortrait: 210 / 297,
    desc: 'Padrão internacional / Apostilas',
    pdfPoints: [595.28, 841.89],
    mm: [210, 297],
  },
  A5: {
    label: 'A5 (148 × 210 mm)',
    ratioPortrait: 148 / 210,
    desc: 'Livros compactos / Livretos',
    pdfPoints: [419.53, 595.28],
    mm: [148, 210],
  },
  Letter: {
    label: 'Carta / Letter (216 × 279 mm)',
    ratioPortrait: 215.9 / 279.4,
    desc: 'Padrão EUA / Artigos',
    pdfPoints: [612, 792],
    mm: [215.9, 279.4],
  },
  Legal: {
    label: 'Ofício / Legal (216 × 356 mm)',
    ratioPortrait: 215.9 / 355.6,
    desc: 'Documentos jurídicos longos',
    pdfPoints: [612, 1008],
    mm: [215.9, 355.6],
  },
  B5: {
    label: 'B5 (176 × 250 mm)',
    ratioPortrait: 176 / 250,
    desc: 'Livros técnicos e didáticos',
    pdfPoints: [498.9, 708.66],
    mm: [176, 250],
  },
  Slide16_9: {
    label: 'Slide Widescreen (16:9)',
    ratioPortrait: 9 / 16,
    desc: 'Apresentações e videoaulas',
    pdfPoints: [540, 960],
    mm: [190.5, 338.67],
  },
  Slide4_3: {
    label: 'Slide Clássico (4:3)',
    ratioPortrait: 3 / 4,
    desc: 'Slides clássicos / Tablets',
    pdfPoints: [540, 720],
    mm: [190.5, 254],
  },
};
