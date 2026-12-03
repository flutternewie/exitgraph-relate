import test from 'node:test';
import assert from 'node:assert/strict';
import {resolveConditions,routeConditions,usableEvidence,modelFactor,orderedPlan,checkProbe,assessRow} from '../src/decision.mjs';
import {adjudicate} from '../src/oracle.mjs';
import {canApply} from '../src/preflight.mjs';

const now=Date.now();
const policy={user:'ada',app:'projects',account:'desk-7',resource:'atlas',allow:'approve',deny:'archive',role:'approver',deniedRole:'archivist',minStrength:1};
function receipts(actions,account='desk-7') {
  return Object.entries(actions).map(([action,status])=>({action,serverAction:action,status,resource:'atlas',
    ...(status===200?{account,state:'open',revision:2}:{error:'role_denied'})}));
}
const observation={user:'ada',app:'projects',route:'local',login:true,fresh:true,pathObserved:true,observedAt:new Date(now).toISOString(),
  identity:{issuer:'http://test/realm',subject:'user-123',account:'desk-7'},resource:'atlas',actions:{view:200,approve:200,archive:403},actionResults:receipts({view:200,approve:200,archive:403}),strength:1,
  authTime:Math.floor(now/1000),reasonCode:'ok'};
const broker={...observation,route:'legacy'};
test('an OR can be satisfied only by a route with all its factors',()=>{
  const routes=[{name:'password + otp',requires:['password','otp']},{name:'broker',requires:['legacy']}];
  assert.equal(routeConditions(routes,{password:true,legacy:false}).access,undefined);
  assert.equal(routeConditions(routes,{password:true,otp:false,legacy:false}).access,false);
  assert.equal(routeConditions(routes,{password:true,otp:true,legacy:false}).access,true);
});
test('two apparent alternatives can share the same failed provider or manual vault',()=>{
  const routes=[{name:'factor A',requires:['A','vault']},{name:'factor B',requires:['B','vault']}];
  assert.deepEqual(routeConditions(routes,{A:true,B:true,vault:false}),{access:false,shared:['vault']});
});
test('a dependency cycle has no support until a confirmed input reaches it',()=>{
  const gates=[{id:'a',kind:'OR',inputs:['b','seed']},{id:'b',kind:'AND',inputs:['a']}];
  assert.equal(resolveConditions(gates,{}).has('b'),false);
  assert.equal(resolveConditions(gates,{seed:true}).get('b'),true);
});
test('deadlines and consumed factors are explicitly model-only states',()=>{
  assert.equal(modelFactor({confirmed:true,availableAt:now+1000},now),'WAIT');
  assert.equal(modelFactor({confirmed:false},now),'VERIFY');
  assert.equal(modelFactor({confirmed:true,consumed:true},now),'BLOCK');
});
test('stale, future and different-config evidence is rejected',()=>{
  const e={...observation,configHash:'v1'};
  assert.equal(usableEvidence(e,'v1',now),true);
  assert.equal(usableEvidence(e,'v2',now),false);
  assert.equal(usableEvidence(e,'v1',now+16*60_000),false);
  assert.equal(usableEvidence(e,'v1',now-3000),false);
});
test('a registered password does not prove use. A plan cannot run out of order',()=>{
  const config=assessRow({...policy,enabled:true,hasPassword:true,binding:{...policy,roles:{approve:'approver',archive:'archivist'}},roles:['approver']});
  assert.equal(config.status,'VERIFY');
  assert.equal(orderedPlan([{configOK:true,status:'VERIFY'}],true).ready,false);
  assert.equal(orderedPlan([{configOK:true,status:'PASS'}],false).ready,false);
});
test('fresh auth, bound account, actions, MFA and telemetry have separate outcomes',()=>{
  for(const [patch,expected] of [
    [{fresh:false},'VERIFY'],[{pathObserved:false},'VERIFY'],[{authTime:undefined,iat:now/1000},'VERIFY'],
    [{identity:{...observation.identity,account:'other'}},'BLOCK'],[{identity:{...observation.identity,subject:'other'}},'BLOCK'],
    [{actions:{approve:403,archive:403}},'BLOCK'],[{actions:{approve:200,archive:200}},'BLOCK'],
    [{actions:{approve:500,archive:403}},'VERIFY'],[{strength:undefined},'VERIFY'],[{},'PASS']
  ]){
    const candidate={...observation,...patch};
    if(patch.actions){candidate.actions={view:200,...patch.actions};candidate.actionResults=receipts(candidate.actions);}
    assert.equal(checkProbe(candidate,policy,broker,'local',now).status,expected);
  }
  assert.equal(checkProbe(observation,{...policy,minStrength:2},broker,'local',now).status,'BLOCK');
});
test('oracle treats an explicitly denied resource differently from a missing response',()=>{
  const actions={view:403,approve:200,archive:403};
  const lost={...observation,resource:null,actions,actionResults:receipts(actions)};
  assert.equal(adjudicate([policy],[broker],[lost],observation.identity.issuer).rows[0].status,'BLOCK');
  assert.equal(adjudicate([policy],[broker],[{...lost,actionResults:[]}],observation.identity.issuer).rows[0].status,'VERIFY');
});
test('incomplete receipts, wrong denial cause, inconsistent accounts and malformed auth_time never prove access',()=>{
  const mutations=[{actionResults:[]},{actionResults:[...observation.actionResults,observation.actionResults[0]]},
    {actionResults:observation.actionResults.map(r=>r.action==='archive'?{...r,error:'origin_check_failed'}:r)},
    {actionResults:observation.actionResults.map(r=>r.action==='approve'?{...r,account:'other'}:r)}, {authTime:'invalid'},
    {login:'false'},{fresh:'false'},{reasonCode:'unspecified'}];
  for(const m of mutations){
    const candidate={...observation,...m};
    assert.equal(checkProbe(candidate,policy,broker,'local',now).status,'VERIFY');
    assert.equal(adjudicate([policy],[broker],[candidate],observation.identity.issuer).rows[0].status,'VERIFY');
  }
});
test('duplicate observations for a scoped pair are ambiguous',()=>{
  const conflict={...observation,login:false,reasonCode:'denied'};
  assert.equal(adjudicate([policy],[broker],[observation,conflict],observation.identity.issuer).rows[0].status,'VERIFY');
  assert.equal(adjudicate([policy],[broker,broker],[observation],observation.identity.issuer).rows[0].status,'VERIFY');
});
test('the application guard requires matching realm evidence and four distinct pairs',()=>{
  const candidate={disposition:'READY',checks:[policy]};
  assert.equal(canApply({preflight:candidate,snapshot:{idp:{enabled:true},configHash:'a'},checksNow:{issues:[],configHash:'b'},evidence:[],baseline:[]}),false);
});
