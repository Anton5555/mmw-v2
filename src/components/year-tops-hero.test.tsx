// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { NuqsTestingAdapter, type OnUrlUpdateFunction } from 'nuqs/adapters/testing';
import { describe, expect, it, vi } from 'vitest';
import { YearTopsHero } from './year-tops-hero';

const top10Link = () => screen.getByRole('link', { name: /Las mejores de la cosecha/ });

function renderHero(searchParams: string, onUrlUpdate?: OnUrlUpdateFunction) {
  render(
    <NuqsTestingAdapter searchParams={searchParams} onUrlUpdate={onUrlUpdate} hasMemory>
      <YearTopsHero availableYears={[2025, 2024]} covers={{}} />
    </NuqsTestingAdapter>
  );
}

describe('YearTopsHero', () => {
  it('reads the year from the URL', () => {
    renderHero('?year=2024');
    expect(top10Link()).toHaveAttribute('href', '/year-tops/top-10?year=2024');
  });

  it('writes the clicked year to the URL', async () => {
    const onUrlUpdate = vi.fn<OnUrlUpdateFunction>();
    renderHero('', onUrlUpdate);
    fireEvent.click(screen.getByRole('button', { name: '2024' }));
    await waitFor(() => expect(onUrlUpdate).toHaveBeenCalled());
    expect(onUrlUpdate.mock.calls[0][0].queryString).toBe('?year=2024');
    expect(onUrlUpdate.mock.calls[0][0].options.history).toBe('replace');
    expect(top10Link()).toHaveAttribute('href', '/year-tops/top-10?year=2024');
  });

  it.each(['?year=2026', '?year=abc'])('falls back to the latest year for %s', (search) => {
    renderHero(search);
    expect(top10Link()).toHaveAttribute('href', '/year-tops/top-10?year=2025');
    expect(screen.getByRole('button', { name: '2025' })).toHaveAttribute('aria-pressed', 'true');
  });
});
