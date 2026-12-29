import {chromium, devices} from 'playwright-core';
import assert from 'node:assert/strict';

const url = new URL('./', process.argv[2] || 'http://127.0.0.1:4178').href;
const browser = await chromium.launch({channel:'chrome', args:['--enable-unsafe-swiftshader']});
const errors = [];
const ready = page => page.waitForFunction(() => document.getElementById('horse').loaded);
try {
  const page = await browser.newPage({viewport:{width:1440,height:900}});
  page.on('pageerror', e => errors.push(e.message));
  page.on('response', r => {if (r.status() >= 400) errors.push(r.url() + ' ' + r.status());});
  await page.goto(url);
  await ready(page);
  const model = page.locator('#horse');
  const get = prop => model.evaluate((horse, key) => horse[key], prop);
  const camera = () => model.evaluate(horse => [horse.getCameraOrbit().radius, horse.getFieldOfView()]);
  const click = selector => page.locator(selector).click({timeout:5000});
  assert.equal(await get('arPlacement'), 'floor');
  assert.equal(await get('arScale'), 'auto');
  assert.ok(await get('ar'));
  for (const clip of ['idle','walk','canter','run','jump']) {
    await click('[data-motion=' + clip + ']');
    assert.equal(await get('animationName'), clip);
    assert.equal(new URL(await get('iosSrc'), url).pathname, new URL('models/' + clip + '.usdz',url).pathname);
    const t = await get('currentTime');
    await page.waitForTimeout(200);
    assert.notEqual(await get('currentTime'), t);
  }
  await click('#toggle');
  assert.ok(await get('paused'));
  await click('#toggle');
  assert.equal(await get('paused'), false);
  await click('[data-motion=walk]');
  await page.waitForTimeout(700);
  const original = await camera();
  await click('#zoom-in');
  await page.waitForTimeout(650);
  const closer = await camera();
  assert.ok(closer[0] < original[0] || closer[1] < original[1]);
  await click('#reset-view');
  await page.waitForTimeout(250);
  const reset = await camera();
  assert.ok(original.every((n,i)=>Math.abs(n - reset[i]) < .1));
  await click('#about');
  assert.ok(await page.locator('#credits').isVisible());
  await page.keyboard.press('Escape');
  await click('#place');
  assert.ok(await page.locator('dialog').isVisible());
  if (url.startsWith('https://')) {
    await page.waitForFunction(() => document.getElementById('qr').naturalWidth > 0);
    assert.match(await page.locator('#qr').getAttribute('src'), /(&clip=walk|walk\.svg)$/);
  }
  await click('#dismiss');

  const phone = await browser.newPage({...devices['iPhone 14']});
  phone.on('pageerror', e => errors.push(e.message));
  await phone.addInitScript(() => {
    // Capture the Quick Look anchor instead of handing off to another app.
    const supports = DOMTokenList.prototype.supports;
    DOMTokenList.prototype.supports = function(type) {
      return type === 'ar' || supports.call(this,type);
    };
    document.addEventListener('click', event => {
      if (event.target.matches('a[rel=ar]')) {
        event.preventDefault();
        window.quickLook = [event.target.pathname, event.target.firstElementChild?.tagName];
      }
    });
  });
  await phone.goto(url + '?motion=jump');
  await ready(phone);
  assert.equal(await phone.locator('#horse').getAttribute('animation-name'), 'jump');
  assert.ok(await phone.locator('#quicklook-hint').isVisible());
  assert.ok(await phone.locator('#circle-entry').isVisible());
  for (const clip of ['jump','idle','canter','run','walk']) {
    await phone.locator('[data-motion=' + clip + ']').tap();
    await phone.locator('#place').tap();
    assert.deepEqual(await phone.evaluate(()=>window.quickLook), [new URL('models/'+clip+'.usdz',url).pathname,'IMG']);
  }
  for (const [width, height] of [[320,568],[390,844],[844,390],[768,1024]]) {
    await phone.setViewportSize({width,height});
    await phone.waitForTimeout(150);
    const visible = await phone.evaluate(() => [...document.querySelectorAll('#place,#circle-entry,.transport button,#about,#reset-view')].every(b=>{
      const r=b.getBoundingClientRect();
      return r.left>=0 && r.right<=innerWidth && r.bottom<=innerHeight && b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
    }));
    assert.ok(visible, width+'px');
  }
  assert.deepEqual(errors, []);
  console.log('Passed desktop motion, zoom, reset, dialogs, mobile selection and touch target checks at', url);
} finally {
  await browser.close();
}
