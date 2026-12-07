// Assemble l'éditeur (src/) en un seul fichier web/js/editor.js, utilisable par l'artefact et par l'application Windows.
import { build } from 'esbuild';
const watch = process.argv.includes('--watch');
const opts = { entryPoints: ['src/main.js'], bundle: true, format: 'iife', outfile: 'web/js/editor.js', target: ['chrome120'], minify: !watch, sourcemap: watch ? 'inline' : false, legalComments: 'none', banner: { js: 'var __IMU=(document.currentScript&&document.currentScript.src)||location.href;' }, define: { 'import.meta.url': '__IMU' }, logLevel: 'info' };
if (watch) { const { context } = await import('esbuild'); const c = await context(opts); await c.watch(); } else await build(opts);
