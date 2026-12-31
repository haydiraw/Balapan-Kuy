// Mode "layar masing-masing": HP menggambar balapannya sendiri dari keadaan yang dikirim server.
import { createWorld } from './world.js';
import { S, LAPS, START_S, at } from './track.js';
import * as A from './audio.js';
import { createJam } from './jam.js';
import { createIrama } from './irama.js';

const $ = id => document.getElementById(id);
const { COLORS, WEAPONS } = window.BM;
const KINDS = Object.keys(WEAPONS); // urutannya sama dengan KINDS di sim.js
const AHEAD = 100; // ms; kalau kiriman telat, gerakan diteruskan paling lama segini
let jam = createJam(), irama = createIrama(), scale = 1;

let world = null, race = null, buf = [], engine = null, me = 0, names = [], lastT = 0, raf = 0, timers = {};

export function unlock() { A.unlock(); }
export function toggleMute() { A.unlock(); A.setMuted(!A.isMuted()); return A.isMuted(); }
export const isMuted = () => A.isMuted();

export function start(init) {
  stop();
  if (!world) world = createWorld($('gl3d'), { low: true });
  me = init.me; names = init.cars.map(c => c.name);
  const cars = init.cars.map((c, i) => ({ ...c, i, x: 0, y: 0, z: 0, a: 0, h: 0, spin: 0, pit: 0, kick: 0, spinT: 0, safe: 0, boost: 0, shield: 0, online: true, s: START_S, off: 0, v: 0, lap: 1, finished: false, gas: false }));
  const items = init.items.map(p => ({ ...p, k: KINDS[0], hide: true }));
  race = { cars, items, rockets: [], tornados: [], slicks: [], waves: [], bolts: [], order: cars.map((c, i) => i), left: null, over: false, state: 'count' };
  world.setCars(cars, names); world.setItems(items);
  engine = A.makeEngine(0);
  A.playMusic('race'); A.duckMusic(true);
  for (const id of ['sCount', 'sBig', 'sBanner']) say(id, '');
  lastT = performance.now(); rec = { frames: 0, slow: 0, worst: 0, gap: 0, at: lastT, snapAt: 0, begin: lastT }; jam = createJam(); irama = createIrama(); scale = 1; world.setScale(1);
  raf = requestAnimationFrame(frame);
}

export function stop() {
  cancelAnimationFrame(raf);
  engine?.stop(); engine = null;
  if (race) { A.musicFaster(false); A.stopMusic(); }
  race = null; buf = [];
}

// catatan sejak laporan terakhir
let rec = { frames: 0, slow: 0, worst: 0, gap: 0, at: 0, snapAt: 0, begin: 0 };
export function report() {
  if (!race) return null;
  const now = performance.now(), sec = (now - rec.at) / 1000;
  const out = { detik: Math.round((now - rec.begin) / 1000), fps: Math.round(rec.frames / sec), macetGambar: rec.slow, gambarTerlama: Math.round(rec.worst), jeda: Math.round(jam.delay), kirimanTerlama: Math.round(rec.gap), tajam: scale, suara: A.isMuted() ? 0 : 1, layar: $('gl3d').width };
  Object.assign(rec, { frames: 0, slow: 0, worst: 0, gap: 0, at: now });
  return out;
}

export function snap(m) {
  if (!race) return;
  const now = performance.now();
  if (rec.snapAt) rec.gap = Math.max(rec.gap, now - rec.snapAt);
  rec.snapAt = now;
  // waktu memakai jam server, jadi kiriman yang datang tidak teratur lewat WiFi tidak membuat gerakan tersendat
  jam.arrive(m.ts, performance.now());
  buf.push({ at: m.ts, m });
  if (buf.length > 16) buf.shift();
  for (const [type, i, d] of m.ev) event(type, i, d);
}

function say(id, text, ms) {
  const e = $(id); e.textContent = text;
  clearTimeout(timers[id]);
  if (text && ms) timers[id] = setTimeout(() => { e.textContent = ''; }, ms);
}

