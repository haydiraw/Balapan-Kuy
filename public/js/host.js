// Layar besar: ruang tunggu, balapan, hasil.
import { createRace } from './sim.js';
import { createWorld } from './world.js';
import { S, LEN, LAPS, START_S, at } from './track.js';
import * as A from './audio.js';

const $ = id => document.getElementById(id);
const { COLORS, icon, car, esc } = window.BM;
let ws = null, code = null, players = [], hostSlot = null, view = 'intro', retry = 500;
let vsBot = false, names = [], race = null, world = null, rects = [], engines = [], lastStatus = 0, raceSlots = [];

function show(id) { view = id; document.querySelectorAll('.view').forEach(v => v.classList.toggle('on', v.id === id)); }
function send(m) { if (ws && ws.readyState === 1) ws.send(JSON.stringify(m)); }
const toSlot = (slot, m) => send({ t: 'to', slot, m });

// ---------- tombol ----------
$('openBtn').onclick = () => { A.unlock(); A.SFX.click(); $('openBtn').disabled = true; $('introMsg').textContent = 'Membuka ruang...'; connect(); };
$('startBtn').onclick = () => { A.SFX.click(); startRace(false); };
$('botBtn').onclick = () => { A.SFX.click(); startRace(true); };
$('againBtn').onclick = () => { A.SFX.click(); startRace(); };
$('quitBtn').onclick = () => { A.SFX.click(); toLobby(); };
const showQuit = on => { $('quitBtn').hidden = !on; document.querySelector('.tools').classList.toggle('alert', on); };
$('lobbyBtn').onclick = () => { A.SFX.click(); toLobby(); };
const muteLabel = () => { $('muteBtn').textContent = A.isMuted() ? 'Suara: mati' : 'Suara: nyala'; $('muteBtn').setAttribute('aria-pressed', A.isMuted()); };
$('muteBtn').onclick = () => { A.unlock(); A.setMuted(!A.isMuted()); muteLabel(); };
muteLabel();
$('fullBtn').onclick = () => { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen?.(); };
addEventListener('keydown', e => { if (e.key === 'm' || e.key === 'M') $('muteBtn').click(); });

// ---------- sambungan ----------
function connect() {
  ws = new WebSocket(BM.wsUrl());
  ws.onopen = () => {
    retry = 500; $('conn').style.display = 'none';
    const saved = JSON.parse(sessionStorage.getItem('bm-room') || 'null');
    send({ t: 'host', code: saved?.code, secret: saved?.secret });
  };
  ws.onmessage = e => { let m; try { m = JSON.parse(e.data); } catch { return; } handle(m); };
  ws.onclose = () => {
    $('conn').textContent = 'Sambungan ke server putus. Menyambung ulang...'; $('conn').style.display = 'block';
    setTimeout(connect, retry); retry = Math.min(retry * 2, 5000);
  };
}

