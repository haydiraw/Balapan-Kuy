// Balapan Kuy: server kecil yang menyajikan halaman dan meneruskan pesan
// antara layar besar (host) dan HP pemain. Permainannya dihitung di layar besar.
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { WebSocketServer } = require('ws');

const PORT = Number(process.env.PORT) || 3000;
const MAX_PLAYERS = 4;
const LOBBY_GRACE_MS = 30000; // pemain yang putus di ruang tunggu dilepas setelah ini
const ROOM_IDLE_MS = 10 * 60 * 1000; // ruang tanpa layar besar dihapus setelah ini
const MAX_ROOMS = 200; // batas supaya server publik tidak kehabisan memori

const ROOT = __dirname;
const FILES = {
  '/': 'public/index.html',
  '/hp': 'public/hp.html',
  '/vendor/three.module.js': 'node_modules/three/build/three.module.js',
  '/vendor/qrcode.js': 'node_modules/qrcode-generator/qrcode.js',
};
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml' };

function resolveFile(urlPath) {
  if (FILES[urlPath]) return path.join(ROOT, FILES[urlPath]);
  if (urlPath.startsWith('/vendor/addons/')) {
    const p = path.normalize(path.join(ROOT, 'node_modules/three/examples/jsm', urlPath.slice('/vendor/addons/'.length)));
    return p.startsWith(path.join(ROOT, 'node_modules/three/examples/jsm')) ? p : null;
  }
  const p = path.normalize(path.join(ROOT, 'public', urlPath));
  return p.startsWith(path.join(ROOT, 'public') + path.sep) ? p : null;
}

function lanAddress() {
  for (const list of Object.values(os.networkInterfaces())) {
    for (const a of list || []) if (a.family === 'IPv4' && !a.internal) return a.address;
  }
  return null;
}

const server = http.createServer((req, res) => {
  let url;
  try { url = new URL(req.url, 'http://x'); } catch { res.writeHead(400); res.end(); return; }
  if (url.pathname === '/api/info') {
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    // alamat jaringan hanya diberikan kalau dibuka di komputer server sendiri
    const local = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(req.headers.host || '');
    res.end(JSON.stringify({ lan: local ? lanAddress() : null, port: PORT }));
    return;
  }
  const file = resolveFile(url.pathname);
  if (!file) { res.writeHead(404); res.end('Tidak ada'); return; }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); res.end('Tidak ada'); return; }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(data);
  });
});