function event(type, i, d) {
  const mine = i === me, c = race.cars[i];
  const own = fn => { if (mine) fn(); };
  if (type === 'bump') world.fx('bump', d.x, d.y, d.z, d.power, [c, race.cars[d.other]].filter(Boolean));
  else if (type === 'boom') world.fx('boom', d.x, d.y, d.z);
  else if (type === 'wall') world.fx('wall', c.x, c.y + 1.5, c.z, Math.min(1, d.hard / 30), [c]);
  else if (type === 'hit' && !d.quiet) world.fx('hit', c.x, c.y + 2, c.z, 1, [c]);
  else if (type === 'land') world.fx('land', c.x, c.y + 0.6, c.z, Math.min(1, d.hard / 40), [c]);
  switch (type) {
    case 'count':
      say('sCount', d.n > 0 ? String(d.n) : 'GAS!', d.n === 0 ? 900 : 0); A.SFX.count(d.n);
      if (d.n === 0) A.duckMusic(false);
      break;
    case 'hit': own(() => { if (!d.quiet) A.SFX.crash(0); }); if (!d.quiet) world.addBoom(c.x, c.y + 2, c.z, false); break;
    case 'bump': if (mine || d.other === me) A.SFX.bump(0, d.power); if (d.power > 0.6) world.addBoom(d.x, d.y, d.z, false); break;
    case 'wall': own(() => A.SFX.wall(0)); break;
    case 'block': own(() => { A.SFX.block(0); say('sBig', 'TAMENG!', 700); }); break;
    case 'pickup': own(() => A.SFX.pickup(0)); break;
    case 'fire': if (d.k === 'tornado') say('sBanner', 'TORNADO!', 1400); if (mine || d.k === 'tornado') A.SFX[d.k]?.(0); break;
    case 'boom': A.SFX.boom(0, d.big); world.addBoom(d.x, d.y, d.z, true); break;
    case 'slip': own(() => { A.SFX.slip(0); say('sBig', 'LICIN!', 800); }); break;
    case 'twist': own(() => say('sBig', 'TERANGKAT!', 1100)); break;
    case 'pulled': own(() => say('sBig', 'DITARIK!', 800)); break;
    case 'brake': own(() => A.SFX.brake(0)); break;
    case 'jump': own(() => A.SFX.jump(0)); break;
    case 'land': own(() => A.SFX.land(0, d.hard)); break;
    case 'fall': own(() => { A.SFX.fall(0); say('sBig', 'JATUH!', 1400); }); break;
    case 'respawn': own(() => A.SFX.respawn(0)); break;
    case 'lap': own(() => { A.SFX.lap(d.last); say('sBig', d.last ? 'PUTARAN TERAKHIR!' : `PUTARAN ${d.lap}`, 1300); if (d.last) A.musicFaster(true); }); break;
    case 'finish':
      if (mine) say('sBig', d.pos === 1 ? 'JUARA 1!' : `FINIS KE-${d.pos}`);
      if (d.pos === 1) { A.SFX.finish(); A.SFX.crowd(); if (!mine) say('sBanner', `${names[i]} JUARA!`, 2500); }
      break;
  }
}

// ---------- gerakan halus di antara dua kiriman ----------
const lerp = (a, b, t) => a + (b - a) * t;
const turn = (a, b, t) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * t;
const obj = ([x, y, z, extra]) => ({ x, y, z, extra });

