import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Pages show their shape while they load (`page-skeletons.tsx`), never the
 * full-screen spinner. The spinner stays only in the signed-in layout.
 */
const AUTHED = path.resolve(__dirname, '(authed)');

const pages = readdirSync(AUTHED, { recursive: true, encoding: 'utf8' })
  .map((file) => file.split(path.sep).join('/'))
  .filter((file) => file === 'page.tsx' || file.endsWith('/page.tsx'));

describe('page fallbacks', () => {
  it('finds the pages', () => {
    expect(pages.length).toBeGreaterThan(26);
  });

  it.each(pages)('%s does not use LoadingSpinner', (page) => {
    expect(readFileSync(path.join(AUTHED, page), 'utf8')).not.toContain(
      'LoadingSpinner'
    );
  });
});
