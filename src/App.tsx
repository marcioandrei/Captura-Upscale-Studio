import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  CheckSquare,
  ChevronDown,
  ClipboardPaste,
  Copy,
  Crop,
  Eye,
  EyeOff,
  FileDown,
  FileSearch,
  FileUp,
  FolderKanban,
  FolderOpen,
  FolderPlus,
  Hand,
  Highlighter,
  History,
  ImagePlus,
  LayoutGrid,
  Maximize2,
  MoveUpRight,
  PanelRightClose,
  PanelRightOpen,
  Redo2,
  RotateCcw,
  RotateCw,
  Scan,
  Sparkles,
  SplitSquareHorizontal,
  Stamp,
  SunMedium,
  Trash2,
  Type,
  Undo2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { ThemeControl } from './components/ThemeControl';
import { ImageStage } from './components/ImageStage';
import { LightTableGrid } from './components/LightTableGrid';
import { DEFAULT_TRAY_HEIGHT, ThumbnailTray } from './components/ThumbnailTray';
import { RightSidebar, type SidebarTab } from './components/RightSidebar';
import type { AnnotationStyleConfig } from './components/AnnotationLayer';
import { applyUserTheme, loadUserTheme } from './utils/theme';
import type {
  ActiveProjectInfo,
  AnnotationItem,
  AnnotationShapeKind,
  AnnotationToolType,
  AppPreferences,
  AutoSequenceStatus,
  CaptureConfig,
  CaptureItem,
  CropRect,
  ExportConfig,
  ProgressUpdate,
  ScannerCleanConfig,
  SystemCapabilities,
  UpscaleConfig,
} from './types';

const DEFAULT_CAPTURE_CFG: CaptureConfig = {
  mode: 'free',
  standardPaper: 'A4',
  orientation: 'portrait',
  standardHeightPct: 82,
  lockedStandardWidth: 760,
  lockedStandardHeight: 1075,
  customWidth: 1024,
  customHeight: 1372,
  lockPosition: false,
  lockedX: 120,
  lockedY: 60,
  hotkey: 'F9',
  showSeriesToast: true,
  scrollConfig: {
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
  },
  autoSeqConfig: {
    triggerMode: 'page-change',
    intervalSec: 5,
    skipUnchangedInTimer: true,
    delayAfterChangeSec: 1.2,
    changeSensitivity: 'normal',
    captureInitialOnStart: true,
  },
};

const ANNOTATION_COLORS = [
  '#ef4444',
  '#eab308',
  '#22c55e',
  '#3b82f6',
  '#a855f7',
  '#f97316',
  '#0f172a',
  '#ffffff',
];