function apply(now, dt) {
  const want = jam.time(now, dt);
  let k = buf.length - 1;
  while (k > 0 && buf[k - 1].at >= want) k--;
  const B = buf[k], Aa = buf[k - 1] || B;
  const t = B.at > Aa.at ? Math.max(0, Math.min(1 + AHEAD / (B.at - Aa.at), (want - Aa.at) / (B.at - Aa.at))) : 1;
  const m = B.m;
  race.cars.forEach((c, i) => {
    let p = Aa.m.c[i]; const q = m.c[i];
    if (Math.hypot(q[0] - p[0], q[2] - p[2]) > 20) p = q; // dipindahkan (hidup lagi), jangan diteruskan
    c.x = lerp(p[0], q[0], t); c.y = lerp(p[1], q[1], t); c.z = lerp(p[2], q[2], t);
    c.a = turn(p[3], q[3], t); c.h = lerp(p[4], q[4], t); c.spin = turn(p[5], q[5], t); c.pit = lerp(p[6], q[6], t); c.kick = q[7];
    c.spinT = q[8]; c.safe = q[9]; c.boost = q[10]; c.shield = q[11]; c.online = !!q[12];
    c.s = lerp(p[13], q[13], t); c.off = lerp(p[14], q[14], t); c.v = q[15]; c.lap = q[16]; c.finished = !!q[17]; c.gas = !!q[18];
  });
  race.items.forEach((it, i) => { it.hide = m.it[i] < 0; if (!it.hide) it.k = KINDS[m.it[i]]; });
  race.rockets = m.r.map(o => { const r = obj(o); r.a = r.extra; return r; });
  race.tornados = m.w.map(obj);
  race.slicks = m.o.map(o => { const r = obj(o); r.t = r.extra; return r; });
  race.waves = m.h.map(o => { const r = obj(o); r.t = r.extra; return r; });
  race.bolts = m.b.map(([bt, i]) => ({ t: bt, car: race.cars[i] }));
  race.order = m.order; race.left = m.left; race.over = m.over; race.state = m.st;
}
function frame(now) {
  raf = requestAnimationFrame(frame);
  if (!irama.tick(now)) return; // belum giliran gambar
  if (irama.scale !== scale) world.setScale(scale = irama.scale);
  rec.frames++; rec.worst = Math.max(rec.worst, now - lastT); if (now - lastT > 40) rec.slow++;
  const dt = Math.min(0.05, (now - lastT) / 1000); lastT = now;
  if (!race || !buf.length) return;
  apply(performance.now(), dt);
  world.update(race, dt);
  const c = race.cars[me];
  engine?.set(c.v, c.gas, c.boost > 0);
  world.render(race, [[0, 0, 1, 1]], [me]);
  hud(); drawMap();
}

function hud() {
  const c = race.cars[me];
  const set = (id, v) => { const e = $(id); if (e.textContent !== v) e.textContent = v; };
  set('sFps', `${irama.fps} fps · jeda ${Math.round(jam.delay)} ms${scale < 1 ? ` · tajam ${scale * 100}%` : ''}`);
  set('sPos', `${race.order.indexOf(me) + 1}/${race.cars.length}`);
  set('sLap', c.finished ? 'Selesai' : `Putaran ${c.lap}/${LAPS}`);
  set('sTimer', race.left != null && !race.over ? `Sisa waktu ${Math.ceil(race.left)} detik` : '');
}

// ---------- peta kecil ----------
const mg = $('sMap').getContext('2d');
const xs = S.map(p => p.x), zs = S.map(p => p.z);
const bx = [Math.min(...xs) - 30, Math.max(...xs) + 30], bz = [Math.min(...zs) - 30, Math.max(...zs) + 30];
const ms = Math.min(240 / (bx[1] - bx[0]), 135 / (bz[1] - bz[0]));
const mx = x => 120 + (x - (bx[0] + bx[1]) / 2) * ms, mz = z => 67 + (z - (bz[0] + bz[1]) / 2) * ms;
const base = document.createElement('canvas'); base.width = 240; base.height = 135;
{
  const mg = base.getContext('2d'); mg.lineJoin = 'round';
  mg.beginPath(); S.forEach(p => mg.lineTo(mx(p.x), mz(p.z))); mg.closePath();
  mg.lineWidth = 16; mg.strokeStyle = '#3b2314'; mg.stroke(); mg.lineWidth = 12; mg.strokeStyle = '#cdb892'; mg.stroke();
  const f = at(START_S, 0); mg.fillStyle = '#fff'; mg.fillRect(mx(f.x) - 2, mz(f.z) - 7, 4, 14);
}
function drawMap() {
  mg.clearRect(0, 0, 240, 135); mg.drawImage(base, 0, 0);
  for (const i of [...race.order].reverse()) {
    const c = race.cars[i];
    mg.beginPath(); mg.arc(mx(c.x), mz(c.z), i === me ? 9 : 7, 0, Math.PI * 2);
    mg.fillStyle = COLORS[c.slot].hex; mg.fill(); mg.lineWidth = 3; mg.strokeStyle = '#fff'; mg.stroke();
  }
}
