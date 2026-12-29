// Recreate the inputs of the offline bakers. The interactive project never fetches
// from a third party. Refer to web/assets/CREDITS.txt before redistributing a bake.
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile, rename, rm } from 'node:fs/promises';
import { resolve, sep, dirname } from 'node:path';
const files = JSON.parse(await readFile(new URL('./sources.lock.json', import.meta.url), 'utf8'));
const base = resolve(process.env.SOURCE_DIR || 'out/source');
const digest = (b) => createHash('sha256').update(b).digest('hex');
const count = files.length;
let current = 0,
  downloaded = 0;
async function prepare(item) {
  const location = resolve(base, item.path);
  if (!location.startsWith(base + sep) || new URL(item.url).protocol !== 'https:') throw Error(item.path);
  const valid = (data) => data.length === item.size && digest(data) === item.sha256;
  const existing = await readFile(location).catch((e) => {
    if (e.code !== 'ENOENT') throw e;
  });
  if (existing) {
    if (valid(existing)) return;
    throw Error('Existing input differs from the pinned file. Move it aside before fetching ' + item.path);
  }
  if (process.argv.includes('--check')) throw Error('Missing ' + item.path);
  const partial = location + '.partial';
  await mkdir(dirname(location), { recursive: true });
  for (let attempt = 1; ; attempt++) {
    try {
      const r = await fetch(item.url, {
        headers: { 'User-Agent': 'CoveRT/1.0 (ThreeRT offline asset preparation)' },
        signal: AbortSignal.timeout(180_000),
      });
      if (!r.ok) throw Error('HTTP ' + r.status + ' for ' + item.path);
      const body = Buffer.from(await r.arrayBuffer());
      if (!valid(body)) throw Error('Size or SHA-256 mismatch for ' + item.path);
      await writeFile(partial, body);
      await rename(partial, location);
      downloaded++;
      console.info('Verified', item.path);
      return;
    } catch (e) {
      await rm(partial, { force: true });
      if (attempt >= 3) throw e;
      await new Promise((done) => setTimeout(done, attempt * 1300));
    }
  }
}
await Promise.all(
  Array.from({ length: 3 }, async () => {
    while (current < count) await prepare(files[current++]);
  })
);
console.log('Verified ' + count + ' inputs, ' + downloaded + ' downloaded.');
