import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { copyFile, mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, extname, join, resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { launchBrowser } from '../../lab/browser.mjs';
import { align } from './align.mjs';

const here=dirname(fileURLToPath(import.meta.url)), root=resolve(here,'../..'), dist=join(root,'web/dist');
if(process.argv.length!==4) throw Error('Pass a new recording directory and the English Piper model.');
const [destination,model]=process.argv.slice(2).map(s=>resolve(s));
await mkdir(dirname(destination),{recursive:true});
await mkdir(destination);
const out=join(destination,'.production');
await mkdir(out);
const sha=b=>createHash('sha256').update(b).digest('hex'), bytes=p=>readFile(join(root,p)), json=async p=>JSON.parse(await bytes(p));
const story=JSON.parse(await readFile(join(here,'story.json')));
const old=await json('web/dist/report.json'), study=await json('evaluation/recheck/runs/first/summary.json');
assert.ok((await bytes('web/dist/recheck-data.json')).equals(await bytes('evaluation/recheck/runs/first/summary.json')));
const rehearsal=old.stages.find(s=>s.id==='rehearsal'), legacy=rehearsal.sources.find(s=>s.value?.fresh===false&&s.value?.user==='ada'&&s.value?.app==='projects').value;
const denied=rehearsal.rows.find(r=>r.user==='ada'&&r.app==='projects').observation;
assert.equal(legacy.actions.approve,200); assert.equal(legacy.identity.account,'projects-ada');assert.ok(denied.fresh&&!denied.login&&denied.reasonCode==='denied');
assert.equal(old.stages.find(s=>s.id==='preflight').status,'BLOCK');assert.equal(old.stages.find(s=>s.id==='after').rows.filter(r=>r.status==='PASS').length,4);
const c=study.cases.find(c=>c.id==='h06'), retained=c.rows.find(r=>r.user==='ada'&&r.app==='reports'), pair=c.rows.find(r=>r.user==='ben'&&r.app==='projects');
assert.ok(retained.decision==='retain'&&!retained.executed&&retained.post.fresh&&retained.post.account===retained.original.account);
assert.deepEqual(retained.post.actions,{view:200,publish:403});assert.equal(pair.paths.length,2);assert.equal(c.arms.graph.calls,3);
const guarded=await json('evaluation/recheck/runs/guarded-hold/rehearsal.json');
assert.ok(guarded.disposition==='BLOCK'&&!guarded.applied&&guarded.providerEnabled&&guarded.rows.some(r=>r.user==='ben'&&r.rechecked?.reason==='denied'));
const totals=study.totals, methods=['full','scoped','graph'];
const subset=JSON.parse(execFileSync(process.execPath,[join(root,'demo/maintenance/subset.mjs'),join(root,'evaluation/recheck/runs/first/summary.json')]));
assert.deepEqual(methods.map(m=>totals.arms[m].calls),[22,17,17]);assert.deepEqual(methods.map(m=>subset[m]),[13,12,12]);
assert.ok(methods.every(m=>totals.arms[m].safeCompletions===4&&totals.arms[m].falseApprovals===0));
const archive=await json('web/dist/recheck-graph.json'), specimen=archive.cases.find(c=>c.id==='h06');
const native=JSON.parse(execFileSync(process.execPath,[join(root,'recheck/inspect.mjs'),join(root,c.store),'paths'],{cwd:root}));
assert.equal(native.paths.length,4);
const wasm=await bytes('web/dist/engine/relate_bg.wasm');assert.equal(sha(wasm),sha(await bytes('web/node_modules/@relate/relate-wasm/relate_bg.wasm')));
assert.equal(sha(await bytes(c.store)),specimen.storeSHA256);
execFileSync(process.env.PYTHON||'python3',[join(here,'voice.py'),model,out],{stdio:['ignore','ignore','inherit']});
const tracks=JSON.parse(await readFile(join(out,'speech.json')));
const mediaMp4=await bytes('demo/exitgraph-demo.mp4');
const mime={'.html':'text/html','.css':'text/css','.js':'text/javascript','.woff2':'font/woff2','.json':'application/json','.svg':'image/svg+xml','.wasm':'application/wasm','.png':'image/png'};
const publicFiles=new Set(['query.html','query.js','query.css','query-worker.js','recheck.html','recheck.css','recheck.js','recheck-data.json','recheck-graph.json','mark.svg','style.css','fonts/dm-sans.woff2','fonts/barlow-semi-condensed-600.woff2']);
let engineLoads=0;
const server=createServer(async(req,res)=>{
  const file=new URL(req.url,'http://localhost').pathname.slice(1);
  if(req.method!=='GET'){res.writeHead(405).end();return;}
  if(file==='prior-film.mp4'){
    const m=req.headers.range?.match(/^bytes=(\d+)-(\d*)$/);const start=m?Number(m[1]):0,end=m&&m[2]?Math.min(Number(m[2]),mediaMp4.length-1):mediaMp4.length-1;
    if(start>end||start<0||start>=mediaMp4.length){res.writeHead(416).end();return;}
    const head={'Content-Type':'video/mp4','Accept-Ranges':'bytes','Content-Length':end-start+1};
    if(m)head['Content-Range']='bytes '+start+'-'+end+'/'+mediaMp4.length;
    res.writeHead(m?206:200,head).end(mediaMp4.subarray(start,end+1));return;
  }
  const special=file==='stage.html'?join(here,file):file==='app.png'?join(root,'demo/captures/projects-approve.png'):undefined;
  if(!special&&!publicFiles.has(file)&&!(file.startsWith('engine/')&&/^[a-zA-Z0-9_./-]+$/.test(file)&&!file.split('/').includes('..'))){res.writeHead(404).end();return;}
  try {const body=await readFile(special||join(dist,file));if(file==='engine/relate_bg.wasm') engineLoads++;res.writeHead(200,{'Content-Type':mime[extname(file)]||'application/octet-stream'}).end(body);}catch{res.writeHead(404).end();}
});
await new Promise((ok,no)=>server.once('error',no).listen(0,'127.0.0.1',ok));
const origin='http://127.0.0.1:'+server.address().port;
const time=iso=>iso.slice(11,23), stamp=s=>new Date(Math.round(s*1000)).toISOString().slice(11,23).replace('.',',');
const card=(label,big,extra,accent='')=>'<div class="card"><div class="label">'+label+'</div><strong class="big '+accent+'">'+big+'</strong><div class="small">'+extra+'</div></div>';
const two=(a,b)=>'<div class="pair">'+a+b+'</div>', foot=s=>'<div class="source">'+s+'</div>';
const camera=url=>'<div class="camera"><iframe title="Actual ExitGraph browser" src="'+url+'"></iframe></div>';
function resultTable(focus){
  const labels=['Whole-scope checklist','Change-aware checklist','ExitGraph'];
  return '<table class="results"><thead><tr><th>Preflight sign-ins</th><th>All 8 cases</th><th>5 new cases</th></tr></thead><tbody>'+methods.map((m,i)=>'<tr><th>'+labels[i]+'</th><td class="'+(focus==='all'?'focus':'')+'">'+totals.arms[m].calls+'</td><td class="'+(focus==='new'?'focus':'')+'">'+subset[m]+'</td></tr>').join('')+'</tbody></table>'+foot(focus==='all'?'Each method completed all 4 safe changes. None approved an unsafe change.':'3 recipes repeated development cases. The other 5 included 2 safe and 3 unsafe changes.');
}
const scenes={
  hook:['Original cutover · Ada / Projects','One session approved. A fresh sign-in failed.',
    two(card('Open session','Approved · '+legacy.actions.approve,'<video id="left" muted playsinline style="display:block;width:100%;height:98px;object-fit:cover;object-position:50% 36%;margin-top:12px" src="/prior-film.mp4"></video>','positive'),card('Fresh browser','Sign-in denied','<video id="right" muted playsinline style="display:block;width:100%;height:98px;object-fit:cover;object-position:50% 37%;margin-top:12px" src="/prior-film.mp4"></video>','negative'))+foot('Same person · Same app · Both observations made with the old provider switched off.')],
  repair:['Original cutover · Repaired rehearsal','A local password restored Ada’s access.',
    '<div class="repair"><div><div class="label">Fresh sign-ins after repair</div><div class="big positive">4 of 4 passed</div><div class="small">Ada and Ben · Projects and Reports</div></div><div class="app"><img src="/app.png" alt="Genuine Project Desk capture after a fresh login"></div></div>'+foot('Project Desk shown in a separate, freshly authenticated run of the repaired setup.')],
  change:['Maintenance · Case H06','Two dependencies changed before cutover.',
    two(card('Client policy','Projects','Both people use this application.'),card('Local password','Ben','Ben uses both applications.'))+foot('Both people already passed fresh sign-ins to both applications.')],
  run:['Case H06 · Chrome · Relate WebAssembly','Run the planner’s Cypher in Chrome.',camera('/query.html?case=h06&view=paths')],
  overlap:['Case H06 · Chrome · Relate WebAssembly','4 verified paths reach 3 distinct sign-ins.',null],
  retain:['Case H06 · Ada / Reports','One earlier receipt remained valid.',
    two(card('Before cutover','Retained','Original proof at <b class="mono">'+time(retained.originalAt)+' UTC</b>'),card('After cutover','Fresh check','New browser at <b class="mono">'+time(retained.post.observedAt)+' UTC</b>','positive'))+foot('Quarterly report · View '+retained.post.actions.view+' · Publish '+retained.post.actions.publish+' · Same account '+retained.post.account)],
  guard:['Separate guarded run · Ben’s previous password','A failed sign-in stopped the switch.',
    two(card('Cutover decision',guarded.disposition,'The guarded operation did not apply the change.','negative'),card('Old provider','Enabled','Verified by reading Keycloak after the hold.','positive'))+foot('This is the normal guarded command. The evaluation fixture separately forced its switch to check the prediction.')],
  results:['Controlled Keycloak tests · 2 people × 2 apps','How many fresh logins did preflight need?',resultTable('all')],
  new:['Controlled Keycloak tests · 2 people × 2 apps','The change-aware checklist tied the graph.',resultTable('new')],
  next:['ExitGraph · Replay the evidence','Try case H06 in your own browser.',null],
};
const wrap=text=>{
  if(text.length<=42)return text;
  const words=text.split(' ');let best;
  for(let i=1;i<words.length;i++){const a=words.slice(0,i).join(' '),b=words.slice(i).join(' ');if(Math.max(a.length,b.length)<=42&&(!best||Math.abs(a.length-b.length)<best.score))best={a,b,score:Math.abs(a.length-b.length)};}
  if(!best)throw Error('Caption is too long: '+text);return best.a+'\n'+best.b;
};
let browser;
try{
  browser=await launchBrowser(); const viewport={width:1280,height:720};
  const ctx=await browser.newContext({viewport,recordVideo:{dir:out,size:viewport},reducedMotion:'reduce',locale:'en-US'});
  const page=await ctx.newPage(), video=page.video();const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(origin+'/stage.html',{waitUntil:'networkidle'});await page.evaluate(()=>document.fonts.ready);
  async function present(id){
    const [kind,title,html]=scenes[id];
    await page.evaluate(({id,kind,title,html})=>{
      document.body.classList.toggle('dark',['hook','next'].includes(id));document.querySelector('#kind').textContent=kind;document.querySelector('#headline').textContent=title;
      if(id==='next')document.querySelector('#content').replaceChildren(document.querySelector('#closing').content.cloneNode(true));
      else if(html!==null)document.querySelector('#content').innerHTML=html;
    },{id,kind,title,html});
  }
  await present('hook');
  await page.evaluate(async()=>{
    await Promise.all([['left',8.86],['right',17.47]].map(async([id,t])=>{
      const v=document.getElementById(id);if(v.readyState<1)await new Promise(ok=>v.addEventListener('loadedmetadata',ok,{once:true}));
      const ready=new Promise(ok=>v.addEventListener('seeked',ok,{once:true}));v.currentTime=t;await ready;await v.play();setTimeout(()=>v.pause(),2850);
    }));
  });
  await page.screenshot({path:join(out,'poster.png')});
  const shotTimes=[], sounds=[], receipt={};
  let timeline=0;
  let frame;
  for(const [index,{id,title,frames}] of story.entries()){
    const began=performance.now(), start=timeline;
    const records=tracks[id], voiceSeconds=records.at(-1).end;
    assert.ok(Number.isSafeInteger(frames) && frames > 0);
    const seconds=frames/25;
    assert.ok(voiceSeconds+0.15<=seconds,'Narration exceeds the edit for '+id);
    shotTimes.push({id,title,start:Number(start.toFixed(3))});timeline+=seconds;
    if(index)await present(id);
    if(id==='run'){
      frame=page.frames().find(f=>f.parentFrame());
      await frame.locator('#status[data-state="verified"]').waitFor();
      await frame.locator('#controls').evaluate(el=>el.scrollIntoView({block:'start'}));
      await sleep(860);
      const button=frame.getByRole('button',{name:'Run query'});await button.focus();
      await button.evaluate(el=>{el.style.outline='3px solid #b66b00';el.style.outlineOffset='3px';});
      await sleep(480);const before=engineLoads;await button.click();
      await frame.locator('#status[data-state="verified"]').waitFor();
      assert.ok(engineLoads>before);
      receipt.status=await frame.locator('#status').innerText();
      receipt.rows=await frame.locator('#rows tbody tr').evaluateAll(trs=>trs.map(tr=>Array.from(tr.cells,td=>td.textContent)));
      assert.equal(receipt.status,'4 rows verified against the native case file.');
      assert.deepEqual(receipt.rows,native.paths.map(p=>[p.user,p.app,p.change,p.dependency,String(p.revision)]));
      await sleep(620);await frame.locator('#status').evaluate(el=>window.scrollBy({top:el.getBoundingClientRect().top-9,behavior:'smooth'}));
    }
    if(id==='overlap'){
      await frame.locator('#status').evaluate(el=>window.scrollBy(0,el.getBoundingClientRect().top-9));
      await frame.locator('#rows tbody tr').evaluateAll(rows=>rows.filter(r=>r.cells[0].textContent==='ben'&&r.cells[1].textContent==='projects').forEach(r=>{r.style.background='#f1e9c6';r.style.fontWeight='700';}));
      await sleep(2400);
      await page.locator('.camera iframe').evaluate(el=>{el.style.transform='scale(2.32)';});
      await frame.locator('#rows tbody tr').nth(1).evaluate(el=>window.scrollBy(0,el.getBoundingClientRect().top-3));
      await page.locator('.camera').evaluate(el=>{el.style.height='320px';el.insertAdjacentHTML('afterend','<p style="margin:9px 0;font-size:38px;font-weight:700">Ben / Projects · 2 matching paths · 1 fresh sign-in</p>');});
    }
    await page.screenshot({path:join(out,id+'.png')});
    for(const cue of records)sounds.push({start:start+0.10+cue.start,end:start+0.10+cue.end,text:wrap(cue.text)});
    const remaining=began+(seconds+0.07)*1000-performance.now();if(remaining>0)await sleep(remaining);
  }
  await ctx.close();assert.deepEqual(errors,[]);
  const raw=await video.path(),length=Number(timeline.toFixed(2));
  assert.ok(length>=60&&length<=110);
  for(const [i,cue] of sounds.entries()) cue.end=Math.min(cue.end+0.30,(sounds[i+1]?.start??length)-0.035);
  await writeFile(join(out,'english.srt'),sounds.map((c,i)=>(i+1)+'\n'+stamp(c.start)+' --> '+stamp(c.end)+'\n'+c.text+'\n').join('\n'));
  await writeFile(join(out,'script.md'),'# Judges’ film\n\n| Start | Chapter | English narration |\n| --- | --- | --- |\n'+shotTimes.map((c,i)=>'| '+stamp(c.start).slice(3,8)+' | '+c.title+' | '+story[i].narration.replaceAll('|',' ')+' |').join('\n')+'\n');
  const actuals=['web/dist/report.json','web/dist/recheck-data.json','web/dist/recheck-graph.json','web/dist/query.html','web/dist/query-worker.js',c.store,'evaluation/recheck/runs/guarded-hold/rehearsal.json','demo/captures/projects-approve.png'];
  const manifest={
    durationSeconds:length,browser:browser.version(),viewport,
    captions:'Optional English SRT. No narration text in the picture.',
    originalExcerpt:'Simultaneous crops from the original cutover film at 8.86 and 17.47 seconds.',
    originalFilmSHA256:sha(mediaMp4),
    sources:Object.fromEntries(await Promise.all(actuals.map(async f=>[f,sha(await bytes(f))]))),
    engineSHA256:sha(wasm),recordedQuery:receipt,verifiedRequestsForWasm:engineLoads,chapters:shotTimes,
    captionsCount:sounds.length,captionMaxLine:Math.max(...sounds.flatMap(c=>c.text.split('\n').map(s=>s.length))),
    audio:'Local Piper en_US-ljspeech-high, mono AAC 44.1 kHz',
    rawCaptureSHA256:sha(await readFile(raw)),posterSHA256:sha(await readFile(join(out,'poster.png'))),
  };
  await writeFile(join(out,'recording.json'),JSON.stringify(manifest,null,2)+'\n');
}finally{await browser?.close();await new Promise(ok=>server.close(ok));}

await align(out);
for (const script of ['master.mjs','verify.mjs']) {
  execFileSync(process.execPath,[join(here,script),out],{stdio:'inherit'});
}
for (const name of ['english.srt','script.md','poster.jpg','recording.json']) {
  await copyFile(join(out,name),join(destination,name));
}
await rename(join(out,'mastered.mp4'),join(destination,'exitgraph-judges.mp4'));
console.log('Verified judges’ film saved in '+destination);
