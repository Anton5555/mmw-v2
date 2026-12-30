// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NuqsTestingAdapter } from 'nuqs/adapters/testing';

const action = vi.hoisted(() => vi.fn());
vi.mock('@/lib/actions/que-veo/search', () => ({ searchQueVeoAction: action }));

import { QueVeoSearch } from './que-veo-search';

describe('QueVeoSearch', () => {
  it('Enter replaces the filters and keeps the scope; the text stays out of the URL', async () => {
    action.mockResolvedValue({
      ok: true,
      params: {
        genero: ['Horror'],
        pais: [],
        decada: [],
        duracion: null,
        tema: ['heist'],
        director: null,
        desde: null,
        hasta: null,
        minutosMin: null,
        minutosMax: 100,
      },
    });
    const onUrlUpdate = vi.fn();
    render(
      <NuqsTestingAdapter
        searchParams="?disponible=pais&mostrarVistas=true&pais=AR&pagina=3"
        onUrlUpdate={onUrlUpdate}
      >
        <QueVeoSearch showPrivacyNote={false} />
      </NuqsTestingAdapter>
    );

    await userEvent.type(screen.getByLabelText('¿Qué tenés ganas de ver?'), 'un robo{Enter}');

    await waitFor(() => expect(onUrlUpdate).toHaveBeenCalled());
    expect(action).toHaveBeenCalledWith('un robo');
    const url = onUrlUpdate.mock.lastCall![0].searchParams as URLSearchParams;
    expect(Object.fromEntries(url)).toEqual({
      disponible: 'pais',
      mostrarVistas: 'true',
      genero: 'Horror',
      tema: 'heist',
      minutosMax: '100',
    });
    expect(screen.queryByText(/Cloudflare/)).toBeNull();
  });
});
