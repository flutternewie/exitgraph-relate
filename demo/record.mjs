// Record the real static viewer. The app cutaways are two post-login screenshots from lab/capture.mjs.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { access, mkdir, mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';
import { launchBrowser } from '../lab/browser.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const dist = resolve(here,'../web/dist');
const reportPath = resolve(process.argv[2] || join(dist,'report.json'));
if (!process.argv[3]) throw new Error('Pass a report path and a new recording output directory.');
const output = resolve(process.argv[3]);
await mkdir(output,{recursive:true});
for (const name of ['exitgraph-demo.mp4','english.srt','recording.json']) {
  try { await access(join(output,name)); throw new Error('Choose an unused output directory.'); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
}
const ffmpeg = process.env.FFMPEG || 'ffmpeg', ffprobe = process.env.FFPROBE || 'ffprobe';
const duration = file => Number(execFileSync(ffprobe,['-v','error','-show_entries','format=duration','-of','csv=p=0',file],{encoding:'utf8'}).trim());
const digest = data => createHash('sha256').update(data).digest('hex');
const reportBytes = await readFile(reportPath), report = JSON.parse(reportBytes);
const story = JSON.parse(await readFile(join(here,'story.json'))).filter(cue=>!cue.scene.startsWith('local-'));
const source = Object.fromEntries(report.stages.map((s,i)=>[s.id,{...s,index:i}]));
assert.equal(source.preflight.status,'BLOCK','This recording needs the unsafe first configuration.');
assert.equal(source.after.status,'PASS','A measured post-change pass is required.');
assert.ok(source.rehearsal.sources.some(s=>s.value?.fresh===false && s.value?.actions?.approve===200),'A real retained-session observation is required.');
assert.ok(source.rehearsal.rows.some(row=>row.user==='ada' && row.observation?.fresh && row.observation.login===false),'A fresh denial is required.');
const finalRows = source.after.rows;
assert.equal(finalRows.length,4);
assert.ok(finalRows.every(row=>row.actions?.[row.deny]===403 && row.actions?.[row.allow]===200));
const recordings = ['approve','archive'];
const cuts = Object.fromEntries(await Promise.all(recordings.map(async action=>[action,await readFile(join(here,'captures',`projects-${action}.png`))])));
const voices = new Map();
if (process.env.EXITGRAPH_VOICE_DIR) {
  for (const cue of story) {
    const path=resolve(process.env.EXITGRAPH_VOICE_DIR,cue.scene+'.wav');
    const length=duration(path);
    assert.ok(length>0,'A voice clip is empty.');
    voices.set(cue.scene,{path,length});
  }
}
const contentTypes={'.html':'text/html','.woff2':'font/woff2','.css':'text/css','.js':'text/javascript','.svg':'image/svg+xml'};
const server=createServer(async (req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if (path==='/report.json') { res.writeHead(200,{'content-type':'application/json'});res.end(reportBytes);return; }
  if (recordings.some(name=>path==='/cut/'+name)) {
    res.writeHead(200,{'content-type':'image/png'});res.end(cuts[path.slice(5)]);return;
  }
  const allowed=['/','/index.html','/viewer.js','/style.css','/mark.svg','/fonts/barlow-semi-condensed-600.woff2','/fonts/dm-sans.woff2'];
  if (!allowed.includes(path)) {res.writeHead(404).end();return;}
  const file=join(dist,path==='/'?'index.html':path);
  try {const bytes=await readFile(file);res.writeHead(200,{'content-type':contentTypes[extname(file)]});res.end(bytes);}
  catch {res.writeHead(404).end();}
});
await new Promise((done,fail)=>{server.once('error',fail);server.listen(0,'127.0.0.1',done);});
const scratch = await mkdtemp(join(tmpdir(),'exitgraph-recording-'));
let browser;
const cueTimes=[];
try {
  browser=await launchBrowser();
  const viewport={width:1280,height:720};
  const ctx=await browser.newContext({viewport,recordVideo:{dir:scratch,size:viewport},deviceScaleFactor:1,reducedMotion:'reduce'});
  const page=await ctx.newPage();
  const video=page.video();
  await page.goto('http://127.0.0.1:'+server.address().port,{waitUntil:'networkidle'});
  await page.getByRole('heading',{level:1,name:'Disable '+report.idp}).waitFor();
  await page.evaluate(()=>document.fonts.ready);
  await page.addStyleTag({content:`
    #film-caption{position:fixed;z-index:1000;left:0;right:0;bottom:0;padding:12px 34px 15px;background:#202039;color:white;text-align:center;font:560 21px/1.31 "DM Sans",system-ui,sans-serif;box-shadow:0 -1px 0 #ccccdf;pointer-events:none;min-height:64px;display:grid;align-content:center;text-wrap:balance}
    #film-caption span{max-width:1060px;margin:0 auto}
    #film-still{position:fixed;z-index:999;inset:0;background:#eef2f5;display:flex;flex-direction:column}
    #film-still[hidden]{display:none}
    #film-still header{padding:10px 29px;background:#25263e;color:white;font:600 16px/1.3 "DM Sans",sans-serif}
    #film-still img{height:calc(100vh - 90px);width:100%;object-fit:contain;object-position:top center}
    body{padding-bottom:180px}
  `});
  await page.evaluate(()=>{
    const caption=document.createElement('div');caption.id='film-caption';caption.append(document.createElement('span'));
    const still=document.createElement('div');still.id='film-still';still.hidden=true;
    const heading=document.createElement('header');heading.textContent='Recorded application capture · Project Desk · separate isolated run';
    const shot=document.createElement('img');shot.alt='Captured Project Desk result';still.append(heading,shot);document.body.append(still,caption);
  });
  async function showStage(id,tab) {
    await page.locator('[data-stage="'+source[id].index+'"]').click();
    await page.getByRole('tab',{name:tab,exact:true}).click();
  }
  async function frame(locator,top=70) {
    await locator.evaluate((el,top)=>window.scrollBy(0,el.getBoundingClientRect().top-top),Math.max(top,88));
  }
  async function scene(id){
    await page.locator('#film-still').evaluate(el=>el.hidden=true);
    if(recordings.includes(id)) {
      await page.locator('#film-still').evaluate(async(el,action)=>{
        const img=el.querySelector('img');img.src='/cut/'+action;await img.decode();el.hidden=false;
      },id);
      return;
    }
    if(id==='baseline') {await showStage('baseline','Relationships');await page.evaluate(()=>window.scrollTo(0,0));}
    if(id==='retained') {
      await showStage('rehearsal','Evidence');
      const source=page.locator('.sources li').filter({hasText:'Retained Project Desk session'}).first();
      await source.locator('summary').first().click();
      await frame(source,105);
    }
    if(id==='denied'){
      await showStage('rehearsal','Access checks');
      const row=page.locator('.detail-row').filter({hasText:'Inspect ada / projects'}).first();
      await row.locator('summary').first().click();await frame(row.locator('.proof-facts'),115);
    }
    if(id==='path'){
      await showStage('preflight','Relationships');
      await page.locator('.chain-node').filter({hasText:'Broker login'}).click();
      await page.locator('.query summary').first().click();await frame(page.locator('.section-head'),58);
    }
    if(id==='credential'){
      await showStage('preflight','Evidence');
      const record=page.locator('.sources li').filter({has:page.locator('summary').filter({hasText:'Credential metadata'}),hasText:'ada'}).first();
      await record.locator('summary').first().click();await frame(record,90);
    }
    if(id==='plan') {await showStage('prepared','Change plan');await frame(page.locator('.section-head'),24);}
    if(id==='after') {await showStage('after','Access checks');await frame(page.locator('.section-head'),95);}
    if(id==='proof'){
      await showStage('after','Access checks');
      const row=page.locator('.detail-row').filter({hasText:'Inspect ada / projects'}).first();
      await row.locator('summary').first().click();
      await frame(row,55);
    }
  }
  await scene('baseline');
  const began=performance.now();
  for(const cue of story){
    if(cue.scene!=='baseline') await scene(cue.scene);
    await page.locator('#film-caption span').evaluate((el,line)=>el.textContent=line,cue.caption);
    const elapsed=(performance.now()-began)/1000;
    cueTimes.push({scene:cue.scene,start:elapsed,caption:cue.caption});
    const hold=Math.max(cue.seconds,(voices.get(cue.scene)?.length ?? 0)+0.6);
    await sleep(Math.round(hold*1000));
  }
  const seconds=(performance.now()-began)/1000;
  assert.ok(seconds>=60 && seconds<119,'The recording duration must be between sixty and one hundred nineteen seconds.');
  await ctx.close();
  const raw=await video.path();
  const lead=Math.max(0,duration(raw)-seconds);
  const args=['-hide_banner','-loglevel','error','-ss',lead.toFixed(3),'-i',raw];
  const filters=[];
  if(voices.size){
    cueTimes.forEach((cue,i)=>{
      args.push('-i',voices.get(cue.scene).path);
      const delay=Math.round((cue.start+0.15)*1000);
      filters.push(`[${i+1}:a]adelay=${delay}:all=1[v${i}]`);
    });
    filters.push(cueTimes.map((_,i)=>`[v${i}]`).join('')+`amix=inputs=${cueTimes.length}:normalize=0,apad[a]`);
    args.push('-filter_complex',filters.join(';'),'-map','0:v','-map','[a]','-c:a','aac','-b:a','96k');
  } else args.push('-map','0:v','-an');
  const encoders=execFileSync(ffmpeg,['-hide_banner','-encoders'],{encoding:'utf8'});
  const codec=encoders.includes('libx264 ')?'libx264':'libopenh264';
  args.push('-c:v',codec,'-b:v','1800k','-pix_fmt','yuv420p','-t',seconds.toFixed(3),'-movflags','+faststart',join(output,'exitgraph-demo.mp4'));
  execFileSync(ffmpeg,args,{stdio:['ignore','ignore','inherit']});
  function srtStamp(value) {
    const ms=Math.round(value*1000);const date=new Date(ms).toISOString();
    return date.slice(11,19)+','+date.slice(20,23);
  }
  await writeFile(join(output,'english.srt'),cueTimes.map((cue,i)=>
    `${i+1}\n${srtStamp(cue.start)} --> ${srtStamp(cueTimes[i+1]?.start ?? seconds)}\n${cue.caption}\n`).join('\n'));
  const evidence={runId:report.runId,reportSHA256:digest(reportBytes),browser:browser.version(),capture:'Playwright Chromium browser recording of the saved evidence viewer',screenshots:Object.fromEntries(recordings.map(key=>['projects-'+key+'.png',digest(cuts[key])])),narration:voices.size?'Piper en_US-ljspeech-high':'English captions',encoder:codec,viewport,durationSeconds:duration(join(output,'exitgraph-demo.mp4')),createdAt:new Date().toISOString()};
  await writeFile(join(output,'recording.json'),JSON.stringify(evidence,null,2)+'\n');
  console.log(JSON.stringify(evidence));
} finally {
  await browser?.close();
  await new Promise(done=>server.close(done));
  await rm(scratch,{recursive:true,force:true});
}
