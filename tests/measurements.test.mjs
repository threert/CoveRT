import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { chapter, LENGTH, chapterTimes } from '../src/tour.ts';

const read = (file) => readFileSync(file, 'utf8');
const layout = JSON.parse(read('web/assets/coast.json'));
const rowsFor = (label) => {
  const [keys, ...body] = read('web/data/' + label + '.csv')
    .trim()
    .split(/\r?\n/);
  const names = keys.split(',');
  return body.map((row) =>
    Object.fromEntries(
      row.split(',').map((cell, i) => [names[i], names[i] === 'clipped' ? JSON.parse(cell) : Number(cell)])
    )
  );
};
for (const label of ['native', 'web'])
  test(label + ' tour links every recorded frame to a consistent chapter and count', () => {
    const rows = rowsFor(label);
    const doc = JSON.parse(read('docs/measurements/' + label + '.json'));
    assert.equal(doc.rate, 30);
    assert.equal(doc.width, 1920);
    assert.equal(doc.height, 1080);
    assert.equal(
      doc.source,
      layout.parts.reduce((sum, r) => sum + r.sourceTriangles * r.count, 0)
    );
    assert.equal(
      doc.instances,
      layout.parts.reduce((sum, r) => sum + r.count, 0)
    );
    assert.equal(rows.length, doc.rate * LENGTH);
    for (const [i, row] of rows.entries()) {
      assert.equal(row.frame, rows[0].frame + i);
      assert.ok(Math.abs(row.t - i / doc.rate) < 1e-6);
      assert.equal(row.slots, 64 * row.clusters);
      assert.equal(row.clipped, false);
      assert.ok(row.shore >= row.rock && row.rock >= 0);
      assert.ok(row.hull >= 0 && row.hull + row.shore <= row.slots);
    }
    const check = (numbers, samples) => {
      assert.equal(numbers.n, samples.length);
      assert.equal(numbers.clipped, 0);
      assert.equal(numbers.coastMax, Math.max(...samples.map((s) => s.shore)));
      assert.equal(numbers.peakAt, samples.find((s) => s.shore === numbers.coastMax).t);
      assert.equal(numbers.maxSlots, Math.max(...samples.map((s) => s.slots)));
      assert.equal(numbers.maxUsed, Math.max(...samples.map((s) => s.shore + s.hull)));
      assert.equal(numbers.maxRock, Math.max(...samples.map((s) => s.rock)));
      assert.equal(numbers.minRock, Math.min(...samples.map((s) => s.rock)));
      assert.equal(numbers.maxHull, Math.max(...samples.map((s) => s.hull)));
    };
    check(doc.overview, rows);
    assert.equal(doc.chapters.length, chapterTimes.length);
    for (const [i, cut] of doc.chapters.entries()) {
      assert.equal(cut.from, chapterTimes[i]);
      check(
        cut,
        rows.filter((r) => chapter(r.t) === i)
      );
    }
  });
