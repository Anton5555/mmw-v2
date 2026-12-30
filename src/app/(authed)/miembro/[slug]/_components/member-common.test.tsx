import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { getMemberCommon, type CommonMovie } from '@/lib/api/member-common';
import { MemberCommon } from './member-common';

vi.mock('@/lib/require-session', () => ({
  requireSession: vi.fn(async () => ({ user: { id: 'viewer' } })),
}));
vi.mock('@/lib/api/member-common', () => ({ getMemberCommon: vi.fn() }));

const movie = (movieId: number, title: string, href: string): CommonMovie => ({
  movieId,
  title,
  posterUrl: '/poster.jpg',
  href,
  labels: ['MAM'],
});

async function render(shared: CommonMovie[], missing: CommonMovie[]) {
  vi.mocked(getMemberCommon).mockResolvedValue({ shared, missing });
  return renderToStaticMarkup(await MemberCommon({ memberId: 'member', name: 'Ana' }));
}

describe('MemberCommon', () => {
  it('reads for the signed-in viewer and links each poster', async () => {
    const html = await render(
      [movie(1, 'Uno', '/mam/movie/1')],
      [movie(2, 'Dos', '/year-tops/movie/2')]
    );

    expect(getMemberCommon).toHaveBeenCalledWith('viewer', 'member');
    expect(html).toContain('Vos y Ana');
    expect(html).toContain('Elegidas');
    expect(html).toContain('Coinciden en');
    expect(html).toContain('De sus elegidas, te faltan');
    expect(html).toContain('href="/mam/movie/1"');
    expect(html).toContain('href="/year-tops/movie/2"');
  });

  it('has no numbers about the match', async () => {
    const html = await render(
      [movie(1, 'Uno', '/mam/movie/1'), movie(2, 'Dos', '/mam/movie/2')],
      [movie(3, 'Tres', '/mam/movie/3')]
    );

    expect(html.replace(/<[^>]*>/g, ' ')).not.toMatch(/[\d%]/);
  });

  it('hides an empty row', async () => {
    const onlyMissing = await render([], [movie(2, 'Dos', '/mam/movie/2')]);
    expect(onlyMissing).not.toContain('Coinciden en');
    expect(onlyMissing).toContain('te faltan');

    const onlyShared = await render([movie(1, 'Uno', '/mam/movie/1')], []);
    expect(onlyShared).toContain('Coinciden en');
    expect(onlyShared).not.toContain('te faltan');
  });

  it('renders nothing when both rows are empty', async () => {
    expect(await render([], [])).toBe('');
  });
});
