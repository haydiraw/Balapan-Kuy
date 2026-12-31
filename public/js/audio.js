// Semua suara dibuat dengan kode (Web Audio): musik, mesin, efek.
let ctx = null, master, music, sfx, engines, noiseBuf, comp;
let muted = localStorage.getItem('bm-mute') === '1';
const last = {}; // pembatas agar efek yang sama tidak menumpuk

export function unlock() {
  if (!ctx) {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4; comp.connect(ctx.destination);
    master = ctx.createGain(); master.gain.value = muted ? 0 : 0.9; master.connect(comp);
    music = ctx.createGain(); music.gain.value = 0.32; music.connect(master);
    sfx = ctx.createGain(); sfx.gain.value = 0.8; sfx.connect(master);
    engines = ctx.createGain(); engines.gain.value = 0.5; engines.connect(master);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (ctx.state === 'suspended') ctx.resume();
}
export const isMuted = () => muted;
export function setMuted(m) {
  muted = m; localStorage.setItem('bm-mute', m ? '1' : '0');
  if (master) master.gain.setTargetAtTime(m ? 0 : 0.9, ctx.currentTime, 0.05);
}
const ok = (name, gap) => { if (!ctx) return false; const t = ctx.currentTime; if (gap && last[name] && t - last[name] < gap) return false; last[name] = t; return true; };

// ---------- bahan dasar ----------
function out(dest, pan) {
  if (pan == null || !ctx.createStereoPanner) return dest;
  const p = ctx.createStereoPanner(); p.pan.value = pan; p.connect(dest); return p;
}
function env(g, t, a, peak, d, end = 0.0001) {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + a);
  g.gain.exponentialRampToValueAtTime(end, t + a + d);
}
function tone({ f = 440, f2, type = 'sine', t = 0, a = 0.005, d = 0.3, vol = 0.3, dest = sfx, pan, glide }) {
  const now = ctx.currentTime + t, o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(f, now);
  if (f2) o.frequency.exponentialRampToValueAtTime(f2, now + (glide || a + d));
  env(g, now, a, vol, d); o.connect(g); g.connect(out(dest, pan));
  o.start(now); o.stop(now + a + d + 0.05);
  return o;
}
function noise({ t = 0, a = 0.005, d = 0.3, vol = 0.3, type = 'lowpass', f = 1200, f2, q = 0.8, dest = sfx, pan }) {
  const now = ctx.currentTime + t, s = ctx.createBufferSource(), fl = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = noiseBuf; s.loop = true; fl.type = type; fl.frequency.setValueAtTime(f, now); fl.Q.value = q;
  if (f2) fl.frequency.exponentialRampToValueAtTime(f2, now + a + d);
  env(g, now, a, vol, d); s.connect(fl); fl.connect(g); g.connect(out(dest, pan));
  s.start(now, Math.random() * 1.5); s.stop(now + a + d + 0.05);
}
const note = n => 440 * 2 ** ((n - 69) / 12);

