// Bolki Vahi: small inline drawings (no image files, so the app stays light and works offline).

// An open account book with sound waves rising from it.
export const LOGO = `<svg viewBox="0 0 64 64" aria-hidden="true"><path d="M7 22c8-4.5 16.5-4.5 25 1.5V56c-8.5-6-17-6-25-1.5z" fill="#FFD27A"/><path d="M57 22c-8-4.5-16.5-4.5-25 1.5V56c8.5-6 17-6 25-1.5z" fill="#F2A516"/><path d="M32 23.5V56" stroke="#6E1D2E" stroke-width="1.6"/><path d="M25 14.5a10 10 0 0 1 14 0" fill="none" stroke="#fff" stroke-width="3.4" stroke-linecap="round"/><path d="M19.5 9a17.5 17.5 0 0 1 25 0" fill="none" stroke="#fff" stroke-width="3.4" stroke-linecap="round" opacity=".55"/></svg>`;

export const MIC = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="2.5" width="6" height="12" rx="3"/><path d="M5 10.5a7 7 0 0 0 14 0"/><path d="M12 17.5v4"/></svg>`;

export const TICK = `<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>`;

// Warli-style ring of women holding hands: the bachat gat meeting circle.
export function warli(n = 10, r = 58, color = '#fff') {
  const a = Math.PI / n, R = r + 17;
  const hx = (R * Math.sin(a)).toFixed(1), hy = (r - R * Math.cos(a)).toFixed(1);
  const fig = `<circle cx="0" cy="-31" r="5.5"/><path d="M-8 -24H8L0 -13.5Z"/><path d="M0 -13.5L-8 -3H8Z"/>`
    + `<path d="M-7 -21L-${hx} ${hy}M7 -21L${hx} ${hy}M-4 -3L-7 7M4 -3L7 7" fill="none" stroke-width="2.4" stroke-linecap="round"/>`;
  const figs = Array.from({ length: n }, (_, i) => `<g transform="rotate(${(360 * i / n).toFixed(1)}) translate(0 ${-r})">${fig}</g>`).join('');
  const s = r + 44;
  return `<svg viewBox="${-s} ${-s} ${2 * s} ${2 * s}" fill="${color}" stroke="${color}" aria-hidden="true">${figs}`
    + `<circle r="${r - 22}" fill="none" stroke-width="2" stroke-dasharray="2 6" stroke-linecap="round"/><circle r="9"/></svg>`;
}

// A steady colour per member, so each woman keeps "her" colour on every screen.
export function hue(name) {
  let h = 7;
  for (const c of String(name || '')) h = (h * 31 + c.codePointAt(0)) % 360;
  return h;
}
