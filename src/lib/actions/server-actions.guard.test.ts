import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

/**
 * Every `'use server'` export must `return serverAction(...)` from
 * `@/lib/errors`, so expected failures reach the user (production replaces a
 * thrown message with React #441) and bugs reach Sentry tagged with the action.
 *
 * The allowlist is the files not migrated yet. It can only shrink: a file on
 * it that already passes fails this test, so remove it from the list.
 */
const NOT_MIGRATED = new Set([
  // Runs before sign-in and returns a plain boolean. Stays here for good.
  'app/(auth)/sign-up/actions.ts',
  // Migrated in the follow-up PR.
  'lib/actions/imdb-lta/bonus-nomination.ts',
  'lib/actions/imdb-lta/discuss-batch-movie.ts',
  'lib/actions/imdb-lta/remind-batch.ts',
  'lib/actions/imdb-lta/rotate-batch.ts',
  'lib/actions/imdb-lta/trivia.ts',
  'lib/actions/lists/add-list-movie.ts',
  'lib/actions/lists/approve-list.ts',
  'lib/actions/lists/close-list.ts',
  'lib/actions/lists/create-list.ts',
  'lib/actions/lists/preview-list.ts',
  'lib/actions/lists/remove-list-movie.ts',
  'lib/actions/lists/reopen-list.ts',
  'lib/actions/lists/resend-list-announcement.ts',
  'lib/actions/movies/import-tmdb-movie.ts',
  'lib/actions/movies/palette-context.ts',
  'lib/actions/movies/search-movies.ts',
  'lib/actions/movies/search-tmdb.ts',
  'lib/actions/movies/set-movie-seen.ts',
  'lib/actions/oscars/edition-setup.ts',
  'lib/actions/oscars/set-winners.ts',
  'lib/actions/users/get-streaming-provider-options.ts',
  'lib/actions/users/update-user.ts',
  'lib/actions/year-tops/add-draft.ts',
  'lib/actions/year-tops/add-pick.ts',
  'lib/actions/year-tops/close-season.ts',
  'lib/actions/year-tops/move-pick-to-draft.ts',
  'lib/actions/year-tops/move-pick.ts',
  'lib/actions/year-tops/open-season.ts',
  'lib/actions/year-tops/place-pick.ts',
  'lib/actions/year-tops/publish-season.ts',
  'lib/actions/year-tops/remove-draft.ts',
  'lib/actions/year-tops/remove-pick.ts',
  'lib/actions/year-tops/reopen-season.ts',
  'lib/actions/year-tops/set-season-deadline.ts',
]);

const SRC = path.resolve(__dirname, '../..');

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(full);
    return /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name)
      ? [full]
      : [];
  });
}

function isServerActionCall(node: ts.Node | undefined): boolean {
  return (
    !!node &&
    ts.isCallExpression(node) &&
    ts.isIdentifier(node.expression) &&
    node.expression.text === 'serverAction'
  );
}

/** True when the function body is `return serverAction(...)` (or an arrow whose expression is that call). */
function wrapsInServerAction(fn: ts.SignatureDeclaration): boolean {
  const body = (fn as ts.FunctionLikeDeclaration).body;
  if (!body) return false;
  if (!ts.isBlock(body)) return isServerActionCall(body);
  const first = body.statements[0];
  return !!first && ts.isReturnStatement(first) && isServerActionCall(first.expression);
}

/** Names of the exported functions in a `'use server'` file that skip `serverAction`. */
function unwrappedExports(source: ts.SourceFile): string[] {
  const bad: string[] = [];
  const indirect =
    'export the action directly as `export async function` / `export const`';
  for (const statement of source.statements) {
    // `export { foo }`, `export { foo as bar }`, `export * from`: the declaration
    // is not at the export site, so fail instead of resolving it.
    if (ts.isExportDeclaration(statement)) {
      if (statement.isTypeOnly) continue;
      const clause = statement.exportClause;
      if (clause && ts.isNamedExports(clause)) {
        for (const el of clause.elements) {
          if (!el.isTypeOnly) bad.push(`${el.name.text} (${indirect})`);
        }
      } else {
        bad.push(`* (${indirect})`);
      }
      continue;
    }
    // `export default foo` / `export default async () => {}`.
    if (ts.isExportAssignment(statement)) {
      bad.push(`default (${indirect})`);
      continue;
    }

    const exported = ts
      .getModifiers(statement as ts.HasModifiers)
      ?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword);
    if (!exported) continue;

    if (ts.isFunctionDeclaration(statement)) {
      if (!wrapsInServerAction(statement)) {
        bad.push(statement.name?.text ?? 'default');
      }
    } else if (ts.isVariableStatement(statement)) {
      for (const decl of statement.declarationList.declarations) {
        const init = decl.initializer;
        const isFn =
          !!init && (ts.isArrowFunction(init) || ts.isFunctionExpression(init));
        if (!isFn || !wrapsInServerAction(init)) {
          bad.push(decl.name.getText(source));
        }
      }
    }
    // `export type` / `export interface` are erased and ignored.
  }
  return bad;
}

const serverFiles = sourceFiles(SRC)
  .map((file) => ({
    rel: path.relative(SRC, file).split(path.sep).join('/'),
    source: ts.createSourceFile(
      file,
      readFileSync(file, 'utf8'),
      ts.ScriptTarget.Latest,
      true
    ),
  }))
  .filter(({ source }) => {
    const first = source.statements[0];
    return (
      !!first &&
      ts.isExpressionStatement(first) &&
      ts.isStringLiteral(first.expression) &&
      first.expression.text === 'use server'
    );
  });

describe('unwrappedExports detector', () => {
  const check = (code: string) =>
    unwrappedExports(
      ts.createSourceFile('x.ts', code, ts.ScriptTarget.Latest, true)
    );

  it('accepts directly exported wrapped actions and type-only exports', () => {
    expect(
      check(`
        export async function a() { return serverAction('a', async () => ({ ok: true })); }
        export const b = async () => serverAction('b', async () => ({ ok: true }));
        export type { T } from './t';
        export { type U } from './u';
        export type V = string;
      `)
    ).toEqual([]);
  });

  it('flags unwrapped direct exports', () => {
    expect(check(`export async function a() { return 1; }`)).toEqual(['a']);
  });

  it('flags indirect and default exports', () => {
    expect(check(`async function foo() {} export { foo };`)).toHaveLength(1);
    expect(check(`async function foo() {} export { foo as bar };`)).toEqual([
      expect.stringContaining('bar'),
    ]);
    expect(check(`async function foo() {} export default foo;`)).toEqual([
      expect.stringContaining('default'),
    ]);
    expect(check(`export * from './other';`)).toHaveLength(1);
  });
});

describe("'use server' files go through serverAction", () => {
  it('finds the server action files', () => {
    expect(serverFiles.length).toBeGreaterThan(40);
  });

  it.each(serverFiles.filter((f) => !NOT_MIGRATED.has(f.rel)))(
    '$rel wraps every export in serverAction',
    ({ source }) => {
      expect(unwrappedExports(source)).toEqual([]);
    }
  );

  it('keeps the allowlist honest: every entry exists and still needs migrating', () => {
    const byPath = new Map(serverFiles.map((f) => [f.rel, f.source]));
    const stale = [...NOT_MIGRATED].filter((rel) => {
      const source = byPath.get(rel);
      return !source || unwrappedExports(source).length === 0;
    });
    expect(stale).toEqual([]);
  });
});
