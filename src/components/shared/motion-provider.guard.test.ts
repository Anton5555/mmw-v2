import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * `MotionProvider` is not in the root layout, so that pages with nothing to
 * animate don't download `motion`. A component that animates wraps itself,
 * or "reduce motion" is silently ignored.
 */
const SRC = path.resolve(__dirname, '../..');

const IMPORTS_MOTION =
  /import\s*\{[^}]*\bmotion\b[^}]*\}\s*from\s*['"]motion\/react['"]/;

const animatedFiles = readdirSync(SRC, { recursive: true, encoding: 'utf8' })
  .filter((file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file))
  .map((file) => ({
    rel: file.split(path.sep).join('/'),
    code: readFileSync(path.join(SRC, file), 'utf8'),
  }))
  .filter(({ code }) => IMPORTS_MOTION.test(code));

describe('components that use motion wrap themselves in MotionProvider', () => {
  it('finds the animated files', () => {
    expect(animatedFiles.length).toBeGreaterThan(0);
  });

  it.each(animatedFiles)('$rel uses <MotionProvider>', ({ code }) => {
    expect(code.includes('<MotionProvider>')).toBe(true);
  });
});
