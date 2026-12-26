import React, { useState } from 'react';
import {
  Camera,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Copy,
  FileUp,
  ImagePlus,
  Maximize2,
  RotateCcw,
  RotateCw,
  Sparkles,
  Square,
  Trash2,
} from 'lucide-react';
import { ThumbnailPositionInput } from './ThumbnailPositionInput';
import type { CaptureItem } from '../types';

export type GridCardSize = 'compact' | 'medium' | 'large';

interface LightTableGridProps {
  items: CaptureItem[];
  activeId: string | null;
  selectedIds: string[];
  onSelect: (id: string, e: React.MouseEvent) => void;
  onToggleCheckbox: (id: string) => void;
  onSelectAll: () => void;
  onInvertSelection: () => void;
  onClearSelection: () => void;
  onOpenSinglePage: (id: string) => void;
  onReorder: (fromIndex: number, toIndex: number) => void;
  onMoveStep: (index: number, delta: -1 | 1) => void;
  onMoveToPosition: (fromIndex: number, targetOneBasedPosition: number) => void;
  onDuplicate: (id: string) => void;
  onDeleteIds: (ids: string[]) => void;
  onRotateIds: (ids: string[], angle: 90 | -90) => void;
  onScannerCleanIds: (ids: string[]) => void;
  onTriggerCapture: () => void;
  onImportImages: () => void;
  onImportPdf: () => void;
}

function toLocalMediaUrl(filePath: string): string {
  return `local-media://frame?path=${encodeURIComponent(filePath)}&v=${encodeURIComponent(filePath)}`;
}

