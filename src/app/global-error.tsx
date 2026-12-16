'use client';

import { useEffect } from 'react';
import * as Sentry from '@sentry/nextjs';

// Rendered instead of the root layout, so it brings its own html/body and
// cannot rely on Tailwind or the app fonts.
export default function GlobalError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  useEffect(() => {
    Sentry.captureException(error);
  }, [error]);

  const buttonStyle = {
    cursor: 'pointer',
    borderRadius: 6,
    padding: '10px 16px',
    fontSize: 14,
    fontWeight: 500,
  } as const;

  return (
    <html lang="es">
      <body
        style={{
          margin: 0,
          minHeight: '100svh',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 24,
          padding: 16,
          textAlign: 'center',
          background: '#0f2226',
          color: '#f5f5f4',
          fontFamily: 'system-ui, sans-serif',
        }}
      >
        <div>
          <h1 style={{ fontSize: 24, fontWeight: 600, margin: '0 0 8px' }}>
            Algo salió mal
          </h1>
          <p style={{ margin: 0, color: '#a1a1aa' }}>
            No pudimos cargar esta página. Probá de nuevo en un rato.
          </p>
        </div>
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', justifyContent: 'center' }}>
          <button
            onClick={() => retry()}
            style={{ ...buttonStyle, background: '#f2b632', color: '#0f2226', border: 'none' }}
          >
            Reintentar
          </button>
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
          <a
            href="/home"
            style={{
              ...buttonStyle,
              color: '#f5f5f4',
              border: '1px solid #3f3f46',
              textDecoration: 'none',
            }}
          >
            Volver al inicio
          </a>
        </div>
      </body>
    </html>
  );
}
