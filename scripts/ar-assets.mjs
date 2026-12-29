import { cp, mkdir } from 'node:fs/promises';

// Keep the distributed engine and all its notices intact. The browser only
// requests the world-tracking chunk on the separate camera page.
const vendor = 'public/vendor';
await mkdir(vendor, {recursive:true});
await cp('node_modules/@8thwall/engine-binary/dist', vendor + '/xr', {recursive:true});
for (const path of [
  'LICENSE', 'build/three.module.min.js', 'build/three.core.min.js',
  'examples/jsm/loaders/GLTFLoader.js', 'examples/jsm/utils/BufferGeometryUtils.js',
  'examples/jsm/utils/SkeletonUtils.js', 'examples/jsm/environments/RoomEnvironment.js'
]) {
  await cp('node_modules/three/' + path, vendor + '/three/' + path);
}
