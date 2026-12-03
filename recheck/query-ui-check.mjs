import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, mkdir } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Database } from '@relate/relate';
import { launchBrowser } from '../lab/browser.mjs';
import { PATH_QUERY, LINEAGE_QUERY } from './relations.mjs';

const repo = fileURLToPath(new URL('../', import.meta.url));
const dist = join(repo, 'web/dist');
const archive = JSON.parse(await readFile(join(dist, 'recheck-graph.json')));
const screenshotDir = process.argv[2];
if (screenshotDir) await mkdir(screenshotDir, { recursive: true });
const pinned = { paths: PATH_QUERY, receipts: LINEAGE_QUERY };
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');
const [binary, distribution] = await Promise.all([
  readFile(join(dist, 'engine/relate_bg.wasm')),
  readFile(join(repo, 'web/node_modules/@relate/relate-wasm/relate_bg.wasm')),
]);
assert.equal(binary.subarray(0, 4).toString('hex'), '0061736d');
assert.equal(sha(binary), sha(distribution), 'The served engine must match the installed official package.');
const displayLabels = {
  user: 'Person',
  app: 'App',
  change: 'Change',
  dependency: 'Scope',
  revision: 'Revision',
  decision: 'Plan',
  status: 'Status',
  receiptTime: 'Observed at (UTC)',
  originalConfigHash: 'Receipt settings SHA-256',
};
assert.deepEqual(archive.queries, pinned);
const native = new Map();
for (const item of archive.cases) {
  const path = join(repo, 'evaluation/recheck/runs/first', item.folder, 'recheck.rl');
  assert.equal(sha(await readFile(path)), item.storeSHA256, 'Native file mismatch for ' + item.id);
  const conn = Database.open(path, { readOnly: true }).connect();
  const results = {};
  for (const [kind, query] of Object.entries(pinned)) {
    const { columns, rows } = conn.query(query, { snap: item.snapshot });
    const canonical = rows.map((row) =>
      Object.keys(row)
        .sort()
        .map((key) => [key, row[key]]),
    );
    assert.equal(
      sha(JSON.stringify(canonical)),
      item.nativeDigests[kind],
      item.id + '/' + kind + ' native digest',
    );
    results[kind] = { columns, rows };
  }
  native.set(item.id, results);
}
const specimen = archive.cases.find((c) => c.id === 'h06') || archive.cases[0];
const mounted = '/exitgraph-relate/';
const served = [];
let tampered = false,
  missingEngine = false;
