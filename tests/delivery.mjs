import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';

const url = new URL(process.argv[2] || 'http://127.0.0.1:4178');
const send = (file, init) => fetch(new URL('.'+file,url), {signal:AbortSignal.timeout(45000),...init});
const home = await send('/');
assert.equal(home.status, 200);
assert.ok((await home.text()).includes('View in your space'));
for (const hidden of ['/server.mjs','/.git/config','/.work/source.glb','/package.json']) {
  assert.equal((await send(hidden)).status,404);
}
const models = [['/models/arabian.glb', 'public/models/arabian.glb']];
for (const name of ['idle','walk','canter','run','jump']) {
  models.push(['/models/'+name+'.usdz','public/models/'+name+'.usdz']);
  models.push(['/android/'+name+'.glb','.work/android/'+name+'.glb']);
}
async function check([route,path]) {
  const local = await readFile(path);
  const bytes = await send(route, {headers:{Range:'bytes=0-63'}});
  assert.equal(bytes.status, 206, route);
  assert.equal(bytes.headers.get('content-type'), route.endsWith('.usdz') ? 'model/vnd.usdz+zip' : 'model/gltf-binary');
  assert.equal(bytes.headers.get('content-range'), 'bytes 0-63/' + local.length);
  assert.ok(local.subarray(0,64).equals(Buffer.from(await bytes.arrayBuffer())));
  if (route.includes('idle') || route.includes('arabian')) {
    const response = await send(route);
    assert.equal(response.status, 200);
    assert.ok(local.equals(Buffer.from(await response.arrayBuffer())), 'binary mismatch ' + route);
  }
  console.log(route, local.length, 'bytes');
}
for (let i=0;i<models.length;i+=3) await Promise.all(models.slice(i,i+3).map(check));
const host=url.hostname.endsWith('.trycloudflare.com') ? url.hostname : 'test.trycloudflare.com';
const qr=await send(url.hostname.endsWith('.github.io') ? '/qr/walk.svg' : '/qr.svg?host=' + host + '&clip=walk');
assert.equal(qr.status,200);
assert.ok((await qr.text()).includes('<svg'));
console.log('Verified page, QR, model types, byte ranges, full idle downloads and private paths on',url.href);
