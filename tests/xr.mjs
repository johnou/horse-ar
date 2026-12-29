import { chromium, devices } from 'playwright-core';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const browser = await chromium.launch({channel:'chrome', args:['--enable-unsafe-swiftshader']});
const page = await browser.newPage({...devices['Pixel 7'], deviceScaleFactor:1});
const errors = [];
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
  const time = await model.evaluate(h=>h.currentTime);
  await page.waitForTimeout(300);
  assert.notEqual(await model.evaluate(h=>h.currentTime),time);
  await model.locator('[data-motion=walk]').evaluate(b=>b.click());
  assert.equal(await model.evaluate(h=>h.animationName),'walk');
  await model.locator('#default-exit-webxr-ar-button').evaluate(b=>b.click());
  await page.waitForSelector('#horse[ar-status="not-presenting"]',{timeout:5000});
  assert.ok(await page.locator('main > .transport').isVisible());
  assert.deepEqual(errors,[]);
  console.log('Emulated WebXR ignored wall, placed on floor and advanced animation.');
} finally {
  await browser.close();
}
