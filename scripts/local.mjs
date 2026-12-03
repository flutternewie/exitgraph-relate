import http from 'node:http';
import { spawn } from 'node:child_process';
import { randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { readFile, realpath, rename, writeFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const hostname = '127.0.0.1';
const port = 4174;
const authority = `${hostname}:${port}`;
const origin = `http://${authority}`;
const root = fileURLToPath(new URL('../', import.meta.url));
const dist = await realpath(join(root, 'web', 'dist'));
const runs = join(root, 'local-runs');
const manifest = join(runs, 'local-launcher-completed.json');
const token = randomBytes(32).toString('base64url');
const publicFiles = new Set([
  'index.html',
  'mark.svg',
  'style.css',
  'viewer.js',
  'report.json',
  'recheck.html',
  'recheck.js',
  'recheck.css',
  'recheck-data.json',
  'query.html', 'query.js', 'query-worker.js', 'query.css', 'recheck-graph.json',
  'engine/relate.js', 'engine/relate_bg.wasm', 'engine/trap.js',
  'engine/snippets/relate-wasm-a53e75858bb6d8c3/js/opfs.js',
  'licenses/Relate-LICENSE.txt', 'licenses/Relate-THIRDPARTY.txt',
  'fonts/barlow-semi-condensed-600.woff2',
  'fonts/dm-sans.woff2',
  'fonts/Barlow-LICENSE.txt',
  'fonts/DM-Sans-LICENSE.txt',
]);
const types = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.woff2': 'font/woff2',
  '.wasm': 'application/wasm',
  '.txt': 'text/plain; charset=utf-8',
};
const commonHeaders = {
  'cache-control': 'no-store',
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
  'cross-origin-resource-policy': 'same-origin',
  'x-frame-options': 'DENY',
};
let state = { state: 'idle' };
let latest = null;
let draining = false;

function sendJson(res, code, value) {
  res.writeHead(code, { ...commonHeaders, 'content-type': types['.json'] });
  res.end(JSON.stringify(value));
}
function stateView() {
  return { ...state, token };
}
function validToken(value) {
  return (
    typeof value === 'string' &&
    Buffer.byteLength(value) === Buffer.byteLength(token) &&
    timingSafeEqual(Buffer.from(value), Buffer.from(token))
  );
}
async function loadFinished(directory) {
  if (!/^ui-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(directory)) {
    throw Error('Unknown local run.');
  }
  const filepath = join(runs, directory, 'report.json');
  const realRuns = await realpath(runs);
  if ((await realpath(filepath)) !== join(realRuns, directory, 'report.json'))
    throw Error('Invalid report path.');
  const data = await readFile(filepath);
  const report = JSON.parse(data);
  if (report.schemaVersion !== 1 || typeof report.runId !== 'string' || !report.stages?.length) {
    throw Error('The local recording is incomplete.');
  }
  return { data, runId: report.runId };
}
try {
  const { directory } = JSON.parse(await readFile(manifest, 'utf8'));
  latest = await loadFinished(directory);
  state = { state: 'done', runId: latest.runId };
} catch {
  // On first launch there is no locally completed run; the archive is still available.
}

function launch() {
  const directory = `ui-${randomUUID()}`;
  state = { state: 'running' };
  const child = spawn(process.execPath, ['src/run.mjs', 'demo', `local-runs/${directory}`], {
    cwd: root,
    shell: false,
    stdio: 'ignore',
    detached: process.platform !== 'win32',
  });
  let spawnFailed = false;
  child.once('error', () => {
    spawnFailed = true;
  });
  child.once('close', async (code) => {
    try {
      if (code !== 0) throw Error('Local run failed.');
      const result = await loadFinished(directory);
      const temporary = `${manifest}.${randomUUID()}.tmp`;
      await writeFile(temporary, JSON.stringify({ directory }), { mode: 0o600, flag: 'wx' });
      await rename(temporary, manifest);
      latest = result;
      state = { state: 'done', runId: result.runId };
    } catch {
      state = {
        state: 'failed',
        error: spawnFailed
          ? 'Could not start the local experiment.'
          : 'The experiment did not produce a complete recording. Inspect the local run directory and check Java, Chromium and the pinned dependencies.',
      };
    } finally {
      if (draining) closeListener();
    }
  });
}

async function handle(req, res) {
  if (req.headers.host !== authority || (req.headers.origin && req.headers.origin !== origin)) {
    return sendJson(res, 403, { error: 'Use the local ExitGraph origin.' });
  }
  if (!req.url.startsWith('/') || req.url.startsWith('//'))
    return sendJson(res, 404, { error: 'Unknown path.' });
  // Each route is matched literally. A request cannot supply a target realm, output path or executable.
  const path = req.url;
  if (path === '/api/lab' || path === '/api/lab/report') {
    if (req.headers['sec-fetch-site'] === 'cross-site')
      return sendJson(res, 403, { error: 'Same-origin request required.' });
    if (path === '/api/lab' && req.method === 'GET') return sendJson(res, 200, stateView());
    if (path === '/api/lab/report' && req.method === 'GET') {
      if (!latest) return sendJson(res, 404, { error: 'A local run has not completed yet.' });
      res.writeHead(200, {
        ...commonHeaders,
        'content-type': types['.json'],
        'x-exitgraph-source': 'local-recording',
      });
      return res.end(latest.data);
    }
    if (path !== '/api/lab' || req.method !== 'POST')
      return sendJson(res, 405, { error: 'Unsupported method.' });
    if (req.headers.origin !== origin || !validToken(req.headers['x-exitgraph-lab'])) {
      return sendJson(res, 403, { error: 'Open the local viewer to start an experiment.' });
    }
    if (
      req.headers['transfer-encoding'] ||
      (req.headers['content-length'] && req.headers['content-length'] !== '0')
    ) {
      return sendJson(res, 400, { error: 'This fixed experiment accepts no request body.' });
    }
    if (draining || state.state === 'running')
      return sendJson(res, 409, { error: 'Another local experiment is active.' });
    launch();
    return sendJson(res, 202, stateView());
  }
  if (req.method !== 'GET' && req.method !== 'HEAD')
    return sendJson(res, 405, { error: 'Unsupported method.' });
  const name = path === '/' ? 'index.html' : path.slice(1);
  if (!publicFiles.has(name)) return sendJson(res, 404, { error: 'Unknown public asset.' });
  const file = await realpath(join(dist, name));
  if (file !== join(dist, name)) return sendJson(res, 404, { error: 'Unknown public asset.' });
  const data = await readFile(file);
  res.writeHead(200, {
    ...commonHeaders,
    'content-type': types[extname(name)],
    ...(name === 'report.json' ? { 'x-exitgraph-local-launcher': 'enabled' } : {}),
  });
  res.end(req.method === 'HEAD' ? undefined : data);
}
const server = http.createServer((req, res) => {
  handle(req, res).catch(() => {
    if (!res.headersSent) sendJson(res, 500, { error: 'The local viewer could not complete this request.' });
    else res.end();
  });
});
server.once('error', (error) => {
  console.error(
    error.code === 'EADDRINUSE'
      ? `The local viewer port is already in use at ${origin}.`
      : 'The local viewer could not bind to its loopback address.',
  );
  process.exitCode = 1;
});
server.listen(port, hostname, () => console.log(`ExitGraph local viewer ${origin}`));
function closeListener() {
  server.close();
  server.closeIdleConnections();
}
function shutdown() {
  draining = true;
  // Hold our loopback port until the active child removes its private runtime.
  if (state.state !== 'running') closeListener();
}
process.once('SIGTERM', shutdown);
process.once('SIGINT', shutdown);
