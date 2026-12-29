// Native sequence images contain the ThreeRT canvas. Lay the very same HTML HUD
// over them, with the readback for each frame. Refuse incomplete captures.
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir, readFile } from 'node:fs/promises';
import { once } from 'node:events';
import { dirname, join, resolve } from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import sharp from 'sharp';
import { build } from 'esbuild';
import { LENGTH } from '../src/tour.ts';
import { openBrowser, observe } from './browser.mjs';
import { report } from './report.mjs';

const flags = process.argv.slice(2);
const option = (key, def) => flags.find((x) => x.startsWith('--' + key + '='))?.slice(key.length + 3) ?? def;
const source = option('frames', 'out/film'),
  rate = +option('fps', 30),
  warm = +option('warm', 48);
const frame = (i) => join(source, String(warm + i).padStart(5, '0') + '.png');
const dest = resolve(option('dest', 'out/CoveRT-1080p.mp4')),
  test = +option('preview', 0);
const length = test || LENGTH * rate;
const log = await readFile(option('log', join(source, 'capture.log')), 'utf8');
const rows = new Map();
let rendering;
for (const line of log.split('\n')) {
  if (line.includes('[frame] {')) {
    const row = JSON.parse(line.slice(line.indexOf('[frame] ') + 8));
    rows.set(row.frame, row);
  } else if (line.includes('entry {') && !rendering)
    rendering = JSON.parse(line.slice(line.indexOf('entry ') + 6));
}
const samples = [];
for (let i = 0; i < length; i++) {
  const row = rows.get(i + warm + 1);
  assert.ok(row, 'Missing queue readback for ' + frame(i));
  assert.ok(Math.abs(row.t - i / rate) < 0.000001, 'Time mismatch at ' + frame(i));
  assert.equal(row.clipped, false, 'Queue full at ' + frame(i));
  assert.ok(existsSync(frame(i)), 'Missing ' + frame(i));
  samples.push(row);
}
const { width, height } = await sharp(frame(0)).metadata();
const layout = JSON.parse(await readFile('web/assets/coast.json'));
const counts = {
  total: layout.parts.reduce((k, p) => k + p.count * p.sourceTriangles, 0),
  copies: layout.parts.reduce((k, p) => k + p.count, 0),
  original: layout.parts[0].sourceTriangles,
};
if (!test)
  await report(
    join(source, 'profile'),
    {
      width,
      height,
      rate,
      source: counts.total,
      instances: counts.copies,
      path: rendering?.active ? 'ThreeRT Hybrid' : 'ThreeRT WebGPU',
      renderWidth: rendering?.renderWidth,
      renderHeight: rendering?.renderHeight,
    },
    samples
  );
if (flags.includes('--only-stats')) process.exit(0);
const [html, css, svg] = await Promise.all(
  ['web/page.html', 'web/assets/interface.css', 'web/assets/cove.svg'].map((f) => readFile(f, 'utf8'))
);
const script = await build({
  stdin: {
    contents: `
    import * as T from 'three/webgpu';
    import {pilot} from './src/pilot.ts';
    import {hud} from './src/hud.ts';
    const director=pilot(new T.PerspectiveCamera(),document.querySelector('#scene'),new URLSearchParams('ui=film&capture'));
    const overlay=hud(director);
    document.querySelector('#scene').hidden=true;
    document.querySelector('#load').hidden=true;
    const id=x=>document.getElementById(x);
    window.setOverlay=(sample)=>{
      director.seek(sample.t);
      overlay.render({sample,frame:sample.frame,...window.counts});
      // Only these fields are visible in film mode. Reuse an identical overlay
      // while a caption holds, but never duplicate a scene image.
      return ['number','caption','credit','signature','divider'].map(n=>{
        const item=id(n);return item.hidden?'':item.outerHTML;
      }).join('|')+'|'+id('hud').dataset.shade;
    };
  `,
    loader: 'ts',
    resolveDir: resolve('.'),
  },
  bundle: true,
  format: 'iife',
  write: false,
  minify: true,
  target: 'es2022',
});
const markup = html
  .replace(/<script\b[^>]*><\/script>/g, '')
  .replace(/<link[^>]+>/g, '')
  .replaceAll('assets/cove.svg', 'data:image/svg+xml;base64,' + Buffer.from(svg).toString('base64'))
  .replace(
    '</head>',
    '<style>' +
      css +
      ' html,body{background:transparent!important}*{transition:none!important;animation:none!important}</style></head>'
  );
