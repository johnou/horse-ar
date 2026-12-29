import { NodeIO } from '@gltf-transform/core';
import { prune } from '@gltf-transform/functions';
import { mkdir } from 'node:fs/promises';

// Android Scene Viewer accepts one animation per model. Keep the web viewer's
// shared mesh and all actions in git, then make native variants locally.
const io = new NodeIO();
const source = await io.readAsJSON('public/models/arabian.glb');
await mkdir('.work/android', { recursive: true });
for (const clip of source.json.animations) {
  const json = { ...source.json, animations: [clip] };
  const doc = await io.readJSON({json, resources:source.resources});
  await doc.transform(prune());
  await io.write('.work/android/' + clip.name + '.glb', doc);
}
