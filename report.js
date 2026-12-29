// This viewer uses saved GPU samples only. The live scene never imports them.
const get = (id) => document.getElementById(id);
const fps = 60, seconds = 30, count = fps * seconds, scene = 27 * fps;
const time = (index) => index / fps;
const indexAt = (t) => Math.min(count - 1, Math.max(0, Math.floor(t * fps + 1e-5)));
const number = new Intl.NumberFormat('en-US');
const cuts = [0, 3, 6, 10.5, 15.5, 18, 21, 24, 27];
const names = ['Breakers', 'Into the inlet', 'Clusters', 'Approach', 'Surface', 'Cliff pass', 'Cabin lights', 'Looking back', 'ThreeRT outro'];
const fields = {
  shore: ['Coast', 'All selected rock triangles, including the hero rock. Empty slots are excluded.'],
  rock: ['One rock', '66,122 triangles at full detail. Move closer to see finer clusters.'],
  hull: ['Boat', '37,461 source triangles. The count excludes the reflection in the water.'],
  all: ['Main view', ''],
  slots: ['Submitted slots', 'Each cluster on the coast and boat occupies 64 slots, including padding.'],
};
const movie = get('movie'),
  slider = get('sample'),
  canvas = document.querySelector('canvas');
const buttons = [...document.querySelectorAll('button[data-field]')];
const ctx = canvas.getContext('2d'),
  bg = document.createElement('canvas');
const sand = '#ffc28b',
  sea = '#83dbdb';
let sources,
  field = 'all',
  cursor = 0,
  peak = 0, webPeak = 0,
  plot;
