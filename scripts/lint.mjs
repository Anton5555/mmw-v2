// `pnpm lint`: oxlint, then ESLint for the rule oxlint lacks. ESLint runs even
// when oxlint fails, so one run shows every error; the exit code is non-zero if
// either failed. Plain Node, so it behaves the same under bash and cmd.exe
// (pnpm runs scripts through cmd.exe on Windows).
import { spawnSync } from 'node:child_process';

const run = (cmd, args) =>
  spawnSync(cmd, args, { stdio: 'inherit', shell: process.platform === 'win32' }).status ?? 1;

const oxlint = run('oxlint', []);
const eslint = run('eslint', ['.']);
process.exit(oxlint || eslint);
