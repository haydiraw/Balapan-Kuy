// Otak mobil komputer. Hasilnya berupa tombol (kiri, kanan, gas, tembak), sama seperti dari HP.
import { HALF, LW, laneOff, fenced, ds } from './track.js';

export function botDrive(race, c, dt) {
  const b = c.brain ??= { lane: c.i % 4, laneT: 0, wait: 0, held: 0, skill: 0.88 + Math.random() * 0.08 };

  // sesekali pindah lajur supaya tidak kaku
  b.laneT -= dt;
  if (b.laneT <= 0) { b.lane = Math.floor(Math.random() * 4); b.laneT = 2 + Math.random() * 4; }
  let goal = laneOff(b.lane);

  // belum punya senjata: incar yang terdekat di depan
  if (!c.held) {
    let best = null, score = 1e9;
    for (const it of race.items) {
      const d = ds(it.s, c.s);
      if (it.hide || d < 6 || d > 70) continue;
      const sc = d + Math.abs(it.off - c.off) * 2;
      if (sc < score) { best = it; score = sc; }
    }
    if (best) goal = best.off;
  }

  // hindari oli di depan
  for (const o of race.slicks) {
    const d = ds(o.s, c.s);
    if (d > 0 && d < 35 && Math.abs(o.off - goal) < 8) goal += o.off > 0 ? -LW : LW;
  }

  // di jalan tanpa pagar, jangan dekat tepi
  const open = !fenced(c.s) || !fenced(c.s + 25) || !fenced(c.s + 50);
  const lim = open ? HALF - 11 : HALF - 6;
  goal = Math.max(-lim, Math.min(lim, goal));

  const want = Math.max(-0.4, Math.min(0.4, (goal - c.off) * 0.035));
  c.keys.l = c.h > want + 0.05;
  c.keys.r = c.h < want - 0.05;
  c.keys.g = true;

  // lebih santai kalau jauh di depan pemain, lebih ngebut kalau tertinggal
  const lead = Math.max(...race.cars.filter(x => !x.bot).map(race.progress));
  const gap = race.progress(c) - lead;
  c.pace = b.skill * (gap > 120 ? 0.9 : gap < -150 ? 1.1 : 1);

  // senjata
  c.keys.f = false;
  if (!c.held) { b.held = 0; return; }
  b.held += dt; b.wait -= dt;
  if (b.held < 0.8 || b.wait > 0 || c.lastF) return;
  const near = (from, to) => race.cars.some(x => x !== c && x.online && !x.fall && ds(x.s, c.s) > from && ds(x.s, c.s) < to);
  const use = {
    rocket: () => near(5, 150), magnet: () => near(10, 150),
    hammer: () => near(-25, 25), oil: () => near(-60, -5),
    bolt: () => race.order()[0] !== c, tornado: () => near(10, 300), turbo: () => !open, shield: () => true,
  }[c.held]();
  if (use || b.held > 9 && c.held !== 'bolt') { c.keys.f = true; b.wait = 0.5; }
}
