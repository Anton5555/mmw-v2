// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

const viewport = vi.hoisted(() => ({ mobile: false }));
vi.mock('@/hooks/use-mobile', () => ({ useIsMobile: () => viewport.mobile }));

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

  it('fades instead of sliding, mounted on the body, when a poster flies in', () => {
    const { container } = render(
      <MovieSheet
        open
        flight
        onClose={vi.fn()}
        title="A Second Chance"
        fullPageHref="/mam/movie/7"
      >
        <p>contenido</p>
      </MovieSheet>
    );

    const sheet = screen.getByRole('dialog');
    expect(container.contains(sheet)).toBe(false);
    expect(sheet.parentElement).toBe(document.body);
    // An opacity fade: no slide.
    expect(sheet.className).toContain(
      'data-[state=open]:[animation:fade-in_300ms_var(--ease-out)_both]!'
    );
    // Anchored from the left, so the scrollbar going away can't shift it.
    const classes = sheet.className.split(' ');
    expect(classes).toContain('right-auto');
    expect(classes).toContain('w-[min(75vw,48rem)]');
    expect(classes).not.toContain('right-0');
    expect(classes).not.toContain('w-3/4');
  });

  it('has a fixed height in flight on phones, so the poster never moves', () => {
    viewport.mobile = true;
    render(
      <MovieSheet
        open
        flight
        onClose={vi.fn()}
        title="A Second Chance"
        fullPageHref="/mam/movie/7"
      >
        <p>contenido</p>
      </MovieSheet>
    );

    const classes = screen.getByRole('dialog').className.split(' ');
    expect(classes).toContain('h-[92dvh]');
    expect(classes).not.toContain('right-auto');
    viewport.mobile = false;
  });
});
