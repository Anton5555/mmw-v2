/**
 * `pnpm test:e2e`: a throwaway Postgres with two seeded databases, one build,
 * two servers and Playwright. Extra arguments go to `playwright test`.
 * `--reuse-build` keeps the last build (and its port) while writing tests.
 */
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import {
  closeSync,
  existsSync,
  mkdirSync,
  openSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from '@playwright/test';
import { Client } from 'pg';
import { testEnv } from '../env';
import { getFreePort, startThrowawayPostgres } from '../integration/postgres';
import { SERVERS, type ServerName } from './data';

const root = path.resolve(import.meta.dirname, '../..');
const logs = path.join(root, 'test-results', 'logs');
const refusedLog = path.join(logs, 'refused-hosts.log');
const buildInfo = path.join(root, '.next', 'e2e-build.json');
const preload = pathToFileURL(path.join(root, 'tests/e2e/preload.mjs')).href;

/** `/que-veo` and the profile ask TMDB on the server and handle the failure. */
const EXPECTED_REFUSED = ['api.themoviedb.org:443'];

const NEXT = 'node_modules/next/dist/bin/next';
const PRISMA = 'node_modules/prisma/build/index.js';
const PLAYWRIGHT = 'node_modules/@playwright/test/cli.js';

/** What a process needs from the machine. Never the whole shell. */
const SYSTEM_VARIABLES = new Set(
  [
    'PATH', 'PATHEXT', 'SYSTEMROOT', 'WINDIR', 'COMSPEC', 'TEMP', 'TMP', 'TMPDIR',
    'HOME', 'USERPROFILE', 'APPDATA', 'LOCALAPPDATA', 'PROGRAMDATA', 'PROGRAMFILES',
    'NUMBER_OF_PROCESSORS', 'LANG', 'TERM', 'CI', 'FORCE_COLOR',
    'PLAYWRIGHT_BROWSERS_PATH',
  ]
);
const systemEnv = Object.fromEntries(
  Object.entries(process.env).filter(([key]) => SYSTEM_VARIABLES.has(key.toUpperCase()))
);

/* Only what this run started is stopped: by pid, and the databases by handle. */

const children = new Set<ChildProcess>();
let postgres: Awaited<ReturnType<typeof startThrowawayPostgres>> | undefined;
let stopping = false;
let interrupted = false;

function killChildren() {
  stopping = true;
  for (const child of children) {
    if (!child.pid) continue;
    // With their own children: Next builds in worker processes.
    if (process.platform === 'win32') {
      spawnSync('taskkill', ['/pid', String(child.pid), '/t', '/f'], { stdio: 'ignore' });
    } else {
      try {
        process.kill(-child.pid, 'SIGKILL');
      } catch {
        // Not a group leader (Playwright shares the terminal), or already gone.
        child.kill('SIGKILL');
      }
    }
  }
  children.clear();
}

async function cleanUp() {
  killChildren();
  if (!interrupted) await postgres?.stop();
}

// `main` then fails on its own. No `process.exit`: it would cut off the stop of Postgres.
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGBREAK'] as const) {
  process.on(signal, () => {
    // On these two, embedded-postgres stops its server itself. A second stop at
    // the same time fails on Windows.
    interrupted ||= signal === 'SIGINT' || signal === 'SIGTERM';
    process.exitCode = 130;
    killChildren();
  });
}
process.on('exit', killChildren);

/** Starts a Node program; its output goes to a log file, or to the terminal. */
type Env = Record<string, string | undefined>;

function start(args: string[], env: Env, log?: string) {
  if (stopping) throw new Error('Interrupted');
  const out = log ? openSync(path.join(logs, `${log}.log`), 'w') : undefined;
  const child = spawn(process.execPath, args, {
    cwd: root,
    env: env as NodeJS.ProcessEnv,
    stdio: out === undefined ? 'inherit' : ['ignore', out, out],
    detached: process.platform !== 'win32' && out !== undefined,
  });
  if (out !== undefined) closeSync(out);
  children.add(child);
  const exited = new Promise<number>((resolve, reject) => {
    child.on('error', reject);
    child.on('exit', (code) => {
      children.delete(child);
      resolve(code ?? 1);
    });
  });
  return { child, exited };
}

async function run(args: string[], env: Env, log: string) {
  const code = await start(args, env, log).exited;
  if (code !== 0) {
    const output = readFileSync(path.join(logs, `${log}.log`), 'utf8');
    throw new Error(`${log} failed (exit ${code}):\n${output.slice(-4000)}`);
  }
}

async function timed<T>(phase: string, work: () => Promise<T>) {
  const from = performance.now();
  const result = await work();
  console.log(`[e2e] ${phase}: ${((performance.now() - from) / 1000).toFixed(1)} s`);
  return result;
}

async function assertBrowserInstalled() {
  try {
    const browser = await chromium.launch();
    await browser.close();
  } catch (error) {
    if (!String(error).includes("Executable doesn't exist")) throw error;
    throw new Error(
      'The test browser is missing. Install it with:\n  pnpm exec playwright install --only-shell chromium'
    );
  }
}

/** A free port that is not the dev server's. */
async function appPort() {
  let port = await getFreePort();
  while (port === 3000) port = await getFreePort();
  return port;
}

