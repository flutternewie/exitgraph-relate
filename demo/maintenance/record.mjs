// Produce the maintenance film from the two recorded experiments and the actual public viewer.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { access, mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, extname, join, resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { launchBrowser } from '../../lab/browser.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../..'), dist = join(root, 'web/dist');
const args = process.argv.slice(2);
if (args.length !== 2) throw Error('Pass a new output directory and the Piper en_US-ljspeech-high ONNX file.');
const [output, model] = args.map(arg => resolve(arg));
await mkdir(output, { recursive: true });
const movieName = 'exitgraph-maintenance.mp4';
try { await access(join(output, movieName)); throw Error('Choose an unused output directory.'); }
catch (error) { if (error.code !== 'ENOENT') throw error; }

const ffmpeg = process.env.FFMPEG || 'ffmpeg', ffprobe = process.env.FFPROBE || 'ffprobe';
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const media = path => JSON.parse(execFileSync(ffprobe, ['-v','error','-show_streams','-show_format','-of','json',path]));
const duration = path => Number(media(path).format.duration);
const stamp = secs => new Date(Math.round(secs * 1000)).toISOString().slice(11,23).replace('.',',');
const originalFilm = join(root,'demo/exitgraph-demo.mp4');
const summary = join(root,'evaluation/recheck/runs/first/summary.json');
const bytes = await readFile(summary);
assert.ok((await readFile(join(dist,'recheck-data.json'))).equals(bytes), 'The screen must use the original recorded summary.');
const study = JSON.parse(bytes);
assert.equal(study.split,'heldout');
const safe = study.cases.find(c => c.id === 'h01'), unsafe = study.cases.find(c => c.id === 'h08');
assert.equal(safe.truth,'SAFE');
assert.deepEqual(safe.changes.map(c => [c.kind,c.target]), [['oidc-client','reports']]);
assert.equal(safe.arms.graph.calls,2);
const readPair = (c,u,a) => c.rows.find(r => r.user === u && r.app === a);
const ben = readPair(safe,'ben','reports'), ada = readPair(safe,'ada','projects');
assert.equal(ben.rechecked.login,true);
assert.equal(ada.decision,'retain');
assert.ok(!ada.executed && ada.post.fresh && ada.post.account === 'projects-ada' && ada.post.resource === 'project-atlas');
assert.deepEqual(ada.post.actions,{view:200,approve:200,archive:403});
assert.equal(unsafe.truth,'UNSAFE');
assert.deepEqual(unsafe.changes.map(c => [c.kind,c.target]), [['user-credential','ben']]);
assert.equal(unsafe.arms.graph.calls,1);
assert.equal(unsafe.arms.graph.disposition,'BLOCK');
const failure = readPair(unsafe,'ben','projects');
assert.ok(failure.post.fresh && !failure.post.login && failure.post.reason === 'denied');
const actualPaths = JSON.parse(execFileSync(process.execPath,[join(root,'recheck/inspect.mjs'),join(root,safe.store),'paths'],{cwd:root}));
assert.ok(actualPaths.paths.some(p => p.user === 'ben' && p.app === 'reports' && p.change === 'oidc-client' && p.dependency === 'reports'));
const t = study.totals;
assert.deepEqual([t.cases,t.safe,t.unsafe,t.arms.full.calls,t.arms.scoped.calls,t.arms.graph.calls],[8,4,4,22,17,17]);
assert.ok(Object.values(t.arms).every(a => a.falseApprovals === 0 && a.safeCompletions === 4 && a.unresolved === 0));
assert.deepEqual(t.common,{broker:32,initialLocal:32,post:32});
const subset = JSON.parse(execFileSync(process.execPath,[join(here,'subset.mjs'),summary]));
assert.deepEqual(subset,{newCases:5,safe:2,unsafe:3,full:13,scoped:12,graph:12});

