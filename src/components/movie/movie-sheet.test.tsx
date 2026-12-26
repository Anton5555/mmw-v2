// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/hooks/use-mobile', () => ({ useIsMobile: () => false }));

import { MovieSheet } from './movie-sheet';

const renderSheet = (onClose = vi.fn()) => {
  render(
    <MovieSheet
      open
      onClose={onClose}
      title="A Second Chance"
      fullPageHref="/mam/movie/7"
    >
      <p>contenido</p>
    </MovieSheet>
  );
  return onClose;
};

describe('MovieSheet', () => {
  it('marks the full-page link so the sheet host does not reopen the sheet', () => {
    renderSheet();

    expect(
      screen
        .getByRole('link', { name: /Abrir página completa/ })
        .hasAttribute('data-no-sheet')
    ).toBe(true);
  });
});
