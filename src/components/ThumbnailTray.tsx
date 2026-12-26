import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Copy,
  Plus,
  Trash2,
} from 'lucide-react';
import { ThumbnailPositionInput } from './ThumbnailPositionInput';
import type { CaptureItem } from '../types';

export const DEFAULT_TRAY_HEIGHT = 118;
const MIN_TRAY_HEIGHT = 86;
const MAX_TRAY_HEIGHT = 360;

interface ThumbnailTrayProps {
  items: CaptureItem[];
  activeId: string | null;
  selectedIds: string[];
  height: number;
  onChangeHeight: (nextHeight: number) => void;
  onSelect: (id: string, e: React.MouseEvent) => void;
  onToggleCheckbox: (id: string) => void;
  onReorder: (fromIndex: number, toIndex: number) => void;
  onMoveStep: (index: number, delta: -1 | 1) => void;
  onMoveToPosition: (fromIndex: number, targetOneBasedPosition: number) => void;
  onDuplicate: (id: string) => void;
  onDelete: (id: string) => void;
  onImportClick: () => void;
}

export const ThumbnailTray: React.FC<ThumbnailTrayProps> = ({
  items,
  activeId,
  selectedIds,
  height,
  onChangeHeight,
  onSelect,
  onToggleCheckbox,
  onReorder,
  onMoveStep,
  onMoveToPosition,
  onDuplicate,
  onDelete,
  onImportClick,
}) => {
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [overIdx, setOverIdx] = useState<number | null>(null);
  const [editingPosId, setEditingPosId] = useState<string | null>(null);
  const [resizing, setResizing] = useState(false);
  const resizeStartRef = useRef<{ startY: number; startHeight: number } | null>(null);
  const stripRef = useRef<HTMLDivElement | null>(null);

  const activeIdx = activeId ? items.findIndex((i) => i.id === activeId) : -1;

  // Keep the active thumbnail (including newly inserted captures right after a selected thumbnail,
  // or thumbnails moved to a new typed position) smoothly visible in the horizontal strip!
  useEffect(() => {
    if (!activeId || !stripRef.current) return;
    requestAnimationFrame(() => {
      const strip = stripRef.current;
      if (!strip) return;
      if (items.length > 0 && activeId === items[items.length - 1].id) {
        strip.scrollTo({
          left: strip.scrollWidth,
          behavior: 'smooth',
        });
        return;
      }
      const activeEl = strip.querySelector(
        `[data-thumb-id="${activeId}"]`
      ) as HTMLElement | null;
      if (activeEl) {
        activeEl.scrollIntoView({
          behavior: 'smooth',
          block: 'nearest',
          inline: 'nearest',
        });
      }
    });
  }, [activeId, activeIdx, items.length]);

  const handleResizeMouseMove = useCallback(
    (e: MouseEvent) => {
      if (!resizeStartRef.current) return;
      // Moving mouse UP increases tray height
      const deltaY = resizeStartRef.current.startY - e.clientY;
      const next = Math.max(
        MIN_TRAY_HEIGHT,
        Math.min(MAX_TRAY_HEIGHT, Math.round(resizeStartRef.current.startHeight + deltaY))
      );
      onChangeHeight(next);
    },
    [onChangeHeight]
  );

  const handleResizeMouseUp = useCallback(() => {
    if (resizeStartRef.current) {
      resizeStartRef.current = null;
      setResizing(false);
    }
  }, []);

  useEffect(() => {
    window.addEventListener('mousemove', handleResizeMouseMove);
    window.addEventListener('mouseup', handleResizeMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleResizeMouseMove);
      window.removeEventListener('mouseup', handleResizeMouseUp);
    };
  }, [handleResizeMouseMove, handleResizeMouseUp]);

  // At DEFAULT_TRAY_HEIGHT (118), cardH = 92 and cardW = 124 (exact default layout)
  const cardH = Math.max(60, height - 26);
  const cardW = Math.round(cardH * 1.348);
  const addCardW = Math.max(88, Math.round(cardH * 1.04));

  return (
    <div
      style={{
        height,
        position: 'relative',
        background: 'var(--bg-tray)',
        borderTop: '1px solid var(--border)',
        display: 'flex',
        flexDirection: 'column',
        flexShrink: 0,
      }}
    >
      {/* Top Drag-Resize Handle (double-click resets to default height) */}
      <div
        onMouseDown={(e) => {
          e.preventDefault();
          resizeStartRef.current = { startY: e.clientY, startHeight: height };
          setResizing(true);
        }}
        onDoubleClick={() => onChangeHeight(DEFAULT_TRAY_HEIGHT)}
        title="Arraste para redimensionar a altura da bandeja (duplo clique restaura padrão)"
        style={{
          height: 7,
          width: '100%',
          cursor: 'ns-resize',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          flexShrink: 0,
          background: resizing ? 'var(--accent-soft)' : 'transparent',
          transition: 'background 0.12s ease',
        }}
      >
        <div
          style={{
            width: 42,
            height: 3,
            borderRadius: 99,
            background: resizing ? 'var(--accent)' : 'var(--border-strong)',
          }}
        />
      </div>

      {/* Horizontal Thumbnails Strip */}
      <div
        ref={stripRef}
        style={{
          flex: 1,
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          padding: '3px 14px 10px',
          overflowX: 'auto',
          overflowY: 'hidden',
        }}
      >
        {items.map((item, idx) => {
          const isActive = item.id === activeId;
          const isMulti = selectedIds.includes(item.id);
          const isDropTarget = overIdx === idx && dragIdx !== null && dragIdx !== idx;

          return (
            <div
              key={item.id}
              data-thumb-id={item.id}
              draggable={editingPosId !== item.id}
              onDragStart={(e) => {
                if (editingPosId === item.id) {
                  e.preventDefault();
                  return;
                }
                setDragIdx(idx);
                e.dataTransfer.effectAllowed = 'move';
              }}
              onDragOver={(e) => {
                e.preventDefault();
                setOverIdx(idx);
              }}
              onDragLeave={() => {
                if (overIdx === idx) setOverIdx(null);
              }}
              onDrop={(e) => {
                e.preventDefault();
                if (dragIdx !== null && dragIdx !== idx) {
                  onReorder(dragIdx, idx);
                }
                setDragIdx(null);
                setOverIdx(null);
              }}
              onDragEnd={() => {
                setDragIdx(null);
                setOverIdx(null);
              }}
              onClick={(e) => onSelect(item.id, e)}
              className={`thumb-card ${isActive ? 'active' : ''} ${isMulti ? 'selected-multi' : ''}`}
              style={{
                width: cardW,
                height: cardH,
                outline: isDropTarget ? '2px dashed var(--accent)' : 'none',
                opacity: dragIdx === idx ? 0.5 : 1,
              }}
              title={`${idx + 1}. ${item.name} (${item.width} × ${item.height} px) — Arraste para reordenar`}
            >
              <div
                style={{
                  width: '100%',
                  height: '100%',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  background: 'var(--bg-base)',
                  padding: 4,
                }}
              >
                <img
                  src={item.thumbDataUrl}
                  alt={item.name}
                  draggable={false}
                  style={{
                    maxWidth: '100%',
                    maxHeight: '100%',
                    objectFit: 'contain',
                    borderRadius: 3,
                    boxShadow: '0 2px 6px rgba(0,0,0,0.3)',
                  }}
                />
              </div>

              {/* Top-left page number + multi-select checkbox */}
              <div
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleCheckbox(item.id);
                }}
                style={{
                  position: 'absolute',
                  top: 5,
                  left: 5,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                  background: isActive ? 'var(--accent)' : 'rgba(15, 23, 42, 0.82)',
                  color: '#ffffff',
                  borderRadius: 5,
                  padding: '2px 6px',
                  fontSize: 10.5,
                  fontWeight: 700,
                }}
                title="Selecionar para ação em lote"
              >
                <input
                  type="checkbox"
                  checked={isMulti}
                  onChange={() => {}}
                  style={{ width: 11, height: 11, cursor: 'pointer', accentColor: 'var(--accent)' }}
                />
                <span>{idx + 1}</span>
              </div>

              {/* Top-right badges */}
              <div
                style={{
                  position: 'absolute',
                  top: 5,
                  right: 5,
                  display: 'flex',
                  gap: 3,
                  pointerEvents: 'none',
                }}
              >
                {item.upscaleInfo && (
                  <span
                    style={{
                      background: '#16a34a',
                      color: '#fff',
                      fontSize: 9.5,
                      fontWeight: 800,
                      padding: '1px 5px',
                      borderRadius: 4,
                    }}
                  >
                    {item.upscaleInfo.scale}x {item.upscaleInfo.engine === 'vulkan-gpu' ? 'IA' : 'HD'}
                  </span>
                )}
                {item.scannerCleaned && (
                  <span
                    style={{
                      background: '#0284c7',
                      color: '#fff',
                      fontSize: 9.5,
                      fontWeight: 800,
                      padding: '1px 4px',
                      borderRadius: 4,
                    }}
                  >
                    SCAN
                  </span>
                )}
                {item.cropApplied && (
                  <span
                    style={{
                      background: '#d97706',
                      color: '#fff',
                      fontSize: 9.5,
                      fontWeight: 800,
                      padding: '1px 4px',
                      borderRadius: 4,
                    }}
                  >
                    CROP
                  </span>
                )}
              </div>

              {/* Hover action bar */}
              <div
                className="thumb-actions"
                onClick={(e) => e.stopPropagation()}
                onMouseDown={(e) => e.stopPropagation()}
                style={{
                  position: 'absolute',
                  left: 0,
                  right: 0,
                  bottom: 0,
                  background: 'rgba(15, 23, 42, 0.9)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '3px 4px',
                  gap: 2,
                }}
              >
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 1 }}>
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => onMoveStep(idx, -1)}
                    title="Mover para esquerda"
                    style={miniActionBtnStyle}
                  >
                    <ChevronLeft size={13} />
                  </button>
                  <ThumbnailPositionInput
                    currentPosition={idx + 1}
                    totalItems={items.length}
                    variant="tray"
                    onCommitPosition={(targetPos) => onMoveToPosition(idx, targetPos)}
                    onEditingChange={(editing) =>
                      setEditingPosId((cur) =>
                        editing ? item.id : cur === item.id ? null : cur
                      )
                    }
                  />
                  <button
                    type="button"
                    disabled={idx === items.length - 1}
                    onClick={() => onMoveStep(idx, 1)}
                    title="Mover para direita"
                    style={miniActionBtnStyle}
                  >
                    <ChevronRight size={13} />
                  </button>
                </div>
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 2 }}>
                  <button
                    type="button"
                    onClick={() => onDuplicate(item.id)}
                    title="Duplicar captura"
                    style={miniActionBtnStyle}
                  >
                    <Copy size={12} />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDelete(item.id)}
                    title="Remover captura"
                    style={{ ...miniActionBtnStyle, color: '#f87171' }}
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              </div>
            </div>
          );
        })}

        {/* Add / Import Card */}
        <button
          type="button"
          onClick={onImportClick}
          style={{
            width: addCardW,
            height: cardH,
            flexShrink: 0,
            borderRadius: 7,
            border: '1.5px dashed var(--border-strong)',
            background: 'transparent',
            color: 'var(--text-secondary)',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 5,
            fontSize: 11.5,
            fontWeight: 600,
            transition: 'all 0.14s ease',
          }}
          title="Adicionar imagens ou PDF do computador para a bandeja"
        >
          <Plus size={18} />
          <span>Adicionar</span>
        </button>
      </div>
    </div>
  );
};

const miniActionBtnStyle: React.CSSProperties = {
  background: 'transparent',
  border: 'none',
  color: '#e2e8f0',
  padding: 2,
  borderRadius: 4,
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
};
