import { createHash, randomBytes } from 'node:crypto';
import { createReadStream, createWriteStream, existsSync } from 'node:fs';
import { chmod, mkdir, mkdtemp, rename, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { execFile, spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';

export const version = '26.8.2';
const asset = `keycloak-${version}.zip`;
const checksum = '321ffee62ec28fab18fe885d8cd62cc814edce72a35cd062dc81b504c1a406b3';
const release = `https://github.com/keycloak/keycloak/releases/download/${version}/${asset}`;
const cache = fileURLToPath(new URL('./.cache/', import.meta.url));
const exec = promisify(execFile);
export const secret = () => randomBytes(32).toString('base64url');

async function verify(path) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  if (hash.digest('hex') !== checksum) throw Error('Keycloak distribution SHA-256 mismatch.');
}

export async function installRuntime() {
  const archive = process.env.EXITGRAPH_KEYCLOAK_ARCHIVE || join(cache, asset);
  if (!existsSync(archive)) {
    if (process.env.EXITGRAPH_KEYCLOAK_ARCHIVE) throw Error('The supplied Keycloak archive is missing.');
    await mkdir(dirname(archive), { recursive: true, mode: 0o700 });
    const temporary = `${archive}.${secret()}.part`;
    try {
      const response = await fetch(release, { signal: AbortSignal.timeout(240_000) });
      if (!response.ok) throw Error(`Keycloak download returned HTTP ${response.status}.`);
      await pipeline(
        Readable.fromWeb(response.body),
        createWriteStream(temporary, { mode: 0o600, flags: 'wx' }),
      );
      await verify(temporary);
      await rename(temporary, archive);
    } finally {
      await rm(temporary, { force: true });
    }
  }
  await verify(archive);
  return archive;
}

async function loopbackPort() {
  const server = createServer();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const port = server.address().port;
  await new Promise((resolve) => server.close(resolve));
  return port;
}

export async function launchRuntime() {
  const archive = await installRuntime();
  const dir = await mkdtemp(join(tmpdir(), 'exitgraph-lab-'));
  await chmod(dir, 0o700);
  let child;
  let startupError;
  async function stop() {
    if (child && child.exitCode === null && child.signalCode === null) {
      const exited = once(child, 'exit').catch(() => {});
      child.kill('SIGTERM');
      await Promise.race([exited, delay(6000, null, { ref: false })]);
      if (child.exitCode === null && child.signalCode === null) {
        child.kill('SIGKILL');
        await exited;
      }
    }
    await rm(dir, { recursive: true, force: true });
  }
  try {
    await exec('unzip', ['-q', archive, '-d', dir]);
    const port = await loopbackPort();
    const baseUrl = `http://127.0.0.1:${port}`;
    const adminClient = 'exitgraph-fixture-admin';
    const adminSecret = secret();
    const environment = {
      ...process.env,
      KC_BOOTSTRAP_ADMIN_CLIENT_ID: adminClient,
      KC_BOOTSTRAP_ADMIN_CLIENT_SECRET: adminSecret,
      JAVA_OPTS_KC_HEAP: '-Xms96m -Xmx448m',
    };
    const androidJdk = '/Applications/Android Studio.app/Contents/jbr/Contents/Home';
    if (!environment.JAVA_HOME && process.platform === 'darwin' && existsSync(androidJdk))
      environment.JAVA_HOME = androidJdk;
    const launcher = join(dir, `keycloak-${version}`, 'bin', 'kc.sh');
    child = spawn(
      launcher,
      [
        'start-dev',
        '--http-host=127.0.0.1',
        `--http-port=${port}`,
        `--hostname=${baseUrl}`,
        '--cache=local',
        '--log-level=warn',
      ],
      { env: environment, stdio: ['ignore', 'ignore', 'pipe'] },
    );
    child.on('error', () => {
      startupError = 'Keycloak could not start.';
    });
    // Keycloak error output may contain request metadata. Retain no raw server logs.
    child.stderr.resume();
    const end = Date.now() + 130_000;
    while (Date.now() < end) {
      if (startupError || child.exitCode !== null || child.signalCode !== null)
        throw Error(
          startupError ||
            `Keycloak exited at startup (${child.exitCode ?? child.signalCode}). Check Java and loopback permissions.`,
        );
      try {
        const res = await fetch(`${baseUrl}/realms/master/.well-known/openid-configuration`, {
          signal: AbortSignal.timeout(1000),
        });
        if (res.ok && (await res.json()).issuer === `${baseUrl}/realms/master`)
          return { dir, baseUrl, adminClient, adminSecret, stop };
      } catch {
        /* The listener is unavailable during initial augmentation. */
      }
      await delay(300);
    }
    throw Error('The pinned Keycloak server did not become ready in 130 seconds.');
  } catch (err) {
    await stop();
    throw err;
  }
}
