// Dipakai layar besar dan HP.
window.BM = (() => {
  const COLORS = [
    { hex: '#d9402f', name: 'MERAH' },
    { hex: '#2f7fd0', name: 'BIRU' },
    { hex: '#e8a512', name: 'KUNING' },
    { hex: '#3f9d57', name: 'HIJAU' },
  ];
  const WEAPONS = {
    rocket: 'Roket', oil: 'Oli', hammer: 'Palu', bolt: 'Petir', turbo: 'Turbo', shield: 'Tameng', magnet: 'Magnet', tornado: 'Tornado',
  };
  const st = 'stroke="#3b2314" stroke-width="1.6" stroke-linejoin="round"';
  const ICONS = {
    rocket: `<path d="M12 1c4 3 5 8 4 13H8C7 9 8 4 12 1z" fill="#fff" ${st}/><path d="M8 11l-4 6h4zM16 11l4 6h-4z" fill="#d9402f" ${st}/><circle cx="12" cy="8.5" r="2" fill="#2f7fd0"/><path d="M9.5 16h5L12 23z" fill="#ff8a1f"/>`,
    oil: `<rect x="5" y="4" width="14" height="17" rx="2" fill="#2b2f3a" ${st}/><rect x="5" y="9" width="14" height="6" fill="#f2b01e" ${st}/>`,
    hammer: `<rect x="10.4" y="8" width="3.2" height="15" rx="1" fill="#c98a4b" ${st}/><rect x="3" y="2" width="18" height="8" rx="2" fill="#aab4c6" ${st}/>`,
    bolt: `<path d="M14 1L4 13h6l-2 10L20 9h-6z" fill="#ffd21f" ${st}/>`,
    turbo: `<path d="M12 1l8 9H4z" fill="#ff8a1f" ${st}/><path d="M12 11l8 9H4z" fill="#ff8a1f" ${st}/>`,
    shield: `<path d="M12 2l9 3v7c0 6-4 9-9 11-5-2-9-5-9-11V5z" fill="#2f7fd0" ${st}/>`,
    magnet: `<path d="M3 3h6v9a3 3 0 006 0V3h6v9a9 9 0 01-18 0z" fill="#d9402f" ${st}/>`,
    tornado: `<path d="M2 3h20l-3 4H5z" fill="#cfd8e6" ${st}/><path d="M5 8h14l-3 4H8z" fill="#aab4c6" ${st}/><path d="M8 13h9l-3 4h-3z" fill="#8d99ad" ${st}/><path d="M10 18h5l-4 5z" fill="#6f7b91" ${st}/>`,
  };
  const icon = k => (k && ICONS[k]) ? `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[k]}</svg>` : '';
  const car = (c, w = 120, h = 64) => `<svg class="carimg" width="${w}" height="${h}" viewBox="0 0 120 64" aria-hidden="true"><path d="M30 24l8-14h34l14 14z" fill="${c}"/><path d="M40 23l5-9h11v9zM61 23v-9h9l9 9z" fill="#26303f"/><rect x="8" y="22" width="106" height="24" rx="11" fill="${c}"/><rect x="8" y="30" width="106" height="5" fill="#fff6e2"/><g fill="#1d1d22"><circle cx="32" cy="48" r="13"/><circle cx="90" cy="48" r="13"/></g><g fill="#fff6e2"><circle cx="32" cy="48" r="5"/><circle cx="90" cy="48" r="5"/></g></svg>`;
  const esc = t => String(t).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
  const wsUrl = () => (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws';
  return { COLORS, WEAPONS, icon, car, esc, wsUrl };
})();
