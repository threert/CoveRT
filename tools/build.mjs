// Generate one ThreeRT web bundle. Add the film and inspection UI only to
// the static site. The installable ThreeRT package needs none of these.
import { execFileSync } from 'node:child_process';
import { cp, readFile, writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
const root = 'out/site';
const args = ['engine/cli/threert.ts', 'build', 'web', '--project', '.', '--out', root];
if (!process.argv.includes('--debug')) args.push('--release');
execFileSync(process.execPath, args, { stdio: 'inherit' });
const file = root + '/index.html';
const page = await readFile(file, 'utf8');
assert.equal(page.match(/<script\b/g)?.length, 1);
assert.ok(page.includes('src="game.js"'));
assert.ok(page.includes('<!-- measurement viewer -->'));
for (const name of ['tour.mp4', 'data', 'report.html', 'report.js'])
  await cp('web/' + name, root + '/' + name, { recursive: true });
await cp('docs/cover.jpg', root + '/cover.jpg');
const styles = [
  '#load {background:linear-gradient(#00121e88,#03111add),url(cover.jpg) center/cover}',
  '#load a {text-shadow:0 2px 6px #030b10}',
  '#access {display:flex;flex-wrap:wrap;justify-content:center;gap:12px 23px;margin-top:26px;font-size:14px}',
  '#access a, .film-nav a {color:#f7f4ed;text-decoration:none}',
  '#access a:hover, .film-nav a:hover {color:#ffcb91;text-decoration:underline}',
  '.film-nav {display:flex;gap:20px;margin-left:24px;margin-right:auto;font-size:14px;font-weight:560}',
  '@media(max-width:1050px),(max-height:530px){.film-nav{display:none}}',
].join('\n');
const repo = '<a href="https://github.com/threert/CoveRT">Source</a>';
const report = '<a href="report.html" data-report>Frame data</a>';
const native = '<a href="threert://github.com/threert/CoveRT">Open in ThreeRT</a>';
const assets = '<div id="access">' + report + native + repo + '</div>';
const meta = '<meta name="description" content="Explore 9,301 rock instances in a live Three.js scene. Compare the WebGPU and native GPU counts frame by frame.">';
await writeFile(file,page
  .replace('</head>',meta+'<style>'+styles+'</style></head>')
  .replace('<div id="bar">','<div class="film-nav">'+report+native+'</div><div id="bar">')
  .replace('Watch the 30-second film</a>', 'Watch the 30-second film</a>'+assets)
  .replace('<!-- measurement viewer -->','<a id="report" data-report href="report.html">Compare film frames →</a> · '+native+' · '+repo));
