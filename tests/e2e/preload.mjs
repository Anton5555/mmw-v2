// Goes into every Node process the browser tests start (NODE_OPTIONS=--import):
// migrations, seed, build and both servers. Plain .mjs: no TypeScript step.
import { appendFileSync } from 'node:fs';
import fs from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/* 1. No `.env*` file exists, so Next and dotenv never read real secrets. */

const isEnvFile = (file) => {
  if (typeof file !== 'string' && !(file instanceof URL) && !Buffer.isBuffer(file)) {
    return false;
  }
  const name = file instanceof URL ? fileURLToPath(file) : String(file);
  return /^\.env($|\.)/i.test(path.basename(name));
};

const missing = (file) =>
  Object.assign(new Error(`ENOENT: no such file or directory, '${file}'`), {
    code: 'ENOENT',
    errno: -2,
    path: String(file),
  });

function hide(target, names, answer) {
  for (const name of names) {
    const original = target[name];
    target[name] = function (file, ...rest) {
      if (isEnvFile(file)) return answer(file, rest);
      return original.call(this, file, ...rest);
    };
  }
}

hide(fs, ['existsSync'], () => false);
hide(fs, ['statSync', 'lstatSync'], (file, [options]) => {
  if (options?.throwIfNoEntry === false) return undefined;
  throw missing(file);
});
hide(fs, ['accessSync', 'readFileSync', 'openSync'], (file) => {
  throw missing(file);
});
hide(fs, ['stat', 'lstat', 'access', 'readFile', 'open'], (file, rest) => {
  process.nextTick(rest.at(-1), missing(file));
});
hide(fs.promises, ['stat', 'lstat', 'access', 'readFile', 'open'], (file) =>
  Promise.reject(missing(file))
);
syncBuiltinESMExports();

/* 2. Node reaches no other machine, and on this one only the allowed ports. */

const allowedPorts = new Set(
  (process.env.E2E_ALLOWED_PORTS ?? '').split(',').filter(Boolean).map(Number)
);
// Turbopack's build workers talk to the build on a free port, given as argv[2].
if (process.argv[1]?.split(path.sep).includes('.next')) {
  allowedPorts.add(Number(process.argv[2]));
}
const isLoopback = (host) =>
  host === 'localhost' || host === '::1' || /^(::ffff:)?127\./.test(host);

/** Host and port of a `socket.connect` call; null for a pipe (IPC). */
function tcpTarget([first, second]) {
  // `net.connect` passes its arguments already normalized, as an array.
  const options = Array.isArray(first) ? first[0] : first;
  if (typeof options === 'object' && options !== null) {
    if (options.path) return null;
    return { host: options.host || 'localhost', port: Number(options.port) };
  }
  if (typeof options === 'string' && Number.isNaN(Number(options))) return null;
  return {
    host: typeof second === 'string' ? second : 'localhost',
    port: Number(options),
  };
}

const connect = net.Socket.prototype.connect;
net.Socket.prototype.connect = function (...args) {
  const target = tcpTarget(args);
  if (!target || (isLoopback(target.host) && allowedPorts.has(target.port))) {
    return connect.apply(this, args);
  }

  const { host, port } = target;
  // Host and port only: a path or a body could carry a token.
  if (process.env.E2E_REFUSED_LOG) {
    appendFileSync(process.env.E2E_REFUSED_LOG, `${host}:${port}\n`);
  }
  const error = Object.assign(new Error(`connect ECONNREFUSED ${host}:${port}`), {
    code: 'ECONNREFUSED',
    syscall: 'connect',
    address: host,
    port,
  });
  // As with a real refusal, writes wait and the error arrives later.
  this.connecting = true;
  process.nextTick(() => {
    this.connecting = false;
    this.destroy(error);
  });
  return this;
};

/* 3. The clock starts at another date and keeps running. */

const offset = Number(process.env.E2E_CLOCK_OFFSET_MS ?? 0);
if (offset) {
  const RealDate = Date;
  const now = () => RealDate.now() + offset;
  const ShiftedDate = new Proxy(RealDate, {
    construct: (target, args, newTarget) =>
      Reflect.construct(target, args.length ? args : [now()], newTarget),
    apply: () => new RealDate(now()).toString(),
    get: (target, property, receiver) =>
      property === 'now' ? now : Reflect.get(target, property, receiver),
  });
  RealDate.prototype.constructor = ShiftedDate;
  globalThis.Date = ShiftedDate;
  // Next's 'use cache' compares timeOrigin + performance.now() with Date.now().
  Object.defineProperty(performance, 'timeOrigin', {
    value: performance.timeOrigin + offset,
    configurable: true,
  });
}
