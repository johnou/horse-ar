import { cp, mkdir, writeFile } from 'node:fs/promises';
import QRCode from 'qrcode';
import './scene-viewer.mjs';
import './ar-assets.mjs';

const origin = new URL(process.argv[2] || 'https://johnou.github.io/horse-ar/');
if (origin.protocol !== 'https:' || !origin.pathname.endsWith('/')) {
  throw new Error('Provide an HTTPS site URL ending in /');
}
await mkdir('dist/qr', {recursive:true});
await cp('public', 'dist', {recursive:true});
await cp('.work/android','dist/android',{recursive:true});
await cp('node_modules/@google/model-viewer/dist/model-viewer.min.js','dist/model-viewer.min.js');
await cp('node_modules/@fontsource-variable/manrope/files/manrope-latin-wght-normal.woff2','dist/manrope.woff2');
for (const style of ['normal','italic']) {
  await cp('node_modules/@fontsource/instrument-serif/files/instrument-serif-latin-400-' + style + '.woff2',
    'dist/' + (style === 'normal' ? 'serif' : 'italic') + '.woff2');
}
for (const motion of ['idle','walk','canter','run','jump']) {
  const link = new URL('?motion=' + motion, origin);
  await QRCode.toFile('dist/qr/' + motion + '.svg',link.href,{margin:4,errorCorrectionLevel:'M'});
}
await writeFile('dist/.nojekyll','');
console.log('Static site built for',origin.href);
