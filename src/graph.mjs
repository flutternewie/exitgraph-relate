import { Database } from '@relate/relate';
import { randomUUID } from 'node:crypto';
import { keyOf, iso } from './config.mjs';
import { profileIssue } from './profile.mjs';
import { routeConditions } from './decision.mjs';

export const IMPACT = `MATCH (s:Snapshot {uid:$snap})-[:SCOPES]->(u:Person)-[:CAN_ATTEMPT]->(r:Route)-[:USES_PROVIDER]->(i:Provider)
MATCH (u)-[:MUST_RETAIN]->(p:Policy)-[:FOR_APP]->(a:App)
WHERE i.alias = $provider
RETURN u.name AS user, a.name AS app, r.name AS route, i.alias AS provider, p.allow AS requiredAction
ORDER BY user, app`;
export const QUEUE = `MATCH (s:Snapshot {uid:$snap})-[:SCOPES]->(u:Person)-[:MUST_RETAIN]->(p:Policy)-[:FOR_APP]->(a:App)
OPTIONAL MATCH (u)-[:HAS_CREDENTIAL]->(c:Credential)
RETURN u.name AS user, a.name AS app, count(c) AS credentials
ORDER BY credentials, user, app`;
const POLICIES = `MATCH (s:Snapshot {uid:$snap})-[:SCOPES]->(u:Person)-[:MUST_RETAIN]->(p:Policy)-[:FOR_APP]->(a:App)
MATCH (p)-[:EXPECTS_ACCOUNT]->(acct:Account)
MATCH (p)-[:REQUIRES_ROLE]->(yes:Role)
MATCH (p)-[:FORBIDS_ROLE]->(no:Role)
RETURN u.name AS user, u.subject AS subject, u.enabled AS enabled, a.name AS app, acct.name AS account,
p.resource AS resource, p.allow AS allow, p.deny AS deny, yes.name AS role, no.name AS deniedRole, p.minStrength AS minStrength`;
const GRANTS = `MATCH (:Snapshot {uid:$snap})-[:SCOPES]->(u:Person)-[:HAS_ROLE]->(role:Role) RETURN u.name AS user, role.name AS role`;
const PASSWORDS = `MATCH (:Snapshot {uid:$snap})-[:SCOPES]->(u:Person)-[:CAN_ATTEMPT]->(:Route {kind:'local'})-[:USES_CREDENTIAL]->(c:Credential) RETURN u.name AS user, c.type AS type`;
const ROUTES = `MATCH (:Snapshot {uid:$snap})-[:SCOPES]->(u:Person)-[:CAN_ATTEMPT]->(r:Route)
OPTIONAL MATCH (r)-[:USES_PROVIDER]->(i:Provider)
OPTIONAL MATCH (r)-[:USES_CREDENTIAL]->(c:Credential)
RETURN u.name AS user, r.kind AS route, i.alias AS provider, c.type AS factor`;
const MAPPINGS = `MATCH (:Snapshot {uid:$snap})-[:HAS_APP]->(a:App)-[:HAS_BINDING]->(b:Binding)-[:MAPS_TO]->(acct:Account)
RETURN a.name AS app, b.issuer AS issuer, b.subject AS subject, b.resource AS resource, b.roles AS roles, acct.name AS account`;
export const STEPS = `MATCH (:Snapshot {uid:$snap})-[:PROPOSES]->(a:Step)
OPTIONAL MATCH (a)-[:REQUIRES_STEP]->(b:Step)
RETURN a.name AS label, a.position AS position, a.detail AS detail, collect(b.name) AS prerequisites ORDER BY position`;
export const PROOFS = `MATCH (:Snapshot {uid:$snap})-[:SCOPES]->(u:Person)-[:MUST_RETAIN]->(p:Policy)-[:HAS_EVIDENCE]->(e:Observation)
RETURN u.name AS user, p.app AS app, e.phase AS phase, e.configHash AS configHash, e.record AS record ORDER BY user, app, phase`;
export const SOURCES = `MATCH (:Snapshot {uid:$snap})-[:READ_FROM]->(f:Source)
RETURN f.label AS label, f.path AS path, f.target AS target, f.at AS at, f.status AS status, f.dataHash AS dataHash, f.value AS value ORDER BY target, path`;
export const TRACE = `MATCH (:Snapshot {uid:$snap})-[:SCOPES]->(u:Person {name:$user})-[:CAN_ATTEMPT]->(r:Route {kind:$route})-[e]->(f:Entry)
WHERE type(e) IN ['USES_PROVIDER','USES_CREDENTIAL']
RETURN u.uid AS person, u.name AS username, r.uid AS routeid, r.name AS route, type(e) AS dependency,
f.uid AS factorid, f.title AS factor`;
const PLAN = [
  ['Capture broker baseline','Authenticate each person through the broker and record the two protected responses in each app.'],
  ['Prepare the replacement','Retain the existing application mapping and required grants. Enroll the missing local factor.'],
  ['Verify the local route','Open four fresh browser contexts. Check each account, resource, allowed action and denied action.'],
  ['Re-read configuration','Compare the scoped settings digest and evidence age immediately before the change.'],
  ['Disable legacy','Set enabled to false in the owned realm and read the switch and federated links back.'],
  ['Verify after cutover','Use fresh browsers again and call the same protected actions with the provider disabled.']
];

