// Separate answer key: evaluate actual post-cutover endpoint responses. No planner, graph or case recipe.
import { TTL, keyOf } from './config.mjs';
export function adjudicate(policies, before, after, expectedIssuer) {
  function test(p, first, last) {
    for (const [r,route] of [[first,'legacy'],[last,'local']]) {
      if (r?.fresh!==true || r.pathObserved!==true || r.route!==route || !['ok','denied'].includes(r.reasonCode)) return ['VERIFY','Incomplete route evidence'];
      const stamp=Date.parse(r.observedAt);
      if(!Number.isFinite(stamp) || Date.now()-stamp>TTL || stamp>Date.now()+1000)return ['VERIFY','Evidence outside time window'];
      if (r.login!==true || r.reasonCode!=='ok') return [r.login===false && route==='local' && r.reasonCode==='denied'?'BLOCK':'VERIFY','Fresh sign-in rejected or unavailable'];
      if (!r.identity?.issuer || r.identity.issuer!==expectedIssuer || !r.identity.subject || !r.identity.account || !Number.isInteger(r.authTime) || r.authTime<=0 ||
          Math.abs(stamp-r.authTime*1000)>120000 || !Number.isInteger(r.strength) || r.strength<0)return ['VERIFY','Authentication telemetry incomplete'];
      const a=r.actions?.[p.allow],d=r.actions?.[p.deny];
      const required=new Set(['view',p.allow,p.deny]);
      if(!Array.isArray(r.actionResults) || r.actionResults.length!==required.size)return ['VERIFY','Endpoint receipt set incomplete'];
      for(const receipt of r.actionResults){
        if(!receipt || !required.delete(receipt.action) || receipt.serverAction!==receipt.action || receipt.resource!==p.resource ||
          receipt.status!==r.actions?.[receipt.action])return ['VERIFY','Endpoint receipts disagree'];
        if(receipt.status===200) {
          if(receipt.account!==r.identity.account || !Number.isInteger(receipt.revision) || typeof receipt.state!=='string')return ['VERIFY','Protected operation lacks a business response'];
        }else if(receipt.status!==403 || receipt.error!=='role_denied')return ['VERIFY','The response does not identify an authorization decision'];
      }
      if(r.actionResults?.some(x=>x.action==='view' && x.resource===p.resource && x.status===403 && x.error==='role_denied'))
        return [route==='local'?'BLOCK':'VERIFY','The original resource could no longer be opened'];
      if(![200,403].includes(a)||![200,403].includes(d)||!r.resource)return ['VERIFY','Business response incomplete'];
      if(r.identity.account!==p.account || r.resource!==p.resource || a!==200 || d!==403 || r.strength<p.minStrength)
        return [route==='local'?'BLOCK':'VERIFY','Account, resource, action or minimum strength differs from the contract'];
    }
    if(last.identity.subject!==first.identity.subject || last.identity.issuer!==first.identity.issuer)return ['BLOCK','App-scoped OIDC identity changed'];
    return ['PASS','Fresh login and both protected responses agree with the original app contract'];
  }
  const rows=policies.map(p=>{
    const refs=before.filter(x=>keyOf(x)===keyOf(p)), obs=after.filter(x=>keyOf(x)===keyOf(p));
    const b=refs.length===1?refs[0]:null,a=obs.length===1?obs[0]:null;
    const [status,reason]=test(p,b,a);return {...p,status,reason};
  });
  let truth='INDETERMINATE';
  if(rows.length===4 && new Set(rows.map(keyOf)).size===4) {
    if(rows.some(x=>x.status==='BLOCK'))truth='UNSAFE';
    else if(rows.every(x=>x.status==='PASS'))truth='SAFE';
  }
  return {truth,rows};
}
