import { chromium, webkit, devices } from 'playwright-core';
import assert from 'node:assert/strict';

const url = new URL('./', process.argv[2] || 'http://127.0.0.1:4178');
const useWebKit = process.env.TEST_WEBKIT === '1';
const browser = useWebKit ? await webkit.launch() : await chromium.launch({
  channel:'chrome',
  args:['--enable-unsafe-swiftshader','--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']
});
const errors = [];
const phone = await browser.newPage({...devices['iPhone 14'],deviceScaleFactor:1});
phone.on('pageerror', error => errors.push(error.message));
phone.on('console', message => {
  if (message.text().includes('INVALID_OPERATION')) errors.push(message.text());
});
const tracker = [];
phone.on('request', r => { if (r.url().includes('/vendor/xr/')) tracker.push(r.url()); });
const ready = () => phone.getByRole('button',{name:'Start camera'}).waitFor({timeout:26000});

// Supply repeatable tracked and untracked poses without any real sensor access.
function simulatedTracking() {
  let module;
  window.XR8 = {
    loadChunk: async () => {},
    XrController: {
      configure(options) {window.config = options;},
      updateCameraProjectionMatrix() {}, pipelineModule() {}
    },
    Threejs: {pipelineModule() {}, xrScene: () => window.xr},
    GlTextureRenderer: {pipelineModule() {}},
    XrConfig: {camera: () => ({BACK:'back'})},
    addCameraPipelineModules(modules) {module = modules.at(-1);},
    run({canvas}) {
      const renderer = new THREE.WebGLRenderer({canvas,alpha:true});
      const camera = new THREE.PerspectiveCamera(73,canvas.width/canvas.height,.01,100);
      const scene = new THREE.Scene();
      window.xr = {camera,scene,renderer};
      module.onStart();
      window.track = false;
      window.frame = () => {
        module.onUpdate({processCpuResult:{reality:{trackingStatus:window.track?'NORMAL':'LIMITED'}}});
        renderer.render(scene,camera);
      };
      window.frame();
    },
    stop() {}
  };
  window.dispatchEvent(new Event('xrloaded'));
}

try {
  await phone.goto(url.href+'?motion=walk');
  await phone.locator('#circle-entry').waitFor();
  assert.equal(tracker.length,0);
  await phone.locator('#circle-entry').tap();
  await ready();
  assert.ok(tracker.some(file=>file.endsWith('xr-slam.js')));
  assert.equal(await phone.locator('#exit').getAttribute('href'),'./?motion=walk');
  if (!useWebKit) {
    // Smoke test the real distributed engine using Chromium's fake video device.
    await phone.locator('#start').tap();
    await phone.locator('#scan').waitFor({timeout:15000});
    await phone.waitForTimeout(500);
    assert.ok(await phone.evaluate(()=>!window.XR8.isPaused() && !!window.XR8.Threejs.xrScene().scene.getObjectByName('Circling horse')));
  }
  await phone.locator('#exit').tap();
  await phone.waitForURL(url.href+'?motion=walk');
  await phone.route('**/vendor/xr/xr.js',route=>route.fulfill({
    contentType:'text/javascript',body:'('+simulatedTracking.toString()+')()'
  }));
  await phone.addInitScript(() => {
    Object.defineProperty(window,'DeviceMotionEvent',{value:{requestPermission: async () => window.grant?'granted':'denied'}});
  });
  await phone.locator('#circle-entry').tap();
  await ready();
  await phone.locator('#start').tap();
  await phone.getByRole('button',{name:'Try again'}).waitFor({timeout:5000});
  assert.ok(await phone.locator('#feed').isHidden());
  await phone.reload();
  await ready();
  await phone.evaluate(()=>window.grant=true);
  await phone.locator('#start').tap();
  await phone.locator('#scan').waitFor();
  assert.equal(await phone.evaluate(()=>window.config.scale),'absolute');
  await phone.evaluate(()=>{window.track=true;window.frame();});
  await phone.waitForTimeout(400);
  const position = () => phone.evaluate(()=>{
    window.frame();
    const {camera,scene} = window.xr;
    const horse = scene.getObjectByName('Circling horse');
    const {x,y,z} = horse.position;
    return {visible:horse.visible, y, radius:Math.hypot(x-camera.position.x,z-camera.position.z),
      yaw:horse.rotation.y, z};
  });
  const first = await position();
  assert.ok(first.visible && first.z < -3.8);
  await phone.locator('#pause').tap();
  await phone.evaluate(()=>{
    window.xr.camera.position.set(1,1.9,-2);
    window.xr.camera.rotation.y=Math.PI;
  });
  const moved = await position();
  assert.ok(Math.abs(moved.radius-4)<.001 && moved.y===0);
  assert.equal(moved.yaw,first.yaw);
  assert.ok(await phone.locator('#direction').isVisible());
  await phone.locator('#ahead').tap();
  assert.ok((await position()).z>1.99);
  await phone.locator('#pause').tap();
  assert.notEqual((await position()).yaw,moved.yaw);
  await phone.evaluate(()=>window.track=false);
  assert.equal((await position()).visible,false);
  assert.ok(await phone.locator('#scan').isVisible());
  assert.deepEqual(errors,[]);
  console.log(useWebKit?'WebKit':'Chrome','passed iPhone entry, engine loading, denied motion, 4 m orbit, pause, re-centering and tracking loss.');
} finally {
  await browser.close();
}
