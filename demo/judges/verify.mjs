// Independently decode the shipping picture, audio and subtitles, then save the measurements.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync, spawnSync } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { verifyPicture } from './align.mjs';
const dir=resolve(process.argv[2]);
const file=join(dir,'mastered.mp4'), ff=process.env.FFMPEG||'ffmpeg',fp=process.env.FFPROBE||'ffprobe';
const manifest=JSON.parse(await readFile(join(dir,'recording.json')));
const info=JSON.parse(execFileSync(fp,['-v','error','-show_format','-show_streams','-of','json',file]));
const picture=info.streams.find(s=>s.codec_type==='video'), sound=info.streams.find(s=>s.codec_type==='audio');
assert.equal(picture.codec_name,'h264');assert.equal(sound.codec_name,'aac');assert.equal(picture.width,1280);assert.equal(picture.height,720);
assert.equal(picture.r_frame_rate,'25/1');assert.ok(Math.abs(Number(picture.duration)-Number(sound.duration))<0.085);
assert.equal(info.streams.length,2);
const second=s=>{const [h,m,v]=s.replace(',','.').split(':').map(Number);return h*3600+m*60+v;};
const captions=(await readFile(join(dir,'english.srt'),'utf8')).trim().split(/\n\s*\n/).map(block=>{
  const [,range,...lines]=block.split('\n'),[from,to]=range.split(' --> ').map(second);
  return {from,to,lines,characters:lines.join(' ').length};
});
const last=Number(info.format.duration);
const audio=execFileSync(ff,['-v','error','-i',file,'-map','0:a','-ac','1','-ar','8000','-f','s16le','pipe:1'],{maxBuffer:5e6});
const speeds=[],rms=[];
for(const [i,c] of captions.entries()){
  assert.ok(c.from>=0&&c.to>c.from&&c.to<last&&c.from>=(captions[i-1]?.to??0));
  assert.ok(c.lines.length<=2&&c.lines.every(line=>line.length<=42));
  const dt=c.to-c.from;speeds.push(c.characters/dt);
  const sampleEnd=Math.min(Math.floor(c.to*8000),Math.floor(audio.length/2));
  let sum=0,n=0;for(let j=Math.ceil(c.from*8000);j<sampleEnd;j++){const x=audio.readInt16LE(j*2)/32768;sum+=x*x;n++;}
  const volume=10*Math.log10(sum/n);assert.ok(volume>-40);rms.push(volume);
}
const meter=spawnSync(ff,['-hide_banner','-nostats','-i',file,'-map','0:a','-af','loudnorm=print_format=json','-f','null','-'],{encoding:'utf8'});
assert.equal(meter.status,0);const stats=JSON.parse(meter.stderr.match(/\{[^{}]*"input_i"[^{}]*\}/s)[0]);
const round=n=>Math.round(n*100)/100;
execFileSync(ff,['-hide_banner','-loglevel','error','-y','-i',join(dir,'poster.png'),'-frames:v','1','-q:v','2',join(dir,'poster.jpg')]);
const qa={
  runtimeSeconds:last,videoSeconds:Number(picture.duration),audioSeconds:Number(sound.duration),display:[picture.width,picture.height],frameRate:picture.r_frame_rate,audioSampleHz:Number(sound.sample_rate),
  subtitleCueCount:captions.length,maximumCaptionLines:Math.max(...captions.map(c=>c.lines.length)),longestCaptionLine:Math.max(...captions.flatMap(c=>c.lines.map(l=>l.length))),
  averageCaptionCharactersPerSecond:round(captions.reduce((n,c)=>n+c.characters,0)/captions.reduce((n,c)=>n+c.to-c.from,0)),peakCaptionCharactersPerSecond:round(Math.max(...speeds)),
  integratedLUFS:Number(stats.input_i),truePeakDbTP:Number(stats.input_tp),loudnessRangeLU:Number(stats.input_lra),quietestCueRmsDbFS:round(Math.min(...rms)),loudestCueRmsDbFS:round(Math.max(...rms)),
  posterJpegSHA256:createHash('sha256').update(await readFile(join(dir,'poster.jpg'))).digest('hex'),
};
assert.equal(manifest.durationSeconds,last);assert.equal(manifest.captionsCount,captions.length);
assert.equal(createHash('sha256').update(await readFile(file)).digest('hex'),manifest.movieSHA256);
manifest.pictureAlignment.finalMp4=await verifyPicture(dir,file);
assert.ok(qa.truePeakDbTP<=-1.0);
manifest.quality=qa;
await writeFile(join(dir,'recording.json'),JSON.stringify(manifest,null,2)+'\n');
console.log(JSON.stringify(qa));
