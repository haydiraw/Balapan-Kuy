// Bentuk lintasan: garis tengah, 4 lajur, naik turun, dan bagian tanpa pagar.
export const TAU = Math.PI * 2;
export const HALF = 24;          // setengah lebar jalan
export const LANES = 4;
export const LW = HALF * 2 / LANES; // lebar satu lajur
export const laneOff = l => (l - (LANES - 1) / 2) * LW;

const SCALE = 1.3;
const PT = [[0, -95], [215, -95], [215, 95], [60, 95], [20, 25], [-60, 25], [-100, 95], [-215, 95], [-215, -95]].map(([x, z]) => [x * SCALE, z * SCALE]);
const RAD = 50 * SCALE;

// garis tengah dengan sudut membulat
const D = [];
for (let i = 0; i < PT.length; i++) {
  const P = PT[i], A = PT[(i + PT.length - 1) % PT.length], B = PT[(i + 1) % PT.length];
  const u = [A[0] - P[0], A[1] - P[1]], v = [B[0] - P[0], B[1] - P[1]];
  const lu = Math.hypot(...u), lv = Math.hypot(...v);
  u[0] /= lu; u[1] /= lu; v[0] /= lv; v[1] /= lv;
  const th = Math.acos(Math.max(-1, Math.min(1, u[0] * v[0] + u[1] * v[1])));
  if (th > 3.1) { D.push(P); continue; }
  const t = RAD / Math.tan(th / 2), a = [P[0] + u[0] * t, P[1] + u[1] * t], b = [P[0] + v[0] * t, P[1] + v[1] * t];
  for (let k = 0; k <= 30; k++) { const q = k / 30; D.push([0, 1].map(n => (1 - q) * (1 - q) * a[n] + 2 * q * (1 - q) * P[n] + q * q * b[n])); }
}
export const S = [];
{
  const L = D.map((p, i) => { const q = D[(i + 1) % D.length]; return Math.hypot(q[0] - p[0], q[1] - p[1]); });
  const tot = L.reduce((a, b) => a + b, 0);
  let k = 0, acc = 0;
  for (let n = 0; n < 900; n++) {
    const d = n * tot / 900;
    while (acc + L[k] < d) acc += L[k++];
    const p = D[k], q = D[(k + 1) % D.length], t = L[k] ? (d - acc) / L[k] : 0;
    S.push({ x: p[0] + (q[0] - p[0]) * t, z: p[1] + (q[1] - p[1]) * t });
  }
}
export const N = S.length;
export let LEN = 0;
S.forEach((p, i) => { const q = S[(i + 1) % N], o = S[(i + N - 1) % N]; p.a = Math.atan2(q.z - o.z, q.x - o.x); p.s = LEN; LEN += Math.hypot(q.x - p.x, q.z - p.z); });

export const wrap = s => ((s % LEN) + LEN) % LEN;
/** selisih terpendek a-b di lintasan melingkar */
export const ds = (a, b) => { let d = wrap(a - b); if (d > LEN / 2) d -= LEN; return d; };
export const sm = t => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };

// ---------- naik turun (posisi dalam bagian dari satu putaran) ----------
const f = x => x * LEN;
const bump = (d, up, down, h) => d < 0 || d > up + down ? 0 : h * (d < up ? sm(d / up) : sm((up + down - d) / down));
export const FEATURES = [
  { name: 'Lompatan besar', at: 0.012, end: 0.12 },
  { name: 'Jalan layang', at: 0.155, end: 0.355 },
  { name: 'Gundukan', at: 0.385, end: 0.47 },
  { name: 'Tebing', at: 0.53, end: 0.615 },
  { name: 'Bergelombang', at: 0.665, end: 0.8 },
];
export function hgt(s) {
  s = wrap(s);
  let h = 1;
  h += bump(s - f(0.012), f(0.08), f(0.03), 15);
  if (s > f(0.155) && s < f(0.355)) h += 14 * Math.min(sm((s - f(0.155)) / f(0.055)), sm((f(0.355) - s) / f(0.055)));
  for (const a of [0.385, 0.415, 0.445]) h += bump(s - f(a), f(0.012), f(0.012), 4.5);
  h += bump(s - f(0.53), f(0.075), f(0.008), 11);
  if (s > f(0.665) && s < f(0.8)) h += 7 * Math.sin((s - f(0.665)) / f(0.135) * Math.PI * 3) ** 2;
  return h;
}
/** jalan yang tinggi tidak berpagar: keluar dari tepinya berarti jatuh ke meja */
const OPEN = [[0.05, 0.1], [0.175, 0.335], [0.565, 0.612]].map(([a, b]) => [f(a), f(b)]);
export const fenced = s => { s = wrap(s); return !OPEN.some(([a, b]) => s > a && s < b); };

export function at(s, off) {
  s = wrap(s);
  let lo = 0, hi = N - 1;
  while (lo < hi) { const m = (lo + hi + 1) >> 1; S[m].s <= s ? lo = m : hi = m - 1; }
  const p = S[lo], q = S[(lo + 1) % N], l = (lo + 1 < N ? q.s : LEN) - p.s, t = (s - p.s) / l;
  let da = q.a - p.a; da = Math.atan2(Math.sin(da), Math.cos(da));
  const a = p.a + da * t;
  return { x: p.x + (q.x - p.x) * t - Math.sin(a) * off, z: p.z + (q.z - p.z) * t + Math.cos(a) * off, a };
}

export const START_S = LEN - 75;   // garis start/finis
export const LAPS = 3;
// baris senjata: 3 lajur berisi, 1 lajur kosong (bergantian)
export const ITEM_ROWS = [
  { at: 0.135, empty: 1 }, { at: 0.27, empty: 3 }, { at: 0.5, empty: 0 }, { at: 0.715, empty: 2 }, { at: 0.88, empty: 1 },
].map(r => ({ s: f(r.at), empty: r.empty }));
