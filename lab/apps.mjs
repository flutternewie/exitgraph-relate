import http from 'node:http';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createLocalJWKSet, jwtVerify } from 'jose';
import { secret } from './runtime.mjs';

export const users = ['ada', 'ben'];
export const apps = ['projects', 'reports'];
const catalog = {
  projects: {
    resource: 'project-atlas',
    title: 'Atlas migration',
    actions: ['view', 'approve', 'archive'],
    permissions: { ada: ['approve', 'archive'], ben: ['view', 'approve'] },
  },
  reports: {
    resource: 'report-quarterly',
    title: 'Quarterly access review',
    actions: ['view', 'publish', 'admin'],
    permissions: { ada: ['view', 'publish'], ben: ['publish', 'admin'] },
  },
};
export const roleName = (app, action) => `${app}:${action}`;
export const roleNames = apps.flatMap((app) => catalog[app].actions.map((a) => roleName(app, a)));
export function policies() {
  return users.flatMap((user) =>
    apps.map((app) => {
      const [allow, deny] = catalog[app].permissions[user];
      return {
        user,
        app,
        account: `${app}-${user}`,
        resource: catalog[app].resource,
        allow,
        deny,
        role: roleName(app, allow),
        deniedRole: roleName(app, deny),
        minStrength: 1,
      };
    }),
  );
}
export function granted(user) {
  return [
    ...new Set(
      apps.flatMap((app) => ['view', catalog[app].permissions[user][0]].map((a) => roleName(app, a))),
    ),
  ];
}
const json = (res, status, data, headers = {}) => {
  res.writeHead(status, {
    'content-type': 'application/json',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
    ...headers,
  });
  res.end(JSON.stringify(data));
};
const redirect = (res, location, cookie) => {
  res.writeHead(302, { location, 'cache-control': 'no-store', ...(cookie ? { 'set-cookie': cookie } : {}) });
  res.end();
};
const cookie = (name, value, age) => `${name}=${value}; Path=/; SameSite=Lax; HttpOnly; Max-Age=${age}`;
const getCookie = (req, name) =>
  (req.headers.cookie || '')
    .split(';')
    .map((s) => s.trim())
    .find((s) => s.startsWith(`${name}=`))
    ?.slice(name.length + 1);

