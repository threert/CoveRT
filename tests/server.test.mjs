import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, mkdir, rm, writeFile, symlink } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { staticSite } from '../tools/serve.mjs';

test('site root, byte ranges, media types and invalid requests', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'cove-'));
  const site = join(dir, 'web');
  await mkdir(site);
  await writeFile(join(site, 'index.html'), '<main>CoveRT</main>');
  await writeFile(join(site, 'empty.txt'), '');
  await writeFile(join(site, 'mesh.bin'), '0123456789');
  await writeFile(join(site, 'data.csv'), 'one,two');
  await writeFile(join(site, 'surf.mp3'), 'audio');
  await writeFile(join(site, 'tour.mp4'), 'video');
  await writeFile(join(dir, 'outside.txt'), 'separate');
  const server = await staticSite(site);
  try {
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const base = 'http://127.0.0.1:' + server.address().port;
    const range = (value) => fetch(base + '/mesh.bin', { headers: { Range: 'bytes=' + value } });
    assert.equal(await (await fetch(base)).text(), '<main>CoveRT</main>');
    const partial = await range('3-6');
    assert.equal(partial.status, 206);
    assert.equal(partial.headers.get('Content-Range'), 'bytes 3-6/10');
    assert.equal(await partial.text(), '3456');
    assert.equal(await (await range('6-')).text(), '6789');
    assert.equal(await (await range('-3')).text(), '789');
    assert.equal(await (await range('8-99')).text(), '89');
    for (const value of ['-', '10-', '8-3', '-0', '5-8,9-10', 'x-y']) {
      const invalid = await range(value);
      assert.equal(invalid.status, 416);
      assert.equal(invalid.headers.get('content-range'), 'bytes */10');
    }
    const head = await fetch(base + '/mesh.bin', { method: 'HEAD' });
    assert.equal(head.headers.get('Content-Length'), '10');
    assert.equal(await head.text(), '');
    assert.equal((await fetch(base + '/missing')).status, 404);
    assert.equal((await fetch(base + '/mesh.bin', { method: 'POST' })).status, 405);
    assert.equal((await fetch(base + '/..%2Foutside.txt')).status, 403);
    assert.equal((await fetch(base + '/tour.mp4')).headers.get('content-type'), 'video/mp4');
    assert.equal((await fetch(base + '/data.csv')).headers.get('content-type'), 'text/csv; charset=utf-8');
    assert.equal((await fetch(base + '/surf.mp3')).headers.get('content-type'), 'audio/mpeg');
    assert.equal(await (await fetch(base + '/empty.txt')).text(), '');
    let link = false;
    try {
      await symlink('../outside.txt', join(site, 'test-link'));
      link = true;
    } catch (e) {
      if (e.code !== 'EPERM') throw e;
    }
    if (link) assert.equal((await fetch(base + '/test-link')).status, 403);
  } finally {
    server.closeAllConnections();
    server.close();
    await rm(dir, { recursive: true, force: true });
  }
});
