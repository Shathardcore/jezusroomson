/**
 * The classic JEZUSROOMSON wordmark: gold "JEZUS" with a floating halo on the J,
 * mint "R[window][cracked window]M", pink "SON"; extruded shadows, gentle float.
 * Styles live in style.css (.jzl …).
 */
function win(cracked: boolean): string {
  const id = cracked ? 1 : 0;
  return `<svg class="jzw${cracked ? ' cr' : ''}" viewBox="0 0 100 120" aria-hidden="true"><defs><linearGradient id="jzs${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#bff6ff"/><stop offset=".55" stop-color="#7ff0c4"/><stop offset="1" stop-color="#3fb59a"/></linearGradient>` +
    `<linearGradient id="jzg${id}" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity=".75"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>` +
    `<clipPath id="jzc${id}"><rect x="14" y="14" width="72" height="92" rx="9"/></clipPath></defs>` +
    `<rect x="6" y="6" width="88" height="108" rx="16" fill="#1c1430" stroke="#1c1430" stroke-width="12"/>` +
    `<rect x="14" y="14" width="72" height="92" rx="9" fill="url(#jzs${id})"/>` +
    `<g clip-path="url(#jzc${id})"><rect class="jzShine" x="-60" y="0" width="40" height="120" fill="url(#jzg${id})" transform="skewX(-20)"/></g>` +
    `<path d="M50 14V106M14 60H86" stroke="#1c1430" stroke-width="9"/>` +
    `<path d="M20 22l14 0M20 22l0 16" stroke="#fff" stroke-width="5" stroke-linecap="round" opacity=".8"/>` +
    (cracked ? `<path d="M62 36l7 12-9 6 12 9-4 9 10 5M69 48l11-4M60 54l-6 8" stroke="#fff" stroke-width="3.2" fill="none" stroke-linejoin="round" stroke-linecap="round"/>` : '') +
    `</svg>`;
}

/** Returns the logo element (static markup, no user data). */
export function makeLogo(small = false): HTMLElement {
  const d = document.createElement('div');
  d.className = `jzl${small ? ' sm' : ''}`;
  d.setAttribute('role', 'img');
  d.setAttribute('aria-label', 'JEZUSROOMSON');
  const letters = (s: string, from: number) => [...s].map((c, i) => `<b style="--i:${from + i}">${c}</b>`).join('');
  d.innerHTML = `<div class="jzr"><span class="jzA"><span class="jzJ"><b style="--i:0">J</b><i class="jzH"></i></span>${letters('EZUS', 1)}</span>` +
    `<span class="jzB"><b style="--i:5">R</b>${win(false)}${win(true)}<b style="--i:8">M</b></span><span class="jzC">${letters('SON', 9)}</span></div>`;
  return d;
}
