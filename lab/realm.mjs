import { randomUUID } from 'node:crypto';
import { secret } from './runtime.mjs';
import { apps, users, roleNames, policies, granted } from './apps.mjs';

const cleanError = (method, path, status) =>
  Object.assign(Error(`Keycloak ${method} ${path.split('?')[0]} returned HTTP ${status}.`), { status });
export function clientToken(baseUrl, realm, id, credential) {
  let cached,
    renew = 0;
  return async () => {
    if (cached && Date.now() < renew) return cached;
    const r = await fetch(`${baseUrl}/realms/${realm}/protocol/openid-connect/token`, {
      method: 'POST',
      body: new URLSearchParams({
        grant_type: 'client_credentials',
        client_id: id,
        client_secret: credential,
      }),
      signal: AbortSignal.timeout(12_000),
      redirect: 'error',
    });
    if (!r.ok) throw cleanError('POST', 'token', r.status);
    const body = await r.json();
    cached = body.access_token;
    renew = Date.now() + Math.max(1, body.expires_in - 15) * 1000;
    return cached;
  };
}
async function request(base, token, path, method = 'GET', body) {
  const r = await fetch(`${base}/${path}`, {
    method,
    headers: {
      authorization: `Bearer ${await token()}`,
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    redirect: 'error',
    signal: AbortSignal.timeout(12_000),
  });
  if (!r.ok) throw cleanError(method, path, r.status);
  const text = await r.text();
  return text ? JSON.parse(text) : null;
}
const removeSecrets = (value) => {
  if (Array.isArray(value)) return value.map(removeSecrets);
  if (value && typeof value === 'object')
    return Object.fromEntries(
      Object.entries(value)
        .filter(
          ([key]) =>
            !/^(?:password|token|secret|value|client[._-]?secret|secretData|credentialData|privateKey|accessToken|refreshToken|registrationAccessToken|certificatePem)$/i.test(
              key,
            ),
        )
        .map(([k, v]) => [k, removeSecrets(v)]),
    );
  return value;
};

export function defineRealms(runtime) {
  const suffix = randomUUID().slice(0, 12);
  const realm = `exitgraph-${suffix}`,
    upstream = `source-${suffix}`;
  const issuer = `${runtime.baseUrl}/realms/${realm}`,
    upstreamIssuer = `${runtime.baseUrl}/realms/${upstream}`;
  const adminRoot = `${runtime.baseUrl}/admin/realms`;
  const adminToken = clientToken(runtime.baseUrl, 'master', runtime.adminClient, runtime.adminSecret);
  const brokerSecret = secret(),
    readerSecret = secret();
  const readerId = 'exitgraph-reader';
  const readerToken = clientToken(runtime.baseUrl, realm, readerId, readerSecret);
  const localKeys = Object.fromEntries(users.map((u) => [u, secret()]));
  const upstreamKeys = Object.fromEntries(users.map((u) => [u, secret()]));
  const admin = (target, p, method, body) => request(`${adminRoot}/${target}`, adminToken, p, method, body);
  const master = (p, method, body) => request(adminRoot, adminToken, p, method, body);
  const ids = {},
    external = {},
    roles = {};
  let grantedReaderRoles = [];
  let pendingChanges = [];
  function assertPerson(u) {
    if (!users.includes(u)) throw Error('Unknown fixture user.');
  }
  async function createUser(target, user, password) {
    const body = {
      username: user,
      enabled: true,
      firstName: user === 'ada' ? 'Ada' : 'Ben',
      lastName: 'Example',
      email: `${user}@example.invalid`,
      emailVerified: true,
      requiredActions: [],
    };
    if (password) body.credentials = [{ type: 'password', value: password, temporary: false }];
    await admin(target, 'users', 'POST', body);
    const rows = await admin(target, `users?username=${user}&exact=true`);
    if (rows.length !== 1 || rows[0].username !== user)
      throw Error('Fixture identity was not uniquely created.');
    return rows[0].id;
  }
  async function createClient(target, rep) {
    await admin(target, 'clients', 'POST', {
      protocol: 'openid-connect',
      enabled: true,
      implicitFlowEnabled: false,
      directAccessGrantsEnabled: false,
      ...rep,
    });
    const rows = await admin(target, `clients?clientId=${encodeURIComponent(rep.clientId)}`);
    return rows.find((r) => r.clientId === rep.clientId).id;
  }
  function prepare(user) {
    assertPerson(user);
    return admin(realm, `users/${ids[user]}/reset-password`, 'PUT', {
      type: 'password',
      value: localKeys[user],
      temporary: false,
    });
  }
  async function setEnabled(enabled) {
    // The only target is an in-process fixture identifier on a freshly spawned loopback host.
    const path = 'identity-provider/instances/legacy';
    const current = await admin(realm, path);
    if (current.alias !== 'legacy' || current.config.issuer !== upstreamIssuer)
      throw Error('Unexpected broker configuration.');
    if (current.enabled === enabled) return;
    await admin(realm, path, 'PUT', {
      ...current,
      enabled,
      config: { ...current.config, clientSecret: brokerSecret },
    });
    const after = await admin(realm, path);
    if (after.enabled !== enabled) throw Error('Identity provider update did not take effect.');
    for (const user of users) {
      const links = await admin(realm, `users/${ids[user]}/federated-identity`);
      if (!links.some((l) => l.identityProvider === 'legacy' && l.userId === external[user]))
        throw Error('Federated link changed during provider update.');
    }
  }
  async function initialize(servers) {
    for (const name of [upstream, realm])
      await master('', 'POST', {
        realm: name,
        enabled: true,
        sslRequired: 'none',
        registrationAllowed: false,
        resetPasswordAllowed: false,
        rememberMe: false,
        editUsernameAllowed: false,
        bruteForceProtected: false,
      });
    await createClient(upstream, {
      clientId: 'exitgraph-broker',
      publicClient: false,
      secret: brokerSecret,
      standardFlowEnabled: true,
      redirectUris: [`${issuer}/broker/legacy/endpoint`],
    });
    for (const app of apps) {
      const client = await createClient(realm, {
        clientId: app,
        publicClient: true,
        standardFlowEnabled: true,
        redirectUris: [`${servers[app].origin}/callback`],
        webOrigins: [servers[app].origin],
        attributes: { 'pkce.code.challenge.method': 'S256' },
      });
      await admin(realm, `clients/${client}/protocol-mappers/models`, 'POST', {
        name: 'ExitGraph application roles',
        protocol: 'openid-connect',
        protocolMapper: 'oidc-usermodel-realm-role-mapper',
        config: {
          'claim.name': 'app_roles',
          'jsonType.label': 'String',
          multivalued: 'true',
          'id.token.claim': 'true',
          'access.token.claim': 'false',
          'userinfo.token.claim': 'false',
        },
      });
    }
    await admin(realm, 'identity-provider/instances', 'POST', {
      alias: 'legacy',
      displayName: 'Legacy workspace',
      providerId: 'oidc',
      enabled: true,
      trustEmail: false,
      storeToken: false,
      config: {
        issuer: upstreamIssuer,
        authorizationUrl: `${upstreamIssuer}/protocol/openid-connect/auth`,
        tokenUrl: `${upstreamIssuer}/protocol/openid-connect/token`,
        userInfoUrl: `${upstreamIssuer}/protocol/openid-connect/userinfo`,
        jwksUrl: `${upstreamIssuer}/protocol/openid-connect/certs`,
        validateSignature: 'true',
        useJwksUrl: 'true',
        clientId: 'exitgraph-broker',
        clientSecret: brokerSecret,
        syncMode: 'IMPORT',
        defaultScope: 'openid profile email',
      },
    });
    for (const name of roleNames) {
      await admin(realm, 'roles', 'POST', { name });
      roles[name] = await admin(realm, `roles/${encodeURIComponent(name)}`);
    }
    for (const user of users) {
      ids[user] = await createUser(realm, user);
      external[user] = await createUser(upstream, user, upstreamKeys[user]);
      await admin(realm, `users/${ids[user]}/federated-identity/legacy`, 'POST', {
        identityProvider: 'legacy',
        userId: external[user],
        userName: user,
      });
    }
    const reader = await createClient(realm, {
      clientId: readerId,
      publicClient: false,
      secret: readerSecret,
      serviceAccountsEnabled: true,
      standardFlowEnabled: false,
    });
    const scopes = await admin(realm, 'client-scopes');
    const adminScope = scopes.find((scope) => scope.name === 'kc-admin-api');
    if (!adminScope) throw Error('The built-in Keycloak Admin API audience scope is missing.');
    await admin(realm, `clients/${reader}/default-client-scopes/${adminScope.id}`, 'PUT');
    const sa = await admin(realm, `clients/${reader}/service-account-user`);
    const [management] = await admin(realm, 'clients?clientId=realm-management');
    const all = await admin(realm, `clients/${management.id}/roles`);
    const wanted = [
      'view-realm',
      'view-users',
      'view-identity-providers',
      'view-clients',
      'query-clients',
      'query-groups',
      'query-users',
    ];
    const available = all.filter((r) => wanted.includes(r.name));
    if (available.length !== wanted.length) throw Error('Read-only fixture roles are unavailable.');
    await admin(realm, `users/${sa.id}/role-mappings/clients/${management.id}`, 'POST', available);
    grantedReaderRoles = available.map((r) => r.name).sort();
    for (const app of apps) await servers[app].discovery();
  }
  async function configure(input, servers) {
    if (
      !input ||
      users.some((u) => typeof input.passwords?.[u] !== 'boolean') ||
      !Array.isArray(input.changes ?? [])
    )
      throw Error('Case requires a boolean password presence for both users.');
    for (const change of input.changes ?? [])
      if (
        !users.includes(change.user) ||
        !apps.includes(change.app) ||
        !['role-loss', 'role-gain', 'account-remap'].includes(change.kind)
      )
        throw Error('Unsupported lab fixture change.');
    pendingChanges = structuredClone(input.changes ?? []);
    await setEnabled(true);
    for (const app of apps) servers[app].reset();
    for (const user of users) {
      const path = `users/${ids[user]}`;
      const assigned = (await admin(realm, `${path}/role-mappings/realm`)).filter((r) =>
        roleNames.includes(r.name),
      );
      if (assigned.length) await admin(realm, `${path}/role-mappings/realm`, 'DELETE', assigned);
      await admin(
        realm,
        `${path}/role-mappings/realm`,
        'POST',
        granted(user).map((r) => roles[r]),
      );
      const passwords = (await admin(realm, `${path}/credentials`)).filter((c) => c.type === 'password');
      if (input.passwords[user]) {
        if (!passwords.length) await prepare(user);
      } else for (const cred of passwords) await admin(realm, `${path}/credentials/${cred.id}`, 'DELETE');
      for (const app of apps) servers[app].setLink(ids[user], `${app}-${user}`);
    }
  }
  async function applyChanges(servers) {
    for (const { user, app, kind } of pendingChanges) {
      if (kind === 'account-remap') {
        servers[app].setLink(ids[user], `${app}-${user === 'ada' ? 'ben' : 'ada'}`);
        continue;
      }
      const policy = policies().find((p) => p.app === app && p.user === user);
      const role = roles[kind === 'role-loss' ? policy.role : policy.deniedRole];
      await admin(realm, `users/${ids[user]}/role-mappings/realm`, kind === 'role-loss' ? 'DELETE' : 'POST', [
        role,
      ]);
    }
  }
  async function repair(user, app, servers) {
    const expected = policies().find((p) => p.user === user && p.app === app);
    if (!expected) throw Error('Unknown fixture pair.');
    const path = `users/${ids[user]}/role-mappings/realm`;
    const assigned = new Set((await admin(realm, path)).map((r) => r.name));
    const needed = [...new Set([expected.role, `${app}:view`])].filter((r) => !assigned.has(r));
    if (needed.length)
      await admin(
        realm,
        path,
        'POST',
        needed.map((r) => roles[r]),
      );
    if (assigned.has(expected.deniedRole)) await admin(realm, path, 'DELETE', [roles[expected.deniedRole]]);
    const link = servers[app].links().find((l) => l.issuer === issuer && l.subject === ids[user]);
    if (link?.account !== expected.account) servers[app].setLink(ids[user], expected.account);
  }
  async function read(path = '') {
    const p = path.replace(/^\//, '');
    const decoded = decodeURIComponent(p);
    if (/(?:^|\/)(?:\.{1,2}|client-secret|registration-access-token)(?:\/|$)|[\\#]|:\/\/|^\//i.test(decoded))
      throw Error('Unsupported read path.');
    const value = await request(`${adminRoot}/${realm}`, readerToken, p);
    return removeSecrets(value);
  }
  return {
    realm,
    upstream,
    issuer,
    upstreamIssuer,
    initialize,
    configure,
    applyChanges,
    repair,
    prepare,
    read,
    setEnabled,
    readerRoles: () => [...grantedReaderRoles],
    password: (user, route) => {
      assertPerson(user);
      return (route === 'legacy' ? upstreamKeys : localKeys)[user];
    },
  };
}
