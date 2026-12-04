import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { launchBrowser } from '../../lab/browser.mjs';

const base = new URL(process.argv[2] || 'https://flutternewie.github.io/exitgraph-relate/demo/');
if (!base.pathname.endsWith('/')) throw Error('Supply the watch page URL ending in a slash.');
const source = new URL('../judges/', import.meta.url);
const recording = JSON.parse(await readFile(new URL('recording.json', source)));
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');
const files = {};
for (const name of ['exitgraph-judges.mp4', 'english.srt', 'poster.jpg']) {
  const response = await fetch(new URL(name, base));
  assert.equal(response.status, 200, name);
  const remote = Buffer.from(await response.arrayBuffer());
  const local = await readFile(new URL(name, source));
  assert.equal(digest(remote), digest(local), name);
  files[name] = { bytes: remote.length, sha256: digest(remote) };
}
const browser = await launchBrowser(),
  checks = [];
try {
  for (const width of [1280, 360]) {
    const context = await browser.newContext({
      locale: 'en-US',
      viewport: { width, height: width === 360 ? 800 : 900 },
    });
    const page = await context.newPage(),
      errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(base.href, { waitUntil: 'networkidle' });
    const film = page.locator('video');
    await page.waitForFunction(
      () =>
        document.querySelector('video')?.readyState >= 1 &&
        document.querySelector('video').textTracks[0]?.cues?.length > 0,
    );
    const state = await film.evaluate((v) => ({
      duration: v.duration,
      width: v.videoWidth,
      height: v.videoHeight,
      pageWidth: document.documentElement.scrollWidth,
      defaultCC: v.textTracks[0].mode,
      cues: Array.from(v.textTracks[0].cues, (cue) => ({
        start: cue.startTime, end: cue.endTime, text: cue.text, line: cue.line,
      })),
      automaticPlayback: !v.paused,
    }));
    assert.equal(state.pageWidth, width);
    assert.ok(Math.abs(state.duration - recording.durationSeconds) < 0.15);
    assert.ok(state.duration >= 60 && state.duration <= 120);
    assert.equal(state.width, 1280);
    assert.equal(state.height, 720);
    assert.equal(state.defaultCC, 'showing');
    assert.equal(state.automaticPlayback, false);
    assert.equal(state.cues.length, recording.captionsCount);
    state.cues.forEach((cue, i) => {
      assert.ok(cue.start >= 0 && cue.end <= state.duration + 0.06 && cue.end > cue.start);
      assert.equal(cue.line, width <= 550 ? 1 : 'auto');
      if (i) assert.ok(cue.start + 0.005 >= state.cues[i - 1].end);
      assert.ok(cue.text.split('\n').length <= 2);
    });
    const chapter = page.getByRole('button', { name: /Run the Cypher query/ });
    const start = Number(await chapter.getAttribute('data-start'));
    await chapter.focus();
    await page.keyboard.press('Enter');
    await page.waitForFunction((t) => {
      const v = document.querySelector('video');
      return !v.paused && !v.seeking && v.currentTime > t + 0.08;
    }, start);
    await film.evaluate((v) => v.pause());
    await page.locator('#transcript summary').click();
    const transcript = page.locator('#transcript li');
    assert.equal(await transcript.count(), state.cues.length);
    await transcript.last().getByRole('button').click();
    await page.waitForFunction(
      (t) => document.querySelector('video').currentTime >= t - 0.08,
      state.cues.at(-1).start,
    );
    await film.evaluate((v) => {
      v.pause();
      v.textTracks[0].mode = 'disabled';
    });
    assert.equal(await film.evaluate((v) => v.textTracks[0].mode), 'disabled');
    await page.getByRole('link', { name: 'Run the query from the film' }).click();
    await page.locator('#status[data-state=verified]').waitFor({ timeout: 25000 });
    assert.equal(await page.locator('#rows tbody tr').count(), 4);
    await page.locator('#kind').selectOption('receipts');
    await page.waitForFunction(
      () =>
        document.querySelector('#status')?.dataset.state === 'verified' &&
        document.querySelector('.receipts'),
    );
    assert.equal(await page.locator('#rows tbody tr').count(), 4);
    assert.deepEqual(errors, []);
    checks.push({
      viewportWidth: width,
      durationSeconds: state.duration,
      dimensions: [state.width, state.height],
      captionCues: state.cues.length,
      defaultCaptions: state.defaultCC,
      captionPlacement: state.cues[0].line,
      chapterAndTranscriptSeek: true,
      h06DependencyRows: 4,
      h06ReceiptRows: 4,
      pageErrors: errors,
    });
    await context.close();
  }
  console.log(
    JSON.stringify(
      {
        at: new Date().toISOString(),
        url: base.href,
        signedIn: false,
        browser: browser.version(),
        files,
        checks,
      },
      null,
      2,
    ),
  );
} finally {
  await browser.close();
}
