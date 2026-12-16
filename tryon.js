/* BRITL garment drawings (used for showcase tiles) and the AI Fitment placeholder button.
   AI Fitment is not built yet: the button only shows a coming-soon message. */
(function () {
    const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // Garment drawings in a 100 x 120 box (shoulders near y=8). fill = colour or url(#pattern)
  const tunic = (len, f, sleeve, flare) => { const fl = flare || 0, y = 8 + len; return '<path d="M32 8 Q50 16 68 8 L' + (sleeve === 0 ? '78 20 L70 28' : '90 24 L82 40 L70 32') + ' L' + (70 + fl) + ' ' + y + ' L' + (30 - fl) + ' ' + y + ' L30 ' + (sleeve === 0 ? '28 L22 20' : '32 L18 40 L10 24') + ' Z" fill="' + f + '" stroke="#0003"/>'; };
  const vneck = '<path d="M42 9 L50 26 L58 9" fill="#fff" fill-opacity=".55" stroke="#0003"/>';
  const pants = (top, f, shorts) => '<path d="M32 ' + top + ' L68 ' + top + ' L' + (shorts ? '70 ' + (top + 18) + ' L52 ' + (top + 18) + ' L50 ' + (top + 8) + ' L48 ' + (top + 18) + ' L30 ' + (top + 18) : '66 118 L52 118 L50 ' + (top + 14) + ' L48 118 L34 118') + ' Z" fill="' + f + '" stroke="#0003"/>';
  const ART = {
    salwar: (f) => pants(80, f + '" fill-opacity=".8') + tunic(76, f, 1, 9) + vneck + '<path d="M30 20 Q52 34 74 22" stroke="#d8b26a" stroke-width="4" fill="none"/>',
    kurta: (f) => pants(86, '#e9e3da') + tunic(88, f, 1, 3) + vneck,
    blouse: (f) => tunic(34, f),
    saree: (f) => '<path d="M30 44 L70 44 L78 118 L22 118 Z" fill="' + f + '" stroke="#0003"/><path d="M32 8 L68 8 L76 66 L52 44 Z" fill="' + f + '" fill-opacity=".72" stroke="#0003"/>' + tunic(30, '#d8b26a', 0),
    lehenga: (f) => '<path d="M32 40 L68 40 L94 118 L6 118 Z" fill="' + f + '" stroke="#0003"/>' + tunic(32, f, 0) + '<path d="M32 40 L68 40" stroke="#d8b26a" stroke-width="3"/>',
    dress: (f) => '<path d="M34 8 Q50 16 66 8 L70 38 L92 112 L8 112 L30 38 Z" fill="' + f + '" stroke="#0003"/>',
    frock: (f) => '<path d="M34 8 Q50 16 66 8 L70 34 L90 92 L10 92 L30 34 Z" fill="' + f + '" stroke="#0003"/>',
    shirttrouser: (f) => pants(62, '#454a5e') + tunic(58, f) + '<path d="M44 8 L50 18 L56 8" fill="#fff" stroke="#0003"/>',
    sherwani: (f) => pants(96, '#e9e3da') + tunic(96, f) + '<path d="M50 14 L50 100" stroke="#d8b26a" stroke-width="2" stroke-dasharray="2 6"/><path d="M42 8 L50 16 L58 8" fill="#d8b26a"/>',
    suit: (f) => pants(66, '#2d3142') + tunic(64, f) + '<path d="M44 8 L50 46 L56 8 Z" fill="#fff" stroke="#0003"/><path d="M50 14 L47 40 L50 36 L53 40 Z" fill="#a43b32"/>',
    kidshort: (f) => pants(54, '#45557a', true) + tunic(48, f),
  };
  const art = (kind, fill) => (ART[kind] || ART.kurta)(fill);

  const kindFor = (p, g, fabric) => {
    const kid = g === 'Girls' || g === 'Boys', men = g === 'Men' || g === 'Boys';
    if (p === 'Blouse') return 'blouse'; if (p === 'Saree & ethnic wear') return 'saree'; if (p === 'Lehenga') return 'lehenga';
    if (p === 'Kurta / salwar') return men ? 'kurta' : 'salwar'; if (p === 'Shirt / trousers') return 'shirttrouser';
    if (p === 'Suit / sherwani') return (fabric === 'Velvet' || fabric === 'Silk') ? 'sherwani' : 'suit';
    if (p === 'Dress / western') return 'dress'; if (p === 'Kidswear') return g === 'Boys' ? 'kidshort' : 'frock'; return 'kurta';
  };
  let root = null;
  function open() {
    if (!root) {
      const st = document.createElement('style');
      st.textContent = '.fitm{position:fixed;inset:0;background:#2a0e1a99;display:flex;align-items:center;justify-content:center;padding:16px;z-index:9999;font-family:"DM Sans",sans-serif}.fitm[hidden]{display:none}.fitm .b{background:#fff;border-radius:14px;max-width:380px;width:100%;padding:24px;text-align:center;color:#34232c}.fitm h3{font:600 24px "Playfair Display",serif;color:#5a1834;margin:0 0 6px}.fitm p{font-size:16px;line-height:1.6;margin:6px 0 16px;color:#6d6068}.fitm button{border:1px solid #5a1834;background:#5a1834;color:#fff;border-radius:6px;padding:12px 22px;font:700 14px "DM Sans",sans-serif;cursor:pointer}';
      document.head.appendChild(st);
      root = document.createElement('div'); root.className = 'fitm'; root.hidden = true; root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'true');
      root.innerHTML = '<div class="b"><h3>AI Fitment</h3><p>AI Fitment is coming soon. You will be able to check how a design fits you before you order.</p><button type="button">OK</button></div>';
      document.body.appendChild(root);
      root.addEventListener('click', (e) => { if (e.target === root || e.target.tagName === 'BUTTON') root.hidden = true; });
      document.addEventListener('keydown', (e) => { if (e.key === 'Escape') root.hidden = true; });
    }
    root.hidden = false; root.querySelector('button').focus();
  }
  window.BRITLTryOn = { open, close: () => { if (root) root.hidden = true; } };
  window.BRITLArt = { art, kindFor };
})();
