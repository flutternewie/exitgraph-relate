import { Graph,IMPACT,QUEUE,STEPS,PROOFS,SOURCES } from './graph.mjs';
import { resolve } from 'node:path';
const [, ,file='evidence/exitgraph.rl',view='summary',selected]=process.argv;
const g=new Graph(resolve(file),true);
const snapshots=g.rows('MATCH (s:Snapshot) RETURN s.uid AS snapshot, s.at AS at, s.configHash AS configHash, s.realm AS realm, s.provider AS provider, s.enabled AS enabled ORDER BY at');
const snap=selected || snapshots.at(-1)?.snapshot;
const q={impact:IMPACT,queue:QUEUE,plan:STEPS,evidence:PROOFS,sources:SOURCES};
if(view!=='summary'&&!Object.hasOwn(q,view)) throw Error('View must be summary, impact, queue, plan, evidence or sources.');
const result=view==='summary'?{snapshots,...g.rows('MATCH (n:Entry) OPTIONAL MATCH (n)-[r]->() RETURN count(DISTINCT n) AS nodes,count(r) AS relationships')[0]}:
  g.rows(q[view],{snap,provider:'legacy'});
console.log(JSON.stringify(result,null,2));
