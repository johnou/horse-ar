import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { NodeIO } from '@gltf-transform/core';
import validator from 'gltf-validator';

const io = new NodeIO();
const names = ['idle','walk','canter','run','jump'];

async function checkModel(file, clips) {
  const bytes = await readFile(file);
  assert.ok(bytes.length < 10_000_000);
  const {issues} = await validator.validateBytes(bytes);
  assert.equal(issues.numErrors, 0, JSON.stringify(issues.messages.slice(0,4)));
  const root = (await io.readBinary(bytes)).getRoot();
  assert.deepEqual(root.listAnimations().map(clip => clip.getName()), clips);
  assert.equal(root.listSkins()[0].listJoints().length, 53);
  assert.equal(root.listTextures().length, 3);
  const mesh = root.listMeshes()[0].listPrimitives()[0];
  assert.ok(mesh.getIndices().getCount() / 3 <= 100000);
  const coords = mesh.getAttribute('POSITION');
  assert.ok(Math.abs(coords.getMin([])[1]) < .001);
  assert.ok(Math.abs(coords.getMax([])[1] - 2.076) < .001);
  for (const clip of root.listAnimations()) {
    let movingJoints = 0;
    for (const channel of clip.listChannels()) {
      const keys = channel.getSampler().getOutput();
      const first = keys.getElement(0, []);
      const last = keys.getElement(keys.getCount() - 1, []);
      assert.ok(first.every((v, i) => Math.abs(v - last[i]) < 1e-6), clip.getName());
      if (channel.getTargetPath() === 'rotation' && keys.getCount() > 2) movingJoints++;
    }
    assert.ok(movingJoints > 5, clip.getName());
  }
}

test('Interactive model has five complete skeletal loops at real scale', async () => {
  await checkModel('public/models/arabian.glb', names);
});
for (const name of names) {
  test('Scene Viewer and Quick Look files for ' + name, async () => {
    await checkModel('.work/android/' + name + '.glb', [name]);
    const file = await readFile('public/models/' + name + '.usdz');
    assert.equal(file.subarray(0,2).toString(), 'PK');
    assert.ok(file.includes(Buffer.from(name + '.usdc')));
    assert.ok(file.includes(Buffer.from('textures/rig_basecolor.jpg')));
  });
}
