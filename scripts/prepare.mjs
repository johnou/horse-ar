import { NodeIO } from '@gltf-transform/core';
import { simplify, resample, dedup } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import { Euler, Quaternion } from 'three';
import { mkdir } from 'node:fs/promises';

const io = new NodeIO();
const doc = await io.read('.work/source.glb');
const root = doc.getRoot();
await doc.transform(simplify({simplifier: MeshoptSimplifier, ratio: 0.245, error: 0.002}));
const mesh = root.listMeshes()[0].listPrimitives()[0];
const triangles = mesh.getIndices().getCount() / 3;
console.log(triangles, 'triangles,', mesh.getAttribute('POSITION').getCount(), 'vertices');
const weights = mesh.getAttribute('WEIGHTS_0');
for (let i = 0; i < weights.getCount(); i++) {
  const values = weights.getElement(i, []);
  const sum = values.reduce((a,b) => a+b);
  weights.setElement(i, values.map(w => w / sum));
}
const armature = root.listScenes()[0].listChildren()[0];
armature.setExtras({...armature.getExtras(), triangles, variant: 'mobile'});

// Each source clip samples at 24 fps. Close the missing last frames and retime
// for an adult horse. Floor offsets in metres from the skinned hoof positions.
const motion = {
  idle:   { duration: 4 },
  walk:   { duration: 1.21 },
  canter: { duration: .84, floor: [.079,0,0,0,0,0,0,.051,.069,.006,0,0,0,0,0,.042], close: true },
  run:    { duration: .56, floor: [-.142,-.18,-.143,-.09,-.03,.012,-.035,-.12,-.078,-.12], close: true },
  jump:   { duration: 1.25, floor: [.079,.122,.11,.045,0,0,0,0,0,0,0,.025,.11,.179,.205,.145], close: true }
};

// Use the bind stance at rest to keep all four feet planted. Layer a slow
// glance, neck nod, breathing and a travelling tail flick over that stance.
function idleRotation(name, u) {
  const phase = 2 * Math.PI * u;
  const breath = Math.sin(phase);
  const nod = Math.sin(phase * 2 - .7);
  const look = Math.sin(phase - .3);
  const e = new Euler();
  if (name === 'neck_01') e.set(.035 * breath, .05 * look, 0);
  if (name === 'neck1') e.set(.05 * breath, .085 * look + .10, -.02 * look);
  if (name === 'neck2') e.set(.048 * nod, .055 * look + .10, 0);
  if (name === 'head') e.set(.04 * nod, .07 * look, -.04 * look);
  if (name === 'frontUpr.L') e.x = .055;
  if (name === 'frontUpr.R') e.x = -.058;
  if (name === 'rearUpr.L') e.x = .075;
  if (name === 'rearUpr.R') e.x = -.085;
  if (name.startsWith('tail')) {
    const index = Number(name.match(/\d+/)[0]);
    const wave = phase - index * .12;
    e.set(.038 * Math.sin(wave), .05 * Math.sin(wave * 2), .050 * Math.sin(wave));
  }
  return new Quaternion().setFromEuler(e).toArray();
}

// Four beats, with each hind foot landing a quarter cycle before the
// forefoot on the same side. Angles describe the upper, lower and distal
// segments in degrees from the bind pose, in the sagittal plane.
const walk = {
  front: [
    [0, -18,-2, 0, 20], [.30, 0,0,0,0], [.60, 19,1,1,-21],
    [.69, 14,-13,36,-8], [.79, -8,-23,80,-13],
    [.88, -22,-16,48,-4], [.96, -22,-1,6,14], [1, -18,-2,0,20]
  ],
  rear: [
    [0, -18,-1,-1,20], [.30, 0,0,0,0], [.60, 17,3,1,-21],
    [.68, 0,26,4,0], [.78, -22,44,-7,14],
    [.88, -30,34,-18,11], [.96, -23,6,-6,16], [1, -18,-1,-1,20]
  ]
};

function stride(leg, phase) {
  const keys = walk[leg];
  const index = keys.findIndex(row => row[0] > phase);
  const a = keys[index - 1], b = keys[index];
  const t = (phase - a[0]) / (b[0] - a[0]);
  return a.slice(1).map((v, j) => (v + (b[j + 1] - v) * t) * Math.PI / 180);
}

