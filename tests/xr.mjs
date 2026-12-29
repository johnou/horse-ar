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
  await page.waitForFunction(()=>document.querySelector('#horse').loaded, null, {timeout:14000});
  assert.ok(await model.evaluate(h => h.canActivateAR));
  await page.locator('#place').tap();
  await page.waitForFunction(()=>window.wallHits > 3, null, {timeout:8000});
  assert.equal(await model.getAttribute('ar-status'),'session-started');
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
  assert.equal(downloads.length,1,downloads.join(', '));
  await model.locator('#default-exit-webxr-ar-button').evaluate(b=>b.click());
  await page.waitForSelector('#horse[ar-status="not-presenting"]',{timeout:5000});
  assert.ok(await page.locator('main > .transport').isVisible());
  assert.equal(await model.evaluate(h=>h.animationName),'canter');
  assert.match(await model.getAttribute('ios-src'),/canter\.usdz/);
  assert.deepEqual(errors,[]);
  console.log('Emulated WebXR ignored wall, placed on floor, paused, switched all five motions and exited.');
} finally {
  await browser.close();
}
