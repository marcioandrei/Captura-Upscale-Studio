import { contextBridge, ipcRenderer } from 'electron';
import type {
  ActiveProjectInfo,
  AnnotationItem,
  AppPreferences,
  AutoSequenceStatus,
  CaptureConfig,
  CaptureItem,
  CropRect,
  ExportConfig,
  ExportResult,
  OcrLanguage,
  OverlayCompletePayload,
  OverlayInitPayload,
  OverlayPurpose,
  ProgressUpdate,
  ScannerCleanConfig,
  SystemCapabilities,
  ToastPayload,
  UpscaleConfig,
} from './types';

const api = {
  getSystemCapabilities: (): Promise<SystemCapabilities> =>
    ipcRenderer.invoke('system:getCapabilities'),

  loadSessionAndSettings: (): Promise<{
    items: CaptureItem[];
    captureConfig: CaptureConfig;
    activeProject: ActiveProjectInfo | null;
    preferences: AppPreferences;
  }> => ipcRenderer.invoke('session:load'),

  updatePreferences: (patch: Partial<AppPreferences>): Promise<AppPreferences> =>
    ipcRenderer.invoke('app:updatePreferences', patch),

  pickProjectParentDir: (initialDir?: string): Promise<string | null> =>
    ipcRenderer.invoke('project:pickParentDir', initialDir),

  createProject: (params: {
    name: string;
    parentDir: string;
    clearCurrentTray: boolean;
  }): Promise<{
    ok: boolean;
    project?: ActiveProjectInfo;
    items?: CaptureItem[];
    preferences?: AppPreferences;
    error?: string;
  }> => ipcRenderer.invoke('project:create', params),

  openProjectFolderDialog: (): Promise<{
    ok: boolean;
    canceled?: boolean;
    project?: ActiveProjectInfo;
    items?: CaptureItem[];
    preferences?: AppPreferences;
    error?: string;
  }> => ipcRenderer.invoke('project:openFolderDialog'),

  openProjectByPath: (folderPath: string): Promise<{
    ok: boolean;
    project?: ActiveProjectInfo;
    items?: CaptureItem[];
    preferences?: AppPreferences;
    error?: string;
  }> => ipcRenderer.invoke('project:openByPath', folderPath),

  removeRecentProject: (folderPath: string): Promise<AppPreferences> =>
    ipcRenderer.invoke('project:removeRecent', folderPath),

  closeProjectToQuickMode: (): Promise<boolean> =>
    ipcRenderer.invoke('project:closeQuickMode'),

  openFolderInExplorer: (folderPath: string): Promise<void> =>
    ipcRenderer.invoke('shell:openFolder', folderPath),

  saveSessionItems: (items: CaptureItem[]): Promise<boolean> =>
    ipcRenderer.invoke('session:saveItems', items),

  setActiveItem: (itemId: string | null): Promise<boolean> =>
    ipcRenderer.invoke('session:setActiveItem', itemId),

  updateCaptureConfig: (config: CaptureConfig): Promise<{ ok: boolean; hotkeyRegistered: boolean }> =>
    ipcRenderer.invoke('capture:updateConfig', config),

  pauseGlobalHotkey: (paused: boolean): Promise<void> =>
    ipcRenderer.invoke('capture:pauseHotkey', paused),

  startCapture: (purpose: OverlayPurpose): Promise<void> =>
    ipcRenderer.invoke('capture:start', purpose),

  startAutoSequence: (): Promise<{ ok: boolean; error?: string }> =>
    ipcRenderer.invoke('autoseq:start'),

  stopAutoSequence: (): Promise<void> =>
    ipcRenderer.invoke('autoseq:stop'),

  importImagesDialog: (onlyPdf?: boolean): Promise<CaptureItem[]> =>
    ipcRenderer.invoke('session:importDialog', onlyPdf),

  importImagePaths: (paths: string[]): Promise<CaptureItem[]> =>
    ipcRenderer.invoke('session:importPaths', paths),

  importClipboardImage: (dataUrl: string): Promise<CaptureItem | null> =>
    ipcRenderer.invoke('session:importDataUrl', dataUrl),

  duplicateItem: (itemId: string): Promise<CaptureItem | null> =>
    ipcRenderer.invoke('item:duplicate', itemId),

  deleteItems: (itemIds: string[]): Promise<boolean> =>
    ipcRenderer.invoke('item:deleteMany', itemIds),

  clearSession: (): Promise<boolean> => ipcRenderer.invoke('session:clear'),

  cropItems: (
    itemIds: string[],
    rect: CropRect
  ): Promise<{ updatedItems: CaptureItem[] }> =>
    ipcRenderer.invoke('item:cropMany', itemIds, rect),

  rotateItem: (
    itemId: string,
    angle: 90 | -90 | 180
  ): Promise<CaptureItem | null> => ipcRenderer.invoke('item:rotate', itemId, angle),

  rotateItems: (
    itemIds: string[],
    angle: 90 | -90 | 180
  ): Promise<{ updatedItems: CaptureItem[] }> =>
    ipcRenderer.invoke('item:rotateMany', itemIds, angle),

  scannerCleanItems: (
    itemIds: string[],
    config: ScannerCleanConfig
  ): Promise<{ updatedItems: CaptureItem[] }> =>
    ipcRenderer.invoke('item:scannerCleanMany', itemIds, config),

  updateItemAnnotations: (
    itemId: string,
    annotations: AnnotationItem[]
  ): Promise<CaptureItem | null> =>
    ipcRenderer.invoke('item:updateAnnotations', itemId, annotations),

  upscaleItems: (
    itemIds: string[],
    config: UpscaleConfig
  ): Promise<{ updatedItems: CaptureItem[] }> =>
    ipcRenderer.invoke('item:upscaleMany', itemIds, config),

  restoreOriginalItems: (itemIds: string[]): Promise<{ updatedItems: CaptureItem[] }> =>
    ipcRenderer.invoke('item:restoreOriginalMany', itemIds),

  undoItem: (itemId: string): Promise<CaptureItem | null> =>
    ipcRenderer.invoke('item:undo', itemId),

  redoItem: (itemId: string): Promise<CaptureItem | null> =>
    ipcRenderer.invoke('item:redo', itemId),

  copyImageToClipboard: (imagePath: string): Promise<boolean> =>
    ipcRenderer.invoke('item:copyClipboard', imagePath),

  extractOcrText: (imagePath: string, languages: OcrLanguage[]): Promise<string> =>
    ipcRenderer.invoke('ocr:extractText', imagePath, languages),

  exportItems: (itemIds: string[], config: ExportConfig): Promise<ExportResult> =>
    ipcRenderer.invoke('export:run', itemIds, config),

  showItemInFolder: (filePath: string): Promise<void> =>
    ipcRenderer.invoke('shell:showInFolder', filePath),

  // Overlay window methods (multi-monitor aware)
  getOverlayInitData: (displayId?: number): Promise<OverlayInitPayload | null> =>
    ipcRenderer.invoke('overlay:getInitData', displayId),

  activateOverlayDisplay: (displayId: number): Promise<void> =>
    ipcRenderer.invoke('overlay:activateDisplay', displayId),

  broadcastOverlayAutoDetect: (enabled: boolean): Promise<void> =>
    ipcRenderer.invoke('overlay:setAutoDetect', enabled),

  completeOverlay: (payload: OverlayCompletePayload): Promise<void> =>
    ipcRenderer.invoke('overlay:complete', payload),

  cancelOverlay: (): Promise<void> => ipcRenderer.invoke('overlay:cancel'),

  // Event listeners
  onItemCaptured: (
    cb: (item: CaptureItem, insertAfterId?: string | null) => void
  ) => {
    const handler = (
      _e: unknown,
      item: CaptureItem,
      insertAfterId?: string | null
    ) => cb(item, insertAfterId);
    ipcRenderer.on('capture:newItem', handler);
    return () => {
      ipcRenderer.removeListener('capture:newItem', handler);
    };
  },

  onCaptureConfigDetected: (cb: (cfg: CaptureConfig) => void) => {
    const handler = (_e: unknown, cfg: CaptureConfig) => cb(cfg);
    ipcRenderer.on('capture:configUpdated', handler);
    return () => {
      ipcRenderer.removeListener('capture:configUpdated', handler);
    };
  },

  onAutoSequenceStatus: (cb: (status: AutoSequenceStatus) => void) => {
    const handler = (_e: unknown, status: AutoSequenceStatus) => cb(status);
    ipcRenderer.on('autoseq:status', handler);
    return () => {
      ipcRenderer.removeListener('autoseq:status', handler);
    };
  },

  onProgress: (cb: (p: ProgressUpdate | null) => void) => {
    const handler = (_e: unknown, p: ProgressUpdate | null) => cb(p);
    ipcRenderer.on('app:progress', handler);
    return () => {
      ipcRenderer.removeListener('app:progress', handler);
    };
  },

  onOverlayInit: (cb: (payload: OverlayInitPayload) => void) => {
    const handler = (_e: unknown, payload: OverlayInitPayload) => cb(payload);
    ipcRenderer.on('overlay:init', handler);
    return () => {
      ipcRenderer.removeListener('overlay:init', handler);
    };
  },

  onOverlayActiveDisplayChanged: (cb: (activeDisplayId: number) => void) => {
    const handler = (_e: unknown, activeDisplayId: number) => cb(activeDisplayId);
    ipcRenderer.on('overlay:activeDisplayChanged', handler);
    return () => {
      ipcRenderer.removeListener('overlay:activeDisplayChanged', handler);
    };
  },

  onOverlayAutoDetectSynced: (cb: (enabled: boolean) => void) => {
    const handler = (_e: unknown, enabled: boolean) => cb(enabled);
    ipcRenderer.on('overlay:autoDetectSynced', handler);
    return () => {
      ipcRenderer.removeListener('overlay:autoDetectSynced', handler);
    };
  },

  onSeriesToast: (cb: (msg: ToastPayload) => void) => {
    const handler = (_e: unknown, msg: ToastPayload) => cb(msg);
    ipcRenderer.on('toast:show', handler);
    return () => {
      ipcRenderer.removeListener('toast:show', handler);
    };
  },
};

contextBridge.exposeInMainWorld('capturaApi', api);

export type CapturaApi = typeof api;
