// Append the start and result of the separate, genuine loopback run to the archived walkthrough.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { access, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launchBrowser } from '../lab/browser.mjs';

if (process.argv.length!==5) throw new Error('Pass the archive movie directory, live recording directory and a new output directory.');
const [base,live,out]=process.argv.slice(2).map(arg=>resolve(arg));
await mkdir(out,{recursive:true});
const filename='exitgraph-demo.mp4';
try {await access(join(out,filename));throw new Error('Choose an unused output directory.');} catch(e){if(e.code!=='ENOENT')throw e;}
const here=dirname(fileURLToPath(import.meta.url));
const cues=JSON.parse(await readFile(join(here,'story.json'))).filter(c=>c.scene.startsWith('local-'));
const receipt=JSON.parse(await readFile(join(live,'ui-result.json')));
assert.notEqual(receipt.initial,receipt.now);assert.ok(receipt.now.includes('New local run'));
const ff=process.env.FFMPEG || 'ffmpeg', fp=process.env.FFPROBE || 'ffprobe';
const media=file=>JSON.parse(execFileSync(fp,['-v','error','-show_streams','-show_format','-of','json',file]));
const movie=join(base,filename), clip=join(live,'launcher.webm');
const baseMedia=media(movie),baseLength=Number(baseMedia.format.duration);
const rawLength=Number(media(clip).format.duration);
assert.ok(rawLength>9);
const scratch=await mkdtemp(join(tmpdir(),'exitgraph-ending-'));
const browser=await launchBrowser();
try {
  const page=await browser.newPage({viewport:{width:1280,height:74}});
  const font=(await readFile(join(here,'../web/dist/fonts/dm-sans.woff2'))).toString('base64');
  await page.setContent(`<style>@font-face{font-family:DM;src:url(data:font/woff2;base64,${font});font-weight:100 1000}*{box-sizing:border-box}body{background:#202039;margin:0;display:grid;height:100vh;place-items:center;text-align:center;color:white;font:560 21px/1.3 DM,sans-serif}p{max-width:1060px;margin:0}</style><p></p>`);
  for(const cue of cues){await page.locator('p').evaluate((e,s)=>e.textContent=s,cue.caption);await page.evaluate(()=>document.fonts.ready);await page.screenshot({path:join(scratch,cue.scene+'.png')});}
  const args=['-hide_banner','-loglevel','error','-i',movie,'-i',clip];
  for(const cue of cues) args.push('-i',join(scratch,cue.scene+'.png'));
  const starts=[],lengths=[];
  for(const cue of cues){
    let length=cue.seconds;
    if(process.env.EXITGRAPH_VOICE_DIR){
      const voice=join(resolve(process.env.EXITGRAPH_VOICE_DIR),cue.scene+'.wav');
      length=Math.max(length,Number(media(voice).format.duration)+0.55);
      args.push('-i',voice);
    }else args.push('-f','lavfi','-i','anullsrc=r=22050:cl=mono');
    starts.push(baseLength+lengths.reduce((a,b)=>a+b,0));lengths.push(length);
  }
  const total=baseLength+lengths[0]+lengths[1];
  assert.ok(total<=120);
  const finalSeconds=Math.min(3.0,lengths[1]);
  const filters=['[0:v]setpts=PTS-STARTPTS,setsar=1[v0]','[1:v]split=2[start][end]',
    `[start]trim=start=0.6:duration=${lengths[0]},setpts=PTS-STARTPTS,setsar=1[first]`,
    `[end]trim=start=${rawLength-finalSeconds},setpts=PTS-STARTPTS,fps=25,tpad=stop_mode=clone:stop=${Math.ceil((lengths[1]+1)*25)},trim=duration=${lengths[1]},setsar=1[last]`,
    '[first][2:v]overlay=x=0:y=H-h,format=yuv420p[v1]','[last][3:v]overlay=x=0:y=H-h,format=yuv420p[v2]'];
  if(baseMedia.streams.some(s=>s.codec_type==='audio')) filters.push(`[0:a]aformat=sample_rates=22050:channel_layouts=mono,apad,atrim=duration=${baseLength},asetpts=PTS-STARTPTS[a0]`);
  else filters.push(`anullsrc=r=22050:cl=mono,atrim=duration=${baseLength}[a0]`);
  lengths.forEach((length,i)=>filters.push(`[${i+4}:a]aformat=sample_rates=22050:channel_layouts=mono,apad,atrim=duration=${length},asetpts=PTS-STARTPTS[a${i+1}]`));
  filters.push('[v0][a0][v1][a1][v2][a2]concat=n=3:v=1:a=1[v][a]');
  const present=execFileSync(ff,['-hide_banner','-encoders'],{encoding:'utf8'});
  const codec=present.includes('libx264 ')?'libx264':'libopenh264';
  args.push('-filter_complex',filters.join(';'),'-map','[v]','-map','[a]','-r','25','-c:v',codec,'-b:v','3200k','-g','25','-pix_fmt','yuv420p','-c:a','aac','-b:a','96k','-t',total.toFixed(3),'-movflags','+faststart',join(out,filename));
  execFileSync(ff,args,{stdio:['ignore','ignore','inherit']});
  const prior=(await readFile(join(base,'english.srt'),'utf8')).trimEnd();
  const previousCount=prior.split(/\n\s*\n/).length;
  const stamp=sec=>new Date(Math.round(sec*1000)).toISOString().slice(11,23).replace('.',',');
  const appended=cues.map((c,i)=>`${previousCount+i+1}\n${stamp(starts[i])} --> ${stamp(starts[i]+lengths[i])}\n${c.caption}\n`).join('\n');
  await writeFile(join(out,'english.srt'),prior+'\n\n'+appended);
  const record=JSON.parse(await readFile(join(base,'recording.json')));
  record.liveLauncher={...receipt,sourceSHA256:createHash('sha256').update(await readFile(clip)).digest('hex'),edit:'Opening and completion excerpts. The wait is shortened on screen.'};
  const rendered=media(join(out,filename));
  record.durationSeconds=Number(rendered.format.duration);
  assert.ok(Math.abs(Number(rendered.streams.find(s=>s.codec_type==='video').duration)-record.durationSeconds)<0.1,'The video and audio ending must align.');
  record.createdAt=new Date().toISOString();
  await writeFile(join(out,'recording.json'),JSON.stringify(record,null,2)+'\n');
  console.log(JSON.stringify({archive:record.runId,local:receipt.now,duration:record.durationSeconds}));
} finally {await browser.close();await rm(scratch,{recursive:true,force:true});}
