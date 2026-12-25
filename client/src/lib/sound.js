let audioCtx = null;

function getCtx() {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (Ctx) audioCtx = new Ctx();
  }
  if (audioCtx && audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

// Crisp sports-auction bid bell / paddle chime (harmonic two-tone ding)
export function playBidBeep() {
  const ctx = getCtx();
  if (!ctx) return;
  const now = ctx.currentTime;

  const tones = [
    { freq: 987.77, delay: 0, dur: 0.14, gain: 0.14, type: 'sine' },      // B5 bell
    { freq: 1318.51, delay: 0.045, dur: 0.22, gain: 0.16, type: 'sine' }, // E6 harmonic ping
    { freq: 1975.53, delay: 0.045, dur: 0.12, gain: 0.05, type: 'triangle' }, // subtle metallic shimmer
  ];

  for (const t of tones) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = t.type;
    osc.frequency.setValueAtTime(t.freq, now + t.delay);
    gain.gain.setValueAtTime(0.001, now + t.delay);
    gain.gain.linearRampToValueAtTime(t.gain, now + t.delay + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, now + t.delay + t.dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now + t.delay);
    osc.stop(now + t.delay + t.dur + 0.01);
  }
}

// Double wooden gavel knock + celebratory fanfare chord
export function playSoldGavel() {
  const ctx = getCtx();
  if (!ctx) return;
  const now = ctx.currentTime;

  // Wooden gavel knock x2
  [0, 0.13].forEach((offset) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(190, now + offset);
    osc.frequency.exponentialRampToValueAtTime(65, now + offset + 0.08);
    gain.gain.setValueAtTime(0.26, now + offset);
    gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.09);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now + offset);
    osc.stop(now + offset + 0.1);
  });

  // Victory fanfare arpeggio
  const notes = [523.25, 659.25, 783.99, 1046.5];
  notes.forEach((freq, idx) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    const start = now + 0.24 + idx * 0.065;
    osc.frequency.setValueAtTime(freq, start);
    gain.gain.setValueAtTime(0.14, start);
    gain.gain.exponentialRampToValueAtTime(0.001, start + 0.28);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(start);
    osc.stop(start + 0.3);
  });
}

export function playUnsoldTone() {
  const ctx = getCtx();
  if (!ctx) return;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(300, ctx.currentTime);
  osc.frequency.exponentialRampToValueAtTime(140, ctx.currentTime + 0.3);
  gain.gain.setValueAtTime(0.12, ctx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.32);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start();
  osc.stop(ctx.currentTime + 0.33);
}

export function playDrawTick() {
  const ctx = getCtx();
  if (!ctx) return;
  const now = ctx.currentTime;
  [523.25, 659.25, 987.77].forEach((freq, idx) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    const start = now + idx * 0.05;
    osc.frequency.setValueAtTime(freq, start);
    gain.gain.setValueAtTime(0.1, start);
    gain.gain.exponentialRampToValueAtTime(0.001, start + 0.14);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(start);
    osc.stop(start + 0.15);
  });
}

export function playCountdownTick(urgent = false) {
  const ctx = getCtx();
  if (!ctx) return;
  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = urgent ? 'square' : 'sine';
  osc.frequency.setValueAtTime(urgent ? 1174.66 : 783.99, now);
  gain.gain.setValueAtTime(urgent ? 0.08 : 0.05, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + 0.1);
}

export function playPaddlePing() {
  const ctx = getCtx();
  if (!ctx) return;
  const now = ctx.currentTime;
  [880, 1174.66].forEach((freq, idx) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    const start = now + idx * 0.055;
    osc.frequency.setValueAtTime(freq, start);
    gain.gain.setValueAtTime(0.09, start);
    gain.gain.exponentialRampToValueAtTime(0.001, start + 0.12);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(start);
    osc.stop(start + 0.13);
  });
}

// Crisp metallic coin flip ring + spin shimmer + landing chime
export function playCoinToss() {
  const ctx = getCtx();
  if (!ctx) return;
  const now = ctx.currentTime;

  // Initial thumb flick & metallic ring
  const ring = ctx.createOscillator();
  const ringGain = ctx.createGain();
  ring.type = 'sine';
  ring.frequency.setValueAtTime(2250, now);
  ring.frequency.exponentialRampToValueAtTime(2950, now + 0.25);
  ringGain.gain.setValueAtTime(0.11, now);
  ringGain.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
  ring.connect(ringGain);
  ringGain.connect(ctx.destination);
  ring.start(now);
  ring.stop(now + 0.46);

  // Mid-air coin spin shimmer clicks
  [0.18, 0.38, 0.62, 0.9, 1.24, 1.65].forEach((offset, i) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1600 + i * 110, now + offset);
    gain.gain.setValueAtTime(0.04, now + offset);
    gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.07);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now + offset);
    osc.stop(now + offset + 0.08);
  });

  // Landing reveal chime at ~2.35s
  [659.25, 987.77, 1318.51].forEach((freq, idx) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    const start = now + 2.35 + idx * 0.055;
    osc.frequency.setValueAtTime(freq, start);
    gain.gain.setValueAtTime(0.11, start);
    gain.gain.exponentialRampToValueAtTime(0.001, start + 0.24);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(start);
    osc.stop(start + 0.25);
  });
}
