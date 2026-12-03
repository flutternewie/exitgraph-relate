import test from 'node:test';
import assert from 'node:assert/strict';
import {collect} from '../src/collect.mjs';
import {hash} from '../src/config.mjs';
import {profileIssue} from '../src/profile.mjs';
import {Graph} from '../src/graph.mjs';

function incompleteLab(mode) {
  return {realm:'local',baseUrl:'http://localhost',idp:'legacy',users:['ada','ben'],apps:['projects','reports'],
    policy:()=>[],appFacts:()=>[],async read(path){
      if(path==='' )return {realm:'local',enabled:true,browserFlow:'browser',firstBrokerLoginFlow:'first broker login'};
      if(path==='identity-provider/instances/legacy')return {alias:'legacy',enabled:true,providerId:'oidc',config:{clientSecret:'OMIT_THIS_VALUE'}};
      if(path.includes('credentials'))throw Object.assign(Error('denied'),{status:403});
      if(path.startsWith('users?')){
        if(mode==='pagination' && path.includes('first=50'))throw Error('timeout');
        if(mode==='pagination')return Array.from({length:50},(_,i)=>({id:String(i),username:'n'+i,enabled:true,requiredActions:[]}));
        return [{id:'1',username:path.includes('ada')?'ada':'ben',enabled:true,requiredActions:[]}];
      }
      if(path.includes('role-mappings/realm'))return mode==='malformed'?[{}]:[];
      return [];
    }};
}
for(const mode of ['denied','pagination','malformed']){
  test('partial collection stays indeterminate for '+mode,async()=>{
    const s=await collect(incompleteLab(mode));
    assert.ok(s.issues.length);assert.ok(profileIssue(s));
    assert.equal(JSON.stringify(s).includes('OMIT_THIS_VALUE'),false);
    if(mode==='denied')assert.equal(s.facts.find(f=>f.path.endsWith('/credentials')).status,'403');
    if(mode==='pagination')assert.ok(s.facts.some(f=>f.path.includes('first=50') && f.status!=='OK'));
    if(mode==='malformed')assert.ok(s.facts.some(f=>f.path.endsWith('/realm/composite') && f.status!=='OK'));
    const g=new Graph(':memory:'), snap=g.put(s,'partial');
    assert.ok(g.sources(snap).every(f=>f.status!=='OK'||f.dataHash===hash(f.value)));
  });
}