async function read(path) {
  const res = await fetch('data/film-' + path + '.csv');
  if (!res.ok) throw Error('Trace unavailable');
  const [head, ...rows] = (await res.text()).trim().split(/\r?\n/);
  if (head !== 'index,dst,t,sea,rock,hull,shore,clusters,slots,regular,main' || rows.length !== scene)
    throw Error('Incomplete frame data');
  return rows.map((row, i) => {
    const [id,t,camera,water,rock,hull,shore,clusters,slots,regular,all] = row.split(',').map(Number);
    if (id!==i || Math.abs(t - time(i)) > 1e-6 ||
      ![rock,hull,shore,clusters,slots,regular,all].every(n=>Number.isSafeInteger(n)&&n>=0) ||
      slots!==64*clusters || rock>shore || hull+shore>slots || all!==regular+shore+hull)
      throw Error('Invalid GPU counts for frame ' + i);
    return { t, camera, water, rock, hull, shore, slots, regular, all };
  });
}
function layout() {
  const { width: w, height: h } = canvas.getBoundingClientRect();
  if (!w || !h) return;
  const d = Math.min(3, devicePixelRatio || 1);
  bg.width = canvas.width = Math.round(w * d);
  bg.height = canvas.height = Math.round(h * d);
  const left = w < 440 ? 43 : 52,
    right = w - 15,
    top = 10,
    bottom = h - 24;
  const a = bg.getContext('2d');
  a.setTransform(d, 0, 0, d, 0, 0);
  a.font = '12px system-ui,sans-serif';
  a.textBaseline = 'middle';
  const step = field === 'rock' || field === 'hull' ? 10000 : 500000;
  const limit = step * Math.ceil(Math.max(...sources.flatMap((s) => s.map((r) => r[field]))) / step);
  const x = (t) => left + ((right - left) * t) / seconds;
  const y = (n) => bottom - ((bottom - top) * n) / limit;
  plot = { left, right, top, bottom, d, x, y };
  a.textAlign = 'right';
  a.fillStyle = '#aac1cd';
  a.lineWidth = 1;
  for (let j = 0; j <= limit; j += step) {
    const row = y(j);
    a.fillText(j ? step===10000 ? j/1000+'k' : j/1e6+'M' : '0', left - 10, row);
    a.strokeStyle = j ? '#2b404c' : '#48606e';
    a.beginPath();
    a.moveTo(left, row);
    a.lineTo(right, row);
    a.stroke();
  }
  a.textAlign = 'center';
  for (const s of w < 510 ? [0, 6, 12, 18, 24, 30] : [0, 3, 6, 9, 12, 15, 18, 21, 24, 27, 30])
    a.fillText(s + 's', x(s), h - 8);
  for (const t of cuts.slice(1)) {
    a.fillStyle = '#698290';
    a.fillRect(x(t), bottom + 1, 1, 4);
  }
  a.fillStyle = '#b9ccde0d';
  a.fillRect(x(27),top,right-x(27),bottom-top);
  if(w>500){
    a.fillStyle = '#94a9b7';
    a.fillText('Outro',x(28.5),(bottom+top)/2);
  }
  // Keep the solid series visible even if both runs picked identical geometry.
  sources.forEach((rows, i) => {
    a.beginPath();
    rows.forEach((v, j) => a[j ? 'lineTo' : 'moveTo'](x(v.t), y(v[field])));
    a.strokeStyle = i ? sea : sand;
    a.lineWidth = i ? 1.65 : 2;
    a.lineJoin = 'round';
    a.setLineDash(i ? [5, 5] : []);
    a.stroke();
    if (!i) {
      const grad = a.createLinearGradient(0, top, 0, bottom);
      grad.addColorStop(0, '#ffc28b32');
      grad.addColorStop(1, '#ffc28b04');
      a.lineTo(x(rows.at(-1).t), bottom);
      a.lineTo(left, bottom);
      a.closePath();
      a.fillStyle = grad;
      a.fill();
    }
  });
  show(cursor);
}
function show(index) {
  cursor = index;
  const stamp = time(index),
    value = stamp.toFixed(2);
  get('chapter').textContent = names[cuts.findLastIndex((c) => stamp >= c)];
  get('clock').textContent = value;
  get('index').textContent = number.format(index);
  get('back').disabled = cursor === 0;
  get('next').disabled = cursor === count - 1;
  const outside = index >= scene;
  const live = get('live');
  if (outside) {
    live.removeAttribute('href');
    live.setAttribute('aria-disabled','true');
    get('kind').textContent = 'ThreeRT outro';
    get('note').textContent = 'The scene ends at 27 s. No meshlets are measured during the logo animation.';
  } else {
    live.removeAttribute('aria-disabled');
    live.href = './?frame=' + index + '&stats=1';
    [get('kind').textContent, get('note').textContent] = fields[field];
  }
  get('native').textContent = outside ? '—' : number.format(sources[0][index][field]);
  get('web').textContent = outside ? '—' : number.format(sources[1][index][field]);
  slider.value = String(index);
  slider.setAttribute('aria-valuetext', value + ' seconds, frame ' + index);
  if (!plot) return;
  const { x, y, d, top, bottom } = plot;
  const col = x(stamp);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bg, 0, 0);
  ctx.setTransform(d, 0, 0, d, 0, 0);
  ctx.strokeStyle = '#ebf3f7';
  ctx.lineWidth = 1.15;
  ctx.beginPath();
  ctx.moveTo(col, top - 3);
  ctx.lineTo(col, bottom + 5);
  ctx.stroke();
  if (outside) return;
  sources.forEach((s, i) => {
    ctx.fillStyle = i ? sea : sand;
    ctx.strokeStyle = '#0b1922';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(col, y(s[index][field]), i ? 3.1 : 5.9, 0, 2 * Math.PI);
    ctx.fill();
    ctx.stroke();
  });
}
function select(key) {
  field = key;
  buttons.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.field === field)));
  [get('kind').textContent, get('note').textContent] = fields[field];
  peak = sources[0].reduce((imax, r, i) => (r[key] > sources[0][imax][key] ? i : imax), 0);
  webPeak = sources[1].reduce((imax,r,i)=>r[key]>sources[1][imax][key]?i:imax,0);
  get('peak').textContent = 'Native peak · ' + time(peak).toFixed(2) + ' s';
  get('webPeak').textContent = 'Web peak · ' + time(webPeak).toFixed(2) + ' s';
  layout();
}
// A range request can outlast the new chart sample. Mark the old image
// while it is waiting, without flashing the label on single-frame steps.
let pending;
function buffering() {
  const badge = get('buffering');
  clearTimeout(pending);
  if (!badge) return;
  if (movie.error) {
    badge.hidden = false;
    badge.textContent = 'Video unavailable. The measured data is still accessible below.';
  } else if (movie.seeking || movie.readyState < 2) {
    pending = setTimeout(() => {
      badge.textContent = 'Loading frame ' + number.format(cursor) + '…';
      badge.hidden = false;
    }, 180);
  } else {
    badge.hidden = true;
  }
}
function seek(index) {
  movie.pause();
  if (!movie.error) movie.currentTime = (index + 0.05) / fps;
  show(index);
  buffering();
}
function transport() {
  const player = get('player');
  for (const event of ['seeking', 'seeked', 'waiting', 'loadeddata', 'canplay', 'error'])
    movie.addEventListener(event, buffering);
  const toggle = () => {
    if (movie.paused) void movie.play();
    else movie.pause();
  };
  movie.controls = false;
  get('transport').hidden = false;
  function icons() {
    get('playIcon').toggleAttribute('hidden', !movie.paused);
    get('pauseIcon').toggleAttribute('hidden', movie.paused);
    get('run').setAttribute('aria-label', movie.paused ? 'Play' : 'Pause');
    get('mute').setAttribute('aria-label', movie.muted ? 'Unmute' : 'Mute');
    get('waves').style.display = movie.muted ? 'none' : '';
    get('silent').style.display = movie.muted ? '' : 'none';
  }
  icons();
  for (const evt of ['pause', 'play', 'volumechange']) movie.addEventListener(evt, icons);
  movie.addEventListener('click', toggle);
  get('run').addEventListener('click', toggle);
  get('back').addEventListener('click', () => seek(Math.max(0, cursor - 1)));
  get('next').addEventListener('click', () => seek(Math.min(count - 1, cursor + 1)));
  get('mute').addEventListener('click', () => {
    movie.muted = !movie.muted;
  });
  if (document.fullscreenEnabled) {
    get('full').addEventListener('click', async () => {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await player.requestFullscreen();
    });
    document.addEventListener('fullscreenchange', () => {
      get('full').setAttribute('aria-label', document.fullscreenElement ? 'Exit full screen' : 'Full screen');
    });
  } else get('full').style.display = 'none';
  document.addEventListener('keydown', (e) => {
    if (e.altKey || e.metaKey || e.ctrlKey || e.target instanceof HTMLInputElement) return;
    if (e.code === 'Space' && !(e.target instanceof HTMLButtonElement)) {
      e.preventDefault();
      if (!e.repeat) toggle();
    }
    if (e.code === 'ArrowLeft' || e.code === 'ArrowRight') {
      e.preventDefault();
      seek(Math.min(count - 1, Math.max(0, cursor + (e.code === 'ArrowLeft' ? -1 : 1))));
    }
  });
}
function attach() {
  transport();
  select(field);
  new ResizeObserver(layout).observe(canvas);
  buttons.forEach((b) => b.addEventListener('click', () => select(b.dataset.field)));
  get('peak').addEventListener('click', () => seek(peak));
  get('webPeak').addEventListener('click',()=>seek(webPeak));
  slider.addEventListener('input', () => seek(+slider.value));
  // The range uses the chart's data bounds so labels don't cause a time offset.
  function point(e) {
    const { left, right } = plot;
    const dx = e.clientX - slider.getBoundingClientRect().left - left;
    seek(indexAt((seconds * dx) / (right - left) + 0.5 / fps));
  }
  let dragging = false;
  slider.addEventListener('pointerdown', (e) => {
    if (!e.isPrimary || e.button !== 0) return;
    e.preventDefault();
    slider.focus({ preventScroll: true });
    slider.setPointerCapture(e.pointerId);
    dragging = true;
    point(e);
  });
  slider.addEventListener('pointermove', (e) => {
    if (dragging && slider.hasPointerCapture(e.pointerId)) point(e);
  });
  slider.addEventListener('lostpointercapture', () => {
    dragging = false;
  });
  const sync = (t) => {
    const index = indexAt(t);
    if (index !== cursor && !dragging) show(index);
  };
  for (const event of ['seeked', 'ended', 'loadeddata'])
    movie.addEventListener(event, () => sync(movie.currentTime));
  if (movie.requestVideoFrameCallback) {
    function present(now, info) {
      if (!movie.paused && !movie.seeking) sync(info.mediaTime);
      movie.requestVideoFrameCallback(present);
    }
    movie.requestVideoFrameCallback(present);
  } else {
    function tick() {
      if (!movie.paused) {
        sync(movie.currentTime);
        requestAnimationFrame(tick);
      }
    }
    movie.addEventListener('play', tick);
  }
  movie.addEventListener('pause', () => sync(movie.currentTime));
  const params = new URLSearchParams(location.search);
  const first = params.has('frame') ? Math.floor(+params.get('frame')) : indexAt(+params.get('t'));
  if (first > 0) seek(Math.min(count-1,first));
  else seek(0);
}
try {
  const [ordinary, native, web] = await Promise.all([
    fetch('data/meshes.json').then((r) => r.json()),
    read('native'),
    read('web'),
  ]);
  if (ordinary.meshes.reduce((sum,m)=>sum+m.triangles,0)!==ordinary.triangles ||
      native.some((r,i)=>r.regular!==ordinary.triangles||web[i].regular!==r.regular||
        Math.abs(r.camera-web[i].camera)>1e-6||Math.abs(r.water-web[i].water)>1e-6))
    throw Error('Mismatched camera, sea time or ordinary mesh counts');
  fields.all[1] = 'Coast and boat plus ' + number.format(ordinary.triangles) + ' triangles for water, spray, sky and gulls.';
  sources=[native,web];
  attach();
} catch (err) {
  get('error').hidden=false;
  get('error').textContent='Could not read both traces. '+err.message;
  slider.disabled=get('webPeak').disabled=get('peak').disabled=true;
}
