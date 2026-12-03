import assert from 'node:assert/strict';
import { request } from 'node:http';
import { setTimeout as delay } from 'node:timers/promises';

const origin = 'http://127.0.0.1:4174';
const observe = process.argv.includes('--observe');
function call(path, method = 'GET', headers = {}, body) {
  return new Promise((resolve, reject) => {
    const req = request(origin + path, { method, headers }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () =>
        resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks).toString() }),
      );
    });
    req.on('error', reject);
    req.end(body);
  });
}
const stage = (value) => JSON.parse(value.body);
assert.equal((await call('/')).status, 200);
const archive = await call('/report.json');
assert.equal(archive.headers['x-exitgraph-local-launcher'], 'enabled');
assert.equal(archive.headers['cache-control'], 'no-store');
assert.equal((await call('/api/lab', 'GET', { host: 'foreign.invalid' })).status, 403);
assert.equal((await call('/api/lab', 'GET', { origin: 'https://foreign.invalid' })).status, 403);
assert.equal((await call('/api/lab', 'POST', { origin })).status, 403);
assert.equal((await call('/.git/config')).status, 404);
assert.equal((await call('/lab/realm.mjs')).status, 404);
const initial = stage(await call('/api/lab'));
const authorized = { origin, 'x-exitgraph-lab': initial.token };
assert.equal((await call('/api/lab', 'POST', { 'x-exitgraph-lab': initial.token })).status, 403);
assert.equal(
  (await call('/api/lab', 'POST', { ...authorized, origin: 'https://foreign.invalid' })).status,
  403,
);
assert.equal((await call('/api/lab', 'POST', { ...authorized, 'content-length': '2' }, '{}')).status, 400);
assert.equal((await call('/api/lab?target=extra', 'POST', authorized)).status, 405);
if (!observe) {
  assert.notEqual(initial.state, 'running', 'An existing job is active; use --observe to inspect it.');
  assert.equal((await call('/api/lab', 'POST', authorized)).status, 202);
}
const deadline = Date.now() + 240_000;
let running = false,
  finished;
while (Date.now() < deadline) {
  const s = stage(await call('/api/lab'));
  if (s.state === 'running' && !running) {
    assert.equal((await call('/api/lab', 'POST', authorized)).status, 409);
    running = true;
  }
  if (s.state === 'failed') throw Error(s.error);
  if (s.state === 'done' && (running || observe)) {
    finished = s;
    break;
  }
  await delay(350);
}
assert.ok(finished, 'No completed job appeared before the deadline.');
const recorded = await call('/api/lab/report');
assert.equal(recorded.status, 200);
assert.equal(recorded.headers['x-exitgraph-source'], 'local-recording');
assert.equal(recorded.headers['cache-control'], 'no-store');
const report = stage(recorded);
assert.equal(report.runId, finished.runId);
assert.notEqual(report.runId, stage(archive).runId);
assert.equal(report.stages.at(-1).id, 'after');
assert.equal(report.stages.at(-1).status, 'PASS');
console.log(
  JSON.stringify({
    hostOriginTokenChecks: 'passed',
    fixedInputChecks: 'passed',
    overlappingRequest: running ? 'rejected' : 'completed before observation',
    archive: stage(archive).runId,
    localRecording: report.runId,
    after: report.stages.at(-1).status,
  }),
);
