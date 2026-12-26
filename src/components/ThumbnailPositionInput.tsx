import React, { useEffect, useRef, useState } from 'react';

interface ThumbnailPositionInputProps {
  currentPosition: number;
  totalItems: number;
  variant?: 'tray' | 'card';
  onCommitPosition: (targetOneBasedPosition: number) => void;
  onEditingChange?: (editing: boolean) => void;
}

export const ThumbnailPositionInput: React.FC<ThumbnailPositionInputProps> = ({
  currentPosition,
  totalItems,
  variant = 'card',
  onCommitPosition,
  onEditingChange,
}) => {
  const [draft, setDraft] = useState<string>(String(currentPosition));
  const [focused, setFocused] = useState(false);
  const cancelledRef = useRef(false);

  useEffect(() => {
    if (!focused) {
      setDraft(String(currentPosition));
    }
  }, [currentPosition, focused]);

  const commitDraft = (raw: string) => {
    const trimmed = raw.trim();
    if (!trimmed) {
      setDraft(String(currentPosition));
      return;
    }
    const parsed = Number.parseInt(trimmed, 10);
    if (!Number.isFinite(parsed)) {
      setDraft(String(currentPosition));
      return;
    }
    const clamped = Math.max(1, Math.min(totalItems, parsed));
    setDraft(String(clamped));
    if (clamped !== currentPosition) {
      onCommitPosition(clamped);
    }
  };

  const digits = Math.max(2, String(Math.max(totalItems, currentPosition)).length);
  const widthPx =
    variant === 'tray'
      ? Math.max(26, Math.round(digits * 6.5 + 10))
      : Math.max(30, Math.round(digits * 7 + 12));

  return (
    <input
      type="text"
      inputMode="numeric"
      aria-label={`Posição da página (${currentPosition} de ${totalItems})`}
      disabled={totalItems <= 1}
      value={draft}
      onChange={(e) => {
        const onlyDigits = e.target.value.replace(/[^\d]/g, '');
        setDraft(onlyDigits);
      }}
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      onDragStart={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
      onFocus={(e) => {
        cancelledRef.current = false;
        setFocused(true);
        onEditingChange?.(true);
        e.currentTarget.select();
      }}
      onBlur={() => {
        setFocused(false);
        onEditingChange?.(false);
        if (cancelledRef.current) {
          cancelledRef.current = false;
          setDraft(String(currentPosition));
          return;
        }
        commitDraft(draft);
      }}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Enter') {
          e.preventDefault();
          cancelledRef.current = false;
          commitDraft(draft);
          e.currentTarget.blur();
        } else if (e.key === 'Escape') {
          e.preventDefault();
          cancelledRef.current = true;
          setDraft(String(currentPosition));
          e.currentTarget.blur();
        }
      }}
      title={
        totalItems > 1
          ? `Posição #${currentPosition} de ${totalItems} — Digite a nova posição (1 a ${totalItems}) e pressione Enter`
          : `Posição #${currentPosition}`
      }
      className={`thumb-pos-input ${
        variant === 'tray' ? 'thumb-pos-input-tray' : 'thumb-pos-input-card'
      }`}
      style={{ width: widthPx }}
    />
  );
};
