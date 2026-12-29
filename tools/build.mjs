// Let ThreeRT resolve the manifest and generate one script tag, exactly as for
// an ordinary "threert build web". The recording and report are optional extras.
import { execFileSync } from 'node:child_process';
import { cp, readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
const root = 'out/site';
const args = ['engine/cli/threert.ts', 'build', 'web', '--project', '.', '--out', root];
if (!process.argv.includes('--debug')) args.push('--release');
execFileSync(process.execPath, args, { stdio: 'inherit' });
const file = root + '/index.html',
  page = await readFile(file, 'utf8');
assert.equal(page.match(/<script\b/g)?.length, 1);
assert.ok(page.includes('src="game.js"'));
for (const name of ['tour.mp4', 'data']) await cp('web/' + name, root + '/' + name, { recursive: true });
