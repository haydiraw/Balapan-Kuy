// Jam putar untuk mode ponsel: seberapa jauh di belakang server gambarnya diputar.
// Jaringan yang tersendat butuh jarak lebih jauh; jaringan lancar cukup dekat supaya setir terasa cepat.
const MIN = 70, MAX = 260; // ms

export function createJam() {
  const lags = []; let offset = null, target = 100, delay = 100, last = -Infinity;
  return {
    /** ts = jam server saat dikirim, now = jam HP saat diterima */
    arrive(ts, now) {
      lags.push(now - ts); if (lags.length > 90) lags.shift(); // 3 detik terakhir
      offset = Math.min(...lags); // kiriman tercepat = selisih jam
      const s = lags.map(v => v - offset).sort((a, b) => a - b);
      target = Math.max(MIN, Math.min(MAX, s[Math.floor(s.length * 0.95)] + 40));
    },
    /** waktu server yang digambar sekarang */
    time(now, dt) {
      // naik cepat begitu tersendat, turun pelan; berubah sedikit demi sedikit supaya tidak terlihat meloncat
      delay += Math.max(-8 * dt, Math.min(180 * dt, target - delay));
      return last = Math.max(last, now - offset - delay); // waktu tidak pernah mundur
    },
    get delay() { return delay; },
  };
}
