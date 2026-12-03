import { mkdir,readFile,writeFile } from 'node:fs/promises';
import { resolve,join,dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash,randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import os from 'node:os';
import { performance } from 'node:perf_hooks';
import { startLab } from '../lab/api.mjs';
import { collect } from './collect.mjs';
import { Graph } from './graph.mjs';
import { iso,keyOf,hash } from './config.mjs';
import { checkProbe } from './decision.mjs';
import { profileIssue } from './profile.mjs';
import { preflight,canApply } from './preflight.mjs';
import { adjudicate } from './oracle.mjs';
import { makeStage,reportRoot } from './report.mjs';
import { implementationDigest } from './provenance.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const [mode='demo',location,casePath]=process.argv.slice(2);
if(!['demo','development','evaluate'].includes(mode))throw Error('Choose demo, development or evaluate.');
const output=resolve(location||join(root,'local-runs',mode+'-'+Date.now()));
const runId=mode+'-'+randomUUID().slice(0,12);
const json=(file,data)=>writeFile(join(output,file),JSON.stringify(data,null,2)+'\n',{flag:'wx'});
const parse=async p=>JSON.parse(await readFile(p,'utf8'));
const readSet=resolve(casePath || join(root,'evaluation/cases',mode==='evaluate'?'holdout.json':'development.json'));
const bytes=await readFile(readSet);
const inputSHA256=createHash('sha256').update(bytes).digest('hex');
function commit(){
  for(const cmd of [process.env.EXITGRAPH_GIT,'git','/Applications/GitHub Desktop.app/Contents/Resources/app/git/bin/git'].filter(Boolean)) {
    try{return execFileSync(cmd,['rev-parse','HEAD'],{cwd:root,encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim();}catch{}
  }
  return 'unavailable';
}
const revision=commit();
await mkdir(dirname(output),{recursive:true});
await mkdir(output,{recursive:false}); // Every invocation owns new evidence; refuse to overwrite first results.
const metadata={runId,mode,startedAt:iso(),implementationCommit:revision,implementationSHA256:implementationDigest().sha256,inputSHA256,node:process.version,platform:os.platform(),arch:os.arch(),release:os.release(),relate:'1.5.0',keycloak:'26.8.2',ttlMinutes:15};
if(mode==='evaluate') {
  const seal=await parse(join(root,'evaluation/freeze.json'));
  if(inputSHA256!==seal.inputSHA256)throw Error('Holdout input differs from frozen bytes.');
  metadata.frozenImplementation=seal.implementationCommit;
  metadata.matchesFrozenImplementation=metadata.implementationSHA256===seal.implementationSHA256;
  if(!metadata.matchesFrozenImplementation)throw Error('Implementation bytes differ from the frozen version. Use development mode for a labeled regression run.');
}
await json('environment.json',metadata);
const cases=JSON.parse(bytes);
const pairs=(lab)=>lab.users.flatMap(user=>lab.apps.map(app=>({user,app})));
const allProbes=async(lab,route,held)=>{
  const out=[];
  for(const p of pairs(lab))out.push(held&&p.user==='ada'&&p.app==='projects'?held.before:await lab.probe(p.user,p.app,route));
  return out;
};
function withoutSwitch(s){
  return hash(s.facts.map(f=>{
    let value=f.value;
    if(f.path==='identity-provider/instances/'+s.provider && value)value={...value,enabled:'switch'};
    if(f.path.startsWith('identity-provider/instances?') && Array.isArray(value))
      value=value.map(p=>p.alias===s.provider?{...p,enabled:'switch'}:p);
    return [f.path,f.target,f.status,value];
  }).sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b))));
}
function switchVerified(prior,after){
  return prior.idp?.enabled===true && after.idp?.enabled===false && !after.issues.length &&
    !profileIssue(after) && withoutSwitch(prior)===withoutSwitch(after);
}
async function freshOracle(lab,original,pre,graph,snap,before) {
  await lab.disable();
  const after=await collect(lab),post=graph.put(after,'post');
  const observed=await allProbes(lab,'local');
  graph.observe(post,'oracle',observed,after.configHash);
  const oracle=adjudicate(original,before,observed,lab.baseUrl+'/realms/'+lab.realm);
  if(!switchVerified(pre,after)) oracle.truth='INDETERMINATE';
  return {oracle,after,post,observed,switchVerified:switchVerified(pre,after)};
}
function publicDecision(d){return {strategy:d.strategy,disposition:d.disposition,contexts:d.contexts,
  elapsedMs:d.elapsedMs,interactions:d.interactions,observations:d.observations,checks:d.checks.map(r=>({user:r.user,app:r.app,status:r.status,reason:r.reason,configOK:r.configOK}))};}
