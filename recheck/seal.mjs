import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { implementationDigest } from '../src/provenance.mjs';
export const root = fileURLToPath(new URL('../', import.meta.url));
export const bytesDigest = (b) => createHash('sha256').update(b).digest('hex');
export const fileDigest = (p) => bytesDigest(readFileSync(p));
export function candidate() {
  const v1 = implementationDigest(),
    sealed = JSON.parse(readFileSync(root + 'evaluation/freeze.json'));
  if (v1.sha256 !== sealed.implementationSHA256) throw Error('Original frozen backend changed.');
  const files = [
    'recheck/scope.mjs',
    'recheck/relations.mjs',
    'recheck/methods.mjs',
    'recheck/fixture.mjs',
    'recheck/run.mjs',
    'recheck/seal.mjs',
    'recheck/checks.test.mjs',
    'evaluation/recheck/protocol.md',
  ];
  const contents = Object.fromEntries(files.map((f) => [f, fileDigest(root + f)]));
  return { v1: v1.sha256, files: contents, sha256: bytesDigest(JSON.stringify([v1.sha256, contents])) };
}