function graphData(s, snap) {
  const nodes = new Map(), edges = new Map();
  const uid = (kind,id) => snap + '/' + kind + '/' + id;
  function node(kind,id,properties={}) {
    const key = kind==='Snapshot' ? snap : uid(kind,id);
    if (!nodes.has(kind)) nodes.set(kind,new Map());
    nodes.get(kind).set(key,{uid:key,...properties});
    return key;
  }
  function link(a,type,b) {
    if (!edges.has(type)) edges.set(type,new Map());
    edges.get(type).set(JSON.stringify([a,b]), {a,b});
  }
  node('Snapshot',snap,{realm:s.realm,provider:s.provider,issuer:s.baseUrl+'/realms/'+s.realm,configHash:s.configHash,
    at:s.at,profileIssue:profileIssue(s),enabled:s.idp?.enabled ?? null});
  const provider = node('Provider',s.provider,{alias:s.provider,title:s.provider,enabled:s.idp?.enabled ?? null});
  link(snap,'CHANGES',provider);
  const sourceKeys = [];
  for (const f of s.facts) {
    const n = node('Source',sourceKeys.length,{...f, value:JSON.stringify(f.value),path:f.path || '(realm)',configHash:s.configHash});
    link(snap,'READ_FROM',n); sourceKeys.push([f,n]);
  }
  const evidence = (n,predicate) => {
    for (const [f,id] of sourceKeys) if (predicate(f)) link(n,'SUPPORTED_BY',id);
  };
  evidence(provider,f=>f.path==='identity-provider/instances/'+s.provider);
  for (const [name,ex] of Object.entries(s.flowExecutions)) {
    const flow=node('Flow',name,{name});link(snap,'USES_FLOW',flow);
    evidence(flow,f=>f.target===name);
    for (const e of ex||[]) {
      const x=node('Execution',e.id,{name:e.providerId||e.displayName,requirement:e.requirement,level:e.level,index:e.index});
      link(flow,'HAS_EXECUTION',x);
    }
  }
  for (const [name, user] of Object.entries(s.users)) {
    const u = node('Person',name,{name,subject:user.id,enabled:user.enabled===true});
    link(snap,'SCOPES',u);evidence(u,f=>f.target===name);
    const local = node('Route',name+'/local',{name:'Local password',kind:'local'});
    link(u,'CAN_ATTEMPT',local);
    for (const c of user.credentials || []) {
      const item = node('Credential',c.id,{type:c.type,title:c.type,createdDate:c.createdDate ?? null});
      link(u,'HAS_CREDENTIAL',item);
      if (c.type==='password') link(local,'USES_CREDENTIAL',item);
      evidence(item,f=>f.target===name && f.path.endsWith('/credentials'));
    }
    for (const g of user.groups || []) link(u,'MEMBER_OF',node('Group',g.id,{name:g.name}));
    for (const role of user.roles || []) link(u,'HAS_ROLE',node('Role',role,{name:role}));
    for (const b of user.links || []) {
      if (b.identityProvider !== s.provider) continue;
      const route=node('Route',name+'/legacy',{name:'Broker login',kind:'legacy'});
      link(u,'CAN_ATTEMPT',route);link(route,'USES_PROVIDER',provider);
      evidence(route,f=>f.target===name && f.path.endsWith('/federated-identity'));
    }
  }
  for (const [name,c] of Object.entries(s.clients)) {
    if (!c) continue;
    const app=node('App',name,{name,clientId:c.clientId});link(snap,'HAS_APP',app);evidence(app,f=>f.target===name);
  }
  for (const b of s.bindings) {
    const bind=node('Binding',b.app+'/'+b.issuer+'/'+b.subject,{issuer:b.issuer,subject:b.subject,resource:b.resource,roles:JSON.stringify(b.roles)});
    link(uid('App',b.app),'HAS_BINDING',bind);
    link(bind,'MAPS_TO',node('Account',b.app+'/'+b.account,{name:b.account}));
    evidence(bind,f=>f.path.startsWith('app:'));
  }
  for (const p of s.policies) {
    const id = node('Policy',keyOf(p),p);
    link(uid('Person',p.user),'MUST_RETAIN',id);link(id,'FOR_APP',uid('App',p.app));
    link(id,'EXPECTS_ACCOUNT',node('Account',p.app+'/'+p.account,{name:p.account}));
    link(id,'REQUIRES_ROLE',node('Role',p.role,{name:p.role}));
    link(id,'FORBIDS_ROLE',node('Role',p.deniedRole,{name:p.deniedRole}));
    link(id,'REQUIRES_ACTION',node('Action',p.app+'/'+p.allow,{name:p.allow,app:p.app}));
    link(id,'FORBIDS_ACTION',node('Action',p.app+'/'+p.deny,{name:p.deny,app:p.app}));
    evidence(id,f=>f.path.startsWith('policy:'));
  }
  PLAN.forEach(([name,detail],i)=>{
    const id=node('Step',i,{name,detail,position:i});link(snap,'PROPOSES',id);
    if(i)link(id,'REQUIRES_STEP',uid('Step',i-1));
  });
  return {nodes,edges};
}
export class Graph {
  constructor(path,readOnly=false) {
    this.db=Database.open(path,{readOnly}); this.c=this.db.connect();
    if(!readOnly)this.c.query('CREATE INDEX exitgraph_uid IF NOT EXISTS FOR (n:Entry) ON (n.uid)');
  }
  rows(query,params={}) {return this.c.query(query,params).rows;}
  transaction(fn) {this.c.begin();try{fn();this.c.commit();}catch(e){this.c.rollback();throw e;}}
  put(s,label) {
    const snap=label+'-'+randomUUID().slice(0,12);
    const {nodes,edges}=graphData(s,snap);
    this.transaction(()=>{
      for (const [label,map] of nodes) this.c.query('UNWIND $items AS row CREATE (n:Entry:'+label+') SET n += row',{items:[...map.values()]});
      for (const [label,map] of edges) this.c.query('UNWIND $items AS row MATCH (a:Entry {uid:row.a}), (b:Entry {uid:row.b}) CREATE (a)-[:'+label+']->(b)',{items:[...map.values()]});
    });
    return snap;
  }
  observe(snap,phase,records,configHash) {
    if(!records.length)return;
    const items=records.map(r=>({uid:randomUUID(),policy:snap+'/Policy/'+keyOf(r),phase,configHash,at:r.observedAt||iso(),record:JSON.stringify(r)}));
    this.c.query(`UNWIND $items AS row MATCH (p:Policy {uid:row.policy})
      CREATE (p)-[:HAS_EVIDENCE]->(e:Entry:Observation) SET e += row`,{items});
  }
  assessment(snap,baseline) {
    const meta=this.rows('MATCH (s:Snapshot {uid:$snap}) RETURN s.profileIssue AS problem, s.issuer AS issuer, s.provider AS provider, s.configHash AS configHash',{snap})[0];
    const impacts=this.rows(IMPACT,{snap,provider:meta.provider});
    const eligible=new Set(impacts.map(keyOf));
    const order=this.rows(QUEUE,{snap}), policies=this.rows(POLICIES,{snap}), roles=this.rows(GRANTS,{snap}), creds=this.rows(PASSWORDS,{snap}), bindings=this.rows(MAPPINGS,{snap}), routes=this.rows(ROUTES,{snap});
    const rows=order.map(row=>{
      const p=policies.find(x=>keyOf(x)===keyOf(row));
      if(!p)return {...row,problem:'Missing graph policy relationship.'};
      const ref=baseline.find(x=>keyOf(x)===keyOf(p));
      const binding=bindings.find(b=>b.app===p.app && b.issuer===ref?.identity?.issuer && b.subject===ref?.identity?.subject);
      const problem=meta.problem || (!eligible.has(keyOf(p))?'The scoped federated link could not be established.':'');
      const hasPassword=creds.some(c=>c.user===p.user && c.type==='password');
      const choices=routes.filter(r=>r.user===p.user).map(r=>({name:r.route,
        requires:r.route==='legacy'?['provider:'+r.provider]:['registered:'+p.user,'verified:'+keyOf(p)]}));
      const factors={['provider:'+meta.provider]:false,['registered:'+p.user]:hasPassword};
      const reach=routeConditions(choices,factors);
      return {...p,problem,hasPassword,choices,factors,sharedDependencies:reach.shared,accessAfterSwitch:reach.access,roles:roles.filter(r=>r.user===p.user).map(r=>r.role),
        binding:binding && {...binding,roles:JSON.parse(binding.roles)}};
    });
    return {...meta,rows,impacts};
  }
  trace(snap,user,route) {return this.rows(TRACE,{snap,user,route});}
  proofs(snap) {return this.rows(PROOFS,{snap}).map(r=>({...JSON.parse(r.record),phase:r.phase,configHash:r.configHash}));}
  steps(snap) {return this.rows(STEPS,{snap});}
  sources(snap) {return this.rows(SOURCES,{snap}).map(f=>({...f,value:JSON.parse(f.value)}));}
  flush(){this.db.checkpoint();}
}
