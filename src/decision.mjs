import { TTL } from './config.mjs';

// Monotone fixed point. A cycle has no positive value until a verified input reaches it.
export function resolveConditions(gates, seeds = {}) {
  const state = new Map(Object.entries(seeds));
  let changed = true;
  while (changed) {
    changed = false;
    for (const {id,kind,inputs} of gates) {
      if (state.has(id) || !inputs.length) continue;
      const v = inputs.map(x => state.get(x));
      let value;
      if (kind === 'AND') {
        if (v.includes(false)) value = false;
        else if (v.every(x => x === true)) value = true;
      } else if (kind === 'OR') {
        if (v.includes(true)) value = true;
        else if (v.every(x => x === false)) value = false;
      }
      if (value !== undefined) { state.set(id,value); changed = true; }
    }
  }
  return state;
}
export function commonDependencies(alternatives) {
  if (alternatives.length < 2) return [];
  return [...new Set(alternatives[0])].filter(x => alternatives.every(path => path.includes(x)));
}
export function usableEvidence(record, configHash, now = Date.now()) {
  const stamp = Date.parse(record?.observedAt);
  return !!record && record.configHash === configHash && Number.isFinite(stamp) && stamp <= now + 1000 && now - stamp <= TTL;
}
// A WAIT is available only in an explicitly declared model scenario.
export function modelFactor({confirmed,availableAt,consumed}, now) {
  if (consumed === true) return 'BLOCK';
  if (!confirmed) return 'VERIFY';
  if (Number.isFinite(availableAt) && availableAt > now) return 'WAIT';
  return 'PASS';
}
const result = (status,reason) => ({status,reason});
export function checkProbe(probe, policy, baseline, expectedRoute, now = Date.now()) {
  if (!probe || probe.user !== policy.user || probe.app !== policy.app || probe.route !== expectedRoute || probe.fresh!==true) return result('VERIFY','No matching fresh browser observation.');
  const at = Date.parse(probe.observedAt);
  if (!Number.isFinite(at) || at > now + 1000 || now-at > TTL) return result('VERIFY','The observation is outside the evidence window.');
  if (probe.reasonCode === 'error') return result('VERIFY','The verifier could not complete the browser or application check.');
  if (probe.login!==true || probe.reasonCode!=='ok') return probe.login===false && probe.reasonCode === 'denied' && probe.pathObserved===true ? result('BLOCK','The selected sign-in route rejected the test user.') : result('VERIFY','Authentication could not be established.');
  if (probe.pathObserved !== true || !Number.isInteger(probe.authTime) || probe.authTime<=0 ||
      Math.abs(at - probe.authTime * 1000) > 120_000) return result('VERIFY','The selected route or fresh authentication time was not observed.');
  if (!probe.identity?.issuer || !probe.identity.subject || !probe.identity.account) return result('VERIFY','The app identity could not be established.');
  if (baseline && (probe.identity.issuer !== baseline.identity?.issuer || probe.identity.subject !== baseline.identity?.subject))
    return result('BLOCK','The issuer or subject changed for this application.');
  if (probe.identity.account !== policy.account || (baseline && probe.identity.account !== baseline.identity.account))
    return result('BLOCK','The same person reached a different application account.');
  const expected=[...new Set(['view',policy.allow,policy.deny])];
  const receipts=probe.actionResults;
  if(!Array.isArray(receipts) || receipts.length!==expected.length ||
     !expected.every(action=>{
       const rs=receipts.filter(r=>r?.action===action);
       if(rs.length!==1)return false;
       const r=rs[0];
       return r.serverAction===action && r.resource===policy.resource && r.status===probe.actions?.[action] &&
         (r.status===200 ? r.account===probe.identity.account && typeof r.state==='string' && Number.isInteger(r.revision) :
          r.status===403 && r.error==='role_denied');
     })) return result('VERIFY','The server receipts for the resource and protected actions are incomplete or inconsistent.');
  const view=probe.actionResults?.find(r=>r.action==='view');
  if(view?.status===403 && view.error==='role_denied' && view.resource===policy.resource)
    return result('BLOCK','The application denied access to the required resource.');
  if (!probe.resource) return result('VERIFY','The protected resource could not be identified.');
  if (probe.resource !== policy.resource) return result('BLOCK','The required business resource changed.');
  if (!Number.isInteger(probe.strength) || probe.strength<0) return result('VERIFY','The strength of the observed authentication is unknown.');
  if (probe.strength < policy.minStrength) return result('BLOCK','The observed authentication did not meet the required strength.');
  const a=probe.actions?.[policy.allow], d=probe.actions?.[policy.deny];
  if (a !== 200 && a !== 403 || d !== 200 && d !== 403) return result('VERIFY','The protected endpoints did not return conclusive results.');
  if (a !== 200) return result('BLOCK','The required action was denied by the application.');
  if (d !== 403) return result('BLOCK','The application allowed a previously forbidden action.');
  return result('PASS','Fresh authentication reached the same account and resource. Both action checks matched policy.');
}
export function assessRow(row) {
  if (row.problem) return result('VERIFY',row.problem);
  if (!row.enabled || !row.hasPassword) return result('BLOCK', !row.enabled ? 'The scoped user account is disabled.' : 'Disabling the broker removes the only supported sign-in route. No local password is registered.');
  if (!row.binding || row.binding.account !== row.account || row.binding.resource !== row.resource)
    return result('BLOCK','The application mapping no longer reaches the expected account and resource.');
  if (row.binding.roles?.[row.allow] !== row.role || row.binding.roles?.[row.deny] !== row.deniedRole)
    return result('VERIFY','The protected action policy differs from the supported application manifest.');
  if (!row.roles.includes(row.role)) return result('BLOCK','The effective roles no longer allow the required action.');
  if (row.roles.includes(row.deniedRole)) return result('BLOCK','A previously forbidden action now has an effective role grant.');
  if (row.minStrength > 1) return result('VERIFY','The required second factor needs independent evidence.');
  return {...result('VERIFY','A local password is registered. Verify it in this application.'),configOK:true};
}
export function orderedPlan(rowChecks, configMatches, evidenceCurrent = true) {
  if (!rowChecks.length) return {ready:false,reason:'No scoped pairs were verified.'};
  if (!configMatches || !evidenceCurrent) return {ready:false,reason:'Evidence changed or expired. Recollect and repeat preflight.'};
  const gates = rowChecks.map((_,i)=>({id:'pair'+i,kind:'AND',inputs:['settings'+i,'observed'+i]}));
  gates.push({id:'cutover',kind:'AND',inputs:rowChecks.map((_,i)=>'pair'+i)});
  const seeds = Object.fromEntries(rowChecks.flatMap((r,i)=>[['settings'+i,r.configOK===true],['observed'+i,r.status==='PASS']]));
  const ready = resolveConditions(gates,seeds).get('cutover') === true;
  return {ready,reason:ready ? 'Every scoped pair has fresh pre-change proof.' : 'Prepare and verify every replacement before disabling the provider.'};
}

// Each route is an AND of its observed prerequisites. Access is the OR over viable routes.
export function routeConditions(routes,factors) {
  const valid=routes.filter(r=>r.requires.length>0);
  const gates=valid.map(r=>({id:'route/'+r.name,kind:'AND',inputs:r.requires}));
  gates.push({id:'access',kind:'OR',inputs:valid.map(r=>'route/'+r.name)});
  const state=resolveConditions(gates,factors);
  return {access:state.get('access'),shared:commonDependencies(valid.map(r=>r.requires))};
}
