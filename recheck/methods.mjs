import { performance } from 'node:perf_hooks';
import { checkProbe, assessRow } from '../src/decision.mjs';
import { hash, keyOf } from '../src/config.mjs';
import { collect } from '../src/collect.mjs';
import { PAIRS, tableScope, staticRows, unique } from './scope.mjs';
import { readScope, recordLineage } from './relations.mjs';

const fail = (reason) => ({
  disposition: 'VERIFY',
  reason,
  rows: [],
  observations: [],
  calls: 0,
  confirmations: 0,
});
export function compareBarrier(hashBefore, stampBefore, live, stampLive) {
  return (
    live.issues.length === 0 &&
    live.idp?.enabled === true &&
    hashBefore === live.configHash &&
    stampLive.valid === true &&
    hash(stampBefore) === hash(stampLive)
  );
}
function validOriginal(receipt, reference, policy, ctx) {
  return (
    receipt?.epoch === ctx.earlier.epoch &&
    reference?.epoch === ctx.earlier.epoch &&
    receipt.revision === ctx.earlier.revision &&
    reference.revision === ctx.earlier.revision &&
    receipt.configHash === ctx.before.configHash &&
    reference.configHash === ctx.before.configHash &&
    reference.identity?.issuer === ctx.before.baseUrl + '/realms/' + ctx.before.realm &&
    checkProbe(reference, policy, null, 'legacy').status === 'PASS' &&
    checkProbe(receipt, policy, reference, 'local').status === 'PASS'
  );
}
export function previewReceipt(obs) {
  if (!obs) return null;
  return {
    observedAt: obs.observedAt,
    account: obs.identity?.account ?? null,
    resource: obs.resource,
    actions: obs.actions,
    login: obs.login,
    reason: obs.reasonCode,
    fresh: obs.fresh,
    authTime: obs.authTime,
    configHash: obs.configHash,
  };
}
function acceptsAll(rows, prior, refs, observations, ctx) {
  const { before, current, later } = ctx;
  return (
    rows.length === PAIRS.length &&
    PAIRS.every((key) => {
      const row = unique(rows, key),
        reference = unique(refs, key),
        old = unique(prior, key);
      if (row?.observedStatus !== 'PASS' || !validOriginal(old, reference, unique(before.policies, key), ctx))
        return false;
      const proof = row.decision === 'retain' ? old : unique(observations, key);
      return (
        checkProbe(proof, unique(current.policies, key), reference, 'local').status === 'PASS' &&
        (row.decision === 'retain' ||
          (proof.configHash === current.configHash &&
            proof.epoch === later.epoch &&
            proof.revision === later.revision))
      );
    })
  );
}
export function guardReady(result, ctx) {
  if (result.disposition !== 'READY') return false;
  const original = ctx.graph.proofs(ctx.oldSnap),
    now = ctx.graph.proofs(ctx.snap);
  return acceptsAll(
    result.rows,
    original.filter((r) => r.phase === 'initial-local'),
    original.filter((r) => r.phase === 'broker'),
    now.filter((r) => r.phase === 'maintenance-local'),
    ctx,
  );
}
async function execute(arm, ctx) {
  const { lab, graph, oldSnap, snap, before, current, window, earlier, later } = ctx;
  if (!window.ok) return fail(window.reason);
  const originals = arm === 'graph' ? graph.proofs(oldSnap) : [...ctx.initial, ...ctx.references];
  const refs = originals.filter((r) => r.phase === 'broker'),
    prior = originals.filter((r) => r.phase === 'initial-local');
  if (refs.length !== 4 || prior.length !== 4)
    return fail('Original receipt set is incomplete or ambiguous.');
  let plan;
  try {
    plan = arm === 'graph' ? readScope(graph, snap, window, later) : tableScope(current.policies, window);
  } catch {
    return fail('The recorded changes could not be tied to a complete set of verification dependencies.');
  }
  const settings = arm === 'graph' ? graph.assessment(snap, refs).rows : staticRows(current, refs);
  const rows = [],
    observations = [];
  for (const key of PAIRS) {
    const p = unique(settings, key),
      policy = unique(current.policies, key);
    const scope = plan.find((r) => r.key === key),
      reference = unique(refs, key),
      proof = unique(prior, key);
    if (!p || !policy || !scope || !validOriginal(proof, reference, unique(before.policies, key), ctx))
      return fail('The original rehearsal is incomplete, stale, or bound to another case.');
    const assessed = assessRow(p);
    const dirty = scope.dirty || (arm === 'full' && window.changed);
    const reason = scope.paths.length
      ? scope.paths.map((path) => path.change + ' · ' + path.dependency).join(', ')
      : window.wider
        ? window.reason
        : dirty
          ? 'Whole-scope runbook repeats this pair after maintenance.'
          : 'No route from the maintenance change to this verified pair.';
    rows.push({
      user: p.user,
      app: p.app,
      decision: dirty ? 'rerun' : 'retain',
      affected: scope.dirty,
      paths: scope.paths,
      reason,
      originalAt: proof.observedAt,
      original: previewReceipt(proof),
      executed: false,
      observedStatus: dirty ? 'NOT_RUN' : 'PASS',
      staticStatus: assessed.status,
      configOK: assessed.configOK === true,
    });
  }
  let disposition = 'READY',
    reason = 'All required contracts have case-bound, current evidence.';
  const configFailure = rows.find((r) => r.staticStatus === 'BLOCK') || rows.find((r) => !r.configOK);
  if (configFailure) {
    disposition = configFailure.staticStatus === 'BLOCK' ? 'BLOCK' : 'VERIFY';
    reason = 'The current configuration cannot certify a required business contract.';
    rows.forEach((r) => {
      r.observedStatus = 'NOT_RUN';
    });
  } else {
    const order = [...rows].sort(
      (a, b) => Number(b.affected) - Number(a.affected) || keyOf(a).localeCompare(keyOf(b)),
    );
    for (const row of order) {
      if (row.decision === 'retain') continue;
      const key = keyOf(row),
        p = unique(current.policies, key);
      const obs = {
        ...(await lab.probe(row.user, row.app, 'local')),
        epoch: later.epoch,
        revision: later.revision,
        configHash: current.configHash,
      };
      observations.push(obs);
      const outcome = checkProbe(obs, p, unique(refs, key), 'local');
      row.executed = true;
      row.observedStatus = outcome.status;
      row.rechecked = previewReceipt(obs);
      if (outcome.status !== 'PASS') {
        disposition = outcome.status;
        reason = outcome.reason;
        break;
      }
    }
  }
  if (arm === 'graph') {
    graph.observe(snap, 'maintenance-local', observations, current.configHash);
    recordLineage(graph, oldSnap, snap, rows, later);
  }
  if (disposition === 'READY' && !acceptsAll(rows, prior, refs, observations, ctx)) {
    disposition = 'VERIFY';
    reason = 'Proof expired or no longer covers the current contract.';
  }
  if (!compareBarrier(current.configHash, later, await collect(lab), ctx.journal())) {
    disposition = 'VERIFY';
    reason = 'Configuration or maintenance journal changed during rechecks.';
  }
  return {
    disposition,
    reason,
    rows,
    observations,
    calls: observations.length,
    confirmations: observations.reduce((sum, obs) => sum + (obs.interactions ?? 0), 0),
  };
}
export async function runArm(arm, ctx) {
  const start = performance.now(),
    result = await execute(arm, ctx);
  return { ...result, elapsedMs: Math.round((performance.now() - start) * 1000) / 1000 };
}