export const LightTableGrid: React.FC<LightTableGridProps> = ({
  items,
  activeId,
  selectedIds,
  onSelect,
  onToggleCheckbox,
  onSelectAll,
  onInvertSelection,
  onClearSelection,
  onOpenSinglePage,
  onReorder,
  onMoveStep,
  onMoveToPosition,
  onDuplicate,
  onDeleteIds,
  onRotateIds,
  onScannerCleanIds,
  onTriggerCapture,
  onImportImages,
  onImportPdf,
}) => {
  const [cardSize, setCardSize] = useState<GridCardSize>('medium');
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [overIdx, setOverIdx] = useState<number | null>(null);
  const [editingPosId, setEditingPosId] = useState<string | null>(null);

  const minColWidth =
    cardSize === 'compact' ? 148 : cardSize === 'large' ? 286 : 206;
  const previewHeight =
    cardSize === 'compact' ? 168 : cardSize === 'large' ? 330 : 236;

  const targetActionIds =
    selectedIds.length > 0
      ? selectedIds
      : activeId
        ? [activeId]
        : [];

  return (
    <div
      style={{
        flex: 1,
        minWidth: 0,
        minHeight: 0,
        display: 'flex',
        flexDirection: 'column',
        background: 'var(--bg-stage)',
        overflow: 'hidden',
      }}
    >
      {/* Top Light Table Action Bar */}
      <div
        style={{
          minHeight: 46,
          padding: '6px 16px',
          background: 'var(--bg-surface)',
          borderBottom: '1px solid var(--border)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 10,
          flexShrink: 0,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <span
            className="badge badge-accent"
            style={{ fontSize: 11.5, padding: '3px 9px' }}
          >
            Mesa de Luz • {items.length} {items.length === 1 ? 'página' : 'páginas'}
          </span>

          {selectedIds.length > 0 && (
            <span style={{ fontSize: 12, color: 'var(--text-secondary)', fontWeight: 600 }}>
              ({selectedIds.length}{' '}
              {selectedIds.length === 1 ? 'selecionada' : 'selecionadas'})
            </span>
          )}

          {items.length > 0 && (
            <>
              <div style={{ width: 1, height: 18, background: 'var(--border)' }} />
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                style={{ fontSize: 11.5, padding: '3px 8px' }}
                onClick={onSelectAll}
              >
                <CheckSquare size={13} /> Todas
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                style={{ fontSize: 11.5, padding: '3px 8px' }}
                onClick={onInvertSelection}
              >
                Inverter
              </button>
              {selectedIds.length > 1 && (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  style={{ fontSize: 11.5, padding: '3px 8px' }}
                  onClick={onClearSelection}
                >
                  <Square size={12} /> Única
                </button>
              )}
            </>
          )}

          {targetActionIds.length > 0 && (
            <>
              <div style={{ width: 1, height: 18, background: 'var(--border)' }} />
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                style={{ fontSize: 11.5, padding: '4px 9px' }}
                onClick={() => onRotateIds(targetActionIds, -90)}
                title="Girar páginas selecionadas 90° para a esquerda"
              >
                <RotateCcw size={13} /> -90°
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                style={{ fontSize: 11.5, padding: '4px 9px' }}
                onClick={() => onRotateIds(targetActionIds, 90)}
                title="Girar páginas selecionadas 90° para a direita"
              >
                <RotateCw size={13} /> +90°
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                style={{ fontSize: 11.5, padding: '4px 9px' }}
                onClick={() => onScannerCleanIds(targetActionIds)}
                title="Aplicar Limpeza de Página (Efeito Scanner) nas selecionadas"
              >
                <Sparkles size={13} style={{ color: 'var(--accent)' }} /> Limpar Fundo (
                {targetActionIds.length})
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                style={{
                  fontSize: 11.5,
                  padding: '4px 9px',
                  color: 'var(--danger)',
                  border: '1px solid rgba(239,68,68,0.3)',
                }}
                onClick={() => onDeleteIds(targetActionIds)}
                title="Remover páginas selecionadas"
              >
                <Trash2 size={13} /> Excluir ({targetActionIds.length})
              </button>
            </>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>Tamanho:</span>
          <div
            style={{
              display: 'inline-flex',
              padding: 2,
              borderRadius: 6,
              background: 'var(--bg-base)',
              border: '1px solid var(--border)',
              gap: 2,
            }}
          >
            {(
              [
                { id: 'compact', label: 'Compacto' },
                { id: 'medium', label: 'Médio' },
                { id: 'large', label: 'Grande' },
              ] as Array<{ id: GridCardSize; label: string }>
            ).map((sz) => (
              <button
                key={sz.id}
                type="button"
                onClick={() => setCardSize(sz.id)}
                style={{
                  padding: '3px 9px',
                  borderRadius: 4,
                  border: 'none',
                  fontSize: 11,
                  fontWeight: cardSize === sz.id ? 700 : 500,
                  background: cardSize === sz.id ? 'var(--accent)' : 'transparent',
                  color: cardSize === sz.id ? '#fff' : 'var(--text-secondary)',
                }}
              >
                {sz.label}
              </button>
            ))}
          </div>

          {activeId && (
            <button
              type="button"
              className="btn btn-primary btn-sm"
              style={{ fontSize: 11.5, padding: '4px 10px' }}
              onClick={() => onOpenSinglePage(activeId)}
              title="Abrir página ativa no modo de edição individual"
            >
              <Maximize2 size={13} /> Editar Página
            </button>
          )}
        </div>
      </div>

      {/* Main Scrollable Grid Area */}
      <div
        style={{
          flex: 1,
          overflowY: 'auto',
          padding: 18,
        }}
      >
        {items.length === 0 ? (
          <div
            style={{
              height: '100%',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 12,
              color: 'var(--text-secondary)',
              textAlign: 'center',
            }}
          >
            <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--text-primary)' }}>
              A Mesa de Luz está vazia
            </div>
            <div style={{ fontSize: 12.5, maxWidth: 420, lineHeight: 1.5 }}>
              Capture páginas da tela ou importe imagens e arquivos PDF para visualizar,
              reordenar e aplicar melhorias em lote aqui.
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
              <button type="button" className="btn btn-primary btn-sm" onClick={onTriggerCapture}>
                <Camera size={14} /> Capturar Tela
              </button>
              <button type="button" className="btn btn-secondary btn-sm" onClick={onImportPdf}>
                <FileUp size={14} /> Importar PDF
              </button>
              <button type="button" className="btn btn-secondary btn-sm" onClick={onImportImages}>
                <ImagePlus size={14} /> Importar Imagens
              </button>
            </div>
          </div>
        ) : (
          <>
            <div
              style={{
                fontSize: 11.5,
                color: 'var(--text-muted)',
                marginBottom: 12,
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
              }}
            >
              <span>
                Dica: <strong>Arraste</strong> os cartões ou <strong>digite o número entre as setas</strong> para mover •{' '}
                <strong>Ctrl / Shift + Clique</strong> para seleção múltipla •{' '}
                <strong>Duplo clique</strong> abre a página para editar.
              </span>
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: `repeat(auto-fill, minmax(${minColWidth}px, 1fr))`,
                gap: 14,
              }}
            >
              {items.map((item, idx) => {
                const isActive = item.id === activeId;
                const isSelected = selectedIds.includes(item.id);
                const isDropTarget = overIdx === idx && dragIdx !== null && dragIdx !== idx;
                const imgSrc =
                  cardSize === 'large'
                    ? toLocalMediaUrl(item.activePath)
                    : item.thumbDataUrl;

                return (
                  <div
                    key={item.id}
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
                      if (overIdx !== idx) setOverIdx(idx);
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
                    onDoubleClick={() => onOpenSinglePage(item.id)}
                    style={{
                      position: 'relative',
                      borderRadius: 10,
                      background: 'var(--bg-surface)',
                      border: isActive
                        ? '2px solid var(--accent)'
                        : isSelected
                          ? '2px solid var(--accent-border)'
                          : '1px solid var(--border)',
                      outline: isDropTarget ? '2px dashed var(--accent)' : 'none',
                      boxShadow: isActive
                        ? '0 0 0 3px var(--accent-soft), 0 8px 22px rgba(0,0,0,0.28)'
                        : '0 4px 14px rgba(0,0,0,0.18)',
                      opacity: dragIdx === idx ? 0.45 : 1,
                      display: 'flex',
                      flexDirection: 'column',
                      overflow: 'hidden',
                      cursor: 'pointer',
                      transition: 'transform 0.12s ease, box-shadow 0.12s ease',
                    }}
                    title={`Página ${idx + 1}: ${item.name} (${item.width} × ${item.height} px) — Duplo clique para editar`}
                  >
                    {/* Preview Box */}
                    <div
                      style={{
                        position: 'relative',
                        height: previewHeight,
                        background: 'var(--bg-base)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        padding: 10,
                      }}
                    >
                      <img
                        src={imgSrc}
                        alt={item.name}
                        loading="lazy"
                        draggable={false}
                        style={{
                          maxWidth: '100%',
                          maxHeight: '100%',
                          objectFit: 'contain',
                          borderRadius: 3,
                          boxShadow: '0 3px 10px rgba(0,0,0,0.35)',
                        }}
                      />

                      {/* Top-Left Checkbox + Page Index */}
                      <div
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleCheckbox(item.id);
                        }}
                        style={{
                          position: 'absolute',
                          top: 8,
                          left: 8,
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 5,
                          background: isActive
                            ? 'var(--accent)'
                            : isSelected
                              ? 'rgba(37, 99, 235, 0.9)'
                              : 'rgba(15, 23, 42, 0.84)',
                          color: '#ffffff',
                          borderRadius: 6,
                          padding: '3px 8px',
                          fontSize: 11.5,
                          fontWeight: 700,
                        }}
                        title="Marcar/desmarcar página para lote"
                      >
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => {}}
                          style={{
                            width: 12,
                            height: 12,
                            cursor: 'pointer',
                            accentColor: 'var(--accent)',
                          }}
                        />
                        <span>#{idx + 1}</span>
                      </div>

                      {/* Top-Right Status Badges */}
                      <div
                        style={{
                          position: 'absolute',
                          top: 8,
                          right: 8,
                          display: 'flex',
                          flexWrap: 'wrap',
                          justifyContent: 'flex-end',
                          gap: 4,
                          pointerEvents: 'none',
                        }}
                      >
                        {item.upscaleInfo && (
                          <span style={badgeStyle('#16a34a')}>
                            {item.upscaleInfo.scale}x{' '}
                            {item.upscaleInfo.engine === 'vulkan-gpu' ? 'IA' : 'HD'}
                          </span>
                        )}
                        {item.scannerCleaned && (
                          <span style={badgeStyle('#0284c7')}>SCAN</span>
                        )}
                        {item.cropApplied && (
                          <span style={badgeStyle('#d97706')}>CROP</span>
                        )}
                        {(item.annotations?.length || 0) > 0 && (
                          <span style={badgeStyle('#7c3aed')}>
                            ANOT ({item.annotations!.length})
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Card Footer Info & Quick Actions */}
                    <div
                      style={{
                        padding: cardSize === 'compact' ? '6px 7px' : '7px 9px',
                        borderTop: '1px solid var(--border)',
                        display: 'flex',
                        flexDirection: cardSize === 'compact' ? 'column' : 'row',
                        alignItems: cardSize === 'compact' ? 'stretch' : 'center',
                        justifyContent: 'space-between',
                        gap: cardSize === 'compact' ? 5 : 5,
                        background: isSelected ? 'var(--accent-soft)' : 'var(--bg-surface)',
                      }}
                    >
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div
                          style={{
                            fontSize: 11.5,
                            fontWeight: 700,
                            color: 'var(--text-primary)',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {item.name}
                        </div>
                        <div style={{ fontSize: 10.5, color: 'var(--text-secondary)' }}>
                          {item.width} × {item.height} px
                        </div>
                      </div>

                      <div
                        onClick={(e) => e.stopPropagation()}
                        onMouseDown={(e) => e.stopPropagation()}
                        onDoubleClick={(e) => e.stopPropagation()}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent:
                            cardSize === 'compact' ? 'space-between' : 'flex-end',
                          gap: 2,
                          flexShrink: 0,
                        }}
                      >
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 1 }}>
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => onMoveStep(idx, -1)}
                            title="Mover para antes"
                            style={cardIconBtnStyle}
                          >
                            <ChevronLeft size={13} />
                          </button>
                          <ThumbnailPositionInput
                            currentPosition={idx + 1}
                            totalItems={items.length}
                            variant="card"
                            onCommitPosition={(targetPos) =>
                              onMoveToPosition(idx, targetPos)
                            }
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
                            title="Mover para depois"
                            style={cardIconBtnStyle}
                          >
                            <ChevronRight size={13} />
                          </button>
                        </div>

                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 1 }}>
                          <button
                            type="button"
                            onClick={() => onOpenSinglePage(item.id)}
                            title="Abrir página para editar"
                            style={cardIconBtnStyle}
                          >
                            <Maximize2 size={12} />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDuplicate(item.id)}
                            title="Duplicar página"
                            style={cardIconBtnStyle}
                          >
                            <Copy size={12} />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteIds([item.id])}
                            title="Excluir página"
                            style={{ ...cardIconBtnStyle, color: 'var(--danger)' }}
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>
    </div>
  );
};

function badgeStyle(bg: string): React.CSSProperties {
  return {
    background: bg,
    color: '#ffffff',
    fontSize: 9.5,
    fontWeight: 800,
    padding: '2px 5px',
    borderRadius: 4,
    boxShadow: '0 1px 4px rgba(0,0,0,0.3)',
  };
}

const cardIconBtnStyle: React.CSSProperties = {
  background: 'transparent',
  border: 'none',
  color: 'var(--text-secondary)',
  padding: 3,
  borderRadius: 4,
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
};
