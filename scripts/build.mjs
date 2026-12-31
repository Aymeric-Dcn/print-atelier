// Bundles everything into one offline page: dist/index.html
import { build } from 'esbuild';
import { mkdir, readFile, writeFile } from 'node:fs/promises';

const read = f => readFile(new URL('../' + f, import.meta.url), 'utf8');
const out = await build({
  entryPoints: ['src/app.js'], bundle: true, minify: true, write: false, format: 'iife', platform: 'browser',
  define: { 'import.meta.url': '"file:///app"' }, external: ['node:*', 'module'], charset: 'utf8'
});
const wasm = await readFile('node_modules/manifold-3d/manifold.wasm', 'base64');
const profiles = (await read('data/profiles.json')).replaceAll('<', '\\u003c');
const parts = {
  '/*CSS*/': await read('src/styles.css'),
  '/*DATA*/': `const PROFILES=${profiles};const WASM64="${wasm}";`,
  '/*APP*/': out.outputFiles[0].text.replaceAll('</script', '<\\/script').replaceAll('<!--', '<\\!--')
};
let html = await read('src/index.html');
for (const [k, v] of Object.entries(parts)) html = html.replace(k, () => v);
await mkdir('dist', { recursive: true });
await writeFile('dist/index.html', html);
console.log(`dist/index.html: ${Math.round(html.length / 1024)} KB`);
