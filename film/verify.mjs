// Check the shipped evidence independently from the renderer. This will not
// measure a new run. Use profile:film or record:film for fresh GPU readbacks.
import assert from 'node:assert/strict';
import { readFileSync,existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { columns,rolls,visible } from './plan.mjs';
import { filmFrame,FILM_FRAMES,FILM_RATE } from '../src/cut.ts';
const json=file=>JSON.parse(readFileSync(file,'utf8'));
const ref=json('film/reference.json');
const coast=json('web/assets/coast.json'),meshes=json('web/data/meshes.json');
const source=coast.parts.reduce((sum,p)=>sum+p.count*p.sourceTriangles,0);
const instances=coast.parts.reduce((sum,p)=>sum+p.count,0);
const ordinary=meshes.meshes.reduce((sum,p)=>sum+p.triangles,0);
assert.equal(source,ref.sourceTriangles);assert.equal(instances,ref.instances);
assert.equal(ordinary,meshes.triangles);
const sha=createHash('sha256').update(readFileSync('web/tour.mp4')).digest('hex');
assert.equal(sha,ref.sha256);
console.log('Source triangles',source,'instances',instances,'other mesh triangles',ordinary,'film SHA-256',sha);
const paths=['web/data/film-native.csv','web/data/film-web.csv',...process.argv.slice(2)];
for (const name of paths) {
  if(!existsSync(name)&&name===paths[1])continue;
  const [head,...records]=readFileSync(name,'utf8').trim().split(/\r?\n/);
  assert.equal(head,columns);assert.equal(records.length,FILM_FRAMES);
  const mainCounts=records.map((line,i)=>{
    const [index,at,t,sea,rock,hull,shore,clusters,slots,regular,main]=line.split(',').map(Number);
    const shot=filmFrame(i), {run,frame}=visible[i];
    assert.deepEqual(rolls[run][frame].pose,shot.pose);
    assert.equal(index,i);assert(Math.abs(at-i/FILM_RATE)<1e-8);
    assert(Math.abs(t-shot.t)<1e-7&&Math.abs(sea-shot.sea)<1e-7);
    for (const x of [rock,hull,shore,clusters,slots,regular,main]) assert(Number.isInteger(x)&&x>=0);
    assert(rock<=shore&&shore+hull<=slots);assert.equal(slots,clusters*64);
    assert.equal(regular,ordinary); assert.equal(main,shore+hull+ordinary);
    return main;
  });
  const peak=Math.max(...mainCounts),i=mainCounts.indexOf(peak);
  if (name===paths[0]) {assert.equal(peak,ref.peakMainViewTriangles);assert.equal(i/FILM_RATE,ref.peakAt)}
  console.log(name,records.length,'rows, main view peak',peak,'at frame',i,'time',i/FILM_RATE);
}
