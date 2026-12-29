// In the virtual pool the first cluster of a pack is the last one of the resident range.
// Store one byte for each cluster. Runtime counters can now exclude the padding of a draw.
import { readFileSync, writeFileSync } from 'node:fs';
import { createPacked, readStep } from '@threert/three/virtual';
import { ROCKS } from '../src/config.ts';
for (const name of [...ROCKS, 'boat']) {
  const path = 'web/assets/' + name;
  const record = JSON.parse(readFileSync(path + '.json')).meshes[0];
  const p = createPacked(record, record.steps.length, readFileSync(path + '.bin'));
  record.steps.forEach((_, i) => readStep(record, i, p));
  writeFileSync(path + '.used', p.used);
}
