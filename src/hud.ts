import type { Pilot } from './pilot.ts';
import type { Sample } from './meter.ts';
import { MathUtils } from 'three/webgpu';
import { chapterTimes, layers, LENGTH } from './tour.ts';
import { story } from './story.ts';

type Live = {
  sample?: Sample;
  slots: number;
  frame: number;
  fps: number;
  ray: boolean;
  width: number;
  height: number;
  memory: number;
  total: number;
  copies: number;
  original: number;
  others: number;
};
const format = (n?: number) =>
  n === undefined
    ? '—'
    : Math.round(n)
        .toString()
        .replace(/\B(?=(\d{3})+(?!\d))/g, ',');
// The markup is fixed for the life of this screen. Native DOM lookups can
// otherwise walk the entire control bar dozens of times per frame.
const elements = new Map<string, HTMLElement>();
function get(id: string) {
  let n = elements.get(id);
  if (!n) {
    n = document.getElementById(id)!;
    elements.set(id, n);
  }
  return n;
}
const txt = (id: string, value: string) => {
  const n = get(id);
  if (n.textContent !== value) n.textContent = value;
};
const attr = (n: HTMLElement, name: string, v: string) => {
  if (n.getAttribute(name) !== v) n.setAttribute(name, v);
};
function show(id: string, display: boolean) {
  const n = get(id);
  if (n.hasAttribute('hidden') === display) {
    if (display) n.removeAttribute('hidden');
    else n.setAttribute('hidden', '');
  }
}
function style(n: HTMLElement, k: 'left' | 'width' | 'opacity', v: string) {
  if (n.style[k] !== v) n.style[k] = v;
}
function press(id: string, active: boolean) {
  attr(get(id), 'aria-pressed', String(active));
}
const stamp = (n: number) => '00:' + String(Math.trunc(n)).padStart(2, '0');
const percent = (n: number) => +(n * 100).toFixed(3) + '%';

