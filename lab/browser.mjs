import { existsSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { policies } from './apps.mjs';

export async function launchBrowser() {
  const systemChrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
  const executablePath =
    process.env.EXITGRAPH_CHROMIUM ||
    (existsSync(chromium.executablePath())
      ? chromium.executablePath()
      : process.platform === 'darwin' && existsSync(systemChrome)
        ? systemChrome
        : undefined);
  return chromium.launch({ headless: true, executablePath });
}

async function readActions(page, p) {
  return page.evaluate(async (policy) => {
    const endpoint = await fetch('/session');
    if (!endpoint.ok) return { session: null, results: [] };
    const session = await endpoint.json();
    const results = [];
    for (const action of new Set(['view', policy.allow, policy.deny])) {
      const r = await fetch(`/resources/${policy.resource}/${action}`, {
        method: action === 'view' ? 'GET' : 'POST',
        headers: { 'X-ExitGraph-Action': '1' },
      });
      const b = await r.json();
      results.push({
        action,
        status: r.status,
        resource: b.resource ?? null,
        account: b.account ?? null,
        state: b.state ?? null,
        revision: b.revision ?? null,
        serverAction: b.action ?? null,
        error: b.error ?? null,
      });
    }
    return { session, results };
  }, p);
}

export async function holdContext(browser, realm, servers, user, app, route) {
  const policy = policies().find((p) => p.user === user && p.app === app);
  if (!policy || !['legacy', 'local'].includes(route)) throw Error('Unsupported browser fixture request.');
  const context = await browser.newContext({ locale: 'en-US', serviceWorkers: 'block' });
  const page = await context.newPage();
  page.setDefaultTimeout(7000);
  const appOrigin = servers[app].origin;
  const localRealm = new URL(realm.issuer),
    wanted = new URL(route === 'legacy' ? realm.upstreamIssuer : realm.issuer);
  const steps = [];
  let interactions = 0;
  const observedAt = () => new Date().toISOString();
  const base = {
    user,
    app,
    route,
    fresh: true,
    login: false,
    identity: null,
    resource: null,
    actions: {},
    strength: 0,
    authTime: null,
    pathObserved: false,
    steps,
    interactions,
  };
  const failure = (reasonCode, reason) => ({
    ...base,
    steps: [...steps],
    interactions,
    reasonCode,
    reason,
    observedAt: observedAt(),
  });
  async function inspect(fresh = true) {
    if (page.url() !== `${appOrigin}/`)
      return { ...failure('error', 'The application session could not be inspected.'), fresh };
    const { session, results } = await readActions(page, policy);
    if (!session) return { ...failure('error', 'The application session expired before inspection.'), fresh };
    const verified = results.every(
      (r) =>
        r.serverAction === r.action &&
        r.resource === policy.resource &&
        ((r.status === 200 &&
          r.account === session.identity.account &&
          Number.isInteger(r.revision) &&
          typeof r.state === 'string') ||
          (r.status === 403 && r.error === 'role_denied')),
    );
    if (!verified)
      return { ...failure('error', 'A protected endpoint returned an unrecognized response.'), fresh };
    const view = results.find((r) => r.action === 'view');
    return {
      ...base,
      fresh,
      login: true,
      identity: session.identity,
      authTime: session.authTime,
      resource: view?.status === 200 ? view.resource : null,
      actions: Object.fromEntries(results.map((r) => [r.action, r.status])),
      actionResults: results,
      steps: [...steps],
      interactions: fresh ? interactions : 0,
      strength: 1,
      pathObserved: true,
      observedAt: observedAt(),
      reasonCode: 'ok',
      reason: fresh
        ? 'A password form was submitted in the expected realm. The application validated the ID token and returned its protected resource responses.'
        : 'The same application session supplied the protected responses.',
    };
  }
  let stage = 'opening a new authorization request';
  let before;
  try {
    if ((await context.cookies()).length !== 0) throw Error('unexpected context state');
    const seenPosts = [];
    page.on('request', (request) => {
      if (request.method() !== 'POST' || !request.isNavigationRequest()) return;
      const url = new URL(request.url());
      if (url.origin === localRealm.origin && /\/login-actions\/authenticate$/.test(url.pathname))
        seenPosts.push(url.pathname);
    });
    await page.goto(`${appOrigin}/login?route=${route}`, { waitUntil: 'domcontentloaded', timeout: 12_000 });
    stage = 'locating the expected realm password form';
    const form = page
      .locator('form')
      .filter({ has: page.locator('input[type=password]') })
      .first();
    const actual = new URL(page.url());
    if (
      actual.origin === wanted.origin &&
      actual.pathname.startsWith(`${wanted.pathname}/`) &&
      (await form.count())
    ) {
      const action = new URL(await form.getAttribute('action'), actual);
      if (
        action.origin !== wanted.origin ||
        action.pathname !== `${wanted.pathname}/login-actions/authenticate`
      )
        throw Error('unexpected form destination');
      steps.push(route === 'legacy' ? 'Upstream realm password form' : 'Local realm password form');
      await form.locator('[name=username]').fill(user);
      await form.locator('[name=password]').fill(realm.password(user, route));
      stage = 'submitting the password form';
      await Promise.all([
        page.waitForEvent('domcontentloaded', { timeout: 12_000 }),
        form.locator('[type=submit]').first().click(),
      ]);
      interactions = 1;
      if (
        !seenPosts.includes(action.pathname) ||
        (route === 'local' &&
          seenPosts.some((p) => p.startsWith(`${new URL(realm.upstreamIssuer).pathname}/`)))
      )
        throw Error('unexpected submission path');
      steps.push(
        route === 'legacy' ? 'Password submitted to upstream realm' : 'Password submitted to local realm',
      );
      stage = 'waiting for the relying party or a Keycloak denial';
      if (page.url() === `${appOrigin}/`) {
        steps.push('Application callback completed');
        before = await inspect();
      } else if (
        new URL(page.url()).origin === wanted.origin &&
        new URL(page.url()).pathname.startsWith(`${wanted.pathname}/`) &&
        /invalid username or password|invalid password|invalid user credentials/i.test(
          await page.locator('body').innerText(),
        )
      ) {
        before = {
          ...failure('denied', 'Keycloak rejected the password submitted to the expected realm.'),
          pathObserved: true,
        };
      } else if (
        new URL(page.url()).origin === appOrigin &&
        new URL(page.url()).pathname === '/callback' &&
        (await page.locator('body').innerText()).includes('app_account_missing')
      ) {
        before = failure('denied', 'The application has no account linked to this verified identity.');
      } else {
        before = failure(
          'error',
          'The flow did not reach the expected application callback or a recognized credential denial.',
        );
      }
    } else if (
      actual.origin === localRealm.origin &&
      /identity provider.*(?:not enabled|disabled|not available)/i.test(
        await page.locator('body').innerText(),
      )
    ) {
      before = failure('denied', 'Keycloak reported that the selected identity provider is unavailable.');
    } else {
      before = failure('error', 'The selected login route did not present the expected realm password form.');
    }
  } catch {
    before = failure('error', `The browser could not finish ${stage}.`);
  }
  async function capture(action, path) {
    if (!before.login || ![policy.allow, policy.deny].includes(action) || page.url() !== `${appOrigin}/`)
      throw Error('Capture requires an authenticated test application.');
    await page.locator(`button[data-action="${action}"]`).click();
    const status = before.actions[action];
    await page.waitForFunction(
      (expected) => document.querySelector('output')?.textContent.startsWith(String(expected)),
      status,
    );
    await page.screenshot({ path });
  }
  return {
    before,
    check: () => (before.login ? inspect(false) : Promise.resolve({ ...before, fresh: false })),
    capture,
    close: () => context.close(),
  };
}
