import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cuts, filmFrame, FILM_FRAMES, FILM_RATE } from '../src/cut.ts';
import { columns, collect, rolls, visible } from '../film/plan.mjs';

test('the two capture passes cover each film time exactly once after warm-up', () => {
  assert.equal(visible.length, FILM_FRAMES);
  assert.equal(FILM_FRAMES, FILM_RATE * 27);
  const frames = new Set();
  for (const [index, { run, frame }] of visible.entries()) {
    const sample = rolls[run][frame];
    const time = filmFrame(index);
    assert.equal(run, index >= 180 && index < 630 ? 'boat' : 'main');
    assert.equal(sample.t, time.t);
    assert.equal(sample.sea, time.sea);
    assert.deepEqual(sample.pose, time.pose);
    assert.equal(time.index, index);
    frames.add(run + '/' + frame);
  }
  assert.equal(frames.size, FILM_FRAMES);
  for (const [at, camera, water] of cuts.slice(0, -1)) {
    const sample = filmFrame(at * FILM_RATE);
    assert.equal(sample.t, camera);
    assert.equal(sample.sea, water);
  }
  assert.deepEqual(filmFrame(-1), filmFrame(0));
  assert.deepEqual(filmFrame(1800), filmFrame(1619));
});

test('the boat camera and water keep moving through the cluster reveal', () => {
  const at = (i) => {
    const { pose, sea } = filmFrame(i);
    return [...pose.eye, ...pose.aim, pose.fov, sea];
  };
  const a = at(359), b = at(360), c = at(361);
  const velocity = (x, y) => x.map((v, i) => v - y[i]);
  const before = velocity(b, a), after = velocity(c, b);
  assert.ok(Math.hypot(...before) > 0);
  assert.ok(Math.hypot(...velocity(before, after)) < 0.05 * Math.hypot(...before));
  assert.ok(Math.abs(c.at(-1) - a.at(-1) - 2 * 1.04 / FILM_RATE) < 1e-8);
});

test('every frame has a complete queue sample and both traces use the same camera schedule', () => {
  const regular = JSON.parse(readFileSync('web/data/meshes.json')).triangles;
  for (const path of ['native', 'web']) {
    const text = readFileSync('web/data/film-' + path + '.csv', 'utf8');
    const [head, ...rows] = text.trim().split(/\r?\n/);
    assert.equal(head, columns);
    assert.equal(rows.length, FILM_FRAMES);
    const capture = { main: [], boat: [] };
    for (const [i, line] of rows.entries()) {
      const [index, time, t, sea, rock, hull, shore, clusters, slots, other, total] = line.split(',').map(Number);
      const { run, frame } = visible[i];
      assert.equal(index, i);
      assert.ok(Math.abs(time - i / FILM_RATE) < 1e-7);
      assert.ok(Math.abs(sea - filmFrame(i).sea) < 1e-7);
      assert.equal(regular, other);
      assert.equal(total, regular + hull + shore);
      capture[run][frame] = { t, rock, hull, shore, clusters, slots, clipped: false };
    }
    const replay = collect(capture, regular).trim().split('\n').slice(1);
    for (const [i, line] of replay.entries()) {
      assert.deepEqual(line.split(',').slice(4), rows[i].split(',').slice(4));
    }
    const { run, frame } = visible[360];
    const value = capture[run][frame];
    for (const bad of [undefined, { ...value, clipped: true }, { ...value, t: 0 }, { ...value, slots: 0 }]) {
      capture[run][frame] = bad;
      assert.throws(() => collect(capture, regular), /at 360/);
    }
  }
});
