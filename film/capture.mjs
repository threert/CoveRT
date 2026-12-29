// Native capture. A query string and the full camera/sea schedule are passed
// to the normal application. No edits to minified names or engine files.
import assert from 'node:assert/strict';
import {execFileSync,spawn} from 'node:child_process';
import {readFileSync,writeFileSync,openSync,closeSync,mkdirSync,readdirSync,existsSync,unlinkSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {once} from 'node:events';
import {waitGpuLock} from '../engine/tools/lib/bench.ts';
import {rolls,collect,visible} from './plan.mjs';
import {filmFrame} from '../src/cut.ts';
const base=resolve('out/play'),dir=resolve(process.env.RESULTS || 'out/film-native');
const collectOnly=process.argv.includes('--collect');
if(!collectOnly&&!process.argv.includes('--no-build'))execFileSync(process.execPath,['tools/native.mjs'],{stdio:'inherit'});
if(!collectOnly)await waitGpuLock('CoveRT native film');
const player=join(base,process.platform==='win32'?'threert-hybrid.exe':'threert-hybrid');
const results={};
let ordinary;
for (const [run,shots] of Object.entries(rolls)) {
  const folder=join(dir,run),log=join(folder,'capture.log');
  if(!collectOnly){
    mkdirSync(folder,{recursive:true});
    if(readdirSync(folder).length)throw Error('Pick an empty RESULTS directory to keep previous renders.');
    const script=join(base,'film-'+process.pid+'.js');
    const opts='?sequence=60&warm=60&high&measure&ui=clean&t=0';
    writeFileSync(script,'globalThis.coveQuery='+JSON.stringify(opts)+';\nglobalThis.coveFrames='+JSON.stringify(shots)+';\n'+readFileSync(join(base,'sample.js'),'utf8'));
    const fd=openSync(log,'w');
    try {
      console.log(run,shots.length,'frames, writing',folder);
      const child=spawn(player,['--size','1920x1080','--frames',String(shots.length),'--timeout','3600','--sequence',folder,'--script',script],{cwd:base,stdio:['ignore',fd,fd]});
      const [status,signal]=await once(child,'close');
      assert.equal(status,0,signal??'native capture');
    }finally{closeSync(fd);unlinkSync(script)}
  }
  const raw=readFileSync(log,'utf8');
  assert.doesNotMatch(raw,/\[error\]|uncaptured|validation error|device lost/i);
  const parse=prefix=>raw.split(/\r?\n/).filter(l=>l.startsWith(prefix)).map(l=>JSON.parse(l.slice(prefix.length)));
  const entry=parse('[log] entry ')[0];
  if (!entry?.active && !process.argv.includes('--allow-raster'))throw Error('No hardware RT. Pass --allow-raster to record a separate raster result.');
  if(entry?.active){assert.equal(entry.renderWidth,1920);assert.equal(entry.renderHeight,1080)}
  ordinary=parse('[log] [meshes] ')[0].triangles;
  assert.equal(ordinary,384868);
  const rows=results[run]=[];
  for(const r of parse('[log] [frame] '))rows[r.frame-1]=r;
}
const csv=collect(results,ordinary);
const frames=visible.map(({run,frame},index)=>{
  const file=run+'/'+String(frame).padStart(5,'0')+'.png';
  assert.ok(existsSync(join(dir,file)),file);
  const {rock,hull,shore}=results[run][frame];
  return {file,index,dst:index/60,t:filmFrame(index).t,rock,hull,shore,main:shore+hull+ordinary};
});
const coast=JSON.parse(readFileSync('web/assets/coast.json','utf8'));
const meta={draft:false,fps:60,original:coast.parts.reduce((s,p)=>s+p.count*p.sourceTriangles,0),
  instances:coast.parts.reduce((s,p)=>s+p.count,0),hero:coast.parts[0].sourceTriangles,
  peak:Math.max(...frames.map(f=>f.main)),peakCoast:Math.max(...frames.map(f=>f.shore)),frames};
writeFileSync(join(dir,'film-native.csv'),csv);
writeFileSync(join(dir,'verified.json'),JSON.stringify(meta,null,2)+'\n');
console.log('Main view peak',meta.peak,'triangles over',frames.length,'frames.');
