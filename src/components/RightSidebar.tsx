import React, { useEffect, useState } from 'react';
import {
  Camera,
  Check,
  Clock,
  Crop,
  Crosshair,
  FileCheck2,
  FileText,
  FolderOpen,
  Hash,
  Image as ImageIcon,
  Keyboard,
  Lock,
  Play,
  RotateCcw,
  Scan,
  ScrollText,
  Sparkles,
  Square,
  SunMedium,
  Wand2,
} from 'lucide-react';
import {
  PAPER_RATIOS,
  type AutoSequenceConfig,
  type AutoSequenceStatus,
  type CaptureConfig,
  type CaptureItem,
  type CaptureMode,
  type CropRect,
  type ExportConfig,
  type OcrLanguage,
  type PdfPageNumberFormat,
  type PdfPageNumberPosition,
  type ScannerCleanConfig,
  type ScrollCaptureConfig,
  type StandardPaper,
  type SystemCapabilities,
  type UpscaleConfig,
} from '../types';

export type SidebarTab = 'capture' | 'crop' | 'upscale' | 'export';

interface RightSidebarProps {
  activeTab: SidebarTab;
  onChangeTab: (tab: SidebarTab) => void;
  capabilities: SystemCapabilities | null;
  itemsCount: number;
  selectedCount: number;
  activeItem: CaptureItem | null;

  // Capture config & live sequence status
  captureConfig: CaptureConfig;
  autoSeqStatus: AutoSequenceStatus;
  hotkeyValid: boolean;
  onUpdateCaptureConfig: (patch: Partial<CaptureConfig>) => Promise<void> | void;
  onSelectFreeModeImmediateCapture: () => void;
  onStartDetectAuto: () => void;
  onStartDetectDrag: () => void;
  onStartRepositionLock: () => void;
  onStartScrollCapture: () => void;
  onStartAutoSequence: () => void;
  onStopAutoSequence: () => void;
  onTriggerCapture: () => void;

  // Crop config
  cropRect: CropRect;
  cropLockSize: boolean;
  onChangeCropRect: (rect: CropRect) => void;
  onToggleCropLockSize: (locked: boolean) => void;
  onApplyCropCurrent: () => void;
  onApplyCropSelected: () => void;
  onApplyCropAll: () => void;

  // Upscale & Scanner Cleanup config
  upscaleConfig: UpscaleConfig;
  onChangeUpscaleConfig: (patch: Partial<UpscaleConfig>) => void;
  onUpscaleCurrent: () => void;
  onUpscaleSelected: () => void;
  onUpscaleAll: () => void;
  scannerCleanConfig: ScannerCleanConfig;
  onChangeScannerCleanConfig: (patch: Partial<ScannerCleanConfig>) => void;
  onScannerCleanCurrent: () => void;
  onScannerCleanSelected: () => void;
  onScannerCleanAll: () => void;
  onRestoreOriginalCurrent: () => void;
  onRestoreOriginalAll: () => void;

  // Export & OCR config
  exportConfig: ExportConfig;
  onChangeExportConfig: (patch: Partial<ExportConfig>) => void;
  onRunExport: () => void;
  lastExportPaths: string[];
  onOpenInFolder: (filePath: string) => void;
}

