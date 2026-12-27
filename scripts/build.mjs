import { build } from 'esbuild';
import { cpSync, mkdirSync, rmSync, readdirSync } from 'node:fs';
rmSync('www', { recursive: true, force: true });
mkdirSync('www/ia', { recursive: true });
await build({
  entryPoints: ['src/app.js', 'src/app.css'], bundle: true, minify: true, format: 'iife',
  target: 'chrome90', outdir: 'www', loader: { '.woff2': 'file' }, assetNames: 'fuentes/[name]',
});
cpSync('src/index.html', 'www/index.html');
const mp = 'node_modules/@mediapipe/face_mesh';
for (const f of readdirSync(mp)) if (/^face_mesh/.test(f)) cpSync(`${mp}/${f}`, `www/ia/${f}`);
console.log('www listo');
