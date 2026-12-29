// Read-only inspection of a separate, complete RaySynapse clone. This records
// search scope and positive results. Absence of a string is not proof by itself.
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { readFile } from 'node:fs/promises';

const location = process.argv[2];
if (!location) throw Error('Pass the path to a separate clone of georgevibing/raysynapse');
const git = (...args) =>
  execFileSync('git', ['-C', resolve(location), ...args], {
    encoding: 'utf8',
    maxBuffer: 128 * 1024 * 1024,
  }).trim();
const lines = (s) => s.split('\n').filter(Boolean);
const at = process.argv[3] || 'origin/main';
const revision = git('rev-parse', '--verify', at + '^{commit}');
const post = git('rev-list', '--first-parent', '-1', '--before=2026-12-28T14:18:41Z', revision);
const heads = lines(git('for-each-ref', '--format=%(refname)', 'refs/remotes/origin')).filter(
  (x) => !x.endsWith('/HEAD')
);
const tags = lines(git('for-each-ref', '--format=%(refname)', 'refs/tags'));
const tips = Object.fromEntries(
  lines(git('for-each-ref', '--format=%(refname) %(objectname)', 'refs/remotes/origin', 'refs/tags'))
    .map((s) => s.split(' '))
    .filter(([ref]) => !ref.endsWith('/HEAD'))
);
const paths = lines(git('ls-tree', '-r', '--name-only', revision));
const history = [...new Set(lines(git('log', '--all', '--name-only', '--format=')))].sort();
const identify =
  /\bcove\b|\bcliff\b|fish(ing)?[-_ ]?boat|boat\.(gltf|glb)|boulder_01|coastal_cliff_02|coast_rocks_05|coast_land_rocks_03|moshe.?caine|5038686b3c074ebba576b85f0bb48970/i;
const pattern =
  '66,122|66122 triangles|3,675,958,927|3675958927|9,301 placements|[Mm]oshe [Cc]aine|\\b[Cc]ove\\b|5038686b3c074ebba576b85f0bb48970';
const revisions = lines(git('log', '--all', '-G', pattern, '--format=%h %s', '--name-only'));
const references = lines(git('grep', '-IlE', pattern, ...heads, ...tags, '--')).map((x) =>
  x.slice(x.indexOf(':') + 1)
);
const rock = await readFile(new URL('sources.lock.json', import.meta.url), 'utf8');
const digest = JSON.parse(rock).find((x) => x.path === 'boulder_01.bin').sha256;
const matching = lines(git('grep', '-Il', digest, revision, '--')).map((x) => x.slice(x.indexOf(':') + 1));
const missing = lines(git('rev-list', '--all', '--objects', '--missing=print')).filter((row) =>
  row.startsWith('?')
);
console.log(
  JSON.stringify(
    {
      repository: 'https://github.com/georgevibing/raysynapse',
      revision,
      firstParentAtPost: post,
      branches: heads.length,
      tags: tags.length,
      tips,
      commits: Number(git('rev-list', '--count', '--all')),
      shallow: git('rev-parse', '--is-shallow-repository') === 'true',
      missingObjects: missing.length,
      files: paths.length,
      pathsEver: history.length,
      namedCandidates: history.filter((x) => identify.test(x)),
      examples: lines(git('ls-tree', '--name-only', revision + ':examples')),
      clusterCode: paths.filter(
        (x) => x.includes('cluster') && /^(examples\/kit-check|engine\/(device|assets))/.test(x)
      ),
      pattern,
      patternAtTips: [...new Set(references)].sort(),
      historyWithPattern: revisions,
      matchingBoulderInput: { sha256: digest, files: matching },
    },
    null,
    2
  )
);
