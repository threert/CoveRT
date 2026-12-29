// Preserve the two real capture runs and their preroll. The replacement
// boat pass keeps the camera continuous through the cluster reveal.
import { cuts, filmFrame, boatLens, FILM_RATE, FILM_FRAMES } from '../src/cut.ts';
const main = [], boat = [], visible = [];
for (let shot = 0; shot < cuts.length - 1; shot++) {
  const [start,t,w,speed,pre] = cuts[shot];
  for (let i = -pre; i < 0; i++)
    main.push({t,sea:Math.max(0,w+i*speed/FILM_RATE)});
  for (let i = start*FILM_RATE; i < cuts[shot+1][0]*FILM_RATE; i++) {
    const {t,sea} = filmFrame(i);
    visible.push({run:'main',frame:main.length});
    main.push({t,sea});
  }
}
for (let i = -60; i < 0; i++) boat.push({t:3.65,sea:3.96+i*1.04/60,pose:boatLens(3)});
for (let i = 180; i < 630; i++) {
  visible[i] = {run:'boat',frame:boat.length};
  boat.push(filmFrame(i));
}
for (const run of [main,boat]) run.push(run.at(-1),run.at(-1),run.at(-1));
export const rolls = {main,boat};
export const columns = 'index,dst,t,sea,rock,hull,shore,clusters,slots,regular,main';
export function collect(results,ordinary) {
  const out = [columns];
  if (visible.length !== FILM_FRAMES) throw Error('Incomplete timeline');
  for (let index = 0; index < FILM_FRAMES; index++) {
    const {run,frame} = visible[index], row = results[run][frame], shot = filmFrame(index);
    if (!row || row.clipped !== false || Math.abs(shot.t - row.t)>1e-7)
      throw Error('Missing, clipped or mistimed sample at '+index);
    const {rock,hull,shore,clusters,slots}=row;
    if (slots!==clusters*64 || rock>shore || shore+hull>slots || !shore)
      throw Error('Invalid cluster queue at '+index);
    out.push([index,index/FILM_RATE,shot.t,shot.sea,rock,hull,shore,clusters,slots,ordinary,shore+hull+ordinary].join(','));
  }
  return out.join('\n')+'\n';
}
export {visible};
