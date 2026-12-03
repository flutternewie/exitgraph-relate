import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { Graph } from '../src/graph.mjs';
import { hash } from '../src/config.mjs';
import { readScope, writeEvents } from './relations.mjs';
import { inspectWindow, tableScope } from './scope.mjs';
import { compareBarrier } from './methods.mjs';

const archive = new Graph(fileURLToPath(new URL('../evidence/exitgraph.rl', import.meta.url)), true);
const entry = archive.rows(
  'MATCH(s:Snapshot {enabled:true}) RETURN s.uid AS id,s.realm AS realm,s.issuer AS issuer,s.configHash AS h ORDER BY s.at DESC',
)[0];
// Reconstruct only the published normalized projections needed by the supported-profile guard.
function snapshot() {
  const facts = archive.sources(entry.id).map((f) => ({ ...f, path: f.path === '(realm)' ? '' : f.path }));
  const get = (label, target) =>
    facts.find((f) => f.label === label && (!target || target === f.target))?.value;
  const users = {},
    clients = {},
    scopeDefinitions = {},
    flowExecutions = {};
  for (const name of ['ada', 'ben']) {
    users[name] = {
      ...get('Exact user lookup', name)[0],
      credentials: get('Credential metadata', name),
      groups: get('Group memberships', name),
      links: get('Federated identity links', name),
      roles: get('Effective realm roles', name),
    };
  }
  for (const name of ['projects', 'reports']) clients[name] = get('OIDC client and flow bindings', name);
  for (const f of facts.filter((f) => f.label === 'Active client scope claim mappers'))
    scopeDefinitions[f.target] = f.value;
  for (const f of facts.filter((f) => f.label === 'Authentication flow requirements')) {
    flowExecutions[f.target] = f.value.map((e) =>
      e.authenticationConfig
        ? {
            ...e,
            configurationHash: facts.find((c) => c.path === 'authentication/config/' + e.authenticationConfig)
              .value.fingerprint,
          }
        : e,
    );
  }
  return {
    realm: entry.realm,
    baseUrl: new URL(entry.issuer).origin,
    idp: get('Identity provider switch'),
    provider: 'legacy',
    providerList: get('Available identity providers'),
    idpMappers: get('Broker attribute and role mappers'),
    flows: get('Flow definitions'),
    realmSettings: get('Realm authentication settings'),
    facts,
    configHash: entry.h,
    flowExecutions,
    scopeDefinitions,
    users,
    clients,
    policies: get('Declared business invariants'),
    bindings: get('Application account and action mappings'),
    issues: [],
    at: new Date().toISOString(),
  };
}
const stamp = { epoch: 'test-only-epoch', revision: 0, events: [], valid: true };
const events = [
  { revision: 1, kind: 'user-credential', target: 'ada' },
  { revision: 2, kind: 'oidc-client', target: 'reports' },
];
const later = { ...stamp, revision: 2, events };
function rehash(s) {
  for (const f of s.facts) f.dataHash = hash(f.value);
  s.configHash = hash(
    s.facts
      .map((f) => [f.target, f.path, f.status, f.dataHash])
      .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b))),
  );
}
test('source observations and unchanged targets can be corroborated', () => {
  const s = snapshot();
  assert.equal(inspectWindow(s, s, stamp, later).ok, true);
  const table = tableScope(s.policies, inspectWindow(s, s, stamp, later));
  assert.deepEqual(
    table.filter((r) => !r.dirty).map((r) => r.key),
    ['ben/projects'],
  );
});
test('incomplete collection, journal gaps, invalidated writers and mismatched epochs fail closed', () => {
  const s = snapshot();
  for (const c of [
    { ...later, epoch: 'another' },
    { ...later, valid: false },
    { ...later, revision: 1 },
    { ...later, events: [events[0], events[0]] },
  ])
    assert.equal(inspectWindow(s, s, stamp, c).ok, false);
  const bad = structuredClone(s);
  bad.facts[0].dataHash = 'unexpected';
  assert.equal(inspectWindow(s, bad, stamp, later).ok, false);
  assert.equal(inspectWindow(s, { ...s, issues: [{ path: 'uncollected' }] }, stamp, later).ok, false);
});
test('unexplained changes, including other fields on the same touched object, invalidate the entire scope', () => {
  const s = snapshot(),
    t = structuredClone(s);
  const fact = t.facts.find((f) => f.label === 'OIDC client and flow bindings' && f.target === 'reports');
  fact.value = { ...fact.value, redirectUris: ['http://127.0.0.1/another'] };
  rehash(t);
  const w = inspectWindow(s, t, stamp, later);
  assert.equal(w.ok, true);
  assert.equal(w.wider, true);
  assert.ok(tableScope(s.policies, w).every((r) => r.dirty));
});
test('Relate resolves user and app scope, including the overlap, and rejects missing dependency rows', () => {
  const s = snapshot(),
    g = new Graph(':memory:'),
    snap = g.put(s, 'test');
  writeEvents(g, snap, { events, wider: false }, later);
  const rows = readScope(g, snap, { events, wider: false }, later);
  assert.deepEqual(
    rows.map((r) => r.paths.length),
    [1, 2, 0, 1],
  );
  g.c.query('MATCH (p:Policy {uid:$id})-[r:CHECK_DEPENDS_ON]->(:App) DELETE r', {
    id: snap + '/Policy/ben/projects',
  });
  assert.throws(() => readScope(g, snap, { events, wider: false }, later), /incomplete/);
});
test('an event with the right cardinality must still point to the recorded owner', () => {
  const s = snapshot(),
    g = new Graph(':memory:'),
    snap = g.put(s, 'test'),
    w = { events, wider: false };
  writeEvents(g, snap, w, later);
  g.c.query(
    'MATCH (m:MaintenanceEvent {kind:$kind})-[r:TOUCHES]->(:Person),(u:Person {uid:$id}) DELETE r CREATE (m)-[:TOUCHES]->(u)',
    { kind: 'user-credential', id: snap + '/Person/ben' },
  );
  assert.throws(() => readScope(g, snap, w, later), /recorded target/);
});
test('an epoch or settings change at the acceptance boundary cannot authorize a switch', () => {
  const s = snapshot();
  assert.equal(compareBarrier(s.configHash, later, s, later), true);
  assert.equal(compareBarrier(s.configHash, later, s, { ...later, revision: 9 }), false);
  assert.equal(compareBarrier('other', later, s, later), false);
});
