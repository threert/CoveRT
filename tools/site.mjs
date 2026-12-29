// Static deployment. The root is the browser app. The separate folder is
// the format-1 download for ThreeRT library clients. It needs no server code.
import {execFileSync} from 'node:child_process';
import {readFileSync,writeFileSync,copyFileSync} from 'node:fs';
import {join} from 'node:path';
import assert from 'node:assert/strict';
const m=JSON.parse(readFileSync('threert.json','utf8'));
const directory='out/site', target='package/v'+m.build;
if (m.package) assert.ok(new URL(m.package).pathname.endsWith('/'+target+'/'));
execFileSync(process.execPath,['tools/build.mjs'],{stdio:'inherit'});
execFileSync(process.execPath,['engine/cli/threert.ts','package','--project','.','--out',join(directory,target)],{stdio:'inherit'});
copyFileSync('threert.json',join(directory,'threert.json'));
writeFileSync(join(directory,'.nojekyll'),'');
