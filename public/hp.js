// HP pemain: gabung, menunggu, menyetir.
(() => {
  const $ = id => document.getElementById(id);
  const params = new URLSearchParams(location.search);
  let code = (params.get('r') || '').toUpperCase().slice(0, 4);
  let ws = null, slot = null, isHost = false, phase = 'join', held = null, retry = 500, joinedOnce = false;
  const tokenKey = () => 'bm-token-' + code;

  // ---------- mode layar masing-masing: balapan digambar di HP ini ----------
  let solo = false, view = null, viewLoad = null, queue = Promise.resolve();
  const loadView = () => viewLoad ||= import('/js/solo.js').then(v => { view = v; muteLabel(); return v; }).catch(() => { viewLoad = null; $('padStatus').textContent = 'Gagal memuat tampilan balapan. Muat ulang halaman.'; });
  const withView = fn => { queue = queue.then(loadView).then(v => v && fn(v)).catch(e => console.error(e)); };
  function setMode(mode) {
    solo = mode === 'solo';
    document.body.classList.toggle('solo', solo);
    if (solo) loadView();
  }
  const muteLabel = () => { $('muteBtn').textContent = view?.isMuted() ? 'Suara: mati' : 'Suara: nyala'; };

  function show(id) {
    if (id !== 'pad' && view) view.stop();
    if (!$(id).classList.contains('on')) kbClose(); // pindah layar: tutup keyboard
    document.querySelectorAll('.screen').forEach(s => s.classList.toggle('on', s.id === id));
    document.body.classList.toggle('racing', id === 'pad');
  }
  function message(text, canRetry) {
    $('msgText').textContent = text;
    $('msgBtn').style.display = canRetry ? '' : 'none';
    show('msg');
  }

  // ---------- selalu mendatar ----------
  function orient() {
    // saat mengetik dibiarkan tegak supaya searah dengan keyboard
    if (document.activeElement?.tagName === 'INPUT') { document.body.classList.remove('rot'); return; }
    const w = innerWidth, h = innerHeight;
    document.body.style.setProperty('--long', Math.max(w, h) + 'px');
    document.body.style.setProperty('--short', Math.min(w, h) + 'px');
    document.body.classList.toggle('rot', h > w);
  }
  addEventListener('resize', orient);
  addEventListener('focusin', orient);
  addEventListener('focusout', () => setTimeout(orient, 300));
  orient();

  // ---------- keyboard di dalam game (khusus layar sentuh), ikut mendatar bersama tampilan ----------
  const kb = $('kb');
  let kbFor = null; // isian yang sedang diketik
  const isCode = el => el.id === 'code' || el.id === 'rCode';
  kb.innerHTML = '<div class="kbrow"><div id="kbView" aria-live="polite"></div><button type="button" class="wide ok" data-c="ok">Selesai</button></div>'
    + ['1234567890', 'QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM'].map((row, i) => '<div class="kbrow">' + [...row].map(c => `<button type="button" data-c="${c}">${c}</button>`).join('')
      + (i === 3 ? '<button type="button" class="wide" data-c="space">Spasi</button><button type="button" class="wide" data-c="del" aria-label="Hapus">&#9003;</button>' : '') + '</div>').join('');
  const kbShow = () => { $('kbView').textContent = kbFor.value || kbFor.placeholder || (isCode(kbFor) ? 'Kode ruang' : 'Nama'); $('kbView').style.opacity = kbFor.value ? 1 : .45; };
  function kbClose() {
    if (!kbFor) return;
    const el = kbFor;
    kbFor = null; kb.classList.remove('on'); el.classList.remove('kbon');
    el.dispatchEvent(new Event('change'));
  }
  function kbOpen(el) {
    if (kbFor === el) return;
    kbClose();
    kbFor = el; el.classList.add('kbon'); kb.classList.add('on'); kbShow();
  }
  kb.addEventListener('pointerdown', e => {
    e.preventDefault();
    const c = e.target.closest('button')?.dataset.c;
    if (!c || !kbFor) return;
    if (c === 'ok') { setTimeout(kbClose); return; } // ditunda supaya sentuhan tidak tembus ke tombol di bawahnya
    let v = kbFor.value;
    if (c === 'del') v = v.slice(0, -1);
    else if (v.length < kbFor.maxLength) {
      if (isCode(kbFor)) v += /[A-Z]/.test(c) ? c : '';
      else v += c === 'space' ? ' ' : !v || v.endsWith(' ') ? c : c.toLowerCase();
    }
    kbFor.value = v;
    kbFor.dispatchEvent(new Event('input'));
    kbShow();
  });
  document.addEventListener('pointerdown', e => { if (kbFor && !kb.contains(e.target) && e.target !== kbFor) kbClose(); });
  if (matchMedia('(pointer: coarse)').matches) {
    for (const id of ['name', 'code', 'rName', 'rCode']) {
      const el = $(id);
      el.readOnly = true; el.inputMode = 'none'; // keyboard bawaan tidak muncul
      el.addEventListener('pointerdown', e => { e.preventDefault(); kbOpen(el); });
    }
  }

  // ---------- layar gabung ----------
  const invited = !!code; // datang lewat QR atau tautan ruang
  let autoCreate = !code && params.has('ponsel'); // dari menu "Main di ponsel": langsung punya ruang
  let joining = null; // kode ruang teman yang sedang dicoba dari ruang tunggu
  if (!code) $('askCode').style.display = '';
  $('createBtn').style.display = invited ? 'none' : '';
  $('code').value = code;
  $('name').value = localStorage.getItem('bm-name') || '';
  const canJoin = () => {
    $('joinBtn').disabled = !$('name').value.trim() || $('code').value.trim().length !== 4;
    $('createBtn').disabled = !$('name').value.trim();
  };
  $('name').addEventListener('input', canJoin);
  $('code').addEventListener('input', () => { $('code').value = $('code').value.toUpperCase().replace(/[^A-Z]/g, ''); canJoin(); });
  canJoin();
  function doJoin() {
    const name = $('name').value.trim();
    code = $('code').value.trim().toUpperCase();
    if (!name || code.length !== 4) return;
    document.activeElement?.blur?.();
    localStorage.setItem('bm-name', name);
    $('joinErr').style.display = 'none';
    send({ t: 'join', code, name, token: localStorage.getItem(tokenKey()) || undefined });
  }
  $('joinBtn').addEventListener('click', doJoin);
  $('createBtn').addEventListener('click', () => {
    const name = $('name').value.trim();
    if (!name) return;
    document.activeElement?.blur?.();
    localStorage.setItem('bm-name', name);
    $('joinErr').style.display = 'none';
    send({ t: 'create', name });
  });
  // ruang tunggu ponsel: ganti nama, pindah ke ruang teman, mulai
  const rCanJoin = () => { $('rJoin').disabled = $('rCode').value.length !== 4 || $('rCode').value === code; };
  $('rCode').addEventListener('input', () => { $('rCode').value = $('rCode').value.toUpperCase().replace(/[^A-Z]/g, ''); rCanJoin(); });
  function joinFriend() {
    if ($('rJoin').disabled) return;
    joining = $('rCode').value;
    document.activeElement?.blur?.();
    send({ t: 'join', code: joining, name: $('rName').value.trim() || 'Pemain', token: localStorage.getItem('bm-token-' + joining) || undefined });
  }
  $('rJoin').addEventListener('click', joinFriend);
  $('rCode').addEventListener('keydown', e => { if (e.key === 'Enter') joinFriend(); });
  $('rName').addEventListener('change', () => {
    const name = $('rName').value.trim();
    if (!name) return;
    localStorage.setItem('bm-name', name);
    send({ t: 'name', name });
  });
  $('rName').addEventListener('keydown', e => { if (e.key === 'Enter') $('rName').blur(); });
  $('rStart').addEventListener('click', () => send({ t: 'cmd', c: 'start' }));
  $('rBot').addEventListener('click', () => send({ t: 'cmd', c: 'bot' }));
  // suara HP baru boleh menyala setelah disentuh
  document.addEventListener('pointerup', () => view?.unlock());
  $('muteBtn').addEventListener('click', () => { view?.toggleMute(); muteLabel(); });
  $('quitBtn').addEventListener('click', () => send({ t: 'cmd', c: 'lobby' }));
  $('name').addEventListener('keydown', e => { if (e.key === 'Enter') doJoin(); });
  $('renameBtn').addEventListener('click', () => { send({ t: 'leave' }); localStorage.removeItem(tokenKey()); slot = null; show('join'); $('name').focus(); });
  $('startBtn').addEventListener('click', () => send({ t: 'cmd', c: 'start' }));
  $('botBtn').addEventListener('click', () => send({ t: 'cmd', c: 'bot' }));
  $('againBtn').addEventListener('click', () => send({ t: 'cmd', c: 'again' }));
  $('lobbyBtn').addEventListener('click', () => send({ t: 'cmd', c: 'lobby' }));
  $('msgBtn').addEventListener('click', () => { show('join'); });

  const ERR = {
    busy: 'Server sedang penuh. Coba lagi sebentar.', noroom: 'Ruang tidak ditemukan. Cek lagi kodenya.',
    full: 'Ruang sudah penuh (4 pemain).',
    racing: 'Balapan sedang berjalan. Tunggu ronde berikutnya, lalu coba lagi.',
    noname: 'Ketik namamu dulu.',
  };

  // ---------- sambungan ----------
  function send(m) { if (ws && ws.readyState === 1) ws.send(JSON.stringify(m)); }
  let ping = 0;
  setInterval(() => {
    const r = solo && phase === 'pad' && document.visibilityState === 'visible' && view?.report();
    if (!r) return;
    send({ t: 'stat', pingMs: ping, ...r });
    send({ t: 'echo', c: Math.round(performance.now()) });
  }, 2000);
  function connect() {
    ws = new WebSocket(BM.wsUrl());
    ws.onopen = () => {
      retry = 500;
      const token = localStorage.getItem(tokenKey());
      if (autoCreate) send({ t: 'create', name: localStorage.getItem('bm-name') || 'Pemain' });
      else if (code && token) send({ t: 'join', code, name: localStorage.getItem('bm-name') || '', token });
      else if (phase !== 'join') show('join');
    };
    ws.onmessage = e => { let m; try { m = JSON.parse(e.data); } catch { return; } handle(m); };
    ws.onclose = () => {
      if (phase !== 'join') $('padStatus').textContent = 'Menyambung ulang...';
      setTimeout(connect, retry); retry = Math.min(retry * 2, 5000);
    };
  }

  function handle(m) {
    switch (m.t) {
      case 'echo': ping = Math.round(performance.now() - m.c); break;
      case 'joined':
        slot = m.slot; joinedOnce = true;
        code = m.code; setMode(m.mode);
        autoCreate = false; joining = null; $('rCode').value = ''; rCanJoin();
        localStorage.setItem(tokenKey(), m.token);
        history.replaceState(null, '', '/hp?r=' + m.code);
        keepAwake();
        break;
      case 'error':
        if (joining) { // gagal pindah: tetap di ruang sendiri
          $('rMsg').textContent = ERR[m.why] || 'Gagal bergabung.';
          joining = null;
          break;
        }
        if (m.why === 'noroom' || m.why === 'full' || m.why === 'racing') localStorage.removeItem(tokenKey());
        $('joinErr').textContent = ERR[m.why] || 'Gagal bergabung.';
        $('joinErr').style.display = 'block';
        $('createBtn').style.display = '';
        setMode('screen');
        phase = 'join'; show('join');
        break;
      case 'init': withView(v => v.start(m)); break;
      case 'snap':
        $('quitBtn').hidden = !(isHost && m.c.some((c, i) => !c[12]));
        withView(v => v.snap(m));
        break;
      case 'lobby': {
        slot = m.slot; isHost = m.isHost;
        const c = BM.COLORS[slot];
        document.body.style.background = c.hex;
        if (solo && m.phase === 'lobby') { phase = 'wait'; show('room'); showRoom(m); break; }
        $('waitName').textContent = m.name;
        $('waitColor').textContent = 'Mobil ' + c.name;
        $('waitCar').innerHTML = BM.car(c.hex, 150, 80);
        if (m.phase === 'lobby') {
          phase = 'wait'; show('wait');
          $('startBtn').style.display = isHost ? '' : 'none';
          $('startBtn').disabled = m.count < 2;
          $('botBtn').style.display = isHost && m.count < 4 ? '' : 'none';
          $('startBtn').textContent = m.count < 2 ? 'Tunggu 1 teman lagi' : 'MULAI BALAPAN';
          $('renameBtn').style.display = '';
          $('waitMsg').textContent = isHost ? 'Kamu tuan rumah. Mulai bersama teman, atau lawan komputer.' : 'Lihat layar besar. Tunggu tuan rumah memulai.';
        } else if (m.phase === 'race') {
          if (phase !== 'pad') { phase = 'pad'; show('pad'); setHeld(held); }
        } else if (m.phase === 'finish') {
          $('againBtn').style.display = $('lobbyBtn').style.display = isHost ? '' : 'none';
          $('doneWait').style.display = isHost ? 'none' : '';
        }
        break;
      }
      case 'race':
        phase = 'pad'; show('pad');
        setHeld(null);
        $('padStatus').textContent = 'Siap...';
        break;
      case 'status':
        $('padStatus').textContent = m.text;
        break;
      case 'held': setHeld(m.w); break;
      case 'hit': hit(); break;
      case 'result': {
        phase = 'done'; show('done');
        $('doneTitle').textContent = m.pos ? (m.pos === 1 ? 'Kamu juara 1!' : 'Kamu ke-' + m.pos) : 'Belum finis';
        $('doneList').innerHTML = m.list.map((r, i) => `${i + 1}. ${BM.esc(r)}`).join('<br>');
        $('againBtn').style.display = $('lobbyBtn').style.display = isHost ? '' : 'none';
        $('doneWait').style.display = isHost ? 'none' : '';
        break;
      }
      case 'hostgone':
        message('Layar besar terputus. Tunggu sebentar, akan tersambung lagi sendiri.');
        break;
    }
  }

  // ---------- ruang tunggu mode ponsel ----------
  let qrFor = '';
  async function showRoom(m) {
    const host = m.players.findIndex(p => p && p.connected);
    $('roomCode').textContent = m.code;
    $('roomSlots').innerHTML = [0, 1, 2, 3].map(i => {
      const p = m.players[i];
      return p ? `<div class="rslot${p.connected ? '' : ' off'}">${i === host ? '<span class="tag">Tuan rumah</span>' : ''}${BM.car(BM.COLORS[i].hex, 64, 34)}<span style="color:${BM.COLORS[i].hex}">${BM.esc(p.name)}${i === m.slot ? ' (kamu)' : ''}</span></div>` : '<div class="rslot empty"></div>';
    }).join('');
    if (document.activeElement !== $('rName') && kbFor !== $('rName')) $('rName').value = m.name;
    const n = m.players.filter(p => p && p.connected).length;
    $('rStart').style.display = m.isHost ? '' : 'none';
    $('rBot').style.display = m.isHost && m.players.some(p => !p) ? '' : 'none';
    $('rStart').disabled = n < 2;
    $('rMsg').textContent = !m.isHost ? 'Tunggu tuan rumah memulai.' : n < 2 ? '1 dari 4 pemain. Ajak teman, atau lawan komputer.' : `${n} dari 4 pemain. Siap dimulai!`;
    rCanJoin();
    if (qrFor === m.code) return;
    qrFor = m.code;
    let base = location.origin;
    if (['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)) {
      try { const i = await (await fetch('/api/info')).json(); if (i.lan) base = `http://${i.lan}:${location.port || i.port}`; } catch { /* pakai alamat ini */ }
    }
    const q = qrcode(0, 'M'); q.addData(`${base}/hp?r=${m.code}`); q.make();
    $('qr').innerHTML = q.createSvgTag({ scalable: true, margin: 0 });
  }

  // ---------- kontroler ----------
  const keys = { l: false, r: false, g: false, f: false, b: false };
  const owners = new Map(); // pointerId -> key
  const els = {};
  document.querySelectorAll('.key').forEach(el => { els[el.dataset.k] = el; });
  function setKey(k, on) {
    if (keys[k] === on) return;
    keys[k] = on;
    els[k]?.classList.toggle('down', on); // l dan r tinggal dari keyboard
    sendKeys();
  }
  let lastSend = 0;
  function sendKeys() { lastSend = performance.now(); send({ t: 'in', k: { x: steerX, l: keys.l, r: keys.r, g: keys.g, f: keys.f, b: keys.b } }); }
  function keyAt(x, y) { const el = document.elementFromPoint(x, y); const k = el && el.closest('.key'); return k ? k.dataset.k : null; }
  function refresh() {
    const want = new Set(owners.values());
    for (const k of Object.keys(keys)) setKey(k, want.has(k));
  }
  const pad = $('pad');

  // ---------- joystik setir: diam di kiri bawah, yang dipakai arah kiri-kanan ----------
  const joy = $('joy'), base = $('joyBase'), knob = $('joyKnob');
  let steerX = 0, stick = null; // stick = pointer dan titik tengah sentuhan
  // koordinat di dalam #joy; kalau tampilan diputar 90 derajat, sumbunya ikut diputar
  function local(e) {
    const r = joy.getBoundingClientRect();
    return document.body.classList.contains('rot') ? { x: e.clientY - r.top, y: r.right - e.clientX } : { x: e.clientX - r.left, y: e.clientY - r.top };
  }
  function setSteer(x) {
    x = Math.round(x * 20) / 20;
    if (x === steerX) return;
    steerX = x;
    joy.setAttribute('aria-valuenow', Math.round(x * 100));
    sendKeys();
  }
  function moveStick(e) {
    const p = local(e), R = base.offsetWidth * 0.36;
    let dx = p.x - stick.x, dy = p.y - stick.y;
    const d = Math.hypot(dx, dy);
    if (d > R) { dx *= R / d; dy *= R / d; }
    knob.style.transform = `translate(${dx}px, ${dy}px)`;
    const x = dx / R, dead = 0.12;
    setSteer(Math.abs(x) < dead ? 0 : Math.sign(x) * Math.min(1, (Math.abs(x) - dead) / (0.9 - dead)));
  }
  function dropStick() {
    stick = null;
    knob.style.transform = '';
    setSteer(0);
  }
  joy.addEventListener('pointerdown', e => {
    e.preventDefault();
    if (stick) return;
    try { joy.setPointerCapture(e.pointerId); } catch { /* pointer buatan */ }
    stick = { id: e.pointerId, x: base.offsetLeft, y: base.offsetTop }; // titik tengah joystik (diam di kiri bawah)
    moveStick(e);
  });
  joy.addEventListener('pointermove', e => { if (stick && e.pointerId === stick.id) moveStick(e); });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) joy.addEventListener(type, e => { if (stick && e.pointerId === stick.id) dropStick(); });
  pad.addEventListener('pointerdown', e => { e.preventDefault(); const k = keyAt(e.clientX, e.clientY); if (k) { owners.set(e.pointerId, k); refresh(); if (k === 'f' && navigator.vibrate) navigator.vibrate(15); } });
  pad.addEventListener('pointermove', e => { if (!owners.has(e.pointerId)) return; const k = keyAt(e.clientX, e.clientY); if (k && k !== 'f' && owners.get(e.pointerId) !== 'f') { owners.set(e.pointerId, k); refresh(); } });
  const up = e => { if (owners.delete(e.pointerId)) refresh(); };
  pad.addEventListener('pointerup', up);
  pad.addEventListener('pointercancel', up);
  pad.addEventListener('contextmenu', e => e.preventDefault());
  document.addEventListener('visibilitychange', () => { if (document.hidden) { owners.clear(); refresh(); dropStick(); } else keepAwake(); });
  setInterval(() => { if (phase === 'pad' && performance.now() - lastSend > 200) sendKeys(); }, 100);
  // keyboard untuk mencoba di komputer
  const KB = { ArrowLeft: 'l', ArrowRight: 'r', ArrowUp: 'g', ArrowDown: 'b', ' ': 'f', a: 'l', d: 'r', w: 'g', s: 'b' };
  addEventListener('keydown', e => { if (phase === 'pad' && KB[e.key]) { e.preventDefault(); setKey(KB[e.key], true); } });
  addEventListener('keyup', e => { if (phase === 'pad' && KB[e.key]) setKey(KB[e.key], false); });

  function setHeld(w) {
    held = w;
    els.f.classList.toggle('empty', !w);
    $('fireIcon').innerHTML = BM.icon(w);
    els.f.setAttribute('aria-label', w ? 'Tembak ' + BM.WEAPONS[w] : 'Tembak (belum ada senjata)');
  }
  function hit() {
    if (navigator.vibrate && navigator.userActivation?.hasBeenActive !== false) navigator.vibrate([60, 40, 90]);
    const f = $('flash'); f.style.transition = 'none'; f.style.opacity = .7;
    requestAnimationFrame(() => { f.style.transition = 'opacity .35s'; f.style.opacity = 0; });
  }

  let lock = null;
  async function keepAwake() {
    try { if ('wakeLock' in navigator && !lock) { lock = await navigator.wakeLock.request('screen'); lock.addEventListener('release', () => { lock = null; }); } } catch { /* tidak didukung */ }
  }

  connect();
})();