// ---------- efek ----------
export const SFX = {
  click() { if (!ok('click', 0.04)) return; tone({ f: 900, f2: 600, type: 'triangle', d: 0.06, vol: 0.18 }); },
  join() { if (!ctx) return; [67, 71, 74, 79].forEach((n, i) => tone({ f: note(n), type: 'triangle', t: i * 0.06, d: 0.18, vol: 0.2 })); },
  leave() { if (!ctx) return; [74, 67].forEach((n, i) => tone({ f: note(n), type: 'triangle', t: i * 0.08, d: 0.2, vol: 0.15 })); },
  count(n) {
    if (!ctx) return;
    if (n > 0) { tone({ f: note(69), type: 'square', d: 0.25, vol: 0.12 }); tone({ f: note(57), type: 'triangle', d: 0.3, vol: 0.2 }); }
    else { [81, 76, 72].forEach(m => tone({ f: note(m), type: 'square', d: 0.6, vol: 0.09 })); tone({ f: note(57), type: 'sawtooth', d: 0.5, vol: 0.1 }); noise({ d: 0.4, f: 3000, f2: 800, vol: 0.12 }); }
  },
  bump(pan, power = 0.5) {
    if (!ok('bump', 0.06)) return;
    tone({ f: 140, f2: 60, d: 0.15, vol: 0.35 * (0.5 + power), pan });
    noise({ d: 0.12, f: 900 + power * 1500, vol: 0.25 * (0.5 + power), pan });
    if (power > 0.5) [523, 1187, 1873].forEach(f => tone({ f: f * (0.9 + Math.random() * 0.2), type: 'square', d: 0.09, vol: 0.03, pan }));
  },
  crash(pan) {
    if (!ok('crash', 0.08)) return;
    tone({ f: 120, f2: 40, d: 0.35, vol: 0.5, pan });
    noise({ d: 0.5, f: 2500, f2: 400, vol: 0.35, pan });
    [311, 677, 1033, 1523].forEach((f, i) => tone({ f, f2: f * 0.94, type: 'square', t: i * 0.012, d: 0.18, vol: 0.035, pan }));
  },
  wall(pan) { if (!ok('wall', 0.12)) return; noise({ d: 0.18, type: 'bandpass', f: 1800, q: 2, vol: 0.18, pan }); tone({ f: 90, f2: 60, d: 0.1, vol: 0.18, pan }); },
  pickup(pan) {
    if (!ok('pickup', 0.05)) return;
    [72, 76, 79, 84].forEach((n, i) => tone({ f: note(n), type: 'triangle', t: i * 0.045, d: 0.14, vol: 0.18, pan }));
    tone({ f: note(96), t: 0.18, d: 0.25, vol: 0.06, pan });
  },
  rocket(pan) {
    if (!ctx) return;
    noise({ a: 0.03, d: 0.7, type: 'bandpass', f: 500, f2: 3500, q: 1.2, vol: 0.4, pan });
    tone({ f: 180, f2: 900, type: 'sawtooth', a: 0.02, d: 0.5, vol: 0.06, pan });
  },
  boom(pan, big = true) {
    if (!ok('boom', 0.05)) return;
    tone({ f: 90, f2: 30, d: big ? 0.8 : 0.4, vol: 0.6, pan });
    noise({ d: big ? 1.1 : 0.5, f: 3000, f2: 120, vol: 0.5, pan });
    noise({ t: 0.04, d: 0.6, type: 'bandpass', f: 300, q: 0.7, vol: 0.3, pan });
  },
  oil(pan) {
    if (!ctx) return;
    tone({ f: 260, f2: 70, d: 0.25, vol: 0.3, pan });
    tone({ f: 180, f2: 90, t: 0.08, d: 0.2, vol: 0.2, pan });
    noise({ t: 0.05, d: 0.25, f: 700, vol: 0.2, pan });
  },
  slip(pan) {
    if (!ok('slip', 0.2)) return;
    const o = tone({ f: 1250, f2: 900, type: 'sawtooth', a: 0.02, d: 0.9, vol: 0.05, pan });
    const lfo = ctx.createOscillator(), lg = ctx.createGain(); lfo.frequency.value = 23; lg.gain.value = 60; lfo.connect(lg); lg.connect(o.frequency); lfo.start(); lfo.stop(ctx.currentTime + 1);
    noise({ a: 0.02, d: 0.9, type: 'bandpass', f: 2600, q: 3, vol: 0.18, pan });
  },
  hammer(pan) {
    if (!ctx) return;
    tone({ f: 70, f2: 35, d: 0.5, vol: 0.6, pan });
    [220, 563, 897, 1340, 2010].forEach((f, i) => tone({ f, d: 0.9 - i * 0.12, vol: 0.12 / (i + 1) + 0.03, pan }));
    noise({ d: 0.15, f: 4000, vol: 0.3, pan });
    noise({ t: 0.03, a: 0.02, d: 0.5, type: 'bandpass', f: 400, f2: 2000, vol: 0.25, pan });
  },
  bolt(pan) {
    if (!ctx) return;
    tone({ f: 2400, f2: 80, type: 'sawtooth', d: 0.45, vol: 0.1, pan });
    for (let i = 0; i < 6; i++) noise({ t: i * 0.04 + Math.random() * 0.02, d: 0.05, type: 'highpass', f: 2500, vol: 0.3, pan });
    tone({ f: 60, f2: 30, t: 0.05, d: 0.7, vol: 0.5, pan });
    noise({ t: 0.05, d: 1.2, f: 600, f2: 80, vol: 0.3, pan });
  },
  tornado(pan) {
    if (!ctx) return;
    noise({ a: 0.8, d: 2.2, type: 'bandpass', f: 250, f2: 1400, q: 2.5, vol: 0.6, pan });
    noise({ a: 0.5, d: 2.5, f: 300, f2: 120, vol: 0.4, pan });
    const o = tone({ f: 300, f2: 700, type: 'triangle', a: 0.8, d: 2, vol: 0.07, pan });
    const lfo = ctx.createOscillator(), lg = ctx.createGain(); lfo.frequency.value = 6; lg.gain.value = 90; lfo.connect(lg); lg.connect(o.frequency); lfo.start(); lfo.stop(ctx.currentTime + 2.9);
  },
  turbo(pan) {
    if (!ctx) return;
    noise({ a: 0.25, d: 1.6, type: 'bandpass', f: 400, f2: 2500, q: 1, vol: 0.35, pan });
    tone({ f: 110, f2: 330, type: 'square', a: 0.1, d: 1.2, vol: 0.06, pan });
    tone({ f: 220, f2: 660, type: 'sawtooth', a: 0.1, d: 1.0, vol: 0.04, pan });
  },
  shield(pan) {
    if (!ctx) return;
    [64, 68, 71, 76, 80].forEach((n, i) => tone({ f: note(n), t: i * 0.05, a: 0.02, d: 0.5, vol: 0.09, pan }));
    noise({ a: 0.1, d: 0.5, type: 'highpass', f: 5000, vol: 0.08, pan });
  },
  block(pan) {
    if (!ok('block', 0.1)) return;
    [1568, 2093, 3136].forEach(f => tone({ f, d: 0.7, vol: 0.09, pan }));
    noise({ d: 0.1, type: 'highpass', f: 3000, vol: 0.2, pan });
  },
  magnet(pan) {
    if (!ctx) return;
    const o = tone({ f: 160, f2: 420, type: 'sine', a: 0.05, d: 1.2, vol: 0.3, pan });
    const lfo = ctx.createOscillator(), lg = ctx.createGain(); lfo.frequency.value = 9; lg.gain.value = 40; lfo.connect(lg); lg.connect(o.frequency); lfo.start(); lfo.stop(ctx.currentTime + 1.3);
    tone({ f: 80, f2: 210, type: 'square', a: 0.05, d: 1.2, vol: 0.04, pan });
  },
  brake(pan) { if (!ok('brake', 0.25)) return; noise({ a: 0.02, d: 0.35, type: 'bandpass', f: 2800, f2: 1800, q: 5, vol: 0.22, pan }); },
  jump(pan) { if (!ok('jump', 0.15)) return; noise({ a: 0.05, d: 0.35, type: 'bandpass', f: 600, f2: 1800, vol: 0.15, pan }); },
  land(pan, hard = 20) { if (!ok('land', 0.08)) return; const k = Math.min(1, hard / 45); tone({ f: 110, f2: 45, d: 0.2, vol: 0.25 + k * 0.3, pan }); noise({ d: 0.15, f: 1200, vol: 0.15 + k * 0.2, pan }); },
  fall(pan) { if (!ctx) return; tone({ f: 1400, f2: 300, type: 'triangle', a: 0.02, d: 1.2, vol: 0.12, pan, glide: 1.2 }); },
  respawn(pan) { if (!ctx) return; [60, 67, 72].forEach((n, i) => tone({ f: note(n), type: 'triangle', t: i * 0.05, d: 0.15, vol: 0.14, pan })); },
  lap(last) {
    if (!ok('lap', 0.25)) return;
    const seq = last ? [76, 79, 84, 88] : [79, 84];
    seq.forEach((n, i) => tone({ f: note(n), type: 'triangle', t: i * 0.1, d: 0.35, vol: 0.2 }));
    if (last) seq.forEach((n, i) => tone({ f: note(n - 12), type: 'square', t: i * 0.1, d: 0.3, vol: 0.05 }));
  },
  finish() {
    if (!ctx) return;
    const seq = [[72, 0], [72, 0.12], [72, 0.24], [76, 0.36], [79, 0.6], [76, 0.84], [79, 0.96], [84, 1.15]];
    seq.forEach(([n, t]) => { tone({ f: note(n), type: 'square', t, d: 0.22, vol: 0.08 }); tone({ f: note(n), type: 'triangle', t, d: 0.3, vol: 0.18 }); });
    [48, 55, 60].forEach(n => tone({ f: note(n), type: 'sawtooth', t: 1.15, a: 0.02, d: 1.4, vol: 0.06 }));
    noise({ t: 1.15, d: 1.5, type: 'highpass', f: 6000, vol: 0.06 });
  },
  crowd() { if (!ctx) return; noise({ a: 0.3, d: 2.5, type: 'bandpass', f: 1200, q: 0.5, vol: 0.18 }); },
};

