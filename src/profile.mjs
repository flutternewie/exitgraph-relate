import { readFileSync } from 'node:fs';
import { flowSignature } from './collect.mjs';
import { hash } from './config.mjs';

const reference = JSON.parse(readFileSync(new URL('./flows.json',import.meta.url)));
const scopes=JSON.parse(readFileSync(new URL('./scopes.json',import.meta.url)));
export function profileIssue(snapshot) {
  if (snapshot.issues.length) return 'Read-only collection is incomplete: ' + snapshot.issues[0].path;
  const r = snapshot.realmSettings, p = snapshot.idp;
  if (!r?.enabled || r.browserFlow !== 'browser' || r.firstBrokerLoginFlow!=='first broker login' || !p || p.providerId !== 'oidc' || p.linkOnly || p.postBrokerLoginFlowAlias ||
      !Array.isArray(snapshot.idpMappers) || snapshot.idpMappers.length)
    return 'An identity provider or bound flow is outside the supported profile.';
  if (!snapshot.providerList || snapshot.providerList.length !== 1 || snapshot.providerList[0].alias !== p.alias)
    return 'The enabled/available providers differ from the single-broker fixture.';
  if (Object.keys(reference).length !== 2 || Object.keys(snapshot.flowExecutions).length !== 2)
    return 'The pinned built-in authentication flow definitions are incomplete.';
  for (const [name, digest] of Object.entries(reference)) {
    const flow = snapshot.flows?.find(f => f.alias === name);
    if (!flow?.builtIn || !snapshot.flowExecutions[name] || hash(flowSignature(snapshot.flowExecutions[name])) !== digest)
      return 'Unrecognized authenticator, requirement or condition in ' + name + '.';
  }
  for (const c of Object.values(snapshot.clients)) {
    const roleMapper=c?.mappers?.find(m=>m.protocolMapper==='oidc-usermodel-realm-role-mapper' && m.claim==='app_roles' && m.idToken==='true');
    if (!c?.enabled || c.protocol !== 'openid-connect' || !c.standardFlowEnabled || !c.publicClient || c.pkce!=='S256' ||
        !roleMapper || c.mappers.length!==1 || hash([...(c.defaultClientScopes || [])].sort())!==hash(scopes.activeScopes) ||
        Object.keys(c.authenticationFlowBindingOverrides || {}).length)
      return 'A client uses an unsupported OIDC flow or override.';
  }
  if(hash(snapshot.scopeDefinitions || {})!==scopes.definitionsHash)return 'An active client scope uses an unrecognized claim mapper or configuration.';
  for (const u of Object.values(snapshot.users)) {
    if (u.federationLink || u.requiredActions?.length || u.groups?.length || u.credentials?.some(c => c.type !== 'password'))
      return 'Additional user storage, group, required action or factor needs verification.';
  }
  if (Object.keys(snapshot.clients).length !== 2 || Object.keys(snapshot.users).length !== 2 || snapshot.policies.length !== 4)
    return 'The complete two-person, two-application scope could not be established.';
  return '';
}
