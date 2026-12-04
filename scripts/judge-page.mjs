import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const escape = (value) =>
  String(value).replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
const clock = (sec) => Math.floor(sec / 60) + ':' + String(Math.floor(sec % 60)).padStart(2, '0');
function seconds(value) {
  const [hours, minutes, secs] = value.replace(',', '.').split(':').map(Number);
  return hours * 3600 + minutes * 60 + secs;
}
function timestampButton(start, label, tag) {
  return (
    '<' +
    tag +
    '><button type="button" data-start="' +
    Number(start) +
    '" aria-label="' +
    escape('Play at ' + clock(start) + '. ' + label) +
    '"><time>' +
    clock(start) +
    '</time><span>' +
    escape(label) +
    '</span></button></' +
    tag +
    '>'
  );
}
export async function buildJudgePage(root, destination) {
  const source = join(root, 'demo/judges'),
    assets = join(root, 'demo/player'),
    target = join(destination, 'demo');
  await mkdir(target);
  for (const name of ['exitgraph-judges.mp4', 'english.srt', 'poster.jpg'])
    await copyFile(join(source, name), join(target, name));
  for (const name of ['watch.css', 'watch.js']) await copyFile(join(assets, name), join(target, name));
  const srt = (await readFile(join(source, 'english.srt'), 'utf8')).replace(/\r/g, '').trim();
  const cues = srt.split(/\n\s*\n/).map((block) => {
    const [, times, ...lines] = block.split('\n'),
      [start, end] = times.split(' --> ').map(seconds);
    if (!(start >= 0 && end > start && lines.length)) throw Error('Invalid English caption cue.');
    return { start, end, text: lines.join(' ') };
  });
  const { chapters } = JSON.parse(await readFile(join(source, 'recording.json'), 'utf8'));
  if (
    !Array.isArray(chapters) ||
    chapters.length < 2 ||
    chapters.some(
      (c, i) =>
        !c.title ||
        !Number.isFinite(c.start) ||
        c.start < 0 ||
        c.start >= cues.at(-1).end ||
        (i > 0 && c.start <= chapters[i - 1].start),
    )
  )
    throw Error('The film must supply ordered chapter markers within its caption track.');
  const transcript = cues.map((c) => timestampButton(c.start, c.text, 'li')).join('\n');
  const navigation = {
    hook: 'Access failure',
    run: 'Run the Cypher query',
    guard: 'Stop an unsafe switch',
    results: 'Compare the methods',
  };
  const featured = chapters.filter((c) => Object.hasOwn(navigation, c.id));
  if (featured.length !== Object.keys(navigation).length)
    throw Error('The chapter links must match the recorded film.');
  const chapterButtons = featured.map((c) => timestampButton(c.start, navigation[c.id], 'li')).join('\n');
  const template = await readFile(join(assets, 'watch.html'), 'utf8');
  const html = template.replace('<!-- CHAPTERS -->', chapterButtons).replace('<!-- CAPTIONS -->', transcript);
  await writeFile(join(target, 'index.html'), html);
  await writeFile(
    join(target, 'english.vtt'),
    'WEBVTT\n\n' + srt.replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g, '$1.$2') + '\n',
  );
}