const browser = await openBrowser();
await mkdir(dirname(dest), { recursive: true });
let encoder;
try {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
  const errors = observe(page);
  await page.setContent(markup);
  await page.evaluate((c) => (window.counts = c), counts);
  await page.addScriptTag({ content: script.outputFiles[0].text });
  await page.evaluate(() => document.fonts.ready);
  const track = option('audio', 'web/assets/surf.mp3');
  const credit =
    'Independent scene in Three.js and ThreeRT. Boat adapted from Old Fishing Boat by Moshe Caine, https://sketchfab.com/3d-models/old-fishing-boat-metascan-photogrammetry-5038686b3c074ebba576b85f0bb48970 (https://creativecommons.org/licenses/by/4.0/). Recoloured, rigged, repaired and animated. Rocks and skies from Poly Haven, CC0.';
  encoder = spawn(
    'ffmpeg',
    [
      '-nostdin',
      '-v',
      'warning',
      '-y',
      '-f',
      'rawvideo',
      '-s',
      width + 'x' + height,
      '-pix_fmt',
      'rgb24',
      '-r',
      String(rate),
      '-i',
      'pipe:0',
      '-i',
      track,
      '-map',
      '0:v:0',
      '-map',
      '1:a:0',
      '-t',
      String(length / rate),
      '-vf',
      'scale=out_color_matrix=bt709:flags=accurate_rnd+full_chroma_int,format=yuv420p',
      '-c:v',
      'libx264',
      '-preset',
      'medium',
      '-crf',
      option('crf', '16'),
      '-threads',
      '6',
      '-colorspace',
      'bt709',
      '-color_primaries',
      'bt709',
      '-color_trc',
      'bt709',
      '-c:a',
      'aac',
      '-ar',
      '48000',
      '-b:a',
      '192k',
      '-movflags',
      '+faststart',
      '-metadata',
      'title=CoveRT',
      '-metadata',
      'comment=' + credit,
      dest,
    ],
    { stdio: ['pipe', 'ignore', 'inherit'] }
  );
  const closed = once(encoder, 'close');
  let stamp, mask;
  for (let i = 0; i < length; i++) {
    const image = sharp(frame(i)),
      row = samples[i];
    const key = await page.evaluate((s) => window.setOverlay(s), row);
    if (key !== stamp) {
      stamp = key;
      mask = await page.screenshot({ type: 'png', omitBackground: true, animations: 'disabled', timeout: 30000 });
    }
    const rgb = await image
      .composite([{ input: mask }])
      .removeAlpha()
      .raw()
      .toBuffer();
    assert.equal(rgb.length, width * height * 3);
    if (!encoder.stdin.write(rgb)) await once(encoder.stdin, 'drain');
    if (i % 90 === 0 || i === length - 1) console.log(i + 1, '/', length, 'time', row.t.toFixed(3), 's');
  }
  encoder.stdin.end();
  const [code] = await closed;
  assert.equal(code, 0);
  assert.deepEqual(errors, []);
  const info = JSON.parse(
    execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-of', 'json', dest], { encoding: 'utf8' })
  );
  const video = info.streams.find((s) => s.codec_type === 'video'),
    audio = info.streams.find((s) => s.codec_type === 'audio');
  assert.equal(+video.nb_frames, length);
  assert.equal(video.width, width);
  assert.equal(video.height, height);
  assert.ok(Math.abs(+video.duration - length / rate) < 0.002);
  assert.ok(Math.abs(+audio.duration - length / rate) < 0.04);
  console.log('Verified', dest, width, height, video.duration, video.nb_frames, audio.codec_name);
} finally {
  if (encoder?.exitCode === null) encoder.kill();
  await browser.close();
}
