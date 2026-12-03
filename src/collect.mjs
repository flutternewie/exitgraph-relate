import { fields, hash, iso, safeCode, sorted } from './config.mjs';

const array = x => { if (!Array.isArray(x)) throw new Error('Invalid list'); return x; };
const object = x => { if (!x || typeof x !== 'object' || Array.isArray(x)) throw new Error('Invalid object'); return x; };
const names = list => array(list).map(x => {
  if(typeof x?.name!=='string' || !x.name)throw Error('Role name missing');
  return x.name;
}).sort();
const pick = keys => x => fields(object(x), keys.split(' '));
const requireFields=(value,keys)=>{
  if(keys.some(k=>value?.[k]===undefined || value[k]===null || value[k]===''))throw Error('Required response field missing');
  return value;
};
const publicURL = value => { const u = new URL(value); return u.protocol + '//' + u.host + u.pathname; };
const visibleConfig = new Set(['issuer', 'authorizationUrl', 'tokenUrl', 'userInfoUrl', 'jwksUrl', 'useJwksUrl',
  'validateSignature', 'clientId', 'syncMode', 'defaultScope', 'pkceEnabled', 'pkceMethod', 'clientAuthMethod',
  'disableUserInfo', 'useNonce', 'hideOnLogin', 'guiOrder', 'backchannelSupported']);
function broker(raw) {
  const idp = pick('alias enabled providerId linkOnly authenticateByDefault firstBrokerLoginFlowAlias postBrokerLoginFlowAlias trustEmail storeToken')(raw);
  idp.config = {};
  for (const [k,v] of Object.entries(raw.config || {})) {
    if (visibleConfig.has(k)) idp.config[k] = /Url$|^issuer$/.test(k) && /^https?:/.test(v) ? publicURL(v) : v;
  }
  return idp;
}
function client(raw) {
  const c = pick('id clientId enabled protocol publicClient standardFlowEnabled implicitFlowEnabled directAccessGrantsEnabled fullScopeAllowed authenticationFlowBindingOverrides defaultClientScopes optionalClientScopes notBefore')(raw);
  c.redirectUris = (raw.redirectUris || []).map(publicURL).sort();
  c.pkce = raw.attributes?.['pkce.code.challenge.method'] ?? null;
  c.mappers = sorted(raw.protocolMappers || [], 'name').map(m => ({
    ...pick('id name protocolMapper')(m), configHash:hash(m.config || {}),
    claim:m.config?.['claim.name'] ?? null, idToken:m.config?.['id.token.claim'] ?? null
  }));
  return c;
}
function executionList(value) {
  return array(value).map(x => fields(x,['id','providerId','displayName','requirement','authenticationFlow','level','index','priority','authenticationConfig','alias']));
}
export function flowSignature(executions) {
  return (executions || []).map(e => [e.providerId || e.displayName, e.requirement, e.level, !!e.authenticationFlow, e.configurationHash || '']);
}