export function hud(p: Pilot) {
  const s = p.state,
    hud = get('hud'),
    scrub = get('scrub') as HTMLInputElement,
    divider = get('divider'),
    slide = get('slide');
  const button = (id: string, act: () => void) =>
    get(id).addEventListener('click', (event) => {
      act();
      p.wake();
      if (event.detail > 0) get(id).blur?.();
    });
  for (const key of layers)
    button(key, () => {
      if (key === 'tour') p.free(false);
      p.mode(key);
    });
  button('play', p.toggle);
  button('prev', () => p.jump(-1));
  button('next', () => p.jump(1));
  button('home', p.restart);
  button('fly', () => p.free(!s.free));
  button('hide', () => {
    s.clean = true;
  });
  button('measure', () => {
    s.stats = !s.stats;
  });
  button('speed', () => {
    s.speed = s.speed === 1 ? 0.5 : s.speed === 0.5 ? 0.25 : 1;
  });
  button('help', () => {
    s.help = true;
  });
  button('close', () => {
    s.help = false;
  });
  get('dialog').addEventListener('click', (e) => {
    if (e.target === get('dialog')) {
      s.help = false;
      p.wake();
    }
  });
  if (document.fullscreenEnabled)
    button('expand', () => {
      if (document.fullscreenElement) void document.exitFullscreen();
      else void document.documentElement.requestFullscreen();
    });
  else show('expand', false);
  for (const at of chapterTimes.slice(1)) {
    const marker = document.createElement('b');
    marker.style.left = percent(at / LENGTH);
    get('ticks').appendChild(marker);
  }
  for (const id of ['deck', 'bar', 'home', 'stats', 'slide']) {
    const n = get(id);
    n.addEventListener('pointerenter', (e) => {
      if (e.pointerType !== 'touch') {
        s.hover = true;
        p.wake();
      }
    });
    n.addEventListener('pointerleave', () => {
      s.hover = false;
    });
  }
  document.addEventListener('focusin', () => p.wake());
  scrub.addEventListener('input', () => p.scrub(Number(scrub.value) / LENGTH));
  const move = (e: PointerEvent) => {
    s.split = MathUtils.clamp(e.clientX / innerWidth, 0.094, 0.906);
    p.wake();
  };
  slide.addEventListener('pointerdown', (e) => {
    slide.setPointerCapture(e.pointerId);
    move(e);
    e.stopPropagation();
  });
  slide.addEventListener('pointermove', (e) => {
    if (slide.hasPointerCapture(e.pointerId)) move(e);
  });
  slide.addEventListener('keydown', (e) => {
    if (e.code === 'ArrowLeft' || e.code === 'ArrowRight') {
      s.split = MathUtils.clamp(s.split + (e.code === 'ArrowLeft' ? -0.035 : 0.035), 0.094, 0.906);
      e.stopPropagation();
      e.preventDefault();
    }
  });
  let opened = false;
  function render(t: Live) {
    show('hud', !s.clean);
    if (s.clean) {
      s.hover = false;
      return;
    }
    const cue = story(s.time),
      elapsed = performance.now() - s.lastActive;
    const quiet = s.film || (!s.hover && !s.help && !s.paused && elapsed > 3400);
    const isStory = !s.free && s.mode === 'tour' && !s.stats;
    const single = s.mode === 'rock' || (s.mode === 'tour' && cue.hero);
    const counts =
      !s.stats && ((isStory && cue.numeric) || s.mode === 'rock' || s.mode === 'clusters' || s.mode === 'split');
    const animate = isStory && cue.opacity > 0,
      finale = isStory && cue.end > 0;
    attr(hud, 'data-quiet', quiet ? 'yes' : 'no');
    attr(hud, 'data-shade', animate || finale ? 'full' : quiet ? 'none' : 'soft');
    const v = p.view(),
      line = v.sweep * 1.26 - 0.13;
    show('divider', v.sweep > 0.003 && v.sweep < 0.997);
    style(divider, 'left', percent(line));
    show('slide', s.mode === 'split' && !s.film);
    show('dialog', s.help);
    show('stats', s.stats);
    show('number', counts);
    if (s.help !== opened) {
      opened = s.help;
      for (const target of ['deck', 'bar', 'home', 'slide']) get(target).inert = opened;
      if (opened) get('close').focus?.();
    }
    show('hint', s.free && !s.stats && !quiet && elapsed < 4000 && !s.dragging);
    show('caption', animate);
    show('signature', finale);
    show('credit', finale);
    if (animate) {
      style(get('caption'), 'opacity', cue.opacity.toFixed(3));
      txt('topic', cue.topic);
      txt('captionTitle', cue.title);
      txt('captionText', cue.line);
    }
    if (finale) {
      const opacity = cue.end.toFixed(3);
      style(get('signature'), 'opacity', opacity);
      style(get('credit'), 'opacity', opacity);
    }
    const detail = t.sample && t.frame - t.sample.frame < 30 ? t.sample : undefined;
    if (counts) {
      txt('unit', single ? 'ONE ROCK   /   TRIANGLES' : 'COAST   /   TRIANGLES');
      txt('drawn', format(single ? detail?.rock : detail?.shore));
      txt('what', !detail ? 'Sampling' : detail.clipped ? 'drawn · queue full' : 'drawn');
      txt('against', 'Source  ' + format(single ? t.original : t.total));
    }
    if (s.stats) {
      txt('source', format(t.total));
      txt('copies', format(t.copies));
      txt('path', t.ray ? 'ThreeRT · Hardware RT' : 'ThreeRT · WebGPU');
      txt('rate', t.fps ? Math.round(t.fps) + ' FPS' : '—');
      txt('coastcount', format(detail?.shore));
      txt('focuscount', format(detail?.rock));
      txt('boatcount', format(detail?.hull));
      txt('clusterCount', format(detail?.clusters));
      txt('slots', format(detail?.slots ?? t.slots));
      txt('others', format(t.others));
      txt('allcount', format(detail ? t.others + detail.shore + detail.hull : undefined));
      txt('used', Math.round(t.memory * 100) + '%');
      txt('pixels', t.width + ' × ' + t.height);
      txt(
        'foot',
        detail?.clipped
          ? 'Cluster queue full for this frame.'
          : detail
            ? 'Main view includes water, sky, spray and gulls. Each face counts once. Extra passes are excluded.'
            : 'Waiting for GPU counts. Slots include padding.'
      );
    }
    // Hidden controls don't consume progress or accessibility updates. A
    // pointer or key wakes the panel and synchronizes it on the next frame.
    if (quiet) return;
    for (const layer of layers) press(layer, s.mode === layer);
    press('measure', s.stats);
    press('fly', s.free);
    show('playicon', s.paused);
    show('pauseicon', !s.paused);
    attr(get('play'), 'aria-label', s.paused ? 'Play' : 'Pause');
    txt('flylabel', s.free ? 'Tour' : 'Fly');
    txt('speed', s.speed + '×');
    txt('stamp', stamp(s.time));
    txt('ordinal', String(cue.i + 1).padStart(2, '0'));
    txt('name', cue.name);
    const progress = percent(s.time / LENGTH);
    style(get('elapsed'), 'width', progress);
    style(get('handle'), 'left', progress);
    const seconds = s.time.toFixed(3);
    if (scrub.value !== seconds) scrub.value = seconds;
    attr(scrub, 'aria-valuetext', cue.name + ' ' + stamp(s.time));
  }
  const samplesVisible = () =>
    !s.clean &&
    (s.stats ||
      s.mode === 'rock' ||
      s.mode === 'clusters' ||
      s.mode === 'split' ||
      (s.mode === 'tour' && !s.free && s.time >= 7.5 && s.time < 20.3));
  return { render, samplesVisible };
}