// ---------- mesin (satu per mobil, mengikuti kecepatan) ----------
export function makeEngine(pan) {
  if (!ctx) return null;
  const o1 = ctx.createOscillator(), o2 = ctx.createOscillator(), fl = ctx.createBiquadFilter(), g = ctx.createGain();
  const am = ctx.createOscillator(), amg = ctx.createGain();
  o1.type = 'sawtooth'; o2.type = 'square'; fl.type = 'lowpass'; fl.Q.value = 3;
  am.type = 'square'; amg.gain.value = 0; am.connect(amg); amg.connect(g.gain);
  o1.connect(fl); o2.connect(fl); fl.connect(g); g.connect(out(engines, pan));
  g.gain.value = 0;
  [o1, o2, am].forEach(o => o.start());
  let gear = 0;
  return {
    set(speed, gas, boost) {
      const t = ctx.currentTime, ratio = speed / 80;
      // gigi: suara naik, lalu turun sedikit saat pindah gigi
      const g2 = Math.min(3, Math.floor(ratio * 3.2)); gear = g2;
      const inGear = ratio * 3.2 - g2;
      const f = 38 + g2 * 9 + inGear * 34 + (boost ? 30 : 0);
      o1.frequency.setTargetAtTime(f, t, 0.05); o2.frequency.setTargetAtTime(f * 0.5, t, 0.05);
      am.frequency.setTargetAtTime(f * 0.5, t, 0.05);
      fl.frequency.setTargetAtTime(300 + ratio * 1300 + (gas ? 500 : 0), t, 0.08);
      const v = 0.035 + ratio * 0.05 + (gas ? 0.03 : 0);
      g.gain.setTargetAtTime(v, t, 0.08); amg.gain.setTargetAtTime(v * 0.35, t, 0.08);
    },
    stop() { const t = ctx.currentTime; g.gain.setTargetAtTime(0, t, 0.1); [o1, o2, am].forEach(o => o.stop(t + 0.5)); },
  };
}

