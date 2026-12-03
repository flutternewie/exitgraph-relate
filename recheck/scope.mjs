import { hash, keyOf } from '../src/config.mjs';
import { profileIssue } from '../src/profile.mjs';

export const PAIRS = ['ada/projects', 'ada/reports', 'ben/projects', 'ben/reports'];
export const arms = ['full', 'scoped', 'graph'];
export const methodNames = {
  full: 'Whole-scope checklist',
  scoped: 'Change-aware checklist',
  graph: 'ExitGraph',
};
export const unique = (rows, key) => {
  const matches = rows.filter((row) => keyOf(row) === key);
  return matches.length === 1 ? matches[0] : null;
};

function dataKey(fact) {
  return JSON.stringify([fact.target, fact.path]);
}
function validFacts(s) {
  if (!Array.isArray(s.facts) || !s.facts.length || s.issues.length) return false;
  if (new Set(s.facts.map(dataKey)).size !== s.facts.length) return false;
  if (!s.facts.every((f) => f.status === 'OK' && hash(f.value) === f.dataHash)) return false;
  const tuples = s.facts.map((f) => [f.target, f.path, f.status, f.dataHash]);
  return hash(tuples.sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)))) === s.configHash;
}
function validJournal(j, s) {
  if (
    !j ||
    j.valid !== true ||
    typeof j.epoch !== 'string' ||
    !j.epoch ||
    !Number.isSafeInteger(j.revision) ||
    j.revision < 0 ||
    !Array.isArray(j.events) ||
    j.events.length !== j.revision
  )
    return false;
  return j.events.every((event, index) => {
    if (event.revision !== index + 1) return false;
    switch (event.kind) {
      case 'user-credential':
        return Object.hasOwn(s.users, event.target);
      case 'oidc-client':
        return Object.hasOwn(s.clients, event.target);
      case 'realm-policy':
        return event.target === s.realm;
      default:
        return false;
    }
  });
}
function allowedDifference(f, g, s, events) {
  for (const e of events) {
    if (
      e.kind === 'user-credential' &&
      f.target === e.target &&
      f.path === 'users/' + s.users[e.target].id + '/credentials'
    ) {
      return (
        Array.isArray(f.value) &&
        Array.isArray(g.value) &&
        [...f.value, ...g.value].every((c) => c.type === 'password')
      );
    }
    const c =
      e.kind === 'oidc-client' && f.target === e.target && f.path === 'clients/' + s.clients[e.target].id;
    const r = e.kind === 'realm-policy' && f.target === e.target && f.path === '';
    if (c || r) {
      return (
        Number.isInteger(g.value?.notBefore) &&
        g.value.notBefore < Date.now() / 1000 &&
        hash({ ...f.value, notBefore: 0 }) === hash({ ...g.value, notBefore: 0 })
      );
    }
  }
  return false;
}
export function inspectWindow(before, after, earlier, later) {
  const reject = (reason) => ({ ok: false, reason, events: [], differences: [] });
  if (
    before.realm !== after.realm ||
    before.baseUrl !== after.baseUrl ||
    before.provider !== after.provider ||
    before.idp?.enabled !== true ||
    after.idp?.enabled !== true
  )
    return reject('Realm, issuer or provider scope changed.');
  if (!validFacts(before) || !validFacts(after) || profileIssue(before) || profileIssue(after))
    return reject('Settings or collected source evidence are incomplete or unsupported.');
  if (
    [before, after].some(
      (s) => s.policies.length !== PAIRS.length || PAIRS.some((k) => !unique(s.policies, k)),
    )
  )
    return reject('Business policy scope is incomplete or ambiguous.');
  if (
    !validJournal(earlier, before) ||
    !validJournal(later, after) ||
    earlier.epoch !== later.epoch ||
    later.revision < earlier.revision ||
    hash(later.events.slice(0, earlier.revision)) !== hash(earlier.events)
  )
    return reject('Maintenance journal continuity or ownership could not be verified.');
  const events = later.events.slice(earlier.revision),
    known = new Map(before.facts.map((f) => [dataKey(f), f]));
  const differences = [];
  let wider = false;
  for (const g of after.facts) {
    const key = dataKey(g),
      f = known.get(key);
    known.delete(key);
    if (f?.dataHash === g.dataHash) continue;
    const explained = !!f && allowedDifference(f, g, before, events);
    differences.push({
      path: g.path || '(realm)',
      target: g.target,
      before: f?.dataHash ?? null,
      after: g.dataHash,
      explained,
    });
    if (!explained) wider = true;
  }
  for (const f of known.values()) {
    differences.push({
      path: f.path || '(realm)',
      target: f.target,
      before: f.dataHash,
      after: null,
      explained: false,
    });
    wider = true;
  }
  return {
    ok: true,
    events,
    differences,
    wider,
    changed: events.length > 0 || differences.length > 0,
    reason: wider
      ? 'Unexplained source drift requires a whole-scope recheck.'
      : 'Same lab case with a contiguous maintenance journal.',
  };
}
export function tableScope(policies, window) {
  return policies.map((p) => {
    const changes = window.events.filter(
      (e) =>
        e.kind === 'realm-policy' ||
        (e.kind === 'oidc-client' && e.target === p.app) ||
        (e.kind === 'user-credential' && e.target === p.user),
    );
    return {
      key: keyOf(p),
      dirty: window.wider || changes.length > 0,
      paths: changes.map((e) => ({ change: e.kind, dependency: e.target, check: keyOf(p) })),
    };
  });
}
export function staticRows(s, base) {
  return s.policies.map((p) => {
    const ref = unique(base, keyOf(p)),
      u = s.users[p.user];
    const binding = s.bindings.find(
      (b) => b.app === p.app && b.issuer === ref?.identity?.issuer && b.subject === ref?.identity?.subject,
    );
    return {
      ...p,
      problem:
        profileIssue(s) ||
        (!u?.links?.some((l) => l.identityProvider === s.provider) ? 'No corroborated federation link.' : ''),
      enabled: u?.enabled,
      hasPassword: u?.credentials?.some((c) => c.type === 'password'),
      roles: u?.roles || [],
      binding,
    };
  });
}
