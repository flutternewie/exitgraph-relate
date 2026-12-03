import { keyOf } from './config.mjs';
import { assessRow,checkProbe,orderedPlan,usableEvidence,routeConditions } from './decision.mjs';
import { profileIssue } from './profile.mjs';

function conventionalRows(s, baseline) {
  const problem=profileIssue(s);
  return [...s.policies].sort((a,b)=>keyOf(a).localeCompare(keyOf(b))).map(p=>{
    const u=s.users[p.user], ref=baseline.find(x=>keyOf(x)===keyOf(p));
    const binding=s.bindings.find(b=>b.app===p.app && b.issuer===ref?.identity?.issuer && b.subject===ref?.identity?.subject);
    const localProblem=problem || (!u?.links?.some(b=>b.identityProvider===s.provider)?'The scoped federated link could not be established.':'');
    return {...p,problem:localProblem,enabled:u?.enabled,hasPassword:u?.credentials?.some(x=>x.type==='password'),roles:u?.roles || [],binding};
  });
}
export async function preflight({lab,snapshot,baseline,graph,snap,strategy}) {
  const rows=strategy==='checklist'?conventionalRows(snapshot,baseline):graph.assessment(snap,baseline).rows;
  const checks=[], observations=[];
  const complete=rows.length===4 && new Set(rows.map(keyOf)).size===4 && lab.users.every(u=>lab.apps.every(a=>rows.some(p=>p.user===u&&p.app===a)));
  // Both arms can stop on the same conclusive configuration failure.
  for (const row of rows) {
    const refs=baseline.filter(x=>keyOf(x)===keyOf(row));
    const b=refs.length===1?refs[0]:null;
    let staticCheck=assessRow(row);
    const validRef=b && b.identity?.issuer===snapshot.baseUrl+'/realms/'+snapshot.realm && checkProbe(b,row,null,'legacy').status==='PASS';
    if (!validRef) staticCheck={status:'VERIFY',reason:'A healthy, fresh broker reference for this application is missing.'};
    checks.push({...row,...staticCheck,configOK:!row.problem && !!validRef && staticCheck.configOK===true});
  }
  let disposition='VERIFY';
  if (complete && snapshot.idp?.enabled===true && !profileIssue(snapshot)) {
    if(checks.some(r=>r.status==='BLOCK')) disposition='BLOCK';
    else if(checks.every(r=>r.configOK)) {
      for (const row of checks) {
        const observation=await lab.probe(row.user,row.app,'local');
        observations.push(observation);
        const reference=baseline.find(b=>keyOf(b)===keyOf(row));
        Object.assign(row,checkProbe(observation,row,reference,'local'));
        if(row.status==='PASS' && row.choices && routeConditions(row.choices,{...row.factors,['verified:'+keyOf(row)]:true}).access!==true) {
          row.status='VERIFY';row.reason='The surviving graph route lacks a verified dependency.';
        }
        if(row.status!=='PASS')break;
      }
      if(checks.some(r=>r.status==='BLOCK')) disposition='BLOCK';
      else if(orderedPlan(checks,true).ready) disposition='READY';
    }
  }
  if(strategy==='graph')graph.observe(snap,'preflight',observations,snapshot.configHash);
  return {strategy,disposition,checks,observations,contexts:observations.length,
    interactions:observations.reduce((n,x)=>n+(x.interactions ?? (x.steps || []).filter(s=>/submit/i.test(s)).length),0)};
}
export function canApply({preflight:pre,snapshot,checksNow,evidence,baseline}) {
  if(!pre || pre.disposition!=='READY' || !snapshot.idp?.enabled || checksNow.issues.length || snapshot.configHash!==checksNow.configHash) return false;
  if(pre.checks.length!==4 || new Set(pre.checks.map(keyOf)).size!==4)return false;
  const checks=pre.checks.map(row=>{
    const policy=checksNow.policies?.find(p=>keyOf(p)===keyOf(row));
    if(!policy || ['account','allow','deny','role','deniedRole','resource','minStrength'].some(key=>policy[key]!==row[key]))return {configOK:false,status:'VERIFY'};
    const proofs=evidence.filter(x=>x.phase==='preflight' && keyOf(x)===keyOf(row)), refs=baseline.filter(x=>keyOf(x)===keyOf(row));
    const e=proofs.length===1?proofs[0]:null, b=refs.length===1?refs[0]:null;
    return {configOK:row.configOK && !!b && b.identity?.issuer===checksNow.baseUrl+'/realms/'+checksNow.realm && checkProbe(b,policy,null,'legacy').status==='PASS',
      status:e && usableEvidence(e,checksNow.configHash) ? checkProbe(e,policy,b,'local').status:'VERIFY'};
  });
  return orderedPlan(checks,true).ready;
}
