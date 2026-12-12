// Usage: node ui/build.mjs. Ship index.html together with assets/ and notices.
import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { buildOfflineUi } from './offlineBuild.mjs';

const output = await buildOfflineUi({ build, readFile: readFileSync, writeFile: writeFileSync,
  mkdir: mkdirSync, directory: fileURLToPath(new URL('.', import.meta.url)) });
console.log('Built offline editor: ' + output);
