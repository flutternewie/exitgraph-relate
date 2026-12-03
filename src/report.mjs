import { IMPACT,PROOFS,TRACE } from './graph.mjs';
import { keyOf, iso } from './config.mjs';
export function makeStage(graph,snap,snapshot,{id,title,status,reason,nextAction,phase,rows,records=[],focus,progress=0,proofs=false}) {
  const points=rows.map(p=>{
    const obs=records.find(x=>keyOf(x)===keyOf(p));
    return {user:p.user,app:p.app,status:p.status,reason:p.reason,account:p.account,expectedAccount:p.account,resource:p.resource,
      allow:p.allow,deny:p.deny,observedAccount:obs?.identity?.account,issuer:obs?.identity?.issuer,subject:obs?.identity?.subject,
      authTime:obs?.authTime,actions:obs?.actions,strength:obs?.strength,fresh:obs?.fresh,pathObserved:obs?.pathObserved,
      source:obs?(obs.route==='local'?'Local browser and protected app endpoints':'Broker browser and protected app endpoints'):'Keycloak Admin REST and application mappings',
      observedAt:obs?.observedAt,observation:obs};
  });
  const target=focus || points.find(p=>p.status==='BLOCK') || points[0];
  const route=phase==='post-change'&&status==='PASS'||phase==='preflight'&&proofs ? 'local' : 'legacy';
  const path=target?graph.trace(snap,target.user,route):[];
  const nodes=[],edges=[];
  if(path[0]) {
    const x=path[0];
    nodes.push({id:x.person,label:x.username,kind:'Person'},{id:x.routeid,label:x.route,kind:'Route'},{id:x.factorid,label:x.factor,kind:route==='legacy'?'Provider':'Credential'});
    edges.push({from:x.person,to:x.routeid,label:'can attempt'},{from:x.routeid,to:x.factorid,label:route==='legacy'?'uses provider':'uses credential'});
  }
  const src=graph.sources(snap);
  // Keep the full ledger in the store. Surface the switch, focused user, related apps and inputs first.
  src.sort((a,b)=>Number(b.target===target?.user)-Number(a.target===target?.user));
  const steps=graph.steps(snap).map((s,i)=>({label:s.label,detail:s.detail,status:i<progress?'PASS':'VERIFY'}));
  return {id,title,status,reason,nextAction,phase,configHash:snapshot.configHash,at:snapshot.at,snapshot:snap,rows:points,nodes,edges,
    query:TRACE,traceQuery:TRACE,impactQuery:IMPACT,proofQuery:PROOFS,parameters:{snap,user:target?.user,route},sources:src,steps};
}
export const reportRoot=(lab,id,stages)=>({schemaVersion:1,title:'Legacy provider cutover',realm:lab.realm,idp:lab.idp,generatedAt:iso(),runId:id,stages});
