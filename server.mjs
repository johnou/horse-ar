import express from 'express';
import compression from 'compression';
import QRCode from 'qrcode';
import { fileURLToPath } from 'node:url';

const path = relative => fileURLToPath(new URL(relative, import.meta.url));
export const app = express();
app.disable('x-powered-by');
app.use(compression());
app.use((req, res, next) => {
  res.set('X-Content-Type-Options', 'nosniff');
  res.set('Referrer-Policy', 'same-origin');
  res.set('X-Robots-Tag', 'noindex, nofollow');
  res.set('Permissions-Policy', 'xr-spatial-tracking=(self), camera=(self), microphone=()');
  next();
});

const library = {
  '/model-viewer.min.js': '@google/model-viewer/dist/model-viewer.min.js',
  '/manrope.woff2': '@fontsource-variable/manrope/files/manrope-latin-wght-normal.woff2',
  '/serif.woff2': '@fontsource/instrument-serif/files/instrument-serif-latin-400-normal.woff2',
  '/italic.woff2': '@fontsource/instrument-serif/files/instrument-serif-latin-400-italic.woff2',
};
for (const [url, file] of Object.entries(library)) {
  app.get(url, (req, res) => res.sendFile(path('node_modules/' + file), {maxAge: '1d'}));
}

app.get('/qr.svg', async (req, res) => {
  const {host, clip} = req.query;
  if (typeof host !== 'string' || !/^[a-z0-9-]{1,63}\.trycloudflare\.com$/.test(host)
    || !['idle','walk','canter','run','jump'].includes(clip)) return res.sendStatus(400);
  const qr = await QRCode.toString('https://' + host + '/?motion=' + clip, {
    type: 'svg', margin: 3, errorCorrectionLevel:'M', color:{ dark: '#1C1C1A' }
  });
  res.type('svg').set('Cache-Control', 'private, max-age=600').send(qr);
});

const modelOptions = {
  index: false, redirect: false, maxAge: '1h',
  setHeaders(res, filename) {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Content-Type', filename.endsWith('.usdz') ? 'model/vnd.usdz+zip' : 'model/gltf-binary');
  }
};
app.use('/android', express.static(path('.work/android'), modelOptions));
app.use('/models', express.static(path('public/models'), modelOptions));
app.use(express.static(path('public'), {redirect:false}));
app.use((req, res) => res.sendStatus(404));
app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  res.sendStatus(error.status || 500);
});

if (process.argv[1] === path('./server.mjs')) {
  const port = Number(process.env.PORT || 4178);
  app.listen(port, '127.0.0.1', error => {
    if (error) throw error;
    console.log('Equus at http://127.0.0.1:' + port);
  });
}
