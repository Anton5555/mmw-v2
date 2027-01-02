import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { MemberProfile } from '@/lib/api/member-profile';
import { MemberSections, type MemberSeen } from './member-sections';

const SEEN: MemberSeen = {
  mamTop: { seen: 12, total: 100 },
  mam: { seen: 40, total: 300 },
  all: 55,
};
const NO_SEEN: MemberSeen = {
  mamTop: { seen: 0, total: 100 },
  mam: { seen: 0, total: 300 },
  all: 0,
};

const EMPTY_PROFILE = {
  mam: null,
  yearTops: [],
  lists: { owned: [], contributed: [] },
  oscars: [],
  trivia: [],
  ltaNominations: null,
} as unknown as MemberProfile;

function render(seen: MemberSeen, isOwn: boolean, profile = EMPTY_PROFILE) {
  return renderToStaticMarkup(
    <MemberSections
      profile={profile}
      memberId="u1"
      seen={seen}
      isOwn={isOwn}
      now={new Date('2027-01-01T00:00:00Z')}
    />
  );
}

describe('Vistas block', () => {
  it('is counts only, with no lists or links', () => {
    const html = render(SEEN, false);
    expect(html).toContain('Vistas');
    expect(html).toContain('Vio 12 de las 100 del top MAM');
    expect(html).toContain('40 en todo MAM');
    expect(html).not.toContain('<a');
    expect(html).not.toContain('<img');
    expect(html).not.toContain('<li');
    // Neither the overall total nor the MAM total is shown as a comparison.
    expect(html).not.toContain('55');
    expect(html).not.toContain('300');
  });

  it('says top 100 when ties make the top bigger', () => {
    const html = render(
      { ...SEEN, mamTop: { seen: 3, total: 104 } },
      false
    );
    expect(html).toContain('Vio 3 de las 104 del top 100 MAM');
  });

  it('is hidden when nothing was seen', () => {
    expect(render(NO_SEEN, false)).toBe('');
    expect(render(NO_SEEN, true)).toContain('Todavía no hay nada tuyo');
  });

  it('drops the own-profile empty text when there are favourites', () => {
    const html = renderToStaticMarkup(
      <MemberSections
        profile={EMPTY_PROFILE}
        memberId="u1"
        seen={NO_SEEN}
        isOwn
        hasFavorites
        now={new Date('2027-01-01T00:00:00Z')}
      />
    );
    expect(html).toBe('');
  });

  it('counts as content for the own-profile empty state', () => {
    expect(render(SEEN, true)).not.toContain('Todavía no hay nada tuyo');
  });
});

describe('Oscalos links', () => {
  it('links closed editions to the archive page, open ones not at all', () => {
    const profile = {
      ...EMPTY_PROFILE,
      oscars: [
        {
          year: 2026,
          ceremonyDate: new Date('2026-03-01T00:00:00Z'),
          isActive: false,
          score: 2,
          rank: 1,
          categoriesWithWinner: 3,
        },
        {
          year: 2027,
          ceremonyDate: new Date('2027-03-20T00:00:00Z'),
          isActive: true,
          score: 1,
          rank: 1,
          categoriesWithWinner: 3,
        },
      ],
    } as unknown as MemberProfile;
    const html = render(NO_SEEN, false, profile);
    expect(html).toContain('href="/oscars/archivo/2026?miembro=u1"');
    expect(html).not.toContain('/oscars/results');
    expect(html).not.toContain('archivo/2027');
    expect(html).toContain('2027 · Votó');
  });
});
