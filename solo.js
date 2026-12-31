// Mode "layar masing-masing": tidak ada layar besar, jadi server yang menghitung balapan
// dan mengirim keadaannya ke setiap HP.
const path = require('path');
const { pathToFileURL } = require('url');

const sim = import(pathToFileURL(path.join(__dirname, 'public/js/sim.js')).href);
const STEP = 1 / 120, TICK_MS = 1000 / 30;
const noKeys = () => ({ x: 0, l: false, r: false, g: false, f: false, b: false });
const n2 = v => Math.round(v * 100) / 100;

module.exports = ({ send, syncPlayers }) => {
  const toSlot = (room, slot, m) => send(room.slots[slot]?.ws, m);
  const all = (room, m) => room.slots.forEach(p => p && send(p.ws, m));

  function initMsg(room, slot) {
    const g = room.game, me = g.race.cars.findIndex(c => c.slot === slot);
    return {
      t: 'init', me,
      cars: g.race.cars.map(c => ({ slot: c.slot, name: g.names[c.slot], bot: c.bot })),
      items: g.race.items.map(i => ({ x: i.x, y: i.y, z: i.z })),
    };
  }

  function snapshot(g) {
    const r = g.race, { KINDS } = g;
    const pos = o => [n2(o.x), n2(o.y), n2(o.z)];
    return {
      t: 'snap', ts: Date.now(), st: r.state, left: r.timeLeft(), over: r.over,
      order: r.order().map(c => r.cars.indexOf(c)),
      c: r.cars.map(c => [...pos(c), n2(c.a), n2(c.h), n2(c.spin), n2(c.pit), n2(c.kick), n2(c.spinT), n2(c.safe), n2(c.boost), n2(c.shield), c.online ? 1 : 0, n2(c.s), n2(c.off), n2(c.v), r.lap(c), c.finished != null ? 1 : 0, c.keys.g ? 1 : 0]),
      it: r.items.map(i => i.hide ? -1 : KINDS.indexOf(i.k)),
      r: r.rockets.map(o => [...pos(o), n2(o.a ?? 0)]),
      w: r.tornados.filter(o => o.x != null).map(pos),
      o: r.slicks.map(o => [...pos(o), n2(o.t)]),
      h: r.waves.map(o => [...pos(o), n2(o.t)]),
      b: r.bolts.map(o => [n2(o.t), r.cars.indexOf(o.car)]),
    };
  }

  async function start(room, withBot) {
    if (room.game || room.starting) return;
    room.starting = true;
    const { createRace, KINDS } = await sim;
    room.starting = false;
    const humans = room.slots.map((p, i) => p && p.ws ? i : -1).filter(i => i >= 0);
    if (humans.length < (withBot ? 1 : 2)) return;
    const bots = withBot ? [0, 1, 2, 3].filter(i => !room.slots[i]) : [];
    const g = room.game = { KINDS, names: [], ev: [], withBot, race: null, timer: null, last: Date.now(), acc: 0 };
    room.withBot = withBot;
    humans.forEach(s => { g.names[s] = room.slots[s].name; });
    bots.forEach((s, i) => { g.names[s] = `Komputer ${i + 1}`; });
    g.race = createRace([...humans, ...bots], (type, c, d = {}) => onEvent(room, type, c, d), bots);
    room.phase = 'race';
    syncPlayers(room);
    humans.forEach(s => { toSlot(room, s, { t: 'race' }); toSlot(room, s, initMsg(room, s)); });
    g.timer = setInterval(() => tick(room), TICK_MS);
  }

  function onEvent(room, type, c, d) {
    const g = room.game, r = g.race;
    if (c && !c.bot) {
      if (type === 'held') toSlot(room, c.slot, { t: 'held', w: c.held });
      if (type === 'hit' || type === 'fall') toSlot(room, c.slot, { t: 'hit' });
    }
    if (type === 'over') { g.overAt = Date.now() + 1600; return; }
    const data = { ...d };
    if (data.other) data.other = r.cars.indexOf(data.other);
    g.ev.push([type, c ? r.cars.indexOf(c) : -1, data]);
  }

  function tick(room) {
    const g = room.game;
    const now = Date.now();
    g.worst = Math.max(g.worst || 0, now - g.last - Math.round(TICK_MS)); // server tersendat berapa ms
    g.acc += Math.min(0.1, (now - g.last) / 1000); g.last = now;
    while (g.acc >= STEP) { g.race.step(STEP); g.acc -= STEP; }
    const msg = JSON.stringify({ ...snapshot(g), ev: g.ev });
    g.ev = [];
    room.slots.forEach(p => { if (p?.ws?.readyState === 1 && p.ws.bufferedAmount < 200000) p.ws.send(msg); });
    if (g.overAt && now >= g.overAt) finish(room);
  }

  function stop(room) {
    if (room.game) clearInterval(room.game.timer);
    room.game = null;
  }

  function finish(room) {
    const g = room.game;
    const order = g.race.order();
    const list = order.map(c => g.names[c.slot] + (c.finished != null ? '' : ' (belum finis)'));
    room.phase = 'finish';
    room.result = {};
    order.forEach((c, i) => { if (!c.bot) room.result[c.slot] = { t: 'result', pos: c.finished != null ? i + 1 : 0, list }; });
    stop(room);
    syncPlayers(room);
    for (const [slot, m] of Object.entries(room.result)) toSlot(room, slot, m);
  }

  function toLobby(room) {
    stop(room);
    room.phase = 'lobby';
    room.slots.forEach((p, i) => { if (p && !p.ws) room.slots[i] = null; });
    syncPlayers(room);
  }

  return {
    stop,
    cmd(room, c) {
      if (c === 'start' && room.phase === 'lobby') start(room, false);
      if (c === 'bot' && room.phase === 'lobby') start(room, true);
      if (c === 'again' && room.phase === 'finish') start(room, room.withBot);
      if (c === 'lobby' && room.phase !== 'lobby') toLobby(room);
    },
    input(room, slot, k) {
      const c = room.game?.race.cars.find(c => c.slot === slot);
      if (c && k) c.keys = { x: Math.max(-1, Math.min(1, +k.x || 0)), l: !!k.l, r: !!k.r, g: !!k.g, f: !!k.f, b: !!k.b };
    },
    online(room, slot, on) {
      const c = room.game?.race.cars.find(c => c.slot === slot);
      if (c) { c.online = on; if (!on) c.keys = noKeys(); }
    },
    /** pemain tersambung lagi: kirim ulang apa yang dia butuhkan */
    resume(room, slot) {
      const c = room.game?.race.cars.find(c => c.slot === slot);
      if (c) { toSlot(room, slot, initMsg(room, slot)); toSlot(room, slot, { t: 'held', w: c.held }); }
      else if (room.phase === 'finish' && room.result?.[slot]) toSlot(room, slot, room.result[slot]);
    },
  };
};
