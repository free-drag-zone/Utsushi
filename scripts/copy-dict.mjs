import { cpSync, existsSync, mkdirSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const srcDict = join(root, 'node_modules', 'kuromoji', 'dict');
const dstDict = join(root, 'public', 'dict');
const dstLicenses = join(root, 'public', 'licenses');

if (!existsSync(srcDict)) {
  console.error(`[copy-dict] Missing kuromoji dictionary at ${srcDict}. Run npm install first.`);
  process.exit(1);
}

mkdirSync(dstDict, { recursive: true });
const files = readdirSync(srcDict).filter((f) => f.endsWith('.dat.gz'));
for (const file of files) {
  cpSync(join(srcDict, file), join(dstDict, file));
}

console.log(`[copy-dict] Copied ${files.length} dictionary files to ${dstDict}`);

const licenseCopies = [
  {
    src: join(root, 'node_modules', 'kuromoji', 'LICENSE-2.0.txt'),
    dest: 'kuromoji-LICENSE-2.0.txt',
  },
  {
    src: join(root, 'node_modules', 'kuromoji', 'NOTICE.md'),
    dest: 'kuromoji-NOTICE.md',
  },
  {
    src: join(root, 'node_modules', 'doublearray', 'LICENSE.txt'),
    dest: 'doublearray-LICENSE.txt',
  },
  {
    src: join(root, 'node_modules', 'react', 'LICENSE'),
    dest: 'react-LICENSE.txt',
  },
  {
    src: join(root, 'node_modules', 'react-dom', 'LICENSE'),
    dest: 'react-dom-LICENSE.txt',
  },
  {
    src: join(root, 'node_modules', 'scheduler', 'LICENSE'),
    dest: 'scheduler-LICENSE.txt',
  },
  {
    src: join(root, 'node_modules', 'zod', 'LICENSE'),
    dest: 'zod-LICENSE.txt',
  },
  {
    src: join(root, 'LICENSE'),
    dest: 'LICENSE',
  },
  {
    src: join(root, 'NOTICE'),
    dest: 'NOTICE',
  },
];

const missing = licenseCopies.filter(({ src }) => !existsSync(src));
if (missing.length > 0) {
  for (const { src } of missing) {
    console.error(`[copy-dict] Missing required license/notice file: ${src}`);
  }
  process.exit(1);
}

mkdirSync(dstLicenses, { recursive: true });
for (const { src, dest } of licenseCopies) {
  cpSync(src, join(dstLicenses, dest));
}

console.log(`[copy-dict] Copied ${licenseCopies.length} license/notice files to ${dstLicenses}`);
