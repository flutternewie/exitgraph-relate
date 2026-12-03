import { PAIRS } from './scope.mjs';
import { keyOf } from '../src/config.mjs';

// Existing Person, App, Policy and Observation nodes originate in read-only Keycloak and app collection.
export const PATH_QUERY = `MATCH (s:Snapshot {uid:$snap})-[:HAS_MAINTENANCE]->(m:MaintenanceEvent)-[:TOUCHES]->(d:Entry)
MATCH (s)-[:SCOPES]->(u:Person)-[:MUST_RETAIN]->(p:Policy)-[:CHECK_DEPENDS_ON]->(d)
RETURN u.name AS user,p.app AS app,m.kind AS change,m.target AS dependency,m.revision AS revision
ORDER BY user,app,revision`;
const allDependencies = `MATCH (s:Snapshot {uid:$snap})-[:SCOPES]->(u:Person)-[:MUST_RETAIN]->(p:Policy)-[:FOR_APP]->(a:App)
CREATE (p)-[:CHECK_DEPENDS_ON]->(s),(p)-[:CHECK_DEPENDS_ON]->(u),(p)-[:CHECK_DEPENDS_ON]->(a)`;
function expectedEvents(window, stamp) {
  const rows = [...window.events];
  if (window.wider)
    rows.push({ kind: 'unexplained-drift', target: 'Whole scope', revision: stamp.revision + 1 });
  return rows;
}
function targetId(snap, e) {
  return e.kind === 'user-credential'
    ? snap + '/Person/' + e.target
    : e.kind === 'oidc-client'
      ? snap + '/App/' + e.target
      : snap;
}
export function writeEvents(graph, snap, window, stamp) {
  const rows = expectedEvents(window, stamp);
  graph.transaction(() => {
    graph.c.query(allDependencies, { snap });
    for (const e of rows) {
      const target = targetId(snap, e);
      const q = `MATCH (s:Snapshot {uid:$snap}),(d:Entry {uid:$target})
        CREATE (s)-[:HAS_MAINTENANCE]->(m:Entry:MaintenanceEvent)-[:TOUCHES]->(d)
        SET m.uid=$id,m.kind=$kind,m.target=$label,m.revision=$rev,m.epoch=$epoch RETURN m.uid AS id`;
      const out = graph.rows(q, {
        snap,
        target,
        id: snap + '/change/' + e.revision,
        kind: e.kind,
        label: e.target,
        rev: e.revision,
        epoch: stamp.epoch,
      });
      if (out.length !== 1) throw Error('An owned maintenance target could not be bound in Relate.');
    }
  });
}
export function readScope(graph, snap, window, stamp) {
  const expected = expectedEvents(window, stamp);
  const counts = graph.rows(
    `MATCH (s:Snapshot {uid:$snap})-[:SCOPES]->(u:Person)-[:MUST_RETAIN]->(p:Policy)-[:CHECK_DEPENDS_ON]->(d:Entry)
    RETURN u.name AS user,p.app AS app,collect(d.uid) AS dependencies ORDER BY user,app`,
    { snap },
  );
  const links = graph.rows(
    `MATCH (:Snapshot {uid:$snap})-[:HAS_MAINTENANCE]->(m:MaintenanceEvent)-[:TOUCHES]->(d:Entry)
    RETURN m.kind AS kind,m.target AS target,m.revision AS revision,m.epoch AS epoch,d.uid AS actual ORDER BY revision`,
    { snap },
  );
  if (
    counts.length !== 4 ||
    counts.some(
      (r, i) =>
        keyOf(r) !== PAIRS[i] ||
        r.dependencies.length !== 3 ||
        ![snap, snap + '/Person/' + r.user, snap + '/App/' + r.app].every((id) =>
          r.dependencies.includes(id),
        ),
    ) ||
    links.length !== expected.length
  )
    throw Error('The persisted verification dependency set is incomplete.');
  const paths = graph.rows(PATH_QUERY, { snap });
  for (const [i, link] of links.entries()) {
    const e = expected[i],
      cardinality = ['oidc-client', 'user-credential'].includes(link.kind) ? 2 : 4;
    if (
      link.epoch !== stamp.epoch ||
      link.revision !== e.revision ||
      link.kind !== e.kind ||
      link.target !== e.target ||
      link.actual !== targetId(snap, e) ||
      paths.filter((p) => p.revision === link.revision).length !== cardinality
    )
      throw Error('A maintenance path did not resolve to its recorded target and complete scope.');
  }
  return counts.map((c) => {
    const active = paths
      .filter((p) => keyOf(p) === keyOf(c))
      .map((p) => ({ change: p.change, dependency: p.dependency, check: keyOf(p) }));
    return { key: keyOf(c), dirty: active.length > 0, paths: active };
  });
}
export const LINEAGE_QUERY = `MATCH (s:Snapshot {uid:$snap})-[:SCOPES]->(u:Person)-[:MUST_RETAIN]->(p:Policy)-[:HAS_RECHECK]->(c:Recheck)
OPTIONAL MATCH (c)-[:USES_RECEIPT]->(e:Observation)
RETURN u.name AS user,p.app AS app,c.decision AS decision,c.status AS status,e.at AS receiptTime,e.configHash AS originalConfigHash ORDER BY user,app`;
export function recordLineage(graph, oldSnap, snap, rows, stamp) {
  graph.transaction(() => {
    for (const r of rows) {
      const policy = snap + '/Policy/' + keyOf(r),
        uid = policy + '/recheck';
      graph.c.query(
        `MATCH(p:Policy {uid:$policy}) CREATE (p)-[:HAS_RECHECK]->(c:Entry:Recheck)
        SET c.uid=$uid,c.decision=$decision,c.status=$status,c.epoch=$epoch,c.revision=$rev`,
        {
          policy,
          uid,
          decision: r.decision,
          status: r.observedStatus,
          epoch: stamp.epoch,
          rev: stamp.revision,
        },
      );
      if (!r.executed && r.observedStatus !== 'PASS') continue;
      const previous = r.decision === 'retain',
        owner = (previous ? oldSnap : snap) + '/Policy/' + keyOf(r);
      const matches = graph.rows(
        `MATCH (c:Recheck {uid:$uid}),(:Policy {uid:$owner})-[:HAS_EVIDENCE]->(e:Observation {phase:$phase})
        CREATE (c)-[:USES_RECEIPT]->(e) RETURN e.uid AS id`,
        { uid, owner, phase: previous ? 'initial-local' : 'maintenance-local' },
      );
      if (matches.length !== 1)
        throw Error('Expected exactly one original receipt for the dependency decision.');
    }
  });
}
