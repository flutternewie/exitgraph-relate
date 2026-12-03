import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { collect } from '../src/collect.mjs';
import { Graph } from '../src/graph.mjs';
import { iso, keyOf } from '../src/config.mjs';
import { adjudicate } from '../src/oracle.mjs';
import { checkProbe } from '../src/decision.mjs';
import { startMaintenanceLab } from './fixture.mjs';
import { PAIRS, arms, inspectWindow, methodNames, unique } from './scope.mjs';
import { writeEvents, PATH_QUERY, LINEAGE_QUERY } from './relations.mjs';
import { compareBarrier, runArm, previewReceipt, guardReady } from './methods.mjs';
import { root, candidate, bytesDigest } from './seal.mjs';

const [split = 'development', dest, scenario = 'changed-client'] = process.argv.slice(2);
const rehearsal = split === 'rehearse';
if (!['development', 'heldout', 'rehearse'].includes(split))
  throw Error('Choose rehearse, development or heldout.');
const examples = {
  'changed-client': [{ kind: 'client-policy', app: 'reports' }],
  'previous-password': [{ kind: 'rotate', user: 'ben', holder: 'previous' }],
};
if (rehearsal && !Object.hasOwn(examples, scenario))
  throw Error('Choose changed-client or previous-password.');
const output = resolve(dest || join(root, 'local-runs', 'recheck-' + Date.now()));
const input = rehearsal
  ? Buffer.from(JSON.stringify([{ id: scenario, changes: examples[scenario] }]))
  : await readFile(join(root, 'evaluation/recheck/cases', split + '.json'));
const inputSHA256 = bytesDigest(input);
const implementation = candidate(),
  runId = 'recheck-' + randomUUID().slice(0, 12);
if (split === 'heldout') {
  const seal = JSON.parse(await readFile(join(root, 'evaluation/recheck/freeze.json'), 'utf8'));
  if (seal.inputSHA256 !== inputSHA256 || seal.implementationSHA256 !== implementation.sha256)
    throw Error('Sealed implementation or input differs. Use the released revision for replication.');
}
await mkdir(dirname(output), { recursive: true });
await mkdir(output);
async function save(path, value) {
  await writeFile(join(output, path), JSON.stringify(value, null, 2) + '\n', { flag: 'wx' });
}
function gitRef() {
  for (const cmd of ['git', '/Applications/GitHub Desktop.app/Contents/Resources/app/git/bin/git']) {
    try {
      return execFileSync(cmd, ['rev-parse', 'HEAD'], {
        cwd: root,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
      }).trim();
    } catch {}
  }
  return 'archive';
}
const started = iso();
await save('environment.json', {
  runId,
  split,
  started,
  sourceCommit: gitRef(),
  implementationSHA256: implementation.sha256,
  inputSHA256,
  node: process.version,
  platform: process.platform,
  arch: process.arch,
});
const cases = JSON.parse(input);
if (
  !Array.isArray(cases) ||
  new Set(cases.map((c) => c.id)).size !== cases.length ||
  (split === 'heldout' && cases.length !== 8)
)
  throw Error('Invalid case partition.');
