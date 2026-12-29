// Pin the ThreeRT renderer, CLI, three.js and build tools to one dependency tree.
import { execFileSync } from 'node:child_process';
import { existsSync, realpathSync, symlinkSync } from 'node:fs';
import { resolve } from 'node:path';
const pin = '9cc2e1e557f11083d059034d7d68761e91767712';
const run = (file, args, opts = {}) => execFileSync(file, args, { stdio: 'inherit', ...opts });
if (!existsSync('engine/package.json')) {
  if (existsSync('.git') && existsSync('.gitmodules')) {
    run('git', ['submodule', 'update', '--init', '--depth', '1', 'engine']);
  } else {
    run('git', [
      'clone',
      '--filter=blob:none',
      '--no-checkout',
      'https://github.com/meshy-dev/ThreeRT.git',
      'engine',
    ]);
    run('git', ['-C', 'engine', 'checkout', '--detach', pin]);
  }
}
if (existsSync('engine/.git')) {
  const rev = execFileSync('git', ['-C', 'engine', 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  if (rev !== pin) throw Error('Unexpected engine checkout. Expected ' + pin + ' but found ' + rev);
}
if (!existsSync('engine/package-lock.json')) throw Error('Missing ThreeRT package lock');
if (process.env.npm_execpath) run(process.execPath, [process.env.npm_execpath, 'ci'], { cwd: 'engine' });
else run('npm', ['ci'], { cwd: 'engine', shell: true });
if (!existsSync('node_modules')) symlinkSync('engine/node_modules', 'node_modules', 'junction');
if (realpathSync('node_modules') !== realpathSync(resolve('engine/node_modules')))
  throw Error('The root node_modules must resolve to engine/node_modules so both entries use the same three.js.');
console.log('ThreeRT ready', pin);
