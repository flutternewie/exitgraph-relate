// Find each chapter in decoded pixels, then preserve its footage for the time its narration needs.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
const ff=process.env.FFMPEG||'ffmpeg';
const w=198,h=13, step=w*h;
const headline='crop=1188:78:46:99,scale='+w+':'+h+':flags=area,format=gray';
function rawFrames(file,video){
  const args=['-loglevel','error','-i',file,'-an','-vf',(video?'fps=25,':'')+headline];
  if(!video)args.push('-frames:v','1');
  return execFileSync(ff,[...args,'-f','rawvideo','pipe:1'],{maxBuffer:150e6});
}
function identify(all,offset,refs){
  let best=-1,err=Infinity,runner=Infinity;
  for(let k=0;k<refs.length;k++){
    let s=0;const r=refs[k];for(let i=0;i<step;i++){const d=all[offset+i]-r[i];s+=d*d;}const e=s/step;
    if(e<err){runner=err;err=e;best=k;}else if(e<runner)runner=e;
  }
  return {best:err<750&&runner>err+400?best:-1,error:err};
}
async function inputs(dir){
  const manifest=JSON.parse(await readFile(join(dir,'recording.json')));
  const refs=manifest.chapters.map(c=>rawFrames(join(dir,c.id+'.png'),false));
  return {manifest,refs};
}
export async function verifyPicture(dir,file){
  const {manifest,refs}=await inputs(dir),raw=rawFrames(file,true),frames=raw.length/step;
  return manifest.chapters.map((c,i)=>{
    const from=Math.round(c.start*25),to=Math.round((manifest.chapters[i+1]?.start??manifest.durationSeconds)*25);
    const points=[from,from+2,Math.floor((from+to)/2),to-3];
    const scores=points.map(f=>{assert.ok(f>=0&&f<frames);const a=identify(raw,f*step,refs);assert.equal(a.best,i,'Unexpected picture at '+(f/25)+'s, expected '+c.id+' saw '+(manifest.chapters[a.best]?.id||'none'));return Math.round(a.error*100)/100;});
    return {id:c.id,checkedAtSeconds:points.map(f=>f/25),titleMeanSquareErrors:scores};
  });
}
export async function align(dir){
  const {manifest,refs}=await inputs(dir);
  const files=(await readdir(dir)).filter(f=>f.endsWith('.webm'));assert.equal(files.length,1);
  const video=join(dir,files[0]),raw=rawFrames(video,true),frames=raw.length/step;
  const labels=Array.from({length:frames},(_,f)=>identify(raw,f*step,refs).best);
  let cursor=0;
  const starts=manifest.chapters.map((c,i)=>{
    for(;cursor<frames-2;cursor++)if(labels[cursor]===i&&labels[cursor+1]===i&&labels[cursor+2]===i){const f=cursor;cursor+=3;return f;}
    throw Error('Missing recorded scene '+c.id);
  });
  // On the opening frame both embedded, authentic player excerpts must have decoded.
  const thumbs=execFileSync(ff,['-v','error','-i',video,'-an','-vf','fps=25,crop=1110:80:90:365,scale=20:1:flags=area,format=gray','-f','rawvideo','pipe:1']);
  let hookReady=starts[0];
  for(;hookReady<starts[1]-2;hookReady++){
    const f=thumbs.subarray(hookReady*20,hookReady*20+20);
    if(f[2]>150&&f[5]>150&&f[13]>150&&f[16]>150)break;
  }
  assert.ok(hookReady<starts[1]-10,'Both original receipts must be visible in the opening.');
  const filesList=[];const measured=[];
  for(const [i,c] of manifest.chapters.entries()){
    const start=(i===0?hookReady:starts[i])+1;
    let end=start;while(end<frames&&labels[end]===i)end++;
    const expected=Math.round((manifest.chapters[i+1]?.start??manifest.durationSeconds)*25)-Math.round(c.start*25);
    assert.ok(end-start>=10,'No stable original footage for '+c.id);
    const clip='aligned-'+String(i).padStart(2,'0')+'.mkv';
    const filter='fps=25,trim=start_frame='+start+':end_frame='+Math.min(end,start+expected)+',setpts=PTS-STARTPTS,tpad=stop_mode=clone:stop='+expected+',trim=end_frame='+expected+',setsar=1';
    execFileSync(ff,['-hide_banner','-loglevel','error','-y','-i',video,'-an','-vf',filter,'-c:v','ffv1','-level','1',join(dir,clip)],{stdio:['ignore','ignore','inherit']});
    filesList.push("file '"+clip+"'\nduration "+(expected/25).toFixed(3));measured.push({id:c.id,sourceStartFrame:start,sourceIntervalFrames:end-start,targetFrames:expected});
  }
  await writeFile(join(dir,'aligned-list.txt'),filesList.join('\n')+'\n');
  const output=join(dir,'aligned-video.mkv');
  execFileSync(ff,['-hide_banner','-loglevel','error','-y','-f','concat','-safe','1','-i',join(dir,'aligned-list.txt'),'-an','-c:v','copy',output]);
  const verified=await verifyPicture(dir,output);
  manifest.pictureAlignment={method:'Decoded 25 fps headline region matched to each original scene capture. The first, third, middle and near-final frame of every encoded chapter are independently tested.',sourceRanges:measured,intermediate:verified};
  await writeFile(join(dir,'recording.json'),JSON.stringify(manifest,null,2)+'\n');
  console.log(JSON.stringify(measured));
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))await align(resolve(process.argv[2]));
