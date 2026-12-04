import { copyFile, cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildJudgePage } from './judge-page.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const destination = resolve(process.argv[2] || join(root, 'local-runs/site'));
await mkdir(dirname(destination), { recursive: true });
await mkdir(destination);
const publicFiles = [
  'index.html',
  'viewer.js',
  'style.css',
  'report.json',
  'mark.svg',
  'recheck.html',
  'recheck.js',
  'recheck.css',
  'recheck-data.json',
  'query.html',
  'query.css',
  'query.js',
  'query-worker.js',
  'recheck-graph.json',
];
for (const name of publicFiles) await copyFile(join(root, 'web/dist', name), join(destination, name));
for (const name of ['engine', 'licenses', 'fonts'])
  await cp(join(root, 'web/dist', name), join(destination, name), { recursive: true });

const films = [
  {
    route: 'film',
    directory: 'demo',
    filename: 'exitgraph-demo.mp4',
    title: 'ExitGraph demonstration',
    back: '../',
    backText: 'Open the provider cutover',
    description:
      'A retained session still approves a project. Watch what happens when the same person signs in again after the provider changes.',
  },
  {
    route: 'maintenance-film',
    directory: 'demo/maintenance',
    filename: 'exitgraph-maintenance.mp4',
    title: 'Who needs to sign in again?',
    back: '../recheck.html',
    backText: 'Explore the maintenance cases',
    description:
      'Follow one changed client to two fresh sign-ins, inspect the business responses, and see the measurements from all three runbooks.',
  },
];
const videoStyle = `@font-face{font-family:DM;src:url('../fonts/dm-sans.woff2')}*{box-sizing:border-box}body{font:1rem/1.5 DM,system-ui,sans-serif;color:#242538;background:#f4f5fa;max-width:68rem;margin:auto;padding:clamp(1rem,4vw,3rem)}a{color:#3434a1}h1{font-size:clamp(1.7rem,4vw,2.5rem);margin:.8rem 0}video{display:block;width:100%;height:auto;aspect-ratio:16/9;background:#222338;border-radius:.5rem}p{max-width:68ch}a:focus-visible{outline:3px solid #5652bf;outline-offset:4px}`;
for (const film of films) {
  const target = join(destination, film.route),
    source = join(root, film.directory);
  await mkdir(target);
  await copyFile(join(source, film.filename), join(target, film.filename));
  await copyFile(join(source, 'english.srt'), join(target, 'english.srt'));
  const srt = await readFile(join(source, 'english.srt'), 'utf8');
  await writeFile(
    join(target, 'english.vtt'),
    'WEBVTT\n\n' + srt.replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g, '$1.$2'),
  );
  await writeFile(
    join(target, 'index.html'),
    `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${film.title} · ExitGraph</title><style>${videoStyle}</style><main><a href="${film.back}">${film.backText}</a><h1>${film.title}</h1><video controls playsinline preload="metadata" aria-label="English demonstration of a Keycloak provider cutover"><source src="${film.filename}" type="video/mp4"><track kind="captions" srclang="en" label="English" src="english.vtt"></video><p>${film.description}</p><p><a href="english.srt" download>Download English captions</a> · <a href="https://github.com/flutternewie/exitgraph-relate">Source and local setup</a></p></main></html>`,
  );
}
await buildJudgePage(root, destination);
await writeFile(join(destination, '.nojekyll'), '');
console.log(destination);
