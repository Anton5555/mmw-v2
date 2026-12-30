// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import Link from 'next/link';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

let pathname = '/seccion';
vi.mock('next/navigation', () => ({ usePathname: () => pathname }));

import { SectionTransition } from './section-transition';
import { TabNav } from './tab-nav';

// jsdom cannot navigate, so the links stop here.
const stay = (event: Event) => event.preventDefault();
beforeAll(() => document.addEventListener('click', stay));
afterAll(() => document.removeEventListener('click', stay));

beforeEach(() => {
  pathname = '/seccion';
  window.history.replaceState(null, '', '/seccion');
});

const tree = () => (
  <>
    <Link href="/outside-section">Fuera de la sección</Link>
    <SectionTransition>
      <TabNav
        label="Secciones"
        items={[
          { href: '/seccion', label: 'Actual', active: true },
          { href: '/seccion/b', label: 'Pestaña', active: false },
        ]}
        trailing={<Link href="/seccion/admin">Admin</Link>}
      />
      <Link href="/seccion/otro">Otro link</Link>
      <button type="button">Filtrar</button>
    </SectionTransition>
  </>
);

function renderSection() {
  const { container, rerender } = render(tree());
  return {
    marked: () => container.querySelector('[data-tab-switching]') !== null,
    navigate(to = '/seccion/b') {
      pathname = to;
      rerender(tree());
    },
  };
}

const tap = (name: string, init?: MouseEventInit) =>
  fireEvent.click(screen.getByRole('link', { name }), init);

describe('SectionTransition', () => {
  it.each(['Pestaña', 'Admin'])('marks the new page after a tap on %s', (name) => {
    const { marked, navigate } = renderSection();
    tap(name);
    // Not yet: the old page would replay the fade.
    expect(marked()).toBe(false);
    navigate();
    expect(marked()).toBe(true);
  });

  it('does not mark a page reached without a tap', () => {
    const { marked, navigate } = renderSection();
    navigate();
    expect(marked()).toBe(false);
  });

  it('marks only the page the tap led to', () => {
    const { marked, navigate } = renderSection();
    tap('Pestaña');
    navigate();
    fireEvent.click(screen.getByRole('button', { name: 'Filtrar' }));
    navigate('/seccion/c');
    expect(marked()).toBe(false);
  });

  it.each([
    ['a tap on the active tab', () => tap('Actual')],
    ['a link outside the tab row', () => tap('Otro link')],
    ['a tap that opens a new browser tab', () => tap('Pestaña', { ctrlKey: true })],
  ])('is not armed by %s', (_, act) => {
    const { marked, navigate } = renderSection();
    act();
    navigate();
    expect(marked()).toBe(false);
  });

  const others: [string, () => void][] = [
    ['a click elsewhere', () => fireEvent.click(screen.getByRole('button', { name: 'Filtrar' }))],
    ['a click outside the section', () => tap('Fuera de la sección')],
    ['a key press', () => fireEvent.keyDown(document.body, { key: 'ArrowRight' })],
    ['going back or forward', () => fireEvent.popState(window)],
  ];

  it.each(others)('forgets the tap after %s', (_, act) => {
    const { marked, navigate } = renderSection();
    tap('Pestaña');
    act();
    navigate();
    expect(marked()).toBe(false);
  });

  it.each(others)('removes the mark after %s', (_, act) => {
    const { marked, navigate } = renderSection();
    tap('Pestaña');
    navigate();
    act();
    expect(marked()).toBe(false);
  });
});
