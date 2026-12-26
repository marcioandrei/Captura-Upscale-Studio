import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  PAPER_RATIOS,
  type CropRect,
  type OverlayInitPayload,
} from '../types';
import {
  createPreparedEdgeBuffer,
  detectPageCandidatesAtPoint,
  type PageCandidatesResult,
  type PreparedEdgeBuffer,
} from '../utils/pageEdgeDetector';

export const CaptureOverlay: React.FC = () => {
  const queryDisplayId = useMemo(() => {
    const rawStr = window.location.hash
      ? window.location.hash.replace(/^#/, '')
      : window.location.search;
    const raw = new URLSearchParams(rawStr).get('displayId');
    return raw ? Number(raw) : undefined;
  }, []);

  const [payload, setPayload] = useState<OverlayInitPayload | null>(null);
  const [imgLoaded, setImgLoaded] = useState(false);
  const [isActiveMonitor, setIsActiveMonitor] = useState(false);
  const [autoDetectActive, setAutoDetectActive] = useState(false);

  // 2-Click Auto-Detect state:
  // 'await-first-click': waiting for 1st click to detect & outline in green
  // 'selected': green contour stays locked until 2nd click (wheel forward expands, wheel backward reduces)
  const [autoDetectStep, setAutoDetectStep] = useState<'await-first-click' | 'selected'>(
    'await-first-click'
  );
  // Default false: 2nd click selects dimension (W x H) and locks position (X, Y) for F9 series capture!
  const [alsoCaptureOnDetect, setAlsoCaptureOnDetect] = useState(false);

  const [positionPinnedLive, setPositionPinnedLive] = useState(false);
  const [lockForNextSeries, setLockForNextSeries] = useState(false);

  // Stable refs so IPC listeners NEVER re-trigger initFromPayload and wipe the 1st-click green contour!
  const hasInitializedRef = useRef(false);
  const payloadRef = useRef<OverlayInitPayload | null>(null);
  const autoDetectStepRef = useRef<'await-first-click' | 'selected'>('await-first-click');

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const prepBufRef = useRef<PreparedEdgeBuffer | null>(null);

  const candidatesResRef = useRef<PageCandidatesResult | null>(null);
  const selectedLevelIdxRef = useRef<number>(0);

  const cursorPhysRef = useRef<{ x: number; y: number }>({ x: 400, y: 300 });
  const dragStartRef = useRef<{ x: number; y: number } | null>(null);
  const selectionRef = useRef<CropRect | null>(null);
  const [, forceRender] = useState(0);

  const setStepSync = useCallback((next: 'await-first-click' | 'selected') => {
    autoDetectStepRef.current = next;
    setAutoDetectStep(next);
  }, []);

  const buildInitialFixedBox = useCallback((data: OverlayInitPayload): CropRect | null => {
    const cfg = data.captureConfig;
    const isAuto = data.overlayPurpose === 'detect-auto';
    if (
      isAuto ||
      data.overlayPurpose === 'detect-drag' ||
      data.overlayPurpose === 'scroll-capture' ||
      (cfg.mode !== 'custom' &&
        cfg.mode !== 'standard' &&
        data.overlayPurpose !== 'reposition-lock')
    ) {
      return null;
    }

    let w = cfg.customWidth;
    let h = cfg.customHeight;
    if (cfg.mode === 'standard') {
      const ratio =
        cfg.orientation === 'portrait'
          ? PAPER_RATIOS[cfg.standardPaper].ratioPortrait
          : 1 / PAPER_RATIOS[cfg.standardPaper].ratioPortrait;
      if (cfg.lockedStandardWidth > 32 && cfg.lockedStandardHeight > 32) {
        w = cfg.lockedStandardWidth;
        h = cfg.lockedStandardHeight;
      } else {
        h = Math.round(data.physicalHeight * ((cfg.standardHeightPct || 82) / 100));
        w = Math.round(h * ratio);
      }
      if (w > data.physicalWidth) {
        w = Math.round(data.physicalWidth * 0.94);
        h = Math.round(w / ratio);
      }
      if (h > data.physicalHeight) {
        h = Math.round(data.physicalHeight * 0.94);
        w = Math.round(h * ratio);
      }
    }

    w = Math.min(data.physicalWidth, Math.max(32, w));
    h = Math.min(data.physicalHeight, Math.max(32, h));

    const sameLockedMonitor = cfg.lockedDisplayId === data.displayId;
    const startX =
      sameLockedMonitor && cfg.lockedX >= 0 && cfg.lockedX + w <= data.physicalWidth
        ? cfg.lockedX
        : Math.round((data.physicalWidth - w) / 2);
    const startY =
      sameLockedMonitor && cfg.lockedY >= 0 && cfg.lockedY + h <= data.physicalHeight
        ? cfg.lockedY
        : Math.round((data.physicalHeight - h) / 2);

    return { x: startX, y: startY, width: w, height: h };
  }, []);

  const applyInitPayload = useCallback(
    (data: OverlayInitPayload) => {
      if (queryDisplayId !== undefined && data.displayId !== queryDisplayId) {
        return;
      }
      hasInitializedRef.current = true;
      payloadRef.current = data;

      const isAuto = data.overlayPurpose === 'detect-auto';
      setPayload(data);
      setIsActiveMonitor(data.isInitialActive);
      setAutoDetectActive(isAuto);
      setStepSync('await-first-click');
      setAlsoCaptureOnDetect(false);
      setLockForNextSeries(isAuto ? true : Boolean(data.captureConfig.lockPosition));
      setPositionPinnedLive(false);
      candidatesResRef.current = null;
      selectionRef.current = null;

      const img = new Image();
      img.onload = () => {
        imgRef.current = img;
        // Precompute full-res edge hierarchy buffer ONLY when Auto-Detect is used,
        // making Free, Standard, Fixed, and Scroll overlays open ~8x faster!
        prepBufRef.current = isAuto ? createPreparedEdgeBuffer(img, 2) : null;
        const fixed = buildInitialFixedBox(data);
        selectionRef.current = fixed;
        if (fixed) {
          cursorPhysRef.current = {
            x: fixed.x + Math.round(fixed.width / 2),
            y: fixed.y + Math.round(fixed.height / 2),
          };
        }
        setImgLoaded(true);
      };
      img.src = data.screenshotDataUrl;
    },
    [queryDisplayId, buildInitialFixedBox, setStepSync]
  );

  // Run ONCE per overlay mount — never re-runs when autoDetectStep changes!
  useEffect(() => {
    void window.capturaApi.getOverlayInitData(queryDisplayId).then((d) => {
      if (d && !hasInitializedRef.current) {
        applyInitPayload(d);
      }
    });

    const offInit = window.capturaApi.onOverlayInit((d) => {
      if (!hasInitializedRef.current) {
        applyInitPayload(d);
      }
    });

    const offActive = window.capturaApi.onOverlayActiveDisplayChanged((activeId) => {
      const mine = payloadRef.current?.displayId ?? queryDisplayId;
      const nowActive = mine !== undefined && activeId === mine;
      setIsActiveMonitor(nowActive);
      if (!nowActive) {
        dragStartRef.current = null;
        // Keep any existing 1st-click green selection intact so it stays visible until 2nd click!
      }
    });

    const offAuto = window.capturaApi.onOverlayAutoDetectSynced((enabled) => {
      setAutoDetectActive(enabled);
      setStepSync('await-first-click');
      selectionRef.current = null;
      candidatesResRef.current = null;
      forceRender((n) => n + 1);
    });

    return () => {
      offInit();
      offActive();
      offAuto();
    };
  }, [queryDisplayId, applyInitPayload, setStepSync]);

  const isFixedBoxMode = useCallback((): boolean => {
    if (!payload) return false;
    if (autoDetectActive) return false;
    if (
      payload.overlayPurpose === 'detect-drag' ||
      payload.overlayPurpose === 'scroll-capture'
    ) {
      return false;
    }
    if (payload.overlayPurpose === 'reposition-lock') return true;
    return payload.captureConfig.mode === 'custom' || payload.captureConfig.mode === 'standard';
  }, [payload, autoDetectActive]);

  const drawOverlay = useCallback(() => {
    const canvas = canvasRef.current;
    const img = imgRef.current;
    if (!canvas || !img || !payload) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const W = payload.physicalWidth;
    const H = payload.physicalHeight;

    ctx.clearRect(0, 0, W, H);
    ctx.drawImage(img, 0, 0, W, H);

    const rect = selectionRef.current;
    const hasLockedGreenContour =
      autoDetectActive &&
      autoDetectStep === 'selected' &&
      Boolean(rect && rect.width >= 4 && rect.height >= 4);

    const hasActiveSelection =
      hasLockedGreenContour ||
      (isActiveMonitor && Boolean(rect && rect.width >= 4 && rect.height >= 4));

    ctx.fillStyle = !isActiveMonitor && !hasLockedGreenContour
      ? 'rgba(0, 0, 0, 0.42)'
      : hasActiveSelection
        ? 'rgba(0, 0, 0, 0.50)'
        : 'rgba(0, 0, 0, 0.22)';
    ctx.fillRect(0, 0, W, H);

    // Draw selection box if active monitor OR if this monitor holds the locked 1st-click green contour!
    if (rect && rect.width >= 4 && rect.height >= 4 && (isActiveMonitor || hasLockedGreenContour)) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(rect.x, rect.y, rect.width, rect.height);
      ctx.clip();
      ctx.drawImage(img, 0, 0, W, H);
      ctx.restore();

      // Subtle rule-of-thirds inside selection
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.20)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(rect.x + rect.width / 3, rect.y);
      ctx.lineTo(rect.x + rect.width / 3, rect.y + rect.height);
      ctx.moveTo(rect.x + (rect.width * 2) / 3, rect.y);
      ctx.lineTo(rect.x + (rect.width * 2) / 3, rect.y + rect.height);
      ctx.moveTo(rect.x, rect.y + rect.height / 3);
      ctx.lineTo(rect.x + rect.width, rect.y + rect.height / 3);
      ctx.moveTo(rect.x, rect.y + (rect.height * 2) / 3);
      ctx.lineTo(rect.x + rect.width, rect.y + (rect.height * 2) / 3);
      ctx.stroke();

      const borderColor = autoDetectActive
        ? '#22c55e'
        : positionPinnedLive
          ? '#f59e0b'
          : '#3b82f6';

      // Dark outer contrast halo + bright green contour so it pops against white, yellow, red, or dark pages!
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.65)';
      ctx.lineWidth = 5.5;
      ctx.strokeRect(rect.x, rect.y, rect.width, rect.height);

      ctx.strokeStyle = borderColor;
      ctx.lineWidth = 3;
      ctx.strokeRect(rect.x, rect.y, rect.width, rect.height);

      // Crisp corner handles
      const hs = 10;
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = borderColor;
      ctx.lineWidth = 2;
      for (const [cx, cy] of [
        [rect.x, rect.y],
        [rect.x + rect.width, rect.y],
        [rect.x, rect.y + rect.height],
        [rect.x + rect.width, rect.y + rect.height],
      ]) {
        ctx.fillRect(cx - hs / 2, cy - hs / 2, hs, hs);
        ctx.strokeRect(cx - hs / 2, cy - hs / 2, hs, hs);
      }

      let extraTag = '';
      if (autoDetectActive && candidatesResRef.current) {
        const list = candidatesResRef.current.candidates;
        const curIdx = selectedLevelIdxRef.current;
        // Display option numbering intuitively from smallest (1) to largest (total) so expanding increases number!
        const sizeRank = list.length - curIdx;
        extraTag = ` • Corte ${sizeRank}/${list.length} • Roda p/ frente expande, p/ trás reduz • 2º Clique confirma e trava`;
      } else if (positionPinnedLive) {
        extraTag = ' • POSIÇÃO TRAVADA';
      }

      const label = `${Math.round(rect.width)} × ${Math.round(rect.height)} px  (X:${Math.round(rect.x)}, Y:${Math.round(rect.y)})${extraTag}`;
      ctx.font = 'bold 13px "Segoe UI", sans-serif';
      const tw = ctx.measureText(label).width + 20;
      const th = 28;
      const lx = Math.max(8, Math.min(W - tw - 8, rect.x));
      const ly = rect.y > th + 10 ? rect.y - th - 6 : rect.y + 8;

      ctx.fillStyle = 'rgba(15, 23, 42, 0.94)';
      ctx.beginPath();
      ctx.roundRect(lx, ly, tw, th, 6);
      ctx.fill();
      ctx.strokeStyle = borderColor;
      ctx.lineWidth = 1.2;
      ctx.stroke();

      ctx.fillStyle = '#f8fafc';
      ctx.fillText(label, lx + 10, ly + 19);
    }

    // 4x Magnifier Loupe on active monitor while aiming (hidden once green contour is locked so view is 100% unobstructed)
    if (isActiveMonitor && !(autoDetectActive && autoDetectStep === 'selected')) {
      const cur = cursorPhysRef.current;
      const loupeSize = 114;
      const zoom = 4;
      const srcSpan = loupeSize / zoom;
      let lx = cur.x + 26;
      let ly = cur.y + 26;
      if (lx + loupeSize + 12 > W) lx = cur.x - loupeSize - 26;
      if (ly + loupeSize + 32 > H) ly = cur.y - loupeSize - 46;

      ctx.save();
      ctx.beginPath();
      ctx.roundRect(lx, ly, loupeSize, loupeSize, 10);
      ctx.clip();
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(
        img,
        cur.x - srcSpan / 2,
        cur.y - srcSpan / 2,
        srcSpan,
        srcSpan,
        lx,
        ly,
        loupeSize,
        loupeSize
      );
      ctx.strokeStyle = 'rgba(34, 197, 94, 0.95)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(lx + loupeSize / 2, ly);
      ctx.lineTo(lx + loupeSize / 2, ly + loupeSize);
      ctx.moveTo(lx, ly + loupeSize / 2);
      ctx.lineTo(lx + loupeSize, ly + loupeSize / 2);
      ctx.stroke();
      ctx.restore();

      ctx.strokeStyle = '#f8fafc';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(lx, ly, loupeSize, loupeSize, 10);
      ctx.stroke();
    }
  }, [payload, isActiveMonitor, autoDetectActive, autoDetectStep, positionPinnedLive]);

  useEffect(() => {
    if (imgLoaded) {
      drawOverlay();
    }
  }, [imgLoaded, isActiveMonitor, autoDetectStep, drawOverlay]);

  const confirmSelection = useCallback(
    async (rect: CropRect) => {
      if (!payload || rect.width < 8 || rect.height < 8) return;
      const effectivePurpose = autoDetectActive
        ? 'detect-auto'
        : payload.overlayPurpose;

      if (
        (payload.captureConfig.mode === 'standard' ||
          payload.captureConfig.mode === 'custom') &&
        !autoDetectActive &&
        lockForNextSeries !== payload.captureConfig.lockPosition
      ) {
        await window.capturaApi.updateCaptureConfig({
          ...payload.captureConfig,
          lockPosition: lockForNextSeries,
        });
      }

      const isDetectMode =
        effectivePurpose === 'detect-auto' || effectivePurpose === 'detect-drag';

      void window.capturaApi.completeOverlay({
        purpose: effectivePurpose,
        x: Math.round(rect.x),
        y: Math.round(rect.y),
        width: Math.round(rect.width),
        height: Math.round(rect.height),
        displayId: payload.displayId,
        alsoCaptureNow: isDetectMode ? alsoCaptureOnDetect : true,
        lockPositionForSeries:
          effectivePurpose === 'detect-auto' ? true : lockForNextSeries,
      });
    },
    [payload, autoDetectActive, alsoCaptureOnDetect, lockForNextSeries]
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        void window.capturaApi.cancelOverlay();
        return;
      }

      if (e.key === ' ' && isActiveMonitor && isFixedBoxMode()) {
        e.preventDefault();
        setPositionPinnedLive((prev) => {
          const next = !prev;
          if (next) setLockForNextSeries(true);
          return next;
        });
        return;
      }

      if (e.key === 'Enter' && selectionRef.current) {
        e.preventDefault();
        void confirmSelection(selectionRef.current);
        return;
      }

      if (
        selectionRef.current &&
        payload &&
        ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)
      ) {
        e.preventDefault();
        const step = e.shiftKey ? 10 : 1;
        const r = { ...selectionRef.current };
        if (e.key === 'ArrowLeft') r.x = Math.max(0, r.x - step);
        if (e.key === 'ArrowRight') r.x = Math.min(payload.physicalWidth - r.width, r.x + step);
        if (e.key === 'ArrowUp') r.y = Math.max(0, r.y - step);
        if (e.key === 'ArrowDown') r.y = Math.min(payload.physicalHeight - r.height, r.y + step);
        selectionRef.current = r;
        drawOverlay();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    payload,
    isActiveMonitor,
    isFixedBoxMode,
    confirmSelection,
    drawOverlay,
  ]);

  const toPhysicalCoords = (clientX: number, clientY: number): { x: number; y: number } => {
    if (!payload) return { x: clientX, y: clientY };
    const ratioX = payload.physicalWidth / Math.max(1, window.innerWidth);
    const ratioY = payload.physicalHeight / Math.max(1, window.innerHeight);
    return {
      x: Math.max(0, Math.min(payload.physicalWidth, Math.round(clientX * ratioX))),
      y: Math.max(0, Math.min(payload.physicalHeight, Math.round(clientY * ratioY))),
    };
  };

  const ensureThisMonitorActive = () => {
    if (!payload) return;
    if (!isActiveMonitor) {
      setIsActiveMonitor(true);
      if (isFixedBoxMode() && !selectionRef.current) {
        selectionRef.current = buildInitialFixedBox(payload);
      }
      void window.capturaApi.activateOverlayDisplay(payload.displayId);
    }
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!payload || !imgLoaded) return;
    ensureThisMonitorActive();

    const pt = toPhysicalCoords(e.clientX, e.clientY);
    cursorPhysRef.current = pt;

    // In Auto-Detect mode:
    // - Before 1st click: updates aiming loupe
    // - After 1st click: green contour stays 100% locked in place until 2nd click (or mouse wheel)
    if (autoDetectActive) {
      if (autoDetectStepRef.current === 'await-first-click') {
        drawOverlay();
      }
      return;
    }

    if (isFixedBoxMode()) {
      if (!selectionRef.current) {
        selectionRef.current = buildInitialFixedBox(payload);
      }
      if (selectionRef.current && !positionPinnedLive) {
        const w = Math.min(payload.physicalWidth, selectionRef.current.width);
        const h = Math.min(payload.physicalHeight, selectionRef.current.height);
        const nx = Math.max(0, Math.min(payload.physicalWidth - w, Math.round(pt.x - w / 2)));
        const ny = Math.max(0, Math.min(payload.physicalHeight - h, Math.round(pt.y - h / 2)));
        selectionRef.current = { x: nx, y: ny, width: w, height: h };
      }
      drawOverlay();
      return;
    }

    if (dragStartRef.current) {
      const sx = dragStartRef.current.x;
      const sy = dragStartRef.current.y;
      const x = Math.min(sx, pt.x);
      const y = Math.min(sy, pt.y);
      const width = Math.abs(pt.x - sx);
      const height = Math.abs(pt.y - sy);
      selectionRef.current = { x, y, width, height };
    }

    drawOverlay();
  };

  const handleWheel = (e: React.WheelEvent) => {
    if (!payload) return;

    // In Auto-Detect mode after 1st click:
    // - Wheel forward (e.deltaY < 0) EXPANDS selection (moves toward index 0, larger outer cuts)
    // - Wheel backward (e.deltaY > 0) REDUCES selection (moves toward index N-1, smaller inner cuts)
    if (autoDetectActive) {
      if (autoDetectStepRef.current === 'selected' && candidatesResRef.current) {
        const list = candidatesResRef.current.candidates;
        if (list.length > 0) {
          const stepIdx = e.deltaY < 0 ? -1 : 1;
          const nextIdx = Math.max(
            0,
            Math.min(list.length - 1, selectedLevelIdxRef.current + stepIdx)
          );
          if (nextIdx !== selectedLevelIdxRef.current) {
            selectedLevelIdxRef.current = nextIdx;
            selectionRef.current = list[nextIdx];
            drawOverlay();
            forceRender((n) => n + 1);
          }
        }
      }
      return;
    }

    if (!isFixedBoxMode() || !selectionRef.current) return;
    const factor = e.deltaY < 0 ? 1.04 : 0.96;
    const cur = selectionRef.current;
    const centerX = cur.x + cur.width / 2;
    const centerY = cur.y + cur.height / 2;

    let nw = Math.round(cur.width * factor);
    let nh = Math.round(cur.height * factor);

    if (payload.captureConfig.mode === 'standard') {
      const ratio =
        payload.captureConfig.orientation === 'portrait'
          ? PAPER_RATIOS[payload.captureConfig.standardPaper].ratioPortrait
          : 1 / PAPER_RATIOS[payload.captureConfig.standardPaper].ratioPortrait;
      nh = Math.max(80, Math.min(payload.physicalHeight, nh));
      nw = Math.round(nh * ratio);
      if (nw > payload.physicalWidth) {
        nw = payload.physicalWidth;
        nh = Math.round(nw / ratio);
      }
    } else {
      nw = Math.max(64, Math.min(payload.physicalWidth, nw));
      nh = Math.max(64, Math.min(payload.physicalHeight, nh));
    }

    const anchorX = positionPinnedLive ? centerX : cursorPhysRef.current.x;
    const anchorY = positionPinnedLive ? centerY : cursorPhysRef.current.y;
    const nx = Math.max(0, Math.min(payload.physicalWidth - nw, Math.round(anchorX - nw / 2)));
    const ny = Math.max(0, Math.min(payload.physicalHeight - nh, Math.round(anchorY - nh / 2)));
    selectionRef.current = { x: nx, y: ny, width: nw, height: nh };
    drawOverlay();
  };

  const handleMouseDown = (e: React.MouseEvent) => {
    if (e.button === 2) {
      if (autoDetectActive && autoDetectStepRef.current === 'selected') {
        setStepSync('await-first-click');
        selectionRef.current = null;
        candidatesResRef.current = null;
        drawOverlay();
        return;
      }
      void window.capturaApi.cancelOverlay();
      return;
    }

    if (e.button !== 0 || !payload) return;

    ensureThisMonitorActive();
    const pt = toPhysicalCoords(e.clientX, e.clientY);
    cursorPhysRef.current = pt;

    if (autoDetectActive) {
      if (autoDetectStepRef.current === 'await-first-click') {
        if (!prepBufRef.current && imgRef.current) {
          prepBufRef.current = createPreparedEdgeBuffer(imgRef.current, 2);
        }
        if (!prepBufRef.current) return;
        const res = detectPageCandidatesAtPoint(prepBufRef.current, pt.x, pt.y);
        candidatesResRef.current = res;
        selectedLevelIdxRef.current = res.defaultIndex;
        selectionRef.current = res.candidates[res.defaultIndex];
        setStepSync('selected');
        drawOverlay();
        return;
      } else if (selectionRef.current) {
        void confirmSelection(selectionRef.current);
        return;
      }
    }

    if (isFixedBoxMode() && selectionRef.current) {
      void confirmSelection(selectionRef.current);
      return;
    }

    dragStartRef.current = pt;
    selectionRef.current = { x: pt.x, y: pt.y, width: 1, height: 1 };
    drawOverlay();
  };

  const handleMouseUp = (e: React.MouseEvent) => {
    if (autoDetectActive) return;
    if (e.button !== 0 || !dragStartRef.current) return;
    dragStartRef.current = null;
    if (
      selectionRef.current &&
      selectionRef.current.width >= 10 &&
      selectionRef.current.height >= 10
    ) {
      void confirmSelection(selectionRef.current);
    }
  };

  const getBannerDescription = (): string => {
    if (!payload) return 'Preparando captura multi-monitor...';
    const hk = payload.captureConfig.hotkey.replace('CommandOrControl', 'Ctrl');

    if (!isActiveMonitor && !(autoDetectActive && autoDetectStep === 'selected')) {
      return `${payload.monitorLabel} • Mova o mouse até aqui para usar este monitor`;
    }
    if (autoDetectActive) {
      if (autoDetectStep === 'await-first-click') {
        return `${payload.monitorLabel} • 1º CLIQUE: Clique na página para contornar sua borda em verde • [Esc] Cancelar`;
      }
      return `CONTORNO SELECIONADO: Roda p/ frente expande, p/ trás reduz • 2º CLIQUE seleciona dimensão e trava posição (${hk}) • Botão direito refaz`;
    }
    if (payload.overlayPurpose === 'scroll-capture') {
      return `${payload.monitorLabel} • CAPTURA POR ROLAGEM: Selecione a área do texto/conteúdo • O app rolará sozinho até o fim ou até apertar [ESC]`;
    }
    if (payload.overlayPurpose === 'detect-drag') {
      return `${payload.monitorLabel} • MEDIR ÁREA: Arraste um retângulo para definir Largura × Altura • [Esc] Cancelar`;
    }
    if (payload.overlayPurpose === 'reposition-lock') {
      return `${payload.monitorLabel} • TRAVAR POSIÇÃO: Posicione o quadro e clique (Scroll ajusta escala, Setas 1px) • [Esc] Cancelar`;
    }
    if (payload.captureConfig.mode === 'standard') {
      return `${payload.monitorLabel} • PADRÃO (${payload.captureConfig.standardPaper}): Clique captura • [Espaço] Trava posição • Scroll escala • Setas 1px`;
    }
    if (payload.captureConfig.mode === 'custom') {
      return `${payload.monitorLabel} • FIXO (${selectionRef.current?.width ?? payload.captureConfig.customWidth}×${selectionRef.current?.height ?? payload.captureConfig.customHeight}px): Clique captura • [Espaço] Trava posição • Setas 1px`;
    }
    return `${payload.monitorLabel} • ÁREA LIVRE: Clique e arraste em qualquer monitor para capturar • Botão direito ou [Esc] Cancela`;
  };

  return (
    <div
      onMouseEnter={ensureThisMonitorActive}
      onWheel={handleWheel}
      style={{
        position: 'fixed',
        inset: 0,
        cursor: autoDetectActive && autoDetectStep === 'selected' ? 'pointer' : 'crosshair',
        userSelect: 'none',
        overflow: 'hidden',
        background: '#000',
      }}
      onContextMenu={(e) => {
        e.preventDefault();
        if (autoDetectActive && autoDetectStepRef.current === 'selected') {
          setStepSync('await-first-click');
          selectionRef.current = null;
          candidatesResRef.current = null;
          drawOverlay();
          return;
        }
        void window.capturaApi.cancelOverlay();
      }}
    >
      {payload && (
        <canvas
          ref={canvasRef}
          width={payload.physicalWidth}
          height={payload.physicalHeight}
          style={{ width: '100vw', height: '100vh', display: 'block' }}
          onMouseMove={handleMouseMove}
          onMouseDown={handleMouseDown}
          onMouseUp={handleMouseUp}
        />
      )}

      {/* Floating top instruction HUD */}
      <div
        onMouseDown={(e) => e.stopPropagation()}
        style={{
          position: 'fixed',
          top: 16,
          left: '50%',
          transform: 'translateX(-50%)',
          maxWidth: '96vw',
          background: isActiveMonitor
            ? 'rgba(15, 23, 42, 0.94)'
            : 'rgba(15, 23, 42, 0.72)',
          border:
            autoDetectActive && autoDetectStep === 'selected'
              ? '1.5px solid #22c55e'
              : isActiveMonitor
                ? '1px solid rgba(59, 130, 246, 0.55)'
                : '1px solid rgba(148, 163, 184, 0.25)',
          borderRadius: 999,
          padding: '7px 16px',
          color: isActiveMonitor ? '#f8fafc' : '#94a3b8',
          fontSize: 12,
          fontWeight: 600,
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          boxShadow: '0 10px 30px rgba(0,0,0,0.5)',
          zIndex: 50,
          pointerEvents: isActiveMonitor ? 'auto' : 'none',
        }}
      >
        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {getBannerDescription()}
        </span>

        {isActiveMonitor && isFixedBoxMode() && payload?.overlayPurpose === 'capture' && (
          <label
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              paddingLeft: 10,
              borderLeft: '1px solid rgba(148,163,184,0.3)',
              cursor: 'pointer',
              color: lockForNextSeries ? '#fbbf24' : '#93c5fd',
              whiteSpace: 'nowrap',
            }}
            title="Mantém esta posição X,Y travada para capturar as próximas páginas com 1 tecla"
          >
            <input
              type="checkbox"
              checked={lockForNextSeries}
              onChange={(e) => setLockForNextSeries(e.target.checked)}
            />
            Travar posição p/ série
          </label>
        )}

        {isActiveMonitor &&
          (payload?.overlayPurpose === 'detect-auto' ||
            payload?.overlayPurpose === 'detect-drag') && (
            <label
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                paddingLeft: 10,
                borderLeft: '1px solid rgba(148,163,184,0.3)',
                cursor: 'pointer',
                color: '#86efac',
                whiteSpace: 'nowrap',
              }}
              title="Se marcado, além de selecionar a dimensão e travar a posição, já captura a página no 2º clique"
            >
              <input
                type="checkbox"
                checked={alsoCaptureOnDetect}
                onChange={(e) => setAlsoCaptureOnDetect(e.target.checked)}
              />
              Já capturar imagem
            </label>
          )}
      </div>
    </div>
  );
};
