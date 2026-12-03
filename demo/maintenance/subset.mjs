// Aggregate the first-run results for sequences absent from the development set.
import { readFileSync } from 'node:fs';
const summary = JSON.parse(readFileSync(process.argv[2] || 'evaluation/recheck/runs/first/summary.json','utf8'));
const repeated = new Set(['h01','h04','h08']);
const fresh = summary.cases.filter(c => !repeated.has(c.id));
const calls = method => fresh.reduce((total,c) => total+c.arms[method].calls,0);
console.log(JSON.stringify({
  newCases:fresh.length, safe:fresh.filter(c=>c.truth==='SAFE').length,
  unsafe:fresh.filter(c=>c.truth==='UNSAFE').length,
  full:calls('full'), scoped:calls('scoped'), graph:calls('graph'),
},null,2));
