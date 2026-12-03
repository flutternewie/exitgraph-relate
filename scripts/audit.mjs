import {readFileSync, readdirSync, statSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {join,relative,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {Graph} from '../src/graph.mjs';
import {hash} from '../src/config.mjs';
const root=fileURLToPath(new URL('../',import.meta.url)),findings=[];
const sum=path=>createHash('sha256').update(readFileSync(path)).digest('hex');
const secretName=/^(access_?token|refresh_?token|id_?token|registrationAccessToken|password|client[._-]?secret|secretData|credentialData|private_?key|cookie|set-cookie|recoveryCodes?|totpSecret)$/i;
const marker=/(?:eyJ[A-Za-z0-9_-]{12,}\.[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{10,}|Bearer [A-Za-z0-9_.-]{20,}|-----BEGIN (?:EC |RSA |OPENSSH )?PRIVATE KEY-----|github_pat_[A-Za-z0-9_]{24,}|gh[pousr]_[A-Za-z0-9]{30,})/;
function scan(value,where){
  if(typeof value==='string'){
    if(marker.test(value))findings.push(where+' credential pattern');
    if(/^[{[]/.test(value)){let parsed;try{parsed=JSON.parse(value);}catch{}if(parsed)scan(parsed,where);}
    return;
  }
  if(!value || typeof value!=='object')return;
  for(const [k,v] of Object.entries(value)){
    const mapperFlag=k==='idToken' && typeof value.protocolMapper==='string' && ['true','false'].includes(v);
    if(secretName.test(k) && typeof v==='string' && v.length>0 && !mapperFlag)findings.push(where+' sensitive field '+k);
    scan(v,where);
  }
}
function walk(path){
  return readdirSync(path).flatMap(f=>{const p=join(path,f);return statSync(p).isDirectory()?walk(p):[p];});
}
const ledger=[];
for(const path of [...walk(join(root,'evaluation/runs')),...walk(join(root,'evaluation/recheck/runs')),...walk(join(root,'evidence'))]){
  const file=relative(root,path);
  if(file==='evaluation/runs/release-audit.json')continue;
  if(file.endsWith('.json'))scan(JSON.parse(readFileSync(path,'utf8')),file);
  if(!file.endsWith('.rl'))continue;
  const graph=new Graph(path,true);
  const snapshots=graph.rows('MATCH(s:Snapshot) RETURN s.uid AS id');
  const facts=snapshots.flatMap(s=>graph.sources(s.id));
  const mismatches=facts.filter(f=>f.status==='OK' && hash(f.value)!==f.dataHash).length;
  const history=file.includes('/pre-review-demo/') || file.includes('/development-first/');
  if(mismatches && !history)findings.push(file+' source digest mismatch');
  for(const r of graph.rows('MATCH(n:Entry) RETURN properties(n) AS value'))scan(r.value,file);
  ledger.push({file,sha256:sum(path),sources:facts.length,mismatches,status:history?'development archive':'reviewed'});
}
scan(JSON.parse(readFileSync(join(root,'web/dist/report.json'))),'web/dist/report.json');
scan(JSON.parse(readFileSync(join(root,'web/dist/recheck-data.json'))),'web/dist/recheck-data.json');
scan(JSON.parse(readFileSync(join(root,'web/dist/recheck-graph.json'))),'web/dist/recheck-graph.json');
scan(JSON.parse(readFileSync(join(root,'evaluation/recheck/clean.json'))),'evaluation/recheck/clean.json');
if(sum(join(root,'web/dist/recheck-data.json'))!==sum(join(root,'evaluation/recheck/runs/first/summary.json')))findings.push('Public maintenance report and first result differ');
if(sum(join(root,'evidence/exitgraph.rl'))!==sum(join(root,'evaluation/runs/demo/exitgraph.rl')))findings.push('Public graph and release demo differ');
if(sum(join(root,'web/dist/report.json'))!==sum(join(root,'evaluation/runs/demo/report.json')))findings.push('Public report and release demo differ');
console.log(JSON.stringify({ok:findings.length===0,findings:[...new Set(findings)],graphs:ledger},null,2));
if(findings.length)process.exitCode=1;
