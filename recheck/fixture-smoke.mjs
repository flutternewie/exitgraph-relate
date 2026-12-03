import assert from 'node:assert/strict';
import { startMaintenanceLab } from './fixture.mjs';
import { collect } from '../src/collect.mjs';
import { checkProbe } from '../src/decision.mjs';

const fixture = await startMaintenanceLab();
const { lab } = fixture;
function differences(before, after) {
  assert.deepEqual(before.issues, []);
  assert.deepEqual(after.issues, []);
  const prior = new Map(before.facts.map((f) => [f.target + '|' + f.path, f]));
  return after.facts
    .filter((f) => f.dataHash !== prior.get(f.target + '|' + f.path)?.dataHash)
    .map((f) => ({ label: f.label, target: f.target, path: f.path || '(realm)' }));
}
try {
  const baseline = fixture.journal();
  assert.equal(baseline.valid, true);
  assert.equal(baseline.revision, 0);
  const refs = new Map();
  for (const p of lab.policy()) {
    const ref = await lab.probe(p.user, p.app, 'legacy');
    refs.set(p.user + '/' + p.app, ref);
    assert.equal(checkProbe(ref, p, null, 'legacy').status, 'PASS');
    assert.equal(checkProbe(await lab.probe(p.user, p.app, 'local'), p, ref, 'local').status, 'PASS');
  }
  let snapshot = await collect(lab);
  const changes = [
    { kind: 'rotate', user: 'ada', holder: 'previous' },
    { kind: 'client-policy', app: 'reports' },
    { kind: 'realm-policy' },
    { kind: 'rotate', user: 'ben', holder: 'updated' },
  ];
  const deltas = [];
  for (const change of changes) {
    const next = await fixture.apply([change]),
      after = await collect(lab);
    assert.equal(next.valid, true);
    assert.ok(
      Object.isFrozen(next) && Object.isFrozen(next.events) && Object.isFrozen(next.events.at(-1)),
    );
    assert.deepEqual(Object.keys(next.events.at(-1)).sort(), ['kind', 'revision', 'target']);
    const changedFacts = differences(snapshot, after);
    const expectedLabels = {
      rotate: 'Credential metadata',
      'client-policy': 'OIDC client and flow bindings',
      'realm-policy': 'Realm authentication settings',
    };
    assert.deepEqual(
      changedFacts.map((f) => [f.label, f.target]),
      [[expectedLabels[change.kind], next.events.at(-1).target]],
    );
    deltas.push({ event: next.events.at(-1), changedFacts });
    snapshot = after;
  }
  assert.equal(fixture.journal().revision, 4);
  assert.equal(baseline.events.length, 0);
  const last = await lab.read('');
  assert.ok(last.notBefore > 0 && last.notBefore < Date.now() / 1000);
  const reports = await lab.read('clients?clientId=reports');
  const client = await lab.read('clients/' + reports[0].id);
  assert.ok(client.notBefore > 0 && client.notBefore < Date.now() / 1000);
  await lab.disable();
  assert.equal((await lab.read('identity-provider/instances/legacy')).enabled, false);
  const final = [];
  for (const p of lab.policy()) {
    const obs = await lab.probe(p.user, p.app, 'local');
    const status = checkProbe(obs, p, refs.get(p.user + '/' + p.app), 'local').status;
    assert.equal(status, p.user === 'ada' ? 'BLOCK' : 'PASS');
    final.push({ user: p.user, app: p.app, status });
  }
  const restored = await fixture.reset();
  assert.notEqual(restored.epoch, baseline.epoch);
  assert.deepEqual(restored.events, []);
  const healthy = await lab.probe('ada', 'projects', 'local');
  assert.equal(healthy.login, true);
  assert.equal((await lab.read('')).notBefore, 0);
  assert.equal((await lab.read('clients/' + client.id)).notBefore, 0);
  await assert.rejects(
    fixture.apply([
      { kind: 'client-policy', app: 'reports' },
      { kind: 'rotate', user: 'not-a-fixture-user', holder: 'updated' },
    ]),
  );
  assert.equal(fixture.journal().valid, false);
  assert.equal(fixture.journal().revision, 0);
  assert.equal((await lab.read('clients/' + client.id)).notBefore, 0);
  console.log(
    JSON.stringify(
      {
        keycloak: lab.version,
        chrome: lab.browserVersion,
        deltas,
        final,
        newEpoch: restored.epoch !== baseline.epoch,
        invalidJournalRejected: !fixture.journal().valid,
      },
      null,
      2,
    ),
  );
} finally {
  await fixture.stop();
}