async function joinBase() {
  if (['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)) {
    try { const i = await (await fetch('/api/info')).json(); if (i.lan) return `http://${i.lan}:${location.port || i.port}`; } catch { /* pakai alamat ini */ }
  }
  return location.origin;
}

async function handle(m) {
  switch (m.t) {
    case 'room': {
      const fresh = code !== m.code;
      code = m.code;
      sessionStorage.setItem('bm-room', JSON.stringify({ code: m.code, secret: m.secret }));
      $('codeText').textContent = code;
      const url = `${await joinBase()}/hp?r=${code}`;
      const q = qrcode(0, 'M'); q.addData(url); q.make();
      $('qr').innerHTML = q.createSvgTag({ scalable: true, margin: 0 });
      $('qr').setAttribute('aria-label', 'QR untuk bergabung: ' + url);
      $('joinUrl').textContent = url.replace(/^https?:\/\//, '');
      if (fresh || view === 'intro' || view === 'lobby') toLobby(true);
      else if (view === 'race' && race) { // server tersambung lagi di tengah balapan
        send({ t: 'phase', phase: 'race' });
        race.cars.forEach(c => { toSlot(c.slot, { t: 'race' }); toSlot(c.slot, { t: 'held', w: c.held }); });
      } else if (view === 'finish') send({ t: 'phase', phase: 'finish' });
      break;
    }
    case 'players': {
      const before = new Set(players.filter(Boolean).map(p => p.slot));
      players = m.players; hostSlot = m.hostSlot;
      const now = new Set(players.filter(Boolean).map(p => p.slot));
      if (view === 'lobby') { if ([...now].some(s => !before.has(s))) A.SFX.join(); else if ([...before].some(s => !now.has(s))) A.SFX.leave(); }
      drawSlots();
      break;
    }
    case 'online':
      if (race) {
        const c = race.cars.find(c => c.slot === m.slot);
        if (c) { c.online = m.on; if (!m.on) c.keys = { l: false, r: false, g: false, f: false, b: false }; }
        if (m.on && c) { toSlot(m.slot, { t: 'race' }); toSlot(m.slot, { t: 'held', w: c.held }); }
      }
      break;
    case 'in':
      if (race && m.k) { const c = race.cars.find(c => c.slot === m.slot); if (c) c.keys = { x: Math.max(-1, Math.min(1, +m.k.x || 0)), l: !!m.k.l, r: !!m.k.r, g: !!m.k.g, f: !!m.k.f, b: !!m.k.b }; }
      break;
    case 'cmd':
      if (m.c === 'start' && view === 'lobby') startRace(false);
      if (m.c === 'bot' && view === 'lobby') startRace(true);
      if (m.c === 'again' && view === 'finish') startRace();
      if (m.c === 'lobby' && view === 'finish') toLobby();
      break;
  }
}

// ---------- ruang tunggu ----------
function drawSlots() {
  const list = [0, 1, 2, 3].map(i => players[i]);
  $('slots').innerHTML = list.map((p, i) => p
    ? `<div class="slot full card${p.connected ? '' : ' off'}">${i === hostSlot ? '<span class="tag">Tuan rumah</span>' : ''}${car(COLORS[i].hex)}<span class="who" style="color:${COLORS[i].hex}">${esc(p.name)}</span><small>${p.connected ? 'Siap' : 'Menyambung...'}</small></div>`
    : '<div class="slot empty"></div>').join('');
  const n = list.filter(p => p && p.connected).length;
  $('startBtn').disabled = n < 2;
  $('botBtn').disabled = n < 1 || list.every(p => p);
  $('lobbyMsg').textContent = n < 1 ? '0 dari 4 pemain. Scan QR untuk ikut.' : n < 2 ? '1 dari 4 pemain. Ajak teman, atau lawan komputer.' : `${n} dari 4 pemain. Siap dimulai!`;
}
function toLobby(quiet) {
  endRace();
  show('lobby'); send({ t: 'phase', phase: 'lobby' }); drawSlots();
  A.playMusic('lobby'); A.duckMusic(false);
}

// ---------- balapan ----------
function layout(n) {
  rects = n === 1 ? [[0, 0, 1, 1]] : n === 2 ? [[0, 0, 1, 0.5], [0, 0.5, 1, 0.5]] : [[0, 0, 0.5, 0.5], [0.5, 0, 0.5, 0.5], [0, 0.5, 0.5, 0.5], [0.5, 0.5, 0.5, 0.5]].slice(0, n);
  const map = $('map').style;
  Object.assign(map, n === 1 ? { left: '81.5%', top: '78%', width: '17%', height: '18%' } : n === 3 ? { left: '52%', top: '54%', width: '46%', height: '42%' } : n === 2 ? { left: '81.5%', top: '41%', width: '17%', height: '18%' } : { left: '41.5%', top: '41%', width: '17%', height: '18%' });
}
const pan = i => rects.length > 2 && rects[i] ? (rects[i][0] > 0 ? 0.55 : -0.55) : 0;

function startRace(withBot = vsBot) {
  const humans = players.filter(p => p && p.connected).map(p => p.slot);
  if (humans.length < (withBot ? 1 : 2)) return;
  vsBot = withBot;
  // kursi yang kosong diisi komputer; pemain manusia selalu di urutan depan
  const bots = withBot ? [0, 1, 2, 3].filter(i => !players[i]) : [];
  const slots = [...humans, ...bots], n = humans.length;
  names = [];
  humans.forEach(s => { names[s] = players[s].name; });
  bots.forEach((s, i) => { names[s] = `Komputer ${i + 1}`; });
  endRace();
  raceSlots = slots;
  if (!world) world = createWorld($('gl'));
  race = createRace(slots, onEvent, bots);
  world.setCars(race.cars, slots.map(s => names[s])); world.setItems(race.items);
  layout(n);
  $('hud').innerHTML = race.cars.slice(0, n).map((c, i) => `<div class="q${n > 2 && i % 2 ? ' r' : ''}" data-i="${i}"><div class="zap"></div><div class="hit"></div><div class="nm" style="background:${COLORS[c.slot].hex}">${esc(names[c.slot])}</div><div class="lp"></div><div class="ps"></div><div class="wp no"></div><div class="big"></div></div>`).join('');
  [...$('hud').children].forEach((q, i) => { const r = rects[i]; Object.assign(q.style, { left: r[0] * 100 + '%', top: r[1] * 100 + '%', width: r[2] * 100 + '%', height: r[3] * 100 + '%' }); });
  show('race'); send({ t: 'phase', phase: 'race' });
  send({ t: 'all', m: { t: 'race' } });
  A.playMusic('race'); A.duckMusic(true);
  engines = race.cars.map((c, i) => A.makeEngine(pan(i)));
  $('count').textContent = '3'; A.SFX.count(3);
  $('timer').style.display = 'none';
  last = performance.now();
}
function endRace() {
  showQuit(false);
  engines.forEach(e => e && e.stop()); engines = [];
  race = null;
}

function quad(c) { return $('hud').children[race.cars.indexOf(c)]; }
function flashQuad(c, cls, ms = 300) {
  const q = quad(c); if (!q) return; const e = q.querySelector('.' + cls); if (!e) return;
  e.style.transition = 'none'; e.style.opacity = cls === 'zap' ? 0.8 : 1;
  requestAnimationFrame(() => { e.style.transition = `opacity ${ms}ms`; e.style.opacity = 0; });
}
function bigText(c, text, ms = 1100) {
  const q = quad(c); if (!q) return; const b = q.querySelector('.big'); b.textContent = text; b.classList.add('on');
  clearTimeout(b._t); if (ms) b._t = setTimeout(() => b.classList.remove('on'), ms);
}
let bannerT = 0;
function banner(text, ms = 1600) { const b = $('banner'); b.textContent = text; b.classList.add('on'); clearTimeout(bannerT); bannerT = setTimeout(() => b.classList.remove('on'), ms); }

function onEvent(type, c, d = {}) {
  const i = c ? race.cars.indexOf(c) : -1, p = i >= 0 ? pan(i) : 0;
  // percikan untuk semua mobil, termasuk komputer
  if (type === 'bump') world.fx('bump', d.x, d.y, d.z, d.power, [c, d.other]);
  else if (type === 'boom') world.fx('boom', d.x, d.y, d.z);
  else if (type === 'wall') world.fx('wall', c.x, c.y + 1.5, c.z, Math.min(1, d.hard / 30), [c]);
  else if (type === 'hit' && !d.quiet) world.fx('hit', c.x, c.y + 2, c.z, 1, [c]);
  else if (type === 'land') world.fx('land', c.x, c.y + 0.6, c.z, Math.min(1, d.hard / 40), [c]);
  if (c?.bot && ['wall', 'jump', 'land', 'pickup', 'respawn'].includes(type)) return;
  switch (type) {
    case 'count':
      $('count').textContent = d.n > 0 ? d.n : 'GAS!'; A.SFX.count(d.n);
      if (d.n === 0) { A.duckMusic(false); setTimeout(() => { if ($('count').textContent === 'GAS!') $('count').textContent = ''; }, 900); send({ t: 'all', m: { t: 'status', text: 'GAS!' } }); }
      break;
    case 'hit':
      if (!d.quiet) A.SFX.crash(p);
      flashQuad(c, 'hit', 500); toSlot(c.slot, { t: 'hit' });
      if (d.by === 'bolt') flashQuad(c, 'zap', 400);
      if (!d.quiet) world.addBoom(c.x, c.y + 2, c.z, false);
      break;
    case 'bump': A.SFX.bump(p, d.power); if (d.power > 0.6) { world.addBoom(d.x, d.y, d.z, false); toSlot(c.slot, { t: 'hit' }); toSlot(d.other.slot, { t: 'hit' }); } break;
    case 'wall': A.SFX.wall(p); break;
    case 'block': A.SFX.block(p); bigText(c, 'TAMENG!', 700); break;
    case 'pickup': A.SFX.pickup(p); break;
    case 'held': toSlot(c.slot, { t: 'held', w: c.held }); { const w = quad(c)?.querySelector('.wp'); if (w) { w.innerHTML = icon(c.held); w.classList.toggle('no', !c.held); } } break;
    case 'fire': if (d.k === 'tornado') banner('TORNADO!', 1400); ({ rocket: A.SFX.rocket, oil: A.SFX.oil, hammer: A.SFX.hammer, bolt: A.SFX.bolt, turbo: A.SFX.turbo, shield: A.SFX.shield, magnet: A.SFX.magnet, tornado: A.SFX.tornado })[d.k](p); break;
    case 'boom': A.SFX.boom(p, d.big); world.addBoom(d.x, d.y, d.z, true); break;
    case 'slip': A.SFX.slip(p); bigText(c, 'LICIN!', 800); break;
    case 'twist': bigText(c, 'TERANGKAT!', 1100); break;
    case 'pulled': bigText(c, 'DITARIK!', 800); break;
    case 'brake': A.SFX.brake(p); break;
    case 'jump': A.SFX.jump(p); break;
    case 'land': A.SFX.land(p, d.hard); break;
    case 'fall': A.SFX.fall(p); bigText(c, 'JATUH!', 1400); toSlot(c.slot, { t: 'hit' }); break;
    case 'respawn': A.SFX.respawn(p); break;
    case 'lap':
      if (!c.bot) A.SFX.lap(d.last); bigText(c, d.last ? 'PUTARAN TERAKHIR!' : `PUTARAN ${d.lap}`, 1300);
      if (d.last && race.cars.filter(x => race.lap(x) === LAPS).length === 1) { A.musicFaster(true); banner('PUTARAN TERAKHIR!'); }
      break;
    case 'finish':
      bigText(c, d.pos === 1 ? 'JUARA 1!' : `FINIS KE-${d.pos}`, 0);
      if (d.pos === 1) { A.SFX.finish(); A.SFX.crowd(); banner(`${names[c.slot]} JUARA!`, 2500); }
      else if (!c.bot) A.SFX.lap(true);
      toSlot(c.slot, { t: 'status', text: d.pos === 1 ? 'Kamu juara 1!' : `Finis ke-${d.pos}` });
      break;
    case 'over': setTimeout(showResults, 1600); break;
  }
}

function showResults() {
  if (!race) return;
  const o = race.order(), fmt = t => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
  const rows = o.map(c => ({ c, name: names[c.slot], time: c.finished != null ? fmt(c.finished) : 'Belum finis' }));
  const win = rows[0].c.finished != null ? rows[0] : null;
  $('winTitle').textContent = win ? `${win.name.toUpperCase()} JUARA!` : 'BALAPAN SELESAI';
  $('results').innerHTML = rows.map((r, i) => `<div class="row${i || !win ? '' : ' win'}">${i + 1}<i style="background:${COLORS[r.c.slot].hex}"></i><span>${esc(r.name)}</span><small>${r.time}</small></div>`).join('');
  const list = rows.map(r => r.name + (r.c.finished != null ? '' : ' (belum finis)'));
  rows.forEach((r, i) => !r.c.bot && toSlot(r.c.slot, { t: 'result', pos: r.c.finished != null ? i + 1 : 0, list }));
  endRace();
  show('finish'); send({ t: 'phase', phase: 'finish' });
  A.playMusic('lobby'); A.musicFaster(false);
}

// ---------- peta kecil ----------
const mg = $('map').querySelector('canvas').getContext('2d');
let xs = S.map(p => p.x), zs = S.map(p => p.z);
const bx = [Math.min(...xs) - 30, Math.max(...xs) + 30], bz = [Math.min(...zs) - 30, Math.max(...zs) + 30];
const ms = Math.min(480 / (bx[1] - bx[0]), 270 / (bz[1] - bz[0]));
const mx = x => 240 + (x - (bx[0] + bx[1]) / 2) * ms, mz = z => 135 + (z - (bz[0] + bz[1]) / 2) * ms;
function drawMap() {
  mg.clearRect(0, 0, 480, 270); mg.lineJoin = 'round';
  mg.beginPath(); S.forEach(p => mg.lineTo(mx(p.x), mz(p.z))); mg.closePath();
  mg.lineWidth = 34; mg.strokeStyle = '#3b2314'; mg.stroke(); mg.lineWidth = 26; mg.strokeStyle = '#cdb892'; mg.stroke();
  const f = at(START_S, 0); mg.save(); mg.translate(mx(f.x), mz(f.z)); mg.rotate(f.a); mg.fillStyle = '#fff'; mg.fillRect(-3, -15, 6, 30); mg.restore();
  for (const c of [...race.order()].reverse()) { mg.beginPath(); mg.arc(mx(c.x), mz(c.z), 15, 0, Math.PI * 2); mg.fillStyle = COLORS[c.slot].hex; mg.globalAlpha = c.online ? 1 : 0.4; mg.fill(); mg.globalAlpha = 1; mg.lineWidth = 5; mg.strokeStyle = '#fff'; mg.stroke(); }
}

// ---------- HUD ----------
function hud() {
  const o = race.order();
  race.cars.forEach((c, i) => {
    const q = $('hud').children[i]; if (!q) return;
    const pos = o.indexOf(c) + 1, set = (sel, v) => { const e = q.querySelector(sel); if (e.innerHTML !== v) e.innerHTML = v; };
    set('.ps', String(pos));
    set('.lp', c.finished != null ? 'Selesai' : `Putaran ${race.lap(c)}/${LAPS}`);
    q.classList.toggle('off', !c.online);
  });
  showQuit(race.cars.some(c => !c.bot && !c.online));
  const left = race.timeLeft();
  $('timer').style.display = left != null && !race.over ? 'block' : 'none';
  if (left != null) $('timer').textContent = `Sisa waktu ${Math.ceil(left)} detik`;
  const now = performance.now();
  if (race.state === 'race' && now - lastStatus > 600) {
    lastStatus = now;
    race.cars.forEach(c => { if (!c.bot && c.finished == null) toSlot(c.slot, { t: 'status', text: `Posisi ${o.indexOf(c) + 1} dari ${race.cars.length} · Putaran ${race.lap(c)}/${LAPS}` }); });
  }
}

// ---------- putaran utama ----------
let last = performance.now(), acc = 0;
const STEP = 1 / 120;
function frame(t) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (t - last) / 1000); last = t;
  if (!race || view !== 'race') return;
  acc += dt;
  while (acc >= STEP && race) { race.step(STEP); acc -= STEP; }
  if (!race) return;
  world.update(race, dt);
  race.cars.forEach((c, i) => engines[i] && engines[i].set(c.fall ? 0 : c.v, c.keys.g && c.online, c.boost > 0));
  world.render(race, rects);
  hud(); drawMap();
}
requestAnimationFrame(frame);

// pemain tahu ruangnya kalau layar besar dimuat ulang
if (sessionStorage.getItem('bm-room')) { $('introMsg').textContent = 'Tekan untuk kembali ke ruang yang sama.'; }

// untuk pengujian dari konsol
window.__bm = { get race() { return race; }, get players() { return players; }, startRace };
