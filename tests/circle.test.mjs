import test from 'node:test';
import assert from 'node:assert/strict';
import { Matrix4 } from 'three';
import { heading, advance, orbitPose } from '../public/circle.js';

function near(actual, expected) {
  assert.ok(Math.abs(actual - expected) < 1e-8, actual + ' vs ' + expected);
}

test('A complete 4 m lap follows a moving phone independently of its rotation', () => {
  for (const fps of [30,60,90]) {
    let angle = 0;
    for (let frame = 0; frame <= 5.6 * fps; frame++) {
      const t = frame / fps;
      const camera = new Matrix4().makeRotationY(t).setPosition(t,1.6+t/4,-2*t);
      const {x,z,yaw} = orbitPose(camera.elements,angle);
      const dx = x-t, dz = z+2*t;
      near(Math.hypot(dx,dz),4);
      near(dx*Math.sin(yaw) + dz*Math.cos(yaw),0);
      if (frame % (1.4*fps) === 0) {
        const quadrant = Math.round(t/1.4);
        near(dx,[0,4,0,-4,0][quadrant]);
        near(dz,[-4,0,4,0,-4][quadrant]);
      }
      angle = advance(angle,1/fps);
    }
  }
});

test('Launch ahead at any yaw and stay on the floor plane at steep pitch', () => {
  for (const yaw of [0,Math.PI/2,Math.PI,-Math.PI/2]) {
    for (const pitch of [0,-.8,-Math.PI/2]) {
      const camera = new Matrix4().makeRotationY(yaw).multiply(new Matrix4().makeRotationX(pitch));
      const pose = orbitPose(camera.elements,heading(camera.elements));
      near(pose.x,-4*Math.sin(yaw));
      near(pose.z,-4*Math.cos(yaw));
    }
  }
});

test('A tracking gap cannot skip several metres of the lap', () => {
  near(advance(1,0),1);
  near(advance(1,10),advance(1,.1));
});
