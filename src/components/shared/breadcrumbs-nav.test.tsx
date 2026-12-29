// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

let pathname = '/home';
vi.mock('next/navigation', () => ({ usePathname: () => pathname }));

import { BreadcrumbLabel } from '@/components/breadcrumb-label';
import { BreadcrumbProvider } from '@/lib/contexts/breadcrumb-context';
import { BreadcrumbsNav } from './breadcrumbs-nav';

const SELF_NAMED = [
  ['/lists/12', 'Listas', '/lists'],
  ['/lists/movie/12', 'Listas', '/lists'],
  ['/mam/movie/12', 'MAM', '/mam'],
  ['/mam/participant/ana-perez', 'MAM', '/mam'],
  ['/miembro/ana-perez', 'Miembros', '/miembros'],
] as const;

const trail = (label?: string) => (
  <BreadcrumbProvider>
    <BreadcrumbsNav />
    {label && <BreadcrumbLabel label={label} />}
  </BreadcrumbProvider>
);

describe('BreadcrumbsNav', () => {
  afterEach(cleanup);

  it.each(SELF_NAMED)('%s renders the parent link before the label arrives', (path, parent, href) => {
    pathname = path;
    // renderToString runs no effects, so this is the first paint.
    const html = document.createElement('div');
    html.innerHTML = renderToString(trail('Nombre'));
    const links = within(html).getAllByRole('link');
    expect(links.map((l) => [l.textContent, l.getAttribute('href')])).toEqual([[parent, href]]);
    expect(html.querySelector('[aria-current]')).toBeNull();
    expect(html.querySelector('[role="presentation"]')).toBeNull();
  });

  it.each(SELF_NAMED)('%s appends the label as the current page', (path, parent, href) => {
    pathname = path;
    render(trail('Nombre'));
    expect(screen.getByRole('link', { name: parent }).getAttribute('href')).toBe(href);
    expect(screen.getByRole('navigation').textContent).toBe(`${parent}/Nombre`);
    expect(screen.getByText('Nombre').getAttribute('aria-current')).toBe('page');
  });

  it.each(['/mam', '/lists', '/imdb-lta/movie/12', '/year-tops/movie/12'])(
    '%s renders nothing',
    (path) => {
      pathname = path;
      const { container } = render(trail());
      expect(container.innerHTML).toBe('');
    }
  );
});
