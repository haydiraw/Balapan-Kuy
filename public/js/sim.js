// Hitungan balapan: mobil, tabrakan, lompatan, senjata, putaran.
// Posisi mobil disimpan sebagai jarak di lintasan (s) dan geser ke samping (off).
import { HALF, LW, LEN, LAPS, START_S, ITEM_ROWS, laneOff, hgt, fenced, at, ds, wrap } from './track.js';
import { botDrive } from './bot.js';

export const KINDS = ['rocket', 'oil', 'hammer', 'bolt', 'turbo', 'shield', 'magnet', 'tornado'];
const MAX_V = 80, ACC = 46, COAST = 16, BRAKE = 100, TURN = 1.9, GRAV = 75, CAR_R = 4.2;
const pick = () => KINDS[Math.floor(Math.random() * KINDS.length)];

export function createRace(slots, emit, botSlots = []) {
  const cars = slots.map((slot, i) => ({
    slot, i,
    s: START_S - 10, off: laneOff(i), h: 0, v: 0, kick: 0,
    y: hgt(START_S), vy: 0, air: false, pit: 0,
    spin: 0, spinV: 0, spinT: 0, slow: 0, boost: 0, shield: 0, pull: 0, pullOff: 0, safe: 0,
    fall: 0, held: null, keys: { l: false, r: false, g: false, f: false, b: false }, lastF: false, lastB: false,
    online: true, bot: botSlots.includes(slot), pace: 1, finished: null, cd: 0, x: 0, z: 0, a: 0,
  }));
  cars.forEach(c => Object.assign(c, at(c.s, c.off)));
  const items = [];
  ITEM_ROWS.forEach(row => { for (let l = 0; l < 4; l++) if (l !== row.empty) { const off = laneOff(l); items.push({ k: pick(), s: row.s, off, ...at(row.s, off), y: hgt(row.s), hide: 0 }); } });
  const race = { cars, items, rockets: [], tornados: [], slicks: [], waves: [], bolts: [], t: 0, state: 'count', countT: 3.5, firstFinish: null, over: false, bumpAt: {} };

  const progress = c => c.s - START_S;
  const order = () => [...cars].sort((a, b) => (a.finished ?? 1e9) - (b.finished ?? 1e9) || progress(b) - progress(a));
  race.order = order;
  race.lap = c => Math.min(LAPS, Math.max(1, Math.floor(progress(c) / LEN) + 1));
  race.progress = progress;
  const active = () => cars.filter(c => c.online && c.finished == null);
  const ahead = c => { const o = order().filter(x => x.online); const r = o.indexOf(c); return r > 0 ? o[r - 1] : null; };

  function hit(c, power = 1, by = 'crash') {
    if (c.fall || c.safe > 0) return false;
    if (c.boost > 0) return false;
    if (c.shield > 0) { c.shield = 0; emit('block', c); return false; }
    c.spinT = 0.9 + power * 0.3; c.spinV = (Math.random() < .5 ? -1 : 1) * (9 + power * 5);
    c.v *= 0.3; c.kick += (Math.random() - .5) * 30 * power;
    c.vy = 16 + power * 10; c.air = true; c.y += 0.5; c.cd = 1.2;
    emit('hit', c, { by, power });
    return true;
  }

  function fire(c) {
    const k = c.held; if (!k) return;
    c.held = null; emit('held', c);
    const tgt = ahead(c);
    if (k === 'rocket') { race.rockets.push({ owner: c, target: tgt, s: c.s + 6, off: c.off, y: c.y + 3, t: 0 }); emit('fire', c, { k }); }
    if (k === 'oil') { const s = c.s - 9; race.slicks.push({ owner: c, s, off: c.off, ...at(s, c.off), y: hgt(s), t: 0 }); if (race.slicks.length > 8) race.slicks.shift(); emit('fire', c, { k }); }
    if (k === 'hammer') {
      race.waves.push({ x: c.x, y: c.y, z: c.z, t: 0 }); emit('fire', c, { k });
      for (const e of cars) if (e !== c && Math.hypot(ds(e.s, c.s), e.off - c.off) < 30) hit(e, 1.3, 'hammer');
    }
    if (k === 'bolt') {
      const lead = order().find(x => x.online && x.finished == null);
      emit('fire', c, { k });
      if (lead && lead !== c) { race.bolts.push({ car: lead, t: 0 }); if (hit(lead, 0.8, 'bolt')) lead.slow = 3; }
    }
    if (k === 'tornado') {
      // muncul di belakang mobil paling buncit, menyapu sampai melewati yang terdepan
      const all = cars.filter(x => x.online && x.finished == null).map(x => x.s);
      race.tornados.push({ s: Math.min(c.s, ...all) - 45, end: Math.max(c.s, ...all) + 60, t: 0, done: new Set() });
      emit('fire', c, { k });
    }
    if (k === 'turbo') { c.boost = 2.2; emit('fire', c, { k }); }
    if (k === 'shield') { c.shield = 8; emit('fire', c, { k }); }
    if (k === 'magnet') {
      emit('fire', c, { k });
      if (tgt && tgt.shield <= 0) { tgt.pull = 1.6; tgt.pullOff = c.off; c.pull = -1.6; emit('pulled', tgt); }
      else if (tgt) { tgt.shield = 0; emit('block', tgt); }
    }
  }

  function respawn(c) {
    c.fall = 0; c.s -= 12; c.off = 0; c.h = 0; c.v = 18; c.kick = 0; c.spinT = 0; c.spin = 0; c.spinV = 0;
    c.y = hgt(c.s); c.vy = 0; c.air = false; c.safe = 2;
    emit('respawn', c);
  }

  function stepCar(c, dt) {
    const k = c.online && c.finished == null && race.state === 'race' ? c.keys : { l: false, r: false, g: false, f: false, b: false };
    if (k.f && !c.lastF && c.spinT <= 0 && !c.fall) fire(c);
    c.lastF = k.f;
    if (k.b && !c.lastB && c.v > 35 && !c.air && !c.fall) emit('brake', c);
    c.lastB = k.b;
    for (const t of ['slow', 'boost', 'shield', 'safe', 'cd']) c[t] = Math.max(0, c[t] - dt);
    c.pull += c.pull > 0 ? -dt : c.pull < 0 ? dt : 0;
    if (Math.abs(c.pull) < dt) c.pull = 0;

    // jatuh dari jalan yang tinggi
    if (c.fall) {
      c.fall += dt; c.vy -= GRAV * dt; c.y = Math.max(0.5, c.y + c.vy * dt);
      c.off += Math.sign(c.off) * 14 * dt; c.spin += 4 * dt;
      Object.assign(c, at(c.s, c.off));
      if (c.fall > 1.7) respawn(c);
      return;
    }

    let top = MAX_V * c.pace * (c.slow > 0 ? 0.5 : 1) * (c.boost > 0 ? 1.75 : 1) * (c.pull > 0 ? 0.55 : c.pull < 0 ? 1.15 : 1);
    if (Math.abs(c.off) > HALF - 3) top *= 0.8; // di atas kerb
    if (c.spinT > 0) {
      c.spinT -= dt; c.v = Math.max(0, c.v - 40 * dt); c.spin += c.spinV * dt; c.spinV *= 1 - 1.5 * dt;
      if (c.spinT <= 0) { c.spinV = 0; c.spin = Math.round(c.spin / (Math.PI * 2)) * Math.PI * 2; }
    } else {
      const gas = k.g || c.boost > 0;
      if (k.b) c.v = Math.max(0, c.v - BRAKE * (c.air ? 0.2 : 1) * dt);
      else if (gas) c.v = Math.min(top, c.v + ACC * (c.v < 20 ? 1.4 : 1) * dt * (c.boost > 0 ? 2.5 : 1));
      else c.v = Math.max(0, c.v - COAST * dt);
      if (c.v > top) c.v = Math.max(top, c.v - 60 * dt);
      const steer = k.x || (k.r ? 1 : 0) - (k.l ? 1 : 0); // x = joystik (-1..1)
      const grip = (c.air ? 0.35 : 1) * Math.min(1, 0.25 + c.v / 25);
      if (steer) c.h += steer * TURN * grip * dt;
      else c.h -= c.h * Math.min(1, 2.2 * dt);
      c.h = Math.max(-0.75, Math.min(0.75, c.h));
    }
    if (c.pull > 0) c.off += (c.pullOff - c.off) * Math.min(1, 2.5 * dt);

    const old = c.s;
    c.s += c.v * Math.cos(c.h) * dt;
    c.off += (c.v * Math.sin(c.h) + c.kick) * dt;
    c.kick *= 1 - Math.min(1, 3 * dt);

    // tepi jalan
    const lim = HALF - 2.4;
    if (Math.abs(c.off) > lim) {
      if (fenced(c.s) || c.air && Math.abs(c.off) < HALF + 2) {
        if (fenced(c.s)) {
          const hard = Math.abs(c.v * Math.sin(c.h) + c.kick);
          c.off = lim * Math.sign(c.off);
          c.h *= -0.3; c.kick = -c.kick * 0.4; c.v *= 1 - Math.min(0.5, 1.2 * dt + hard * 0.004);
          if (hard > 8) emit('wall', c, { hard });
        }
      } else if (Math.abs(c.off) > HALF + 1) {
        c.fall = 0.001; c.vy = 4; c.air = true; c.spinT = 0; emit('fall', c);
      }
    }


    // naik turun dan lompatan
    const g = hgt(c.s), va = c.v * Math.cos(c.h);
    if (c.air) {
      c.vy -= GRAV * dt; c.y += c.vy * dt;
      if (c.y <= g) { const land = -c.vy; c.y = g; c.air = false; c.vy = 0; if (land > 18) emit('land', c, { hard: land }); }
    } else {
      const ny = c.y + (c.vy - GRAV * dt) * dt;
      if (c.vy > 6 && ny > g + 0.05) { c.air = true; c.vy -= GRAV * dt; c.y = ny; emit('jump', c, { v: c.vy }); }
      else { c.vy = (hgt(c.s + 1) - hgt(c.s - 1)) / 2 * va; c.y = g; }
    }
    c.pit = c.air ? Math.max(-0.35, Math.min(0.35, c.vy * 0.01)) : Math.atan((hgt(c.s + 3) - hgt(c.s - 3)) / 6);
    Object.assign(c, at(c.s, c.off));

    // putaran
    const before = Math.floor((old - START_S) / LEN), after = Math.floor((c.s - START_S) / LEN);
    if (after > before && after >= 1 && c.finished == null) {
      if (after >= LAPS) { c.finished = race.t; if (race.firstFinish == null) race.firstFinish = race.t; emit('finish', c, { pos: cars.filter(x => x.finished != null).length }); }
      else emit('lap', c, { lap: after + 1, last: after + 1 === LAPS });
    }

    // ambil senjata
    if (!c.held && !c.fall) for (const it of race.items) {
      if (!it.hide && Math.abs(ds(it.s, c.s)) < 5 && Math.abs(it.off - c.off) < 5.5 && Math.abs(it.y - c.y) < 8) {
        it.hide = 5; c.held = it.k; emit('pickup', c, { k: it.k }); emit('held', c); break;
      }
    }
  }

  race.step = dt => {
    race.t += dt;
    if (race.state === 'count') {
      const before = Math.ceil(race.countT - 0.5);
      race.countT -= dt;
      const now = Math.ceil(race.countT - 0.5);
      if (now !== before) emit('count', null, { n: now });
      if (race.countT <= 0.5) { race.state = 'race'; race.t = 0; }
    }
    if (race.state === 'race') for (const c of cars) if (c.bot && c.finished == null) botDrive(race, c, dt);
    for (const c of cars) stepCar(c, dt);

    // tabrakan antar mobil
    for (let i = 0; i < cars.length; i++) for (let j = 0; j < i; j++) {
      const a = cars[i], b = cars[j];
      if (!a.online || !b.online || a.fall || b.fall || a.finished != null && b.finished != null) continue;
      if (Math.abs(a.y - b.y) > 5) continue;
      const dS = ds(a.s, b.s), dO = a.off - b.off, d = Math.hypot(dS, dO);
      if (d >= CAR_R * 2 || d < 1e-4) continue;
      const nS = dS / d, nO = dO / d, push = (CAR_R * 2 - d) / 2;
      a.s += nS * push; b.s -= nS * push; a.off += nO * push; b.off -= nO * push;
      const rel = (a.v * Math.sin(a.h) + a.kick) - (b.v * Math.sin(b.h) + b.kick);
      const side = Math.abs(nO) > 0.5;
      const power = side ? 22 + Math.abs(rel) * 0.9 : 10;
      a.kick += nO * power; b.kick -= nO * power;
      if (!side) { const fwd = nS > 0 ? a : b, back = nS > 0 ? b : a; fwd.v = Math.min(MAX_V * 1.1, fwd.v + 10); back.v *= 0.7; }
      for (const [c, o] of [[a, b], [b, a]]) {
        if (o.boost > 0 && c.boost <= 0) hit(c, 1.4, 'turbo');
        else if (side && c.cd <= 0) { c.spinV = (nO > 0 === (c === a) ? 1 : -1) * 7; c.spinT = Math.max(c.spinT, 0.35); c.cd = 0.8; }
      }
      const key = i * 4 + j;
      if (race.t - (race.bumpAt[key] ?? -9) > 0.3) race.bumpAt[key] = race.t, emit('bump', a, { other: b, power: Math.min(1, power / 40), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 + 2, z: (a.z + b.z) / 2 });
    }

    for (const it of race.items) if (it.hide > 0) { it.hide -= dt; if (it.hide <= 0) { it.hide = 0; it.k = pick(); } }
    for (const r of race.rockets) {
      r.t += dt; r.s += 150 * dt;
      if (r.target) { r.off += (r.target.off - r.off) * Math.min(1, 4 * dt); r.y += (r.target.y + 3 - r.y) * Math.min(1, 4 * dt); }
      else r.y = hgt(r.s) + 3;
      Object.assign(r, at(r.s, r.off));
      if (r.target && ds(r.s, r.target.s) > -3) { hit(r.target, 1.2, 'rocket'); emit('boom', r.target, { x: r.target.x, y: r.target.y + 2, z: r.target.z, big: true }); r.t = 99; }
      else if (!r.target) for (const c of cars) if (c !== r.owner && Math.abs(ds(r.s, c.s)) < 4 && Math.abs(r.off - c.off) < 5) { hit(c, 1.2, 'rocket'); emit('boom', c, { x: c.x, y: c.y + 2, z: c.z, big: true }); r.t = 99; }
      if (r.t > 2.5 && r.t < 99) { emit('boom', null, { x: r.x, y: r.y, z: r.z, big: true }); r.t = 99; }
    }
    race.rockets = race.rockets.filter(r => r.t < 99);
    for (const w of race.tornados) {
      w.t += dt; w.s += 150 * dt;
      Object.assign(w, at(w.s, Math.sin(w.t * 5) * HALF * 0.5)); w.y = hgt(w.s);
      // semua mobil yang tersapu terangkat, termasuk yang mengeluarkannya; tameng dan turbo tidak menolong
      for (const c of cars) if (!w.done.has(c) && c.online && !c.fall && c.safe <= 0 && c.finished == null && c.s <= w.s && c.s > w.s - 12) {
        w.done.add(c);
        c.air = true; c.vy = 46; c.y += 1; c.v *= 0.55; c.h = 0; c.kick = 0; c.boost = 0;
        c.spinT = 1.3; c.spinV = 14; c.cd = 1.3;
        emit('twist', c); emit('hit', c, { by: 'tornado', quiet: true });
      }
    }
    race.tornados = race.tornados.filter(w => w.s < w.end);
    for (const o of race.slicks) {
      o.t += dt;
      for (const c of cars) if (!c.air && !c.fall && (c !== o.owner || o.t > 1.5) && Math.abs(ds(o.s, c.s)) < 5 && Math.abs(o.off - c.off) < 6 && c.spinT <= 0) {
        if (c.boost > 0) continue;
        if (c.shield > 0) { c.shield = 0; emit('block', c); o.t = 99; continue; }
        c.spinT = 1.1; c.spinV = 10 * (Math.random() < .5 ? -1 : 1); c.v *= 0.5; o.t = 99; emit('slip', c); emit('hit', c, { by: 'oil', power: 0.6, quiet: true });
      }
    }
    race.slicks = race.slicks.filter(o => o.t < 20);
    race.waves.forEach(w => w.t += dt); race.waves = race.waves.filter(w => w.t < 0.6);
    race.bolts.forEach(b => b.t += dt); race.bolts = race.bolts.filter(b => b.t < 0.5);

    // selesai: semua finis, atau 15 detik setelah juara
    if (race.state === 'race' && !race.over) {
      const left = active().length;
      if (race.firstFinish != null && (left === 0 || race.t - race.firstFinish > 15)) { race.over = true; emit('over'); }
      else if (race.firstFinish == null && cars.every(c => !c.online)) { race.over = true; emit('over'); }
    }
  };
  race.timeLeft = () => race.firstFinish == null ? null : Math.max(0, 15 - (race.t - race.firstFinish));
  return race;
}
export { LW };
