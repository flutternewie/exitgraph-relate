import {readFileSync} from 'node:fs';
import {checkProbe,commonDependencies,modelFactor,resolveConditions,routeConditions,orderedPlan,usableEvidence} from '../src/decision.mjs';
const get=p=>JSON.parse(readFileSync(new URL(p,import.meta.url)));
const m=get('../evaluation/cases/model.json'),demo=get('../evaluation/runs/demo/observations.json');
const e=demo.finalEvidence.find(x=>x.user==='ada' && x.app==='projects');
const p=demo.original.find(x=>x.user===e.user && x.app===e.app);
const reference=demo.baseline.find(x=>x.user===e.user && x.app===e.app);
const originalTime=Date.parse(e.observedAt),configs=get('../evaluation/runs/demo/report.json');
const configHash=configs.stages.at(-1).configHash;
const at={...e,configHash};
const result={at:new Date().toISOString(),source:m.source,recordedRun:configs.runId,
  twoFactorRequirement:{declared:m.minimumFactors,observedFactors:e.strength,evidenceTime:e.observedAt,
    ...checkProbe(e,{...p,minStrength:m.minimumFactors},reference,'local',originalTime)},
  alternatives:routeConditions(m.alternatives,m.verifiedFactors),unsupportedCycle:resolveConditions(m.cycle,{}).has('b')?'reachable':'unproven',
  cycleWithObservedStart:resolveConditions(m.cycle,{'observed-start':true}).get('b'),
  futureOnlyInModel:modelFactor(m.futureFactor,m.modelClock),consumedOnlyInModel:modelFactor(m.spentFactor,m.modelClock),
  staleEvidence:usableEvidence(at,configHash,originalTime+16*60_000),changedConfig:usableEvidence(at,'different',originalTime),
  unsafeStepOrder:orderedPlan([{configOK:true,status:'VERIFY'}],true)};
console.log(JSON.stringify(result,null,2));
