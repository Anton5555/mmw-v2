// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { NuqsTestingAdapter } from 'nuqs/adapters/testing';
import { describe, expect, it } from 'vitest';
import { loadMamMoviesSearchParams } from '@/lib/searchParams';
import { MamMovieGridWrapper } from './mam-movie-grid-wrapper';

const wrapper = (url: string, rendered: string) => (
  <NuqsTestingAdapter searchParams={url}>
    <MamMovieGridWrapper initialParams={loadMamMoviesSearchParams(rendered)}>
      <p>grid</p>
    </MamMovieGridWrapper>
  </NuqsTestingAdapter>
);

describe('MamMovieGridWrapper', () => {
  it('shows the children when the params match', () => {
    render(wrapper('?genre=Horror', '?genre=Horror'));
    expect(screen.getByText('grid')).toBeInTheDocument();
  });

  it.each(['?genre=Horror', '?ocultarVistas=true'])(
    'hides the old grid while %s is not rendered yet',
    async (url) => {
      const { rerender } = render(wrapper(url, ''));
      expect(screen.queryByText('grid')).not.toBeInTheDocument();

      rerender(wrapper(url, url));
      expect(await screen.findByText('grid')).toBeInTheDocument();
    }
  );
});
