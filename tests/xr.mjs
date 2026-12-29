import { chromium, devices } from 'playwright-core';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const browser = await chromium.launch({channel:'chrome', args:['--enable-unsafe-swiftshader']});
const page = await browser.newPage({...devices['Pixel 7'], deviceScaleFactor:1});
const errors = [];
const downloads = [];
page.on('request', request => {
  if (/\.(glb|usdz)(\?|$)/.test(request.url())) downloads.push(request.url());
});
page.on('pageerror', e => { errors.push(e.message); console.log(e.message); });
page.on('console', m => { if (m.type() === 'error') console.log(m.text().slice(0,200)); });
try {
  const iwer = await readFile('node_modules/iwer/build/iwer.min.js','utf8');
  function simulatePhone() {
    const device = new IWER.XRDevice({
      ...IWER.metaQuest3,
      userAgent: navigator.userAgent,
      interactionMode: 'screen-space',
      supportedFeatures: ['viewer','local','local-floor','hit-test','dom-overlay']
    }, {stereoEnabled:false});
    device.installRuntime({forceInstall:true});
    window.phone = device;
    window.wallHits = 0;
    window.floorAvailable = false;
    device.installSEM(class {
      environmentCanvas = document.createElement('canvas');
      trackedMeshes = new Set();
      trackedPlanes = new Set();
      render() {}
      computeHitTestResults() {
        // Simulate a wall 3m ahead first. Then return a horizontal surface.
        if (!window.floorAvailable) {
          window.wallHits++;
          return [new Float32Array([1,0,0,0,0,0,1,0,0,-1,0,0,0,1,-3,1])];
        }
        return [new Float32Array([1,0,0,0,0,1,0,0,0,0,1,0,0,0,-3,1])];
      }
    });
  }
  await page.addInitScript({content:iwer + '\n;(' + simulatePhone.toString() + ')()'});
  await page.goto(process.argv[2] || 'http://127.0.0.1:4178');
  const model = page.locator('#horse');
  const circle = model.locator('#circle');
  await page.waitForFunction(()=>document.querySelector('#horse').loaded, null, {timeout:14000});
  assert.ok(await model.evaluate(h => h.canActivateAR));
  await page.locator('#place').tap();
  await page.waitForFunction(()=>window.wallHits > 3, null, {timeout:8000});
  assert.equal(await model.getAttribute('ar-status'),'session-started');
  assert.ok(await circle.isHidden());
  await page.evaluate(()=>window.floorAvailable = true);
  await page.waitForSelector('#horse[ar-status="object-placed"]',{timeout:5000});
  assert.ok(await model.locator('.transport').isVisible());
  const bar = model.locator('.transport');
  // IWER draws a canvas over the page instead of compositing the XR DOM overlay.
  await page.addStyleTag({content:'[data-webxr_runtime], [data-webxr_runtime] canvas {pointer-events:none!important}'});
  assert.ok(await bar.evaluate(b => b.assignedSlot?.closest('.default') != null));
  const toggle = bar.locator('#toggle');
  const tap = selector => bar.locator(selector).tap({timeout:3000});
  const time = () => model.evaluate(h=>h.currentTime);
  assert.ok(await bar.evaluate(b => !b.dispatchEvent(
    new Event('beforexrselect', {bubbles:true, composed:true, cancelable:true})
  )), 'Toolbar touches should not move the horse');
  await tap('#toggle');
  assert.ok(await model.evaluate(h=>h.paused));
  const paused = await time();
  await page.waitForTimeout(200);
  assert.equal(await time(),paused);
  for (const clip of ['walk','run','idle','jump','canter']) {
    await tap('[data-motion=' + clip + ']');
    assert.equal(await model.evaluate(h=>h.animationName),clip);
    assert.equal(await bar.locator('[aria-pressed=true]').getAttribute('data-motion'),clip);
    assert.equal(await toggle.getAttribute('aria-label'),'Pause animation');
    const start = await time();
    await page.waitForTimeout(220);
    assert.notEqual(await time(),start);
    assert.equal(await model.getAttribute('ar-status'),'object-placed');
  }
  await tap('#toggle');
  await tap('#toggle');
  assert.equal(await model.evaluate(h=>h.paused),false);
  assert.ok(await circle.isVisible());
  const controls = await bar.boundingBox();
  const action = await circle.boundingBox();
  assert.ok(controls.y + controls.height > page.viewportSize().height - 50);
  assert.ok(action.y + action.height < controls.y);
  // Inspect the rendered model and camera, independently of the path calculation.
  await model.evaluate(h => {
    h.registerEffectComposer({
      setMainScene(scene) { window.scene = scene; },
      setRenderer() {}, setMainCamera() {}
    });
    h.unregisterEffectComposer();
    window.sample = () => {
      const {xrCamera,model,target,scenePivot} = window.scene;
      const m = model.matrixWorld.elements, c = xrCamera.matrixWorld.elements;
      const dx = m[12]-c[12], dz = m[14]-c[14];
      return {
        x:m[12], y:m[13], z:m[14], cx:c[12], cy:c[13], cz:c[14],
        radius:Math.hypot(dx,dz), tangent:dx*m[8]+dz*m[10],
        phase:Math.atan2(dx,-dz), anchored:target.parent===scenePivot
      };
    };
  });
  const sample = () => page.evaluate(() => window.sample());
  const anchor = await sample();
  const checkOrbit = pose => {
    assert.ok(Math.abs(pose.radius - 4) < .001, JSON.stringify(pose));
    assert.ok(Math.abs(pose.y - anchor.y) < .005, JSON.stringify(pose));
    assert.ok(Math.abs(pose.tangent) < .001, JSON.stringify(pose));
    assert.equal(pose.anchored,false);
  };
  const circleTap = () => circle.tap({timeout:3000});
  await circleTap();
  assert.equal(await circle.getAttribute('aria-pressed'),'true');
  assert.equal(await model.evaluate(h=>h.animationName),'run');
  await page.waitForFunction(()=>!window.sample().anchored && window.sample().radius>3.99);
  const first = await sample();
  checkOrbit(first);
  assert.ok(Math.abs(first.phase) < .8);
  await page.evaluate(() => {
    window.phone.position.x += 1.25;
    window.phone.position.y += .4;
    window.phone.position.z -= .75;
  });
  await page.waitForFunction(before => window.sample().cx > before.cx + 1.2,first,{timeout:4000});
  const moved = await sample();
  checkOrbit(moved);
  assert.ok(Math.abs(moved.cz - first.cz + .75) < .001);
  assert.ok(Math.abs(moved.cy - first.cy - .4) < .001);
  await tap('#toggle');
  const frozen = await sample();
  // Turn 180 degrees in place. The orbit must stay in the room even offscreen.
  await page.evaluate(() => window.phone.quaternion.set(0,1,0,0));
  await page.waitForSelector('#direction',{timeout:3000});
  await page.waitForTimeout(200);
  const turned = await sample();
  checkOrbit(turned);
  assert.ok(Math.abs(turned.phase - frozen.phase) < .001);
  await tap('#toggle');
  await page.waitForFunction(phase => window.sample().phase > phase + .2, frozen.phase,{timeout:3000});
  checkOrbit(await sample());
  // Follow one lap through the right, rear, left and front quadrants.
  for (const phase of [Math.PI/2, Math.PI, -Math.PI/2, 0]) {
    await page.waitForFunction(goal => Math.cos(window.sample().phase-goal) > .975,
      phase,{timeout:8000});
    checkOrbit(await sample());
  }
  await circleTap();
  assert.equal(await model.evaluate(h=>h.animationName),'canter');
  // Wait for the first rendered frame after the target is reparented.
  await page.waitForFunction(({x,z}) => {
    const pose = window.sample();
    return pose.anchored && Math.hypot(pose.x-x,pose.z-z) < .001;
  },anchor,{timeout:3000});
  const restored = await sample();
  assert.ok(Math.hypot(restored.x-anchor.x, restored.z-anchor.z)<.001);
  await circleTap();
  await page.waitForFunction(()=>window.sample().z > window.sample().cz + 3);
  checkOrbit(await sample());
  await tap('[data-motion=canter]');
  assert.equal(await circle.getAttribute('aria-pressed'),'false');
  assert.ok((await sample()).anchored);
  await circleTap();
  assert.equal(downloads.length,1,downloads.join(', '));
  await model.locator('#default-exit-webxr-ar-button').evaluate(b=>b.click());
  await page.waitForSelector('#horse[ar-status="not-presenting"]',{timeout:5000});
  assert.ok(await page.locator('main > .transport').isVisible());
  assert.ok(await circle.isHidden());
  assert.ok(await page.evaluate(()=>window.scene.target.parent === window.scene.scenePivot && !window.scene.getObjectByName('Circle Me')));
  assert.equal(await model.evaluate(h=>h.animationName),'canter');
  assert.match(await model.getAttribute('ios-src'),/canter\.usdz/);
  assert.deepEqual(errors,[]);
  console.log('WebXR passed floor placement, five motions, 4 m moving orbit, turn, pause, restore and exit.');
} finally {
  await browser.close();
}
