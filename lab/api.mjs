import { launchRuntime, version } from './runtime.mjs';
import { apps, users, policies, startApp } from './apps.mjs';
import { defineRealms } from './realm.mjs';
import { launchBrowser, holdContext } from './browser.mjs';

export async function startLab() {
  const runtime = await launchRuntime();
  const realms = defineRealms(runtime),
    servers = {};
  let browser,
    stopped = false;
  const stop = async () => {
    if (stopped) return;
    stopped = true;
    try {
      await browser?.close();
    } finally {
      try {
        await Promise.all(Object.values(servers).map((s) => s.stop()));
      } finally {
        await runtime.stop();
      }
    }
  };
  try {
    for (const app of apps) servers[app] = await startApp({ app, dir: runtime.dir, issuer: realms.issuer });
    await realms.initialize(servers);
    browser = await launchBrowser();
    const hold = (user, app, route) => holdContext(browser, realms, servers, user, app, route);
    return {
      baseUrl: runtime.baseUrl,
      realm: realms.realm,
      idp: 'legacy',
      issuer: realms.issuer,
      upstreamIssuer: realms.upstreamIssuer,
      version,
      users: [...users],
      apps: [...apps],
      browserVersion: browser.version(),
      readerRoles: realms.readerRoles(),
      policy: policies,
      appFacts: () => apps.flatMap((a) => servers[a].links()),
      hold,
      read: realms.read,
      prepare: realms.prepare,
      configure: (input) => realms.configure(input, servers),
      seed: (input) => realms.configure(input, servers),
      applyChanges: () => realms.applyChanges(servers),
      repair: (user, app) => realms.repair(user, app, servers),
      enable: () => realms.setEnabled(true),
      disable: () => realms.setEnabled(false),
      async probe(user, app, route) {
        const session = await hold(user, app, route);
        try {
          return session.before;
        } finally {
          await session.close();
        }
      },
      stop,
    };
  } catch (e) {
    await stop();
    throw e;
  }
}