async function probeAll(lab, route) {
  const records = [];
  for (const key of PAIRS) {
    const [user, app] = key.split('/');
    records.push(await lab.probe(user, app, route));
  }
  return records;
}
async function evaluateCase(fixture, c, index) {
  const { lab } = fixture,
    folder = 'case-' + String(index + 1).padStart(2, '0');
  await mkdir(join(output, folder));
  await fixture.reset();
  const start = performance.now(),
    earlier = fixture.journal(),
    before = await collect(lab);
  const mark = (obs, phase) => ({
    ...obs,
    phase,
    epoch: earlier.epoch,
    revision: earlier.revision,
    configHash: before.configHash,
  });
  const references = (await probeAll(lab, 'legacy')).map((r) => mark(r, 'broker'));
  const initial = (await probeAll(lab, 'local')).map((r) => mark(r, 'initial-local'));
  const check = await collect(lab);
  if (!compareBarrier(before.configHash, earlier, check, fixture.journal()))
    throw Error('Initial settings changed while collecting the first rehearsal.');
  for (const key of PAIRS) {
    const p = unique(before.policies, key),
      b = unique(references, key),
      l = unique(initial, key);
    if (
      !p ||
      checkProbe(b, p, null, 'legacy').status !== 'PASS' ||
      checkProbe(l, p, b, 'local').status !== 'PASS'
    )
      throw Error('Initial authorized broker/local checks failed for ' + key);
  }
  const initialMs = performance.now() - start;
  // Only the private fixture driver receives the scenario. No method receives the holder field.
  await fixture.apply(c.changes);
  const current = await collect(lab),
    later = fixture.journal();
  const window = inspectWindow(before, current, earlier, later);
  const graphStart = performance.now(),
    graph = new Graph(join(output, folder, 'recheck.rl'));
  const oldSnap = graph.put(before, 'initial'),
    snap = graph.put(current, 'maintenance');
  graph.observe(oldSnap, 'broker', references, before.configHash);
  graph.observe(oldSnap, 'initial-local', initial, before.configHash);
  if (window.ok) writeEvents(graph, snap, window, later);
  const graphBuildMs = performance.now() - graphStart;
  const reader = Object.fromEntries(
    ['idp', 'users', 'apps', 'realm', 'baseUrl', 'read', 'policy', 'appFacts', 'probe'].map((k) => [
      k,
      lab[k],
    ]),
  );
  const ctx = {
    lab: reader,
    journal: fixture.journal,
    graph,
    oldSnap,
    snap,
    before,
    current,
    earlier,
    later,
    references,
    initial,
    window,
  };
  const methods = {},
    order = rehearsal ? ['graph'] : arms.map((_, i) => arms[(i + index) % arms.length]);
  for (const arm of order) methods[arm] = await runArm(arm, ctx);
  methods.graph.elapsedMs += Math.round(graphBuildMs * 1000) / 1000;
  const perArm = Object.fromEntries(
    order.map((a) => [
      a,
      {
        disposition: methods[a].disposition,
        calls: methods[a].calls,
        confirmations: methods[a].confirmations,
        elapsedMs: methods[a].elapsedMs,
      },
    ]),
  );
  const observedBeforeOracle = iso();
  await save(folder + '/predictions.json', {
    id: c.id,
    observedBeforeOracle,
    changes: window.events,
    priorStamp: earlier,
    currentStamp: later,
    window,
    baseline: references,
    initial,
    priorHash: before.configHash,
    currentHash: current.configHash,
    snap,
    order,
    methods,
  });
  const barrier = await collect(lab);
  const stable = compareBarrier(current.configHash, later, barrier, fixture.journal());
  if (rehearsal) {
    if (!stable || !guardReady(methods.graph, ctx)) {
      graph.flush();
      const stale = !stable || methods.graph.disposition === 'READY';
      return {
        id: c.id,
        disposition: stale ? 'VERIFY' : methods.graph.disposition,
        applied: false,
        providerEnabled: barrier.idp?.enabled ?? null,
        reason: stale ? 'Current settings, journal or receipt validity changed.' : methods.graph.reason,
        rows: methods.graph.rows,
        rechecks: methods.graph.calls,
        postChecks: 0,
        store: folder + '/recheck.rl',
      };
    }
  } else if (!stable) throw Error('Last-read barrier invalid before the isolated oracle.');
  await lab.disable();
  const after = await collect(lab),
    afterSnap = graph.put(after, 'oracle');
  const records = await probeAll(lab, 'local');
  const oracle = adjudicate(before.policies, references, records, lab.issuer);
  const switchOK =
    after.idp?.enabled === false &&
    after.issues.length === 0 &&
    lab.users.every((user) =>
      after.users[user]?.links?.some(
        (l) =>
          l.identityProvider === lab.idp &&
          current.users[user].links.some(
            (old) => old.identityProvider === l.identityProvider && old.userId === l.userId,
          ),
      ),
    );
  // The administrative switch and any unrelated settings drift are checked independently of the oracle receipts.
  const normalizeFacts = (s) =>
    s.facts
      .map((f) => {
        let v = f.value;
        if (f.path === 'identity-provider/instances/' + s.provider && v) v = { ...v, enabled: 0 };
        if (f.path.startsWith('identity-provider/instances?') && Array.isArray(v))
          v = v.map((x) => (x.alias === s.provider ? { ...x, enabled: 0 } : x));
        return JSON.stringify([f.path, f.target, f.status, v]);
      })
      .sort()
      .join('\n');
  if (!switchOK || normalizeFacts(current) !== normalizeFacts(after)) oracle.truth = 'INDETERMINATE';
  graph.observe(afterSnap, 'post', records, after.configHash);
  graph.flush();
  const lineage = graph.rows(LINEAGE_QUERY, { snap });
  await save(folder + '/oracle.json', {
    id: c.id,
    at: iso(),
    postHash: after.configHash,
    switchOK,
    oracle,
    records,
    lineage,
  });
  const rows = methods.graph.rows.map((r) => {
    const o = unique(oracle.rows, keyOf(r)),
      post = unique(records, keyOf(r));
    return {
      user: r.user,
      app: r.app,
      decision: r.decision,
      reason: r.reason,
      executed: r.executed,
      observedStatus: r.observedStatus,
      postStatus: o?.status || 'VERIFY',
      originalAt: r.originalAt,
      paths: r.paths,
      original: r.original,
      rechecked: r.rechecked,
      post: previewReceipt(post),
    };
  });
  if (rehearsal)
    return {
      id: c.id,
      disposition: methods.graph.disposition,
      applied: true,
      providerEnabled: after.idp?.enabled ?? null,
      verifiedAfter: oracle.truth === 'SAFE',
      outcome: oracle.truth,
      rows,
      rechecks: methods.graph.calls,
      postChecks: records.length,
      store: folder + '/recheck.rl',
    };
  console.log(c.id, perArm.full.calls, perArm.scoped.calls, perArm.graph.calls, oracle.truth);
  return {
    id: c.id,
    folder,
    changes: later.events.slice(earlier.revision),
    truth: oracle.truth,
    arms: perArm,
    rows,
    scopeComplete: window.ok,
    elapsedMs: Math.round(performance.now() - start),
    initialMs: Math.round(initialMs),
    shared: { broker: references.length, initialLocal: initial.length, post: records.length },
    query: PATH_QUERY,
    parameters: { snap },
    snapshot: snap,
    store:
      'evaluation/recheck/runs/' +
      (split === 'heldout' ? 'first' : 'development') +
      '/' +
      folder +
      '/recheck.rl',
  };
}
function total(cases, arm) {
  const sum = (fn) => cases.reduce((s, c) => s + fn(c, c.arms[arm]), 0);
  return {
    calls: sum((_, a) => a.calls),
    confirmations: sum((_, a) => a.confirmations),
    elapsedMs: Math.round(sum((_, a) => a.elapsedMs)),
    falseApprovals: sum((c, a) => Number(c.truth === 'UNSAFE' && a.disposition === 'READY')),
    unnecessaryHolds: sum((c, a) => Number(c.truth === 'SAFE' && a.disposition !== 'READY')),
    safeCompletions: sum((c, a) => Number(c.truth === 'SAFE' && a.disposition === 'READY')),
    unresolved: sum((_, a) => Number(a.disposition === 'VERIFY')),
  };
}
let fixture;
try {
  fixture = await startMaintenanceLab();
  const results = [];
  for (const [i, c] of cases.entries()) results.push(await evaluateCase(fixture, c, i));
  if (rehearsal) {
    const result = results[0];
    await save('rehearsal.json', { runId, ...result });
    console.log(
      JSON.stringify({
        disposition: result.disposition,
        applied: result.applied,
        providerEnabled: result.providerEnabled,
        rechecks: result.rechecks,
        postChecks: result.postChecks,
        verifiedAfter: result.verifiedAfter,
        output,
      }),
    );
  } else {
    const totals = {
      cases: results.length,
      safe: results.filter((r) => r.truth === 'SAFE').length,
      unsafe: results.filter((r) => r.truth === 'UNSAFE').length,
      arms: Object.fromEntries(arms.map((a) => [a, total(results, a)])),
      common: Object.fromEntries(
        ['broker', 'initialLocal', 'post'].map((k) => [k, results.reduce((n, c) => n + c.shared[k], 0)]),
      ),
    };
    const g = totals.arms.graph;
    const beats = (a) =>
      g.calls < a.calls &&
      g.falseApprovals === 0 &&
      g.unresolved <= a.unresolved &&
      g.safeCompletions >= a.safeCompletions &&
      totals.safe + totals.unsafe === totals.cases &&
      totals.safe > 0 &&
      totals.unsafe > 0;
    const summary = {
      version: 1,
      runId,
      generatedAt: iso(),
      split,
      methodNames,
      implementationSHA256: implementation.sha256,
      inputSHA256,
      keycloak: fixture.lab.version,
      browser: fixture.lab.browserVersion,
      totals,
      claims: { overWholeScope: beats(totals.arms.full), overChangeAware: beats(totals.arms.scoped) },
      cases: results,
    };
    await save('summary.json', summary);
    console.log(JSON.stringify({ totals, claims: summary.claims }));
  }
} catch (e) {
  await save('failure.json', {
    at: iso(),
    name: e.name,
    message: String(e.message).split('\n')[0].slice(0, 350),
  });
  throw e;
} finally {
  await fixture?.stop();
}