export async function startApp({ app, dir, issuer }) {
  const config = catalog[app];
  const db = new DatabaseSync(join(dir, `${app}.sqlite`));
  db.exec(`CREATE TABLE links(issuer TEXT, subject TEXT, account TEXT NOT NULL, PRIMARY KEY(issuer, subject));
           CREATE TABLE resources(id TEXT PRIMARY KEY, title TEXT NOT NULL, state TEXT NOT NULL, revision INTEGER NOT NULL);`);
  db.prepare('INSERT INTO resources VALUES (?, ?, ?, 0)').run(config.resource, config.title, 'open');
  let metadata, keys;
  const sessions = new Map();
  const pending = new Map();
  const sessionCookie = `eg_${app}_sid`,
    flowCookie = `eg_${app}_flow`;
  let origin;
  function links() {
    return db
      .prepare('SELECT issuer, subject, account FROM links ORDER BY subject')
      .all()
      .map((row) => ({
        ...row,
        app,
        resource: config.resource,
        roles: Object.fromEntries(config.actions.map((a) => [a, roleName(app, a)])),
      }));
  }
  function setLink(subject, account) {
    db.prepare(
      'INSERT INTO links VALUES(?,?,?) ON CONFLICT(issuer,subject) DO UPDATE SET account=excluded.account',
    ).run(issuer, subject, account);
  }
  async function discovery() {
    const get = async (url) => {
      const r = await fetch(url, { signal: AbortSignal.timeout(5000), redirect: 'error' });
      if (!r.ok) throw Error('OIDC metadata unavailable.');
      return r.json();
    };
    metadata = await get(`${issuer}/.well-known/openid-configuration`);
    if (
      metadata.issuer !== issuer ||
      [metadata.authorization_endpoint, metadata.token_endpoint, metadata.jwks_uri].some(
        (u) => !u.startsWith(`${issuer}/`),
      )
    )
      throw Error('Unexpected local issuer metadata.');
    keys = createLocalJWKSet(await get(metadata.jwks_uri));
  }
  async function callback(req, res, url) {
    const flow = getCookie(req, flowCookie);
    const transaction = pending.get(flow);
    pending.delete(flow);
    if (
      !transaction ||
      transaction.state !== url.searchParams.get('state') ||
      !url.searchParams.get('code') ||
      transaction.started < Date.now() / 1000 - 90
    )
      return json(res, 400, { error: 'invalid_callback' });
    const token = await fetch(metadata.token_endpoint, {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(8000),
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        client_id: app,
        code: url.searchParams.get('code'),
        redirect_uri: `${origin}/callback`,
        code_verifier: transaction.verifier,
      }),
    });
    if (!token.ok) return json(res, 401, { error: 'code_exchange_failed' });
    const body = await token.json();
    const { payload } = await jwtVerify(body.id_token, keys, {
      issuer,
      audience: app,
      algorithms: ['RS256'],
      clockTolerance: 2,
      requiredClaims: ['sub', 'iat', 'exp', 'nonce', 'auth_time'],
    });
    const now = Math.floor(Date.now() / 1000);
    if (
      payload.nonce !== transaction.nonce ||
      (payload.azp !== undefined && payload.azp !== app) ||
      (Array.isArray(payload.aud) && payload.aud.length > 1 && payload.azp !== app) ||
      typeof payload.sub !== 'string' ||
      !payload.sub ||
      !Number.isSafeInteger(payload.auth_time) ||
      !Number.isSafeInteger(payload.iat) ||
      payload.iat > now + 2 ||
      payload.auth_time < transaction.started - 2 ||
      payload.auth_time > now + 2 ||
      payload.auth_time > payload.iat + 2
    )
      return json(res, 401, { error: 'authentication_evidence_invalid' });
    const link = db
      .prepare('SELECT account FROM links WHERE issuer=? AND subject=?')
      .get(issuer, payload.sub);
    if (!link) return json(res, 403, { error: 'app_account_missing' });
    const sid = secret();
    sessions.set(sid, {
      identity: { issuer, subject: payload.sub, account: link.account },
      authTime: payload.auth_time,
      roles: Array.isArray(payload.app_roles) ? payload.app_roles : [],
      expires: Math.min(payload.exp, now + 300),
    });
    redirect(res, `${origin}/`, [cookie(sessionCookie, sid, 300), cookie(flowCookie, '', 0)]);
  }
  const server = http.createServer((req, res) => {
    const handle = async () => {
      if (req.headers.host !== new URL(origin).host) return json(res, 400, { error: 'incorrect_host' });
      const url = new URL(req.url, origin),
        p = url.pathname;
      if (req.method === 'GET' && p === '/login') {
        if (!metadata || !['legacy', 'local'].includes(url.searchParams.get('route')))
          return json(res, 400, { error: 'invalid_login' });
        const flow = secret(),
          state = secret(),
          nonce = secret(),
          verifier = secret();
        const started = Math.floor(Date.now() / 1000);
        for (const [id, item] of pending) if (item.started < started - 90) pending.delete(id);
        pending.set(flow, { state, nonce, verifier, started });
        const target = new URL(metadata.authorization_endpoint);
        target.search = new URLSearchParams({
          client_id: app,
          redirect_uri: `${origin}/callback`,
          response_type: 'code',
          scope: 'openid',
          state,
          nonce,
          max_age: '0',
          prompt: 'login',
          code_challenge: createHash('sha256').update(verifier).digest('base64url'),
          code_challenge_method: 'S256',
        });
        if (url.searchParams.get('route') === 'legacy') target.searchParams.set('kc_idp_hint', 'legacy');
        return redirect(res, target.href, cookie(flowCookie, flow, 90));
      }
      if (req.method === 'GET' && p === '/callback') return callback(req, res, url);
      const sid = getCookie(req, sessionCookie),
        s = sessions.get(sid);
      if (!s || s.expires < Math.floor(Date.now() / 1000)) {
        if (s) sessions.delete(sid);
        return json(res, 401, { error: 'session_required' });
      }
      if (req.method === 'GET' && p === '/session')
        return json(res, 200, { identity: s.identity, authTime: s.authTime });
      if (req.method === 'GET' && p === '/') {
        // Names are fixture-defined, never taken from claims or incoming query strings.
        const title = app === 'projects' ? 'Project desk' : 'Report desk';
        if (!s.roles.includes(roleName(app, 'view'))) return json(res, 403, { error: 'role_denied' });
        const row = db.prepare('SELECT state,revision FROM resources WHERE id=?').get(config.resource);
        const buttons = config.actions
          .map(
            (action) =>
              `<button data-action="${action}">${action[0].toUpperCase() + action.slice(1)}</button>`,
          )
          .join(' ');
        res.writeHead(200, {
          'content-type': 'text/html; charset=utf-8',
          'cache-control': 'no-store',
          'referrer-policy': 'no-referrer',
          'content-security-policy':
            "default-src 'self'; script-src 'self'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'",
        });
        res.end(`<!doctype html><html lang="en"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title>
        <style>*{box-sizing:border-box}body{margin:0;font:18px/1.55 system-ui,sans-serif;background:#eef2f6;color:#16283a}header{background:#203448;color:white;padding:1.2rem max(5vw,calc((100% - 56rem)/2));display:flex;align-items:center;justify-content:space-between;gap:1rem}header strong{white-space:nowrap;font-size:1.3rem}header span{font-size:.92rem}main{width:min(90%,56rem);margin:6vh auto;background:white;padding:clamp(1.3rem,4vw,3.5rem);border-top:4px solid #187795}h1{line-height:1.1;font-size:clamp(2rem,5vw,3.5rem);margin:.65rem 0 1rem}p{margin:.35rem 0}.muted{color:#4e6172}.actions{margin:2rem 0 .75rem;display:flex;flex-wrap:wrap;gap:.6rem}button{font:inherit;font-weight:600;color:#153e54;border:1px solid #9eb6c0;background:#f3f9fa;padding:.45em 1.25em;border-radius:4px;cursor:pointer}button:focus-visible{outline:3px solid #087e9c}output{display:block;font-variant-numeric:tabular-nums;border-left:4px solid #207e65;padding:.75em 1em;background:#ecf6f3}output:empty{display:none}output[data-denied=true]{border-color:#ad4630;background:#fdf0ec}</style>
        <header><strong>${title}</strong><span>Signed in as <b>${s.identity.account}</b></span></header>
        <main><p class="muted">Resource ${config.resource}</p><h1>${config.title}</h1><p>State <strong id="state">${row.state}</strong> · Revision <strong id="revision">${row.revision}</strong></p><div class="actions">${buttons}</div><output aria-live="polite"></output></main><script src="/app.js"></script></html>`);
        return;
      }
      if (req.method === 'GET' && p === '/app.js') {
        res.writeHead(200, { 'content-type': 'text/javascript', 'cache-control': 'no-store' });
        res.end(
          `document.querySelectorAll('button').forEach(b=>b.onclick=async()=>{const a=b.dataset.action;const r=await fetch('/resources/${config.resource}/'+a,{method:a==='view'?'GET':'POST',headers:{'X-ExitGraph-Action':'1'}});const v=await r.json();const out=document.querySelector('output');out.dataset.denied=String(!r.ok);if(r.ok){document.querySelector('#state').textContent=v.state;document.querySelector('#revision').textContent=v.revision}out.textContent=r.status+' · '+(r.ok?b.textContent+' succeeded for '+v.resource:b.textContent+' denied for '+v.resource);});`,
        );
        return;
      }
      const action = p.split('/').at(-1);
      if (
        !config.actions.includes(action) ||
        p !== `/resources/${config.resource}/${action}` ||
        req.method !== (action === 'view' ? 'GET' : 'POST')
      )
        return json(res, 404, { error: 'action_unknown' });
      if (
        req.method === 'POST' &&
        (req.headers.origin !== origin || req.headers['x-exitgraph-action'] !== '1')
      )
        return json(res, 403, { error: 'origin_check_failed' });
      if (!s.roles.includes(roleName(app, action)))
        return json(res, 403, { error: 'role_denied', resource: config.resource, action });
      if (action !== 'view')
        db.prepare('UPDATE resources SET state=?,revision=revision+1 WHERE id=?').run(
          { approve: 'approved', archive: 'archived', publish: 'published', admin: 'reviewed' }[action],
          config.resource,
        );
      const result = db
        .prepare('SELECT id AS resource,title,state,revision FROM resources WHERE id=?')
        .get(config.resource);
      return json(res, 200, { ...result, action, account: s.identity.account });
    };
    handle().catch(() => {
      if (!res.headersSent) json(res, 500, { error: 'app_processing_error' });
      else res.end();
    });
  });
  server.listen(0, '127.0.0.1');
  try {
    await once(server, 'listening');
  } catch (e) {
    db.close();
    throw e;
  }
  origin = `http://127.0.0.1:${server.address().port}`;
  return {
    origin,
    links,
    setLink,
    discovery,
    reset() {
      sessions.clear();
      pending.clear();
      db.prepare('UPDATE resources SET state=?, revision=0').run('open');
    },
    async stop() {
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
      db.close();
    },
  };
}
