import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  CheckCheck,
  ChevronLeft,
  ChevronRight,
  X,
} from 'lucide-react';
import {
  AnnotationLayer,
  type AnnotationStyleConfig,
} from './AnnotationLayer';
import type {
  AnnotationItem,
  AnnotationToolType,
  CaptureItem,
  CropRect,
} from '../types';

interface ImageStageProps {
  item: CaptureItem | null;
  currentIndex: number;
  totalItems: number;
  onNavigatePrev: () => void;
  onNavigateNext: () => void;
  activeTool: AnnotationToolType;
  annotationStyle: AnnotationStyleConfig;
  selectedAnnotationId: string | null;
  onSelectAnnotation: (id: string | null) => void;
  onCommitAnnotations: (next: AnnotationItem[]) => void;
  zoomMode: 'fit' | number;
  onChangeZoom: (z: 'fit' | number) => void;
  compareMode: boolean;
  cropRect: CropRect;
  cropLockSize: boolean;
  onChangeCropRect: (next: CropRect) => void;
  onApplyCropSingle: () => void;
  onApplyCropAll: () => void;
  onCancelCrop: () => void;
  onComputedScaleChange?: (pct: number) => void;
}

function toLocalMediaUrl(filePath: string, versionKey: string | number): string {
  return `local-media://img?path=${encodeURIComponent(filePath)}&v=${versionKey}`;
}

