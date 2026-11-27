// Synthesised timer sounds (no audio files needed, works offline).
let ctx = null;
const ac = () => (ctx ||= new AudioContext());

export function beep({ freq = 880, ms = 90, type = 'sine', volume = 0.5, delay = 0 } = {}) {
  try {
    const a = ac(); const t = a.currentTime + delay;
    const o = a.createOscillator(); const g = a.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, volume * 0.4), t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + ms / 1000);
    o.connect(g).connect(a.destination); o.start(t); o.stop(t + ms / 1000 + 0.02);
  } catch (_) { /* audio unavailable */ }
}

export const SOUNDS = {
  ready: (v) => beep({ freq: 1320, ms: 60, volume: v * 0.6 }),
  start: (v) => beep({ freq: 1760, ms: 70, type: 'triangle', volume: v }),
  stop: (v) => { beep({ freq: 990, ms: 80, type: 'triangle', volume: v }); beep({ freq: 660, ms: 120, type: 'triangle', volume: v, delay: 0.07 }); },
  warn8: (v) => beep({ freq: 740, ms: 140, volume: v }),
  warn12: (v) => { beep({ freq: 880, ms: 110, volume: v }); beep({ freq: 880, ms: 110, volume: v, delay: 0.16 }); },
  pb: (v) => [523, 659, 784, 1047].forEach((f, i) => beep({ freq: f, ms: 180, type: 'triangle', volume: v, delay: i * 0.09 })),
  penalty: (v) => beep({ freq: 220, ms: 220, type: 'sawtooth', volume: v * 0.5 }),
};

export function play(name, settings) {
  if (!settings?.timer?.sounds) return;
  const fn = SOUNDS[name]; if (fn) fn(settings.timer.volume ?? 0.6);
}

export function speak(text, settings) {
  if (!settings?.timer?.inspectionVoice || !window.speechSynthesis) return;
  try { const u = new SpeechSynthesisUtterance(text); u.rate = 1.2; u.volume = settings.timer.volume ?? 0.6; speechSynthesis.speak(u); } catch (_) { /* ignore */ }
}
