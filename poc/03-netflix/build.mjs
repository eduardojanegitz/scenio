import fs from 'node:fs';
import { build } from 'esbuild';
fs.rmSync('dist', { recursive: true, force: true });
fs.mkdirSync('dist');
await build({ entryPoints: ['extension/content.mjs'], bundle: true, format: 'iife', outfile: 'dist/content.js', charset: 'utf8' });
for (const f of ['manifest.json', 'bridge.js', 'background.js']) fs.copyFileSync(`extension/${f}`, `dist/${f}`);
console.log('Extensão pronta na pasta dist.');
