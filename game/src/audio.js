// Mallowmere — tiny synthesized sound effects (WebAudio, no audio files).
// All sounds are generated, so the game ships no media and loads nothing.

let actx = null;

function ctx() {
  if (!actx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    actx = new AC();
  }
  if (actx.state === 'suspended') actx.resume().catch(() => {});
  return actx;
}

function tone(freq, dur, type = 'sine', vol = 0.12, when = 0) {
  const ac = ctx();
  if (!ac) return;
  const t0 = ac.currentTime + when;
  const o = ac.createOscillator();
  const g = ac.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t0);
  g.gain.setValueAtTime(0, t0);
  g.gain.linearRampToValueAtTime(vol, t0 + 0.015);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g).connect(ac.destination);
  o.start(t0);
  o.stop(t0 + dur + 0.05);
}

export const sfx = {
  unlock() { ctx(); },
  plant() { tone(420, 0.12, 'triangle', 0.14); tone(630, 0.14, 'triangle', 0.1, 0.06); },
  water() {
    for (let i = 0; i < 6; i++) tone(900 - i * 90, 0.07, 'sine', 0.05, i * 0.045);
  },
  harvest() { tone(523, 0.12, 'triangle', 0.14); tone(659, 0.12, 'triangle', 0.14, 0.07); tone(784, 0.2, 'triangle', 0.14, 0.14); },
  coin() { tone(988, 0.1, 'sine', 0.1); tone(1319, 0.16, 'sine', 0.1, 0.06); },
  error() { tone(180, 0.16, 'square', 0.06); },
  shovel() { tone(220, 0.1, 'triangle', 0.12); tone(180, 0.12, 'triangle', 0.1, 0.08); },
  day() {
    tone(392, 0.2, 'sine', 0.1); tone(523, 0.2, 'sine', 0.1, 0.12);
    tone(659, 0.28, 'sine', 0.1, 0.24);
  },
  bee() { tone(240, 0.3, 'sawtooth', 0.03); },
};