// ---------- ruang ----------
const rooms = new Map(); // code -> room
const LETTERS = 'ABCDEFGHJKLMNPRSTUVWXYZ';
function newCode() {
  for (;;) {
    let c = '';
    for (let i = 0; i < 4; i++) c += LETTERS[crypto.randomInt(LETTERS.length)];
    if (!rooms.has(c)) return c;
  }
}
function send(ws, msg) { if (ws && ws.readyState === 1) ws.send(JSON.stringify(msg)); }
const cleanName = v => String(v || '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 10);
function publicPlayers(room) {
  return room.slots.map((p, i) => p && { slot: i, name: p.name, connected: !!p.ws });
}
function newRoom(extra) {
  const room = { code: newCode(), secret: crypto.randomBytes(12).toString('hex'), host: null, slots: Array(MAX_PLAYERS).fill(null), phase: 'lobby', idle: null, ...extra };
  rooms.set(room.code, room);
  return room;
}
function hostSlot(room) {
  const i = room.slots.findIndex(p => p && p.ws);
  return i < 0 ? null : i;
}
function syncPlayers(room) {
  const players = publicPlayers(room), host = hostSlot(room);
  send(room.host, { t: 'players', players, hostSlot: host });
  const extra = room.solo ? { mode: 'solo', code: room.code, players } : {};
  room.slots.forEach((p, i) => p && send(p.ws, { t: 'lobby', slot: i, name: p.name, isHost: i === host, count: players.filter(Boolean).length, phase: room.phase, ...extra }));
  if (room.solo) watchIdle(room);
}
const solo = require('./solo.js')({ send, syncPlayers });
// ruang tanpa layar besar dihapus kalau semua HP sudah lama pergi
function watchIdle(room) {
  const someone = room.slots.some(p => p && p.ws);
  if (someone && room.idle) { clearTimeout(room.idle); room.idle = null; }
  if (!someone && !room.idle) room.idle = setTimeout(() => { solo.stop(room); rooms.delete(room.code); }, ROOM_IDLE_MS);
}
function dropSlot(room, i) {
  const p = room.slots[i];
  if (p && p.timer) clearTimeout(p.timer);
  room.slots[i] = null;
  syncPlayers(room);
}

const wss = new WebSocketServer({ server, maxPayload: 4096 });
// rekaman kondisi HP selama balapan, untuk mencari sumber lag
const REKAMAN = path.join(ROOT, 'rekaman.log');
let rekamanSize = 0;
function rekam(ws, m) {
  if (rekamanSize > 2e6) return;
  const o = { jam: new Date().toTimeString().slice(0, 8), ruang: ws.room.code, pemain: ws.slot, lewat: ws.via, hp: ws.hp };
  for (const k of ['detik', 'fps', 'macetGambar', 'gambarTerlama', 'jeda', 'kirimanTerlama', 'pingMs', 'tajam', 'suara', 'layar']) if (Number.isFinite(m[k])) o[k] = m[k];
  if (ws.room.game) { o.serverTerlambat = ws.room.game.worst || 0; ws.room.game.worst = 0; }
  const line = JSON.stringify(o) + '\n'; rekamanSize += line.length;
  process.stdout.write('rekaman ' + line); // di hosting, dibaca lewat log server
  fs.appendFile(REKAMAN, line, () => {});
}

wss.on('connection', (ws, req) => {
  ws.via = String(req.headers.host || '').slice(0, 60);
  ws.hp = String(req.headers['user-agent'] || '').match(/\(([^)]*)\)/)?.[1].slice(0, 60) || '?';
  ws.isAlive = true;
  ws.on('error', () => ws.terminate()); // pesan rusak atau terlalu besar: putus, server tetap jalan
  ws.on('pong', () => { ws.isAlive = true; });
  ws.on('message', raw => {
    let m;
    try { m = JSON.parse(raw); } catch { return; }
    if (!m || typeof m.t !== 'string') return;

    // ----- layar besar -----
    if (m.t === 'host') {
      let room = typeof m.code === 'string' && rooms.get(m.code.toUpperCase());
      if (room && room.secret !== m.secret) room = null;
      if (!room) {
        if (rooms.size >= MAX_ROOMS) { ws.close(); return; }
        room = newRoom();
      }
      if (room.host && room.host !== ws) room.host.close();
      if (room.idle) { clearTimeout(room.idle); room.idle = null; }
      room.host = ws; ws.room = room; ws.role = 'host';
      room.phase = 'lobby';
      send(ws, { t: 'room', code: room.code, secret: room.secret });
      syncPlayers(room);
      return;
    }
    if (ws.role === 'host') {
      const room = ws.room;
      if (m.t === 'phase' && ['lobby', 'race', 'finish'].includes(m.phase)) {
        room.phase = m.phase;
        if (m.phase === 'lobby') room.slots.forEach((p, i) => { if (p && !p.ws) dropSlot(room, i); });
        syncPlayers(room);
      } else if (m.t === 'to' && Number.isInteger(m.slot) && room.slots[m.slot]) {
        send(room.slots[m.slot].ws, m.m);
      } else if (m.t === 'all') {
        room.slots.forEach(p => p && send(p.ws, m.m));
      }
      return;
    }

    // ----- HP pemain -----
    if (m.t === 'create') { // buat ruang tanpa layar besar (tiap pemain memakai layar HP-nya)
      if (ws.role) return;
      const name = cleanName(m.name);
      if (!name) { send(ws, { t: 'error', why: 'noname' }); return; }
      if (rooms.size >= MAX_ROOMS) { send(ws, { t: 'error', why: 'busy' }); return; }
      const room = newRoom({ solo: true });
      const token = crypto.randomBytes(16).toString('hex');
      room.slots[0] = { name, token, ws, timer: null };
      ws.room = room; ws.role = 'player'; ws.slot = 0;
      send(ws, { t: 'joined', slot: 0, token, code: room.code, mode: 'solo' });
      syncPlayers(room);
      return;
    }
    if (m.t === 'join') {
      const room = typeof m.code === 'string' && rooms.get(m.code.trim().toUpperCase());
      if (!room) { send(ws, { t: 'error', why: 'noroom' }); return; }
      const name = cleanName(m.name);
      const token = typeof m.token === 'string' && m.token.length <= 64 ? m.token : null;
      const old = ws.room, oldSlot = ws.slot;
      if (old === room) return;
      let i = token ? room.slots.findIndex(p => p && p.token === token) : -1;
      if (i >= 0) { // kembali ke mobil sendiri
        const p = room.slots[i];
        if (p.ws && p.ws !== ws) p.ws.close();
        if (p.timer) { clearTimeout(p.timer); p.timer = null; }
        p.ws = ws;
        if (name && room.phase !== 'race') p.name = name;
      } else {
        if (!name) { send(ws, { t: 'error', why: 'noname' }); return; }
        if (room.phase !== 'lobby') { send(ws, { t: 'error', why: 'racing' }); return; }
        i = room.slots.findIndex(p => !p);
        if (i < 0) { send(ws, { t: 'error', why: 'full' }); return; }
        room.slots[i] = { name, token: crypto.randomBytes(16).toString('hex'), ws, timer: null };
      }
      ws.room = room; ws.role = 'player'; ws.slot = i;
      // pindah dari ruangnya sendiri ke ruang teman (lewat kode): kursi lama dikosongkan
      if (old && old.slots[oldSlot]?.ws === ws) { old.slots[oldSlot] = null; syncPlayers(old); }
      send(ws, { t: 'joined', slot: i, token: room.slots[i].token, code: room.code, mode: room.solo ? 'solo' : 'screen' });
      send(room.host, { t: 'online', slot: i, on: true });
      if (room.solo) solo.online(room, i, true);
      syncPlayers(room);
      if (room.solo) solo.resume(room, i);
      return;
    }
    if (ws.role === 'player') {
      const room = ws.room, p = room.slots[ws.slot];
      if (!p || p.ws !== ws) return;
      if (m.t === 'echo') { send(ws, { t: 'echo', c: +m.c || 0 }); return; }
      if (m.t === 'stat') { rekam(ws, m); return; }
      if (m.t === 'in') room.solo ? solo.input(room, ws.slot, m.k) : send(room.host, { t: 'in', slot: ws.slot, k: m.k });
      else if (m.t === 'cmd' && ['start', 'bot', 'again', 'lobby'].includes(m.c) && hostSlot(room) === ws.slot) room.solo ? solo.cmd(room, m.c) : send(room.host, { t: 'cmd', c: m.c });
      else if (m.t === 'name' && room.phase === 'lobby' && cleanName(m.name)) { p.name = cleanName(m.name); syncPlayers(room); }
      else if (m.t === 'leave' && room.phase === 'lobby') { ws.room = null; dropSlot(room, ws.slot); }
    }
  });
  ws.on('close', () => {
    const room = ws.room;
    if (!room) return;
    if (ws.role === 'host' && room.host === ws) {
      room.host = null;
      room.slots.forEach(p => p && send(p.ws, { t: 'hostgone' }));
      room.idle = setTimeout(() => {
        room.slots.forEach(p => p && p.ws && p.ws.close());
        rooms.delete(room.code);
      }, ROOM_IDLE_MS);
    } else if (ws.role === 'player') {
      const p = room.slots[ws.slot];
      if (!p || p.ws !== ws) return;
      p.ws = null;
      send(room.host, { t: 'online', slot: ws.slot, on: false });
      if (room.solo) solo.online(room, ws.slot, false);
      if (room.phase === 'lobby') p.timer = setTimeout(() => dropSlot(room, ws.slot), LOBBY_GRACE_MS);
      syncPlayers(room);
    }
  });
});

// sambungan mati dibersihkan
setInterval(() => {
  wss.clients.forEach(ws => {
    if (!ws.isAlive) { ws.terminate(); return; }
    ws.isAlive = false; ws.ping();
  });
}, 10000);

server.listen(PORT, '0.0.0.0', () => {
  const lan = lanAddress();
  console.log(`Balapan Kuy jalan di http://localhost:${PORT}` + (lan ? `  (HP di WiFi yang sama: http://${lan}:${PORT})` : ''));
});
