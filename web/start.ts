import '../src/main.ts';
import {cuts, FILM_RATE, FILM_FRAMES} from '../src/cut.ts';

// Film and extended tour use different clocks. Jump to the nearest film
// sample, preserving the exact frame on a round trip from the inspector.
for (const a of document.querySelectorAll<HTMLAnchorElement>('a[data-report]')) {
  a.addEventListener('click', () => {
    const state = (globalThis as {cove?:{state:{t:number;filmFrame?:number}}}).cove?.state;
    if (!state) return;
    const i = Math.max(0,Math.min(cuts.length-2,cuts.findLastIndex(([,t])=>state.t>=t)));
    const [a0,t0]=cuts[i], [a1,t1]=cuts[i+1];
    const position = a0 + (state.t-t0)*(a1-a0)/(t1-t0);
    a.href='report.html?frame='+(state.filmFrame ?? Math.min(FILM_FRAMES-1, Math.round(FILM_RATE*position)));
  });
}