function walkPose(u) {
  const rotations = new Map();
  const translations = new Map();
  const wave = 4 * Math.PI * u;
  const bob = .014 * Math.cos(wave);
  translations.set('root', [0, 1.294 + bob, -.408]);
  rotations.set('neck_01', .07 + .054 * Math.cos(wave - .7));
  rotations.set('neck1', .045 + .047 * Math.cos(wave - .7));
  rotations.set('head', -.07 + .04 * Math.sin(wave));
  for (const side of ['L','R']) {
    for (const leg of ['front','rear']) {
      const front = leg === 'front';
      const phase = (u + (side === 'L' ? 0 : .5) + (front ? 0 : .25)) % 1;
      const angles = stride(leg, phase);
      const upper = leg + 'Upr.' + side;
      const chain = [upper, leg + 'Lwr.' + side, leg + 'Horselink.' + side, leg + 'Leg.' + side + '_04'];
      if (front) [chain[2], chain[3]] = [chain[3], chain[2]];
      let pitch = 0, dy = 0;
      const end = leg + (front ? 'Leg.' + side + '_06' : 'Leg.' + side + '_05');
      for (const [j, joint] of chain.entries()) {
        rotations.set(joint, angles[j]);
        pitch += angles[j];
        const [, y, z] = bind.get(chain[j + 1] || end);
        dy += y * (Math.cos(pitch) - 1) - z * Math.sin(pitch);
      }
      // Counteract body movement during stance. Allow the shoulder or hip
      // to glide down a few centimetres as the hoof reaches forward.
      const offset = [...bind.get(upper)];
      const swing = Math.sin(Math.PI * Math.max(0, phase - .60) / .40);
      offset[1] += .03 - bob - dy + (front ? .16 : .135) * swing;
      translations.set(upper, offset);
    }
  }
  return {rotations, translations};
}
const bind = new Map(root.listNodes().map(node => [node.getName(), node.getTranslation()]));
const poses = Array.from({length:48}, (_,i) => walkPose(i/48));

for (const clip of root.listAnimations()) {
  const name = clip.getName();
  const {duration, floor, close} = motion[name];
  const frames = floor?.length ?? 49;
  const last = close ? frames : frames - 1;
  const times = doc.createAccessor().setBuffer(root.listBuffers()[0]).setType('SCALAR')
    .setArray(Float32Array.from({ length: last + 1 }, (_, i) => duration * i / last));

  for (const channel of clip.listChannels()) {
    const node = channel.getTargetNode();
    const path = channel.getTargetPath();
    const sampler = channel.getSampler();
    const src = sampler.getOutput();
    const keys = [];
    for (let i = 0; i <= last; i++) {
      const k = i === last ? 0 : i;
      let value = src.getElement(src.getCount() === 2 ? 0 : k, []);
      if (name === 'idle') {
        if (path === 'rotation') value = idleRotation(node.getName(), i / last);
        if (path === 'translation') value = [...node.getTranslation()];
      } else if (name === 'walk') {
        const joint = node.getName();
        if (path === 'rotation') {
          value = joint.startsWith('tail') ? idleRotation(joint, i / last)
            : new Quaternion().setFromEuler(new Euler(poses[k].rotations.get(joint) ?? 0, 0, 0)).toArray();
        }
        if (path === 'translation') value = poses[k].translations.get(joint) ?? node.getTranslation();
      } else if (name === 'jump' && path === 'rotation' && node.getName().startsWith('front')) {
        const tuck = [0,0,.1,.48,.77,.94,1,1,.95,.8,.48,.19,.04,0,0,0][k];
        const bend = node.getName().startsWith('frontLeg.') && node.getName().endsWith('_04') ? 1.52
          : node.getName().startsWith('frontUpr.') ? .22 : 0;
        const delta = new Quaternion().setFromEuler(new Euler(bend * tuck, 0, 0));
        value = new Quaternion().fromArray(value).multiply(delta).toArray();
      } else if (node.getName() === 'root' && path === 'translation') {
        value[1] += floor[k];
        if (name === 'run') value[2] -= .16;
      }
      keys.push(...value);
    }
    const output = doc.createAccessor().setBuffer(root.listBuffers()[0])
      .setType(src.getType()).setArray(Float32Array.from(keys));
    sampler.setInput(times).setOutput(output);
  }
}
for (const a of root.listAccessors()) if (a.listParents().length === 1) a.dispose();
await doc.transform(resample(), dedup());
const {json, resources} = await io.writeJSON(doc, {format: 'GLB'});
json.animations.sort((a,b) => Object.keys(motion).indexOf(a.name) - Object.keys(motion).indexOf(b.name));
await mkdir('public/models', {recursive:true});
await io.write('public/models/arabian.glb', await io.readJSON({json,resources}));
