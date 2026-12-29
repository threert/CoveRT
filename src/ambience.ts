import type { Pilot } from './pilot.ts';
import { get } from './resources.ts';
import { LENGTH } from './tour.ts';

// No audio service is required. Decode the local loop only following a gesture.
// Use a short equal-time overlap on seeks so neither a pause nor a cut clicks.
export function ambience(pilot: Pilot) {
  const button = document.getElementById('audio') as HTMLButtonElement;
  const s = pilot.state;
  let context: AudioContext | undefined,
    data: AudioBuffer | undefined,
    requested = false,
    loading = false;
  let voice:
    { node: AudioBufferSourceNode; volume: GainNode; start: number; offset: number; speed: number } | undefined;
  function mark(label: string) {
    button.setAttribute('aria-pressed', String(requested));
    button.title = label + ' (M)';
    button.setAttribute('aria-label', label);
  }
  function stop() {
    if (!voice || !context) return;
    const now = context.currentTime;
    voice.volume.gain.setTargetAtTime(0, now, 0.016);
    voice.node.stop(now + 0.095);
    voice = undefined;
  }
  function update() {
    if (!context || !data || !requested || s.paused || s.help || document.hidden) {
      stop();
      return;
    }
    const seconds = s.seaTime % LENGTH,
      now = context.currentTime;
    if (voice) {
      const when = voice.offset + (now - voice.start) * voice.speed;
      const error = Math.abs(((when - seconds + LENGTH * 1.5) % LENGTH) - LENGTH * 0.5);
      if (voice.speed === s.speed && error < 0.24) return;
      stop();
    }
    const node = context.createBufferSource(),
      volume = context.createGain();
    node.buffer = data;
    node.loop = true;
    node.loopEnd = Math.min(LENGTH, data.duration);
    node.playbackRate.value = s.speed;
    node.connect(volume);
    volume.connect(context.destination);
    volume.gain.value = 0;
    volume.gain.setTargetAtTime(0.78, now, 0.03);
    node.onended = () => {
      node.disconnect();
      volume.disconnect();
    };
    node.start(now, seconds);
    voice = { node, volume, start: now, offset: seconds, speed: s.speed };
  }
  async function toggle() {
    pilot.wake();
    requested = !requested;
    mark(requested ? 'Mute surf' : 'Enable surf');
    if (!requested) {
      stop();
      return;
    }
    if (loading) return;
    loading = true;
    try {
      context ??= new AudioContext();
      if (context.state === 'suspended') await context.resume();
      if (!data) data = await context.decodeAudioData(await (await get('surf.mp3')).arrayBuffer());
      button.setAttribute('data-ready', 'yes');
      update();
    } catch (e) {
      console.warn('Surf unavailable', String(e));
      requested = false;
      mark('Audio unavailable. Click to retry.');
    } finally {
      loading = false;
    }
  }
  button.addEventListener('click', toggle);
  window.addEventListener('keydown', (e) => {
    if (e.code === 'KeyM' && !e.repeat && !e.ctrlKey && !e.metaKey && !s.help) {
      void toggle();
      e.preventDefault();
    }
  });
  document.addEventListener('visibilitychange', update);
  return { update };
}
