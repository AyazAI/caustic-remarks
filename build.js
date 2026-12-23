// Puts everything in src/ into one file, index.html.
import { build } from 'esbuild';
import { readFileSync as read, writeFileSync } from 'fs';
const b64 = (f, t) => `data:${t};base64,${read('src/' + f).toString('base64')}`;
const js = async (entry, define) => (await build({ entryPoints: [entry], bundle: true, minify: true, format: 'esm', target: 'es2022', write: false, legalComments: 'inline', define })).outputFiles[0].text;
const art = Object.fromEntries(['girl', 'wave', 'vincent'].map(k => [k, b64(`art/${k}.jpg`, 'image/jpeg')]));
const page = await js('src/main.js', { WORKER: JSON.stringify(await js('src/worker.js')), ART: JSON.stringify(art) });
const F = f => b64(`fonts/${f}.woff2`, 'font/woff2');
const html = read('src/index.src.html', 'utf8').replace('FONT_TITLE', F('title')).replace('FONT_UI500', F('ui500')).replace('FONT_UI800', F('ui800')).replace('SCRIPT', () => page.replaceAll('</script', '<\\/script'));
writeFileSync('index.html', html);
console.log('index.html', (html.length / 1024).toFixed(0) + ' KB');
