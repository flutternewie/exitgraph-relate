import { copyFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

process.chdir(fileURLToPath(new URL('.', import.meta.url)));
await mkdir('dist/fonts', { recursive: true });
const files = {
  'src/index.html': 'dist/index.html',
  'src/style.css': 'dist/style.css',
  'src/mark.svg': 'dist/mark.svg',
  'node_modules/@fontsource/barlow-semi-condensed/files/barlow-semi-condensed-latin-600-normal.woff2': 'dist/fonts/barlow-semi-condensed-600.woff2',
  'node_modules/@fontsource/barlow-semi-condensed/LICENSE': 'dist/fonts/Barlow-LICENSE.txt',
  'node_modules/@fontsource-variable/dm-sans/files/dm-sans-latin-wght-normal.woff2': 'dist/fonts/dm-sans.woff2',
  'node_modules/@fontsource-variable/dm-sans/LICENSE': 'dist/fonts/DM-Sans-LICENSE.txt',
};
await Promise.all(Object.entries(files).map(([source, target]) => copyFile(source, target)));
