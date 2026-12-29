import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Every signed-in page checks the session itself, as server actions and route
 * handlers do. Each async component in a page file does its own check, before
 * it reads any data.
 */
const AUTHED = __dirname;

/** Static text only, nothing to protect. */
const ALLOWED = ['about/page.tsx'];

/** An async component: from its declaration to the line that is only `}`. */
const ASYNC_COMPONENT =
  /^(?:export )?(?:default )?async function (\w+)[\s\S]*?^\}\r?$/gm;

/** The call that gets the session. The year-tops admin loader also checks it. */
const SESSION_CALL =
  /await (?:requireSession\(\)|getCurrentSession\(\)|loadYearTopsAdmin\(await getCurrentSession\(\)\))/;

/** The `if` conditions that pages use to turn a request away. */
const REDIRECTS_AWAY =
  /if \((?:!session\?\.user|session\?\.user\.role !== 'admin'|data\.access === 'no-session')\)\s*\{?\s*(?:return )?redirect\(/;

/** Waiting for these is fine before the check: they read no data. */
const NOT_DATA =
  /await connection\(\)|await params\b|await searchParams\b|(?:await )?load\w*SearchParams\(/g;

/** Any other `await`, or a call that looks like a data read. */
const DATA_READ = /\bawait\b|\b(?:get|list|load)[A-Z]\w*\(/;

function checksBeforeReading(component: string) {
  const call = SESSION_CALL.exec(component);
  if (!call) return false;

  let before = component.slice(0, call.index);

  // `requireSession` redirects by itself. The others need an `if` after them.
  if (!call[0].includes('requireSession')) {
    const rest = component.slice(call.index + call[0].length);
    const redirect = REDIRECTS_AWAY.exec(rest);
    if (!redirect) return false;
    before += rest.slice(0, redirect.index);
  }

  return !DATA_READ.test(before.replace(NOT_DATA, ''));
}

const pages = readdirSync(AUTHED, { recursive: true, encoding: 'utf8' })
  .map((file) => file.split(path.sep).join('/'))
  .filter((file) => file === 'page.tsx' || file.endsWith('/page.tsx'))
  .filter((file) => !ALLOWED.includes(file));

describe('page session checks', () => {
  it('finds the pages', () => {
    expect(pages.length).toBeGreaterThan(26);
  });

  it.each(pages)('%s checks the session before reading data', (page) => {
    const source = readFileSync(path.join(AUTHED, page), 'utf8');
    const components = [...source.matchAll(ASYNC_COMPONENT)];

    expect(components.length).toBeGreaterThan(0);
    // Write components as `async function`, so this test can find them.
    expect(source).not.toMatch(/^(?:export )?const \w+ = async\b/m);

    const unchecked = components
      .filter(([body]) => !checksBeforeReading(body))
      .map(([, name]) => name);

    expect(unchecked).toEqual([]);
  });
});
