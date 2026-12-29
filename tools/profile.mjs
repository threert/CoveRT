// Sample every frame of the tour at fixed timestamps. Each render and each
// readback must complete before the next, so this measures geometry, not FPS.
import { writeFile } from 'node:fs/promises';
import { report } from './report.mjs';
import assert from 'node:assert/strict';
import { LENGTH } from '../src/tour.ts';
import { openBrowser, observe, openScene } from './browser.mjs';
const width = +(process.env.W || 1920),
  height = +(process.env.H || 1080),
  rate = +(process.env.RATE || 30);
const dir = process.env.RESULTS || 'out/profile';

const browser = await openBrowser();
try {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 }),
    errors = observe(page);
  await openScene(page, '?capture&t=0&ui=film');
  const row = await page.evaluate(() => window.cove.step(0, 15));
  assert.equal(row.width, width);
  assert.equal(row.height, height);
  const samples = [];
  for (let i = 0; i < LENGTH; i++) {
    const batch = await page.evaluate(
      async ({ i, rate }) => {
        const a = [];
        for (let j = 0; j < rate; j++) {
          const t = i + j / rate,
            s = await window.cove.step(t);
          if (s.sample?.frame !== s.frame) throw Error('Missing GPU counters at frame ' + s.frame);
          a.push({ t, ...s.sample });
        }
        return a;
      },
      { i, rate }
    );
    samples.push(...batch);
    if (i % 5 === 0 || i === LENGTH - 1)
      console.log(i + 1, 's', samples.length, 'samples, peak shore', Math.max(...samples.map((s) => s.shore)));
  }
  assert.deepEqual(errors, []);
  await report(
    dir,
    { width, height, rate, source: row.total, instances: row.copies, path: 'ThreeRT WebGPU' },
    samples
  );
  await writeFile(dir + '/meshes.json', JSON.stringify(row.ordinary, null, 2) + '\n');
} finally {
  await browser.close();
}