export const ImageStage: React.FC<ImageStageProps> = ({
  item,
  currentIndex,
  totalItems,
  onNavigatePrev,
  onNavigateNext,
  activeTool,
  annotationStyle,
  selectedAnnotationId,
  onSelectAnnotation,
  onCommitAnnotations,
  zoomMode,
  onChangeZoom,
  compareMode,
  cropRect,
  cropLockSize,
  onChangeCropRect,
  onApplyCropSingle,
  onApplyCropAll,
  onCancelCrop,
  onComputedScaleChange,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [containerSize, setContainerSize] = useState({ w: 900, h: 600 });
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [splitPct, setSplitPct] = useState(50);

  const panDragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(
    null
  );
  const cropDragRef = useRef<{
    type: 'move' | 'nw' | 'ne' | 'sw' | 'se';
    startClientX: number;
    startClientY: number;
    origRect: CropRect;
  } | null>(null);
  const splitDraggingRef = useRef(false);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const obs = new ResizeObserver((entries) => {
      for (const entry of entries) {
        setContainerSize({
          w: Math.max(200, entry.contentRect.width),
          h: Math.max(200, entry.contentRect.height),
        });
      }
    });
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  useEffect(() => {
    setPan({ x: 0, y: 0 });
  }, [item?.id, zoomMode]);

  const displayScale = useMemo(() => {
    if (!item) return 1;
    if (zoomMode === 'fit') {
      const pad = 64;
      const availW = Math.max(120, containerSize.w - pad);
      const availH = Math.max(120, containerSize.h - pad);
      return Math.min(1.5, availW / item.width, availH / item.height);
    }
    return zoomMode / 100;
  }, [item, zoomMode, containerSize]);

  useEffect(() => {
    onComputedScaleChange?.(Math.round(displayScale * 100));
  }, [displayScale, onComputedScaleChange]);

  const handleWheel = (e: React.WheelEvent) => {
    if (!item) return;
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      const curPct = Math.round(displayScale * 100);
      const delta = e.deltaY < 0 ? 15 : -15;
      const next = Math.max(15, Math.min(400, curPct + delta));
      onChangeZoom(next);
    } else if (zoomMode !== 'fit') {
      setPan((p) => ({ x: p.x - e.deltaX, y: p.y - e.deltaY }));
    }
  };

  const startStagePan = (e: React.MouseEvent) => {
    if (activeTool !== 'move' || e.button !== 0) return;
    panDragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origX: pan.x,
      origY: pan.y,
    };
  };

  const handleGlobalMouseMove = useCallback(
    (e: MouseEvent) => {
      if (panDragRef.current) {
        const dx = e.clientX - panDragRef.current.startX;
        const dy = e.clientY - panDragRef.current.startY;
        setPan({ x: panDragRef.current.origX + dx, y: panDragRef.current.origY + dy });
        return;
      }

      if (cropDragRef.current && item) {
        const { type, startClientX, startClientY, origRect } = cropDragRef.current;
        const dxImg = Math.round((e.clientX - startClientX) / displayScale);
        const dyImg = Math.round((e.clientY - startClientY) / displayScale);

        if (type === 'move') {
          const nx = Math.max(0, Math.min(item.width - origRect.width, origRect.x + dxImg));
          const ny = Math.max(0, Math.min(item.height - origRect.height, origRect.y + dyImg));
          onChangeCropRect({ ...origRect, x: nx, y: ny });
          return;
        }

        if (!cropLockSize) {
          let { x, y, width, height } = origRect;
          if (type.includes('e')) {
            width = Math.max(16, Math.min(item.width - x, origRect.width + dxImg));
          }
          if (type.includes('s')) {
            height = Math.max(16, Math.min(item.height - y, origRect.height + dyImg));
          }
          if (type.includes('w')) {
            const newX = Math.max(0, Math.min(origRect.x + origRect.width - 16, origRect.x + dxImg));
            width = origRect.width + (origRect.x - newX);
            x = newX;
          }
          if (type.includes('n')) {
            const newY = Math.max(0, Math.min(origRect.y + origRect.height - 16, origRect.y + dyImg));
            height = origRect.height + (origRect.y - newY);
            y = newY;
          }
          onChangeCropRect({ x, y, width, height });
        }
      }
    },
    [item, displayScale, cropLockSize, onChangeCropRect]
  );

  const handleGlobalMouseUp = useCallback(() => {
    panDragRef.current = null;
    cropDragRef.current = null;
    splitDraggingRef.current = false;
  }, []);

  useEffect(() => {
    window.addEventListener('mousemove', handleGlobalMouseMove);
    window.addEventListener('mouseup', handleGlobalMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleGlobalMouseMove);
      window.removeEventListener('mouseup', handleGlobalMouseUp);
    };
  }, [handleGlobalMouseMove, handleGlobalMouseUp]);

  // When tray is empty, stay on the clean quiet editor canvas (never bounce back to the startup welcome screen!)
  if (!item) {
    return (
      <div
        ref={containerRef}
        style={{
          flex: 1,
          background: 'var(--bg-stage)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      />
    );
  }

  const dispW = Math.max(40, Math.round(item.width * displayScale));
  const dispH = Math.max(40, Math.round(item.height * displayScale));
  // Display cleanPath underneath the interactive SVG AnnotationLayer so annotations remain live-editable without double-drawing!
  const unannotatedSource = item.cleanPath || item.upscaledPath || item.basePath || item.activePath;
  const versionTag = `${item.width}x${item.height}_${item.history.length}_${item.upscaledPath ? 'up' : 'base'}`;
  const cleanDisplayUrl = toLocalMediaUrl(unannotatedSource, versionTag);
  const baseUrl = toLocalMediaUrl(item.basePath, `base_${item.history.length}`);
  const canCompare = Boolean(item.upscaledPath && item.upscaledPath !== item.basePath);
  const showSplit = compareMode && canCompare;

  const cX = Math.max(0, Math.min(item.width - 4, cropRect.x)) * displayScale;
  const cY = Math.max(0, Math.min(item.height - 4, cropRect.y)) * displayScale;
  const cW = Math.max(8, Math.min(item.width - cropRect.x, cropRect.width)) * displayScale;
  const cH = Math.max(8, Math.min(item.height - cropRect.y, cropRect.height)) * displayScale;

  const hasPrev = currentIndex > 0;
  const hasNext = currentIndex >= 0 && currentIndex < totalItems - 1;

  return (
    <div
      ref={containerRef}
      onWheel={handleWheel}
      onMouseDown={startStagePan}
      onMouseMove={(e) => {
        if (splitDraggingRef.current) {
          const box = e.currentTarget.querySelector('.stage-image-frame')?.getBoundingClientRect();
          if (box && box.width > 0) {
            const pct = ((e.clientX - box.left) / box.width) * 100;
            setSplitPct(Math.max(2, Math.min(98, pct)));
          }
        }
      }}
      style={{
        flex: 1,
        position: 'relative',
        background: 'var(--bg-stage)',
        overflow: 'hidden',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        cursor: activeTool === 'move' ? 'grab' : 'default',
      }}
    >
      {/* ==================== FEATURE B: LEFT & RIGHT PAGE NAVIGATION ARROWS ==================== */}
      {totalItems > 1 && (
        <>
          <button
            type="button"
            disabled={!hasPrev}
            onMouseDown={(e) => e.stopPropagation()}
            onClick={onNavigatePrev}
            title={
              hasPrev
                ? `Página anterior (${currentIndex} de ${totalItems}) — Seta ←`
                : 'Primeira página'
            }
            className="stage-nav-arrow"
            style={{
              left: 22,
            }}
          >
            <ChevronLeft size={26} />
          </button>

          <button
            type="button"
            disabled={!hasNext}
            onMouseDown={(e) => e.stopPropagation()}
            onClick={onNavigateNext}
            title={
              hasNext
                ? `Próxima página (${currentIndex + 2} de ${totalItems}) — Seta →`
                : 'Última página'
            }
            className="stage-nav-arrow"
            style={{
              right: 22,
            }}
          >
            <ChevronRight size={26} />
          </button>
        </>
      )}

      <div
        className="stage-image-frame"
        style={{
          position: 'relative',
          width: dispW,
          height: dispH,
          transform: `translate(${pan.x}px, ${pan.y}px)`,
          boxShadow: '0 16px 48px rgba(0, 0, 0, 0.45)',
          background: '#ffffff',
          flexShrink: 0,
        }}
      >
        {/* Underlying Clean Image */}
        <img
          src={cleanDisplayUrl}
          alt={item.name}
          draggable={false}
          style={{
            width: '100%',
            height: '100%',
            display: 'block',
            objectFit: 'fill',
          }}
        />

        {/* Snagit-style Interactive Annotations Layer (Arrows, Text, Shapes/Highlights, Stamps) */}
        <AnnotationLayer
          annotations={item.annotations || []}
          dispW={dispW}
          dispH={dispH}
          activeTool={activeTool}
          styleConfig={annotationStyle}
          selectedAnnId={selectedAnnotationId}
          onSelectAnn={onSelectAnnotation}
          onCommitAnnotations={onCommitAnnotations}
        />

        {/* Outer canvas handles when in Move mode */}
        {activeTool === 'move' && !showSplit && (
          <>
            {[
              { top: -4, left: -4 },
              { top: -4, left: 'calc(50% - 4px)' },
              { top: -4, right: -4 },
              { top: 'calc(50% - 4px)', left: -4 },
              { top: 'calc(50% - 4px)', right: -4 },
              { bottom: -4, left: -4 },
              { bottom: -4, left: 'calc(50% - 4px)' },
              { bottom: -4, right: -4 },
            ].map((pos, idx) => (
              <div
                key={idx}
                style={{
                  position: 'absolute',
                  width: 8,
                  height: 8,
                  background: '#ffffff',
                  border: '1px solid #334155',
                  pointerEvents: 'none',
                  zIndex: 22,
                  ...pos,
                }}
              />
            ))}
          </>
        )}

        {/* Before / After Split Slider Comparison */}
        {showSplit && (
          <>
            <div
              style={{
                position: 'absolute',
                inset: 0,
                clipPath: `inset(0 ${100 - splitPct}% 0 0)`,
                pointerEvents: 'none',
                zIndex: 23,
              }}
            >
              <img
                src={baseUrl}
                alt="Antes"
                draggable={false}
                style={{
                  width: '100%',
                  height: '100%',
                  display: 'block',
                  objectFit: 'fill',
                }}
              />
            </div>

            <div
              onMouseDown={(e) => {
                e.stopPropagation();
                splitDraggingRef.current = true;
              }}
              style={{
                position: 'absolute',
                top: 0,
                bottom: 0,
                left: `${splitPct}%`,
                width: 3,
                transform: 'translateX(-50%)',
                background: 'var(--accent)',
                cursor: 'ew-resize',
                zIndex: 28,
                boxShadow: '0 0 10px rgba(0,0,0,0.5)',
              }}
            >
              <div
                style={{
                  position: 'absolute',
                  top: '50%',
                  left: '50%',
                  transform: 'translate(-50%, -50%)',
                  width: 30,
                  height: 30,
                  borderRadius: '50%',
                  background: 'var(--accent)',
                  color: '#fff',
                  border: '2px solid #fff',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: 12,
                  fontWeight: 800,
                  boxShadow: '0 4px 14px rgba(0,0,0,0.4)',
                }}
              >
                ⇔
              </div>
            </div>

            <div
              style={{
                position: 'absolute',
                top: 10,
                left: 10,
                background: 'rgba(15, 23, 42, 0.85)',
                color: '#f8fafc',
                padding: '4px 9px',
                borderRadius: 6,
                fontSize: 11,
                fontWeight: 700,
                pointerEvents: 'none',
                zIndex: 26,
              }}
            >
              ANTES ({item.baseWidth}×{item.baseHeight})
            </div>
            <div
              style={{
                position: 'absolute',
                top: 10,
                right: 10,
                background: 'var(--accent)',
                color: '#fff',
                padding: '4px 9px',
                borderRadius: 6,
                fontSize: 11,
                fontWeight: 700,
                pointerEvents: 'none',
                zIndex: 26,
              }}
            >
              DEPOIS {item.upscaleInfo?.scale}x ({item.width}×{item.height})
            </div>
          </>
        )}

        {/* Interactive Movable Crop Frame */}
        {activeTool === 'crop' && (
          <>
            <div
              onMouseDown={(e) => {
                e.stopPropagation();
                cropDragRef.current = {
                  type: 'move',
                  startClientX: e.clientX,
                  startClientY: e.clientY,
                  origRect: { ...cropRect },
                };
              }}
              style={{
                position: 'absolute',
                left: cX,
                top: cY,
                width: cW,
                height: cH,
                boxShadow: '0 0 0 9999px rgba(0, 0, 0, 0.58)',
                border: '2px solid var(--accent)',
                cursor: 'move',
                zIndex: 30,
              }}
            >
              <div
                style={{
                  position: 'absolute',
                  inset: 0,
                  backgroundImage:
                    'linear-gradient(to right, rgba(255,255,255,0.28) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.28) 1px, transparent 1px)',
                  backgroundSize: '33.333% 33.333%',
                  pointerEvents: 'none',
                }}
              />

              <div
                style={{
                  position: 'absolute',
                  top: cY > 32 ? -28 : 6,
                  left: 0,
                  background: 'rgba(15, 23, 42, 0.92)',
                  color: '#fff',
                  padding: '3px 8px',
                  borderRadius: 5,
                  fontSize: 11,
                  fontWeight: 700,
                  whiteSpace: 'nowrap',
                  pointerEvents: 'none',
                }}
              >
                {cropRect.width} × {cropRect.height} px (X:{cropRect.x}, Y:{cropRect.y})
              </div>

              {!cropLockSize &&
                (['nw', 'ne', 'sw', 'se'] as const).map((dir) => {
                  const posStyle: React.CSSProperties = {
                    position: 'absolute',
                    width: 11,
                    height: 11,
                    background: '#ffffff',
                    border: '2px solid var(--accent)',
                    borderRadius: 2,
                    ...(dir.includes('n') ? { top: -6 } : { bottom: -6 }),
                    ...(dir.includes('w') ? { left: -6 } : { right: -6 }),
                    cursor: `${dir}-resize`,
                  };
                  return (
                    <div
                      key={dir}
                      style={posStyle}
                      onMouseDown={(e) => {
                        e.stopPropagation();
                        cropDragRef.current = {
                          type: dir,
                          startClientX: e.clientX,
                          startClientY: e.clientY,
                          origRect: { ...cropRect },
                        };
                      }}
                    />
                  );
                })}
            </div>

            <div
              onMouseDown={(e) => e.stopPropagation()}
              style={{
                position: 'absolute',
                left: Math.max(8, Math.min(dispW - 290, cX)),
                top: cY + cH + 10 < dispH - 42 ? cY + cH + 10 : Math.max(8, cY - 42),
                zIndex: 40,
                display: 'flex',
                gap: 6,
                background: 'rgba(15, 23, 42, 0.94)',
                padding: 5,
                borderRadius: 8,
                border: '1px solid rgba(148,163,184,0.35)',
                boxShadow: '0 8px 22px rgba(0,0,0,0.45)',
              }}
            >
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={onApplyCropSingle}
                title="Recortar página atual"
              >
                <Check size={13} /> Aplicar nesta
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={onApplyCropAll}
                title="Aplicar este mesmo recorte em todas as páginas da bandeja"
              >
                <CheckCheck size={13} /> Em todas
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                style={{ color: '#cbd5e1' }}
                onClick={onCancelCrop}
              >
                <X size={13} />
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
