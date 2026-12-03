import {createHash} from 'node:crypto';
import {readdirSync, readFileSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
export function implementationDigest() {
  const files=['package.json','package-lock.json','lab/package.json','lab/package-lock.json','evaluation/protocol.md'];
  for(const dir of ['src','lab','test']) for(const f of readdirSync(join(root,dir))){
    if(f.endsWith('.mjs') || (dir==='src' && f.endsWith('.json')))files.push(dir+'/'+f);
  }
  const sha=data=>createHash('sha256').update(data).digest('hex');
  const manifest=Object.fromEntries(files.sort().map(f=>[f,sha(readFileSync(join(root,f)))]));
  return {sha256:sha(JSON.stringify(manifest)),files:manifest};
}
