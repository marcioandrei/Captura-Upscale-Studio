import React, { useEffect, useRef, useState } from 'react';
import { Sun, Moon, Palette } from 'lucide-react';
import {
  applyUserTheme,
  loadUserTheme,
  PRESET_ACCENTS,
  saveUserTheme,
  UserTheme,
} from '../utils/theme';

interface ThemeControlProps {
  showWelcomeOnStartup?: boolean;
  onToggleShowWelcome?: (show: boolean) => void;
}

export const ThemeControl: React.FC<ThemeControlProps> = ({
  showWelcomeOnStartup,
  onToggleShowWelcome,
}) => {
  const [theme, setTheme] = useState<UserTheme>(() => loadUserTheme());
  const [open, setOpen] = useState(false);
  const popRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    applyUserTheme(theme);
  }, []);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (popRef.current && !popRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    if (open) {
      document.addEventListener('mousedown', onDocClick);
    }
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [open]);

  const updateTheme = (next: UserTheme) => {
    setTheme(next);
    applyUserTheme(next);
    saveUserTheme(next);
  };

  return (
    <div ref={popRef} style={{ position: 'relative', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
      <button
        type="button"
        className="btn btn-ghost btn-sm"
        style={{ padding: '6px 8px' }}
        onClick={() => updateTheme({ ...theme, mode: theme.mode === 'dark' ? 'light' : 'dark' })}
        title={theme.mode === 'dark' ? 'Mudar para tema claro' : 'Mudar para tema escuro'}
      >
        {theme.mode === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
      </button>

      <button
        type="button"
        className="btn btn-ghost btn-sm"
        style={{ padding: '6px 8px' }}
        onClick={() => setOpen((p) => !p)}
        title="Aparência e preferências iniciais"
      >
        <Palette size={15} style={{ color: theme.accent }} />
      </button>

      {open && (
        <div
          className="theme-popover"
          style={{
            position: 'absolute',
            top: 'calc(100% + 8px)',
            right: 0,
            width: 256,
            padding: 14,
            zIndex: 1200,
            display: 'flex',
            flexDirection: 'column',
            gap: 12,
          }}
        >
          <div style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--text-primary)' }}>
            Aparência e Preferências
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
            <button
              type="button"
              className={`btn btn-sm ${theme.mode === 'dark' ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => updateTheme({ ...theme, mode: 'dark' })}
            >
              <Moon size={13} /> Escuro
            </button>
            <button
              type="button"
              className={`btn btn-sm ${theme.mode === 'light' ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => updateTheme({ ...theme, mode: 'light' })}
            >
              <Sun size={13} /> Claro
            </button>
          </div>

          <div>
            <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginBottom: 8, fontWeight: 600 }}>
              Cor dos botões e destaques
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
              {PRESET_ACCENTS.map((c) => {
                const active = theme.accent.toLowerCase() === c.hex.toLowerCase();
                return (
                  <button
                    key={c.hex}
                    type="button"
                    onClick={() => updateTheme({ ...theme, accent: c.hex })}
                    title={c.name}
                    style={{
                      width: 24,
                      height: 24,
                      borderRadius: '50%',
                      background: c.hex,
                      border: active ? '2px solid var(--text-primary)' : '2px solid transparent',
                      boxShadow: active ? '0 0 0 2px var(--bg-surface) inset' : 'none',
                      padding: 0,
                    }}
                  />
                );
              })}
            </div>
          </div>

          <label
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              fontSize: 12,
              color: 'var(--text-secondary)',
              paddingTop: 8,
              borderTop: '1px solid var(--border)',
              cursor: 'pointer',
            }}
          >
            <span>Cor personalizada:</span>
            <input
              type="color"
              value={theme.accent}
              onChange={(e) => updateTheme({ ...theme, accent: e.target.value })}
              style={{
                width: 36,
                height: 24,
                border: '1px solid var(--border)',
                borderRadius: 5,
                background: 'transparent',
                cursor: 'pointer',
                padding: 1,
              }}
            />
          </label>

          {onToggleShowWelcome && (
            <label
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                fontSize: 12,
                color: 'var(--text-secondary)',
                paddingTop: 8,
                borderTop: '1px solid var(--border)',
                cursor: 'pointer',
              }}
            >
              <input
                type="checkbox"
                checked={Boolean(showWelcomeOnStartup)}
                onChange={(e) => onToggleShowWelcome(e.target.checked)}
                style={{ accentColor: 'var(--accent)' }}
              />
              <span>Exibir janela inicial ao abrir o app</span>
            </label>
          )}

          <div
            style={{
              paddingTop: 8,
              borderTop: '1px solid var(--border)',
              fontSize: 10.5,
              color: 'var(--text-muted)',
              lineHeight: 1.4,
              textAlign: 'center',
            }}
          >
            <strong>Captura &amp; Upscale Studio v1.0.0</strong>
            <div>© 2026 Márcio Guimarães. Todos os direitos reservados.</div>
          </div>
        </div>
      )}
    </div>
  );
};
