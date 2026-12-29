import { mkdir, readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { openBrowser, observe, openScene } from './browser.mjs';

const dir = 'out/checks';
await mkdir(dir, { recursive: true });
const browser = await openBrowser();
try {
  const page = await browser.newPage({ viewport: { width: 1360, height: 765 }, deviceScaleFactor: 1 });
  const errors = observe(page),
    state = () => page.evaluate(() => window.cove.state);
  const wait = (expression, value) => page.waitForFunction(expression, value, { timeout: 6000 });
  const shot = async (label) => page.screenshot({ path: dir + '/' + label + '.jpg', quality: 94 });
  const click = (id) => page.locator('#' + id).click({ timeout: 5000 });
  const key = (code) => page.keyboard.press(code);
  async function drag(x, y, dx, dy) {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + dx, y + dy, { steps: 8 });
    await page.mouse.up();
  }
  // Simulated standard-layout controller for edge detection and stick travel.
  await page.addInitScript(() => {
    window.testPad = {
      axes: [0, 0, 0, 0],
      buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })),
    };
    Object.defineProperty(navigator, 'getGamepads', { value: () => [null, window.testPad] });
  });
  const pad = async (index) => {
    await page.evaluate((i) => {
      window.testPad.buttons[i].pressed = true;
    }, index);
    await page.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    );
    await page.evaluate((i) => {
      window.testPad.buttons[i].pressed = false;
    }, index);
    await page.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    );
  };
  await openScene(page, '?t=5.7');
  await wait(() => window.cove.state.sample?.frame > 18);
  const first = await state();
  assert.equal(first.total, 3675958927);
  assert.equal(first.copies, 9301);
  assert.equal(first.paused, true);
  assert.ok(first.sample.shore > 0 && first.sample.hull > 0);
  assert.deepEqual(first.ordinary, JSON.parse(await readFile('web/data/meshes.json', 'utf8')));
  await shot('boat');
  await click('audio');
  await page.waitForFunction(() => document.querySelector('#audio').getAttribute('data-ready') === 'yes',null,{timeout:35000});
  await click('play');
  await wait((t) => window.cove.state.t > t + 0.11, first.t);
  await key('Space');
  await wait(() => window.cove.state.paused);
  await key('KeyM');
  await wait(() => document.querySelector('#audio').getAttribute('aria-pressed') === 'false');
  await click('next');
  assert.equal((await state()).t, 7.65);
  await click('prev');
  assert.equal((await state()).t, 3.65);
  await click('surface');
  assert.equal((await state()).mode, 'surface');
  await click('clusters');
  assert.equal((await state()).mode, 'clusters');
  await click('split');
  await wait(() => window.cove.state.mode === 'split');
  await drag(680, 383, 202, 0);
  assert.ok((await state()).split > 0.62);
  await shot('split');
  await click('rock');
  await wait(() => window.cove.state.sample.rock > 0);
  assert.equal((await state()).t, 16.7);
  await page.evaluate(() => {
    window.cove.seek(23.64, false);
  });
  await wait(() => window.cove.state.t >= 13.6 && window.cove.state.t < 14.1 && window.cove.state.mode === 'rock');
  await key('Space');
  await click('tour');
  await key('Digit5');
  assert.equal((await state()).t, 20);
  await click('measure');
  await wait(() => document.querySelector('#stats').hidden === false);
  await wait(() => document.querySelector('#focuscount').textContent !== '—' && window.cove.state.sample.rock > 0);
  await shot('statistics');
  await key('KeyI');
  await click('help');
  await wait(() => document.querySelector('#dialog').hidden === false);
  await shot('help');
  await key('Escape');
  await wait(() => document.querySelector('#dialog').hidden);
  await click('speed');
  await wait(() => document.querySelector('#speed').textContent === '0.5×');
  await click('hide');
  await wait(() => document.querySelector('#hud').hidden);
  await key('KeyH');
  await wait(() => !document.querySelector('#hud').hidden);
  const start = await state();
  await drag(540, 356, 95, 10);
  assert.equal((await state()).free, true);
  await page.keyboard.down('KeyW');
  await wait((eye) => Math.hypot(...window.cove.state.eye.map((x, i) => x - eye[i])) > 0.19, start.eye);
  await page.keyboard.up('KeyW');
  const pos = (await state()).eye;
  await page.mouse.wheel(0, -70);
  await wait((eye) => Math.hypot(...window.cove.state.eye.map((x, i) => x - eye[i])) > 0.19, pos);
  await click('fly');
  assert.equal((await state()).free, false);
  const box = await page.locator('#scrub').boundingBox();
  await drag(box.x + box.width * 0.8, box.y + box.height * 0.5, -box.width * 0.45, 0);
  assert.ok(Math.abs((await state()).t - 12.95) < 0.32);
  await key('KeyR');
  await wait(() => window.cove.state.t < 1 && !window.cove.state.paused);
  await key('Space');
  await key('Digit8');
  await wait(() => window.cove.state.t === 31.65);
  await page.evaluate(() => window.cove.seek(34));
  await shot('pullback');
  await pad(2);
  await wait(() => window.cove.state.mode === 'surface');
  await pad(5);
  await wait(() => window.cove.state.t === 0);
  await pad(0);
  await wait(() => !window.cove.state.paused);
  await pad(0);
  await wait(() => window.cove.state.paused);
  await pad(3);
  await wait(() => !document.querySelector('#stats').hidden);
  await pad(3);
  await wait(() => document.querySelector('#stats').hidden);
  await page.evaluate(() => (window.testPad.axes[1] = -0.77));
  await wait(() => window.cove.state.free);
  const origin = (await state()).eye;
  await wait((a) => Math.hypot(...window.cove.state.eye.map((x, i) => x - a[i])) > 0.19, origin);
  await pad(1);
  await wait(() => !window.cove.state.free);
  await page.evaluate(() => (window.testPad.axes[1] = 0));
  await pad(9);
  await wait(() => !document.querySelector('#dialog').hidden);
  await pad(1);
  await wait(() => document.querySelector('#dialog').hidden);
  await click('tour');
  await page.setViewportSize({ width: 393, height: 852 });
  await page.evaluate(() => window.cove.seek(5.3));
  await wait(() => window.cove.state.width === 393);
  await shot('portrait');
  await click('split');
  await wait(() => !document.querySelector('#divider').hidden);
  await shot('portrait-split');
  await page.setViewportSize({ width: 844, height: 390 });
  await wait(() => window.cove.state.width === 844);
  await shot('wide');
  await click('help');
  await shot('wide-help');
  await click('close');
  assert.deepEqual(errors, []);
  // A fresh context verifies page touch handling with a touch-capable viewport.
  await page.close();
  const touch = await browser.newPage({
    viewport: { width: 420, height: 840 },
    deviceScaleFactor: 1,
    hasTouch: true,
    isMobile: true,
  });
  const touchErrors = observe(touch);
  await openScene(touch, '?t=4.4');
  await touch.locator('#measure').tap();
  await touch.locator('#stats').waitFor({ state: 'visible' });
  await touch.locator('#measure').tap();
  await touch.locator('#stats').waitFor({ state: 'hidden' });
  const cdp = await touch.context().newCDPSession(touch);
  const gesture = (type, points) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) });
  const eye = await touch.evaluate(() => window.cove.state.eye);
  await gesture('touchStart', [
    [121, 318],
    [254, 318],
  ]);
  await gesture('touchMove', [
    [81, 308],
    [294, 328],
  ]);
  await gesture('touchEnd', []);
  await touch.waitForFunction(
    (a) => window.cove.state.free && Math.hypot(...window.cove.state.eye.map((n, i) => n - a[i])) > 0.24,
    eye,
    { timeout: 7000 }
  );
  await touch.locator('#fly').tap();
  await touch.waitForFunction(() => !window.cove.state.free);
  await touch.locator('#hide').tap();
  await touch.locator('#hud').waitFor({ state: 'hidden' });
  await touch.touchscreen.tap(134, 374);
  await touch.locator('#hud').waitFor({ state: 'visible' });
  assert.deepEqual(touchErrors, []);
  await touch.close();
  const lite = await browser.newPage({ viewport: { width: 960, height: 540 } });
  await lite.addInitScript(() => Object.defineProperty(navigator, 'gpu', { value: undefined }));
  await lite.goto((process.env.COVE_URL || 'http://127.0.0.1:4287') + '/');
  await lite.locator('#watch').waitFor({ state: 'visible', timeout: 5000 });
  await lite.screenshot({ path: dir + '/fallback.jpg', quality: 94 });
  await lite.locator('#watch').click();
  await lite.waitForFunction(() => document.querySelector('video')?.duration === 30, null, { timeout: 30000 });
  assert.equal(await lite.evaluate(() => document.querySelector('video')?.videoWidth), 1920);
  await lite.close();
  console.log(
    'WebGPU passed: playback, scrub, chapters, overlays, split drag, keyboard, mouse, standard gamepad emulation, tap, pinch, resize.',
    first.width,
    first.height
  );
} finally {
  await browser.close();
}
