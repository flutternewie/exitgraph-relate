import { randomUUID } from 'node:crypto';
import { launchRuntime, secret, version } from '../lab/runtime.mjs';
import { clientToken, defineRealms } from '../lab/realm.mjs';
import { apps, users, policies, startApp } from '../lab/apps.mjs';
import { holdContext, launchBrowser } from '../lab/browser.mjs';

function validChanges(input, previous, realmName) {
  if (!Array.isArray(input)) throw Error('Expected a list of maintenance operations.');
  const seen = new Set(previous.map((e) => e.kind + '/' + e.target));
  return input.map((item) => {
    if (!item || typeof item !== 'object') throw Error('Invalid maintenance operation.');
    const keys = Object.keys(item).sort().join(',');
    let event;
    if (
      item.kind === 'rotate' &&
      keys === 'holder,kind,user' &&
      users.includes(item.user) &&
      ['updated', 'previous'].includes(item.holder)
    ) {
      event = { kind: 'user-credential', target: item.user };
    } else if (item.kind === 'client-policy' && keys === 'app,kind' && apps.includes(item.app)) {
      event = { kind: 'oidc-client', target: item.app };
    } else if (item.kind === 'realm-policy' && keys === 'kind') {
      event = { kind: 'realm-policy', target: realmName };
    } else {
      throw Error('Unsupported maintenance operation or target.');
    }
    const key = event.kind + '/' + event.target;
    if (seen.has(key)) {
      throw Error('A target may be changed only once per rehearsal.');
    }
    seen.add(key);
    return { event, deliver: item.holder === 'updated' };
  });
}

