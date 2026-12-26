import React, { useEffect, useState } from 'react';
import { CheckCircle2, Radio } from 'lucide-react';
import type { ToastPayload } from '../types';

export const SeriesToast: React.FC = () => {
  const [info, setInfo] = useState<ToastPayload>({
    title: 'Página capturada!',
    subtitle: '',
    variant: 'capture',
  });

  useEffect(() => {
    document.documentElement.style.background = 'transparent';
    document.body.style.background = 'transparent';
    const off = window.capturaApi.onSeriesToast((msg) => {
      setInfo(msg);
    });
    return off;
  }, []);

  const isLive = info.variant === 'live';

  return (
    <div
      style={{
        width: '100vw',
        height: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: 'transparent',
        padding: 4,
      }}
    >
      <div
        style={{
          width: '100%',
          height: '100%',
          borderRadius: 12,
          background: 'rgba(15, 23, 42, 0.94)',
          border: isLive
            ? '1.5px solid rgba(245, 158, 11, 0.78)'
            : '1px solid rgba(59, 130, 246, 0.6)',
          boxShadow: '0 8px 24px rgba(0,0,0,0.45)',
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          padding: '0 14px',
          color: '#f8fafc',
          fontFamily: 'Segoe UI, system-ui, sans-serif',
        }}
      >
        {isLive ? (
          <Radio size={19} color="#f59e0b" style={{ flexShrink: 0 }} />
        ) : (
          <CheckCircle2 size={20} color="#22c55e" style={{ flexShrink: 0 }} />
        )}
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            lineHeight: 1.25,
            overflow: 'hidden',
          }}
        >
          <span
            style={{
              fontSize: 12.5,
              fontWeight: 700,
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {info.title}
          </span>
          <span
            style={{
              fontSize: 11,
              color: '#94a3b8',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {info.subtitle}
          </span>
        </div>
      </div>
    </div>
  );
};
