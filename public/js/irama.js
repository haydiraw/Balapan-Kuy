// Irama gambar mode ponsel: jeda yang rata di layar 60/90/120 Hz, dan ketajaman turun kalau HP keteteran.
const SCALES = [1, 0.8, 0.65, 0.5];

export function createIrama() {
  const seen = []; let prev = null, skip = 0, last = null, start = null, n = 0, late = 0, sum = 0, level = 0, fps = 0, before = 0, floor = SCALES.length - 1, good = 0, raises = 0;
  return {
    /** dipanggil tiap rAF; true = gambar sekarang */
    tick(now) {
      if (start == null) start = now;
      if (prev != null && now - prev < 100) { seen.push(now - prev); if (seen.length > 60) seen.shift(); }
      prev = now;
      const s = [...seen].sort((a, b) => a - b), vsync = Math.min(1000 / 60, s.length ? s[Math.floor(s.length * 0.2)] : 1000 / 60); // tidak ada layar di bawah 60 Hz
      const every = Math.max(1, Math.floor(1000 / 60 / vsync + 0.51)); // 60 Hz: 1, 90 Hz dan 120 Hz: 2
      if (++skip < every) return false;
      skip = 0;
      const gap = last == null ? 0 : now - last; last = now;
      if (gap > 0 && gap < 200) { n++; sum += gap; if (gap > vsync * every * 1.4) late++; }
      if (sum >= 2000) {
        fps = Math.round(n * 1000 / sum);
        // 4 detik pertama dilewati: saat itu HP masih menyiapkan grafis
        if (now - start > 4000) {
          if (late > n * 0.25 && level < floor) { before = before || fps; level++; good = 0; }
          // sudah paling rendah tapi tetap tidak lebih lancar (mis. HP mode hemat daya): percuma buram, kembalikan
          else if (before && level === SCALES.length - 1 && fps < before * 1.1) { level = floor = 0; before = 0; }
          else {
            good = late < n * 0.05 ? good + 1 : 0;
            if (good >= 5 && level > 0 && raises < 3) { level--; raises++; good = 0; if (!level) before = 0; } // lancar 10 detik: tajamkan lagi
          }
        }
        n = late = sum = 0;
      }
      return true;
    },
    get scale() { return SCALES[level]; },
    get fps() { return fps; },
  };
}