export async function startMaintenanceLab() {
  const runtime = await launchRuntime();
  const realm = defineRealms(runtime);
  const beforeRealmCreation = Math.floor(Date.now() / 1000) - 180;
  const servers = {};
  const held = new Map();
  const userIds = new Map();
  const clients = new Map();
  const probes = new Set();
  const adminToken = clientToken(runtime.baseUrl, 'master', runtime.adminClient, runtime.adminSecret);
  const realmEndpoint = runtime.baseUrl + '/admin/realms/' + encodeURIComponent(realm.realm);
  let browser,
    originalRealmTime,
    epoch = null,
    events = [],
    valid = false,
    mutation = null,
    stopping = null;

  // Only callers inside this closure construct write paths, from fixture-owned IDs.
  async function admin(path, method = 'GET', body) {
    const response = await fetch(realmEndpoint + (path ? '/' + path : ''), {
      method,
      redirect: 'error',
      signal: AbortSignal.timeout(12_000),
      headers: {
        authorization: 'Bearer ' + (await adminToken()),
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (!response.ok)
      throw Error('Owned Keycloak maintenance ' + method + ' failed with HTTP ' + response.status + '.');
    if (method === 'GET') return response.json();
  }
  async function clientTime(app, requested) {
    const client = clients.get(app);
    if (!client) throw Error('Unknown fixture client.');
    const path = 'clients/' + client.id;
    const current = await admin(path);
    if (current.id !== client.id || current.clientId !== app || current.publicClient !== true)
      throw Error('Fixture client identity changed.');
    const existing = current.notBefore ?? 0;
    const value =
      requested ?? (existing === beforeRealmCreation ? beforeRealmCreation - 1 : beforeRealmCreation);
    if (existing !== value) await admin(path, 'PUT', { ...current, notBefore: value });
    const after = await admin(path);
    if (after.id !== client.id || after.clientId !== app || (after.notBefore ?? 0) !== value)
      throw Error('Client policy readback failed.');
  }
  async function realmTime(requested) {
    const current = await admin('');
    if (current.realm !== realm.realm) throw Error('Fixture realm identity changed.');
    const existing = current.notBefore ?? 0,
      value =
        requested ?? (existing === beforeRealmCreation ? beforeRealmCreation - 1 : beforeRealmCreation);
    // Keycloak updates the submitted realm fields; client/user collections are not submitted.
    if (existing !== value) await admin('', 'PUT', { realm: realm.realm, notBefore: value });
    const after = await admin('');
    if (after.realm !== realm.realm || (after.notBefore ?? 0) !== value)
      throw Error('Realm policy readback failed.');
  }
  function journal() {
    return Object.freeze({
      epoch,
      revision: events.length,
      events: Object.freeze([...events]),
      valid: valid && !mutation && !stopping,
    });
  }
  async function exclusive(action) {
    if (mutation || stopping || probes.size) throw Error('The fixture is busy.');
    mutation = Promise.resolve().then(action);
    try {
      return await mutation;
    } catch (error) {
      valid = false;
      throw error;
    } finally {
      mutation = null;
    }
  }
  async function reset() {
    await exclusive(async () => {
      epoch = randomUUID();
      events = [];
      valid = false;
      held.clear();
      await realmTime(originalRealmTime);
      for (const app of apps) await clientTime(app, clients.get(app).notBefore);
      await realm.configure({ passwords: { ada: true, ben: true }, changes: [] }, servers);
      for (const user of users) {
        await realm.prepare(user); // Also replaces a rotated password left by a preceding case.
        held.set(user, realm.password(user, 'local'));
      }
      valid = true;
    });
    return journal();
  }
  async function apply(input) {
    const copy = structuredClone(input);
    await exclusive(async () => {
      if (!valid) throw Error('A complete new fixture baseline is required.');
      const changes = validChanges(copy, events, realm.realm);
      for (const { event, deliver } of changes) {
        if (event.kind === 'user-credential') {
          const password = secret();
          await admin('users/' + userIds.get(event.target) + '/reset-password', 'PUT', {
            type: 'password',
            value: password,
            temporary: false,
          });
          // Possession belongs to the synthetic person. The same journal entry covers either delivery outcome.
          if (deliver) held.set(event.target, password);
        } else if (event.kind === 'oidc-client') {
          await clientTime(event.target);
        } else {
          await realmTime();
        }
        events.push(Object.freeze({ revision: events.length + 1, ...event }));
      }
    });
    return journal();
  }
  const actor = {
    issuer: realm.issuer,
    upstreamIssuer: realm.upstreamIssuer,
    password(user, route) {
      if (!users.includes(user) || !['legacy', 'local'].includes(route))
        throw Error('Unknown fixture login.');
      return route === 'local' ? held.get(user) : realm.password(user, 'legacy');
    },
  };
  async function probe(user, app, route) {
    if (stopping || mutation) throw Error('A browser cannot start during a fixture write.');
    const task = (async () => {
      const context = await holdContext(browser, actor, servers, user, app, route);
      try {
        return context.before;
      } finally {
        await context.close();
      }
    })();
    probes.add(task);
    try {
      return await task;
    } finally {
      probes.delete(task);
    }
  }
  async function switchBroker(enabled) {
    await exclusive(async () => {
      await realm.setEnabled(enabled);
      // Post-cutover probes still run. Further preflight reuse needs a new baseline epoch.
      valid = false;
    });
  }
  function stop() {
    if (stopping) return stopping;
    valid = false;
    stopping = (async () => {
      await Promise.allSettled([mutation, ...probes].filter(Boolean));
      try {
        await browser?.close();
      } finally {
        try {
          await Promise.all(Object.values(servers).map((server) => server.stop()));
        } finally {
          await runtime.stop();
        }
      }
    })();
    return stopping;
  }
  try {
    for (const app of apps)
      servers[app] = await startApp({ app, dir: runtime.dir, issuer: realm.issuer });
    await realm.initialize(servers);
    originalRealmTime = (await admin('')).notBefore ?? 0;
    for (const user of users) {
      const matches = await realm.read('users?exact=true&username=' + encodeURIComponent(user));
      if (matches.length !== 1 || matches[0].username !== user || !matches[0].id)
        throw Error('Ambiguous local fixture user.');
      userIds.set(user, matches[0].id);
    }
    for (const app of apps) {
      const matches = await realm.read('clients?clientId=' + encodeURIComponent(app));
      if (matches.length !== 1 || matches[0].clientId !== app || !matches[0].id)
        throw Error('Ambiguous local fixture client.');
      const current = await admin('clients/' + matches[0].id);
      if (current.clientId !== app || !current.publicClient) throw Error('Unexpected local client.');
      clients.set(app, { id: matches[0].id, notBefore: current.notBefore ?? 0 });
    }
    browser = await launchBrowser();
    const lab = Object.freeze({
      baseUrl: runtime.baseUrl,
      realm: realm.realm,
      issuer: realm.issuer,
      upstreamIssuer: realm.upstreamIssuer,
      idp: 'legacy',
      version,
      users: Object.freeze([...users]),
      apps: Object.freeze([...apps]),
      browserVersion: browser.version(),
      readerRoles: Object.freeze([...realm.readerRoles()]),
      policy: policies,
      appFacts: () => apps.flatMap((app) => servers[app].links()),
      read: realm.read,
      probe,
      disable: () => switchBroker(false),
      enable: () => switchBroker(true),
      stop,
    });
    await reset();
    return Object.freeze({ lab, reset, apply, journal, stop });
  } catch (error) {
    await stop();
    throw error;
  }
}
