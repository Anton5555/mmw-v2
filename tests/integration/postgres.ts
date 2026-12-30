import { mkdtempSync, rmSync } from 'node:fs';
import { createServer, type AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import EmbeddedPostgres from 'embedded-postgres';

export function getFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address() as AddressInfo;
      server.close(() => resolve(port));
    });
  });
}

/**
 * A throwaway PostgreSQL (npm `embedded-postgres`, real Postgres binaries, no
 * Docker) in a temporary folder. `stop` removes both.
 */
export async function startThrowawayPostgres(prefix: string) {
  const dataDir = mkdtempSync(path.join(tmpdir(), prefix));
  const port = await getFreePort();
  const server = new EmbeddedPostgres({
    databaseDir: path.join(dataDir, 'data'),
    user: 'postgres',
    password: 'postgres',
    port,
    persistent: false,
    // Without this, initdb on Windows picks WIN1252 and rejects emoji
    // (production and CI are UTF8).
    initdbFlags: ['--encoding=UTF8', '--locale=C'],
    onLog: () => {},
    onError: () => {},
  });

  // Never throws: on Windows the files stay locked until Postgres has exited.
  const remove = () => {
    try {
      rmSync(dataDir, { recursive: true, force: true, maxRetries: 10 });
    } catch {
      console.warn(`Could not remove ${dataDir}`);
    }
  };
  // Also when the process is interrupted, even while Postgres is still starting.
  process.once('exit', remove);

  const stop = async () => {
    await server.stop().catch(() => {});
    remove();
  };

  try {
    await server.initialise();
    await server.start();
  } catch (error) {
    await stop();
    throw error;
  }

  return {
    port,
    stop,
    createDatabase: (name: string) => server.createDatabase(name),
    url: (database: string) =>
      `postgresql://postgres:postgres@127.0.0.1:${port}/${database}`,
  };
}