export const RightSidebar: React.FC<RightSidebarProps> = ({
  activeTab,
  onChangeTab,
  capabilities,
  itemsCount,
  selectedCount,
  activeItem,
  captureConfig,
  autoSeqStatus,
  hotkeyValid,
  onUpdateCaptureConfig,
  onSelectFreeModeImmediateCapture,
  onStartDetectAuto,
  onStartDetectDrag,
  onStartRepositionLock,
  onStartScrollCapture,
  onStartAutoSequence,
  onStopAutoSequence,
  onTriggerCapture,
  cropRect,
  cropLockSize,
  onChangeCropRect,
  onToggleCropLockSize,
  onApplyCropCurrent,
  onApplyCropSelected,
  onApplyCropAll,
  upscaleConfig,
  onChangeUpscaleConfig,
  onUpscaleCurrent,
  onUpscaleSelected,
  onUpscaleAll,
  scannerCleanConfig,
  onChangeScannerCleanConfig,
  onScannerCleanCurrent,
  onScannerCleanSelected,
  onScannerCleanAll,
  onRestoreOriginalCurrent,
  onRestoreOriginalAll,
  exportConfig,
  onChangeExportConfig,
  onRunExport,
  lastExportPaths,
  onOpenInFolder,
}) => {
  const [recordingHotkey, setRecordingHotkey] = useState(false);

  useEffect(() => {
    if (!recordingHotkey) return;
    void window.capturaApi.pauseGlobalHotkey(true);

    const onKeyDown = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();

      if (e.key === 'Escape') {
        setRecordingHotkey(false);
        void window.capturaApi.pauseGlobalHotkey(false);
        return;
      }

      const modOnly = ['Control', 'Shift', 'Alt', 'Meta'];
      if (modOnly.includes(e.key)) return;

      const parts: string[] = [];
      if (e.ctrlKey || e.metaKey) parts.push('CommandOrControl');
      if (e.altKey) parts.push('Alt');
      if (e.shiftKey) parts.push('Shift');

      let keyName = e.key;
      if (keyName === ' ') keyName = 'Space';
      else if (keyName.length === 1) keyName = keyName.toUpperCase();
      else if (keyName === 'PrintScreen') keyName = 'PrintScreen';

      parts.push(keyName);
      const accel = parts.join('+');

      setRecordingHotkey(false);
      void window.capturaApi.pauseGlobalHotkey(false).then(() => {
        void onUpdateCaptureConfig({ hotkey: accel });
      });
    };

    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      void window.capturaApi.pauseGlobalHotkey(false);
    };
  }, [recordingHotkey, onUpdateCaptureConfig]);

  const formatHotkeyDisplay = (hk: string) =>
    hk.replace('CommandOrControl', 'Ctrl').replace(/\+/g, ' + ');

  const toggleOcrLanguage = (lang: OcrLanguage) => {
    const exists = exportConfig.ocrLanguages.includes(lang);
    if (exists && exportConfig.ocrLanguages.length === 1) return;
    const next = exists
      ? exportConfig.ocrLanguages.filter((l) => l !== lang)
      : [...exportConfig.ocrLanguages, lang];
    onChangeExportConfig({ ocrLanguages: next });
  };

  const applyCropPresetPaper = (paper: StandardPaper) => {
    if (!activeItem) return;
    const ratio = PAPER_RATIOS[paper].ratioPortrait;
    const isLandscape = activeItem.width > activeItem.height;
    const targetRatio = isLandscape ? 1 / ratio : ratio;

    let h = Math.round(activeItem.height * 0.92);
    let w = Math.round(h * targetRatio);
    if (w > activeItem.width) {
      w = Math.round(activeItem.width * 0.92);
      h = Math.round(w / targetRatio);
    }
    const x = Math.max(0, Math.round((activeItem.width - w) / 2));
    const y = Math.max(0, Math.round((activeItem.height - h) / 2));
    onChangeCropRect({ x, y, width: w, height: h });
  };

  const updateScrollCfg = (patch: Partial<ScrollCaptureConfig>) => {
    void onUpdateCaptureConfig({
      scrollConfig: { ...captureConfig.scrollConfig, ...patch },
    });
  };

  const updateAutoSeqCfg = (patch: Partial<AutoSequenceConfig>) => {
    void onUpdateCaptureConfig({
      autoSeqConfig: { ...captureConfig.autoSeqConfig, ...patch },
    });
  };

  const suffixPreview = (exportConfig.ocrSuffix || '_ocr').trim() || '_ocr';

  const exportTargetPagesCount =
    exportConfig.scope === 'selected' && selectedCount > 0
      ? selectedCount
      : Math.max(1, itemsCount);
  const startPageVal = Number.isFinite(exportConfig.pageNumberStart)
    ? Math.max(0, Math.trunc(exportConfig.pageNumberStart))
    : 1;
  const numberedTotalPreview = exportConfig.pageNumberSkipFirst
    ? Math.max(1, exportTargetPagesCount - 1)
    : exportTargetPagesCount;
  const lastPageValPreview = startPageVal + numberedTotalPreview - 1;
  const fmtPageSample = (n: number, fmt: PdfPageNumberFormat) =>
    fmt === 'page-x'
      ? `Pág. ${n}`
      : fmt === 'x-of-y'
        ? `${n} / ${lastPageValPreview}`
        : String(n);

  const handleSelectCaptureModeTab = (mode: CaptureMode) => {
    if (mode === 'free') {
      onSelectFreeModeImmediateCapture();
      return;
    }
    void onUpdateCaptureConfig({ mode });
  };

  const scrollCfg = captureConfig.scrollConfig;
  const autoCfg = captureConfig.autoSeqConfig;

  return (
    <aside
      style={{
        width: 340,
        flexShrink: 0,
        background: 'var(--bg-surface)',
        borderLeft: '1px solid var(--border)',
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
        overflow: 'hidden',
      }}
    >
      {/* Top Main Sidebar Tabs */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(4, 1fr)',
          gap: 3,
          padding: '8px 8px 6px',
          borderBottom: '1px solid var(--border)',
          background: 'var(--bg-base)',
        }}
      >
        {[
          { id: 'capture' as const, label: 'Captura', icon: <Camera size={13} /> },
          { id: 'crop' as const, label: 'Recorte', icon: <Crop size={13} /> },
          { id: 'upscale' as const, label: 'Upscale', icon: <Sparkles size={13} /> },
          { id: 'export' as const, label: 'PDF/OCR', icon: <FileText size={13} /> },
        ].map((t) => {
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => onChangeTab(t.id)}
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 3,
                padding: '6px 4px',
                borderRadius: 6,
                border: active ? '1px solid var(--accent-border)' : '1px solid transparent',
                background: active ? 'var(--accent-soft)' : 'transparent',
                color: active ? 'var(--accent-text)' : 'var(--text-secondary)',
                fontSize: 11,
                fontWeight: active ? 700 : 600,
              }}
            >
              {t.icon}
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* Scrollable Content */}
      <div
        style={{
          flex: 1,
          overflowY: 'auto',
          padding: 12,
          display: 'flex',
          flexDirection: 'column',
          gap: 11,
        }}
      >
        {/* ==================== TAB 1: CAPTURA ==================== */}
        {activeTab === 'capture' && (
          <>
            <div className="side-card" style={{ gap: 10 }}>
              <div className="side-label">Modo de Captura</div>

              {/* Row 1 Sub-Tabs: Área Livre | Padrão | Fixo (px) */}
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 4,
                  padding: 4,
                  borderRadius: 8,
                  background: 'var(--bg-base)',
                  border: '1px solid var(--border)',
                }}
              >
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 4 }}>
                  {(
                    [
                      { id: 'free' as const, label: 'Área Livre' },
                      { id: 'standard' as const, label: 'Padrão' },
                      { id: 'custom' as const, label: 'Fixo (px)' },
                    ]
                  ).map((sub) => {
                    const active = captureConfig.mode === sub.id;
                    return (
                      <button
                        key={sub.id}
                        type="button"
                        onClick={() => handleSelectCaptureModeTab(sub.id)}
                        style={{
                          padding: '6px 4px',
                          borderRadius: 6,
                          border: 'none',
                          background: active ? 'var(--accent)' : 'transparent',
                          color: active ? '#ffffff' : 'var(--text-secondary)',
                          fontSize: 11.5,
                          fontWeight: active ? 700 : 600,
                          transition: 'all 0.14s ease',
                        }}
                      >
                        {sub.label}
                      </button>
                    );
                  })}
                </div>

                {/* Row 2 Sub-Tabs: Rolagem (Feature A) | Sequência Auto (Feature E) */}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 4 }}>
                  {(
                    [
                      {
                        id: 'scroll' as const,
                        label: 'Rolagem',
                        icon: <ScrollText size={12} />,
                      },
                      {
                        id: 'auto-seq' as const,
                        label: 'Sequência Auto',
                        icon: <Clock size={12} />,
                      },
                    ]
                  ).map((sub) => {
                    const active = captureConfig.mode === sub.id;
                    return (
                      <button
                        key={sub.id}
                        type="button"
                        onClick={() => handleSelectCaptureModeTab(sub.id)}
                        style={{
                          padding: '6px 6px',
                          borderRadius: 6,
                          border: 'none',
                          background: active ? 'var(--accent)' : 'transparent',
                          color: active ? '#ffffff' : 'var(--text-secondary)',
                          fontSize: 11.5,
                          fontWeight: active ? 700 : 600,
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: 5,
                          transition: 'all 0.14s ease',
                        }}
                      >
                        {sub.icon}
                        <span>{sub.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* ---------- SUB-TAB 1: ÁREA LIVRE ---------- */}
              {captureConfig.mode === 'free' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10, paddingTop: 2 }}>
                  <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', lineHeight: 1.45 }}>
                    Clique e arraste livremente em qualquer monitor para selecionar a área desejada.
                  </div>
                  <button
                    type="button"
                    className="btn btn-primary btn-block"
                    style={{ padding: '10px 14px' }}
                    onClick={onTriggerCapture}
                  >
                    <Camera size={16} /> Selecionar Área Livre Agora (
                    {formatHotkeyDisplay(captureConfig.hotkey)})
                  </button>
                </div>
              )}

              {/* ---------- SUB-TAB 2: TAMANHO PADRÃO ---------- */}
              {captureConfig.mode === 'standard' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10, paddingTop: 2 }}>
                  <div>
                    <div className="side-label" style={{ marginBottom: 4 }}>
                      Formato Padrão da Página
                    </div>
                    <select
                      className="select"
                      value={captureConfig.standardPaper}
                      onChange={(e) =>
                        void onUpdateCaptureConfig({
                          standardPaper: e.target.value as StandardPaper,
                        })
                      }
                    >
                      {(Object.keys(PAPER_RATIOS) as StandardPaper[]).map((k) => (
                        <option key={k} value={k}>
                          {PAPER_RATIOS[k].label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                    <button
                      type="button"
                      className={`btn btn-sm ${
                        captureConfig.orientation === 'portrait' ? 'btn-primary' : 'btn-secondary'
                      }`}
                      onClick={() => void onUpdateCaptureConfig({ orientation: 'portrait' })}
                    >
                      Retrato
                    </button>
                    <button
                      type="button"
                      className={`btn btn-sm ${
                        captureConfig.orientation === 'landscape' ? 'btn-primary' : 'btn-secondary'
                      }`}
                      onClick={() => void onUpdateCaptureConfig({ orientation: 'landscape' })}
                    >
                      Paisagem
                    </button>
                  </div>

                  <div>
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        fontSize: 11,
                        color: 'var(--text-secondary)',
                        marginBottom: 3,
                      }}
                    >
                      <span>Escala inicial ({captureConfig.standardHeightPct}%)</span>
                      <strong>
                        {captureConfig.lockedStandardWidth} × {captureConfig.lockedStandardHeight} px
                      </strong>
                    </div>
                    <input
                      type="range"
                      min={40}
                      max={95}
                      value={captureConfig.standardHeightPct}
                      onChange={(e) =>
                        void onUpdateCaptureConfig({ standardHeightPct: Number(e.target.value) })
                      }
                      style={{ width: '100%', accentColor: 'var(--accent)' }}
                    />
                  </div>

                  <div
                    style={{
                      padding: '9px 10px',
                      borderRadius: 7,
                      background: 'var(--bg-base)',
                      border: '1px solid var(--border)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 8,
                    }}
                  >
                    <label
                      style={{
                        display: 'flex',
                        alignItems: 'flex-start',
                        gap: 8,
                        cursor: 'pointer',
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={captureConfig.lockPosition}
                        onChange={(e) =>
                          void onUpdateCaptureConfig({ lockPosition: e.target.checked })
                        }
                        style={{ marginTop: 2, accentColor: 'var(--accent)' }}
                      />
                      <div>
                        <div
                          style={{
                            fontSize: 12,
                            fontWeight: 700,
                            display: 'flex',
                            alignItems: 'center',
                            gap: 5,
                          }}
                        >
                          <Lock size={12} /> Travar Posição (Captura em Série)
                        </div>
                        <div style={{ fontSize: 11, color: 'var(--text-secondary)', lineHeight: 1.35 }}>
                          Mantém X={captureConfig.lockedX}, Y={captureConfig.lockedY} fixos para
                          capturar com 1 tecla.
                        </div>
                      </div>
                    </label>

                    <button
                      type="button"
                      className="btn btn-secondary btn-sm btn-block"
                      onClick={onStartRepositionLock}
                    >
                      <Crosshair size={13} /> Posicionar e Travar Quadro na Tela
                    </button>
                  </div>

                  <button
                    type="button"
                    className="btn btn-primary btn-block"
                    style={{ padding: '10px 14px' }}
                    onClick={onTriggerCapture}
                  >
                    <Camera size={16} />{' '}
                    {captureConfig.lockPosition
                      ? `Capturar na Posição Travada (${formatHotkeyDisplay(captureConfig.hotkey)})`
                      : `Posicionar e Capturar (${formatHotkeyDisplay(captureConfig.hotkey)})`}
                  </button>
                </div>
              )}

              {/* ---------- SUB-TAB 3: TAMANHO FIXO PERSONALIZADO (PX) ---------- */}
              {captureConfig.mode === 'custom' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10, paddingTop: 2 }}>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                    <div>
                      <div className="side-label" style={{ marginBottom: 3 }}>
                        Largura (px)
                      </div>
                      <input
                        type="number"
                        className="input"
                        min={32}
                        max={7680}
                        value={captureConfig.customWidth}
                        onChange={(e) =>
                          void onUpdateCaptureConfig({
                            customWidth: Math.max(32, Number(e.target.value) || 32),
                          })
                        }
                      />
                    </div>
                    <div>
                      <div className="side-label" style={{ marginBottom: 3 }}>
                        Altura (px)
                      </div>
                      <input
                        type="number"
                        className="input"
                        min={32}
                        max={7680}
                        value={captureConfig.customHeight}
                        onChange={(e) =>
                          void onUpdateCaptureConfig({
                            customHeight: Math.max(32, Number(e.target.value) || 32),
                          })
                        }
                      />
                    </div>
                  </div>

                  {activeItem && (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      style={{ border: '1px solid var(--border)', fontSize: 11 }}
                      onClick={() =>
                        void onUpdateCaptureConfig({
                          customWidth: activeItem.width,
                          customHeight: activeItem.height,
                        })
                      }
                    >
                      Usar dimensões da página atual ({activeItem.width}×{activeItem.height})
                    </button>
                  )}

                  <div
                    style={{
                      padding: '9px 10px',
                      borderRadius: 7,
                      background: 'var(--bg-base)',
                      border: '1px solid var(--border)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 7,
                    }}
                  >
                    <div className="side-label">Detectar Dimensões na Tela</div>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm btn-block"
                      onClick={onStartDetectAuto}
                    >
                      <Scan size={14} style={{ color: 'var(--accent)' }} />
                      Auto-detectar Bordas da Página
                    </button>
                    <div style={{ fontSize: 10.5, color: 'var(--text-muted)', lineHeight: 1.35 }}>
                      1º clique contorna em verde (roda p/ frente expande, p/ trás reduz); 2º
                      clique define a dimensão e trava a posição.
                    </div>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm btn-block"
                      onClick={onStartDetectDrag}
                    >
                      <Crosshair size={14} />
                      Medir Área Arrastando na Tela
                    </button>
                  </div>

                  <div
                    style={{
                      padding: '9px 10px',
                      borderRadius: 7,
                      background: 'var(--bg-base)',
                      border: '1px solid var(--border)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 8,
                    }}
                  >
                    <label
                      style={{
                        display: 'flex',
                        alignItems: 'flex-start',
                        gap: 8,
                        cursor: 'pointer',
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={captureConfig.lockPosition}
                        onChange={(e) =>
                          void onUpdateCaptureConfig({ lockPosition: e.target.checked })
                        }
                        style={{ marginTop: 2, accentColor: 'var(--accent)' }}
                      />
                      <div>
                        <div
                          style={{
                            fontSize: 12,
                            fontWeight: 700,
                            display: 'flex',
                            alignItems: 'center',
                            gap: 5,
                          }}
                        >
                          <Lock size={12} /> Captura em Série (1 Tecla)
                        </div>
                        <div style={{ fontSize: 11, color: 'var(--text-secondary)', lineHeight: 1.35 }}>
                          Trava X={captureConfig.lockedX}, Y={captureConfig.lockedY}. Vire a página
                          e aperte <strong>{formatHotkeyDisplay(captureConfig.hotkey)}</strong>.
                        </div>
                      </div>
                    </label>

                    <button
                      type="button"
                      className="btn btn-secondary btn-sm btn-block"
                      onClick={onStartRepositionLock}
                    >
                      <Crosshair size={13} /> Escolher / Ajustar Posição na Tela
                    </button>
                  </div>

                  <button
                    type="button"
                    className="btn btn-primary btn-block"
                    style={{ padding: '10px 14px' }}
                    onClick={onTriggerCapture}
                  >
                    <Camera size={16} />{' '}
                    {captureConfig.lockPosition
                      ? `Capturar na Posição Travada (${formatHotkeyDisplay(captureConfig.hotkey)})`
                      : `Capturar Tamanho Fixo (${formatHotkeyDisplay(captureConfig.hotkey)})`}
                  </button>
                </div>
              )}

              {/* ---------- SUB-TAB 4: CAPTURA POR ROLAGEM (FEATURE A) ---------- */}
              {captureConfig.mode === 'scroll' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10, paddingTop: 2 }}>
                  <div style={{ fontSize: 11, color: 'var(--text-secondary)', lineHeight: 1.4 }}>
                    Selecione a área do conteúdo. O app rola automaticamente até o fim (ou até
                    apertar <strong>ESC</strong>) e divide em páginas uniformes sem cortar linhas.
                  </div>

                  <div>
                    <div className="side-label" style={{ marginBottom: 4 }}>
                      Dividir Captura de Rolagem em
                    </div>
                    <select
                      className="select"
                      value={scrollCfg.sliceMode}
                      onChange={(e) =>
                        updateScrollCfg({
                          sliceMode: e.target.value as ScrollCaptureConfig['sliceMode'],
                        })
                      }
                    >
                      <option value="standard">Páginas Padrão (A4, A5, Carta, Ofício...)</option>
                      <option value="custom">Páginas de Tamanho Personalizado (px)</option>
                      <option value="continuous">Imagem Contínua Única (sem dividir)</option>
                    </select>
                  </div>

                  {scrollCfg.sliceMode === 'standard' && (
                    <>
                      <select
                        className="select"
                        value={scrollCfg.standardPaper}
                        onChange={(e) =>
                          updateScrollCfg({ standardPaper: e.target.value as StandardPaper })
                        }
                      >
                        {(Object.keys(PAPER_RATIOS) as StandardPaper[]).map((k) => (
                          <option key={k} value={k}>
                            {PAPER_RATIOS[k].label}
                          </option>
                        ))}
                      </select>

                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                        <button
                          type="button"
                          className={`btn btn-sm ${
                            scrollCfg.orientation === 'portrait' ? 'btn-primary' : 'btn-secondary'
                          }`}
                          onClick={() => updateScrollCfg({ orientation: 'portrait' })}
                        >
                          Retrato
                        </button>
                        <button
                          type="button"
                          className={`btn btn-sm ${
                            scrollCfg.orientation === 'landscape' ? 'btn-primary' : 'btn-secondary'
                          }`}
                          onClick={() => updateScrollCfg({ orientation: 'landscape' })}
                        >
                          Paisagem
                        </button>
                      </div>
                    </>
                  )}

                  {scrollCfg.sliceMode === 'custom' && (
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                      <div>
                        <div className="side-label" style={{ marginBottom: 3 }}>
                          Largura pág. (px)
                        </div>
                        <input
                          type="number"
                          className="input"
                          min={200}
                          max={7680}
                          value={scrollCfg.customWidth}
                          onChange={(e) =>
                            updateScrollCfg({
                              customWidth: Math.max(200, Number(e.target.value) || 1240),
                            })
                          }
                        />
                      </div>
                      <div>
                        <div className="side-label" style={{ marginBottom: 3 }}>
                          Altura pág. (px)
                        </div>
                        <input
                          type="number"
                          className="input"
                          min={200}
                          max={7680}
                          value={scrollCfg.customHeight}
                          onChange={(e) =>
                            updateScrollCfg({
                              customHeight: Math.max(200, Number(e.target.value) || 1754),
                            })
                          }
                        />
                      </div>
                    </div>
                  )}

                  {scrollCfg.sliceMode !== 'continuous' && (
                    <div
                      style={{
                        padding: '9px 10px',
                        borderRadius: 7,
                        background: 'var(--bg-base)',
                        border: '1px solid var(--border)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 8,
                      }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                        }}
                      >
                        <span className="side-label">Margem Personalizada (mm):</span>
                        <input
                          type="number"
                          className="input"
                          style={{ width: 74 }}
                          min={0}
                          max={45}
                          value={scrollCfg.marginMm}
                          onChange={(e) =>
                            updateScrollCfg({
                              marginMm: Math.max(0, Math.min(45, Number(e.target.value) || 0)),
                            })
                          }
                        />
                      </div>

                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                        <button
                          type="button"
                          className={`btn btn-sm ${
                            scrollCfg.marginColorMode === 'auto' ? 'btn-primary' : 'btn-secondary'
                          }`}
                          onClick={() => updateScrollCfg({ marginColorMode: 'auto' })}
                        >
                          Fundo da Página
                        </button>
                        <button
                          type="button"
                          className={`btn btn-sm ${
                            scrollCfg.marginColorMode === 'white' ? 'btn-primary' : 'btn-secondary'
                          }`}
                          onClick={() => updateScrollCfg({ marginColorMode: 'white' })}
                        >
                          Margem Branca
                        </button>
                      </div>

                      <label
                        style={{
                          display: 'flex',
                          alignItems: 'flex-start',
                          gap: 8,
                          cursor: 'pointer',
                          paddingTop: 2,
                        }}
                      >
                        <input
                          type="checkbox"
                          checked={scrollCfg.avoidSplittingLines}
                          onChange={(e) =>
                            updateScrollCfg({ avoidSplittingLines: e.target.checked })
                          }
                          style={{ marginTop: 2, accentColor: 'var(--accent)' }}
                        />
                        <span style={{ fontSize: 11.5, lineHeight: 1.35 }}>
                          <strong>Proteger linhas, figuras, quadros e tabelas</strong> (evita
                          quebrar blocos ao meio e reduz proporcionalmente figuras maiores que a
                          página)
                        </span>
                      </label>
                    </div>
                  )}

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                    <div>
                      <div className="side-label" style={{ marginBottom: 3 }}>
                        Passos da roda
                      </div>
                      <input
                        type="number"
                        className="input"
                        min={1}
                        max={10}
                        value={scrollCfg.scrollStepNotches}
                        onChange={(e) =>
                          updateScrollCfg({
                            scrollStepNotches: Math.max(1, Math.min(10, Number(e.target.value) || 4)),
                          })
                        }
                      />
                    </div>
                    <div>
                      <div className="side-label" style={{ marginBottom: 3 }}>
                        Pausa (ms)
                      </div>
                      <input
                        type="number"
                        className="input"
                        min={130}
                        max={1500}
                        step={20}
                        value={scrollCfg.scrollSettleMs}
                        onChange={(e) =>
                          updateScrollCfg({
                            scrollSettleMs: Math.max(
                              130,
                              Math.min(1500, Number(e.target.value) || 260)
                            ),
                          })
                        }
                      />
                    </div>
                  </div>

                  {autoSeqStatus.running && autoSeqStatus.mode === 'scrolling' ? (
                    <button
                      type="button"
                      className="btn btn-danger btn-block"
                      style={{ padding: '10px 14px' }}
                      onClick={onStopAutoSequence}
                    >
                      <Square size={14} /> Parar Rolagem (ou aperte ESC)
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-primary btn-block"
                      style={{ padding: '10px 14px' }}
                      onClick={onStartScrollCapture}
                    >
                      <ScrollText size={16} /> Selecionar Área e Iniciar Rolagem
                    </button>
                  )}
                </div>
              )}

              {/* ---------- SUB-TAB 5: SEQUÊNCIA AUTOMÁTICA (FEATURE E) ---------- */}
              {captureConfig.mode === 'auto-seq' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10, paddingTop: 2 }}>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                    <button
                      type="button"
                      className={`btn btn-sm ${
                        autoCfg.triggerMode === 'timer' ? 'btn-primary' : 'btn-secondary'
                      }`}
                      onClick={() => updateAutoSeqCfg({ triggerMode: 'timer' })}
                    >
                      Por Tempo (s)
                    </button>
                    <button
                      type="button"
                      className={`btn btn-sm ${
                        autoCfg.triggerMode === 'page-change' ? 'btn-primary' : 'btn-secondary'
                      }`}
                      onClick={() => updateAutoSeqCfg({ triggerMode: 'page-change' })}
                    >
                      Mudança de Pág.
                    </button>
                  </div>

                  {autoCfg.triggerMode === 'timer' ? (
                    <div
                      style={{
                        padding: '9px 10px',
                        borderRadius: 7,
                        background: 'var(--bg-base)',
                        border: '1px solid var(--border)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 8,
                      }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                        }}
                      >
                        <span className="side-label">Capturar a cada (segundos):</span>
                        <input
                          type="number"
                          className="input"
                          style={{ width: 78 }}
                          min={1}
                          max={300}
                          step={0.5}
                          value={autoCfg.intervalSec}
                          onChange={(e) =>
                            updateAutoSeqCfg({
                              intervalSec: Math.max(1, Number(e.target.value) || 5),
                            })
                          }
                        />
                      </div>

                      <label
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 7,
                          fontSize: 11.5,
                          cursor: 'pointer',
                        }}
                      >
                        <input
                          type="checkbox"
                          checked={autoCfg.skipUnchangedInTimer}
                          onChange={(e) =>
                            updateAutoSeqCfg({ skipUnchangedInTimer: e.target.checked })
                          }
                          style={{ accentColor: 'var(--accent)' }}
                        />
                        <span>Ignorar captura se a página não mudou</span>
                      </label>
                    </div>
                  ) : (
                    <div
                      style={{
                        padding: '9px 10px',
                        borderRadius: 7,
                        background: 'var(--bg-base)',
                        border: '1px solid var(--border)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 8,
                      }}
                    >
                      <div style={{ fontSize: 11, color: 'var(--text-secondary)', lineHeight: 1.35 }}>
                        Detecta automaticamente quando você vira a página e aguarda o tempo
                        configurado abaixo antes de capturar:
                      </div>
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                        }}
                      >
                        <span className="side-label">Espera pós-mudança (s):</span>
                        <input
                          type="number"
                          className="input"
                          style={{ width: 78 }}
                          min={0.2}
                          max={30}
                          step={0.2}
                          value={autoCfg.delayAfterChangeSec}
                          onChange={(e) =>
                            updateAutoSeqCfg({
                              delayAfterChangeSec: Math.max(0.2, Number(e.target.value) || 1.2),
                            })
                          }
                        />
                      </div>

                      <div>
                        <div className="side-label" style={{ marginBottom: 4 }}>
                          Sensibilidade de Detecção
                        </div>
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 5 }}>
                          {(
                            [
                              { id: 'high', label: 'Alta' },
                              { id: 'normal', label: 'Normal' },
                              { id: 'low', label: 'Moderada' },
                            ] as const
                          ).map((s) => (
                            <button
                              key={s.id}
                              type="button"
                              className={`btn btn-sm ${
                                autoCfg.changeSensitivity === s.id
                                  ? 'btn-primary'
                                  : 'btn-secondary'
                              }`}
                              onClick={() => updateAutoSeqCfg({ changeSensitivity: s.id })}
                            >
                              {s.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}

                  <label
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 7,
                      fontSize: 11.5,
                      cursor: 'pointer',
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={autoCfg.captureInitialOnStart}
                      onChange={(e) =>
                        updateAutoSeqCfg({ captureInitialOnStart: e.target.checked })
                      }
                      style={{ accentColor: 'var(--accent)' }}
                    />
                    <span>Capturar a 1ª página visível ao iniciar</span>
                  </label>

                  {/* Region Box Summary + Quick Pickers */}
                  <div
                    style={{
                      padding: '8px 10px',
                      borderRadius: 7,
                      background: 'var(--bg-base)',
                      border: '1px solid var(--border)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 6,
                    }}
                  >
                    <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
                      Região monitorada:{' '}
                      <strong>
                        {captureConfig.customWidth} × {captureConfig.customHeight} px
                      </strong>{' '}
                      (X:{captureConfig.lockedX}, Y:{captureConfig.lockedY})
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        style={{ fontSize: 11 }}
                        onClick={onStartDetectAuto}
                      >
                        <Scan size={12} /> Auto-detectar
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        style={{ fontSize: 11 }}
                        onClick={onStartRepositionLock}
                      >
                        <Crosshair size={12} /> Posicionar
                      </button>
                    </div>
                  </div>

                  {autoSeqStatus.running ? (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      <div
                        style={{
                          padding: '8px 10px',
                          borderRadius: 7,
                          background: 'var(--warning-soft)',
                          border: '1px solid rgba(245, 158, 11, 0.45)',
                          fontSize: 11.5,
                          lineHeight: 1.4,
                        }}
                      >
                        <strong>● Em execução ({autoSeqStatus.capturedCount} capturas)</strong>
                        <div style={{ color: 'var(--text-secondary)', marginTop: 2 }}>
                          {autoSeqStatus.statusText}
                        </div>
                      </div>
                      <button
                        type="button"
                        className="btn btn-danger btn-block"
                        style={{ padding: '10px 14px' }}
                        onClick={onStopAutoSequence}
                      >
                        <Square size={14} /> Parar Sequência Automática (ESC)
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-primary btn-block"
                      style={{ padding: '10px 14px' }}
                      onClick={onStartAutoSequence}
                    >
                      <Play size={15} /> Iniciar Captura Automática
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Global Hotkey Configuration Card */}
            <div className="side-card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span className="side-label" style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                  <Keyboard size={13} /> Atalho de Captura
                </span>
                <span className={`badge ${hotkeyValid ? 'badge-success' : 'badge-accent'}`}>
                  {hotkeyValid ? 'Ativo' : 'Verificar'}
                </span>
              </div>

              <button
                type="button"
                className={`btn btn-sm btn-block ${recordingHotkey ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => setRecordingHotkey((r) => !r)}
              >
                {recordingHotkey
                  ? 'Pressione a tecla... (Esc cancela)'
                  : `Atalho: ${formatHotkeyDisplay(captureConfig.hotkey)}`}
              </button>

              <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                {['F9', 'F8', 'CommandOrControl+Shift+S', 'Alt+C'].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    className="btn btn-ghost btn-sm"
                    style={{
                      fontSize: 10.5,
                      padding: '3px 7px',
                      border: '1px solid var(--border)',
                    }}
                    onClick={() => void onUpdateCaptureConfig({ hotkey: preset })}
                  >
                    {formatHotkeyDisplay(preset)}
                  </button>
                ))}
              </div>
            </div>
          </>
        )}

        {/* ==================== TAB 2: RECORTE (CROP) ==================== */}
        {activeTab === 'crop' && (
          <>
            <div className="side-card">
              <div className="side-label">Dimensões do Quadro de Recorte (px)</div>
              <div style={{ fontSize: 11, color: 'var(--text-secondary)', lineHeight: 1.4 }}>
                Digite Largura e Altura exatas e arraste o quadro azul sobre a página ao lado.
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <div>
                  <div className="side-label" style={{ marginBottom: 3 }}>
                    Largura (px)
                  </div>
                  <input
                    type="number"
                    className="input"
                    min={8}
                    max={activeItem?.width || 9999}
                    value={cropRect.width}
                    onChange={(e) => {
                      const maxW = activeItem ? activeItem.width - cropRect.x : 9999;
                      const w = Math.max(8, Math.min(maxW, Number(e.target.value) || 8));
                      onChangeCropRect({ ...cropRect, width: w });
                    }}
                  />
                </div>
                <div>
                  <div className="side-label" style={{ marginBottom: 3 }}>
                    Altura (px)
                  </div>
                  <input
                    type="number"
                    className="input"
                    min={8}
                    max={activeItem?.height || 9999}
                    value={cropRect.height}
                    onChange={(e) => {
                      const maxH = activeItem ? activeItem.height - cropRect.y : 9999;
                      const h = Math.max(8, Math.min(maxH, Number(e.target.value) || 8));
                      onChangeCropRect({ ...cropRect, height: h });
                    }}
                  />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <div>
                  <div className="side-label" style={{ marginBottom: 3 }}>
                    Posição X (px)
                  </div>
                  <input
                    type="number"
                    className="input"
                    min={0}
                    value={cropRect.x}
                    onChange={(e) => {
                      const maxX = activeItem ? Math.max(0, activeItem.width - cropRect.width) : 9999;
                      const x = Math.max(0, Math.min(maxX, Number(e.target.value) || 0));
                      onChangeCropRect({ ...cropRect, x });
                    }}
                  />
                </div>
                <div>
                  <div className="side-label" style={{ marginBottom: 3 }}>
                    Posição Y (px)
                  </div>
                  <input
                    type="number"
                    className="input"
                    min={0}
                    value={cropRect.y}
                    onChange={(e) => {
                      const maxY = activeItem
                        ? Math.max(0, activeItem.height - cropRect.height)
                        : 9999;
                      const y = Math.max(0, Math.min(maxY, Number(e.target.value) || 0));
                      onChangeCropRect({ ...cropRect, y });
                    }}
                  />
                </div>
              </div>

              <label
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 7,
                  fontSize: 12,
                  cursor: 'pointer',
                  paddingTop: 2,
                }}
              >
                <input
                  type="checkbox"
                  checked={cropLockSize}
                  onChange={(e) => onToggleCropLockSize(e.target.checked)}
                  style={{ accentColor: 'var(--accent)' }}
                />
                <span>Travar Largura × Altura (apenas mover)</span>
              </label>
            </div>

            <div className="side-card">
              <div className="side-label">Ajustes Rápidos do Quadro</div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={!activeItem}
                  onClick={() => {
                    if (!activeItem) return;
                    const x = Math.max(0, Math.round((activeItem.width - cropRect.width) / 2));
                    const y = Math.max(0, Math.round((activeItem.height - cropRect.height) / 2));
                    onChangeCropRect({ ...cropRect, x, y });
                  }}
                >
                  Centralizar
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={!activeItem}
                  onClick={() => {
                    if (!activeItem) return;
                    onChangeCropRect({
                      x: 0,
                      y: 0,
                      width: activeItem.width,
                      height: activeItem.height,
                    });
                  }}
                >
                  Página Inteira
                </button>
                {(['A4', 'A5', 'Letter'] as StandardPaper[]).map((p) => (
                  <button
                    key={p}
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={!activeItem}
                    onClick={() => applyCropPresetPaper(p)}
                  >
                    {p === 'Letter' ? 'Carta' : p}
                  </button>
                ))}
              </div>
            </div>

            <div className="side-card">
              <div className="side-label">Aplicar Recorte</div>
              <button
                type="button"
                className="btn btn-primary btn-block"
                disabled={!activeItem}
                onClick={onApplyCropCurrent}
              >
                <Check size={15} /> Recortar Página Atual
              </button>

              {selectedCount > 1 && (
                <button
                  type="button"
                  className="btn btn-secondary btn-block"
                  onClick={onApplyCropSelected}
                >
                  <Crop size={14} /> Aplicar nas Selecionadas ({selectedCount})
                </button>
              )}

              <button
                type="button"
                className="btn btn-secondary btn-block"
                disabled={itemsCount === 0}
                onClick={onApplyCropAll}
              >
                <Crop size={14} /> Aplicar em TODAS as Páginas ({itemsCount})
              </button>
            </div>
          </>
        )}

        {/* ==================== TAB 3: UPSCALING ==================== */}
        {activeTab === 'upscale' && (
          <>
            <div className="side-card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span className="side-label">Motor de Processamento</span>
                <span className="badge badge-accent">100% Local</span>
              </div>

              {capabilities && (
                <div
                  style={{
                    fontSize: 11,
                    color: 'var(--text-secondary)',
                    background: 'var(--bg-base)',
                    padding: '6px 8px',
                    borderRadius: 6,
                    border: '1px solid var(--border)',
                  }}
                >
                  Hardware: <strong>{capabilities.gpuName}</strong>
                </div>
              )}

              <select
                className="select"
                value={upscaleConfig.engine}
                onChange={(e) =>
                  onChangeUpscaleConfig({
                    engine: e.target.value as UpscaleConfig['engine'],
                  })
                }
              >
                <option value="auto">Automático (IA GPU Vulkan + Fallback CPU)</option>
                <option value="vulkan-gpu">IA Real-ESRGAN (Placa de Vídeo / Vulkan)</option>
                <option value="cpu-fast">Modo Leve CPU (Notebooks sem placa dedicada)</option>
              </select>
            </div>

            <div className="side-card">
              <div className="side-label">Perfil de Imagem e Texto</div>

              {(
                [
                  {
                    id: 'text',
                    title: 'Texto, Apostilas & Interface',
                    desc: 'Preserva fontes, gráficos e tabelas com bordas limpas sem deformar letras.',
                  },
                  {
                    id: 'mixed',
                    title: 'Misto (Texto + Fotos / Mapas)',
                    desc: 'Equilibra nitidez de texto com reconstrução de figuras e ilustrações.',
                  },
                  {
                    id: 'photo',
                    title: 'Fotografia & Arte',
                    desc: 'Super-resolução fotográfica completa para fotos e frames de vídeo.',
                  },
                ] as const
              ).map((p) => (
                <label
                  key={p.id}
                  className={`radio-card ${upscaleConfig.profile === p.id ? 'selected' : ''}`}
                  onClick={() => onChangeUpscaleConfig({ profile: p.id })}
                >
                  <input
                    type="radio"
                    name="upProfile"
                    checked={upscaleConfig.profile === p.id}
                    onChange={() => {}}
                  />
                  <div>
                    <div style={{ fontSize: 12.5, fontWeight: 700 }}>{p.title}</div>
                    <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>{p.desc}</div>
                  </div>
                </label>
              ))}
            </div>

            <div className="side-card">
              <div className="side-label">Fator de Aumento de Resolução</div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6 }}>
                {([1, 2, 3, 4] as const).map((sc) => (
                  <button
                    key={sc}
                    type="button"
                    className={`btn btn-sm ${
                      upscaleConfig.scale === sc ? 'btn-primary' : 'btn-secondary'
                    }`}
                    onClick={() => onChangeUpscaleConfig({ scale: sc })}
                  >
                    {sc === 1 ? '1x Nit.' : `${sc}x`}
                  </button>
                ))}
              </div>

              {activeItem && (
                <div style={{ fontSize: 11, color: 'var(--text-secondary)', textAlign: 'center' }}>
                  Saída estimada:{' '}
                  <strong>
                    {activeItem.baseWidth * upscaleConfig.scale} ×{' '}
                    {activeItem.baseHeight * upscaleConfig.scale} px
                  </strong>
                </div>
              )}

              <div>
                <div className="side-label" style={{ marginBottom: 4 }}>
                  Refinamento de Nitidez das Letras
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6 }}>
                  {(
                    [
                      { id: 'soft', label: 'Suave' },
                      { id: 'normal', label: 'Normal' },
                      { id: 'strong', label: 'Forte' },
                    ] as const
                  ).map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      className={`btn btn-sm ${
                        upscaleConfig.sharpenStrength === s.id ? 'btn-primary' : 'btn-secondary'
                      }`}
                      onClick={() => onChangeUpscaleConfig({ sharpenStrength: s.id })}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="side-card">
              <label
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: 8,
                  fontSize: 11.5,
                  cursor: 'pointer',
                  padding: '6px 8px',
                  borderRadius: 6,
                  background: 'var(--bg-base)',
                  border: '1px solid var(--border)',
                }}
              >
                <input
                  type="checkbox"
                  checked={Boolean(upscaleConfig.autoScannerClean)}
                  onChange={(e) =>
                    onChangeUpscaleConfig({
                      autoScannerClean: e.target.checked,
                      scannerCleanMode: scannerCleanConfig.mode,
                    })
                  }
                  style={{ marginTop: 2, accentColor: 'var(--accent)' }}
                />
                <span>
                  <strong>Clarear fundo junto ao Upscaling</strong> (aplica Efeito Scanner
                  automaticamente após ampliar)
                </span>
              </label>

              <button
                type="button"
                className="btn btn-secondary btn-block"
                disabled={!activeItem}
                onClick={onUpscaleCurrent}
              >
                <Wand2 size={15} style={{ color: 'var(--accent)' }} />
                Testar na Página Atual (Antes / Depois)
              </button>

              {selectedCount > 1 && (
                <button
                  type="button"
                  className="btn btn-secondary btn-block"
                  onClick={onUpscaleSelected}
                >
                  <Sparkles size={14} /> Upscaling nas Selecionadas ({selectedCount})
                </button>
              )}

              <button
                type="button"
                className="btn btn-primary btn-block"
                style={{ padding: '10px 14px' }}
                disabled={itemsCount === 0}
                onClick={onUpscaleAll}
              >
                <Sparkles size={16} /> Aplicar Upscaling em Todas ({itemsCount})
              </button>
            </div>

            {/* Standalone Pre-OCR Scanner Page Cleanup Filter */}
            <div className="side-card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span className="side-label" style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                  <SunMedium size={14} style={{ color: 'var(--accent)' }} />
                  Limpeza de Página (Scanner)
                </span>
                <span className="badge badge-success">Pré-OCR</span>
              </div>

              <div style={{ fontSize: 11, color: 'var(--text-secondary)', lineHeight: 1.4 }}>
                Converte fundos acinzentados ou amarelados em branco puro (<code>#FFFFFF</code>) e
                reforça o contraste das letras para PDFs leves e OCR preciso.
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                <button
                  type="button"
                  className={`btn btn-sm ${
                    scannerCleanConfig.mode === 'color' ? 'btn-primary' : 'btn-secondary'
                  }`}
                  onClick={() => {
                    onChangeScannerCleanConfig({ mode: 'color' });
                    if (upscaleConfig.autoScannerClean) {
                      onChangeUpscaleConfig({ scannerCleanMode: 'color' });
                    }
                  }}
                >
                  Manter Cores
                </button>
                <button
                  type="button"
                  className={`btn btn-sm ${
                    scannerCleanConfig.mode === 'bw' ? 'btn-primary' : 'btn-secondary'
                  }`}
                  onClick={() => {
                    onChangeScannerCleanConfig({ mode: 'bw' });
                    if (upscaleConfig.autoScannerClean) {
                      onChangeUpscaleConfig({ scannerCleanMode: 'bw' });
                    }
                  }}
                >
                  Preto &amp; Branco
                </button>
              </div>

              <div>
                <div className="side-label" style={{ marginBottom: 4 }}>
                  Intensidade do Clareamento
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6 }}>
                  {(
                    [
                      { id: 'soft', label: 'Suave' },
                      { id: 'normal', label: 'Normal' },
                      { id: 'strong', label: 'Forte' },
                    ] as const
                  ).map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      className={`btn btn-sm ${
                        scannerCleanConfig.intensity === st.id ? 'btn-primary' : 'btn-secondary'
                      }`}
                      onClick={() => onChangeScannerCleanConfig({ intensity: st.id })}
                    >
                      {st.label}
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="button"
                className="btn btn-secondary btn-sm btn-block"
                disabled={!activeItem}
                onClick={onScannerCleanCurrent}
              >
                <SunMedium size={14} style={{ color: 'var(--accent)' }} /> Limpar Fundo da Página Atual
              </button>

              {selectedCount > 1 && (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm btn-block"
                  onClick={onScannerCleanSelected}
                >
                  <SunMedium size={14} /> Limpar Selecionadas ({selectedCount})
                </button>
              )}

              <button
                type="button"
                className="btn btn-secondary btn-sm btn-block"
                disabled={itemsCount === 0}
                onClick={onScannerCleanAll}
              >
                <SunMedium size={14} /> Limpar Fundo de Todas ({itemsCount})
              </button>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, marginTop: 2 }}>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  style={{ border: '1px solid var(--border)', fontSize: 11 }}
                  disabled={!activeItem}
                  onClick={onRestoreOriginalCurrent}
                >
                  <RotateCcw size={12} /> Restaurar Atual
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  style={{ border: '1px solid var(--border)', fontSize: 11 }}
                  disabled={itemsCount === 0}
                  onClick={onRestoreOriginalAll}
                >
                  <RotateCcw size={12} /> Restaurar Todas
                </button>
              </div>
            </div>
          </>
        )}

        {/* ==================== TAB 4: EXPORTAR & OCR ==================== */}
        {activeTab === 'export' && (
          <>
            <div className="side-card">
              <div className="side-label">Formato de Exportação</div>

              <label
                className={`radio-card ${exportConfig.target === 'single-pdf' ? 'selected' : ''}`}
                onClick={() => onChangeExportConfig({ target: 'single-pdf' })}
              >
                <input
                  type="radio"
                  name="expTarget"
                  checked={exportConfig.target === 'single-pdf'}
                  onChange={() => {}}
                />
                <div>
                  <div style={{ fontSize: 12.5, fontWeight: 700 }}>PDF Único</div>
                  <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
                    Junta todas as capturas na ordem da bandeja em um único documento uniforme.
                  </div>
                </div>
              </label>

              <label
                className={`radio-card ${exportConfig.target === 'multi-pdf' ? 'selected' : ''}`}
                onClick={() => onChangeExportConfig({ target: 'multi-pdf' })}
              >
                <input
                  type="radio"
                  name="expTarget"
                  checked={exportConfig.target === 'multi-pdf'}
                  onChange={() => {}}
                />
                <div>
                  <div style={{ fontSize: 12.5, fontWeight: 700 }}>PDFs Individuais</div>
                  <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
                    Salva um arquivo PDF separado para cada captura.
                  </div>
                </div>
              </label>

              <label
                className={`radio-card ${exportConfig.target === 'images' ? 'selected' : ''}`}
                onClick={() => onChangeExportConfig({ target: 'images' })}
              >
                <input
                  type="radio"
                  name="expTarget"
                  checked={exportConfig.target === 'images'}
                  onChange={() => {}}
                />
                <div>
                  <div style={{ fontSize: 12.5, fontWeight: 700 }}>
                    Imagens (PNG, JPG ou JPX)
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
                    Exporta as imagens em alta resolução nos formatos PNG, JPEG ou JPEG 2000.
                  </div>
                </div>
              </label>

              {exportConfig.target === 'images' && (
                <div
                  style={{
                    padding: '8px 10px',
                    background: 'var(--bg-base)',
                    borderRadius: 7,
                    border: '1px solid var(--border)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 8,
                  }}
                >
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6 }}>
                    {(
                      [
                        { id: 'png', label: 'PNG' },
                        { id: 'jpg', label: 'JPG' },
                        { id: 'jpx', label: 'JPX' },
                      ] as const
                    ).map((fmt) => (
                      <button
                        key={fmt.id}
                        type="button"
                        className={`btn btn-sm ${
                          exportConfig.imageFormat === fmt.id ? 'btn-primary' : 'btn-secondary'
                        }`}
                        onClick={() => onChangeExportConfig({ imageFormat: fmt.id })}
                      >
                        {fmt.label}
                      </button>
                    ))}
                  </div>

                  {exportConfig.imageFormat !== 'png' && (
                    <div>
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          fontSize: 11,
                          color: 'var(--text-secondary)',
                        }}
                      >
                        <span>Qualidade</span>
                        <strong>{exportConfig.jpgQuality}%</strong>
                      </div>
                      <input
                        type="range"
                        min={65}
                        max={100}
                        value={exportConfig.jpgQuality}
                        onChange={(e) =>
                          onChangeExportConfig({ jpgQuality: Number(e.target.value) })
                        }
                        style={{ width: '100%', accentColor: 'var(--accent)' }}
                      />
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="side-card">
              <div className="side-label">Quais Páginas Exportar</div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                <button
                  type="button"
                  className={`btn btn-sm ${
                    exportConfig.scope === 'all' ? 'btn-primary' : 'btn-secondary'
                  }`}
                  onClick={() => onChangeExportConfig({ scope: 'all' })}
                >
                  Todas ({itemsCount})
                </button>
                <button
                  type="button"
                  disabled={selectedCount === 0}
                  className={`btn btn-sm ${
                    exportConfig.scope === 'selected' ? 'btn-primary' : 'btn-secondary'
                  }`}
                  onClick={() => onChangeExportConfig({ scope: 'selected' })}
                >
                  Selecionadas ({selectedCount})
                </button>
              </div>
            </div>

            {(exportConfig.target === 'single-pdf' || exportConfig.target === 'multi-pdf') && (
              <>
                <div className="side-card">
                  <div className="side-label">Padronização das Páginas do PDF</div>
                  <select
                    className="select"
                    value={exportConfig.pdfPageLayout}
                    onChange={(e) =>
                      onChangeExportConfig({
                        pdfPageLayout: e.target.value as ExportConfig['pdfPageLayout'],
                      })
                    }
                  >
                    <option value="uniform-image">
                      Uniforme pela dimensão da captura (300 DPI)
                    </option>
                    <option value="A4">Folha A4 (210 × 297 mm)</option>
                    <option value="A5">Folha A5 (148 × 210 mm)</option>
                    <option value="Letter">Folha Carta / Letter</option>
                    <option value="Legal">Folha Ofício / Legal</option>
                  </select>

                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <span style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
                      Margem branca (mm):
                    </span>
                    <input
                      type="number"
                      className="input"
                      style={{ width: 78 }}
                      min={0}
                      max={40}
                      value={exportConfig.pdfMarginMm}
                      onChange={(e) =>
                        onChangeExportConfig({
                          pdfMarginMm: Math.max(0, Math.min(40, Number(e.target.value) || 0)),
                        })
                      }
                    />
                  </div>
                </div>

                {/* Page Numbering Card */}
                <div className="side-card">
                  <label
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      cursor: 'pointer',
                    }}
                  >
                    <span
                      style={{
                        fontSize: 12.5,
                        fontWeight: 700,
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 6,
                      }}
                    >
                      <Hash size={14} style={{ color: 'var(--accent)' }} />
                      Inserir Número de Página
                    </span>
                    <input
                      type="checkbox"
                      checked={Boolean(exportConfig.enablePageNumbers)}
                      onChange={(e) =>
                        onChangeExportConfig({ enablePageNumbers: e.target.checked })
                      }
                      style={{ width: 16, height: 16, accentColor: 'var(--accent)' }}
                    />
                  </label>

                  {exportConfig.enablePageNumbers && (
                    <>
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 8,
                        }}
                      >
                        <span style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
                          Numerar a partir de:
                        </span>
                        <input
                          type="number"
                          className="input"
                          style={{ width: 92, fontWeight: 700 }}
                          min={0}
                          max={99999}
                          value={exportConfig.pageNumberStart}
                          onChange={(e) => {
                            const raw = parseInt(e.target.value, 10);
                            onChangeExportConfig({
                              pageNumberStart: Number.isNaN(raw)
                                ? 1
                                : Math.max(0, Math.min(99999, raw)),
                            });
                          }}
                        />
                      </div>

                      <div>
                        <div className="side-label" style={{ marginBottom: 4 }}>
                          Posição na Página
                        </div>
                        <select
                          className="select"
                          value={exportConfig.pageNumberPosition}
                          onChange={(e) =>
                            onChangeExportConfig({
                              pageNumberPosition: e.target.value as PdfPageNumberPosition,
                            })
                          }
                        >
                          <option value="bottom-center">Inferior Centralizado</option>
                          <option value="bottom-right">Inferior Direito</option>
                          <option value="bottom-left">Inferior Esquerdo</option>
                          <option value="top-right">Superior Direito (Padrão ABNT)</option>
                          <option value="top-center">Superior Centralizado</option>
                          <option value="top-left">Superior Esquerdo</option>
                        </select>
                      </div>

                      <div>
                        <div className="side-label" style={{ marginBottom: 4 }}>
                          Formato da Numeração
                        </div>
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 5 }}>
                          {(
                            [
                              { id: 'number', label: `${startPageVal}` },
                              { id: 'page-x', label: `Pág. ${startPageVal}` },
                              {
                                id: 'x-of-y',
                                label: `${startPageVal} / ${lastPageValPreview}`,
                              },
                            ] as Array<{ id: PdfPageNumberFormat; label: string }>
                          ).map((f) => (
                            <button
                              key={f.id}
                              type="button"
                              className={`btn btn-sm ${
                                exportConfig.pageNumberFormat === f.id
                                  ? 'btn-primary'
                                  : 'btn-secondary'
                              }`}
                              style={{ padding: '4px 6px', fontSize: 11 }}
                              onClick={() => onChangeExportConfig({ pageNumberFormat: f.id })}
                            >
                              {f.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      <label
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 7,
                          fontSize: 11.5,
                          color: 'var(--text-secondary)',
                          cursor: 'pointer',
                        }}
                      >
                        <input
                          type="checkbox"
                          checked={Boolean(exportConfig.pageNumberSkipFirst)}
                          onChange={(e) =>
                            onChangeExportConfig({ pageNumberSkipFirst: e.target.checked })
                          }
                          style={{ accentColor: 'var(--accent)' }}
                        />
                        <span>Ocultar número na 1ª página (capa)</span>
                      </label>

                      <div
                        style={{
                          fontSize: 11,
                          color: 'var(--text-muted)',
                          background: 'var(--bg-base)',
                          padding: '6px 8px',
                          borderRadius: 6,
                          border: '1px solid var(--border)',
                          lineHeight: 1.4,
                        }}
                      >
                        {exportConfig.pageNumberSkipFirst ? (
                          <>
                            Prévia: 1ª pág. <em>(sem nº)</em> • 2ª pág. →{' '}
                            <strong>
                              {fmtPageSample(startPageVal, exportConfig.pageNumberFormat)}
                            </strong>
                            {exportTargetPagesCount > 2 && (
                              <>
                                {' '}
                                • 3ª →{' '}
                                <strong>
                                  {fmtPageSample(startPageVal + 1, exportConfig.pageNumberFormat)}
                                </strong>
                              </>
                            )}
                          </>
                        ) : (
                          <>
                            Prévia: 1ª pág. →{' '}
                            <strong>
                              {fmtPageSample(startPageVal, exportConfig.pageNumberFormat)}
                            </strong>
                            {exportTargetPagesCount > 1 && (
                              <>
                                {' '}
                                • 2ª pág. →{' '}
                                <strong>
                                  {fmtPageSample(startPageVal + 1, exportConfig.pageNumberFormat)}
                                </strong>
                              </>
                            )}
                          </>
                        )}
                      </div>
                    </>
                  )}
                </div>

                <div className="side-card">
                  <label
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      cursor: 'pointer',
                    }}
                  >
                    <span style={{ fontSize: 12.5, fontWeight: 700 }}>
                      Aplicar OCR Pesquisável no PDF
                    </span>
                    <input
                      type="checkbox"
                      checked={exportConfig.enableOcr}
                      onChange={(e) => onChangeExportConfig({ enableOcr: e.target.checked })}
                      style={{ width: 16, height: 16, accentColor: 'var(--accent)' }}
                    />
                  </label>

                  {exportConfig.enableOcr && (
                    <>
                      <div>
                        <div className="side-label" style={{ marginBottom: 5 }}>
                          Idiomas do Reconhecimento (OCR)
                        </div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                          {(
                            [
                              { code: 'por', label: 'Português (por)' },
                              { code: 'eng', label: 'Inglês (eng)' },
                              { code: 'spa', label: 'Espanhol (spa)' },
                            ] as const
                          ).map((l) => (
                            <label
                              key={l.code}
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: 7,
                                fontSize: 12,
                                cursor: 'pointer',
                              }}
                            >
                              <input
                                type="checkbox"
                                checked={exportConfig.ocrLanguages.includes(l.code)}
                                onChange={() => toggleOcrLanguage(l.code)}
                                style={{ accentColor: 'var(--accent)' }}
                              />
                              <span>{l.label}</span>
                            </label>
                          ))}
                        </div>
                      </div>

                      <div>
                        <div className="side-label" style={{ marginBottom: 4 }}>
                          Sufixo do Arquivo Final com OCR
                        </div>
                        <input
                          type="text"
                          className="input"
                          value={exportConfig.ocrSuffix}
                          placeholder="_ocr"
                          onChange={(e) => onChangeExportConfig({ ocrSuffix: e.target.value })}
                        />
                        <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4 }}>
                          Exemplo: <code>documento{suffixPreview}.pdf</code>
                        </div>
                      </div>

                      <label
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 7,
                          fontSize: 11.5,
                          color: 'var(--text-secondary)',
                          cursor: 'pointer',
                        }}
                      >
                        <input
                          type="checkbox"
                          checked={exportConfig.keepNonOcrPdf}
                          onChange={(e) =>
                            onChangeExportConfig({ keepNonOcrPdf: e.target.checked })
                          }
                          style={{ accentColor: 'var(--accent)' }}
                        />
                        <span>Manter também cópia do PDF sem OCR</span>
                      </label>
                    </>
                  )}
                </div>
              </>
            )}

            <button
              type="button"
              className="btn btn-primary btn-block"
              style={{ padding: '11px 14px', fontSize: 13.5 }}
              disabled={itemsCount === 0}
              onClick={onRunExport}
            >
              {exportConfig.target === 'images' ? (
                <>
                  <ImageIcon size={16} /> Exportar Imagens ({exportConfig.imageFormat.toUpperCase()})
                </>
              ) : (
                <>
                  <FileCheck2 size={16} />{' '}
                  {exportConfig.enableOcr
                    ? `Gerar PDF + OCR (${suffixPreview})`
                    : 'Exportar PDF'}
                </>
              )}
            </button>

            {lastExportPaths.length > 0 && (
              <div
                className="side-card"
                style={{ borderColor: 'rgba(34, 197, 94, 0.45)', background: 'var(--success-soft)' }}
              >
                <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--success)' }}>
                  Exportação concluída ({lastExportPaths.length}{' '}
                  {lastExportPaths.length === 1 ? 'arquivo' : 'arquivos'})!
                </div>
                <div
                  style={{
                    fontSize: 11,
                    color: 'var(--text-primary)',
                    wordBreak: 'break-all',
                  }}
                >
                  {lastExportPaths[lastExportPaths.length - 1]}
                </div>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm btn-block"
                  onClick={() => onOpenInFolder(lastExportPaths[lastExportPaths.length - 1])}
                >
                  <FolderOpen size={13} /> Mostrar Arquivo na Pasta
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </aside>
  );
};
