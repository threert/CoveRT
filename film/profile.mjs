// Render the actual edit through the browser with a readback barrier after
// every submission. The source film and its measurements are never loaded.
import assert from 'node:assert/strict';
import { mkdir,writeFile } from 'node:fs/promises';
import { openBrowser,observe,openScene } from '../tools/browser.mjs';
import { rolls,collect } from './plan.mjs';

const directory = process.env.RESULTS || 'out/film-web';
const browser = await openBrowser(), samples = {};
let ordinary;
try {
  await mkdir(directory,{recursive:true});
  for (const [run,steps] of Object.entries(rolls)) {
    const page=await browser.newPage({viewport:{width:1920,height:1080},deviceScaleFactor:1});
    const errors=observe(page),reference=[];
    page.on('console', msg=>{if(msg.text().includes('pixel check passed'))console.log(msg.text())});
    page.on('request', req=>{if (/\.(csv|mp4)(\?|$)/.test(req.url())) reference.push(req.url())});
    await openScene(page,'?capture&t=0&ui=clean&high&probe');
    const state=await page.evaluate(()=>window.cove.state);
    assert.equal(state.width,1920); assert.equal(state.height,1080);
    assert.equal(state.probe,true); assert.equal(state.meshlet,true);
    assert.equal(state.total,3675958927); assert.equal(state.copies,9301);
    assert.equal(state.ordinary.triangles,384868);
    ordinary=state.ordinary.triangles;
    const rows=samples[run]=[];
    for (let begin=0;begin<steps.length;begin+=60) {
      const batch=await page.evaluate(async (steps)=>{
        const rows=[];
        for(const shot of steps){
          const s=await window.cove.step(shot.t,1,shot);
          if(!s.meshlet||s.frame!==s.sample?.frame||s.seaTime!==shot.sea||s.t!==shot.t)
            throw Error('Missing GPU sample or wrong clock at '+s.frame);
          rows.push({...s.sample,t:s.t});
        }
        return rows;
      },steps.slice(begin,begin+60));
      rows.push(...batch);
      if(begin%300===0||rows.length===steps.length)console.log(run,rows.length,'/',steps.length);
    }
    assert.deepEqual(reference,[]);
    assert.deepEqual(errors,[]);
    await page.close();
    await writeFile(directory+'/'+run+'.json',JSON.stringify(rows)+'\n');
  }
  const csv=collect(samples,ordinary);
  await writeFile(directory+'/film-web.csv',csv);
  console.log('Verified meshlet draw and 1,620 main-view frames. Peak', Math.max(...csv.trim().split('\n').slice(1).map(r=>+r.split(',').at(-1))));
} finally { await browser.close(); }