const lines = [
  ['setup','Opening the recorded maintenance experiment','Both users now have working local sign-ins. What if settings change before cutover? This viewer replays our Keycloak experiment.'],
  ['plan','Case h01 and its four-cell recheck plan','Only the Reports client policy changed. Recheck both Reports sign-ins. Keep the two Projects receipts.'],
  ['path','Ben / Reports and its stored dependency path','Select Ben and Reports. Relate traces the client change to Ben’s check. His fresh sign-in passed.'],
  ['retain','Ada / Projects and the original proof time','Ada’s earlier Projects receipt keeps its original timestamp.'],
  ['proof','Opening the independent post-cutover receipt','After cutover, Ada’s original account approved the Atlas project. The server denied her request to archive it.'],
  ['block','Case h08 and the independently observed denial','Ben’s password changed. His next sign-in failed. ExitGraph blocked cutover. The independent test then disabled the provider and verified the failure.'],
  ['totals','All eight cases and the three methods','Across eight cases, the whole-scope checklist opened twenty-two new preflight browsers. ExitGraph and the change-aware checklist each opened seventeen.'],
  ['tie','Unsafe approvals and safe completions','All three completed four safe changes with zero unsafe approvals. The change-aware checklist matched the graph.'],
  ['overlap','Read-only subtotal from the original case results','Three recipes repeated development cases. On the five new ones, the whole-scope checklist used thirteen sign-ins. The other two methods used twelve each.'],
  ['costs','Shared preparation and post-cutover verification','Each case also took eight setup sign-ins and four independent post-cutover checks. The results cover two people and two applications.'],
].map(([id,shot,caption]) => ({id,shot,caption}));
execFileSync(process.env.PYTHON || 'python3',[join(here,'narrate.py'),model,output],{
  input:JSON.stringify(lines),stdio:['pipe','ignore','inherit'],
});
for (const cue of lines) cue.voiceSeconds = duration(join(output,cue.id + '.wav'));
const archivedEnd = 24.08;
const opener = (await readFile(join(root,'demo/english.srt'),'utf8')).trim().split(/\n\s*\n/).slice(0,3);
assert.equal(opener.length,3);
const openerCaptions = opener.map(block => block.split('\n').slice(2).join(' '));
const originalReceipt = JSON.parse(await readFile(join(root,'demo/recording.json')));
const assets = new Set(['index.html','viewer.js','style.css','mark.svg','report.json','recheck.html','recheck.js','recheck.css','recheck-data.json','fonts/dm-sans.woff2','fonts/barlow-semi-condensed-600.woff2']);
const mime = {'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.woff2':'font/woff2'};
const server = createServer(async (req,res) => {
  const file = new URL(req.url,'http://localhost').pathname.slice(1) || 'index.html';
  if (!assets.has(file)) { res.writeHead(404).end(); return; }
  try { const data = file === 'recheck-data.json' ? bytes : await readFile(join(dist,file)); res.writeHead(200,{'Content-Type':mime[extname(file)]}).end(data); }
  catch { res.writeHead(404).end(); }
});
await new Promise((done,fail) => server.once('error',fail).listen(0,'127.0.0.1',done));
const home = 'http://127.0.0.1:' + server.address().port + '/';
let browser;
try {
  browser = await launchBrowser();
  const viewport = {width:1120,height:630};
  const ctx = await browser.newContext({viewport,deviceScaleFactor:1,locale:'en-US',reducedMotion:'reduce',recordVideo:{dir:output,size:viewport}});
  const page = await ctx.newPage(), video = page.video();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const captureCaption = async () => {
    await page.addStyleTag({content:`
      #film-caption{position:fixed;z-index:1000;inset:auto 0 0;min-height:73px;padding:11px 34px;box-sizing:border-box;display:grid;align-content:center;background:#202039;color:#fff;font:560 19px/1.29 "DM Sans",system-ui,sans-serif;text-align:center;box-shadow:0 -1px #ccc;pointer-events:none}
      #film-caption span{max-width:980px;margin:auto;text-wrap:balance}
      body{padding-bottom:440px}html{scroll-behavior:auto!important}
    `});
    await page.evaluate(() => {
      const box = document.createElement('div'); box.id = 'film-caption';
      box.append(document.createElement('span')); document.body.append(box);
    });
  };
  const caption = line => page.locator('#film-caption span').evaluate((el,text) => {el.textContent = text;},line);
  const frame = (loc,y=78) => loc.evaluate((el,top) => window.scrollBy(0,el.getBoundingClientRect().top-top),y);
  const pick = async c => {
    const select = page.getByLabel('Recorded case');
    await select.selectOption(String(study.cases.indexOf(c)));
    assert.equal(new URL(page.url()).searchParams.get('case'),c.id);
  };
  const pair = (user,app) => page.getByRole('button',{name:new RegExp('^' + user + ', ' + app + ',', 'i')});
  const summaryElement = name => page.locator('summary').filter({hasText:name}).first();
  const screenshots = {};
  await page.goto(home + 'recheck.html',{waitUntil:'networkidle'});
  await page.getByLabel('Recorded case').waitFor();
  await page.evaluate(() => document.fonts.ready);
  await captureCaption();
  await page.evaluate(() => window.scrollTo(0,0));
  for (const [i,cue] of lines.entries()) {
    await caption(cue.caption);
    cue.started = performance.now();
    if (!i) await page.waitForTimeout(300);
    if (cue.id === 'plan') { await pick(safe); await frame(page.locator('.case-journal')); }
    if (cue.id === 'path') {
      await pair('Ben','Reports').click();
      await frame(page.locator('#plan-heading'));
      assert.ok((await page.locator('.recorded-paths').innerText()).includes('Ben / Reports'));
    }
    if (cue.id === 'retain') {
      await pair('Ada','Projects').click();
      await summaryElement('Inspect browser evidence').click();
      await frame(page.locator('#pair-heading'));
      assert.ok((await page.locator('.pair-evidence').innerText()).includes('Earlier proof retained'));
    }
    if (cue.id === 'proof') {
      await summaryElement('Post-cutover receipt').click();
      const proof = page.locator('details.receipt-details[open]');
      await frame(proof);
      assert.deepEqual(JSON.parse(await proof.locator('code').innerText()),ada.post);
    }
    if (cue.id === 'block') {
      await pick(unsafe); await pair('Ben','Projects').click();
      await summaryElement('Inspect browser evidence').click();
      await frame(page.locator('#plan-heading'));
      await sleep(2700);
      await summaryElement('Post-cutover receipt').click();
      const result = page.locator('details.receipt-details[open]');
      await frame(result);
      assert.deepEqual(JSON.parse(await result.locator('code').innerText()),failure.post);
    }
    if (cue.id === 'totals') {
      await page.getByRole('link',{name:'Compare all cases'}).click();
      await frame(page.locator('#cohort-heading'));
      assert.deepEqual(await page.locator('#cohort > table tbody td:nth-child(2)').allInnerTexts(),['22','17','17']);
    }
    if (cue.id === 'tie') {
      const finding = page.locator('.cohort-finding');
      assert.ok((await finding.innerText()).includes('tied'));
      await frame(page.locator('#cohort-heading'),95);
    }
    if (cue.id === 'overlap') {
      const command = 'node demo/maintenance/subset.mjs evaluation/recheck/runs/first/summary.json';
      await page.evaluate(({command,stdout}) => {
        const layer = document.createElement('div'); layer.id = 'film-subset';
        layer.style.cssText = 'position:fixed;inset:0 0 73px;z-index:980;background:#f5f6fb;padding:35px 52px;font:18px/1.4 "DM Sans",sans-serif;color:#262641;box-sizing:border-box';
        const heading = document.createElement('h2'); heading.style.cssText = 'font-size:33px;margin:0 0 8px'; heading.textContent = 'Five maintenance sequences new to development';
        const excluded = document.createElement('p'); excluded.style.cssText = 'margin:0 0 20px'; excluded.textContent = 'Cases h01, h04 and h08 repeated development recipes.';
        const terminal = document.createElement('pre'); terminal.style.cssText = 'margin:0;padding:18px 22px;background:#25263c;color:#f3f3fb;border-radius:6px;font:15px/1.48 ui-monospace,Menlo,monospace;white-space:pre-wrap';
        terminal.textContent = '$ '+command+'\n'+stdout;
        layer.append(heading,excluded,terminal); document.body.append(layer);
      },{command,stdout:JSON.stringify(subset,null,2)});
    }
    if (cue.id === 'costs') {
      await page.locator('#film-subset').evaluate(el => el.remove());
      await summaryElement('Shared costs and measurement details').click();
      await frame(page.locator('.study-basis'),88);
      assert.ok((await page.locator('.study-cost').innerText()).includes('32 broker'));
    }
    await page.screenshot({path:join(output,cue.id + '.png')});
    screenshots[cue.id] = digest(await readFile(join(output,cue.id+'.png')));
    const remaining = 1000*(cue.voiceSeconds + 0.73) - (performance.now()-cue.started);
    if (remaining > 0) await sleep(remaining);
  }
  const ended = performance.now(), measured = (ended - lines[0].started) / 1000;
  await sleep(500);
  await ctx.close();
  assert.deepEqual(errors,[]);
  const raw = await video.path();
  const rawSeconds = duration(raw), lead = Math.max(0,rawSeconds - measured - 0.5);
  const total = Math.floor((archivedEnd + measured)*25) / 25;
  assert.ok(total >= 60 && total <= 115, 'Judge film must be 60 to 115 seconds.');
  const encoders = execFileSync(ffmpeg,['-hide_banner','-encoders'],{encoding:'utf8'});
  const codec = encoders.includes('libx264 ') ? 'libx264' : 'libopenh264';
  const inputs = ['-hide_banner','-loglevel','error','-i',originalFilm,'-i',raw];
  for (const cue of lines) inputs.push('-i',join(output,cue.id+'.wav'));
  const filters = [
    `[0:v]trim=duration=${archivedEnd},setpts=PTS-STARTPTS,fps=25,setsar=1[v0]`,
    `[1:v]trim=start=${lead.toFixed(3)}:duration=${measured.toFixed(3)},setpts=PTS-STARTPTS,fps=25,scale=1280:720:flags=lanczos,setsar=1[v1]`,
    '[v0][v1]concat=n=2:v=1:a=0[v]',
    `[0:a]atrim=duration=${archivedEnd},asetpts=PTS-STARTPTS,aresample=44100[a0]`,
  ];
  for (const [i,cue] of lines.entries()) {
    cue.from = archivedEnd + (cue.started-lines[0].started)/1000;
    filters.push(`[${i+2}:a]aresample=44100,adelay=${Math.round((cue.from+0.13)*1000)}:all=1[a${i+1}]`);
  }
  filters.push(lines.map((_,i)=>'[a'+(i+1)+']').join('').replace(/^/,'[a0]') +
    `amix=inputs=${lines.length+1}:normalize=0,apad,atrim=duration=${total}[a]`);
  execFileSync(ffmpeg,[...inputs,'-filter_complex',filters.join(';'),'-map','[v]','-map','[a]','-r','25','-c:v',codec,'-b:v','3000k','-g','25','-pix_fmt','yuv420p','-c:a','aac','-b:a','96k','-ac','1','-ar','44100','-t',String(total),'-movflags','+faststart',join(output,movieName)],{stdio:['ignore','ignore','inherit']});
  const info = media(join(output,movieName)), length = Number(info.format.duration);
  assert.ok(Math.abs(length-total) <= 0.08);
  assert.ok(info.streams.some(s=>s.codec_name==='aac' && Number(s.duration) >= total-0.08));
  assert.ok(info.streams.some(s=>s.codec_name==='h264' && Number(s.duration) >= total-0.08));
  opener[2] = opener[2].replace('00:00:24,101',stamp(archivedEnd));
  const subtitles = lines.map((c,i)=>`${i+4}\n${stamp(c.from)} --> ${stamp(lines[i+1]?.from ?? total)}\n${c.caption}`);
  await writeFile(join(output,'english.srt'),[...opener,...subtitles].join('\n\n')+'\n');
  const shots = ['The original broker baseline','Ada’s original retained Project Desk session','The independent fresh sign-in denial'];
  const storyboard = [...openerCaptions.map((caption,i)=>({from:[0,8.12,16.252][i],shot:shots[i],caption})),...lines];
  await writeFile(join(output,'script.md'),'# Maintenance film script\n\n| Start | Screen | English narration |\n| --- | --- | --- |\n'+storyboard.map(c=>'| '+stamp(c.from).slice(3,8)+' | '+c.shot+' | '+c.caption+' |').join('\n')+'\n');
  const record = {
    source:'Original first held-out maintenance run, with the first 24.08 seconds of the original provider-cutover film.',
    originalRunId:originalReceipt.runId,originalMovieSHA256:digest(await readFile(originalFilm)),
    summary:'evaluation/recheck/runs/first/summary.json',summarySHA256:digest(bytes),
    viewer:'web/dist/recheck.html',viewerSHA256:Object.fromEntries(await Promise.all(['recheck.html','recheck.js','recheck.css'].map(async f=>[f,digest(await readFile(join(dist,f)))]))),
    selectedCases:[safe.id,unsafe.id],reopenedStore:safe.store,reopenedPathCount:actualPaths.paths.length,
    previouslySeenCases:['h01','h04','h08'],newSequenceSubtotals:subset,
    browser:browser.version(),viewport,recordedWebmSHA256:digest(await readFile(raw)),
    framesSHA256:screenshots,encoder:codec,video:'1280×720 H.264, 25 fps',audio:'English, Piper en_US-ljspeech-high, mono AAC, 44.1 kHz',
    captions:'English burned into picture and supplied as SRT',cueCount:storyboard.length,durationSeconds:length,
    outputSHA256:digest(await readFile(join(output,movieName))),
  };
  await writeFile(join(output,'recording.json'),JSON.stringify(record,null,2)+'\n');
  console.log(JSON.stringify({seconds:length,cues:record.cueCount,movie:movieName,evidence:record.summarySHA256}));
} finally {
  await browser?.close();
  await new Promise(done => server.close(done));
}
