// Summaries are derived only from complete, unrounded frame readbacks.
import { mkdir, writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { LENGTH, chapter, chapterTimes } from '../src/tour.ts';

export async function report(dir, source, samples) {
  const { rate, width, height } = source;
  assert.equal(samples.length, LENGTH * rate);
  samples.forEach((row, i) => {
    assert.ok(Math.abs(row.t - i / rate) < 1e-6, 'Unexpected timestamp at ' + i);
    assert.equal(row.slots, row.clusters * 64);
    assert.ok(row.shore + row.hull <= row.slots && row.rock <= row.shore);
    if (i) assert.equal(row.frame, samples[i - 1].frame + 1);
  });
  function stats(group) {
    const peak = (key) => Math.max(...group.map((s) => s[key]));
    const trough = (key) => Math.min(...group.map((s) => s[key]));
    return {
      n: group.length,
      coastMax: peak('shore'),
      peakAt: group.find((s) => s.shore === peak('shore')).t,
      minRock: trough('rock'),
      maxRock: peak('rock'),
      maxHull: peak('hull'),
      maxSlots: peak('slots'),
      maxUsed: Math.max(...group.map((s) => s.shore + s.hull)),
      clipped: group.filter((s) => s.clipped).length,
    };
  }
  const summary = {
    ...source,
    overview: stats(samples),
    chapters: chapterTimes.map((from, i) => ({ from, ...stats(samples.filter((s) => chapter(s.t) === i)) })),
  };
  const keys = Object.keys(samples[0]);
  await mkdir(dir, { recursive: true });
  await writeFile(
    dir + '/frames.csv',
    [keys.join(','), ...samples.map((s) => keys.map((k) => s[k]).join(','))].join('\n') + '\n'
  );
  await writeFile(dir + '/summary.json', JSON.stringify(summary, null, 2) + '\n');
  console.log(width + 'x' + height, JSON.stringify(summary.overview));
  assert.equal(summary.overview.clipped, 0);
  assert.ok(summary.chapters[4].maxRock > summary.chapters[3].minRock * 1.5);
  return summary;
}