async function waitFor(url: string, server: ChildProcess, log: string) {
  const until = performance.now() + 60_000;
  while (server.exitCode === null && performance.now() < until) {
    const response = await fetch(`${url}/sign-in`).catch(() => null);
    if (response?.ok) return;
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error(`The server at ${url} did not start. See test-results/logs/${log}.log`);
}

async function main() {
  const args = process.argv.slice(2).filter((arg) => arg !== '--');
  const reuseBuild = args.includes('--reuse-build');
  const playwrightArgs = args.filter((arg) => arg !== '--reuse-build');

  await assertBrowserInstalled();
  rmSync(logs, { recursive: true, force: true });
  mkdirSync(logs, { recursive: true });

  if (reuseBuild && !existsSync(buildInfo)) {
    throw new Error('There is no build to reuse: run once without --reuse-build.');
  }
  // NEXT_PUBLIC_APP_URL is inlined at build time, so the port comes first.
  const ports: Record<ServerName, number> = {
    season: reuseBuild
      ? (JSON.parse(readFileSync(buildInfo, 'utf8')) as { port: number }).port
      : await appPort(),
    yearEnd: await appPort(),
  };
  const url = (name: ServerName) => `http://localhost:${ports[name]}`;

  postgres = await timed('start Postgres', () => startThrowawayPostgres('mmw-e2e-pg-'));
  const databaseUrl = (name: ServerName) => postgres!.url(SERVERS[name].database);

  /** The environment of every process but Playwright's. */
  const appEnv = (name: ServerName, allowedPorts: number[]): Env => ({
    ...systemEnv,
    ...testEnv,
    // As on Vercel. The browser stays in Argentina time, so a date that is read in
    // local time differs between the two, as it does for a member.
    TZ: 'UTC',
    DATABASE_URL: databaseUrl(name),
    DIRECT_URL: databaseUrl(name),
    APP_URL: url('season'),
    NEXT_PUBLIC_APP_URL: url('season'),
    NODE_OPTIONS: `--import=${preload}`,
    E2E_ALLOWED_PORTS: allowedPorts.join(','),
    E2E_REFUSED_LOG: refusedLog,
    E2E_CLOCK_OFFSET_MS: String(Date.parse(SERVERS[name].now) - Date.now()),
    // Belt and braces: the preload already hides every `.env*`.
    __NEXT_PROCESSED_ENV: 'true',
    DOTENV_CONFIG_PATH: path.join(logs, 'no-env-file'),
    NEXT_TELEMETRY_DISABLED: '1',
    // Turn off the telemetry of the Sentry build plugin and of the CLI it asks.
    SENTRY_URL: 'http://localhost',
    SENTRY_CLI_NO_TELEMETRY: '1',
    // sentry-cli is a native program: the preload does not reach it.
    SENTRY_LOAD_DOTENV: '0',
    CHECKPOINT_DISABLE: '1',
  });

  await timed('create and migrate the databases', async () => {
    await postgres!.createDatabase(SERVERS.season.database);
    await run([PRISMA, 'migrate', 'deploy'], appEnv('season', [postgres!.port]), 'migrate');
    // A copy is much faster than migrating twice.
    const client = new Client({ connectionString: postgres!.url('postgres') });
    await client.connect();
    await client.query(
      `CREATE DATABASE ${SERVERS.yearEnd.database} TEMPLATE ${SERVERS.season.database}`
    );
    await client.end();
  });

  const seed = (name: ServerName) =>
    timed(`seed ${name}`, () =>
      run(
        ['--import', 'tsx', 'tests/e2e/seed.ts', name],
        appEnv(name, [postgres!.port]),
        `seed-${name}`
      )
    );
  const build = () =>
    timed('build', async () => {
      await run([NEXT, 'build'], appEnv('season', [postgres!.port]), 'build');
      writeFileSync(buildInfo, JSON.stringify({ port: ports.season }));
    });
  await timed('seed and build', () =>
    Promise.all([seed('season'), seed('yearEnd'), reuseBuild ? null : build()])
  );

  await timed('start the servers', () =>
    Promise.all(
      (['season', 'yearEnd'] as const).map((name) => {
        const env = {
          ...appEnv(name, [postgres!.port, ports[name]]),
          // Better Auth's base URL is the season server's.
          BETTER_AUTH_TRUSTED_ORIGINS: url(name),
        };
        const server = start(
          [NEXT, 'start', '-p', String(ports[name]), '-H', 'localhost'],
          env,
          `server-${name}`
        );
        return waitFor(url(name), server.child, `server-${name}`);
      })
    )
  );

  const testsPassed = await timed('tests', async () => {
    const tests = start([PLAYWRIGHT, 'test', ...playwrightArgs], {
      ...systemEnv,
      E2E_SEASON_URL: url('season'),
      E2E_YEAREND_URL: url('yearEnd'),
      E2E_SEASON_DATABASE_URL: databaseUrl('season'),
      E2E_YEAREND_DATABASE_URL: databaseUrl('yearEnd'),
    });
    return (await tests.exited) === 0;
  });

  const refused = existsSync(refusedLog)
    ? [...new Set(readFileSync(refusedLog, 'utf8').split('\n').filter(Boolean))]
    : [];
  const unexpected = refused.filter((host) => !EXPECTED_REFUSED.includes(host));
  if (unexpected.length > 0) {
    console.error(
      `[e2e] The app tried to reach ${unexpected.join(', ')}. ` +
        'It was refused; only TMDB is expected.'
    );
  }

  return testsPassed && unexpected.length === 0 ? 0 : 1;
}

main()
  .catch((error) => {
    if (!stopping) console.error(error instanceof Error ? error.message : error);
    return 1;
  })
  .then(async (code) => {
    process.exitCode ||= code;
    await cleanUp();
  });
