// Check the format-1 package independently of the development site. Supply the
// pinned THREE/TSL globals, as the ThreeRT player does, and load the packaged page.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join, resolve, sep } from 'node:path';
import { once } from 'node:events';
import { build } from 'esbuild';
import { nativeThree } from '../engine/android/tools/three-plugin.ts';
import { staticSite } from './serve.mjs';
import { openBrowser, observe } from './browser.mjs';

const root = resolve(process.argv[2] || 'out/package');
const manifest = JSON.parse(await readFile(join(root, 'files.json'), 'utf8'));
assert.equal(manifest.format, 1);
assert.equal(manifest.id, 'app.threert.cove');
assert.equal(manifest.renderer, 'hybrid');
assert.equal(manifest.builtWith.three, '0.188.0');
assert.equal(manifest.hybrid.globalIllumination, false);
assert.equal(manifest.hybrid.aoSamples, 2);
for (const [name, record] of Object.entries(manifest.files)) {
  assert.ok(resolve(root, name).startsWith(root + sep));
  const bytes = await readFile(join(root, name));
  assert.equal(bytes.length, record.bytes);
  assert.equal(createHash('sha256').update(bytes).digest('hex'), record.sha256);
}
const module = await readFile(join(root, manifest.entry), 'utf8');
assert.equal(manifest.modules[manifest.entry].length, module.length);
assert.equal(manifest.modules[manifest.entry].sha256, manifest.files[manifest.entry].sha256);
const html = await readFile(join(root, manifest.html), 'utf8');
// Build the matching player renderer. The package should use it directly.
// A second wrapper can keep tracing after the player turns tracing off.
const globals = await build({
  entryPoints: ['engine/android/runtime/three-hybrid.ts'],
  bundle: true,
  minify: true,
  write: false,
  format: 'iife',
  platform: 'browser',
  target: 'es2020',
  define: { __DEVELOPMENT__: 'false', 'process.env.NODE_ENV': '"production"' },
  plugins: [nativeThree()],
});
const server = await staticSite(root);
const browser = await openBrowser();
try {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = 'http://127.0.0.1:' + server.address().port;
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  const errors = observe(page);
  const resources = new Set();
  page.on('response', (res) => {
    const url = new URL(res.url());
    if (url.origin !== base || !res.ok()) errors.push(res.status() + ' ' + res.url());
    if (url.pathname.startsWith('/assets/')) resources.add(url.pathname);
  });
  // The package reader takes markup as supplied, then the one module named in files.json.
  assert.doesNotMatch(html, /<script\b/i);
  await page.goto(base + '/');
  await page.evaluate((game) => {
    window.__boot = { game, package: game, rayTracing: true };
    window.__threertGpuCanvas = document.getElementById('scene');
  }, manifest);
  await page.addScriptTag({ content: globals.outputFiles[0].text });
  await page.addScriptTag({ url: base + '/' + manifest.entry, type: 'module' });
  await page.waitForFunction(
    () => window.cove?.state.frame > 30 && document.getElementById('load').hasAttribute('hidden'),
    null,
    { timeout: 70000 }
  );
  const renderer = await page.evaluate(() => {
    const r = window.__threeRTRenderer;
    const plain = r?.constructor === window.THREE.WebGPURenderer;
    window.__rayTracingApply(false);
    const disabled = r?.rayTracing?.enabled === false;
    window.__rayTracingApply(true);
    return { plain, disabled, enabled: r?.rayTracing?.enabled };
  });
  assert.deepEqual(renderer, { plain: true, disabled: true, enabled: true });
  await page.locator('#rock').click();
  await page.waitForFunction(() => window.cove.state.sample?.rock > 0 && window.cove.state.mode === 'rock');
  const state = await page.evaluate(() => window.cove.state);
  assert.equal(state.copies, 9301);
  assert.equal(state.total, 3675958927);
  assert.deepEqual(state.ordinary, JSON.parse(await readFile('web/data/meshes.json', 'utf8')));
  assert.ok(resources.has('/assets/places.bin'));
  assert.ok(resources.has('/assets/interface.css'));
  assert.ok(resources.has('/assets/boat.bin'));
  assert.equal(errors.length, 0, errors.join(', '));
  console.log(
    'Package passed',
    Object.keys(manifest.files).length,
    'checksums,',
    resources.size,
    'packaged resources read,',
    state.sample.rock,
    'focus triangles.'
  );
} finally {
  await browser.close();
  server.closeAllConnections();
  server.close();
}
