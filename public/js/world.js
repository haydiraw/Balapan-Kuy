// Gambar 3D: lembah pegunungan, lintasan, mobil mainan, senjata, efek, kamera per pemain.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { S, N, LEN, HALF, LW, TAU, START_S, hgt, fenced, at, ds } from './track.js';

const COL = ['#d9402f', '#2f7fd0', '#e8a512', '#3f9d57'];

export function createWorld(canvas, { low = false } = {}) {
  const R = new THREE.WebGLRenderer({ canvas, antialias: !low, powerPreference: 'high-performance' });
  R.setPixelRatio(Math.min(low ? 1 : 1.5, devicePixelRatio));
  R.shadowMap.enabled = !low; R.shadowMap.type = THREE.PCFSoftShadowMap; R.shadowMap.autoUpdate = false;
  R.toneMapping = THREE.ACESFilmicToneMapping; R.toneMappingExposure = 1.3; R.setScissorTest(true);
  const sc = new THREE.Scene(); sc.fog = new THREE.Fog('#e3a57c', 500, 2000);
  sc.add(new THREE.HemisphereLight('#ffe0c4', '#8b8a5c', 2.2));
  const sun = new THREE.DirectionalLight('#ffb866', 3.6);
  const SUN = new THREE.Vector3(-0.74, 0.46, -0.49).normalize(); // matahari rendah, dipakai langit dan bayangan
  sun.position.copy(SUN).multiplyScalar(560); sun.castShadow = true; sun.shadow.mapSize.set(4096, 4096);
  Object.assign(sun.shadow.camera, { left: -420, right: 420, top: 300, bottom: -300, far: 1200 });
  sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.4; sc.add(sun);

  // di HP dipakai bahan Lambert yang jauh lebih murah dihitung per piksel
  const M = (c, o = {}) => {
    if (!low) return new THREE.MeshStandardMaterial({ color: c, roughness: 0.6, ...o });
    const { roughness, metalness, ...rest } = o;
    return new THREE.MeshLambertMaterial({ color: c, ...rest });
  };
  const mesh = (g, m, x = 0, y = 0, z = 0, p = sc) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; p.add(o); return o; };
  const box = (w, h, d, r = 0.4) => new RoundedBoxGeometry(w, h, d, 3, r);
  const cyl = (a, b, h, n = 40) => new THREE.CylinderGeometry(a, b, h, n);
  const grp = (x, z, r = 0) => { const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = r; sc.add(g); return g; };
  const tex = (w, h, fn) => { const c = document.createElement('canvas'); c.width = w; c.height = h; fn(c.getContext('2d')); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
  const font = "'Baloo 2',system-ui,sans-serif";

  const culls = []; // benda yang disembunyikan kalau terlalu jauh dari kamera
  // ---------- lembah: rumput, pegunungan, langit ----------
  let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647; // sama di semua HP
  const RX = 440, RZ = 280; // tepi dalam pegunungan
  const inValley = (x, z, k) => (x / RX) ** 2 + (z / RZ) ** 2 < k * k;
  const grass = tex(512, 512, g => {
    g.fillStyle = '#6fa04a'; g.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 2600; i++) { g.fillStyle = ['rgba(150,190,90,.35)', 'rgba(70,115,45,.3)', 'rgba(180,170,95,.2)'][i % 3]; g.beginPath(); g.arc(rnd() * 512, rnd() * 512, 1 + rnd() * 5, 0, TAU); g.fill(); }
  });
  grass.wrapS = grass.wrapT = THREE.RepeatWrapping; grass.repeat.set(14, 14);
  const floor = mesh(new THREE.CircleGeometry(1300, 64), low ? new THREE.MeshLambertMaterial({ map: grass }) : M('#fff', { map: grass, roughness: 0.95 }), 0, 0, 0);
  floor.rotation.x = -Math.PI / 2; floor.castShadow = false;
  // dua lapis gunung; tinggi puncak diacak dari gabungan gelombang supaya menyambung melingkar
  const slopes = []; // segitiga lereng bawah, tempat hutan
  function range(r0, r1, depth, high, phase, snow) {
    const A = 150, D = 9, v = [], c = [], C = new THREE.Color();
    const peak = a => Math.max(0.25, 0.62 + 0.22 * Math.sin(a * 5 + phase) + 0.17 * Math.sin(a * 11 + phase * 2.3) + 0.1 * Math.sin(a * 23 + phase * 4));
    const pts = Array.from({ length: D + 1 }, (_, j) => Array.from({ length: A }, (_, i) => {
      const t = j / D, a = i / A * TAU, jit = j && j < D ? rnd() - 0.5 : 0;
      const y = Math.pow(Math.sin(Math.PI * t), 1.3) * high * peak(a) * (1 + jit * 0.35) - (j ? 0 : 1);
      return [Math.cos(a) * (r0 + depth * t + jit * 18), y, Math.sin(a) * (r1 + depth * t + jit * 18)];
    }));
    const tri = (...p) => {
      const h = (p[0][1] + p[1][1] + p[2][1]) / 3 / high;
      C.set(snow && h > 0.68 ? '#f4f7fb' : h > 0.45 ? '#8b7f74' : h > 0.2 ? '#4f7a46' : '#679447').multiplyScalar(0.92 + rnd() * 0.16);
      for (const q of p) { v.push(...q); c.push(C.r, C.g, C.b); }
      if (h > 0.03 && h < 0.42) slopes.push(p);
    };
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide });
    for (let i = 0; i < A; i++) { for (let j = 0; j < D; j++) {
      const n = (i + 1) % A, a = pts[j][i], b = pts[j][n], d = pts[j + 1][i], e = pts[j + 1][n];
      tri(a, b, d); tri(b, e, d);
      }
      if ((i + 1) % (A / 10)) continue; // satu mesh per 36 derajat
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v.splice(0), 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c.splice(0), 3)); g.computeVertexNormals();
      sc.add(new THREE.Mesh(g, mat));
    }
  }
  range(RX, RZ, 260, 150, 0.7, false);
  range(RX + 170, RZ + 170, 340, 290, 2.9, true);
  // langit HDR golden hour (equirectangular): matahari bernilai jauh di atas 1
  const sky = (() => {
    const w = 1024, h = 512, d = new Uint16Array(w * h * 4), half = THREE.DataUtils.toHalfFloat;
    const col = c => new THREE.Color(c), c = new THREE.Color(), dir = new THREE.Vector3();
    const stops = [[-1, col('#3b3322')], [-0.02, col('#8a6a48')], [0, col('#ffc98a')], [0.07, col('#ff9f62')], [0.18, col('#e98478')], [0.36, col('#8f7fae')], [0.65, col('#4a6aa8')], [1, col('#2b4a86')]];
    const glow = col('#ffb04a'), disc = col('#ffe2a8'), lit = col('#ffb27a'), shade = col('#8a5f82');
    const cloud = (a, b) => Math.sin(a * 3 + Math.sin(b * 21) * 1.4) + Math.sin(a * 7 - b * 34) * 0.6 + Math.sin(a * 17 + b * 55 + Math.sin(a * 5) * 3) * 0.35;
    for (let j = 0; j < h; j++) {
      const lat = ((j + 0.5) / h - 0.5) * Math.PI;
      for (let i = 0; i < w; i++) {
        const lon = ((i + 0.5) / w - 0.5) * TAU, y = Math.sin(lat);
        dir.set(Math.cos(lat) * Math.cos(lon), y, Math.cos(lat) * Math.sin(lon));
        let k = 1; while (k < stops.length - 1 && y > stops[k][0]) k++;
        const [y0, a] = stops[k - 1], [y1, b] = stops[k];
        c.copy(a).lerp(b, Math.max(0, Math.min(1, (y - y0) / (y1 - y0))));
        const s = Math.max(0, dir.dot(SUN));
        const m = Math.max(0, Math.min(1, (cloud(lon, lat) - 0.5) * 0.8)) * Math.max(0, 1 - Math.abs(y - 0.2) / 0.18);
        if (m > 0) c.lerp(shade.clone().lerp(lit, Math.min(1, 0.25 + s * s)), m * 0.85).multiplyScalar(1 + m * s * s * 1.5);
        const g = Math.pow(s, 8) * 0.6 + Math.pow(s, 90) * 2.5, sunny = s > 0.99955 ? 40 : 0;
        const at4 = (j * w + i) * 4;
        d[at4] = half(c.r + glow.r * g + disc.r * sunny); d[at4 + 1] = half(c.g + glow.g * g + disc.g * sunny); d[at4 + 2] = half(c.b + glow.b * g + disc.b * sunny); d[at4 + 3] = half(1);
      }
    }
    const t = new THREE.DataTexture(d, w, h, THREE.RGBAFormat, THREE.HalfFloatType);
    t.mapping = THREE.EquirectangularReflectionMapping; t.colorSpace = THREE.LinearSRGBColorSpace;
    t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true;
    return t;
  })();
  sc.background = sky;
  const pm = new THREE.PMREMGenerator(R), envMap = pm.fromEquirectangular(sky).texture; pm.dispose();
  sc.environment = envMap; sc.environmentIntensity = 0.8; // pantulan di cat mobil dan lintasan

  // ---------- lintasan ----------
  // tekstur PBR dibuat sendiri: warna, normal (dari tinggi butiran) dan kekasaran
  function pbr(size, { base, grain, rough, rut = 0, bump }) {
    const h = new Float32Array(size * size), col = new ImageData(size, size), nor = new ImageData(size, size), rou = new ImageData(size, size);
    for (let i = 0; i < h.length; i++) h[i] = rnd();
    for (let i = 0; i < size * size * grain; i++) { // kerikil
      const x = Math.floor(rnd() * size), y = Math.floor(rnd() * size), up = 0.5 + rnd();
      for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) h[((y + dy) % size) * size + (x + dx) % size] = up;
    }
    const H = (x, y) => h[((y + size) % size) * size + (x + size) % size];
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4, u = x / size; // u: melintang satu lajur
      const wear = rut * (Math.exp(-(((u - 0.27) / 0.09) ** 2)) + Math.exp(-(((u - 0.73) / 0.09) ** 2)));
      const k = (H(x, y) - 0.5) * 0.22 - wear * 0.16;
      const nx = (H(x - 1, y) - H(x + 1, y)) * bump, ny = (H(x, y + 1) - H(x, y - 1)) * bump, len = Math.hypot(nx, ny, 1);
      col.data.set([base[0] * (1 + k), base[1] * (1 + k), base[2] * (1 + k), 255], i);
      nor.data.set([128 + 127 * nx / len, 128 + 127 * ny / len, 128 + 127 / len, 255], i);
      const r = 255 * Math.max(0.05, rough - wear * 0.4 + (H(x, y) - 0.5) * 0.15); rou.data.set([r, r, r, 255], i);
    }
    const make = (d, srgb) => { const t = tex(size, size, g => g.putImageData(d, 0, 0)); if (!srgb) t.colorSpace = THREE.NoColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; };
    return { map: make(col, true), normalMap: make(nor), roughnessMap: make(rou) };
  }
  const TS = low ? 256 : 512;
  const roadTex = pbr(TS, { base: [82, 85, 97], grain: 0.06, rough: 0.82, rut: 1, bump: 1.6 });
  const asphalt = low ? new THREE.MeshLambertMaterial({ map: roadTex.map, side: THREE.DoubleSide }) : new THREE.MeshStandardMaterial({ ...roadTex, envMap, envMapIntensity: 0.5, roughness: 1, metalness: 0.05, side: THREE.DoubleSide });
  const paint = low ? new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }) : new THREE.MeshStandardMaterial({ ...pbr(TS / 2, { base: [245, 245, 245], grain: 0.02, rough: 0.38, bump: 0.6 }), vertexColors: true, envMap, envMapIntensity: 0.45, roughness: 1, side: THREE.DoubleSide });
  const step = LEN / N;
  const edge = (p, o) => [p.x - Math.sin(p.a) * o, p.z + Math.cos(p.a) * o];
  function strip(o1, y1, o2, y2, col, keep, mat = paint) {
    const v = [], c = [], uv = [], C = new THREE.Color(), T = LEN / Math.round(LEN / LW); // satu ubin selebar lajur
    for (let i = 0; i < N; i++) {
      if (i % Math.ceil(N / 8) === 0) flush();
      const p = S[i], q = S[(i + 1) % N];
      if (keep && !keep(p.s)) continue;
      const hp = hgt(p.s) - 1, hq = hgt(q.s) - 1, Y = (y, h) => y == null ? 0 : y + h;
      const a = edge(p, o1), b = edge(p, o2), d = edge(q, o1), e = edge(q, o2);
      v.push(a[0], Y(y1, hp), a[1], b[0], Y(y2, hp), b[1], d[0], Y(y1, hq), d[1], b[0], Y(y2, hp), b[1], e[0], Y(y2, hq), e[1], d[0], Y(y1, hq), d[1]);
      const side = o1 === o2, u1 = side ? 0 : o1 / LW, u2 = side ? 0.3 : o2 / LW, va = i * step / T, vb = (i + 1) * step / T;
      uv.push(u1, va, u2, va, u1, vb, u2, va, u2, vb, u1, vb);
      C.set(typeof col === 'function' ? col(p.s) : col); for (let k = 0; k < 6; k++) c.push(C.r, C.g, C.b);
    }
    flush();
    function flush() {
      if (!v.length) return;
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v.splice(0), 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c.splice(0), 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv.splice(0), 2)); g.computeVertexNormals();
      mesh(g, mat);
    }
  }
  const kerb = s => Math.floor(s / 9) % 2 ? '#fff6e2' : '#d9402f';
  strip(-HALF, 1, HALF, 1, '#ffffff', null, asphalt);
  for (const m of [-1, 1]) {
    strip(m * HALF, 2.2, m * (HALF + 2.6), 2.2, kerb, fenced);
    strip(m * (HALF + 2.6), 2.2, m * (HALF + 2.6), null, s => hgt(s) > 1.5 ? '#d8a868' : kerb(s), fenced);
    strip(m * HALF, 2.2, m * HALF, 1, kerb, fenced);
    strip(m * HALF, 1, m * HALF, null, '#d8a868', s => !fenced(s)); // sisi kayu jalan layang
    strip(m * HALF, 1.05, m * (HALF - 1.2), 1.05, s => Math.floor(s / 6) % 2 ? '#ffc93c' : '#3b2314', s => !fenced(s)); // garis bahaya
  }
  const marks = new Map();
  const flat = (s, off, w, d, col, l = 0.05) => {
    const p = at(s, off), o = new THREE.Object3D(); o.position.set(p.x, hgt(s) + l, p.z); o.rotation.order = 'YZX'; o.rotation.y = -p.a; o.rotation.z = Math.atan((hgt(s + 2) - hgt(s - 2)) / 4); o.scale.set(w, 0.06, d); o.updateMatrix();
    const key = col + '|' + Math.floor(s / LEN * 8); if (!marks.has(key)) marks.set(key, []); marks.get(key).push(o.matrix);
  };
  for (let s = 0; s < LEN; s += 16) for (const o of [-LW, 0, LW]) flat(s, o, 8, 0.9, '#fff6e2');
  for (let r = 0; r < 2; r++) for (let k = 0; k < 16; k++) flat(START_S + r * 3, -22.5 + k * 3, 3, 3, (r + k) % 2 ? '#222' : '#fff', 0.1);
  const unit = new THREE.BoxGeometry(1, 1, 1);
  for (const [key, list] of marks) {
    const m = new THREE.InstancedMesh(unit, M(key.split('|')[0]), list.length);
    list.forEach((x, i) => m.setMatrixAt(i, x)); m.receiveShadow = true; m.computeBoundingSphere(); sc.add(m);
  }
  {
    const p = at(START_S + 3, 0), g = grp(p.x, p.z, -p.a);
    for (const m of [-1, 1]) mesh(cyl(1.1, 1.1, 34), M('#fff6e2'), 0, 17, m * 29, g);
    const b = tex(1024, 192, c => { c.fillStyle = '#d9402f'; c.fillRect(0, 0, 1024, 192); c.fillStyle = '#fff6e2'; c.font = `800 150px ${font}`; c.textAlign = 'center'; c.fillText('FINIS', 512, 148); });
    mesh(new THREE.BoxGeometry(1, 9, 60), [0, 1, 2, 3, 4, 5].map(i => i < 2 ? M('#fff', { map: b }) : M('#d9402f')), 0, 31, 0, g);
  }

  // ---------- pohon dan batu di lembah ----------
  {
    const clear = (x, z, gap = 22) => S.every(p => (p.x - x) ** 2 + (p.z - z) ** 2 > (HALF + gap) ** 2);
    const trees = [], rocks = [];
    for (let i = 0; i < 2000 && trees.length < (low ? 150 : 260); i++) {
      const x = (rnd() - 0.5) * 1040, z = (rnd() - 0.5) * 700;
      if (inValley(x, z, 1.02) && clear(x, z)) trees.push([x, z, 0.7 + rnd() * 0.9]);
    }
    for (let i = 0; i < 400 && rocks.length < 50; i++) {
      const x = (rnd() - 0.5) * 960, z = (rnd() - 0.5) * 640;
      if (inValley(x, z, 1) && clear(x, z)) rocks.push([x, z, 2 + rnd() * 6]);
    }
    const o = new THREE.Object3D(), C = new THREE.Color();
    // satu InstancedMesh per petak, supaya petak di luar pandangan kamera tidak digambar sama sekali
    function many(geo, list, place, cols, shadow = true, far = 0) {
      const mat = new THREE.MeshLambertMaterial({ flatShading: true }), cells = new Map(), CELL = 220;
      list.forEach((t, i) => { const key = Math.floor(t[0] / CELL) + ',' + Math.floor(t[t.length - 2 || 0] / CELL); if (!cells.has(key)) cells.set(key, []); cells.get(key).push([t, i]); });
      for (const items of cells.values()) {
        const m = new THREE.InstancedMesh(geo, mat, items.length);
        items.forEach(([t, i], j) => { place(o, t); o.updateMatrix(); m.setMatrixAt(j, o.matrix); m.setColorAt(j, C.set(cols[i % cols.length])); });
        m.castShadow = shadow; m.receiveShadow = true; sc.add(m);
        m.computeBoundingSphere();
        if (far) culls.push({ m, x: m.boundingSphere.center.x, z: m.boundingSphere.center.z, r: m.boundingSphere.radius, far });
      }
    }
    const at3 = (y) => (o, [x, z, k]) => { o.position.set(x, y * k, z); o.scale.setScalar(k); o.rotation.set(0, x, 0); };
    many(cyl(1.6, 2.2, 8, 6), trees, at3(4), ['#7a4f2b']);
    many(new THREE.ConeGeometry(9, 17, 7), trees, at3(15), ['#2f6b3a', '#3b7d3f', '#4a8a45']);
    many(new THREE.ConeGeometry(6.5, 13, 7), trees, at3(23), ['#3b7d3f', '#4a8a45', '#57994b']);
    const hill = Array.from({ length: low ? 700 : 1600 }, () => { // hutan di lereng
      const [a, b, d] = slopes[Math.floor(rnd() * slopes.length)]; let u = rnd(), w = rnd(); if (u + w > 1) { u = 1 - u; w = 1 - w; }
      return [0, 1, 2].map(i => a[i] + (b[i] - a[i]) * u + (d[i] - a[i]) * w).concat(0.6 + rnd() * 0.6);
    });
    many(new THREE.ConeGeometry(8, 20, 5), hill, (o, [x, y, z, k]) => { o.position.set(x, y + 8 * k, z); o.scale.setScalar(k); o.rotation.set(0, x, 0); }, ['#2f6b3a', '#376f3c', '#447f43'], false);
    function scatter(n, gap) { // titik acak di lembah, di luar lintasan
      const out = [];
      for (let i = 0; i < n * 4 && out.length < n; i++) {
        const x = (rnd() - 0.5) * 880, z = (rnd() - 0.5) * 560;
        if (inValley(x, z, 1) && clear(x, z, gap)) out.push([x, z, 0.6 + rnd() * 0.8]);
      }
      return out;
    }
    const lay = (y, sx, sy) => (o, [x, z, k]) => { o.position.set(x, y * k, z); o.scale.set(sx * k, sy * k, sx * k); o.rotation.set(0, z, 0); };
    many(new THREE.ConeGeometry(1, 1, 4, 1, true), scatter(low ? 2200 : 6000, 5), lay(0.7, 0.6, 1.5), ['#79ad4c', '#8cbc55', '#5f963f'], false, low ? 170 : 380);
    many(new THREE.IcosahedronGeometry(1, 0), scatter(low ? 160 : 380, 10), lay(2, 4.2, 3), ['#3f7f3c', '#57934a', '#356e37'], false, low ? 300 : 600);
    many(new THREE.OctahedronGeometry(1), scatter(low ? 400 : 1100, 5), lay(1.8, 0.7, 0.7), ['#fff6e2', '#ffd23f', '#ff7aa2', '#b58cff'], false, low ? 170 : 400);
    many(new THREE.DodecahedronGeometry(1), rocks, (o, [x, z, k]) => { o.position.set(x, k * 0.35, z); o.scale.set(k, k * 0.7, k); o.rotation.set(x, z, 0); }, ['#9a958c', '#857f78'], true, low ? 330 : 0);
  }

  // ---------- senjata ----------
  function weapon(k) {
    const g = new THREE.Group(), r = M('#d9402f'), w = M('#fff6e2');
    if (k === 'rocket') { g._t = 0.9; mesh(cyl(1.2, 1.2, 4.4), w, 0, 0, 0, g); mesh(new THREE.ConeGeometry(1.2, 2.2, 30), r, 0, 3.3, 0, g); for (let i = 0; i < 3; i++) { const f = mesh(new THREE.BoxGeometry(0.4, 1.9, 2), r, Math.sin(i * TAU / 3) * 1.5, -1.6, Math.cos(i * TAU / 3) * 1.5, g); f.rotation.y = i * TAU / 3; } }
    if (k === 'oil') { mesh(cyl(2.1, 2.1, 4.6), M('#2b2f3a', { roughness: 0.3 }), 0, 0, 0, g); mesh(cyl(2.16, 2.16, 1.7), M('#f2b01e'), 0, 0, 0, g); mesh(cyl(0.6, 0.6, 0.8), r, 0.9, 2.6, 0, g); }
    if (k === 'hammer') { g._t = 0.7; mesh(cyl(0.45, 0.45, 6), M('#c98a4b'), 0, -0.6, 0, g); const h = mesh(cyl(1.5, 1.5, 4.6), M('#8d99ad', { roughness: 0.3 }), 0, 2.4, 0, g); h.rotation.z = Math.PI / 2; }
    if (k === 'bolt') { const s = new THREE.Shape([[0.9, -3.4], [-2.2, 0.5], [-0.2, 0.5], [-0.9, 3.4], [2.4, -0.7], [0.4, -0.7]].map(p => new THREE.Vector2(p[0], -p[1]))); mesh(new THREE.ExtrudeGeometry(s, { depth: 0.9, bevelSize: 0.15, bevelThickness: 0.15 }), M('#ffd21f', { emissive: '#ff9d00', emissiveIntensity: 0.25 }), 0, 0, -0.4, g); }
    if (k === 'turbo') { for (const y of [-1.6, 1.6]) mesh(new THREE.ConeGeometry(2.2, 2.8, 4), M('#ff8a1f', { emissive: '#ff5a00', emissiveIntensity: 0.35 }), 0, y, 0, g); }
    if (k === 'shield') { const d = mesh(cyl(2.8, 2.8, 0.7), M('#2f7fd0'), 0, 0, 0, g); d.rotation.x = Math.PI / 2; const e = mesh(cyl(1.2, 1.2, 1), w, 0, 0, 0, g); e.rotation.x = Math.PI / 2; }
    if (k === 'magnet') { mesh(new THREE.TorusGeometry(2, 0.8, 12, 24, Math.PI), r, 0, 0.6, 0, g); for (const x of [-2, 2]) mesh(new THREE.BoxGeometry(1.6, 1.6, 1.6), w, x, -0.2, 0, g); }
    if (k === 'tornado') [3, 2.3, 1.6, 0.9].forEach((r, i) => { const t = mesh(new THREE.TorusGeometry(r, 0.5, 8, 24), M('#cfd8e6'), i % 2 ? 0.3 : -0.3, 2.4 - i * 1.5, 0, g); t.rotation.x = Math.PI / 2; });
    g.visible = false; sc.add(g); return g;
  }
  const KINDS = ['rocket', 'oil', 'hammer', 'bolt', 'turbo', 'shield', 'magnet', 'tornado'];
  // satu model per jenis per tempat, ditukar saat jenisnya berganti
  let itemViews = [];
  function setItems(items) {
    itemViews.forEach(v => { Object.values(v.models).forEach(m => sc.remove(m)); sc.remove(v.ring); });
    itemViews = items.map(it => {
      const models = {}; KINDS.forEach(k => { models[k] = weapon(k); models[k].scale.setScalar(1.5); });
      const ring = mesh(new THREE.TorusGeometry(5, 0.45, 10, 40), M('#ffc93c', { emissive: '#ff9d00', emissiveIntensity: 0.5 }), it.x, it.y + 0.5, it.z); ring.rotation.x = Math.PI / 2;
      return { models, ring };
    });
  }
  const rocketPool = [0, 1, 2, 3, 4, 5].map(() => weapon('rocket'));
  // pusaran besar yang menyapu lintasan
  const twisterPool = [0, 1].map(() => {
    const g = new THREE.Group(); g.visible = false; sc.add(g);
    g._rings = Array.from({ length: 11 }, (_, i) => {
      const m = new THREE.Mesh(new THREE.TorusGeometry(3 + i * 1.7, 0.8 + i * 0.12, 8, 32), new THREE.MeshBasicMaterial({ color: i % 2 ? '#e8eef8' : '#9aa7bd', transparent: true, opacity: 0.55, depthWrite: false }));
      m.rotation.x = Math.PI / 2; g.add(m); return m;
    });
    return g;
  });
  const slickPool = Array.from({ length: 8 }, () => { const m = mesh(cyl(6, 6, 0.12, 30), M('#15131c', { roughness: 0.1 })); m.castShadow = false; m.visible = false; return m; });
  const wavePool = [0, 1, 2].map(() => { const m = mesh(new THREE.TorusGeometry(1, 0.015, 8, 60), M('#fff', { emissive: '#ffc93c', emissiveIntensity: 0.8 })); m.rotation.x = Math.PI / 2; m.visible = false; return m; });
  const boltPool = [0, 1].map(() => { const m = new THREE.Mesh(cyl(0.9, 0.3, 80, 8), new THREE.MeshBasicMaterial({ color: '#ffe14a' })); m.visible = false; sc.add(m); return m; });
  const puffs = Array.from({ length: 84 }, (_, i) => { const m = mesh(new THREE.SphereGeometry(0.75, 12, 9), M(['#fff6e2', '#ffc93c', '#ff8a3c'][i % 3])); m.visible = false; return m; });
  let booms = [];
  const addBoom = (x, y, z, big) => { booms.push({ x, y, z, t: 0, big }); if (booms.length > 6) booms.shift(); };

  // ---------- partikel GPU ----------
  // posisi tiap partikel dihitung di vertex shader; CPU hanya menulis saat partikel lahir
  const time = { value: 0 };
  function particles(max, blending) {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]); g.instanceCount = max;
    const at4 = n => { const a = new THREE.InstancedBufferAttribute(new Float32Array(max * n), n); a.setUsage(THREE.DynamicDrawUsage); return a; };
    const A = { aPos: at4(4), aVel: at4(4), aInfo: at4(4), aCol: at4(4) };
    for (const k in A) g.setAttribute(k, A[k]);
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: { time }, transparent: true, depthWrite: false, blending,
      vertexShader: `
        attribute vec4 aPos, aVel, aInfo, aCol; // aPos.w lantai, aVel.w gravitasi, aInfo: lahir, umur, ukuran, hambatan
        uniform float time; varying vec2 vUv; varying vec4 vCol;
        void main() {
          float age = time - aInfo.x, k = age / max(aInfo.y, 0.001), drag = aInfo.w;
          if (age < 0.0 || k >= 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
          float slow = exp(-drag * age);
          vec3 p = aPos.xyz + aVel.xyz * (1.0 - slow) / drag; p.y -= 0.5 * aVel.w * age * age;
          p.y = max(p.y, aPos.w);
          vec3 v = aVel.xyz * slow; v.y -= aVel.w * age;
          vec4 mv = viewMatrix * vec4(p, 1.0);
          float streak = step(aCol.w, -0.5); // percikan: garis searah gerak
          float grow = max(aCol.w, 0.0);
          float size = aInfo.z * (1.0 + grow * k) * (grow > 0.0 ? 1.0 : 1.0 - k * 0.6);
          vec3 vv = mat3(viewMatrix) * v;
          vec2 dir = length(vv.xy) > 0.01 ? normalize(vv.xy) : vec2(0.0, 1.0);
          if (streak < 0.5) dir = vec2(sin(age * 9.0 + aInfo.x * 40.0), cos(age * 9.0 + aInfo.x * 40.0));
          float len = size + streak * length(vv) * 0.018;
          mv.xy += dir * position.y * len + vec2(dir.y, -dir.x) * position.x * size;
          vUv = position.xy; vCol = vec4(aCol.rgb, (1.0 - k * k) * (grow > 0.0 ? 0.55 : 1.0));
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `
        varying vec2 vUv; varying vec4 vCol;
        void main() {
          float a = vCol.a * smoothstep(1.0, 0.45, length(vUv));
          if (a < 0.01) discard;
          gl_FragColor = vec4(vCol.rgb, a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }));
    m.frustumCulled = false; sc.add(m);
    let next = 0, from = -1, count = 0, until = 0;
    return {
      // o: jumlah, warna[], cepat, naik, gravitasi, hambatan, umur, ukuran, tumbuh (-1 = garis percikan)
      emit(x, y, z, o) {
        const c = new THREE.Color(), n = Math.round(o.n * (low ? 0.5 : 1));
        for (let i = 0; i < n; i++) {
          const a = Math.random() * TAU, h = o.speed * (0.25 + Math.random() * 0.75), up = o.up * Math.random();
          c.set(o.cols[i % o.cols.length]).multiplyScalar(o.glow || 1);
          A.aPos.setXYZW(next, x, y, z, y - 1.6);
          A.aVel.setXYZW(next, Math.cos(a) * h, up, Math.sin(a) * h, o.grav);
          A.aInfo.setXYZW(next, time.value, o.life * (0.5 + Math.random() * 0.5), o.size * (0.6 + Math.random() * 0.8), o.drag);
          A.aCol.setXYZW(next, c.r, c.g, c.b, o.grow || 0);
          if (from < 0) from = next;
          next = (next + 1) % max; count++;
        }
        until = Math.max(until, time.value + o.life);
      },
      flush() { // kirim ke GPU hanya bagian yang baru ditulis
        m.visible = time.value < until;
        if (!count) return;
        for (const k in A) {
          const a = A[k]; a.clearUpdateRanges();
          if (count < max && from + count <= max) a.addUpdateRange(from * 4, count * 4);
          a.needsUpdate = true;
        }
        from = -1; count = 0;
      },
    };
  }
  const glowFx = particles(low ? 700 : 2000, THREE.AdditiveBlending), solidFx = particles(low ? 500 : 1400, THREE.NormalBlending);
  const SPARK = ['#ffd45a', '#ff9a1f', '#ff5a12'];
  // kind: bump, wall, hit, boom, land. power 0..1, cars = mobil yang terlibat
  function fx(kind, x, y, z, power = 0.6, cars = []) {
    const paint = cars.length ? cars.map(c => COL[c.slot]) : ['#8d99ad'];
    const sparks = (n, speed) => glowFx.emit(x, y, z, { n, cols: SPARK, glow: 1.6, speed, up: 26, grav: 60, drag: 1.6, life: 0.7, size: 0.15, grow: -1 });
    const chips = n => solidFx.emit(x, y, z, { n, cols: [...paint, '#2b2f3a'], speed: 26, up: 30, grav: 62, drag: 0.8, life: 1.3, size: 0.45 });
    const smoke = (n, col, size) => solidFx.emit(x, y, z, { n, cols: col, speed: 10, up: 9, grav: -3, drag: 2.4, life: 1.1, size, grow: 2.5 });
    if (kind === 'bump') { sparks(20 + power * 110, 20 + power * 30); if (power > 0.35) chips(power * 30); if (power > 0.6) smoke(8, ['#d8d0c4'], 1.3); }
    if (kind === 'wall') { sparks(14 + power * 50, 22); if (power > 0.6) smoke(4, ['#d8d0c4'], 1); }
    if (kind === 'hit') { sparks(90, 40); chips(45); smoke(14, ['#cfc8bd', '#8f877d'], 1.6); }
    if (kind === 'boom') { sparks(220, 60); chips(60); glowFx.emit(x, y, z, { n: 50, cols: ['#ff7a1f', '#ffb02e', '#ff3b1f'], glow: 1.4, speed: 24, up: 18, grav: -4, drag: 3, life: 0.6, size: 2.2, grow: 1.5 }); smoke(30, ['#4a423c', '#6d645c'], 2.4); }
    if (kind === 'land') smoke(10 + power * 18, ['#cbb89a', '#d8cbb4'], 1.1);
  }

  // ---------- mobil ----------
  let V = [], cams = [], shields = [];
  function setCars(cars, names) {
    V.forEach(g => { sc.remove(g); sc.remove(g._l); }); shields.forEach(s => sc.remove(s));
    V = cars.map((c, i) => {
      const g = new THREE.Group(); sc.add(g);
      const m = M(COL[c.slot], { roughness: 0.3, transparent: true }), w = M('#fff6e2');
      g._paint = m;
      mesh(box(9.4, 1.9, 5, 0.8), m, 0, 1.7, 0, g); mesh(box(4.8, 1.9, 4.1, 0.7), M('#26303f', { roughness: 0.15 }), -0.5, 3.1, 0, g); mesh(box(3.6, 0.5, 3.7, 0.2), m, -0.5, 4.1, 0, g); mesh(box(9.45, 0.12, 1, 0.05), w, 0, 2.66, 0, g); mesh(box(0.8, 0.4, 5, 0.15), w, -4.3, 3.8, 0, g);
      for (const z of [-1.6, 1.6]) { mesh(box(0.3, 1, 0.3, 0.1), w, -4.2, 3.1, z, g); mesh(box(0.3, 0.6, 1.1, 0.1), M('#ff3b2f', { emissive: '#ff2010', emissiveIntensity: 0.7 }), -4.65, 1.9, z, g); mesh(new THREE.SphereGeometry(0.5, 14, 10), M('#fff3b0', { emissive: '#ffdf70', emissiveIntensity: 0.6 }), 4.6, 1.9, z, g); }
      for (const x of [-2.9, 2.9]) for (const z of [-2.4, 2.4]) { const t = mesh(cyl(1.25, 1.25, 1.1, 22), M('#1d1d22'), x, 1.25, z, g); t.rotation.x = Math.PI / 2; const h = mesh(cyl(0.6, 0.6, 1.16, 16), w, x, 1.25, z, g); h.rotation.x = Math.PI / 2; }
      const fl = mesh(new THREE.ConeGeometry(1.4, 6, 12), new THREE.MeshBasicMaterial({ color: '#ffb02e', transparent: true, opacity: 0.85 }), -7.5, 1.9, 0, g); fl.rotation.z = Math.PI / 2; fl.castShadow = false; g._flame = fl;
      // potongan yang bahannya sama digabung: satu mobil jadi beberapa perintah gambar saja
      const groups = new Map();
      for (const o of [...g.children]) {
        if (o === fl) continue;
        const t = o.material, key = t.color.getHex() + '/' + t.emissive.getHex() + '/' + t.roughness;
        if (!groups.has(key)) groups.set(key, { mat: t, parts: [] });
        o.updateMatrix(); const part = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
        groups.get(key).parts.push(part.applyMatrix4(o.matrix)); g.remove(o);
      }
      for (const { mat, parts } of groups.values()) mesh(mergeGeometries(parts), mat, 0, 0, 0, g);
      const l = new THREE.Sprite(new THREE.SpriteMaterial({ depthWrite: false, toneMapped: false, map: tex(256, 88, q => { q.fillStyle = COL[c.slot]; q.beginPath(); q.roundRect(4, 4, 248, 80, 26); q.fill(); q.fillStyle = '#fff'; q.font = `800 54px ${font}`; q.textAlign = 'center'; q.fillText(names[i], 128, 62, 236); }) }));
      l.layers.set(i + 1); sc.add(l); g._l = l;
      return g;
    });
    shields = cars.map(() => { const m = new THREE.Mesh(new THREE.SphereGeometry(7.5, 24, 16), new THREE.MeshBasicMaterial({ color: '#7cc8ff', transparent: true, opacity: 0.22, depthWrite: false })); sc.add(m); return m; });
    cams = cars.map((c, i) => { const k = new THREE.PerspectiveCamera(60, 16 / 9, 1, 2000); k.layers.enableAll(); k.layers.disable(i + 1); k._cy = null; return k; });
  }

  // ---------- tiap gambar ----------
  let T = 0;
  function update(race, dt) {
    T += dt; time.value = T; glowFx.flush(); solidFx.flush();
    race.cars.forEach((c, i) => {
      const g = V[i];
      g.position.set(c.x, c.y, c.z);
      g.rotation.order = 'YZX';
      g.rotation.set(0, -(c.a + c.h + c.spin), c.pit * Math.cos(c.spin));
      g.rotateX(Math.max(-0.6, Math.min(0.6, c.kick * 0.012)) + (c.spinT > 0 ? Math.sin(T * 20) * 0.15 : 0));
      const blink = c.safe > 0 && Math.floor(T * 10) % 2 === 0;
      g._paint.opacity = c.online ? 1 : 0.35;
      g.visible = !blink;
      g._flame.visible = c.boost > 0; g._flame.scale.set(1, 0.8 + Math.random() * 0.6, 1);
      g._l.visible = c.online;
      shields[i].visible = c.shield > 0; shields[i].position.set(c.x, c.y + 2, c.z);
      shields[i].material.opacity = 0.18 + Math.sin(T * 8) * 0.06;
    });
    race.items.forEach((it, i) => {
      const v = itemViews[i];
      v.ring.visible = !it.hide;
      for (const k of KINDS) {
        const m = v.models[k]; m.visible = !it.hide && it.k === k;
        if (m.visible) { m.position.set(it.x, it.y + 7 + Math.sin(T * 3 + i) * 0.6, it.z); m.rotation.set(0, T * 1.8 + i, m._t ? -m._t : 0); }
      }
    });
    rocketPool.forEach((g, i) => { const r = race.rockets[i]; g.visible = !!r; if (r) { g.position.set(r.x, r.y, r.z); g.rotation.order = 'YZX'; g.rotation.set(0, -r.a, -Math.PI / 2); } });
    twisterPool.forEach((g, i) => {
      const w = race.tornados[i]; g.visible = !!w && w.x != null; if (!g.visible) return;
      g.position.set(w.x, w.y, w.z);
      g._rings.forEach((m, j) => { m.position.set(Math.cos(T * 9 + j * 0.8) * j * 0.45, 2 + j * 3.2, Math.sin(T * 9 + j * 0.8) * j * 0.45); m.rotation.z = T * 14 + j; });
    });
    slickPool.forEach((g, i) => { const o = race.slicks[i]; g.visible = !!o; if (o) { g.position.set(o.x, o.y + 0.12, o.z); g.scale.setScalar(Math.min(1, 0.2 + o.t * 3)); } });
    wavePool.forEach((g, i) => { const o = race.waves[i]; g.visible = !!o; if (o) { g.position.set(o.x, o.y + 1.5, o.z); g.scale.setScalar(4 + o.t * 50); } });
    boltPool.forEach((g, i) => { const b = race.bolts[i]; g.visible = !!b && Math.floor(b.t * 30) % 2 === 0; if (b) g.position.set(b.car.x, b.car.y + 40, b.car.z); });
    booms.forEach(b => b.t += dt); booms = booms.filter(b => b.t < 0.9);
    puffs.forEach((p, i) => {
      const b = booms[Math.floor(i / 14)]; p.visible = !!b; if (!b) return;
      const a = i * 2.4, r = b.t * (b.big ? 26 : 16) * (0.5 + (i % 4) / 5);
      p.position.set(b.x + Math.cos(a) * r, b.y + 1 + Math.sin(b.t * 3.4) * (2 + i % 5 * 1.4), b.z + Math.sin(a) * r);
      p.scale.setScalar(Math.max(0.01, (1 + i % 3 * 0.35) * (b.big ? 1.5 : 1) * (1 - b.t / 0.9)));
    });
  }

  let W = 0, H = 0;
  const resize = () => { W = canvas.clientWidth; H = canvas.clientHeight; R.setSize(W, H, false); };
  new ResizeObserver(resize).observe(canvas); resize();
  const v3 = new THREE.Vector3();
  function render(race, rects, views) { // views[i] = mobil yang diikuti kotak ke-i
    R.shadowMap.needsUpdate = true;
    R.setScissorTest(false); R.setClearColor('#3b2314'); R.clear(); R.setScissorTest(true);
    const gap = Math.max(2, W * 0.0025), np = rects.length;
    rects.forEach((r, i) => {
      const v = views ? views[i] : i, c = race.cars[v], k = cams[v];
      const back = at(c.s - 25, c.off * 0.75);
      k._cy = k._cy == null ? c.y : k._cy + (Math.max(c.y, 0) - k._cy) * 0.12;
      k.position.set(back.x, Math.max(k._cy, hgt(c.s - 25)) + 11.5, back.z);
      const f = at(c.s + 16, c.off * 0.6); k.lookAt(f.x, k._cy + 2.5, f.z);
      V.forEach((v, j) => { const d = k.position.distanceTo(v.position), w = Math.min(9, d * (np === 1 ? 0.07 : np === 2 ? 0.1 : 0.17)); v._l.visible = race.cars[j].online && d > 21; v._l.scale.set(w, w * 0.344, 1); v._l.position.set(v.position.x, v.position.y + 5.6 + w * 0.2, v.position.z); });
      let x0 = r[0] * W, x1 = (r[0] + r[2]) * W, y0 = r[1] * H, y1 = (r[1] + r[3]) * H;
      if (x0 > 1) x0 += gap / 2; if (x1 < W - 1) x1 -= gap / 2; if (y0 > 1) y0 += gap / 2; if (y1 < H - 1) y1 -= gap / 2;
      const w = x1 - x0, h = y1 - y0;
      k.aspect = w / h; k.fov = np === 2 ? 46 : np === 1 ? 54 : 58; k.updateProjectionMatrix();
      for (const q of culls) q.m.visible = Math.hypot(k.position.x - q.x, k.position.z - q.z) - q.r < q.far;
      R.setViewport(x0, H - y1, w, h); R.setScissor(x0, H - y1, w, h); R.render(sc, k);
    });
  }
  const full = R.getPixelRatio();
  const setScale = q => { R.setPixelRatio(full * q); resize(); };
  return { setCars, setItems, update, render, addBoom, fx, setScale };
}
