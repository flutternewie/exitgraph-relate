import assert from 'node:assert/strict';
import { readFile, mkdir } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launchBrowser } from '../lab/browser.mjs';

// Run from any directory after building the viewer. Optional arguments select a
// recorded report and a local directory for desktop and mobile screenshots.
const dist = fileURLToPath(new URL('../web/dist/', import.meta.url));
const bytes = await readFile(process.argv[2] || join(dist, 'recheck-data.json'));
const report = JSON.parse(bytes);
const screenshots = process.argv[3];
if (screenshots) await mkdir(screenshots, { recursive: true });
const route = '/exitgraph-relate/';
const assets = new Set([
  'index.html',
  'style.css',
  'viewer.js',
  'report.json',
  'mark.svg',
  'recheck.html',
  'recheck.css',
  'recheck.js',
  'recheck-data.json',
  'fonts/dm-sans.woff2',
  'fonts/barlow-semi-condensed-600.woff2',
]);
const mime = {
  '.html': 'text/html',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
};
const server = createServer(async (req, res) => {
  const path = new URL(req.url, 'http://localhost').pathname;
  const file = path.slice(route.length) || 'index.html';
  if (!path.startsWith(route) || !assets.has(file)) {
    res.writeHead(404).end();
    return;
  }
  try {
    const body = file === 'recheck-data.json' ? bytes : await readFile(join(dist, file));
    res.writeHead(200, { 'Content-Type': mime[extname(file)] }).end(body);
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise((ready, reject) => {
  server.once('error', reject).listen(0, '127.0.0.1', ready);
});
const home = 'http://127.0.0.1:' + server.address().port + route;
const methodIds = ['full', 'scoped', 'graph'];
const presentation = {
  READY: 'Ready',
  PASS: 'Pass',
  BLOCK: 'Block',
  VERIFY: 'Verify',
  SAFE: 'Safe',
  UNSAFE: 'Unsafe',
  INDETERMINATE: 'Inconclusive',
};
let browser;

async function noOverflow(page, width) {
  const layout = await page.evaluate(() => {
    const documentWidth = document.documentElement.scrollWidth;
    if (documentWidth <= window.innerWidth + 1) return null;
    const offenders = [...document.querySelectorAll('body *')]
      .filter((e) => e.getBoundingClientRect().right > window.innerWidth + 1)
      .slice(0, 8)
      .map((e) => [e.tagName, e.className, Math.ceil(e.getBoundingClientRect().right)]);
    return { documentWidth, offenders };
  });
  assert.equal(layout, null, 'The entire page should fit at ' + width + 'px. ' + JSON.stringify(layout));
}

try {
  browser = await launchBrowser();
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const errors = [];
  const requests = [];
  page.on('pageerror', (event) => errors.push(event.message));
  page.on('request', (req) => requests.push(req.url()));
  await page.goto(home);
  assert.equal(
    await page.getByRole('link', { name: 'Watch the provider cutover film' }).getAttribute('href'),
    'https://flutternewie.github.io/exitgraph-relate/film/',
  );
  const entry = page.getByRole('link', { name: 'Recheck after a change', exact: true });
  const box = await entry.boundingBox();
  assert.ok(box && box.y + box.height <= 800, 'The home page should show the experiment link on first view.');
  await entry.click();
  const selector = page.getByLabel('Recorded case');
  await selector.waitFor({ state: 'visible' });
  await page.evaluate(() => document.fonts.ready);
  assert.equal(await selector.locator('option').count(), report.cases.length);
  assert.equal(await page.locator('nav [aria-current="page"]').innerText(), 'Recheck after a change');
  assert.equal(
    await page.getByRole('link', { name: 'Watch the maintenance film' }).getAttribute('href'),
    'https://flutternewie.github.io/exitgraph-relate/maintenance-film/',
  );
  const firstMixed = report.cases.findIndex((c) => new Set(c.rows.map((r) => r.decision)).size > 1);
  const defaultCase = Math.max(firstMixed, 0);
  assert.equal(await selector.inputValue(), String(defaultCase));
  const originalRun =
    report.runId === 'recheck-0418dc25-146' &&
    report.inputSHA256 === '21dab5038b9ee06fbe11901c9c46561fa1e837370a151615f1b89be202db0c56';
  const overlap = page.locator('.cohort-audit');
  assert.equal(await overlap.count(), originalRun ? 1 : 0);
  if (originalRun) {
    assert.match(
      (await overlap.innerText()).replace(/\s+/g, ' '),
      /five new sequences used 13, 12, and 12 rechecks/,
    );
    assert.equal(
      await overlap.getByRole('link').getAttribute('href'),
      'https://github.com/flutternewie/exitgraph-relate/blob/main/evaluation/recheck/results.md',
    );
  }
  await noOverflow(page, 1280);
  if (screenshots) {
    await page.screenshot({ path: join(screenshots, 'desktop.png'), fullPage: true });
    await page.locator('.recheck-columns').screenshot({ path: join(screenshots, 'case-comparison.png') });
    await page.locator('#cohort').screenshot({ path: join(screenshots, 'cohort.png') });
  }

  for (const [index, c] of report.cases.entries()) {
    await selector.selectOption(String(index));
    const queryUrl = await page
      .getByRole('link', { name: 'Run the Cypher query', exact: true })
      .getAttribute('href');
    assert.equal(queryUrl, './query.html?case=' + encodeURIComponent(c.id));
    assert.equal(await page.locator('.matrix-pair').count(), c.rows.length);
    assert.equal(await page.locator('.oracle-result .result-word').innerText(), presentation[c.truth]);
    for (const [n, method] of methodIds.entries()) {
      const line = page.locator('.method-table tbody tr').nth(n);
      assert.equal(await line.locator('th').innerText(), report.methodNames[method]);
      assert.equal(await line.locator('.calls b').innerText(), String(c.arms[method].calls));
      assert.equal(await line.locator('.result-word').innerText(), presentation[c.arms[method].disposition]);
    }
    for (const [n, row] of c.rows.entries()) {
      const button = page.locator('button[data-pair="' + n + '"]');
      await button.focus();
      await page.keyboard.press('Space');
      assert.equal(await button.getAttribute('aria-pressed'), 'true');
      assert.equal(await page.locator('.matrix-pair[aria-pressed="true"]').count(), 1);
      assert.equal(await page.evaluate(() => document.activeElement?.matches('.matrix-pair')), true);
      assert.equal(new URL(page.url()).searchParams.get('user'), row.user);
      assert.equal(new URL(page.url()).searchParams.get('app'), row.app);
      assert.equal(await page.locator('.recorded-path').count(), row.paths?.length || 0);
      for (const [i, path] of (row.paths || []).entries()) {
        const display = await page.locator('.recorded-path').nth(i).locator('li strong').allInnerTexts();
        assert.equal(display[1].toLowerCase(), path.dependency.toLowerCase());
        assert.equal(display[2].replaceAll(' / ', '/').toLowerCase(), path.check.toLowerCase());
      }
      await page.locator('.pair-evidence > summary').press('Enter');
      const evidence = page.locator('.pair-evidence');
      assert.equal(await evidence.getAttribute('open'), '');
      assert.equal(await evidence.locator('time').getAttribute('datetime'), row.originalAt);
      assert.equal(await evidence.locator('dl .result-word').innerText(), presentation[row.postStatus]);
      const received = await evidence.locator('.record-projection code').allTextContents();
      const expected = [row.original, row.rechecked, row.post].filter(Boolean);
      assert.deepEqual(
        received.map((value) => JSON.parse(value)),
        expected,
      );
    }
    await page.locator('.query-ledger > summary').press('Enter');
    assert.equal(await page.locator('.query-ledger > pre code').first().textContent(), c.query);
    if (c.parameters) {
      assert.deepEqual(
        JSON.parse(await page.locator('.query-ledger .record-projection code').textContent()),
        c.parameters,
      );
    }
    assert.ok((await page.locator('.query-ledger').innerText()).includes('.rl'));
  }
  await page.reload();
  await selector.waitFor({ state: 'visible' });
  assert.equal(await selector.inputValue(), String(report.cases.length - 1));
  const finalSelection = page.locator('.matrix-pair[aria-pressed="true"]');
  const finalRows = report.cases.at(-1).rows.length;
  if (finalRows) assert.equal(await finalSelection.getAttribute('data-pair'), String(finalRows - 1));
  else assert.equal(await finalSelection.count(), 0);
  await page.getByRole('link', { name: 'Compare all cases' }).click();
  assert.equal(await page.evaluate(() => document.activeElement?.id), 'cohort-heading');
  for (const [n, method] of methodIds.entries()) {
    const aggregate = report.totals.arms[method];
    const cells = page.locator('#cohort > .cohort-table tbody tr').nth(n).locator('td');
    assert.deepEqual(await cells.allInnerTexts(), [
      String(aggregate.calls),
      aggregate.falseApprovals + ' / ' + report.totals.unsafe,
      aggregate.safeCompletions + ' / ' + report.totals.safe,
    ]);
  }
  await page.getByRole('link', { name: 'Provider cutover', exact: true }).click();
  await page.locator('#review h1').waitFor();
  assert.equal(page.url(), home);
  assert.equal(await page.getByRole('button', { name: 'Run isolated test' }).count(), 0);

  for (const width of [768, 390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto(home);
    await page.locator('#review h1').waitFor();
    const homeNav = await page.locator('.experiment-nav').evaluate((nav) =>
      [...nav.querySelectorAll('a')].every((a) => {
        const box = a.getBoundingClientRect();
        return box.left >= 0 && box.right <= window.innerWidth && box.bottom < window.innerHeight;
      }),
    );
    assert.equal(homeNav, true, 'Home navigation should fit at ' + width + 'px.');
    await entry.click();
    await selector.waitFor({ state: 'visible' });
    await noOverflow(page, width);
    if (screenshots && width === 390)
      await page.screenshot({ path: join(screenshots, 'mobile.png'), fullPage: true });
    const receiptGroup = page.locator('.pair-evidence > summary');
    if (await receiptGroup.count()) {
      await receiptGroup.click();
      const receipts = page.locator('.receipt-details > summary');
      if (await receipts.count()) await receipts.first().click();
    }
    await page.locator('.query-ledger > summary').click();
    await page.locator('.study-cost > summary').click();
    await noOverflow(page, width);
  }
  await page.route('**/recheck-data.json', (req) =>
    req.fulfill({
      status: 200,
      contentType: 'application/json',
      body: '{}',
    }),
  );
  await page.reload();
  await page.getByRole('status').filter({ hasText: 'incomplete' }).waitFor();
  assert.ok(await selector.isHidden());
  assert.deepEqual(errors, []);
  assert.deepEqual(
    requests.filter((url) => new URL(url).pathname.startsWith('/api/')),
    [],
  );
  console.log(
    JSON.stringify({
      browser: browser.version(),
      cases: report.cases.length,
      pairs: report.cases.reduce((n, c) => n + c.rows.length, 0),
      viewportWidths: [1280, 768, 390, 320],
      checks: [
        'subdirectory navigation',
        'three methods and observed outcome per case',
        'keyboard pair selection',
        'recorded dependency paths',
        'redacted receipts',
        'Cypher and parameters',
        'deep link',
        'aggregate costs',
        'mobile disclosures',
        'invalid JSON shape',
        'no administration API calls',
      ],
    }),
  );
} finally {
  await browser?.close();
  await new Promise((resolve) => server.close(resolve));
}