// Only the laboratory's read-only transport enters this module. Every response is projected before retention.
export async function collect(lab) {
  const facts = [], issues = [];
  const mark = (path, detail) => issues.push({path, detail});
  async function read(path, sanitize, label, target, loader) {
    const at = iso();
    try {
      const value = sanitize(await (loader ? loader() : lab.read(path)));
      if (value === undefined) throw new Error('Missing response');
      facts.push({path, label, target, at, status:'OK', dataHash:hash(value), value:structuredClone(value)});
      return value;
    } catch (e) {
      const status = safeCode(e);
      facts.push({path, label, target, at, status, dataHash:'', value:null});
      mark(path, 'Read incomplete (' + status + ')');
      return null;
    }
  }
  // Exact names bound the scope. A full page triggers a next-page fetch; duplicates and caps are indeterminate.
  async function pages(path, sanitize, label, target) {
    const output = [], seen = new Set();
    const size = 50;
    for (let start = 0; start < 5000; start += size) {
      const pagePath = path + (path.includes('?') ? '&' : '?') + 'first=' + start + '&max=' + size;
      const result = await read(pagePath, raw => array(raw).map(sanitize), label, target);
      if (!result) return null;
      for (const item of result) {
        const key = item.id ?? item.name ?? item.alias;
        if (!key || seen.has(key)) { mark(path, 'Unstable or duplicate page'); return null; }
        seen.add(key); output.push(item);
      }
      if (result.length < size) return output;
    }
    mark(path, 'Pagination limit reached');
    return null;
  }
  const realm = await read('', x=>requireFields(pick('realm enabled browserFlow firstBrokerLoginFlow loginWithEmailAllowed registrationAllowed resetPasswordAllowed otpPolicyType passwordPolicy notBefore requiredCredentials')(x),['realm','enabled','browserFlow','firstBrokerLoginFlow']), 'Realm authentication settings', lab.realm);
  const idp = await read('identity-provider/instances/' + lab.idp, x=>requireFields(broker(x),['alias','enabled','providerId']), 'Identity provider switch', lab.idp);
  const providerList = await pages('identity-provider/instances', x => fields(x,['alias','enabled','providerId']), 'Available identity providers', lab.realm);
  const idpMappers = await read('identity-provider/instances/'+lab.idp+'/mappers', x => sorted(array(x).map(pick('id name identityProviderMapper')), 'id'), 'Broker attribute and role mappers', lab.idp);
  const flows = await read('authentication/flows', x => sorted(array(x).map(pick('id alias builtIn topLevel')), 'alias'), 'Flow definitions', lab.realm);
  const flowExecutions = {};
  for (const alias of new Set([realm?.browserFlow, idp?.firstBrokerLoginFlowAlias || 'first broker login', idp?.postBrokerLoginFlowAlias].filter(Boolean))) {
    const path = 'authentication/flows/' + encodeURIComponent(alias) + '/executions';
    const ex = await read(path, executionList, 'Authentication flow requirements', alias);
    flowExecutions[alias] = ex;
    for (const e of ex || []) {
      if (!e.authenticationConfig) continue;
      const value = await read('authentication/config/' + e.authenticationConfig, raw => {
        const c = object(raw).config || {};
        // Keep the digest for change detection. Do not persist free-form authenticator config.
        return {id:raw.id, parameterNames:Object.keys(c).sort(), fingerprint:hash(c)};
      }, 'Authenticator configuration fingerprint', alias);
      e.configurationHash = value?.fingerprint || 'missing';
    }
  }
  const clients = {};
  for (const app of lab.apps) {
    const target = 'clients?clientId=' + encodeURIComponent(app);
    const list = await pages(target, x => fields(x,['id','clientId']), 'Exact client lookup', app);
    if (list?.length !== 1 || list[0].clientId !== app) { mark(target, 'Expected one exact client'); continue; }
    clients[app] = await read('clients/' + list[0].id, client, 'OIDC client and flow bindings', app);
  }
  const scopeCatalog=await read('client-scopes',x=>sorted(array(x).map(pick('id name protocol')),'name'),'Client scope catalog',lab.realm);
  const scopeDefinitions={};
  for(const name of new Set(Object.values(clients).flatMap(c=>c?.defaultClientScopes || []))){
    const ref=scopeCatalog?.find(s=>s.name===name);
    if(!ref){mark('client-scopes','A bound client scope was not collected');continue;}
    scopeDefinitions[name]=await read('client-scopes/'+ref.id+'/protocol-mappers/models',x=>sorted(array(x),'name').map(m=>({
      name:m.name,kind:m.protocolMapper,configHash:hash(m.config || {})
    })),'Active client scope claim mappers',name);
  }
  const users = {};
  for (const name of lab.users) {
    const search = 'users?exact=true&username=' + encodeURIComponent(name);
    const list = await pages(search, x=>requireFields(pick('id username enabled requiredActions federationLink notBefore')(x),['id','username','enabled','requiredActions']), 'Exact user lookup', name);
    if (list?.length !== 1 || list[0].username !== name) { mark(search, 'Expected one exact user'); continue; }
    const user = users[name] = {...list[0]};
    const path = 'users/' + user.id + '/';
    user.credentials = await read(path+'credentials', x => sorted(array(x).map(c=>requireFields(pick('id type createdDate priority')(c),['id','type'])), 'id'), 'Credential metadata', name);
    user.links = await read(path+'federated-identity', x => sorted(array(x).map(b=>requireFields(pick('identityProvider userId')(b),['identityProvider','userId'])), 'identityProvider'), 'Federated identity links', name);
    user.groups = await pages(path+'groups', pick('id name path'), 'Group memberships', name);
    user.roles = await read(path+'role-mappings/realm/composite', names, 'Effective realm roles', name);
    user.clientRoles = {};
    for (const [app,c] of Object.entries(clients)) if (c?.id) {
      user.clientRoles[app] = await read(path+'role-mappings/clients/'+c.id+'/composite', names, 'Effective client roles', name + '/' + app);
    }
  }
  const policyKeys='user app account resource allow deny role deniedRole minStrength';
  const policies = await read('policy://lab/declared-scope', x => sorted(array(x).map(p=>requireFields(pick(policyKeys)(p),policyKeys.split(' '))), 'user'), 'Declared business invariants', lab.realm, () => lab.policy());
  const bindings = await read('app://lab/account-bindings', x => array(x).map(raw => ({
    ...requireFields(pick('app issuer subject account resource user')(raw),['app','issuer','subject','account','resource']), roles:object(raw.roles)
  })), 'Application account and action mappings', lab.realm, () => lab.appFacts());
  const configHash = hash(facts.map(f => [f.target, f.path, f.status, f.dataHash]).sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b))));
  return {at:iso(), realm:lab.realm, baseUrl:lab.baseUrl, provider:lab.idp, configHash, issues, facts,
    realmSettings:realm, idp, providerList, idpMappers, flows, flowExecutions, clients, scopeDefinitions, users, policies:policies || [], bindings:bindings || []};
}