const mime = {
  '.html': 'text/html',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.json': 'application/json',
  '.wasm': 'application/wasm',
  '.woff2': 'font/woff2',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain',
};
const publicAssets = new Set([
  'index.html',
  'recheck.html',
  'recheck.css',
  'recheck.js',
  'recheck-data.json',
  'style.css',
  'query.html',
  'query.js',
  'query.css',
  'query-worker.js',
  'recheck-graph.json',
  'mark.svg',
  'fonts/dm-sans.woff2',
  'fonts/barlow-semi-condensed-600.woff2',
  'licenses/Relate-LICENSE.txt',
  'licenses/Relate-THIRDPARTY.txt',
]);
const server = createServer(async (req, res) => {
  const path = new URL(req.url, 'http://localhost').pathname;
  const file = path.slice(mounted.length) || 'index.html';
  if (
    req.method !== 'GET' ||
    !path.startsWith(mounted) ||
    !(publicAssets.has(file) || (/^engine\/[a-zA-Z0-9_./-]+$/.test(file) && !file.split('/').includes('..')))
  ) {
    res.writeHead(404).end();
    return;
  }
  served.push(file);
  if (missingEngine && file === 'engine/relate_bg.wasm') {
    res.writeHead(404).end();
    return;
  }
  try {
    let data;
    if (file === 'recheck-graph.json' && tampered) {
      const copy = structuredClone(archive);
      copy.cases.find((c) => c.id === specimen.id).nativeDigests.paths = '0'.repeat(64);
      data = JSON.stringify(copy);
    } else data = await readFile(join(dist, file));
    res
      .writeHead(200, {
        'Content-Type': mime[extname(file)] || 'application/octet-stream',
        'Cache-Control': 'no-store',
      })
      .end(data);
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
const origin = 'http://127.0.0.1:' + server.address().port;
const entry = origin + mounted;
let browser;
try {
  browser = await launchBrowser();
  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    serviceWorkers: 'block',
  });
  const external = [],
    errors = [],
    workers = [];
  await context.route('**/*', (route) => {
    const url = route.request().url();
    if (new URL(url).origin !== origin) {
      external.push(url);
      return route.abort();
    }
    return route.continue();
  });
  const page = await context.newPage();
  page.on('pageerror', (err) => errors.push(err.message));
  page.on('worker', (worker) => workers.push(worker.url()));
  const status = page.locator('#status'),
    cases = page.getByRole('combobox', { name: 'Case', exact: true });
  const kinds = page.getByRole('combobox', { name: 'Question', exact: true });
  const run = page.getByRole('button', { name: 'Run query', exact: true });
  const urlFor = (item, mode) => entry + 'query.html?case=' + encodeURIComponent(item.id) + '&view=' + mode;
  async function settled() {
    await page.waitForFunction(
      () => ['verified', 'error'].includes(document.getElementById('status')?.dataset.state),
      undefined,
      { timeout: 20000 },
    );
    return status.getAttribute('data-state');
  }
  async function compare(item, kind) {
    const result = await settled();
    assert.equal(result, 'verified', item.id + '/' + kind + ' browser engine: ' + (await status.innerText()));
    assert.equal(await cases.inputValue(), item.id);
    assert.equal(await kinds.inputValue(), kind);
    assert.equal(
      await page.locator('#statement').textContent(),
      pinned[kind] + '\n\n$snap = ' + item.snapshot,
    );
    const resultFromNative = native.get(item.id)[kind];
    const headers = await page.locator('#rows thead th').allInnerTexts();
    assert.deepEqual(
      headers,
      resultFromNative.columns.map((c) => displayLabels[c]),
    );
    const browserRows = await page
      .locator('#rows tbody tr')
      .evaluateAll((rows) => rows.map((row) => [...row.cells].map((cell) => cell.textContent)));
    const nativeCells = resultFromNative.rows.map((row) =>
      resultFromNative.columns.map((col) => String(row[col] ?? '—')),
    );
    assert.deepEqual(browserRows, nativeCells, item.id + '/' + kind + ' browser/native row mismatch');
    assert.equal(await page.locator('#digest').textContent(), item.storeSHA256);
    assert.ok(
      (await page.locator('#source').getAttribute('href')).endsWith('/' + item.folder + '/recheck.rl'),
    );
    assert.equal(await run.isEnabled(), true);
    return browserRows.length;
  }
  async function select(item, kind) {
    const current = await cases.inputValue(),
      which = await kinds.inputValue();
    if (current !== item.id) await cases.selectOption(item.id);
    if (which !== kind) await kinds.selectOption(kind);
    if (current === item.id && which === kind) await run.click();
    return compare(item, kind);
  }
  await page.goto(entry + 'recheck.html?case=' + specimen.id);
  await page.getByRole('link', { name: 'Run the Cypher query', exact: true }).click();
  const first = await compare(specimen, 'paths');
  console.log(specimen.id + ' paths matched the native file (' + first + ' rows).');
  const second = await select(specimen, 'receipts');
  console.log(specimen.id + ' receipts matched the native file (' + second + ' rows).');
  const all = [];
  for (const item of archive.cases) {
    const tally = { case: item.id };
    for (const kind of Object.keys(pinned)) tally[kind] = await select(item, kind);
    all.push(tally);
  }
  const beforeRepeat = workers.length;
  await run.focus();
  await page.keyboard.press('Enter');
  await compare(archive.cases.at(-1), 'receipts');
  assert.ok(workers.length > beforeRepeat, 'A repeated query must open another worker.');

  // Change selections while previous workers are still loading. The last case
  // and question must own the displayed rows and the browser URL.
  const switches = archive.cases.slice(0, 4).map((c, i) => [c.id, i % 2 ? 'paths' : 'receipts']);
  switches.push([specimen.id, 'receipts']);
  await page.evaluate((changes) => {
    const c = document.getElementById('case'),
      k = document.getElementById('kind');
    for (const [id, mode] of changes) {
      c.value = id;
      c.dispatchEvent(new Event('change', { bubbles: true }));
      k.value = mode;
      k.dispatchEvent(new Event('change', { bubbles: true }));
    }
  }, switches);
  await compare(specimen, 'receipts');
  assert.equal(page.url(), urlFor(specimen, 'receipts'));
  await page.reload();
  await compare(specimen, 'receipts');
  await page.getByRole('link', { name: 'Back to the case', exact: false }).click();
  await page.getByLabel('Recorded case').waitFor();
  assert.ok(
    (await page.getByLabel('Recorded case').locator('option:checked').textContent()).startsWith(
      specimen.id + ' ',
    ),
  );
  await page.getByRole('link', { name: 'Run the Cypher query', exact: true }).click();
  await compare(specimen, 'paths');
  await page.evaluate(() => document.fonts.ready);
  if (screenshotDir)
    await page.screenshot({ path: join(screenshotDir, 'desktop-paths.png'), fullPage: true });
  const mobile = [],
    layoutProblems = [];
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    for (const mode of Object.keys(pinned)) {
      await select(specimen, mode);
      const metrics = await page.evaluate(() => {
        const table = document.getElementById('rows');
        const offenders = [...document.querySelectorAll('select,button,#back')].flatMap((node) => {
          const r = node.getBoundingClientRect();
          return r.left >= 0 && r.right <= innerWidth + 1
            ? []
            : [
                {
                  id: node.id,
                  left: r.left,
                  right: r.right,
                  parentWidth: node.parentElement.getBoundingClientRect().width,
                },
              ];
        });
        return {
          docWidth: document.documentElement.scrollWidth,
          tableWidth: table.clientWidth,
          tableContent: table.scrollWidth,
          offenders,
        };
      });
      if (metrics.docWidth > width + 1 || metrics.tableWidth > width || metrics.offenders.length)
        layoutProblems.push({ width, mode, ...metrics });
      if (metrics.tableContent > metrics.tableWidth) {
        const table = page.getByRole('region', { name: 'Query results' });
        assert.ok(await page.locator('.scroll-hint').isVisible());
        assert.equal(await table.getAttribute('tabindex'), '0');
        assert.equal(
          await table
            .locator('tbody td')
            .first()
            .evaluate((node) => getComputedStyle(node).whiteSpace),
          'nowrap',
        );
        await table.focus();
        await page.keyboard.press('ArrowRight');
        await page.waitForFunction(() => document.getElementById('rows').scrollLeft > 0);
        await table.evaluate((el) => {
          el.scrollLeft = 0;
          el.blur();
        });
      }
      assert.ok(
        await kinds.evaluate((el) => {
          const style = getComputedStyle(el);
          return style.appearance !== 'none' || style.backgroundImage !== 'none';
        }),
        'Question selector must retain a visible dropdown affordance.',
      );
      mobile.push({ width, mode, ...metrics });
      if (screenshotDir)
        await page.screenshot({ path: join(screenshotDir, width + '-' + mode + '.png'), fullPage: true });
    }
    await page.locator('#provenance summary').focus();
    await page.keyboard.press('Enter');
    assert.ok(await page.getByRole('link', { name: 'Open the source .rl file' }).isVisible());
    const openWidth = await page.evaluate(() => document.documentElement.scrollWidth);
    if (openWidth > width + 1) layoutProblems.push({ width, provenanceWidth: openWidth });
    await page.locator('#provenance summary').press('Enter');
  }
  // Temporary responses exist only on this gated loopback test server.
  // Restore the exact archive after each failure and verify recovery.
  tampered = true;
  await page.goto(urlFor(specimen, 'paths'));
  assert.equal(await settled(), 'error');
  assert.match(await status.innerText(), /differs from the query on the archived native file/i);
  assert.equal(await page.locator('#rows tbody tr').count(), 0);
  tampered = false;
  await page.reload();
  await compare(specimen, 'paths');
  missingEngine = true;
  await run.click();
  assert.equal(await settled(), 'error');
  assert.match(await status.innerText(), /engine/i);
  assert.equal(await page.locator('#rows tbody tr').count(), 0);
  missingEngine = false;
  await run.click();
  await compare(specimen, 'paths');
  assert.deepEqual(external, []);
  assert.deepEqual(layoutProblems, [], 'Mobile query layout: ' + JSON.stringify(layoutProblems));
  assert.deepEqual(errors, []);
  assert.ok(served.filter((file) => file === 'engine/relate_bg.wasm').length >= archive.cases.length * 2);
  assert.ok(workers.every((url) => new URL(url).pathname === mounted + 'query-worker.js'));
  console.log(
    JSON.stringify({
      browser: browser.version(),
      nativeMatches: all,
      mobile,
      wasmSHA256: sha(binary),
      checks: [
        'native file and both ordered result hashes',
        'official WASM bytes',
        'clean repeated and rapidly superseded workers',
        'case deep links and return navigation',
        'keyboard controls',
        'hash mismatch blocked and recovered',
        'missing engine blocked and recovered',
        'only loopback network requests',
      ],
    }),
  );
} finally {
  await browser?.close();
  await new Promise((resolve) => server.close(resolve));
}
