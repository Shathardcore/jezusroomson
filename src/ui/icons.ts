/**
 * Game icon set that replaces colour emoji everywhere (user: "заменить эмодзи на нормальную графику").
 * One flat two-tone SVG per emoji (24×24). `installIcons()` runs once at boot and:
 *  - swaps emoji in DOM text for inline icons (MutationObserver over the page),
 *  - patches CanvasRenderingContext2D.fillText/measureText so canvas text (HUDs, speech bubbles,
 *    signs, mini-games) draws the icons too; each icon takes one em of width.
 * Content keeps writing plain emoji; unknown symbols stay as they are.
 */
const R = '#ff5a6a', G = '#ffd24a', O = '#ff9a3a', GR = '#5ad87a', B = '#5ab4ff', P = '#b58aff', W = '#f4f0ff', S = '#9aa0b0', BR = '#a8703a', PK = '#ff8fc8', C = '#6ae8ff', D = '#2a1a30', Y = '#ffe066';
const face = (fill: string, extra: string) => `<circle cx="12" cy="12" r="10" fill="${fill}"/>${extra}`;
const medal = (c: string, n: string) => `<path d="M7 2h4l2 6H9zM17 2h-4l-2 6h4z" fill="${R}"/><circle cx="12" cy="15" r="7" fill="${c}"/><circle cx="12" cy="15" r="4.6" fill="none" stroke="${D}" stroke-opacity=".25" stroke-width="1.2"/><text x="12" y="18.2" font-size="8" font-weight="800" text-anchor="middle" fill="${D}" font-family="sans-serif">${n}</text>`;
const SVG: Record<string, string> = {
  '⏱': `<circle cx="12" cy="13.5" r="8.5" fill="${W}"/><rect x="10" y="1.5" width="4" height="3" rx="1" fill="${S}"/><path d="M12 13.5V8" stroke="${R}" stroke-width="2" stroke-linecap="round"/><circle cx="12" cy="13.5" r="1.5" fill="${D}"/>`,
  '☕': `<path d="M4 9h13v6a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5z" fill="${W}"/><path d="M17 11h1.5a2.5 2.5 0 0 1 0 5H17" fill="none" stroke="${W}" stroke-width="2"/><rect x="5.5" y="9" width="10" height="2.2" fill="${BR}"/><path d="M8 3c-1 1.5 1 2.5 0 4M12 3c-1 1.5 1 2.5 0 4" stroke="${S}" stroke-width="1.4" fill="none" stroke-linecap="round"/>`,
  '⚔': `<path d="M4 3l11 11-2 2L2 5V3zM20 3L9 14l2 2L22 5V3z" fill="${S}"/><path d="M5 15l4 4M19 15l-4 4" stroke="${BR}" stroke-width="3" stroke-linecap="round"/>`,
  '⚙': `<path d="M10 2h4l.6 3 2.4 1 2.6-1.7 2.8 2.8L20.7 9.7l1 2.3 2.3.6v4l-3 .6-1 2.4 1.7 2.6-2.8 2.8-2.6-1.7-2.4 1-.6 3h-4l-.6-3-2.4-1-2.6 1.7-2.8-2.8L5 17.3 4 15l-3-.6v-4l3-.6 1-2.4L3.3 4.8l2.8-2.8L8.7 3.7 11 2.7z" transform="scale(.92) translate(1 1)" fill="${S}"/><circle cx="12" cy="12" r="3.5" fill="${D}"/>`,
  '⚠': `<path d="M12 2l11 19H1z" fill="${G}"/><rect x="11" y="8" width="2" height="7" rx="1" fill="${D}"/><circle cx="12" cy="18" r="1.3" fill="${D}"/>`,
  '⚡': `<path d="M14 1L4 14h7l-2 9 11-13h-7z" fill="${Y}"/>`,
  '⛏': `<path d="M3 7c4-4 12-4 18 0-5-1.5-13-1.5-18 0z" fill="${S}" stroke="${S}" stroke-width="2" stroke-linejoin="round"/><path d="M12 5l-2 17" stroke="${BR}" stroke-width="2.6" stroke-linecap="round"/>`,
  '✨': `<path d="M10 2l2 6 6 2-6 2-2 6-2-6-6-2 6-2z" fill="${Y}"/><path d="M19 13l1 3 3 1-3 1-1 3-1-3-3-1 3-1z" fill="${W}"/>`,
  '❄': `<g stroke="${C}" stroke-width="2" stroke-linecap="round"><path d="M12 2v20M3.3 7l17.4 10M3.3 17L20.7 7"/><path d="M9 4l3 2 3-2M9 20l3-2 3 2" fill="none"/></g>`,
  '❤': `<path d="M12 21C5 16 2 12 2 8a5 5 0 0 1 10-1 5 5 0 0 1 10 1c0 4-3 8-10 13z" fill="${R}"/><circle cx="7.5" cy="8" r="1.6" fill="#fff" opacity=".6"/>`,
  '➕': `<rect x="10" y="3" width="4" height="18" rx="2" fill="${GR}"/><rect x="3" y="10" width="18" height="4" rx="2" fill="${GR}"/>`,
  '⭕': `<circle cx="12" cy="12" r="8" fill="none" stroke="${R}" stroke-width="3.4"/>`,
  '🌅': `<rect x="1" y="2" width="22" height="20" rx="4" fill="${P}"/><circle cx="12" cy="15" r="6" fill="${G}"/><rect x="1" y="15" width="22" height="7" rx="0" fill="${B}"/><path d="M5 17h5M14 19h5" stroke="${W}" stroke-width="1.2"/>`,
  '🌋': `<path d="M2 22l7-12h6l7 12z" fill="${BR}"/><path d="M9 10l2 4 2-2 2-2z" fill="${O}"/><path d="M10 7c0-3 4-3 4-6M12 8c1-2 3-2 4-4" stroke="${S}" stroke-width="1.6" fill="none" stroke-linecap="round"/>`,
  '🌩': `<path d="M6 13a5 5 0 0 1 1-10 6 6 0 0 1 11 2 4 4 0 0 1 0 8z" fill="${S}"/><path d="M13 12l-4 6h3l-1 5 5-7h-3l1-4z" fill="${Y}"/>`,
  '🌪': `<g stroke="${S}" stroke-width="2.2" stroke-linecap="round"><path d="M3 4h18M5 8h14M8 12h10M9 16h7M10 20h4"/></g>`,
  '🌵': `<rect x="10" y="2" width="4.5" height="20" rx="2.2" fill="${GR}"/><path d="M5 7v4a2 2 0 0 0 2 2h3M19.5 5v5a2 2 0 0 1-2 2H14.5" stroke="${GR}" stroke-width="3.2" fill="none" stroke-linecap="round"/>`,
  '🌿': `<path d="M4 21C5 10 12 4 21 3c-1 9-7 16-17 18z" fill="${GR}"/><path d="M5 20C9 14 13 10 18 6" stroke="#2f8a4a" stroke-width="1.6" fill="none"/>`,
  '🍊': `<circle cx="12" cy="13.5" r="8.5" fill="${O}"/><path d="M12 5c1-2 4-3 6-2-1 2-3 3-6 2z" fill="${GR}"/><circle cx="9" cy="10.5" r="1.8" fill="#fff" opacity=".45"/>`,
  '🍋': `<ellipse cx="12" cy="12" rx="9.5" ry="7" transform="rotate(-30 12 12)" fill="${Y}"/><circle cx="9" cy="10" r="1.6" fill="#fff" opacity=".5"/>`,
  '🍯': `<path d="M5 9h14v9a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4z" fill="${O}"/><rect x="4" y="5" width="16" height="4" rx="1.5" fill="${BR}"/><path d="M8 13h8" stroke="${Y}" stroke-width="2" stroke-linecap="round"/>`,
  '🍽': `<circle cx="12" cy="12" r="7" fill="${W}"/><circle cx="12" cy="12" r="4.5" fill="none" stroke="${S}"/><path d="M2.5 3v6M4.5 3v18M21 3c-2 2-2 6 0 8v10" stroke="${S}" stroke-width="1.6" fill="none" stroke-linecap="round"/>`,
  '🎆': `<g stroke-width="2" stroke-linecap="round"><path d="M12 12L12 2M12 12l7-7M12 12h10M12 12l7 7M12 12v10M12 12l-7 7M12 12H2M12 12L5 5" stroke="${PK}"/></g><circle cx="12" cy="12" r="2.5" fill="${Y}"/>`,
  '🎧': `<path d="M4 15v-3a8 8 0 0 1 16 0v3" fill="none" stroke="${S}" stroke-width="2.4"/><rect x="2" y="13" width="5" height="8" rx="2" fill="${P}"/><rect x="17" y="13" width="5" height="8" rx="2" fill="${P}"/>`,
  '🎯': `<circle cx="12" cy="12" r="10" fill="${R}"/><circle cx="12" cy="12" r="7" fill="${W}"/><circle cx="12" cy="12" r="4" fill="${R}"/><circle cx="12" cy="12" r="1.5" fill="${W}"/>`,
  '🎵': `<path d="M9 18V5l11-2v13" fill="none" stroke="${P}" stroke-width="2.2"/><circle cx="6.5" cy="18" r="3.2" fill="${P}"/><circle cx="17.5" cy="16" r="3.2" fill="${P}"/>`,
  '🏁': `<path d="M4 2v20" stroke="${S}" stroke-width="2" stroke-linecap="round"/><path d="M5 3h15v10H5z" fill="${W}"/><path d="M5 3h3.75v2.5H5zM12.5 3h3.75v2.5H12.5zM8.75 5.5h3.75V8H8.75zM16.25 5.5H20V8h-3.75zM5 8h3.75v2.5H5zM12.5 8h3.75v2.5H12.5zM8.75 10.5h3.75V13H8.75zM16.25 10.5H20V13h-3.75z" fill="${D}"/>`,
  '🏅': medal(G, '★'),
  '🥇': medal(G, '1'),
  '🥈': medal('#d8dce8', '2'),
  '🥉': medal('#d89a5a', '3'),
  '🏆': `<path d="M6 2h12v6a6 6 0 0 1-12 0z" fill="${G}"/><path d="M6 4H3a3 3 0 0 0 3 5M18 4h3a3 3 0 0 1-3 5" fill="none" stroke="${G}" stroke-width="1.8"/><rect x="10.5" y="13" width="3" height="4" fill="${G}"/><rect x="7" y="17" width="10" height="4" rx="1" fill="${BR}"/><circle cx="10" cy="6" r="1.3" fill="#fff" opacity=".55"/>`,
  '🏙': `<rect x="2" y="9" width="6" height="13" fill="${P}"/><rect x="9" y="3" width="6" height="19" fill="${B}"/><rect x="16" y="12" width="6" height="10" fill="${P}"/><path d="M11 6h2M11 9h2M11 12h2M11 15h2M4 12h2M4 15h2M18 15h2" stroke="${Y}" stroke-width="1.4"/>`,
  '🏝': `<ellipse cx="12" cy="20" rx="10" ry="3" fill="${G}"/><path d="M12 20c0-6 1-10 3-13" stroke="${BR}" stroke-width="2" fill="none"/><path d="M15 7c-3-3-8-2-10 0 3-1 6 0 10 0zM15 7c2-3 6-3 8-1-3 0-5 0-8 1z" fill="${GR}"/>`,
  '🐈': `<path d="M5 9L4 3l5 3h6l5-3-1 6a8 7 0 1 1-14 0z" fill="${O}"/><circle cx="9" cy="12" r="1.5" fill="${D}"/><circle cx="15" cy="12" r="1.5" fill="${D}"/><path d="M11 15h2l-1 1z" fill="${PK}"/><path d="M2 14h5M2 17l5-1M22 14h-5M22 17l-5-1" stroke="${W}" stroke-width=".9"/>`,
  '🐍': `<path d="M4 20c4 0 4-5 8-5s4 5 8 5" fill="none" stroke="${GR}" stroke-width="3.5" stroke-linecap="round"/><path d="M12 15c-4 0-6-3-4-6s6-2 7-5" fill="none" stroke="${GR}" stroke-width="3.5" stroke-linecap="round"/><circle cx="15.5" cy="3.8" r="2.6" fill="${GR}"/><circle cx="16.3" cy="3.3" r=".8" fill="${D}"/><path d="M18 4.5l2.5 1" stroke="${R}" stroke-width="1"/>`,
  '🐕': `<ellipse cx="12" cy="13" rx="7" ry="6.5" fill="${BR}"/><path d="M5 8c-2 2-2 7 0 8 1-2 1-5 2-7zM19 8c2 2 2 7 0 8-1-2-1-5-2-7z" fill="#6a4420"/><circle cx="9.5" cy="12" r="1.3" fill="${D}"/><circle cx="14.5" cy="12" r="1.3" fill="${D}"/><ellipse cx="12" cy="15.5" rx="2" ry="1.4" fill="${D}"/>`,
  '🐙': `<path d="M5 11a7 7 0 0 1 14 0v3H5z" fill="${PK}"/><path d="M6 14c0 4-2 5-3 6M9 14c0 4-1 6-1 8M12 14v8M15 14c0 4 1 6 1 8M18 14c0 4 2 5 3 6" stroke="${PK}" stroke-width="2.2" fill="none" stroke-linecap="round"/><circle cx="9.5" cy="10" r="1.4" fill="${D}"/><circle cx="14.5" cy="10" r="1.4" fill="${D}"/>`,
  '🐟': `<path d="M2 12c4-6 11-6 15 0-4 6-11 6-15 0z" fill="${B}"/><path d="M16 12l6-5v10z" fill="${B}"/><circle cx="7" cy="11" r="1.3" fill="${D}"/>`,
  '🐢': `<ellipse cx="11" cy="13" rx="8" ry="6" fill="${GR}"/><path d="M7 10l4-3 4 3-1.5 5h-5z" fill="none" stroke="#2f8a4a" stroke-width="1.2"/><circle cx="20.5" cy="12" r="2.4" fill="#8ae8a0"/><path d="M5 18v2M16 18v2" stroke="#8ae8a0" stroke-width="2.4" stroke-linecap="round"/>`,
  '🐾': `<ellipse cx="12" cy="16" rx="5" ry="4.2" fill="${PK}"/><ellipse cx="5.5" cy="10" rx="2" ry="2.6" fill="${PK}"/><ellipse cx="9.5" cy="5.5" rx="2" ry="2.6" fill="${PK}"/><ellipse cx="14.5" cy="5.5" rx="2" ry="2.6" fill="${PK}"/><ellipse cx="18.5" cy="10" rx="2" ry="2.6" fill="${PK}"/>`,
  '👁': `<path d="M1 12c5-8 17-8 22 0-5 8-17 8-22 0z" fill="${W}"/><circle cx="12" cy="12" r="4.5" fill="${GR}"/><circle cx="12" cy="12" r="2.2" fill="${D}"/>`,
  '👆': `<path d="M10 11V3.5a1.5 1.5 0 0 1 3 0V11l5 1.2c1.5.4 2.3 1.9 1.8 3.4L18 21H9l-4-5c-1-1.3.5-3 2-2l3 2z" fill="#ffd0a8"/>`,
  '👋': `<path d="M7 13V5a1.5 1.5 0 0 1 3 0v6V3.5a1.5 1.5 0 0 1 3 0V11V4.5a1.5 1.5 0 0 1 3 0V12v-4a1.5 1.5 0 0 1 3 0v7a7 7 0 0 1-12.5 4L3 15c-1-1.5 1-3 2.5-2z" fill="#ffd0a8"/>`,
  '👑': `<path d="M2 8l5 4 5-8 5 8 5-4-2 12H4z" fill="${G}"/><circle cx="12" cy="15" r="1.6" fill="${R}"/><circle cx="7.5" cy="16" r="1.2" fill="${B}"/><circle cx="16.5" cy="16" r="1.2" fill="${B}"/>`,
  '👕': `<path d="M8 2l4 2 4-2 6 4-3 4-2-1v13H7V9l-2 1-3-4z" fill="${PK}"/>`,
  '👟': `<path d="M2 17l1-8h5c1 3 4 4 8 4 4 0 6 1 6 4v2H2z" fill="${W}"/><rect x="2" y="18" width="20" height="2.6" rx="1.2" fill="${B}"/><path d="M8 11l2 1M10 9.5l2 1" stroke="${S}" stroke-width="1"/>`,
  '👤': `<circle cx="12" cy="8" r="5" fill="${S}"/><path d="M3 22a9 8 0 0 1 18 0z" fill="${S}"/>`,
  '👻': `<path d="M4 22V11a8 8 0 0 1 16 0v11l-2.7-2-2.6 2-2.7-2-2.6 2-2.7-2z" fill="${W}"/><ellipse cx="9" cy="11" rx="1.6" ry="2.2" fill="${D}"/><ellipse cx="15" cy="11" rx="1.6" ry="2.2" fill="${D}"/>`,
  '💀': `<path d="M4 11a8 8 0 0 1 16 0c0 3-1 4-2 5v4H6v-4c-1-1-2-2-2-5z" fill="${W}"/><circle cx="8.8" cy="11.5" r="2.4" fill="${D}"/><circle cx="15.2" cy="11.5" r="2.4" fill="${D}"/><path d="M12 14l-1 2h2z" fill="${D}"/><path d="M9 18v2M12 18v2M15 18v2" stroke="${D}" stroke-width="1"/>`,
  '💃': `<circle cx="13" cy="3.5" r="2.4" fill="#ffd0a8"/><path d="M12 6l-1 6-5 9h13l-5-9 1-3 4-3" fill="${R}"/><path d="M11 8L6 6" stroke="#ffd0a8" stroke-width="1.6" stroke-linecap="round"/>`,
  '💍': `<circle cx="12" cy="15" r="6.5" fill="none" stroke="${G}" stroke-width="2.4"/><path d="M9 6l3-4 3 4-3 3z" fill="${C}"/>`,
  '💎': `<path d="M6 3h12l4 6-10 13L2 9z" fill="${C}"/><path d="M2 9h20M9 3l3 6 3-6M12 9v13" stroke="#fff" stroke-opacity=".5" stroke-width="1" fill="none"/>`,
  '💡': `<path d="M12 2a7 7 0 0 0-4 12.7V18h8v-3.3A7 7 0 0 0 12 2z" fill="${Y}"/><rect x="8" y="18.5" width="8" height="3.5" rx="1" fill="${S}"/>`,
  '💥': `<path d="M12 1l2.2 6.5L20 4l-2.5 6.3L23 12l-5.5 2 2.5 6.3-5.8-3.5L12 23l-2.2-6.2L4 20.3 6.5 14 1 12l5.5-1.7L4 4l5.8 3.5z" fill="${O}"/><circle cx="12" cy="12" r="3.8" fill="${Y}"/>`,
  '💧': `<path d="M12 2C9 7 5 11 5 15a7 7 0 0 0 14 0c0-4-4-8-7-13z" fill="${B}"/><path d="M9 15a3 3 0 0 0 3 3" stroke="#fff" stroke-opacity=".6" stroke-width="1.4" fill="none"/>`,
  '💨': `<g stroke="${C}" stroke-width="2.2" stroke-linecap="round" fill="none"><path d="M2 8h12a3 3 0 1 0-3-3M2 13h17a3 3 0 1 1-3 3M2 18h8"/></g>`,
  '💪': `<path d="M5 20c-2-5 0-12 4-16h4l-1 3h-2l-1 4c3-2 8-2 10 2 2 5-2 8-6 8z" fill="#ffd0a8"/>`,
  '📚': `<rect x="3" y="15" width="18" height="5" rx="1" fill="${B}"/><rect x="4" y="9.5" width="16" height="5" rx="1" fill="${R}"/><rect x="5" y="4" width="14" height="5" rx="1" fill="${GR}"/>`,
  '📢': `<path d="M3 10h4l10-6v16L7 14H3z" fill="${G}"/><path d="M6 14l1.5 6h3L9 14" fill="${S}"/><path d="M20 9v6" stroke="${G}" stroke-width="2" stroke-linecap="round"/>`,
  '📼': `<rect x="2" y="5" width="20" height="14" rx="2" fill="#2a2430"/><rect x="4" y="7" width="16" height="6" rx="1" fill="#f0e2b0"/><circle cx="8.5" cy="10" r="1.8" fill="#2a2430"/><circle cx="15.5" cy="10" r="1.8" fill="#2a2430"/><path d="M7 19l1.5-3h7l1.5 3" fill="#4a4250"/>`,
  '📿': `<g fill="${P}"><circle cx="12" cy="3" r="1.6"/><circle cx="7" cy="5" r="1.6"/><circle cx="4" cy="9.5" r="1.6"/><circle cx="4.5" cy="14.5" r="1.6"/><circle cx="17" cy="5" r="1.6"/><circle cx="20" cy="9.5" r="1.6"/><circle cx="19.5" cy="14.5" r="1.6"/></g><path d="M12 14v8M9 18h6" stroke="${G}" stroke-width="2"/>`,
  '🔁': `<path d="M4 11V9a3 3 0 0 1 3-3h11M15 3l3 3-3 3M20 13v2a3 3 0 0 1-3 3H6M9 21l-3-3 3-3" fill="none" stroke="${B}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>`,
  '🔊': `<path d="M3 9h4l6-5v16l-6-5H3z" fill="${S}"/><path d="M16 8a5 5 0 0 1 0 8M19 5a9 9 0 0 1 0 14" stroke="${S}" stroke-width="2" fill="none" stroke-linecap="round"/>`,
  '🔒': `<path d="M7 10V7a5 5 0 0 1 10 0v3" fill="none" stroke="${S}" stroke-width="2.4"/><rect x="4" y="10" width="16" height="12" rx="2.5" fill="${G}"/><rect x="11" y="14" width="2" height="4" rx="1" fill="${D}"/>`,
  '🔥': `<path d="M12 1c1 4 6 6 6 12a6 6 0 0 1-12 0c0-3 2-5 3-6 0 2 1 3 2 3 0-3-1-6 1-9z" fill="${O}"/><path d="M12 12c1 2 3 3 3 5a3 3 0 0 1-6 0c0-2 2-3 3-5z" fill="${Y}"/>`,
  '🔨': `<rect x="3" y="3" width="11" height="6" rx="1.5" fill="${S}" transform="rotate(-45 8.5 6)"/><path d="M11 10l9 9" stroke="${BR}" stroke-width="3" stroke-linecap="round"/>`,
  '🔩': `<path d="M8 2h8l3 4-3 4H8L5 6z" fill="${S}"/><rect x="10" y="10" width="4" height="12" fill="${S}"/><path d="M10 13l4 1M10 16l4 1M10 19l4 1" stroke="${D}" stroke-width=".9"/>`,
  '🔫': `<path d="M2 7h19v5H11l-1 2H8l-1 8H3l1-9-2-1z" fill="${S}"/><rect x="19" y="5" width="2" height="2" fill="${S}"/>`,
  '🔱': `<path d="M12 2v20M5 3v5a7 7 0 0 0 14 0V3" stroke="${G}" stroke-width="2.2" fill="none" stroke-linecap="round"/><path d="M12 1l-2 3h4zM5 1L3 4h4zM19 1l-2 3h4z" fill="${G}"/>`,
  '🔲': `<rect x="3" y="3" width="18" height="18" rx="2" fill="${S}"/><rect x="7" y="7" width="10" height="10" fill="${D}"/>`,
  '🔴': `<circle cx="12" cy="12" r="9" fill="${R}"/><circle cx="9" cy="9" r="2.5" fill="#fff" opacity=".4"/>`,
  '🕸': `<g stroke="${W}" stroke-width="1.2" fill="none"><path d="M12 2v20M2 12h20M5 5l14 14M19 5L5 19"/><path d="M12 6l4.2 1.8L18 12l-1.8 4.2L12 18l-4.2-1.8L6 12l1.8-4.2z"/><path d="M12 9.5l1.8.7.7 1.8-.7 1.8-1.8.7-1.8-.7-.7-1.8.7-1.8z"/></g>`,
  '🖥': `<rect x="2" y="3" width="20" height="13" rx="2" fill="${S}"/><rect x="4" y="5" width="16" height="9" fill="#14331f"/><path d="M6 8h5M6 11h8" stroke="${GR}" stroke-width="1.4"/><path d="M9 16l-1 4h8l-1-4z" fill="${S}"/>`,
  '🗝': `<circle cx="7" cy="12" r="4.5" fill="none" stroke="${G}" stroke-width="2.6"/><path d="M11.5 12H22M18 12v4M21 12v3" stroke="${G}" stroke-width="2.6" stroke-linecap="round"/>`,
  '🗡': `<path d="M20 2l1 1-11 11-2-2z" fill="${W}"/><path d="M6 12l6 6M4 20l4-4" stroke="${BR}" stroke-width="2.6" stroke-linecap="round"/>`,
  '🗺': `<path d="M2 5l6-2 8 2 6-2v16l-6 2-8-2-6 2z" fill="#f0e2b0"/><path d="M8 3v16M16 5v16" stroke="${BR}" stroke-opacity=".5"/><path d="M4 12c3-2 6 2 9-1s5 1 7-1" stroke="${R}" stroke-width="1.4" stroke-dasharray="2 1.5" fill="none"/>`,
  '😂': face(Y, `<path d="M6 9l3 1.5M18 9l-3 1.5" stroke="${D}" stroke-width="1.6" stroke-linecap="round"/><path d="M6 13h12a6 6 0 0 1-12 0z" fill="${D}"/><path d="M4 11c-1 2 0 4 1 4M20 11c1 2 0 4-1 4" stroke="${B}" stroke-width="2" fill="none"/>`),
  '😠': face(O, `<path d="M6 8l4 2M18 8l-4 2" stroke="${D}" stroke-width="1.8" stroke-linecap="round"/><circle cx="8.5" cy="11.5" r="1.3" fill="${D}"/><circle cx="15.5" cy="11.5" r="1.3" fill="${D}"/><path d="M8 17c2-2 6-2 8 0" stroke="${D}" stroke-width="1.8" fill="none" stroke-linecap="round"/>`),
  '😡': face(R, `<path d="M6 8l4 2M18 8l-4 2" stroke="${D}" stroke-width="1.8" stroke-linecap="round"/><circle cx="8.5" cy="11.5" r="1.3" fill="${D}"/><circle cx="15.5" cy="11.5" r="1.3" fill="${D}"/><path d="M8 17c2-2 6-2 8 0" stroke="${D}" stroke-width="1.8" fill="none" stroke-linecap="round"/>`),
  '🤬': face(R, `<path d="M6 8l4 2M18 8l-4 2" stroke="${D}" stroke-width="1.8" stroke-linecap="round"/><rect x="6" y="14" width="12" height="4" rx="1" fill="${D}"/><path d="M8 15.5l1 1M11 15l1 2M14 15.5l1 1" stroke="${Y}" stroke-width="1"/>`),
  '😱': face('#c8d8ff', `<ellipse cx="8.5" cy="10" rx="1.8" ry="2.4" fill="${D}"/><ellipse cx="15.5" cy="10" rx="1.8" ry="2.4" fill="${D}"/><ellipse cx="12" cy="17" rx="2.6" ry="3.4" fill="${D}"/>`),
  '🚀': `<path d="M12 2c4 3 6 8 4 14H8C6 10 8 5 12 2z" fill="${W}"/><circle cx="12" cy="9" r="2" fill="${B}"/><path d="M8 13l-4 4 4 1zM16 13l4 4-4 1z" fill="${R}"/><path d="M10 17l2 5 2-5z" fill="${O}"/>`,
  '🚗': `<path d="M3 13l2-6h14l2 6v5H3z" fill="${R}"/><path d="M6 8h12l1.5 4h-15z" fill="${C}" opacity=".8"/><circle cx="7" cy="18" r="2.4" fill="${D}"/><circle cx="17" cy="18" r="2.4" fill="${D}"/>`,
  '🚨': `<path d="M6 18v-6a6 6 0 0 1 12 0v6z" fill="${R}"/><rect x="4" y="18" width="16" height="3" rx="1" fill="${S}"/><path d="M12 2v2M4 5l1.5 1.5M20 5l-1.5 1.5" stroke="${Y}" stroke-width="1.8" stroke-linecap="round"/>`,
  '🛡': `<path d="M12 2l9 3v6c0 6-4 10-9 12-5-2-9-6-9-12V5z" fill="${B}"/><path d="M12 5v15c3.5-1.6 6-4.5 6-9V7z" fill="#fff" opacity=".25"/>`,
  '🛩': `<path d="M2 13l9-1 3-9h2l-1 9 7 1v2l-7 1 1 4-2 1-2-4-9-1z" fill="${S}"/>`,
  '🥄': `<ellipse cx="15" cy="7" rx="4" ry="5" transform="rotate(40 15 7)" fill="${S}"/><path d="M12 10L3 21" stroke="${S}" stroke-width="2.4" stroke-linecap="round"/>`,
  '🥊': `<path d="M6 6a6 6 0 0 1 12 0v7a5 5 0 0 1-5 5h-3a4 4 0 0 1-4-4z" fill="${R}"/><path d="M6 11a3 3 0 0 1 4-3" stroke="#a02030" stroke-width="1.6" fill="none"/><rect x="7" y="18" width="10" height="4" rx="1" fill="${W}"/>`,
  '🥚': `<path d="M12 2c4 0 7 7 7 12a7 7 0 0 1-14 0c0-5 3-12 7-12z" fill="#fff6e0"/><ellipse cx="9.5" cy="9" rx="1.5" ry="2.4" fill="#fff" opacity=".8"/>`,
  '🦀': `<ellipse cx="12" cy="14" rx="7" ry="5" fill="${R}"/><path d="M5 9a3 3 0 1 1 1-5l-1 3 3-1M19 9a3 3 0 1 0-1-5l1 3-3-1" fill="${R}"/><path d="M5 15l-3 2M5 17l-2 3M19 15l3 2M19 17l2 3" stroke="${R}" stroke-width="1.6" stroke-linecap="round"/><circle cx="10" cy="11" r="1.2" fill="${D}"/><circle cx="14" cy="11" r="1.2" fill="${D}"/>`,
  '🦇': `<path d="M12 9c-2-3-6-4-11-2 2 1 3 3 3 5 2-1 4 0 5 2 1-1 2-1 3 0s2-1 3 0c1-2 3-3 5-2 0-2 1-4 3-5-5-2-9-1-11 2z" fill="${P}"/><circle cx="11" cy="10.5" r=".7" fill="${R}"/><circle cx="13" cy="10.5" r=".7" fill="${R}"/>`,
  '🦈': `<path d="M1 14c5-5 14-6 20-2-4 4-13 5-20 2z" fill="${S}"/><path d="M10 9l2-6 3 7z" fill="${S}"/><path d="M19 12l4-4v9z" fill="${S}"/><path d="M3 14c5 1.5 11 1.5 16-1" stroke="${W}" stroke-width="1.4" fill="none"/><circle cx="5" cy="12.6" r=".9" fill="${D}"/>`,
  '🦷': `<path d="M5 6c0-4 4-4 7-2 3-2 7-2 7 2 0 4-1 6-2 10-.5 3-2.5 4-3 0l-1-4h-2l-1 4c-.5 4-2.5 3-3 0C6 12 5 10 5 6z" fill="${W}"/>`,
  '🧂': `<path d="M8 8h8l1 13H7z" fill="${W}"/><path d="M8 8a4 5 0 0 1 8 0z" fill="${S}"/><circle cx="11" cy="5" r=".7" fill="${D}"/><circle cx="13" cy="5" r=".7" fill="${D}"/>`,
  '🧊': `<path d="M12 2l9 5v10l-9 5-9-5V7z" fill="${C}" opacity=".85"/><path d="M3 7l9 5 9-5M12 12v10" stroke="#fff" stroke-opacity=".6" fill="none"/>`,
  '🧘': `<circle cx="12" cy="4.5" r="2.6" fill="#ffd0a8"/><path d="M9 8h6l1 6H8z" fill="${P}"/><path d="M2 19c3-3 7-3 10-1 3-2 7-2 10 1z" fill="${P}"/><path d="M9 10l-4 4M15 10l4 4" stroke="#ffd0a8" stroke-width="1.8" stroke-linecap="round"/>`,
  '🧤': `<path d="M6 12V6a1.5 1.5 0 0 1 3 0V4a1.5 1.5 0 0 1 3 0v1a1.5 1.5 0 0 1 3 0v2a1.5 1.5 0 0 1 3 0v8a6 6 0 0 1-6 6h-1c-3 0-5-2-6-5l-2-4c-.5-1.5 1.5-2.5 2.5-1z" fill="${R}"/><path d="M8 20h8" stroke="${W}" stroke-width="2"/>`,
  '🧬': `<path d="M7 2c0 7 10 7 10 10S7 15 7 22M17 2c0 7-10 7-10 10s10 3 10 10" stroke="${B}" stroke-width="2" fill="none"/><path d="M8.5 5h7M10 8.5h4M10 15.5h4M8.5 19h7" stroke="${PK}" stroke-width="1.6"/>`,
  '🧲': `<path d="M5 3v9a7 7 0 0 0 14 0V3h-4v9a3 3 0 0 1-6 0V3z" fill="${R}"/><rect x="5" y="3" width="4" height="4" fill="${W}"/><rect x="15" y="3" width="4" height="4" fill="${W}"/>`,
  '🧶': `<circle cx="12" cy="12" r="9" fill="${PK}"/><path d="M5 7c5 2 9 7 10 14M9 3.5c4 4 6 10 5 17.5M3.5 12c5-1 11 1 16 5" stroke="#d05a90" stroke-width="1.2" fill="none"/>`,
  '🩸': `<path d="M12 2C9 7 5 11 5 15a7 7 0 0 0 14 0c0-4-4-8-7-13z" fill="#d0203a"/><path d="M9 15a3 3 0 0 0 3 3" stroke="#fff" stroke-opacity=".5" stroke-width="1.4" fill="none"/>`,
  '🩹': `<rect x="1" y="8" width="22" height="8" rx="4" transform="rotate(-35 12 12)" fill="#ffc8a0"/><rect x="8.5" y="8.5" width="7" height="7" transform="rotate(-35 12 12)" fill="#ffe8d8"/>`,
  '🪑': `<rect x="6" y="2" width="12" height="9" rx="1.5" fill="${BR}"/><rect x="5" y="11" width="14" height="3" rx="1" fill="${BR}"/><path d="M6.5 14v8M17.5 14v8" stroke="${BR}" stroke-width="2"/>`,
  '🪙': `<circle cx="12" cy="12" r="9" fill="${G}"/><circle cx="12" cy="12" r="6.5" fill="none" stroke="${O}" stroke-width="1.4"/><text x="12" y="16" font-size="10" font-weight="800" text-anchor="middle" fill="${O}" font-family="sans-serif">J</text>`,
  '🪟': `<rect x="3" y="2" width="18" height="20" rx="1.5" fill="${BR}"/><rect x="5" y="4" width="6" height="7" fill="${C}" opacity=".8"/><rect x="13" y="4" width="6" height="7" fill="${C}" opacity=".8"/><rect x="5" y="13" width="6" height="7" fill="${C}" opacity=".8"/><rect x="13" y="13" width="6" height="7" fill="${C}" opacity=".8"/>`,
  '🪨': `<path d="M3 17l3-8 6-4 6 3 3 9-4 3H7z" fill="${S}"/><path d="M6 9l5 3 7-4M11 12l1 8" stroke="#6a7080" fill="none"/>`,
  '🫖': `<path d="M5 10h12v6a5 5 0 0 1-5 5h-2a5 5 0 0 1-5-5z" fill="${PK}"/><path d="M17 12l4-3v2l-3 4" fill="${PK}"/><path d="M5 12H3a2 2 0 0 0 2 4" stroke="${PK}" stroke-width="1.6" fill="none"/><rect x="7" y="8" width="8" height="2" rx="1" fill="#d05a90"/><circle cx="11" cy="6.5" r="1.5" fill="#d05a90"/>`,
  '🫙': `<rect x="5" y="7" width="14" height="15" rx="3" fill="${C}" opacity=".55"/><rect x="6" y="3" width="12" height="4" rx="1" fill="${S}"/>`,
  '🫧': `<g fill="${C}" fill-opacity=".25" stroke="${C}" stroke-width="1.4"><circle cx="9" cy="14" r="6"/><circle cx="17.5" cy="7" r="3.8"/><circle cx="18" cy="17" r="2.4"/></g><circle cx="7" cy="12" r="1.4" fill="#fff"/>`,
  // economy block: shop icons
  '🐇': `<ellipse cx="9" cy="6" rx="2" ry="5" fill="${W}"/><ellipse cx="15" cy="6" rx="2" ry="5" fill="${W}"/><ellipse cx="9" cy="6" rx=".9" ry="3.4" fill="${PK}"/><ellipse cx="15" cy="6" rx=".9" ry="3.4" fill="${PK}"/><circle cx="12" cy="15" r="7" fill="${W}"/><circle cx="9.5" cy="14" r="1.2" fill="${D}"/><circle cx="14.5" cy="14" r="1.2" fill="${D}"/><circle cx="12" cy="17" r="1" fill="${PK}"/>`,
  '🦊': `<path d="M3 3l6 6h6l6-6-1 10-8 9-8-9z" fill="${O}"/><path d="M6 13l6 9 6-9-6 2z" fill="${W}"/><circle cx="9" cy="12" r="1.2" fill="${D}"/><circle cx="15" cy="12" r="1.2" fill="${D}"/><circle cx="12" cy="19.5" r="1.1" fill="${D}"/>`,
  '🦆': `<ellipse cx="11" cy="16" rx="9" ry="5.5" fill="${Y}"/><circle cx="15" cy="8" r="5" fill="${Y}"/><path d="M19 8h4l-4 2.5z" fill="${O}"/><circle cx="16" cy="7" r="1.1" fill="${D}"/><path d="M5 15c2 2 6 2 8 0" stroke="#e0b020" stroke-width="1.4" fill="none"/>`,
  '🎩': `<rect x="1.5" y="17" width="21" height="3" rx="1.5" fill="${D}"/><rect x="6" y="3" width="12" height="15" rx="1.5" fill="${D}"/><rect x="6" y="13" width="12" height="2.6" fill="${R}"/><path d="M8 5v7" stroke="#fff" stroke-opacity=".25" stroke-width="1.4"/>`,
  '🤠': `<path d="M1 15c3 3 19 3 22 0-2 4-20 4-22 0z" fill="${BR}"/><path d="M6 14c0-6 2-10 6-10s6 4 6 10c-3 1.5-9 1.5-12 0z" fill="${BR}"/><path d="M6 12.5c4 1.4 8 1.4 12 0v1.6c-4 1.4-8 1.4-12 0z" fill="${D}"/>`,
  '🧙': `<path d="M12 1l7 17H5z" fill="${P}"/><rect x="2" y="17" width="20" height="3" rx="1.5" fill="${P}"/><path d="M10.5 8l.6 1.4 1.4.2-1 1 .3 1.4-1.3-.7-1.3.7.3-1.4-1-1 1.4-.2zM14 13l.5 1 1 .1-.7.7.2 1-1-.5-.9.5.2-1-.7-.7 1-.1z" fill="${Y}"/>`,
  '🥳': `<path d="M12 1l5 12H7z" fill="${PK}"/><path d="M8.5 9h7M7.5 11.5h9" stroke="${Y}" stroke-width="1.4"/><circle cx="12" cy="1.8" r="1.4" fill="${W}"/><circle cx="12" cy="17" r="6" fill="${G}"/><circle cx="10" cy="16" r=".9" fill="${D}"/><circle cx="14" cy="16" r=".9" fill="${D}"/><path d="M10 19c1 1 3 1 4 0" stroke="${D}" stroke-width="1.2" fill="none"/>`,
  '😇': `<ellipse cx="12" cy="3.5" rx="7" ry="2" fill="none" stroke="${Y}" stroke-width="1.8"/>` + face(G, `<path d="M8 13.5c.8-1 2.2-1 3 0M13 13.5c.8-1 2.2-1 3 0" stroke="${D}" stroke-width="1.4" fill="none"/><path d="M9 17c1.6 1.6 4.4 1.6 6 0" stroke="${D}" stroke-width="1.4" fill="none"/>`).replace('cy="12" r="10"', 'cy="14" r="8.5"'),
  '😈': `<path d="M3 3l4 6M21 3l-4 6" stroke="${P}" stroke-width="3" stroke-linecap="round"/><circle cx="12" cy="14" r="8.5" fill="${P}"/><path d="M8 12l3 1.5M16 12l-3 1.5" stroke="${D}" stroke-width="1.6" stroke-linecap="round"/><path d="M8.5 17c2 2 5 2 7 0" stroke="${D}" stroke-width="1.5" fill="none"/>`,
  '🐱': `<path d="M3 3l5 4h8l5-4v9a9 9 0 0 1-18 0z" fill="${O}"/><circle cx="9" cy="12" r="1.3" fill="${D}"/><circle cx="15" cy="12" r="1.3" fill="${D}"/><path d="M11 15h2l-1 1.2z" fill="${PK}"/><path d="M2 15h5M2 17.5l5-1M22 15h-5M22 17.5l-5-1" stroke="${D}" stroke-opacity=".5" stroke-width=".9"/>`,
  '🐶': `<circle cx="12" cy="13" r="8" fill="${BR}"/><ellipse cx="4" cy="11" rx="3" ry="6" fill="#6a4020"/><ellipse cx="20" cy="11" rx="3" ry="6" fill="#6a4020"/><ellipse cx="12" cy="16" rx="4" ry="3" fill="${W}"/><circle cx="9" cy="11.5" r="1.2" fill="${D}"/><circle cx="15" cy="11.5" r="1.2" fill="${D}"/><circle cx="12" cy="14.5" r="1.4" fill="${D}"/>`,
  '🎀': `<path d="M12 12L3 6v12zM12 12l9-6v12z" fill="${PK}"/><circle cx="12" cy="12" r="2.6" fill="#e05a9a"/>`,
  '🧐': face(G, `<circle cx="15.5" cy="10.5" r="3.4" fill="#fff" fill-opacity=".35" stroke="${G}" stroke-width="1.4"/><circle cx="15.5" cy="10.5" r="3.4" fill="none" stroke="${D}" stroke-width="1.2"/><path d="M18 13.5c1 3 0 6-2 8" stroke="${D}" stroke-width=".9" fill="none"/><circle cx="8.5" cy="10.5" r="1.2" fill="${D}"/><path d="M9 16.5h6" stroke="${D}" stroke-width="1.4" stroke-linecap="round"/>`),
  '🦸': `<path d="M1 10c2-3 6-4 11-4s9 1 11 4l-1 4c-3-1-6-1.5-10-1.5S5 13 2 14z" fill="${R}"/><ellipse cx="7.5" cy="10.5" rx="2.4" ry="1.6" fill="${D}"/><ellipse cx="16.5" cy="10.5" rx="2.4" ry="1.6" fill="${D}"/>`,
  '⛓': `<g fill="none" stroke="${S}" stroke-width="2.4"><rect x="2" y="9" width="9" height="6" rx="3"/><rect x="13" y="9" width="9" height="6" rx="3"/><path d="M8 12h8"/></g>`,
  '👘': `<path d="M7 2l5 4 5-4 5 6-3 3v11H5V11L2 8z" fill="${R}"/><path d="M12 6L8 22M12 6l4 16" stroke="${G}" stroke-width="1.6"/><rect x="5" y="13" width="14" height="2.4" fill="${G}"/>`,
  '🛞': `<circle cx="12" cy="12" r="10" fill="${D}"/><circle cx="12" cy="12" r="6" fill="${S}"/><g stroke="${D}" stroke-width="1.6"><path d="M12 6v12M6 12h12M7.8 7.8l8.4 8.4M16.2 7.8l-8.4 8.4"/></g><circle cx="12" cy="12" r="2" fill="${W}"/>`,
  '🎨': `<path d="M12 2a10 10 0 1 0 0 20c2 0 2-2 1-3s0-3 2-3h3a4 4 0 0 0 4-4c0-5.5-4.5-10-10-10z" fill="${G}"/><circle cx="7" cy="11" r="1.8" fill="${R}"/><circle cx="10" cy="6.5" r="1.8" fill="${B}"/><circle cx="15" cy="6.5" r="1.8" fill="${GR}"/><circle cx="18" cy="10.5" r="1.8" fill="${P}"/>`,
  '⚒': `<path d="M4 4l16 16" stroke="${BR}" stroke-width="2.6" stroke-linecap="round"/><path d="M20 4L4 20" stroke="${BR}" stroke-width="2.6" stroke-linecap="round"/><rect x="2" y="2" width="7" height="5" rx="1" transform="rotate(45 5.5 4.5)" fill="${S}"/><rect x="15" y="2" width="7" height="5" rx="1" transform="rotate(-45 18.5 4.5)" fill="${S}"/>`,
  '☠': `<path d="M12 2c-5 0-8 3.4-8 7.6 0 2.6 1.2 4.4 3 5.4V18h10v-3c1.8-1 3-2.8 3-5.4C20 5.4 17 2 12 2z" fill="${W}"/><circle cx="8.8" cy="10" r="2.2" fill="${D}"/><circle cx="15.2" cy="10" r="2.2" fill="${D}"/><path d="M12 12.5l-1.2 2h2.4z" fill="${D}"/><path d="M9 18v3M12 18v3M15 18v3" stroke="${D}" stroke-width="1.2"/><path d="M3 20l18-3M3 17l18 3" stroke="${W}" stroke-width="2" stroke-linecap="round" opacity=".85"/>`,
  '🚩': `<path d="M5 2v20" stroke="${S}" stroke-width="2.2" stroke-linecap="round"/><path d="M6 3h13l-3 4.5 3 4.5H6z" fill="${R}"/>`,
};
const toSvg = (body: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">${body}</svg>`;
const KEYS = Object.keys(SVG).sort((a, b) => b.length - a.length);
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** Matches any known emoji, with or without the colour variation selector. */
const RE = new RegExp('(' + KEYS.map(esc).join('|') + ')\\uFE0F?', 'gu');
const url = new Map<string, string>();
const img = new Map<string, HTMLImageElement>();
export const iconUrl = (e: string): string | undefined => url.get(e.replace('\uFE0F', ''));

let installed = false;
export function installIcons(): void {
  if (installed || typeof document === 'undefined') return;
  installed = true;
  for (const k of KEYS) {
    const u = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(toSvg(SVG[k]));
    url.set(k, u);
    const im = new Image();
    im.src = u;
    img.set(k, im);
  }
  patchCanvas();
  const css = document.createElement('style');
  css.textContent = '.ico{display:inline-block;width:1.15em;height:1.15em;vertical-align:-.22em;background:center/contain no-repeat;margin:0 .04em}';
  document.head.append(css);
  const skip = new Set(['SCRIPT', 'STYLE', 'TEXTAREA', 'INPUT', 'OPTION', 'TITLE', 'CANVAS']);
  const fix = (n: Node) => {
    if (n.nodeType === 3) {
      const t = n.nodeValue ?? '';
      RE.lastIndex = 0;
      if (!RE.test(t) || !n.parentNode || skip.has(n.parentNode.nodeName)) return;
      const frag = document.createDocumentFragment();
      let last = 0;
      t.replace(RE, (m, k: string, off: number) => {
        if (off > last) frag.append(t.slice(last, off));
        const s = document.createElement('span');
        s.className = 'ico';
        s.style.backgroundImage = `url("${url.get(k)}")`;
        s.setAttribute('role', 'img');
        s.setAttribute('aria-label', k);
        frag.append(s);
        last = off + m.length;
        return m;
      });
      if (last < t.length) frag.append(t.slice(last));
      n.parentNode.replaceChild(frag, n);
    } else if (n.nodeType === 1 && !skip.has(n.nodeName)) n.childNodes.forEach(fix);
  };
  const mo = new MutationObserver((ms) => {
    for (const m of ms) {
      if (m.type === 'characterData') fix(m.target);
      else m.addedNodes.forEach(fix);
    }
  });
  const start = () => { fix(document.body); mo.observe(document.body, { childList: true, subtree: true, characterData: true }); };
  if (document.body) start(); else addEventListener('DOMContentLoaded', start);
}

/** Canvas text: every known emoji takes one em and is drawn as its icon. */
function patchCanvas() {
  const P = CanvasRenderingContext2D.prototype;
  const fill = P.fillText, measure = P.measureText;
  const EM = '\u2003';
  P.measureText = function (this: CanvasRenderingContext2D, text: string) {
    RE.lastIndex = 0;
    return measure.call(this, RE.test(text) ? text.replace(RE, EM) : text);
  };
  P.fillText = function (this: CanvasRenderingContext2D, text: string, x: number, y: number, maxWidth?: number) {
    text = String(text);
    RE.lastIndex = 0;
    if (!RE.test(text)) return maxWidth === undefined ? fill.call(this, text, x, y) : fill.call(this, text, x, y, maxWidth);
    const parts: (string | HTMLImageElement)[] = [];
    let last = 0;
    text.replace(RE, (m, k: string, off: number) => { if (off > last) parts.push(text.slice(last, off)); parts.push(img.get(k)!); last = off + m.length; return m; });
    if (last < text.length) parts.push(text.slice(last));
    const em = measure.call(this, EM).width || 12;
    const wOf = (p: string | HTMLImageElement) => (typeof p === 'string' ? measure.call(this, p).width : em);
    let total = 0;
    for (const p of parts) total += wOf(p);
    const k = maxWidth && total > maxWidth ? maxWidth / total : 1;
    const al = this.textAlign, dir = getComputedDir(this);
    const right = al === 'right' || (al === 'end' && dir !== 'rtl') || (al === 'start' && dir === 'rtl');
    let cx = al === 'center' ? x - (total * k) / 2 : right ? x - total * k : x;
    const bl = this.textBaseline;
    const top = bl === 'middle' ? y - em * 0.5 : bl === 'top' || bl === 'hanging' ? y : bl === 'bottom' || bl === 'ideographic' ? y - em : y - em * 0.82;
    this.save();
    this.textAlign = 'left';
    for (const p of parts) {
      const w = wOf(p) * k;
      if (typeof p === 'string') fill.call(this, p, cx, y, w + 0.5);
      else if (p.complete && p.naturalWidth) this.drawImage(p, cx + w * 0.04, top + em * 0.02, w * 0.92, em * 0.92 * k);
      cx += w;
    }
    this.restore();
  };
}
function getComputedDir(c: CanvasRenderingContext2D): string {
  return (c as CanvasRenderingContext2D & { direction?: string }).direction === 'rtl' ? 'rtl' : 'ltr';
}
