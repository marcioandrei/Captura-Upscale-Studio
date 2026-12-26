import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Trash2 } from 'lucide-react';
import type {
  AnnotationItem,
  AnnotationShapeKind,
  AnnotationToolType,
} from '../types';

export interface AnnotationStyleConfig {
  color: string;
  strokeWidth: number; // normalized per-1000 of minDim (e.g. 4..14)
  fontSizePct: number; // % of image height (e.g. 2.6)
  textHasBg: boolean;
  shapeKind: AnnotationShapeKind;
  stampMode: 'number' | string; // 'number' auto-increments 1,2,3..., or literal '✓','✗','★','!','?','❤'
  stampSizePct: number;
}

interface AnnotationLayerProps {
  annotations: AnnotationItem[];
  dispW: number;
  dispH: number;
  activeTool: AnnotationToolType;
  styleConfig: AnnotationStyleConfig;
  selectedAnnId: string | null;
  onSelectAnn: (id: string | null) => void;
  onCommitAnnotations: (next: AnnotationItem[]) => void;
}

export const AnnotationLayer: React.FC<AnnotationLayerProps> = ({
  annotations,
  dispW,
  dispH,
  activeTool,
  styleConfig,
  selectedAnnId,
  onSelectAnn,
  onCommitAnnotations,
}) => {
  const [liveList, setLiveList] = useState<AnnotationItem[]>(annotations);
  const [editingTextId, setEditingTextId] = useState<string | null>(null);
  const [draftText, setDraftText] = useState('');

  const dragRef = useRef<{
    mode:
      | 'create-arrow'
      | 'create-shape'
      | 'move-item'
      | 'arrow-p1'
      | 'arrow-p2'
      | 'shape-se';
    annId: string;
    startClientX: number;
    startClientY: number;
    initialList: AnnotationItem[];
    moved: boolean;
  } | null>(null);

  useEffect(() => {
    if (!dragRef.current) {
      setLiveList(annotations);
    }
  }, [annotations]);

  const toNorm = (clientX: number, clientY: number, containerEl: Element) => {
    const r = containerEl.getBoundingClientRect();
    return {
      nx: Math.max(0, Math.min(1, (clientX - r.left) / Math.max(1, r.width))),
      ny: Math.max(0, Math.min(1, (clientY - r.top) / Math.max(1, r.height))),
    };
  };

  const getNextStampNumber = (list: AnnotationItem[]): string => {
    let maxNum = 0;
    for (const a of list) {
      if (a.type === 'stamp' && /^\d+$/.test(a.label)) {
        maxNum = Math.max(maxNum, Number(a.label));
      }
    }
    return String(maxNum + 1);
  };

  const finishTextEdit = useCallback(
    (commitId: string, value: string) => {
      setEditingTextId(null);
      const trimmed = value.trim();
      const next = liveList
        .map((a) => {
          if (a.id !== commitId) return a;
          if (a.type === 'text') return { ...a, text: trimmed };
          if (a.type === 'shape' && a.shapeKind === 'callout') {
            return { ...a, text: trimmed || 'Nota' };
          }
          return a;
        })
        .filter((a) => !(a.type === 'text' && !a.text));
      setLiveList(next);
      onCommitAnnotations(next);
    },
    [liveList, onCommitAnnotations]
  );

  const handleGlobalMove = useCallback(
    (e: MouseEvent) => {
      const dr = dragRef.current;
      if (!dr) return;

      const dx = (e.clientX - dr.startClientX) / Math.max(1, dispW);
      const dy = (e.clientY - dr.startClientY) / Math.max(1, dispH);
      if (Math.abs(e.clientX - dr.startClientX) > 2 || Math.abs(e.clientY - dr.startClientY) > 2) {
        dr.moved = true;
      }

      const next = dr.initialList.map((a) => {
        if (a.id !== dr.annId) return a;

        if (dr.mode === 'create-arrow' && a.type === 'arrow') {
          return {
            ...a,
            x2: Math.max(0, Math.min(1, a.x1 + dx)),
            y2: Math.max(0, Math.min(1, a.y1 + dy)),
          };
        }
        if (dr.mode === 'arrow-p1' && a.type === 'arrow') {
          return {
            ...a,
            x1: Math.max(0, Math.min(1, a.x1 + dx)),
            y1: Math.max(0, Math.min(1, a.y1 + dy)),
          };
        }
        if (dr.mode === 'arrow-p2' && a.type === 'arrow') {
          return {
            ...a,
            x2: Math.max(0, Math.min(1, a.x2 + dx)),
            y2: Math.max(0, Math.min(1, a.y2 + dy)),
          };
        }
        if (dr.mode === 'create-shape' && a.type === 'shape') {
          const x0 = a.x;
          const y0 = a.y;
          const x1 = Math.max(0, Math.min(1, x0 + dx));
          const y1 = Math.max(0, Math.min(1, y0 + dy));
          return {
            ...a,
            x: Math.min(x0, x1),
            y: Math.min(y0, y1),
            w: Math.max(0.01, Math.abs(x1 - x0)),
            h: Math.max(0.01, Math.abs(y1 - y0)),
          };
        }
        if (dr.mode === 'shape-se' && a.type === 'shape') {
          return {
            ...a,
            w: Math.max(0.02, Math.min(1 - a.x, a.w + dx)),
            h: Math.max(0.02, Math.min(1 - a.y, a.h + dy)),
          };
        }
        if (dr.mode === 'move-item') {
          if (a.type === 'arrow') {
            return {
              ...a,
              x1: Math.max(0, Math.min(1, a.x1 + dx)),
              y1: Math.max(0, Math.min(1, a.y1 + dy)),
              x2: Math.max(0, Math.min(1, a.x2 + dx)),
              y2: Math.max(0, Math.min(1, a.y2 + dy)),
            };
          }
          if (a.type === 'shape') {
            return {
              ...a,
              x: Math.max(0, Math.min(1 - a.w, a.x + dx)),
              y: Math.max(0, Math.min(1 - a.h, a.y + dy)),
            };
          }
          return {
            ...a,
            x: Math.max(0, Math.min(0.96, a.x + dx)),
            y: Math.max(0, Math.min(0.96, a.y + dy)),
          };
        }
        return a;
      });

      setLiveList(next);
    },
    [dispW, dispH]
  );

  const handleGlobalUp = useCallback(() => {
    const dr = dragRef.current;
    if (!dr) return;
    dragRef.current = null;

    setLiveList((cur) => {
      // Remove tiny accidental 1px clicks when drawing arrows or shapes
      const cleaned = cur.filter((a) => {
        if (a.id !== dr.annId) return true;
        if (dr.mode === 'create-arrow' && a.type === 'arrow') {
          const dist = Math.hypot((a.x2 - a.x1) * dispW, (a.y2 - a.y1) * dispH);
          return dist >= 10;
        }
        if (dr.mode === 'create-shape' && a.type === 'shape') {
          return a.w * dispW >= 10 && a.h * dispH >= 8;
        }
        return true;
      });

      // Auto-open text prompt if a new callout balloon was just drawn
      const created = cleaned.find((a) => a.id === dr.annId);
      if (
        dr.mode === 'create-shape' &&
        created &&
        created.type === 'shape' &&
        created.shapeKind === 'callout'
      ) {
        setEditingTextId(created.id);
        setDraftText(created.text || 'Nota');
      }

      if (dr.moved || dr.mode.startsWith('create-')) {
        onCommitAnnotations(cleaned);
      }
      return cleaned;
    });
  }, [dispW, dispH, onCommitAnnotations]);

  useEffect(() => {
    window.addEventListener('mousemove', handleGlobalMove);
    window.addEventListener('mouseup', handleGlobalUp);
    return () => {
      window.removeEventListener('mousemove', handleGlobalMove);
      window.removeEventListener('mouseup', handleGlobalUp);
    };
  }, [handleGlobalMove, handleGlobalUp]);

  // Delete selected annotation with Delete / Backspace when not typing text
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!selectedAnnId || editingTextId) return;
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;

      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        e.stopPropagation();
        const next = liveList.filter((a) => a.id !== selectedAnnId);
        setLiveList(next);
        onSelectAnn(null);
        onCommitAnnotations(next);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [selectedAnnId, editingTextId, liveList, onSelectAnn, onCommitAnnotations]);

  const isDrawingTool =
    activeTool === 'arrow' ||
    activeTool === 'text' ||
    activeTool === 'shape' ||
    activeTool === 'stamp';

  const handleSurfaceMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    if (editingTextId) {
      finishTextEdit(editingTextId, draftText);
      return;
    }

    if (!isDrawingTool) {
      onSelectAnn(null);
      return;
    }

    e.stopPropagation();
    const { nx, ny } = toNorm(e.clientX, e.clientY, e.currentTarget);
    const id = `ann_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

    if (activeTool === 'arrow') {
      const newArrow: AnnotationItem = {
        id,
        type: 'arrow',
        color: styleConfig.color,
        strokeWidth: styleConfig.strokeWidth,
        x1: nx,
        y1: ny,
        x2: nx,
        y2: ny,
      };
      const next = [...liveList, newArrow];
      setLiveList(next);
      onSelectAnn(id);
      dragRef.current = {
        mode: 'create-arrow',
        annId: id,
        startClientX: e.clientX,
        startClientY: e.clientY,
        initialList: next,
        moved: false,
      };
    } else if (activeTool === 'shape') {
      const newShape: AnnotationItem = {
        id,
        type: 'shape',
        shapeKind: styleConfig.shapeKind,
        color: styleConfig.color,
        strokeWidth: styleConfig.strokeWidth,
        x: nx,
        y: ny,
        w: 0.005,
        h: 0.005,
        text: styleConfig.shapeKind === 'callout' ? 'Nota' : undefined,
      };
      const next = [...liveList, newShape];
      setLiveList(next);
      onSelectAnn(id);
      dragRef.current = {
        mode: 'create-shape',
        annId: id,
        startClientX: e.clientX,
        startClientY: e.clientY,
        initialList: next,
        moved: false,
      };
    } else if (activeTool === 'text') {
      const newText: AnnotationItem = {
        id,
        type: 'text',
        color: styleConfig.color,
        x: Math.min(0.88, nx),
        y: Math.min(0.92, ny),
        text: 'Texto',
        fontSizePct: styleConfig.fontSizePct,
        hasBg: styleConfig.textHasBg,
        bgColor: '#0f172a',
      };
      const next = [...liveList, newText];
      setLiveList(next);
      onSelectAnn(id);
      setEditingTextId(id);
      setDraftText('Texto');
    } else if (activeTool === 'stamp') {
      const label =
        styleConfig.stampMode === 'number'
          ? getNextStampNumber(liveList)
          : styleConfig.stampMode;
      const newStamp: AnnotationItem = {
        id,
        type: 'stamp',
        color: styleConfig.color,
        x: nx,
        y: ny,
        label,
        sizePct: styleConfig.stampSizePct,
      };
      const next = [...liveList, newStamp];
      setLiveList(next);
      onSelectAnn(id);
      onCommitAnnotations(next);
    }
  };

  const minDim = Math.min(dispW, dispH);
  const selectedItem = liveList.find((a) => a.id === selectedAnnId) || null;

  return (
    <div
      onMouseDown={handleSurfaceMouseDown}
      style={{
        position: 'absolute',
        inset: 0,
        zIndex: 20,
        cursor: isDrawingTool ? 'crosshair' : 'inherit',
        pointerEvents: activeTool === 'crop' ? 'none' : 'auto',
      }}
    >
      <svg
        width={dispW}
        height={dispH}
        viewBox={`0 0 ${dispW} ${dispH}`}
        style={{ width: '100%', height: '100%', display: 'block', overflow: 'visible' }}
      >
        {liveList.map((ann) => {
          const isSel = ann.id === selectedAnnId;

          if (ann.type === 'arrow') {
            const x1 = ann.x1 * dispW;
            const y1 = ann.y1 * dispH;
            const x2 = ann.x2 * dispW;
            const y2 = ann.y2 * dispH;
            const sw = Math.max(2, (ann.strokeWidth / 1000) * minDim);
            const angle = Math.atan2(y2 - y1, x2 - x1);
            const headLen = Math.max(12, sw * 3.8);
            const headAng = Math.PI / 6.2;
            const hx1 = x2 - headLen * Math.cos(angle - headAng);
            const hy1 = y2 - headLen * Math.sin(angle - headAng);
            const hx2 = x2 - headLen * Math.cos(angle + headAng);
            const hy2 = y2 - headLen * Math.sin(angle + headAng);
            const lineEndX = x2 - headLen * 0.65 * Math.cos(angle);
            const lineEndY = y2 - headLen * Math.sin(angle);

            return (
              <g
                key={ann.id}
                style={{ cursor: 'move' }}
                onMouseDown={(e) => {
                  e.stopPropagation();
                  onSelectAnn(ann.id);
                  dragRef.current = {
                    mode: 'move-item',
                    annId: ann.id,
                    startClientX: e.clientX,
                    startClientY: e.clientY,
                    initialList: liveList,
                    moved: false,
                  };
                }}
              >
                {/* Wide transparent hit area for easy clicking */}
                <line
                  x1={x1}
                  y1={y1}
                  x2={x2}
                  y2={y2}
                  stroke="transparent"
                  strokeWidth={Math.max(16, sw + 10)}
                />
                <line
                  x1={x1}
                  y1={y1}
                  x2={lineEndX}
                  y2={y2 - headLen * 0.65 * Math.sin(angle)}
                  stroke={ann.color}
                  strokeWidth={sw}
                  strokeLinecap="round"
                />
                <polygon
                  points={`${x2},${y2} ${hx1},${hy1} ${hx2},${hy2}`}
                  fill={ann.color}
                />
                {isSel && (
                  <>
                    <circle
                      cx={x1}
                      cy={y1}
                      r={6}
                      fill="#ffffff"
                      stroke="#2563eb"
                      strokeWidth={2}
                      style={{ cursor: 'pointer' }}
                      onMouseDown={(e) => {
                        e.stopPropagation();
                        dragRef.current = {
                          mode: 'arrow-p1',
                          annId: ann.id,
                          startClientX: e.clientX,
                          startClientY: e.clientY,
                          initialList: liveList,
                          moved: false,
                        };
                      }}
                    />
                    <circle
                      cx={x2}
                      cy={y2}
                      r={6}
                      fill="#ffffff"
                      stroke="#2563eb"
                      strokeWidth={2}
                      style={{ cursor: 'pointer' }}
                      onMouseDown={(e) => {
                        e.stopPropagation();
                        dragRef.current = {
                          mode: 'arrow-p2',
                          annId: ann.id,
                          startClientX: e.clientX,
                          startClientY: e.clientY,
                          initialList: liveList,
                          moved: false,
                        };
                      }}
                    />
                  </>
                )}
              </g>
            );
          }

          if (ann.type === 'shape') {
            const x = ann.x * dispW;
            const y = ann.y * dispH;
            const w = Math.max(4, ann.w * dispW);
            const h = Math.max(4, ann.h * dispH);
            const sw = Math.max(2, (ann.strokeWidth / 1000) * minDim);
            const fontSize = Math.max(11, Math.round(dispH * 0.022));

            return (
              <g
                key={ann.id}
                style={{ cursor: 'move' }}
                onMouseDown={(e) => {
                  e.stopPropagation();
                  onSelectAnn(ann.id);
                  dragRef.current = {
                    mode: 'move-item',
                    annId: ann.id,
                    startClientX: e.clientX,
                    startClientY: e.clientY,
                    initialList: liveList,
                    moved: false,
                  };
                }}
                onDoubleClick={(e) => {
                  if (ann.shapeKind === 'callout') {
                    e.stopPropagation();
                    setEditingTextId(ann.id);
                    setDraftText(ann.text || 'Nota');
                  }
                }}
              >
                {ann.shapeKind === 'highlight' && (
                  <rect
                    x={x}
                    y={y}
                    width={w}
                    height={h}
                    rx={4}
                    fill={ann.color}
                    fillOpacity={0.36}
                  />
                )}
                {ann.shapeKind === 'rect' && (
                  <rect
                    x={x}
                    y={y}
                    width={w}
                    height={h}
                    rx={6}
                    fill="transparent"
                    stroke={ann.color}
                    strokeWidth={sw}
                  />
                )}
                {ann.shapeKind === 'ellipse' && (
                  <ellipse
                    cx={x + w / 2}
                    cy={y + h / 2}
                    rx={w / 2}
                    ry={h / 2}
                    fill="transparent"
                    stroke={ann.color}
                    strokeWidth={sw}
                  />
                )}
                {ann.shapeKind === 'callout' && (
                  <>
                    <polygon
                      points={`${x + Math.min(w * 0.25, 24)},${y + h - 2} ${Math.max(0, x - 14)},${y + h + 20} ${x + Math.min(w * 0.45, 42)},${y + h - 2}`}
                      fill={ann.color}
                    />
                    <rect x={x} y={y} width={w} height={h} rx={10} fill={ann.color} />
                    {editingTextId !== ann.id &&
                      (ann.text || 'Nota').split('\n').map((ln, idx) => (
                        <text
                          key={idx}
                          x={x + 10}
                          y={y + fontSize * 1.25 + idx * fontSize * 1.25}
                          fill="#ffffff"
                          fontWeight="bold"
                          fontSize={fontSize}
                          fontFamily="Segoe UI, Arial, sans-serif"
                        >
                          {ln}
                        </text>
                      ))}
                  </>
                )}
                {isSel && (
                  <>
                    <rect
                      x={x - 2}
                      y={y - 2}
                      width={w + 4}
                      height={h + 4}
                      fill="none"
                      stroke="#3b82f6"
                      strokeDasharray="4 3"
                      strokeWidth={1.5}
                    />
                    <rect
                      x={x + w - 6}
                      y={y + h - 6}
                      width={11}
                      height={11}
                      fill="#ffffff"
                      stroke="#2563eb"
                      strokeWidth={2}
                      style={{ cursor: 'nwse-resize' }}
                      onMouseDown={(e) => {
                        e.stopPropagation();
                        dragRef.current = {
                          mode: 'shape-se',
                          annId: ann.id,
                          startClientX: e.clientX,
                          startClientY: e.clientY,
                          initialList: liveList,
                          moved: false,
                        };
                      }}
                    />
                  </>
                )}
              </g>
            );
          }

          if (ann.type === 'text' && editingTextId !== ann.id) {
            const x = ann.x * dispW;
            const y = ann.y * dispH;
            const fontSize = Math.max(12, Math.round((ann.fontSizePct / 100) * dispH));
            const lines = (ann.text || '').split('\n');
            const maxChars = Math.max(1, ...lines.map((l) => l.length));
            const padX = Math.round(fontSize * 0.48);
            const padY = Math.round(fontSize * 0.35);
            const boxW = Math.round(maxChars * fontSize * 0.6 + padX * 2);
            const boxH = Math.round(lines.length * fontSize * 1.26 + padY * 2);

            return (
              <g
                key={ann.id}
                style={{ cursor: 'move' }}
                onMouseDown={(e) => {
                  e.stopPropagation();
                  onSelectAnn(ann.id);
                  dragRef.current = {
                    mode: 'move-item',
                    annId: ann.id,
                    startClientX: e.clientX,
                    startClientY: e.clientY,
                    initialList: liveList,
                    moved: false,
                  };
                }}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  setEditingTextId(ann.id);
                  setDraftText(ann.text);
                }}
              >
                {ann.hasBg ? (
                  <rect
                    x={x}
                    y={y}
                    width={boxW}
                    height={boxH}
                    rx={7}
                    fill={ann.bgColor || '#0f172a'}
                    fillOpacity={0.88}
                    stroke={ann.color}
                    strokeWidth={2}
                  />
                ) : (
                  <rect x={x} y={y} width={boxW} height={boxH} fill="transparent" />
                )}
                {lines.map((ln, idx) => (
                  <text
                    key={idx}
                    x={x + padX}
                    y={y + padY + fontSize * 0.92 + idx * fontSize * 1.26}
                    fill={ann.color}
                    fontWeight="bold"
                    fontSize={fontSize}
                    fontFamily="Segoe UI, Arial, sans-serif"
                  >
                    {ln}
                  </text>
                ))}
                {isSel && (
                  <rect
                    x={x - 3}
                    y={y - 3}
                    width={boxW + 6}
                    height={boxH + 6}
                    fill="none"
                    stroke="#3b82f6"
                    strokeDasharray="4 3"
                    strokeWidth={1.5}
                  />
                )}
              </g>
            );
          }

          if (ann.type === 'stamp') {
            const cx = ann.x * dispW;
            const cy = ann.y * dispH;
            const r = Math.max(12, Math.round(((ann.sizePct / 100) * dispH) / 2));
            const fontSize = Math.round(r * 1.18);
            const sw = Math.max(2, Math.round(r * 0.14));

            return (
              <g
                key={ann.id}
                style={{ cursor: 'move' }}
                onMouseDown={(e) => {
                  e.stopPropagation();
                  onSelectAnn(ann.id);
                  dragRef.current = {
                    mode: 'move-item',
                    annId: ann.id,
                    startClientX: e.clientX,
                    startClientY: e.clientY,
                    initialList: liveList,
                    moved: false,
                  };
                }}
              >
                <circle
                  cx={cx}
                  cy={cy}
                  r={r}
                  fill={ann.color}
                  stroke="#ffffff"
                  strokeWidth={sw}
                />
                <text
                  x={cx}
                  y={cy + fontSize * 0.36}
                  textAnchor="middle"
                  fill="#ffffff"
                  fontWeight="bold"
                  fontSize={fontSize}
                  fontFamily="Segoe UI, Arial, sans-serif"
                >
                  {ann.label}
                </text>
                {isSel && (
                  <circle
                    cx={cx}
                    cy={cy}
                    r={r + 4}
                    fill="none"
                    stroke="#3b82f6"
                    strokeDasharray="4 3"
                    strokeWidth={1.5}
                  />
                )}
              </g>
            );
          }

          return null;
        })}
      </svg>

      {/* Inline Text Editor for Text or Callout */}
      {editingTextId &&
        (() => {
          const target = liveList.find((a) => a.id === editingTextId);
          if (!target || (target.type !== 'text' && target.type !== 'shape')) return null;
          const left = target.x * dispW;
          const top = target.y * dispH;

          return (
            <textarea
              autoFocus
              value={draftText}
              onChange={(e) => setDraftText(e.target.value)}
              onMouseDown={(e) => e.stopPropagation()}
              onBlur={() => finishTextEdit(editingTextId, draftText)}
              onKeyDown={(e) => {
                if (e.key === 'Escape' || (e.key === 'Enter' && !e.shiftKey)) {
                  e.preventDefault();
                  finishTextEdit(editingTextId, draftText);
                }
              }}
              style={{
                position: 'absolute',
                left: Math.min(dispW - 140, Math.max(4, left)),
                top: Math.min(dispH - 48, Math.max(4, top)),
                minWidth: 150,
                minHeight: 42,
                padding: '6px 10px',
                borderRadius: 7,
                background: 'rgba(15, 23, 42, 0.95)',
                color: '#ffffff',
                border: `2px solid ${target.color}`,
                fontSize: 14,
                fontWeight: 700,
                outline: 'none',
                zIndex: 40,
              }}
            />
          );
        })()}

      {/* Quick Delete Pill above selected annotation */}
      {selectedItem && !editingTextId && (
        <button
          type="button"
          onMouseDown={(e) => {
            e.stopPropagation();
            const next = liveList.filter((a) => a.id !== selectedItem.id);
            setLiveList(next);
            onSelectAnn(null);
            onCommitAnnotations(next);
          }}
          title="Remover anotação selecionada (Delete)"
          style={{
            position: 'absolute',
            top: 8,
            right: 8,
            zIndex: 35,
            background: 'rgba(239, 68, 68, 0.92)',
            color: '#fff',
            border: '1px solid #fff',
            borderRadius: 6,
            padding: '4px 9px',
            fontSize: 11,
            fontWeight: 700,
            display: 'inline-flex',
            alignItems: 'center',
            gap: 5,
            boxShadow: '0 4px 12px rgba(0,0,0,0.4)',
          }}
        >
          <Trash2 size={12} /> Excluir anotação
        </button>
      )}
    </div>
  );
};