// ---------- musik latar ----------
// Pola 16 langkah per bar. Dua lagu: santai (ruang tunggu) dan cepat (balapan).
const SONGS = {
  lobby: {
    bpm: 100,
    chords: [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]],
    bass: [45, 41, 36, 43],
    lead: [[76, -1, 72, -1, 69, -1, 72, 74, 76, -1, -1, 74, 72, -1, -1, -1], [72, -1, 69, -1, 65, -1, 69, 72, 74, -1, 72, -1, 69, -1, -1, -1], [67, -1, 72, -1, 76, -1, 79, -1, 76, -1, 72, -1, 74, -1, -1, -1], [74, -1, 71, -1, 67, -1, 71, 74, 79, -1, 78, -1, 74, -1, -1, -1]],
    drums: { k: [1, 0, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 0, 0], s: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 1], h: [0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0] },
    leadType: 'triangle', leadVol: 0.07,
  },
  race: {
    bpm: 142,
    chords: [[57, 61, 64], [52, 56, 59], [54, 57, 61], [50, 54, 57]],
    bass: [45, 40, 42, 38],
    lead: [[69, 73, 76, 73, 81, -1, 80, 78, 76, -1, 73, -1, 76, 78, 80, -1], [76, -1, 80, 83, 80, -1, 76, -1, 75, 76, 78, -1, 80, -1, 83, -1], [78, -1, 81, 85, 81, -1, 78, -1, 76, -1, 78, 81, 85, -1, 83, -1], [81, -1, 78, -1, 74, -1, 78, 81, 83, -1, 81, -1, 78, 76, 74, -1]],
    drums: { k: [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 0], s: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0], h: [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1] },
    leadType: 'square', leadVol: 0.045, bassType: 'sawtooth',
  },
};
let song = null, step = 0, nextT = 0, timer = null, speedUp = 1;
function drum(kind, t) {
  if (kind === 'k') { const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(45, t + 0.12); env(g, t, 0.003, 0.7, 0.2); o.connect(g); g.connect(music); o.start(t); o.stop(t + 0.3); }
  if (kind === 's') { const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = noiseBuf; f.type = 'bandpass'; f.frequency.value = 1800; f.Q.value = 0.7; env(g, t, 0.002, 0.45, 0.14); s.connect(f); f.connect(g); g.connect(music); s.start(t, Math.random()); s.stop(t + 0.2); const o = ctx.createOscillator(), og = ctx.createGain(); o.frequency.value = 190; env(og, t, 0.002, 0.25, 0.07); o.connect(og); og.connect(music); o.start(t); o.stop(t + 0.1); }
  if (kind === 'h') { const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = noiseBuf; f.type = 'highpass'; f.frequency.value = 7000; env(g, t, 0.001, 0.12, 0.04); s.connect(f); f.connect(g); g.connect(music); s.start(t, Math.random()); s.stop(t + 0.06); }
}
function voice(n, t, dur, type, vol) {
  const o = ctx.createOscillator(), g = ctx.createGain(); o.type = type; o.frequency.value = note(n);
  env(g, t, 0.01, vol, dur); o.connect(g); g.connect(music); o.start(t); o.stop(t + dur + 0.05);
}
function schedule() {
  if (!song) return;
  const sp = 60 / (song.bpm * speedUp) / 4;
  if (nextT < ctx.currentTime - 0.2) nextT = ctx.currentTime; // habis tersendat: jangan bunyikan semua nada yang terlewat sekaligus
  while (nextT < ctx.currentTime + 0.15) {
    const bar = Math.floor(step / 16) % 4, i = step % 16, t = nextT;
    for (const k of ['k', 's', 'h']) if (song.drums[k][i]) drum(k, t);
    if (i % 4 === 0 || (song === SONGS.race && i % 2 === 0)) voice(song.bass[bar] + (song === SONGS.race && i % 4 === 2 ? 12 : 0), t, sp * 1.8, song.bassType || 'triangle', 0.16);
    if (i === 0 || i === 8) song.chords[bar].forEach(n => voice(n + 12, t, sp * 7, 'triangle', 0.025));
    const ln = song.lead[bar][i]; if (ln > 0) voice(ln, t, sp * 1.6, song.leadType, song.leadVol);
    nextT += sp; step++;
  }
}
export function playMusic(name) {
  if (!ctx) return;
  if (song === SONGS[name]) return;
  song = SONGS[name] || null; step = 0; speedUp = 1; nextT = ctx.currentTime + 0.1;
  if (!timer) timer = setInterval(schedule, 40);
}
export function stopMusic() { song = null; }
export function musicFaster(on) { speedUp = on ? 1.12 : 1; }
export function duckMusic(on) { if (music) music.gain.setTargetAtTime(on ? 0.12 : 0.32, ctx.currentTime, 0.2); }