async function evaluateCase(lab,c,idx) {
  const folder='case-'+String(idx+1).padStart(2,'0');
  await mkdir(join(output,folder));
  await lab.configure(c);
  const original=await lab.policy();
  const referenceSettings=await collect(lab);
  const before=await allProbes(lab,'legacy');
  await lab.applyChanges();
  const s=await collect(lab);
  const graph=new Graph(join(output,folder,'case.rl'));
  let snap;
  const strategies=idx%2===0?['graph','checklist']:['checklist','graph'], results={};
  for(const strategy of strategies){
    const start=performance.now();
    if(strategy==='graph'){
      const referenceSnap=graph.put(referenceSettings,'broker-baseline');
      graph.observe(referenceSnap,'reference',before,referenceSettings.configHash);
      snap=graph.put(s,'before');
      graph.observe(snap,'reference',before,referenceSettings.configHash);
    }
    const d=await preflight({lab,snapshot:s,baseline:before,graph,snap,strategy});
    d.elapsedMs=Math.round(performance.now()-start);
    results[strategy]=publicDecision(d);
  }
  await json(folder+'/pre-change.json',{id:c.id,at:iso(),configHash:s.configHash,referenceHash:referenceSettings.configHash,scope:original,baseline:before,strategies:results});
  const barrier=await collect(lab);
  if(s.configHash!==barrier.configHash)throw Error('Case configuration changed before oracle; preserve pre-change evidence.');
  const observed=await freshOracle(lab,original,s,graph,snap,before);
  graph.flush();
  const record={id:c.id,folder,truth:observed.oracle.truth,oracle:observed.oracle,post:observed.observed,
    switchVerified:observed.switchVerified,postHash:observed.after.configHash,strategies:results,baselineContexts:before.length,oracleContexts:observed.observed.length};
  await json(folder+'/observations.json',record);
  console.log(c.id,results.graph.disposition,results.checklist.disposition,observed.oracle.truth);
  return record;
}
function metrics(records,arm){
  const scored=records.filter(c=>c.truth!=='INDETERMINATE');
  const sum=fn=>records.reduce((n,c)=>n+fn(c,c.strategies[arm]),0);
  return {cases:records.length,knownTruth:scored.length,unsafe:scored.filter(c=>c.truth==='UNSAFE').length,safe:scored.filter(c=>c.truth==='SAFE').length,
    falseApprovals:sum((c,s)=>Number(c.truth==='UNSAFE'&&s.disposition==='READY')),
    unnecessaryHolds:sum((c,s)=>Number(c.truth==='SAFE'&&s.disposition!=='READY')),unresolved:sum((c,s)=>Number(s.disposition==='VERIFY')),
    safeCompletions:sum((c,s)=>Number(c.truth==='SAFE'&&s.disposition==='READY')),
    preflightContexts:sum((c,s)=>s.contexts),preflightMs:sum((c,s)=>s.elapsedMs),
    scriptedInteractions:sum((c,s)=>s.interactions),humanConfirmations:0,
    sharedBaselineContexts:sum(c=>c.baselineContexts),sharedOracleContexts:sum(c=>c.oracleContexts)};
}
async function comparison(lab){
  const results=[];
  for(const [i,c] of cases.entries())results.push(await evaluateCase(lab,c,i));
  const checklist=metrics(results,'checklist'),graph=metrics(results,'graph');
  const B=graph.knownTruth===graph.cases && graph.preflightContexts<checklist.preflightContexts && graph.falseApprovals<=checklist.falseApprovals &&
    graph.unnecessaryHolds<=checklist.unnecessaryHolds && graph.safeCompletions>=checklist.safeCompletions && graph.safeCompletions>0;
  await json('summary.json',{finishedAt:iso(),inputSHA256,runId,graph,checklist,conditionB:B?'PASS':'FAIL',
    cases:results.map(c=>({id:c.id,folder:c.folder,truth:c.truth,graph:c.strategies.graph.disposition,checklist:c.strategies.checklist.disposition}))});
}
async function demonstration(lab){
  const c=cases.find(x=>x.id==='broker-only');
  await lab.configure(c);
  const graph=new Graph(join(output,'exitgraph.rl')),stages=[];
  const original=await lab.policy();
  let held;
  try {
    held=await lab.hold('ada','projects','legacy');
    const base=await allProbes(lab,'legacy',held);
    const s=await collect(lab),snap=graph.put(s,'before');
    graph.observe(snap,'reference',base,s.configHash);
    const baselineRows=original.map(p=>({...p,...checkProbe(base.find(b=>keyOf(b)===keyOf(p)),p,null,'legacy')}));
    const baselineHealthy=baselineRows.every(p=>p.status==='PASS');
    stages.push(makeStage(graph,snap,s,{id:'baseline',title:'The broker still works',phase:'broker baseline',status:baselineHealthy?'PASS':'VERIFY',
      reason:baselineHealthy?'Both people reached their original app accounts through the broker.':'The original account baselines are incomplete.',
      nextAction:'Check what each person can use after disabling legacy.',rows:baselineRows,records:base,progress:1}));
    const pre=await preflight({lab,snapshot:s,baseline:base,graph,snap,strategy:'graph'});
    const blocked=pre.checks.find(r=>r.status==='BLOCK');
    stages.push(makeStage(graph,snap,s,{id:'preflight',title:'Preflight the cutover',phase:'preflight',status:pre.disposition==='BLOCK'?'BLOCK':'VERIFY',
      reason:blocked?.reason || 'Replacement evidence is incomplete.',nextAction:'Prepare a local password for the affected person before changing the provider.',rows:pre.checks,focus:blocked,progress:1}));
    await json('pre-change.json',{at:iso(),snapshot:snap,configHash:s.configHash,baseline:base,decision:publicDecision(pre)});
    // An intentionally unsafe rehearsal, only through the disposable fixture, provides the independent oracle.
    const fail=await freshOracle(lab,original,s,graph,snap,base);
    const existing=await held.check();
    graph.observe(fail.post,'retained-session',[existing],fail.after.configHash);
    await held.close();held=null;
    const stillOpen=existing?.actions?.approve===200;
    stages.push(makeStage(graph,fail.post,fail.after,{id:'rehearsal',title:'Try a fresh sign-in',phase:'isolated rehearsal',status:fail.oracle.truth==='UNSAFE'?'BLOCK':'VERIFY',
      reason:(stillOpen?'The existing Project Desk session could still approve. ':'')+(fail.oracle.truth==='UNSAFE'?'A fresh local sign-in failed after the switch.':'Inspect the fresh sign-in evidence.'),
      nextAction:'Restore the lab switch and prepare the missing local password.',rows:fail.oracle.rows,records:fail.observed,progress:1}));
    stages.at(-1).sources.unshift({label:'Retained Project Desk session',path:'app://projects/session-and-protected-actions',target:'ada/projects',
      at:existing.observedAt,status:existing.reasonCode==='ok'?'OK':'unavailable',dataHash:hash(existing),value:existing});
    await lab.enable();
    await lab.prepare('ada');
    const fixed=await collect(lab),prepared=graph.put(fixed,'prepared');
    graph.observe(prepared,'reference',base,s.configHash);
    const verified=await preflight({lab,snapshot:fixed,baseline:base,graph,snap:prepared,strategy:'graph'});
    const ready=verified.disposition==='READY';
    stages.push(makeStage(graph,prepared,fixed,{id:'prepared',title:'Verify the replacement',phase:'preflight',status:'VERIFY',
      reason:ready?'Four fresh local sign-ins and the protected action checks succeeded before the change.':'The replacement still needs evidence.',
      nextAction:'Re-read the scoped configuration before setting enabled to false.',rows:verified.checks,records:verified.observations,progress:ready?3:2,proofs:true}));
    const guard=await collect(lab);
    const authorized=canApply({preflight:verified,snapshot:fixed,checksNow:guard,evidence:graph.proofs(prepared),baseline:base});
    let last=null;
    if(authorized){
      last=await freshOracle(lab,original,guard,graph,prepared,base);
      const success=last.oracle.truth==='SAFE';
      stages.push(makeStage(graph,last.post,last.after,{id:'after',title:'Verify after cutover',phase:'post-change',status:success?'PASS':last.oracle.truth==='UNSAFE'?'BLOCK':'VERIFY',
        reason:success?'Both people kept their original accounts and required actions. Every forbidden action returned 403.':'Review the post-change evidence before accepting this cutover.',
        nextAction:success?'Inspect the saved evidence for the four tested user and application pairs.':'Restore the provider in the isolated lab and review failures.',
        rows:last.oracle.rows,records:last.observed,progress:success?6:5,proofs:true}));
    }
    await json('observations.json',{original,baseline:base,unsafe:fail.oracle,rehearsalSwitchVerified:fail.switchVerified,rehearsalEvidence:fail.observed,
      retainedSession:existing,ready:publicDecision(verified),guardMatched:authorized,final:last?.oracle || null,finalEvidence:last?.observed || [],finalSwitchVerified:last?.switchVerified ?? false});
    await json('report.json',reportRoot(lab,runId,stages));graph.flush();
    console.log('Rehearsal:',fail.oracle.truth,'guard:',authorized,'final:',last?.oracle.truth || 'not run');
  } finally {await held?.close();}
}
let lab;
try{
  lab=await startLab();
  await json('runtime.json',{keycloak:lab.version,chromium:lab.browserVersion,realm:lab.realm,issuer:lab.issuer,
    readerRoles:lab.readerRoles,people:lab.users,apps:lab.apps,storage:'Fresh Keycloak H2 and two application SQLite files. Relate single-file format.'});
  if(mode==='demo')await demonstration(lab);else await comparison(lab);
} catch(e) {
  await json('failure.json',{at:iso(),type:e.name,message:String(e.message).split('\n')[0].slice(0,400)});throw e;
} finally {await lab?.stop();}
