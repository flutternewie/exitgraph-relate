// Combine the pixel-aligned picture with the two-pass PCM narration master.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFile, rename, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
const dir=resolve(process.argv[2]), file=join(dir,'mastered.mp4');
const ff=process.env.FFMPEG||'ffmpeg', fp=process.env.FFPROBE||'ffprobe';
const record=JSON.parse(await readFile(join(dir,'recording.json')));
if(record.masteredAtTargetLUFS===-16) throw Error('This copy has already been mastered.');
assert.ok(record.pictureAlignment?.intermediate?.length===record.chapters.length,'Run the pixel-aligned picture edit first.');
const tmp=join(dir,'judges-master.mp4'), pcm=join(dir,'narration-master-float.wav');
const args=['-hide_banner','-loglevel','error'], filters=[];
for(const [i,c] of record.chapters.entries()){
  args.push('-i',join(dir,c.id+'.wav'));filters.push('['+i+':a]aresample=44100,adelay='+Math.round((c.start+0.10)*1000)+':all=1[a'+i+']');
}
filters.push(record.chapters.map((_,i)=>'[a'+i+']').join('')+'amix=inputs='+record.chapters.length+':normalize=0,apad[a]');
execFileSync(ff,[...args,'-filter_complex',filters.join(';'),'-map','[a]','-t',String(record.durationSeconds),'-c:a','pcm_f32le',pcm],{stdio:['ignore','ignore','inherit']});
const target='I=-16:TP=-1.8:LRA=7';
const measured=spawnSync(ff,['-hide_banner','-nostats','-i',pcm,'-af','loudnorm='+target+':print_format=json','-f','null','-'],{encoding:'utf8'});
assert.equal(measured.status,0);
const stats=JSON.parse(measured.stderr.match(/\{[^{}]*"input_i"[^{}]*\}/s)[0]);
const norm='loudnorm='+target+':measured_I='+stats.input_i+':measured_TP='+stats.input_tp+':measured_LRA='+stats.input_lra+':measured_thresh='+stats.input_thresh+':offset='+stats.target_offset+':linear=true,aresample=44100';
const codec=execFileSync(ff,['-hide_banner','-encoders'],{encoding:'utf8'}).includes('libx264 ')?'libx264':'libopenh264';
execFileSync(ff,['-hide_banner','-loglevel','error','-i',join(dir,'aligned-video.mkv'),'-i',pcm,'-map','0:v:0','-map','1:a:0','-vf','tpad=stop_mode=clone:stop=3','-af',norm,'-c:v',codec,'-pix_fmt','yuv420p','-b:v','3600k','-g','25','-c:a','aac','-ar','44100','-ac','1','-b:a','128k','-t',String(record.durationSeconds),'-movflags','+faststart',tmp],{stdio:['ignore','ignore','inherit']});
const streams=JSON.parse(execFileSync(fp,['-v','error','-show_streams','-of','json',tmp])).streams;
assert.ok(streams.every(s=>Math.abs(Number(s.duration)-record.durationSeconds)<=0.005));
await rename(tmp,file);
record.masteredAtTargetLUFS=-16;record.movieSHA256=createHash('sha256').update(await readFile(file)).digest('hex');
await writeFile(join(dir,'recording.json'),JSON.stringify(record,null,2)+'\n');