export const App: React.FC = () => {
  const [capabilities, setCapabilities] = useState<SystemCapabilities | null>(null);
  const [items, setItems] = useState<CaptureItem[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const itemsRef = useRef<CaptureItem[]>([]);
  itemsRef.current = items;
  const activeIdRef = useRef<string | null>(null);

  // Project & Startup Welcome state
  const [activeProject, setActiveProject] = useState<ActiveProjectInfo | null>(null);
  const [preferences, setPreferences] = useState<AppPreferences>({
    showWelcomeOnStartup: true,
    lastProjectParentDir: '',
    recentProjects: [],
  });
  const [welcomeOpen, setWelcomeOpen] = useState(false);
  const [recentMenuOpen, setRecentMenuOpen] = useState(false);
  const recentMenuRef = useRef<HTMLDivElement | null>(null);

  // View mode: Single Page Editor vs Light Table Grid (Feature 4)
  const [viewMode, setViewMode] = useState<'single' | 'grid'>('single');

  // Responsive Header & Overflow Tools Dropdown ("Mais Ferramentas ▾")
  const headerRef = useRef<HTMLElement | null>(null);
  const leftGroupRef = useRef<HTMLDivElement | null>(null);
  const centerToolsRef = useRef<HTMLDivElement | null>(null);
  const rightGroupRef = useRef<HTMLDivElement | null>(null);
  const overflowMenuWrapRef = useRef<HTMLDivElement | null>(null);
  const [headerWidth, setHeaderWidth] = useState<number>(() =>
    typeof window !== 'undefined' ? window.innerWidth : 1440
  );
  const [centerBarWidth, setCenterBarWidth] = useState<number>(820);
  const [overflowToolsOpen, setOverflowToolsOpen] = useState(false);

  // Create New Project modal state
  const [newProjectModalOpen, setNewProjectModalOpen] = useState(false);
  const [newProjectName, setNewProjectName] = useState('');
  const [newProjectParentDir, setNewProjectParentDir] = useState('');
  const [newProjectClearTray, setNewProjectClearTray] = useState(true);
  const [newProjectError, setNewProjectError] = useState<string | null>(null);

  const [captureConfig, setCaptureConfig] = useState<CaptureConfig>(DEFAULT_CAPTURE_CFG);
  const [autoSeqStatus, setAutoSeqStatus] = useState<AutoSequenceStatus>({
    running: false,
    mode: 'idle',
    capturedCount: 0,
    statusText: '',
  });
  const [hotkeyValid, setHotkeyValid] = useState(true);

  const [activeTool, setActiveTool] = useState<AnnotationToolType>('move');
  const [selectedAnnotationId, setSelectedAnnotationId] = useState<string | null>(null);
  const [annotationStyle, setAnnotationStyle] = useState<AnnotationStyleConfig>({
    color: '#ef4444',
    strokeWidth: 6,
    fontSizePct: 2.6,
    textHasBg: true,
    shapeKind: 'highlight',
    stampMode: 'number',
    stampSizePct: 4.0,
  });

  const [compareMode, setCompareMode] = useState(true);
  const [zoomMode, setZoomMode] = useState<'fit' | number>('fit');
  const [computedScalePct, setComputedScalePct] = useState(100);

  const [trayVisible, setTrayVisible] = useState(true);
  const [trayHeight, setTrayHeight] = useState<number>(DEFAULT_TRAY_HEIGHT);
  const [sidebarVisible, setSidebarVisible] = useState(true);
  const [sidebarTab, setSidebarTab] = useState<SidebarTab>('capture');

  const [cropRect, setCropRect] = useState<CropRect>({
    x: 20,
    y: 20,
    width: 800,
    height: 1000,
  });
  const [cropLockSize, setCropLockSize] = useState(false);

  const [upscaleConfig, setUpscaleConfig] = useState<UpscaleConfig>({
    engine: 'auto',
    profile: 'text',
    scale: 2,
    sharpenStrength: 'normal',
    autoScannerClean: false,
    scannerCleanMode: 'color',
  });

  const [scannerCleanConfig, setScannerCleanConfig] = useState<ScannerCleanConfig>({
    mode: 'color',
    intensity: 'normal',
  });

  const [exportConfig, setExportConfig] = useState<ExportConfig>({
    target: 'single-pdf',
    scope: 'all',
    imageFormat: 'png',
    jpgQuality: 94,
    pdfPageLayout: 'uniform-image',
    pdfMarginMm: 0,
    enablePageNumbers: false,
    pageNumberStart: 1,
    pageNumberPosition: 'bottom-center',
    pageNumberFormat: 'number',
    pageNumberSkipFirst: false,
    enableOcr: true,
    ocrLanguages: ['por', 'eng', 'spa'],
    ocrSuffix: '_ocr',
    keepNonOcrPdf: false,
  });

  const [progress, setProgress] = useState<ProgressUpdate | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [lastExportPaths, setLastExportPaths] = useState<string[]>([]);

  const [ocrModalOpen, setOcrModalOpen] = useState(false);
  const [ocrModalLoading, setOcrModalLoading] = useState(false);
  const [ocrModalText, setOcrModalText] = useState('');

  const showToastNotice = useCallback((msg: string) => {
    setStatusNotice(msg);
  }, []);

  useEffect(() => {
    if (!statusNotice) return;
    const t = setTimeout(() => setStatusNotice(null), 3400);
    return () => clearTimeout(t);
  }, [statusNotice]);

  useEffect(() => {
    applyUserTheme(loadUserTheme());
  }, []);

  useEffect(() => {
    if (!recentMenuOpen && !overflowToolsOpen) return;
    const onDocMouseDown = (ev: MouseEvent) => {
      if (
        recentMenuOpen &&
        recentMenuRef.current &&
        !recentMenuRef.current.contains(ev.target as Node)
      ) {
        setRecentMenuOpen(false);
      }
      if (
        overflowToolsOpen &&
        overflowMenuWrapRef.current &&
        !overflowMenuWrapRef.current.contains(ev.target as Node)
      ) {
        setOverflowToolsOpen(false);
      }
    };
    window.addEventListener('mousedown', onDocMouseDown);
    return () => window.removeEventListener('mousedown', onDocMouseDown);
  }, [recentMenuOpen, overflowToolsOpen]);

  // Measure header and center toolbar widths dynamically for responsive compaction + overflow dropdown
  useEffect(() => {
    const updateSizes = () => {
      const winW = window.innerWidth || headerRef.current?.clientWidth || 1440;
      setHeaderWidth(winW);

      const leftW = leftGroupRef.current?.offsetWidth || 260;
      const rightW = rightGroupRef.current?.offsetWidth || 220;
      const freeCenterW = Math.max(58, winW - leftW - rightW - 40);
      setCenterBarWidth(freeCenterW);
    };
    updateSizes();

    const ro = new ResizeObserver(() => {
      updateSizes();
    });
    if (headerRef.current) ro.observe(headerRef.current);
    if (leftGroupRef.current) ro.observe(leftGroupRef.current);
    if (rightGroupRef.current) ro.observe(rightGroupRef.current);
    window.addEventListener('resize', updateSizes);

    return () => {
      ro.disconnect();
      window.removeEventListener('resize', updateSizes);
    };
  }, [activeProject, preferences.recentProjects.length]);

  // Initial load — Welcome Screen opens ONLY ONCE on app launch if showWelcomeOnStartup is true!
  useEffect(() => {
    void window.capturaApi.getSystemCapabilities().then(setCapabilities);
    void window.capturaApi
      .loadSessionAndSettings()
      .then(({ items: savedItems, captureConfig: cfg, activeProject: proj, preferences: prefs }) => {
        setItems(savedItems);
        if (savedItems.length > 0) {
          const last = savedItems[savedItems.length - 1];
          setActiveId(last.id);
          setSelectedIds([last.id]);
        }
        if (proj) {
          setActiveProject(proj);
        }
        if (prefs) {
          setPreferences(prefs);
          setNewProjectParentDir(prefs.lastProjectParentDir || '');
          if (prefs.showWelcomeOnStartup) {
            setWelcomeOpen(true);
          }
        }
        setCaptureConfig((prev) => ({
          ...prev,
          ...cfg,
          scrollConfig: { ...prev.scrollConfig, ...(cfg.scrollConfig || {}) },
          autoSeqConfig: { ...prev.autoSeqConfig, ...(cfg.autoSeqConfig || {}) },
        }));
      });
  }, []);

  useEffect(() => {
    const offNew = window.capturaApi.onItemCaptured((newItem, insertAfterId) => {
      setWelcomeOpen(false);
      const currentList = itemsRef.current;
      if (currentList.some((x) => x.id === newItem.id)) return;

      const anchor =
        insertAfterId !== undefined ? insertAfterId : activeIdRef.current;
      const anchorIdx = anchor
        ? currentList.findIndex((x) => x.id === anchor)
        : -1;

      const nextList = [...currentList];
      const insertIdx = anchorIdx >= 0 ? anchorIdx + 1 : nextList.length;
      nextList.splice(insertIdx, 0, newItem);

      itemsRef.current = nextList;
      activeIdRef.current = newItem.id;
      setItems(nextList);
      setActiveId(newItem.id);
      setSelectedIds([newItem.id]);
      showToastNotice(
        `Captura inserida na posição #${insertIdx + 1} (${newItem.width} × ${newItem.height} px)`
      );
    });

    const offCfg = window.capturaApi.onCaptureConfigDetected((cfg) => {
      setCaptureConfig((prev) => {
        if (
          (cfg.mode === 'custom' || cfg.mode === 'auto-seq') &&
          cfg.lockPosition &&
          (cfg.customWidth !== prev.customWidth ||
            cfg.customHeight !== prev.customHeight ||
            cfg.lockedX !== prev.lockedX ||
            cfg.lockedY !== prev.lockedY)
        ) {
          const hk = cfg.hotkey.replace('CommandOrControl', 'Ctrl');
          showToastNotice(
            `Dimensão ${cfg.customWidth}×${cfg.customHeight} px e posição travadas! Pressione ${hk} para capturar.`
          );
        }
        return {
          ...prev,
          ...cfg,
          scrollConfig: { ...prev.scrollConfig, ...(cfg.scrollConfig || {}) },
          autoSeqConfig: { ...prev.autoSeqConfig, ...(cfg.autoSeqConfig || {}) },
        };
      });
    });

    const offAuto = window.capturaApi.onAutoSequenceStatus((st) => {
      setAutoSeqStatus(st);
    });

    const offProg = window.capturaApi.onProgress((p) => {
      setProgress(p);
    });

    return () => {
      offNew();
      offCfg();
      offAuto();
      offProg();
    };
  }, [showToastNotice]);

  const activeIndex = useMemo(() => {
    if (items.length === 0) return -1;
    const idx = items.findIndex((i) => i.id === activeId);
    return idx >= 0 ? idx : 0;
  }, [items, activeId]);

  const activeItem = useMemo(
    () => (activeIndex >= 0 ? items[activeIndex] : null),
    [items, activeIndex]
  );

  useEffect(() => {
    setSelectedAnnotationId(null);
    const currentId = activeItem?.id || null;
    activeIdRef.current = currentId;
    void window.capturaApi.setActiveItem(currentId);
  }, [activeItem?.id]);

  useEffect(() => {
    if (!activeItem) return;
    setCropRect((prev) => {
      if (
        prev.width <= activeItem.width &&
        prev.height <= activeItem.height &&
        prev.x + prev.width <= activeItem.width &&
        prev.y + prev.height <= activeItem.height &&
        prev.width >= 16 &&
        prev.height >= 16
      ) {
        return prev;
      }
      const w = Math.max(16, Math.round(activeItem.width * 0.92));
      const h = Math.max(16, Math.round(activeItem.height * 0.92));
      return {
        x: Math.round((activeItem.width - w) / 2),
        y: Math.round((activeItem.height - h) / 2),
        width: w,
        height: h,
      };
    });
  }, [activeItem?.id, activeItem?.width, activeItem?.height]);

  const handleToggleShowWelcomePref = async (show: boolean) => {
    const updated = await window.capturaApi.updatePreferences({ showWelcomeOnStartup: show });
    setPreferences(updated);
  };

  const openCreateProjectModal = () => {
    setNewProjectError(null);
    setNewProjectName('');
    setNewProjectParentDir(preferences.lastProjectParentDir || '');
    setNewProjectClearTray(true);
    setNewProjectModalOpen(true);
  };

  const handleConfirmCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    setNewProjectError(null);
    const res = await window.capturaApi.createProject({
      name: newProjectName,
      parentDir: newProjectParentDir,
      clearCurrentTray: items.length > 0 ? newProjectClearTray : true,
    });
    if (!res.ok || !res.project) {
      setNewProjectError(res.error || 'Não foi possível criar a pasta do projeto.');
      return;
    }
    setActiveProject(res.project);
    if (res.preferences) {
      setPreferences(res.preferences);
    } else {
      setPreferences((p) => ({ ...p, lastProjectParentDir: res.project!.parentDir }));
    }
    const nextItems = res.items || [];
    setItems(nextItems);
    if (nextItems.length === 0) {
      setActiveId(null);
      setSelectedIds([]);
    }
    setNewProjectModalOpen(false);
    setWelcomeOpen(false);
    showToastNotice(`Projeto "${res.project.name}" criado! Imagens serão salvas automaticamente na pasta.`);
  };

  const handleOpenProjectFolder = async () => {
    const res = await window.capturaApi.openProjectFolderDialog();
    if (res.canceled) return;
    if (res.preferences) setPreferences(res.preferences);
    if (!res.ok || !res.project) {
      if (res.error) window.alert(res.error);
      return;
    }
    setActiveProject(res.project);
    const loaded = res.items || [];
    setItems(loaded);
    const last = loaded[loaded.length - 1] || null;
    setActiveId(last ? last.id : null);
    setSelectedIds(last ? [last.id] : []);
    setWelcomeOpen(false);
    setRecentMenuOpen(false);
    showToastNotice(
      `Projeto "${res.project.name}" aberto (${loaded.length} página(s) carregada(s))`
    );
  };

  const handleOpenRecentProject = async (folderPath: string) => {
    setRecentMenuOpen(false);
    const res = await window.capturaApi.openProjectByPath(folderPath);
    if (res.preferences) setPreferences(res.preferences);
    if (!res.ok || !res.project) {
      if (res.error) window.alert(res.error);
      return;
    }
    setActiveProject(res.project);
    const loaded = res.items || [];
    setItems(loaded);
    const last = loaded[loaded.length - 1] || null;
    setActiveId(last ? last.id : null);
    setSelectedIds(last ? [last.id] : []);
    setWelcomeOpen(false);
    showToastNotice(
      `Projeto "${res.project.name}" carregado (${loaded.length} página(s))`
    );
  };

  const handleRemoveRecentProject = async (
    folderPath: string,
    e: React.MouseEvent
  ) => {
    e.stopPropagation();
    const updatedPrefs = await window.capturaApi.removeRecentProject(folderPath);
    setPreferences(updatedPrefs);
  };

  const handleDetachProjectToQuickMode = async () => {
    await window.capturaApi.closeProjectToQuickMode();
    setActiveProject(null);
    showToastNotice('Modo Captura Rápida ativado (arquivos do projeto anterior permanecem salvos na pasta).');
  };

  const updateCaptureCfg = useCallback(
    async (patch: Partial<CaptureConfig>) => {
      const merged: CaptureConfig = {
        ...captureConfig,
        ...patch,
        scrollConfig: {
          ...captureConfig.scrollConfig,
          ...(patch.scrollConfig || {}),
        },
        autoSeqConfig: {
          ...captureConfig.autoSeqConfig,
          ...(patch.autoSeqConfig || {}),
        },
      };
      setCaptureConfig(merged);
      const res = await window.capturaApi.updateCaptureConfig(merged);
      setHotkeyValid(res.hotkeyRegistered);
    },
    [captureConfig]
  );

  const mergeUpdatedItems = useCallback((updated: CaptureItem[]) => {
    const map = new Map(updated.map((u) => [u.id, u]));
    setItems((prev) => prev.map((it) => map.get(it.id) || it));
  }, []);

  const handleNavigateRelative = useCallback(
    (delta: -1 | 1) => {
      if (items.length === 0 || activeIndex < 0) return;
      const nextIdx = activeIndex + delta;
      if (nextIdx >= 0 && nextIdx < items.length) {
        const nextId = items[nextIdx].id;
        setActiveId(nextId);
        setSelectedIds([nextId]);
      }
    },
    [items, activeIndex]
  );

  const handleCommitAnnotations = useCallback(
    async (nextAnnotations: AnnotationItem[]) => {
      if (!activeItem) return;
      const updated = await window.capturaApi.updateItemAnnotations(
        activeItem.id,
        nextAnnotations
      );
      if (updated) {
        mergeUpdatedItems([updated]);
      }
    },
    [activeItem, mergeUpdatedItems]
  );

  const handleSelectAnnotationColor = (hex: string) => {
    setAnnotationStyle((s) => ({ ...s, color: hex }));
    if (selectedAnnotationId && activeItem?.annotations) {
      const next = activeItem.annotations.map((a) =>
        a.id === selectedAnnotationId ? { ...a, color: hex } : a
      );
      void handleCommitAnnotations(next);
    }
  };

  const insertItemsAfterCurrentSelection = useCallback(
    (added: CaptureItem[], explicitAnchorId?: string | null) => {
      if (added.length === 0) return { firstPos: 1, lastPos: 1 };
      const cur = itemsRef.current;
      const anchor =
        explicitAnchorId !== undefined ? explicitAnchorId : activeIdRef.current;
      const anchorIdx = anchor ? cur.findIndex((x) => x.id === anchor) : -1;
      const insertIdx = anchorIdx >= 0 ? anchorIdx + 1 : cur.length;

      const next = [...cur];
      next.splice(insertIdx, 0, ...added);
      itemsRef.current = next;
      setItems(next);

      const lastAdded = added[added.length - 1];
      activeIdRef.current = lastAdded.id;
      setActiveId(lastAdded.id);
      setSelectedIds([lastAdded.id]);
      void window.capturaApi.setActiveItem(lastAdded.id);

      return {
        firstPos: insertIdx + 1,
        lastPos: insertIdx + added.length,
      };
    },
    []
  );

  const handleSelectThumbnail = (id: string, e: React.MouseEvent) => {
    activeIdRef.current = id;
    setActiveId(id);
    void window.capturaApi.setActiveItem(id);
    if (e.ctrlKey || e.metaKey) {
      setSelectedIds((prev) =>
        prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
      );
    } else if (e.shiftKey && activeId) {
      const i1 = items.findIndex((x) => x.id === activeId);
      const i2 = items.findIndex((x) => x.id === id);
      if (i1 !== -1 && i2 !== -1) {
        const [lo, hi] = i1 < i2 ? [i1, i2] : [i2, i1];
        setSelectedIds(items.slice(lo, hi + 1).map((x) => x.id));
      }
    } else {
      setSelectedIds([id]);
    }
  };

  const handleToggleThumbCheckbox = (id: string) => {
    setSelectedIds((prev) => {
      const exists = prev.includes(id);
      const next = exists ? prev.filter((x) => x !== id) : [...prev, id];
      if (!exists) {
        activeIdRef.current = id;
        setActiveId(id);
        void window.capturaApi.setActiveItem(id);
      } else if (activeId === id && next.length > 0) {
        const fallbackId = next[next.length - 1];
        activeIdRef.current = fallbackId;
        setActiveId(fallbackId);
        void window.capturaApi.setActiveItem(fallbackId);
      }
      return next;
    });
  };

  const handleReorderTray = useCallback((fromIndex: number, toIndex: number) => {
    setItems((prev) => {
      if (
        fromIndex < 0 ||
        fromIndex >= prev.length ||
        toIndex < 0 ||
        toIndex >= prev.length ||
        fromIndex === toIndex
      ) {
        return prev;
      }
      const copy = [...prev];
      const [moved] = copy.splice(fromIndex, 1);
      copy.splice(toIndex, 0, moved);
      itemsRef.current = copy;
      void window.capturaApi.saveSessionItems(copy);
      return copy;
    });
  }, []);

  const handleMoveStep = useCallback(
    (index: number, delta: -1 | 1) => {
      const target = index + delta;
      if (target < 0 || target >= itemsRef.current.length) return;
      handleReorderTray(index, target);
    },
    [handleReorderTray]
  );

  const handleMoveToPosition = useCallback(
    (fromIndex: number, targetOneBasedPos: number) => {
      const cur = itemsRef.current;
      if (fromIndex < 0 || fromIndex >= cur.length || cur.length <= 1) return;
      const toIndex = Math.max(
        0,
        Math.min(cur.length - 1, Math.round(targetOneBasedPos) - 1)
      );
      if (toIndex === fromIndex) return;
      const movedItem = cur[fromIndex];
      handleReorderTray(fromIndex, toIndex);
      if (movedItem) {
        activeIdRef.current = movedItem.id;
        setActiveId(movedItem.id);
        setSelectedIds([movedItem.id]);
        void window.capturaApi.setActiveItem(movedItem.id);
      }
      showToastNotice(
        `Página movida da posição #${fromIndex + 1} para #${toIndex + 1}`
      );
    },
    [handleReorderTray, showToastNotice]
  );

  const handleDuplicateItem = async (id: string) => {
    const dup = await window.capturaApi.duplicateItem(id);
    if (dup) {
      const { firstPos } = insertItemsAfterCurrentSelection([dup], id);
      showToastNotice(`Cópia inserida na posição #${firstPos}`);
    }
  };

  const handleDeleteIds = useCallback(
    async (idsToRemove: string[]) => {
      if (idsToRemove.length === 0) return;
      await window.capturaApi.deleteItems(idsToRemove);
      const rmSet = new Set(idsToRemove);
      setItems((prev) => {
        const oldActiveIdx = activeId
          ? prev.findIndex((x) => x.id === activeId)
          : -1;
        const next = prev.filter((i) => !rmSet.has(i.id));
        itemsRef.current = next;
        if (activeId && rmSet.has(activeId)) {
          let fallback: string | null = null;
          if (next.length > 0) {
            const targetIdx = Math.max(
              0,
              Math.min(next.length - 1, oldActiveIdx - 1)
            );
            fallback = next[targetIdx]?.id || null;
          }
          activeIdRef.current = fallback;
          setActiveId(fallback);
          setSelectedIds(fallback ? [fallback] : []);
          void window.capturaApi.setActiveItem(fallback);
        } else {
          setSelectedIds((s) => s.filter((x) => !rmSet.has(x)));
        }
        return next;
      });
    },
    [activeId]
  );

  const handleClearSession = async () => {
    if (items.length === 0) return;
    const msg = activeProject
      ? `Deseja limpar todas as ${items.length} imagens da bandeja (e da pasta do projeto "${activeProject.name}")?`
      : `Deseja remover todas as ${items.length} capturas da bandeja atual?`;
    if (!window.confirm(msg)) return;
    await window.capturaApi.clearSession();
    setItems([]);
    setActiveId(null);
    setSelectedIds([]);
    setLastExportPaths([]);
  };

  const handleImportDialog = async (onlyPdf = false) => {
    const added = await window.capturaApi.importImagesDialog(onlyPdf);
    if (added.length > 0) {
      setWelcomeOpen(false);
      const { firstPos, lastPos } = insertItemsAfterCurrentSelection(added);
      const posLabel =
        added.length === 1 ? `#${firstPos}` : `#${firstPos} a #${lastPos}`;
      showToastNotice(
        onlyPdf
          ? `${added.length} página(s) do PDF inserida(s) em ${posLabel}!`
          : `${added.length} página(s) inserida(s) em ${posLabel}!`
      );
    }
  };

  const applyCropOnIds = async (targetIds: string[]) => {
    if (targetIds.length === 0) return;
    const { updatedItems } = await window.capturaApi.cropItems(targetIds, cropRect);
    mergeUpdatedItems(updatedItems);
    setActiveTool('move');
    showToastNotice(
      `Recorte (${cropRect.width}×${cropRect.height} px) aplicado em ${updatedItems.length} página(s)`
    );
  };

  const handleRotateActive = async (angle: 90 | -90) => {
    if (!activeItem) return;
    const updated = await window.capturaApi.rotateItem(activeItem.id, angle);
    if (updated) mergeUpdatedItems([updated]);
  };

  const handleRotateMany = async (targetIds: string[], angle: 90 | -90) => {
    if (targetIds.length === 0) return;
    const { updatedItems } = await window.capturaApi.rotateItems(targetIds, angle);
    mergeUpdatedItems(updatedItems);
    showToastNotice(`Rotação aplicada em ${updatedItems.length} página(s)`);
  };

  const runScannerCleanOnIds = async (targetIds: string[]) => {
    if (targetIds.length === 0) return;
    const { updatedItems } = await window.capturaApi.scannerCleanItems(
      targetIds,
      scannerCleanConfig
    );
    mergeUpdatedItems(updatedItems);
    if (updatedItems.length > 0) {
      showToastNotice(
        `Limpeza Scanner (${scannerCleanConfig.mode === 'bw' ? 'P&B' : 'Fundo Branco'}) aplicada em ${updatedItems.length} página(s)!`
      );
    }
  };

  const handleUndo = useCallback(async () => {
    if (!activeItem || activeItem.history.length === 0) return;
    const updated = await window.capturaApi.undoItem(activeItem.id);
    if (updated) mergeUpdatedItems([updated]);
  }, [activeItem, mergeUpdatedItems]);

  const handleRedo = useCallback(async () => {
    if (!activeItem || activeItem.future.length === 0) return;
    const updated = await window.capturaApi.redoItem(activeItem.id);
    if (updated) mergeUpdatedItems([updated]);
  }, [activeItem, mergeUpdatedItems]);

  const runUpscaleOnIds = async (targetIds: string[], activateCompare = false) => {
    if (targetIds.length === 0) return;
    const { updatedItems } = await window.capturaApi.upscaleItems(targetIds, upscaleConfig);
    mergeUpdatedItems(updatedItems);
    if (activateCompare) {
      setCompareMode(true);
    }
    if (updatedItems.length > 0) {
      const used =
        updatedItems[0].upscaleInfo?.engine === 'vulkan-gpu'
          ? 'IA GPU Vulkan'
          : 'CPU Alta Nitidez';
      showToastNotice(
        `Upscaling ${upscaleConfig.scale}x (${used}) concluído em ${updatedItems.length} página(s)!`
      );
    }
  };

  const handleRestoreOriginals = async (targetIds: string[]) => {
    if (targetIds.length === 0) return;
    const { updatedItems } = await window.capturaApi.restoreOriginalItems(targetIds);
    mergeUpdatedItems(updatedItems);
    showToastNotice('Imagem original restaurada');
  };

  const handleCopyActiveImage = useCallback(async () => {
    if (!activeItem) return;
    const ok = await window.capturaApi.copyImageToClipboard(activeItem.activePath);
    if (ok) showToastNotice('Imagem copiada para a área de transferência!');
  }, [activeItem, showToastNotice]);

  const handleQuickOcrModal = async () => {
    if (!activeItem) return;
    setOcrModalOpen(true);
    setOcrModalLoading(true);
    setOcrModalText('');
    try {
      const txt = await window.capturaApi.extractOcrText(
        activeItem.activePath,
        exportConfig.ocrLanguages
      );
      setOcrModalText(txt || '(Nenhum texto detectado nesta página)');
    } catch (err) {
      setOcrModalText(
        `Erro ao extrair OCR: ${err instanceof Error ? err.message : String(err)}`
      );
    } finally {
      setOcrModalLoading(false);
    }
  };

  const handleRunExport = async () => {
    const targetIds =
      exportConfig.scope === 'selected' && selectedIds.length > 0
        ? selectedIds
        : items.map((i) => i.id);

    if (targetIds.length === 0) return;
    const res = await window.capturaApi.exportItems(targetIds, exportConfig);
    if (res.canceled) return;
    if (!res.ok) {
      window.alert(`Erro na exportação:\n${res.error || 'Falha desconhecida'}`);
      return;
    }
    setLastExportPaths(res.outputPaths);
    setSidebarVisible(true);
    setSidebarTab('export');
    showToastNotice('Exportação finalizada com sucesso!');
  };

  // Keyboard navigation including PgUp & PgDn!
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;

      const clipItems = e.clipboardData?.items;
      if (!clipItems) return;
      for (const ci of Array.from(clipItems)) {
        if (ci.type.startsWith('image/')) {
          const blob = ci.getAsFile();
          if (!blob) continue;
          const reader = new FileReader();
          reader.onload = async () => {
            if (typeof reader.result === 'string') {
              const added = await window.capturaApi.importClipboardImage(reader.result);
              if (added) {
                setWelcomeOpen(false);
                const { firstPos } = insertItemsAfterCurrentSelection([added]);
                showToastNotice(`Imagem colada na posição #${firstPos}!`);
              }
            }
          };
          reader.readAsDataURL(blob);
          break;
        }
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        void handleUndo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        void handleRedo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c') {
        e.preventDefault();
        void handleCopyActiveImage();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        setSelectedIds(items.map((i) => i.id));
      } else if (e.key === 'Delete' && !selectedAnnotationId && selectedIds.length > 0) {
        e.preventDefault();
        void handleDeleteIds(selectedIds);
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        e.preventDefault();
        handleNavigateRelative(-1);
      } else if (e.key === 'ArrowRight' || e.key === 'PageDown') {
        e.preventDefault();
        handleNavigateRelative(1);
      }
    };

    window.addEventListener('paste', onPaste);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('paste', onPaste);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [
    items,
    selectedIds,
    selectedAnnotationId,
    handleUndo,
    handleRedo,
    handleCopyActiveImage,
    handleDeleteIds,
    handleNavigateRelative,
    showToastNotice,
  ]);

  const handleWindowDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    const fileList = Array.from(e.dataTransfer.files || []);
    const paths = fileList
      .map((f) => (f as File & { path?: string }).path)
      .filter((p): p is string => Boolean(p));
    if (paths.length > 0) {
      const added = await window.capturaApi.importImagePaths(paths);
      if (added.length > 0) {
        setWelcomeOpen(false);
        const { firstPos, lastPos } = insertItemsAfterCurrentSelection(added);
        const posLabel =
          added.length === 1 ? `#${firstPos}` : `#${firstPos} a #${lastPos}`;
        showToastNotice(`${added.length} arquivo(s) inserido(s) em ${posLabel}`);
      }
    }
  };

  const canCompare = Boolean(
    activeItem?.upscaledPath && activeItem.upscaledPath !== activeItem.basePath
  );

  const showAnnotationBar =
    Boolean(activeItem) &&
    (['arrow', 'text', 'shape', 'stamp'].includes(activeTool) ||
      Boolean(selectedAnnotationId));

  const isMediumHeader = headerWidth < 1460;
  const isNarrowHeader = headerWidth < 1200;
  const isUltraNarrowHeader = headerWidth < 940;
  const leftToolClass = isNarrowHeader
    ? 'tool-btn icon-only'
    : isMediumHeader
      ? 'tool-btn compact'
      : 'tool-btn';

  interface CenterToolDef {
    id: string;
    label: string;
    shortLabel: string;
    title: string;
    icon: React.ReactNode;
    active?: boolean;
    disabled?: boolean;
    dividerBefore?: boolean;
    keepMenuOpen?: boolean;
    onClick: () => void;
  }

  const centerToolDefs: CenterToolDef[] = [
    {
      id: 'grid',
      label: 'Mesa de Luz',
      shortLabel: 'Grade',
      title: 'Alternar Modo Mesa de Luz (grade com todas as páginas)',
      icon: <LayoutGrid size={16} />,
      active: viewMode === 'grid',
      onClick: () => setViewMode((m) => (m === 'grid' ? 'single' : 'grid')),
    },
    {
      id: 'move',
      label: 'Mover',
      shortLabel: 'Mover',
      title: 'Mover página ou selecionar anotações',
      icon: <Hand size={16} />,
      active: viewMode === 'single' && activeTool === 'move',
      dividerBefore: true,
      onClick: () => {
        setViewMode('single');
        setActiveTool('move');
      },
    },
    {
      id: 'arrow',
      label: 'Seta',
      shortLabel: 'Seta',
      title: 'Desenhar Setas direcionais',
      icon: <MoveUpRight size={16} />,
      active: activeTool === 'arrow',
      disabled: !activeItem,
      onClick: () => {
        setViewMode('single');
        setActiveTool(activeTool === 'arrow' ? 'move' : 'arrow');
        if (annotationStyle.color === '#eab308') {
          setAnnotationStyle((s) => ({ ...s, color: '#ef4444' }));
        }
      },
    },
    {
      id: 'text',
      label: 'Texto',
      shortLabel: 'Texto',
      title: 'Adicionar caixa de Texto',
      icon: <Type size={16} />,
      active: activeTool === 'text',
      disabled: !activeItem,
      onClick: () => {
        setViewMode('single');
        setActiveTool(activeTool === 'text' ? 'move' : 'text');
      },
    },
    {
      id: 'shape',
      label: 'Anotação',
      shortLabel: 'Anotar',
      title: 'Marca-texto, Retângulo, Elipse e Balão (Callout)',
      icon: <Highlighter size={16} />,
      active: activeTool === 'shape',
      disabled: !activeItem,
      onClick: () => {
        setViewMode('single');
        const next = activeTool === 'shape' ? 'move' : 'shape';
        setActiveTool(next);
        if (next === 'shape' && annotationStyle.shapeKind === 'highlight') {
          setAnnotationStyle((s) => ({ ...s, color: '#eab308' }));
        }
      },
    },
    {
      id: 'stamp',
      label: 'Carimbo',
      shortLabel: 'Carimbo',
      title: 'Carimbos numerados (1, 2, 3...) e símbolos',
      icon: <Stamp size={16} />,
      active: activeTool === 'stamp',
      disabled: !activeItem,
      onClick: () => {
        setViewMode('single');
        setActiveTool(activeTool === 'stamp' ? 'move' : 'stamp');
      },
    },
    {
      id: 'crop',
      label: 'Recortar',
      shortLabel: 'Recortar',
      title: 'Recortar página (Largura × Altura móvel)',
      icon: <Crop size={16} />,
      active: activeTool === 'crop',
      disabled: !activeItem,
      dividerBefore: true,
      onClick: () => {
        setViewMode('single');
        const next = activeTool === 'crop' ? 'move' : 'crop';
        setActiveTool(next);
        if (next === 'crop') {
          setSidebarVisible(true);
          setSidebarTab('crop');
        }
      },
    },
    {
      id: 'compare',
      label: 'Antes/Depois',
      shortLabel: 'Comparar',
      title: 'Comparador deslizante Antes vs. Depois',
      icon: <SplitSquareHorizontal size={16} />,
      active: compareMode && canCompare,
      disabled: !canCompare,
      onClick: () => setCompareMode((c) => !c),
    },
    {
      id: 'rot-left',
      label: 'Girar -90°',
      shortLabel: '-90°',
      title: 'Girar 90° para a esquerda',
      icon: <RotateCcw size={16} />,
      disabled: !activeItem,
      keepMenuOpen: true,
      onClick: () => void handleRotateActive(-90),
    },
    {
      id: 'rot-right',
      label: 'Girar +90°',
      shortLabel: '+90°',
      title: 'Girar 90° para a direita',
      icon: <RotateCw size={16} />,
      disabled: !activeItem,
      keepMenuOpen: true,
      onClick: () => void handleRotateActive(90),
    },
    {
      id: 'scanner',
      label: 'Scanner',
      shortLabel: 'Scanner',
      title: 'Clarear fundo da página atual (Efeito Scanner Pré-OCR)',
      icon: <SunMedium size={16} />,
      disabled: !activeItem,
      onClick: () => {
        if (activeItem) void runScannerCleanOnIds([activeItem.id]);
      },
    },
    {
      id: 'ocr-text',
      label: 'Texto OCR',
      shortLabel: 'OCR',
      title: 'Extrair e copiar o texto desta página via OCR',
      icon: <FileSearch size={16} />,
      disabled: !activeItem,
      onClick: () => void handleQuickOcrModal(),
    },
    {
      id: 'undo',
      label: 'Desfazer',
      shortLabel: 'Desfazer',
      title: 'Desfazer (Ctrl + Z)',
      icon: <Undo2 size={16} />,
      disabled: !activeItem || activeItem.history.length === 0,
      dividerBefore: true,
      keepMenuOpen: true,
      onClick: () => void handleUndo(),
    },
    {
      id: 'redo',
      label: 'Refazer',
      shortLabel: 'Refazer',
      title: 'Refazer (Ctrl + Y)',
      icon: <Redo2 size={16} />,
      disabled: !activeItem || activeItem.future.length === 0,
      keepMenuOpen: true,
      onClick: () => void handleRedo(),
    },
  ];

  // Dynamically determine how many center tools fit without clipping; overflow goes into "Mais ▾"!
  const slotWidthPx = isMediumHeader ? 58 : 72;
  const totalNeededPx = centerToolDefs.length * slotWidthPx + 24;
  const visibleCenterCount =
    centerBarWidth >= totalNeededPx
      ? centerToolDefs.length
      : Math.max(0, Math.min(centerToolDefs.length, Math.floor((centerBarWidth - 70) / slotWidthPx)));
  const visibleCenterTools = centerToolDefs.slice(0, visibleCenterCount);
  const hiddenCenterTools = centerToolDefs.slice(visibleCenterCount);
  const hasActiveHiddenTool = hiddenCenterTools.some((t) => Boolean(t.active));

  return (
    <div
      onDragOver={(e) => e.preventDefault()}
      onDrop={handleWindowDrop}
      style={{
        display: 'flex',
        flexDirection: 'column',
        width: '100vw',
        height: '100vh',
        overflow: 'hidden',
        background: 'var(--bg-base)',
      }}
    >
      {/* ==================== TOP HEADER TOOLBAR ==================== */}
      <header
        ref={headerRef}
        style={{
          height: 58,
          background: 'var(--bg-surface)',
          borderBottom: '1px solid var(--border)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: isNarrowHeader ? '0 8px' : '0 14px',
          gap: isNarrowHeader ? 5 : 8,
          flexShrink: 0,
        }}
      >
        {/* Left group: Brand + Capturar + Novo Projeto + Abrir/Importar + Limpar */}
        <div
          ref={leftGroupRef}
          style={{ display: 'flex', alignItems: 'center', gap: isNarrowHeader ? 3 : 5, flexShrink: 0 }}
        >
          <div
            style={{
              width: 30,
              height: 30,
              borderRadius: 8,
              background: 'var(--accent)',
              color: '#fff',
              fontWeight: 800,
              fontSize: 15,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              marginRight: 2,
              flexShrink: 0,
            }}
            title="Captura & Upscale Studio"
          >
            S
          </div>

          <button
            type="button"
            className="btn btn-capture"
            style={{ padding: isNarrowHeader ? '6px 9px' : undefined }}
            onClick={() => {
              setWelcomeOpen(false);
              if (autoSeqStatus.running) {
                void window.capturaApi.stopAutoSequence();
              } else {
                void window.capturaApi.startCapture('capture');
              }
            }}
            title={`Capturar (${captureConfig.hotkey})`}
          >
            <span
              style={{
                width: 11,
                height: 11,
                borderRadius: '50%',
                background: 'var(--capture-red)',
                boxShadow: '0 0 0 2px rgba(225,29,72,0.28)',
                display: 'inline-block',
              }}
            />
            <span>{autoSeqStatus.running ? 'Parar' : 'Capturar'}</span>
            {!isUltraNarrowHeader && (
              <span
                style={{
                  fontSize: 10.5,
                  padding: '1px 5px',
                  borderRadius: 4,
                  background: 'var(--bg-base)',
                  color: 'var(--text-secondary)',
                  border: '1px solid var(--border)',
                }}
              >
                {captureConfig.hotkey.replace('CommandOrControl', 'Ctrl')}
              </span>
            )}
          </button>

          <button
            type="button"
            className={leftToolClass}
            onClick={openCreateProjectModal}
            title="Criar novo projeto (pasta própria com salvamento automático)"
          >
            <FolderPlus size={16} />
            {!isNarrowHeader && <span>{isMediumHeader ? 'Novo' : 'Novo Projeto'}</span>}
          </button>

          <button
            type="button"
            className={leftToolClass}
            onClick={() => void handleOpenProjectFolder()}
            title="Abrir pasta de projeto existente"
          >
            <FolderOpen size={16} />
            {!isNarrowHeader && <span>{isMediumHeader ? 'Abrir' : 'Abrir Pasta'}</span>}
          </button>

          {preferences.recentProjects && preferences.recentProjects.length > 0 && (
            <div ref={recentMenuRef} style={{ position: 'relative' }}>
              <button
                type="button"
                className={`${leftToolClass} ${recentMenuOpen ? 'active' : ''}`}
                onClick={() => setRecentMenuOpen((v) => !v)}
                title="Trocar rapidamente para um Projeto Recente (1 clique)"
              >
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 2 }}>
                  <History size={15} />
                  <ChevronDown size={11} />
                </div>
                {!isNarrowHeader && <span>Recentes</span>}
              </button>

              {recentMenuOpen && (
                <div
                  style={{
                    position: 'absolute',
                    top: 'calc(100% + 6px)',
                    left: 0,
                    width: 310,
                    background: 'var(--bg-surface)',
                    border: '1px solid var(--border)',
                    borderRadius: 10,
                    boxShadow: '0 14px 36px rgba(0,0,0,0.45)',
                    padding: 6,
                    zIndex: 500,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 3,
                  }}
                >
                  <div
                    style={{
                      padding: '4px 8px',
                      fontSize: 10.5,
                      fontWeight: 700,
                      textTransform: 'uppercase',
                      letterSpacing: '0.04em',
                      color: 'var(--text-muted)',
                    }}
                  >
                    Projetos Recentes (1 clique)
                  </div>
                  {preferences.recentProjects.map((rp) => {
                    const isCurrent =
                      activeProject?.folderPath.toLowerCase() ===
                      rp.folderPath.toLowerCase();
                    return (
                      <div
                        key={rp.folderPath}
                        onClick={() => void handleOpenRecentProject(rp.folderPath)}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 8,
                          padding: '7px 9px',
                          borderRadius: 7,
                          background: isCurrent ? 'var(--accent-soft)' : 'transparent',
                          border: isCurrent
                            ? '1px solid var(--accent-border)'
                            : '1px solid transparent',
                          cursor: 'pointer',
                        }}
                        title={rp.folderPath}
                      >
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div
                            style={{
                              fontSize: 12,
                              fontWeight: 700,
                              color: isCurrent ? 'var(--accent-text)' : 'var(--text-primary)',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap',
                              display: 'flex',
                              alignItems: 'center',
                              gap: 5,
                            }}
                          >
                            <FolderKanban size={13} style={{ flexShrink: 0 }} />
                            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
                              {rp.name}
                            </span>
                          </div>
                          <div
                            style={{
                              fontSize: 10.5,
                              color: 'var(--text-muted)',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap',
                            }}
                          >
                            {rp.parentDir}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={(e) => void handleRemoveRecentProject(rp.folderPath, e)}
                          title="Remover da lista de recentes"
                          style={{
                            background: 'transparent',
                            border: 'none',
                            color: 'var(--text-muted)',
                            padding: 3,
                            borderRadius: 4,
                            display: 'inline-flex',
                          }}
                        >
                          <X size={12} />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          <button
            type="button"
            className={leftToolClass}
            onClick={() => void handleImportDialog(false)}
            title="Importar imagens ou arquivos PDF para a bandeja"
          >
            <ImagePlus size={16} />
            {!isNarrowHeader && <span>Importar</span>}
          </button>

          <button
            type="button"
            className={leftToolClass}
            onClick={() => void handleImportDialog(true)}
            title="Importar páginas de um PDF existente para recorte, limpeza, Upscaling e novo OCR"
          >
            <FileUp size={16} />
            {!isNarrowHeader && <span>{isMediumHeader ? 'PDF' : 'Importar PDF'}</span>}
          </button>

          <button
            type="button"
            className={leftToolClass}
            disabled={items.length === 0}
            onClick={() => void handleClearSession()}
            title="Limpar capturas da bandeja"
          >
            <Trash2 size={16} />
            {!isNarrowHeader && <span>Limpar</span>}
          </button>
        </div>

        {/* Center tools (Responsive + Down-Arrow Overflow Popover!) */}
        <div
          ref={centerToolsRef}
          style={{
            flex: 1,
            minWidth: 58,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 2,
          }}
        >
          {visibleCenterTools.map((tool, idx) => (
            <React.Fragment key={tool.id}>
              {tool.dividerBefore && idx > 0 && (
                <div
                  style={{
                    width: 1,
                    height: 24,
                    background: 'var(--border)',
                    margin: '0 3px',
                    flexShrink: 0,
                  }}
                />
              )}
              <button
                type="button"
                disabled={tool.disabled}
                className={`tool-btn ${isMediumHeader ? 'compact' : ''} ${
                  tool.active ? 'active' : ''
                }`}
                onClick={tool.onClick}
                title={tool.title}
              >
                {tool.icon}
                <span>{isMediumHeader ? tool.shortLabel : tool.label}</span>
              </button>
            </React.Fragment>
          ))}

          {hiddenCenterTools.length > 0 && (
            <div ref={overflowMenuWrapRef} style={{ position: 'relative', flexShrink: 0 }}>
              <button
                type="button"
                className={`tool-btn compact ${
                  overflowToolsOpen || hasActiveHiddenTool ? 'active' : ''
                }`}
                onClick={() => setOverflowToolsOpen((v) => !v)}
                title={`Exibir mais ${hiddenCenterTools.length} ferramentas ocultas`}
                style={{
                  border:
                    overflowToolsOpen || hasActiveHiddenTool
                      ? undefined
                      : '1px solid var(--border)',
                }}
              >
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                  <span style={{ fontSize: 11, fontWeight: 700 }}>
                    +{hiddenCenterTools.length}
                  </span>
                  <ChevronDown size={14} />
                </div>
                <span>Mais</span>
              </button>

              {overflowToolsOpen && (
                <div
                  style={{
                    position: 'absolute',
                    top: 'calc(100% + 8px)',
                    left: '50%',
                    transform: 'translateX(-50%)',
                    width: Math.min(336, Math.max(240, headerWidth - 40)),
                    background: 'var(--bg-surface)',
                    border: '1px solid var(--border-strong)',
                    borderRadius: 11,
                    boxShadow: '0 18px 44px rgba(0, 0, 0, 0.5)',
                    padding: 10,
                    zIndex: 600,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 8,
                  }}
                >
                  <div
                    style={{
                      fontSize: 10.5,
                      fontWeight: 700,
                      textTransform: 'uppercase',
                      letterSpacing: '0.04em',
                      color: 'var(--text-muted)',
                      padding: '0 2px',
                    }}
                  >
                    Mais Ferramentas ({hiddenCenterTools.length})
                  </div>

                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(3, 1fr)',
                      gap: 6,
                    }}
                  >
                    {hiddenCenterTools.map((tool) => (
                      <button
                        key={tool.id}
                        type="button"
                        disabled={tool.disabled}
                        className={`tool-btn compact ${tool.active ? 'active' : ''}`}
                        style={{
                          width: '100%',
                          padding: '8px 6px',
                          background: tool.active
                            ? 'var(--accent)'
                            : 'var(--bg-elevated)',
                          border: '1px solid var(--border)',
                        }}
                        title={tool.title}
                        onClick={() => {
                          tool.onClick();
                          if (!tool.keepMenuOpen) {
                            setOverflowToolsOpen(false);
                          }
                        }}
                      >
                        {tool.icon}
                        <span>{tool.label}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Right group: Active Project Badge + Copiar + ThemeControl + Exportar */}
        <div
          ref={rightGroupRef}
          style={{ display: 'flex', alignItems: 'center', gap: isNarrowHeader ? 5 : 7, flexShrink: 0 }}
        >
          {activeProject && (
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
                padding: '4px 7px',
                borderRadius: 6,
                background: 'var(--accent-soft)',
                border: '1px solid var(--accent-border)',
                fontSize: 11.5,
                fontWeight: 600,
                color: 'var(--accent-text)',
                maxWidth: isUltraNarrowHeader ? 92 : isNarrowHeader ? 124 : 180,
              }}
              title={`Pasta do projeto: ${activeProject.folderPath} (clique para abrir no Explorer)`}
            >
              <button
                type="button"
                onClick={() =>
                  void window.capturaApi.openFolderInExplorer(activeProject.folderPath)
                }
                style={{
                  background: 'transparent',
                  border: 'none',
                  color: 'inherit',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                  fontWeight: 700,
                  fontSize: 11.5,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                <FolderKanban size={13} style={{ flexShrink: 0 }} />
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {activeProject.name}
                </span>
              </button>
              <button
                type="button"
                onClick={() => void handleDetachProjectToQuickMode()}
                title="Sair do projeto e voltar ao modo Captura Rápida"
                style={{
                  background: 'transparent',
                  border: 'none',
                  color: 'inherit',
                  padding: 1,
                  display: 'inline-flex',
                }}
              >
                <X size={12} />
              </button>
            </div>
          )}

          <button
            type="button"
            disabled={!activeItem}
            className="btn btn-secondary btn-sm"
            style={{ padding: isNarrowHeader ? '6px 8px' : undefined }}
            onClick={() => void handleCopyActiveImage()}
            title="Copiar imagem atual (Ctrl + C)"
          >
            <Copy size={14} />
            {!isNarrowHeader && <span>{isMediumHeader ? 'Copiar' : 'Copiar tudo'}</span>}
          </button>

          <ThemeControl
            showWelcomeOnStartup={preferences.showWelcomeOnStartup}
            onToggleShowWelcome={(show) => void handleToggleShowWelcomePref(show)}
          />

          <button
            type="button"
            disabled={items.length === 0}
            className="btn btn-primary btn-sm"
            style={{ padding: isNarrowHeader ? '6px 10px' : '7px 14px' }}
            onClick={() => {
              if (sidebarTab !== 'export') {
                setSidebarVisible(true);
                setSidebarTab('export');
              } else {
                void handleRunExport();
              }
            }}
          >
            <FileDown size={15} />
            {!isUltraNarrowHeader && <span>Exportar</span>}
          </button>
        </div>
      </header>

      {/* ==================== CONTEXTUAL SNAGIT ANNOTATION PROPERTIES BAR ==================== */}
      {showAnnotationBar && (
        <div
          style={{
            minHeight: 40,
            background: 'var(--bg-elevated)',
            borderBottom: '1px solid var(--border)',
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 12,
            padding: '5px 14px',
            fontSize: 12,
            flexShrink: 0,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
            <span style={{ color: 'var(--text-secondary)', fontWeight: 600, marginRight: 2 }}>
              Cor:
            </span>
            {ANNOTATION_COLORS.map((hex) => {
              const active = annotationStyle.color.toLowerCase() === hex.toLowerCase();
              return (
                <button
                  key={hex}
                  type="button"
                  onClick={() => handleSelectAnnotationColor(hex)}
                  style={{
                    width: 20,
                    height: 20,
                    borderRadius: '50%',
                    background: hex,
                    border: active
                      ? '2px solid var(--text-primary)'
                      : '1px solid rgba(148,163,184,0.45)',
                    transform: active ? 'scale(1.12)' : 'none',
                  }}
                />
              );
            })}
            <input
              type="color"
              value={annotationStyle.color}
              onChange={(e) => handleSelectAnnotationColor(e.target.value)}
              title="Cor personalizada da anotação"
              style={{
                width: 24,
                height: 22,
                border: '1px solid var(--border)',
                borderRadius: 4,
                background: 'transparent',
                cursor: 'pointer',
              }}
            />
          </div>

          {activeTool === 'shape' && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
              <span style={{ color: 'var(--text-secondary)', fontWeight: 600 }}>Tipo:</span>
              {(
                [
                  { id: 'highlight', label: 'Marca-texto' },
                  { id: 'rect', label: 'Retângulo' },
                  { id: 'ellipse', label: 'Elipse' },
                  { id: 'callout', label: 'Balão (Nota)' },
                ] as Array<{ id: AnnotationShapeKind; label: string }>
              ).map((sk) => (
                <button
                  key={sk.id}
                  type="button"
                  className={`btn btn-sm ${
                    annotationStyle.shapeKind === sk.id ? 'btn-primary' : 'btn-secondary'
                  }`}
                  style={{ padding: '3px 9px', fontSize: 11.5 }}
                  onClick={() => {
                    setAnnotationStyle((s) => ({
                      ...s,
                      shapeKind: sk.id,
                      color:
                        sk.id === 'highlight' && s.color === '#ef4444'
                          ? '#eab308'
                          : sk.id !== 'highlight' && s.color === '#eab308'
                            ? '#ef4444'
                            : s.color,
                    }));
                  }}
                >
                  {sk.label}
                </button>
              ))}
            </div>
          )}

          {(activeTool === 'arrow' ||
            (activeTool === 'shape' &&
              (annotationStyle.shapeKind === 'rect' ||
                annotationStyle.shapeKind === 'ellipse'))) && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
              <span style={{ color: 'var(--text-secondary)', fontWeight: 600 }}>Espessura:</span>
              {[
                { v: 3.5, label: 'Fina' },
                { v: 6, label: 'Média' },
                { v: 10, label: 'Grossa' },
              ].map((st) => (
                <button
                  key={st.v}
                  type="button"
                  className={`btn btn-sm ${
                    annotationStyle.strokeWidth === st.v ? 'btn-primary' : 'btn-secondary'
                  }`}
                  style={{ padding: '3px 8px', fontSize: 11.5 }}
                  onClick={() => setAnnotationStyle((s) => ({ ...s, strokeWidth: st.v }))}
                >
                  {st.label}
                </button>
              ))}
            </div>
          )}

          {activeTool === 'text' && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ color: 'var(--text-secondary)', fontWeight: 600 }}>Tamanho:</span>
              {[
                { v: 1.9, label: 'P' },
                { v: 2.6, label: 'M' },
                { v: 3.6, label: 'G' },
                { v: 5.0, label: 'GG' },
              ].map((sz) => (
                <button
                  key={sz.v}
                  type="button"
                  className={`btn btn-sm ${
                    annotationStyle.fontSizePct === sz.v ? 'btn-primary' : 'btn-secondary'
                  }`}
                  style={{ padding: '3px 8px', fontSize: 11.5 }}
                  onClick={() => setAnnotationStyle((s) => ({ ...s, fontSizePct: sz.v }))}
                >
                  {sz.label}
                </button>
              ))}
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={annotationStyle.textHasBg}
                  onChange={(e) =>
                    setAnnotationStyle((s) => ({ ...s, textHasBg: e.target.checked }))
                  }
                  style={{ accentColor: 'var(--accent)' }}
                />
                <span>Caixa de fundo</span>
              </label>
            </div>
          )}

          {activeTool === 'stamp' && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
              <span style={{ color: 'var(--text-secondary)', fontWeight: 600 }}>Carimbo:</span>
              {[
                { id: 'number', label: '1, 2, 3...' },
                { id: '✓', label: '✓' },
                { id: '✗', label: '✗' },
                { id: '★', label: '★' },
                { id: '!', label: '!' },
                { id: '?', label: '?' },
                { id: '❤', label: '❤' },
              ].map((st) => (
                <button
                  key={st.id}
                  type="button"
                  className={`btn btn-sm ${
                    annotationStyle.stampMode === st.id ? 'btn-primary' : 'btn-secondary'
                  }`}
                  style={{ padding: '3px 8px', fontSize: 11.5, fontWeight: 700 }}
                  onClick={() => setAnnotationStyle((s) => ({ ...s, stampMode: st.id }))}
                >
                  {st.label}
                </button>
              ))}
            </div>
          )}

          {activeItem && (activeItem.annotations?.length || 0) > 0 && (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              style={{ fontSize: 11, border: '1px solid var(--border)' }}
              onClick={() => {
                setSelectedAnnotationId(null);
                void handleCommitAnnotations([]);
              }}
            >
              Limpar anotações ({activeItem.annotations!.length})
            </button>
          )}
        </div>
      )}

      {/* ==================== CENTER WORKSPACE + RIGHT SIDEBAR ==================== */}
      <div style={{ flex: 1, display: 'flex', minHeight: 0, overflow: 'hidden', position: 'relative' }}>
        {viewMode === 'grid' ? (
          <LightTableGrid
            items={items}
            activeId={activeItem?.id || null}
            selectedIds={selectedIds}
            onSelect={handleSelectThumbnail}
            onToggleCheckbox={handleToggleThumbCheckbox}
            onSelectAll={() => setSelectedIds(items.map((i) => i.id))}
            onInvertSelection={() => {
              const cur = new Set(selectedIds);
              const inv = items.filter((i) => !cur.has(i.id)).map((i) => i.id);
              setSelectedIds(inv);
              if (inv.length > 0 && (!activeId || !inv.includes(activeId))) {
                setActiveId(inv[0]);
              }
            }}
            onClearSelection={() =>
              setSelectedIds(activeItem ? [activeItem.id] : [])
            }
            onOpenSinglePage={(id) => {
              setActiveId(id);
              setSelectedIds([id]);
              setViewMode('single');
            }}
            onReorder={handleReorderTray}
            onMoveStep={handleMoveStep}
            onMoveToPosition={handleMoveToPosition}
            onDuplicate={(id) => void handleDuplicateItem(id)}
            onDeleteIds={(ids) => void handleDeleteIds(ids)}
            onRotateIds={(ids, angle) => void handleRotateMany(ids, angle)}
            onScannerCleanIds={(ids) => void runScannerCleanOnIds(ids)}
            onTriggerCapture={() => {
              setWelcomeOpen(false);
              void window.capturaApi.startCapture('capture');
            }}
            onImportImages={() => void handleImportDialog(false)}
            onImportPdf={() => void handleImportDialog(true)}
          />
        ) : (
          <ImageStage
            item={activeItem}
            currentIndex={activeIndex}
            totalItems={items.length}
            onNavigatePrev={() => handleNavigateRelative(-1)}
            onNavigateNext={() => handleNavigateRelative(1)}
            activeTool={activeTool}
            annotationStyle={annotationStyle}
            selectedAnnotationId={selectedAnnotationId}
            onSelectAnnotation={setSelectedAnnotationId}
            onCommitAnnotations={(next) => void handleCommitAnnotations(next)}
            zoomMode={zoomMode}
            onChangeZoom={setZoomMode}
            compareMode={compareMode}
            cropRect={cropRect}
            cropLockSize={cropLockSize}
            onChangeCropRect={setCropRect}
            onApplyCropSingle={() => activeItem && void applyCropOnIds([activeItem.id])}
            onApplyCropAll={() => void applyCropOnIds(items.map((i) => i.id))}
            onCancelCrop={() => setActiveTool('move')}
            onComputedScaleChange={setComputedScalePct}
          />
        )}

        {/* ==================== STARTUP WELCOME CARD (ONLY ON LAUNCH WHEN ENABLED!) ==================== */}
        {welcomeOpen && (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              zIndex: 60,
              background: 'rgba(10, 12, 16, 0.72)',
              backdropFilter: 'blur(4px)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: 24,
            }}
          >
            <div
              style={{
                position: 'relative',
                maxWidth: 550,
                width: '100%',
                background: 'var(--bg-surface)',
                border: '1px solid var(--border)',
                borderRadius: 14,
                padding: '28px 28px 20px',
                textAlign: 'center',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 14,
                boxShadow: '0 18px 48px rgba(0,0,0,0.45)',
              }}
            >
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setWelcomeOpen(false)}
                title="Fechar janela inicial e ir para o editor"
                style={{
                  position: 'absolute',
                  top: 12,
                  right: 12,
                  padding: 6,
                }}
              >
                <X size={16} />
              </button>

              <div
                style={{
                  width: 52,
                  height: 52,
                  borderRadius: 14,
                  background: 'var(--accent-soft)',
                  color: 'var(--accent)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Sparkles size={26} />
              </div>

              <div style={{ fontSize: 18, fontWeight: 700 }}>
                Pronto para Capturar, Melhorar Resolução e Gerar PDF + OCR
              </div>

              <p style={{ fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                Crie um projeto para salvar todas as capturas automaticamente em uma pasta dedicada,
                abra uma pasta existente ou inicie uma captura rápida.
              </p>

              {/* Project Actions Row */}
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: '1fr 1fr',
                  gap: 10,
                  width: '100%',
                  marginTop: 4,
                }}
              >
                <button
                  type="button"
                  className="btn btn-primary"
                  style={{ padding: '10px 14px' }}
                  onClick={openCreateProjectModal}
                >
                  <FolderPlus size={16} /> Criar Novo Projeto
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ padding: '10px 14px' }}
                  onClick={() => void handleOpenProjectFolder()}
                >
                  <FolderOpen size={16} /> Abrir Pasta de Projeto
                </button>
              </div>

              {/* Recent Projects List (1 click) */}
              {preferences.recentProjects && preferences.recentProjects.length > 0 && (
                <div
                  style={{
                    width: '100%',
                    paddingTop: 10,
                    borderTop: '1px solid var(--border)',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'stretch',
                    gap: 6,
                    textAlign: 'left',
                  }}
                >
                  <div
                    style={{
                      fontSize: 11,
                      fontWeight: 700,
                      textTransform: 'uppercase',
                      letterSpacing: '0.04em',
                      color: 'var(--text-muted)',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 5,
                    }}
                  >
                    <History size={12} /> Projetos Recentes (1 clique)
                  </div>

                  <div
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 4,
                      maxHeight: 152,
                      overflowY: 'auto',
                    }}
                  >
                    {preferences.recentProjects.slice(0, 6).map((rp) => (
                      <div
                        key={rp.folderPath}
                        onClick={() => void handleOpenRecentProject(rp.folderPath)}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 8,
                          padding: '6px 10px',
                          borderRadius: 7,
                          background: 'var(--bg-base)',
                          border: '1px solid var(--border)',
                          cursor: 'pointer',
                        }}
                        title={`Abrir projeto ${rp.folderPath}`}
                      >
                        <div
                          style={{
                            minWidth: 0,
                            flex: 1,
                            display: 'flex',
                            alignItems: 'center',
                            gap: 8,
                          }}
                        >
                          <FolderKanban
                            size={14}
                            style={{ color: 'var(--accent)', flexShrink: 0 }}
                          />
                          <div style={{ minWidth: 0, flex: 1 }}>
                            <div
                              style={{
                                fontSize: 12,
                                fontWeight: 700,
                                color: 'var(--text-primary)',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                whiteSpace: 'nowrap',
                              }}
                            >
                              {rp.name}
                            </div>
                            <div
                              style={{
                                fontSize: 10.5,
                                color: 'var(--text-muted)',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                whiteSpace: 'nowrap',
                              }}
                            >
                              {rp.folderPath}
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={(e) => void handleRemoveRecentProject(rp.folderPath, e)}
                          title="Remover da lista de recentes"
                          style={{
                            background: 'transparent',
                            border: 'none',
                            color: 'var(--text-muted)',
                            padding: 3,
                            display: 'inline-flex',
                          }}
                        >
                          <X size={13} />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Quick Captures & Import Row */}
              <div
                style={{
                  width: '100%',
                  paddingTop: 10,
                  borderTop: '1px solid var(--border)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                }}
              >
                <span style={{ fontSize: 11.5, color: 'var(--text-muted)', fontWeight: 600 }}>
                  Captura Rápida e Importação
                </span>
                <div
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    gap: 8,
                    justifyContent: 'center',
                  }}
                >
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => {
                      setWelcomeOpen(false);
                      void window.capturaApi.startCapture('capture');
                    }}
                  >
                    <Camera size={14} /> Capturar Tela
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => {
                      setWelcomeOpen(false);
                      void updateCaptureCfg({ mode: 'custom' }).then(() => {
                        void window.capturaApi.startCapture('detect-auto');
                      });
                    }}
                  >
                    <Scan size={14} /> Auto-detectar Página
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => void handleImportDialog(true)}
                  >
                    <FileUp size={14} /> Importar PDF
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => void handleImportDialog(false)}
                  >
                    <ImagePlus size={14} /> Importar Imagens
                  </button>
                </div>
              </div>

              <div
                style={{
                  fontSize: 11.5,
                  color: 'var(--text-muted)',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                <ClipboardPaste size={13} /> Dica: cole prints com <strong>Ctrl + V</strong> ou
                arraste arquivos para a janela.
              </div>

              {/* Startup Preference Toggle */}
              <label
                style={{
                  width: '100%',
                  paddingTop: 10,
                  borderTop: '1px solid var(--border)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 8,
                  fontSize: 12,
                  color: 'var(--text-secondary)',
                  cursor: 'pointer',
                }}
              >
                <input
                  type="checkbox"
                  checked={!preferences.showWelcomeOnStartup}
                  onChange={(e) => void handleToggleShowWelcomePref(!e.target.checked)}
                  style={{ accentColor: 'var(--accent)' }}
                />
                <span>Não mostrar esta janela inicial ao abrir o aplicativo</span>
              </label>

              <div
                style={{
                  fontSize: 10.5,
                  color: 'var(--text-muted)',
                  paddingTop: 2,
                }}
              >
                © 2026 Márcio Guimarães • Todos os direitos reservados
              </div>
            </div>
          </div>
        )}

        {sidebarVisible && (
          <RightSidebar
            activeTab={sidebarTab}
            onChangeTab={(t) => {
              setSidebarTab(t);
              if (t === 'crop' && activeItem) setActiveTool('crop');
              else if (activeTool === 'crop' && t !== 'crop') setActiveTool('move');
            }}
            capabilities={capabilities}
            itemsCount={items.length}
            selectedCount={selectedIds.length}
            activeItem={activeItem}
            captureConfig={captureConfig}
            autoSeqStatus={autoSeqStatus}
            hotkeyValid={hotkeyValid}
            onUpdateCaptureConfig={(p) => updateCaptureCfg(p)}
            onSelectFreeModeImmediateCapture={() => {
              setWelcomeOpen(false);
              void updateCaptureCfg({ mode: 'free', lockPosition: false }).then(() => {
                void window.capturaApi.startCapture('capture');
              });
            }}
            onStartDetectAuto={() => {
              setWelcomeOpen(false);
              void window.capturaApi.startCapture('detect-auto');
            }}
            onStartDetectDrag={() => {
              setWelcomeOpen(false);
              void window.capturaApi.startCapture('detect-drag');
            }}
            onStartRepositionLock={() => {
              setWelcomeOpen(false);
              void window.capturaApi.startCapture('reposition-lock');
            }}
            onStartScrollCapture={() => {
              setWelcomeOpen(false);
              void window.capturaApi.startCapture('scroll-capture');
            }}
            onStartAutoSequence={() => {
              setWelcomeOpen(false);
              void window.capturaApi.startAutoSequence();
            }}
            onStopAutoSequence={() => void window.capturaApi.stopAutoSequence()}
            onTriggerCapture={() => {
              setWelcomeOpen(false);
              void window.capturaApi.startCapture('capture');
            }}
            cropRect={cropRect}
            cropLockSize={cropLockSize}
            onChangeCropRect={setCropRect}
            onToggleCropLockSize={setCropLockSize}
            onApplyCropCurrent={() => activeItem && void applyCropOnIds([activeItem.id])}
            onApplyCropSelected={() => void applyCropOnIds(selectedIds)}
            onApplyCropAll={() => void applyCropOnIds(items.map((i) => i.id))}
            upscaleConfig={upscaleConfig}
            onChangeUpscaleConfig={(p) => setUpscaleConfig((u) => ({ ...u, ...p }))}
            onUpscaleCurrent={() => activeItem && void runUpscaleOnIds([activeItem.id], true)}
            onUpscaleSelected={() => void runUpscaleOnIds(selectedIds, false)}
            onUpscaleAll={() => void runUpscaleOnIds(items.map((i) => i.id), true)}
            scannerCleanConfig={scannerCleanConfig}
            onChangeScannerCleanConfig={(p) =>
              setScannerCleanConfig((prev) => ({ ...prev, ...p }))
            }
            onScannerCleanCurrent={() =>
              activeItem && void runScannerCleanOnIds([activeItem.id])
            }
            onScannerCleanSelected={() => void runScannerCleanOnIds(selectedIds)}
            onScannerCleanAll={() => void runScannerCleanOnIds(items.map((i) => i.id))}
            onRestoreOriginalCurrent={() =>
              activeItem && void handleRestoreOriginals([activeItem.id])
            }
            onRestoreOriginalAll={() => void handleRestoreOriginals(items.map((i) => i.id))}
            exportConfig={exportConfig}
            onChangeExportConfig={(p) => setExportConfig((c) => ({ ...c, ...p }))}
            onRunExport={() => void handleRunExport()}
            lastExportPaths={lastExportPaths}
            onOpenInFolder={(fp) => void window.capturaApi.showItemInFolder(fp)}
          />
        )}
      </div>

      {/* ==================== STATUS BAR ABOVE TRAY ==================== */}
      <div
        style={{
          height: 36,
          background: 'var(--bg-surface)',
          borderTop: '1px solid var(--border)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '0 12px',
          fontSize: 12,
          color: 'var(--text-secondary)',
          flexShrink: 0,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          {viewMode === 'single' && (
            <>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                style={{ padding: '3px 8px', fontSize: 11.5 }}
                onClick={() => setTrayVisible((v) => !v)}
              >
                {trayVisible ? <EyeOff size={13} /> : <Eye size={13} />}
                <span>{trayVisible ? 'Ocultar bandeja' : 'Mostrar bandeja'}</span>
              </button>

              <span style={{ color: 'var(--text-muted)' }}>|</span>
            </>
          )}

          <button
            type="button"
            className={`btn btn-sm ${viewMode === 'grid' ? 'btn-primary' : 'btn-ghost'}`}
            style={{ padding: '3px 9px', fontSize: 11.5 }}
            onClick={() => setViewMode((m) => (m === 'grid' ? 'single' : 'grid'))}
            title="Alternar entre Página Única e Mesa de Luz (grade completa)"
          >
            {viewMode === 'grid' ? (
              <>
                <Maximize2 size={12} />
                <span>Página Única</span>
              </>
            ) : (
              <>
                <LayoutGrid size={13} />
                <span>Mesa de Luz</span>
              </>
            )}
          </button>

          <span style={{ color: 'var(--text-muted)' }}>|</span>

          <span>
            {activeItem ? (
              <>
                Pág. <strong>{activeIndex + 1}</strong> de <strong>{items.length}</strong>
              </>
            ) : (
              <>
                <strong>0</strong> capturas
              </>
            )}
            {selectedIds.length > 1 ? ` (${selectedIds.length} selecionadas)` : ''}
          </span>

          {items.length > 1 && (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              style={{ padding: '2px 7px', fontSize: 11 }}
              onClick={() =>
                setSelectedIds(
                  selectedIds.length === items.length
                    ? activeItem
                      ? [activeItem.id]
                      : []
                    : items.map((i) => i.id)
                )
              }
            >
              <CheckSquare size={12} />
              {selectedIds.length === items.length ? 'Desmarcar lote' : 'Selecionar todas'}
            </button>
          )}

          {statusNotice && (
            <span
              style={{
                background: 'var(--accent-soft)',
                color: 'var(--accent-text)',
                padding: '2px 9px',
                borderRadius: 999,
                fontSize: 11,
                fontWeight: 600,
              }}
            >
              {statusNotice}
            </span>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          {activeItem && (
            <>
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  style={{ padding: '2px 5px' }}
                  onClick={() => setZoomMode(Math.max(20, computedScalePct - 15))}
                  title="Reduzir zoom"
                >
                  <ZoomOut size={13} />
                </button>

                <select
                  value={zoomMode === 'fit' ? 'fit' : String(zoomMode)}
                  onChange={(e) =>
                    setZoomMode(e.target.value === 'fit' ? 'fit' : Number(e.target.value))
                  }
                  style={{
                    background: 'var(--bg-elevated)',
                    color: 'var(--text-primary)',
                    border: '1px solid var(--border)',
                    borderRadius: 5,
                    padding: '2px 6px',
                    fontSize: 11.5,
                  }}
                >
                  <option value="fit">Ajustar ({computedScalePct}%)</option>
                  <option value="25">25%</option>
                  <option value="50">50%</option>
                  <option value="75">75%</option>
                  <option value="100">100% (1:1)</option>
                  <option value="150">150%</option>
                  <option value="200">200%</option>
                </select>

                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  style={{ padding: '2px 5px' }}
                  onClick={() => setZoomMode(Math.min(400, computedScalePct + 15))}
                  title="Aumentar zoom"
                >
                  <ZoomIn size={13} />
                </button>
              </div>

              <span style={{ color: 'var(--text-muted)' }}>•</span>

              <span style={{ fontWeight: 600, color: 'var(--text-primary)' }}>
                {activeItem.upscaleInfo
                  ? `${activeItem.baseWidth} × ${activeItem.baseHeight} px → ${activeItem.width} × ${activeItem.height} px`
                  : `${activeItem.width} × ${activeItem.height} px`}
              </span>
            </>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            style={{ padding: '3px 8px', fontSize: 11.5 }}
            onClick={() => setSidebarVisible((v) => !v)}
          >
            {sidebarVisible ? <PanelRightClose size={14} /> : <PanelRightOpen size={14} />}
            <span>{sidebarVisible ? 'Ocultar painel' : 'Ações & Upscale'}</span>
          </button>
        </div>
      </div>

      {/* ==================== BOTTOM THUMBNAIL TRAY ==================== */}
      {trayVisible && viewMode === 'single' && (
        <ThumbnailTray
          items={items}
          activeId={activeItem?.id || null}
          selectedIds={selectedIds}
          height={trayHeight}
          onChangeHeight={setTrayHeight}
          onSelect={handleSelectThumbnail}
          onToggleCheckbox={handleToggleThumbCheckbox}
          onReorder={handleReorderTray}
          onMoveStep={handleMoveStep}
          onMoveToPosition={handleMoveToPosition}
          onDuplicate={(id) => void handleDuplicateItem(id)}
          onDelete={(id) => void handleDeleteIds([id])}
          onImportClick={() => void handleImportDialog(false)}
        />
      )}

      {/* ==================== CREATE NEW PROJECT MODAL ==================== */}
      {newProjectModalOpen && (
        <div
          onClick={() => setNewProjectModalOpen(false)}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0, 0, 0, 0.62)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 2100,
            padding: 20,
          }}
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={(e) => void handleConfirmCreateProject(e)}
            style={{
              width: '100%',
              maxWidth: 480,
              background: 'var(--bg-surface)',
              border: '1px solid var(--border)',
              borderRadius: 12,
              padding: 20,
              display: 'flex',
              flexDirection: 'column',
              gap: 14,
              boxShadow: '0 20px 50px rgba(0,0,0,0.55)',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: 15, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 7 }}>
                <FolderPlus size={18} style={{ color: 'var(--accent)' }} /> Criar Novo Projeto
              </span>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setNewProjectModalOpen(false)}
              >
                <X size={15} />
              </button>
            </div>

            <div style={{ fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.45 }}>
              Será criada uma pasta com o nome do projeto no local escolhido. Todas as imagens
              capturadas, editadas ou melhoradas ficarão salvas automaticamente dentro dela.
            </div>

            <div>
              <div className="side-label" style={{ marginBottom: 4 }}>
                Nome do Projeto (nome da pasta)
              </div>
              <input
                type="text"
                autoFocus
                className="input"
                placeholder="Ex.: Livro_Geografia_Cap03"
                value={newProjectName}
                onChange={(e) => setNewProjectName(e.target.value)}
              />
            </div>

            <div>
              <div className="side-label" style={{ marginBottom: 4 }}>
                Localização da Pasta
              </div>
              <div style={{ display: 'flex', gap: 7 }}>
                <input
                  type="text"
                  className="input"
                  value={newProjectParentDir}
                  onChange={(e) => setNewProjectParentDir(e.target.value)}
                  placeholder="Selecione onde criar a pasta do projeto..."
                />
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={async () => {
                    const picked = await window.capturaApi.pickProjectParentDir(
                      newProjectParentDir
                    );
                    if (picked) setNewProjectParentDir(picked);
                  }}
                >
                  <FolderOpen size={14} /> Procurar...
                </button>
              </div>
              {newProjectParentDir && newProjectName.trim() && (
                <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 5, wordBreak: 'break-all' }}>
                  Pasta final:{' '}
                  <code>
                    {newProjectParentDir.replace(/[\\/]+$/, '')}\
                    {newProjectName.trim().replace(/[<>:"/\\|?*]/g, '_')}
                  </code>
                </div>
              )}
            </div>

            {items.length > 0 && (
              <label
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  fontSize: 12,
                  color: 'var(--text-secondary)',
                  cursor: 'pointer',
                }}
              >
                <input
                  type="checkbox"
                  checked={newProjectClearTray}
                  onChange={(e) => setNewProjectClearTray(e.target.checked)}
                  style={{ accentColor: 'var(--accent)' }}
                />
                <span>
                  Iniciar projeto vazio (desmarque para copiar as {items.length} imagens atuais
                  para o novo projeto)
                </span>
              </label>
            )}

            {newProjectError && (
              <div
                style={{
                  fontSize: 12,
                  color: 'var(--danger)',
                  background: 'var(--danger-soft)',
                  padding: '7px 10px',
                  borderRadius: 6,
                }}
              >
                {newProjectError}
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 4 }}>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setNewProjectModalOpen(false)}
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="btn btn-primary btn-sm"
                disabled={!newProjectName.trim() || !newProjectParentDir.trim()}
              >
                <FolderPlus size={14} /> Criar Projeto
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ==================== BATCH PROGRESS OVERLAY MODAL ==================== */}
      {progress && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0, 0, 0, 0.62)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 2000,
          }}
        >
          <div
            style={{
              width: 400,
              background: 'var(--bg-surface)',
              border: '1px solid var(--border)',
              borderRadius: 12,
              padding: 22,
              boxShadow: '0 18px 44px rgba(0,0,0,0.5)',
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
            }}
          >
            <div style={{ fontSize: 14, fontWeight: 700 }}>{progress.message}</div>
            <div
              style={{
                width: '100%',
                height: 9,
                borderRadius: 99,
                background: 'var(--bg-elevated)',
                overflow: 'hidden',
              }}
            >
              <div
                style={{
                  width: `${Math.round((progress.current / Math.max(1, progress.total)) * 100)}%`,
                  height: '100%',
                  background: 'var(--accent)',
                  transition: 'width 0.2s ease',
                }}
              />
            </div>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                fontSize: 11.5,
                color: 'var(--text-secondary)',
              }}
            >
              <span>
                Página {progress.current} de {progress.total}
              </span>
              <strong>
                {Math.round((progress.current / Math.max(1, progress.total)) * 100)}%
              </strong>
            </div>
          </div>
        </div>
      )}

      {/* ==================== QUICK OCR TEXT MODAL ==================== */}
      {ocrModalOpen && (
        <div
          onClick={() => setOcrModalOpen(false)}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0, 0, 0, 0.6)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1900,
            padding: 24,
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '100%',
              maxWidth: 640,
              background: 'var(--bg-surface)',
              border: '1px solid var(--border)',
              borderRadius: 12,
              padding: 18,
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
              boxShadow: '0 20px 50px rgba(0,0,0,0.5)',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: 14, fontWeight: 700 }}>
                Texto Extraído por OCR ({exportConfig.ocrLanguages.join(' + ')})
              </span>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setOcrModalOpen(false)}
              >
                Fechar
              </button>
            </div>

            {ocrModalLoading ? (
              <div style={{ padding: 28, textAlign: 'center', color: 'var(--text-secondary)' }}>
                Reconhecendo texto (Português / Inglês / Espanhol)...
              </div>
            ) : (
              <textarea
                className="textarea"
                rows={12}
                value={ocrModalText}
                onChange={(e) => setOcrModalText(e.target.value)}
                style={{ resize: 'vertical', lineHeight: 1.5 }}
              />
            )}

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={ocrModalLoading || !ocrModalText}
                onClick={() => {
                  void navigator.clipboard.writeText(ocrModalText);
                  showToastNotice('Texto OCR copiado para a área de transferência!');
                }}
              >
                <Copy size={13} /> Copiar Texto
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
