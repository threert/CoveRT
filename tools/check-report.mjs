import assert from 'node:assert/strict';
import { readFile, mkdir } from 'node:fs/promises';
import { openBrowser, origin, observe } from './browser.mjs';
import { filmFrame } from '../src/cut.ts';
const browser = await openBrowser();
const remote = !/^https?:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/.test(origin);
const mediaTimeout = remote ? 90000 : 15000;
const rows = await Promise.all(
  ['native', 'web'].map(async (path) =>
    (await readFile('web/data/film-' + path + '.csv', 'utf8'))
      .trim()
      .split('\n')
      .slice(1)
      .map((line) => line.split(',').map(Number))
  )
);
const other = JSON.parse(await readFile('web/data/meshes.json', 'utf8')).triangles;
for (const group of rows) for (const row of group) assert.equal(row[10],row[5]+row[6]+other);
await mkdir('out', { recursive: true });
try {
  const page = await browser.newPage({ viewport: { width: 1366, height: 885 } });
  const errors = observe(page);
  page.on('pageerror',e=>console.error('Page error',e.message));
  const gotoReport = async (t = 0) => {
    await page.goto(origin + '/report.html?t=' + t,{waitUntil:'domcontentloaded',timeout:60000});
    await page.waitForFunction(
      () =>
        !document.querySelector('#transport').hidden && document.querySelector('video').readyState >= 2,
      null,
      { timeout: mediaTimeout }
    );
    assert.ok(await page.locator('#error').isHidden());
  };
  async function check(i, col) {
    await page.waitForFunction(
      (n) => {
        const v = document.querySelector('video');
        return v.readyState >= 2 && v.paused && !v.seeking && document.querySelector('#buffering').hidden && Math.abs(v.currentTime * 60 - n) < 0.25;
      },
      i,
      { timeout: mediaTimeout }
    );
    const num = (n) => n.toLocaleString('en-US');
    assert.equal(await page.locator('#sample').inputValue(), String(i));
    assert.equal(await page.locator('#index').textContent(),num(i));
    for (const [j, id] of ['native', 'web'].entries())
      assert.equal(await page.locator('#' + id).textContent(), i>=1620?'—':num(rows[j][i][col]));
    if(i>=1620){assert.equal(await page.locator('#live').getAttribute('href'),null);return;}
    const link = new URL(await page.locator('#live').getAttribute('href'), origin);
    assert.equal(+link.searchParams.get('frame'),i);
    assert.ok(link.searchParams.has('stats'));
  }
  await gotoReport();
  assert.equal(await page.locator('video').evaluate((v) => v.duration), 30);
  await check(0, 10);
  await page.click('#next');
  await check(1, 10);
  await page.click('#back');
  await check(0, 10);
  await page.click('#mute');
  assert.ok(await page.locator('video').evaluate((v) => v.muted));
  for (const [key, col] of [
    ['shore', 6],
    ['rock', 4],
    ['hull', 5],
    ['slots', 8],
    ['all', 10],
  ]) {
    await page.click('[data-field="' + key + '"]');
    await page.click('#peak');
    const i = rows[0].reduce((best, r, j, a) => (r[col] > a[best][col] ? j : best), 0);
    await check(i, col);
    await page.locator('#sample').press('ArrowLeft');
    await check(i - 1, col);
    await page.click('#webPeak');
    const maxWeb = rows[1].reduce((best,r,index,a)=>r[col]>a[best][col]?index:best,0);
    await check(maxWeb,col);
  }
  await page.click('[data-field="shore"]');
  const rect = await page.locator('#sample').boundingBox();
  const x = (t) => rect.x + 52 + ((rect.width - 67) * t) / 30;
  await page.mouse.move(x(5.1), rect.y + 36);
  await page.mouse.down();
  await page.mouse.move(x(12), rect.y + 40, { steps: 12 });
  await page.mouse.up();
  await check(720, 6);
  await page.click('#run');
  await page.waitForFunction(() => Number(document.querySelector('#sample').value) >= 730);
  await page.evaluate(() => document.querySelector('video').pause());
  await gotoReport(27.1);
  await check(1626,10);
  await gotoReport(6.15);
  await check(369,10);
  await page.screenshot({ path: 'out/report-desktop.png', fullPage: true });
  for (const width of [960, 781, 640, 390, 320]) {
    await page.setViewportSize({ width, height: 850 });
    await page.waitForFunction(() => document.body.scrollWidth <= innerWidth, null, { timeout: 1000 });
    if (width === 390) await page.screenshot({ path: 'out/report-mobile.png', fullPage: true });
  }
  await page.click('#peak');
  await check(1084, 10);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.click('#live');
  await page.waitForFunction(
    () => window.cove?.state?.frame > 15 && document.querySelector('#load').hidden,
    null,
    { timeout: Math.max(60000, mediaTimeout) }
  );
  const state = await page.evaluate(() => ({
    paused: window.cove.state.paused,
    t: window.cove.state.t,
    stats: !document.querySelector('#stats').hidden,
  }));
  assert.deepEqual(state, { paused: true, t: filmFrame(1084).t, stats: true });
  await page.keyboard.press('Shift+Slash');
  await page.click('#report');
  await page.waitForFunction(()=>document.querySelector('#native')?.textContent!=='—' && document.querySelector('video')?.readyState>=2, null,{timeout:mediaTimeout});
  await check(1084, 10);
  assert.deepEqual(errors, []);
  console.log(
    'Report verified. Both CSV traces, playback, peak, keyboard, pointer, layouts and live-scene round trip.'
  );
} finally {
  await browser.close();
}
