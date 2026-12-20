/**
 * «Желудок мегалодона» data: weapons (levels 1–5 with explicit stats), passives, enemies, bosses,
 * and the sprite painter (classic hand-drawn bosses + emoji for the small fry).
 * Stats are plain numbers per level so balancing is a matter of editing these tables.
 */

export type WKey = 'orange' | 'cats' | 'hammer' | 'tape' | 'aura' | 'garland' | 'bubbles';
export interface WStat { dmg: number; cd: number; n: number; area: number; speed: number; pierce: number }
export interface WDef { ic: string; stats: WStat[] }

const S = (dmg: number, cd: number, n: number, area: number, speed = 0, pierce = 1): WStat => ({ dmg, cd, n, area, speed, pierce });
/** stats[lv-1]. `area` is radius in px (aura, hammer, cats orbit, bubble pop), `n` = count. */
export const WEAPONS: Record<WKey, WDef> = {
  orange: { ic: '🍊', stats: [S(12, 0.9, 1, 8, 390), S(13, 0.85, 2, 8, 400), S(18, 0.72, 2, 9, 440), S(19, 0.68, 3, 9, 450), S(22, 0.6, 3, 10, 480, 3)] },
  cats: { ic: '🐈', stats: [S(10, 0.4, 2, 64), S(11, 0.4, 2, 74), S(15, 0.38, 2, 96), S(16, 0.36, 3, 100), S(20, 0.34, 4, 108, 1.3)] },
  hammer: { ic: '🔨', stats: [S(30, 3.3, 1, 95), S(32, 3.1, 1, 122), S(36, 2.4, 1, 126), S(58, 2.3, 1, 130), S(64, 2.1, 1, 190)] },
  tape: { ic: '📼', stats: [S(18, 1.8, 1, 13, 460), S(30, 1.8, 1, 13, 460), S(32, 1.75, 2, 14, 470), S(34, 1.35, 2, 14, 480), S(38, 1.3, 3, 15, 500)] },
  aura: { ic: '🔊', stats: [S(5.5, 0.3, 1, 64), S(7, 0.3, 1, 88), S(12.5, 0.3, 1, 92), S(14, 0.3, 1, 116), S(22, 0.28, 1, 122)] },
  // new: neon garland — a zap that chains from enemy to enemy
  garland: { ic: '💡', stats: [S(14, 1.4, 3, 150), S(16, 1.3, 4, 160), S(21, 1.2, 5, 170), S(23, 1.05, 6, 185), S(30, 0.9, 8, 200)] },
  // new: soap bubbles — drift slowly, stick to an enemy and pop in a splash
  bubbles: { ic: '🫧', stats: [S(20, 2.2, 2, 46, 90), S(24, 2.1, 3, 50, 95), S(30, 2.0, 3, 60, 100), S(34, 1.8, 4, 64, 105), S(44, 1.6, 5, 78, 110)] },
};
export const WKEYS = Object.keys(WEAPONS) as WKey[];

export type PKey = 'speed' | 'hp' | 'magnet' | 'cd' | 'dmg' | 'regen' | 'still' | 'trail' | 'dash' | 'thorns' | 'vamp' | 'boom' | 'xp' | 'crit' | 'armor' | 'chill' | 'area';
export const PASSIVES: Record<PKey, string> = {
  speed: '👟', hp: '❤️', magnet: '🧲', cd: '☕', dmg: '🥊', regen: '🩹', still: '🧘', trail: '🐾', dash: '💨',
  thorns: '🌵', vamp: '🦇', boom: '💥', xp: '📚', crit: '🦷', armor: '🐢', chill: '❄️', area: '📢',
};
export const PKEYS = Object.keys(PASSIVES) as PKey[];
export const P_SLOTS = 4;
export const MAX_LV = 5;

export type EKey = 'fish' | 'jelly' | 'crab' | 'shark' | 'skull' | 'ghast' | 'crabK' | 'angler';
export interface EDef { ic: string; hp: number; sp: number; dmg: number; r: number; xp: number; boss?: boolean }
export const ENEMIES: Record<EKey, EDef> = {
  fish: { ic: '🐟', hp: 9, sp: 74, dmg: 8, r: 14, xp: 1 },
  jelly: { ic: 'jelly', hp: 22, sp: 46, dmg: 10, r: 16, xp: 2 },
  crab: { ic: '🦀', hp: 42, sp: 56, dmg: 14, r: 17, xp: 3 },
  shark: { ic: '🦈', hp: 30, sp: 122, dmg: 12, r: 17, xp: 3 },
  skull: { ic: '💀', hp: 85, sp: 62, dmg: 18, r: 18, xp: 5 },
  crabK: { ic: 'crabK', hp: 700, sp: 60, dmg: 22, r: 40, xp: 12, boss: true },
  ghast: { ic: '👻', hp: 1000, sp: 52, dmg: 26, r: 44, xp: 14, boss: true },
  angler: { ic: 'angler', hp: 1500, sp: 50, dmg: 28, r: 46, xp: 16, boss: true },
};
export const RUN_SECONDS = 300;
export const BOSSES: [number, EKey][] = [[70, 'crabK'], [150, 'ghast'], [230, 'angler']];
export const SWARMS = [60, 180];

/** XP needed for the next level: grows faster than the classic (3 + 3·lv) so late game doesn't stall every second. */
export const need = (lv: number) => Math.round(4 + lv * 2.5 + lv * lv * 0.35);

// ---------- sprites ----------
type Painter = (x: CanvasRenderingContext2D, z: number, s: number) => void;
const PAINT: Record<string, Painter> = {
  jelly(x, z, s) {
    const cx = z / 2, cy = z / 2 - s * 0.08, r = s * 0.36;
    x.fillStyle = 'rgba(217,140,255,.45)'; x.strokeStyle = '#d98cff'; x.lineWidth = Math.max(1.5, s * 0.05);
    for (let i = 0; i < 5; i++) { const tx = cx - r * 0.8 + i * r * 0.4; x.beginPath(); x.moveTo(tx, cy); for (let q = 1; q <= 6; q++) x.lineTo(tx + Math.sin(q * 1.3 + i) * s * 0.05, cy + q * s * 0.09); x.stroke(); }
    const g = x.createRadialGradient(cx, cy - r * 0.3, 1, cx, cy, r); g.addColorStop(0, '#ffe6ff'); g.addColorStop(1, '#b45cf0');
    x.fillStyle = g; x.beginPath(); x.arc(cx, cy, r, Math.PI, 0); x.quadraticCurveTo(cx, cy + r * 0.35, cx - r, cy); x.fill();
    x.fillStyle = '#2a0f3a'; x.beginPath(); x.arc(cx - r * 0.35, cy - r * 0.25, s * 0.045, 0, 7); x.arc(cx + r * 0.35, cy - r * 0.25, s * 0.045, 0, 7); x.fill();
  },
  crabK(x, z, s) {
    const cx = z / 2, cy = z / 2, r = s * 0.34;
    x.strokeStyle = '#8a1a10'; x.lineWidth = s * 0.04;
    for (let i = 0; i < 3; i++) for (const d of [-1, 1]) { x.beginPath(); x.moveTo(cx + d * r * 0.6, cy + r * 0.1 + i * r * 0.18); x.lineTo(cx + d * r * 1.25, cy + r * 0.25 + i * r * 0.3); x.lineTo(cx + d * r * 1.35, cy + r * 0.6 + i * r * 0.3); x.stroke(); }
    for (const d of [-1, 1]) {
      x.fillStyle = '#e04a2a'; x.beginPath(); x.ellipse(cx + d * r * 1.15, cy - r * 0.75, r * 0.42, r * 0.3, d * 0.5, 0, 7); x.fill();
      x.fillStyle = '#3a0a06'; x.beginPath(); x.moveTo(cx + d * r * 1.15, cy - r * 0.75); x.lineTo(cx + d * r * 1.55, cy - r); x.lineTo(cx + d * r * 1.5, cy - r * 0.65); x.fill();
    }
    const g = x.createRadialGradient(cx, cy - r * 0.3, 2, cx, cy, r * 1.1); g.addColorStop(0, '#ff8a5a'); g.addColorStop(1, '#a8200e');
    x.fillStyle = g; x.beginPath(); x.ellipse(cx, cy, r, r * 0.72, 0, 0, 7); x.fill();
    x.fillStyle = '#fff'; x.beginPath(); x.arc(cx - r * 0.3, cy - r * 0.75, s * 0.06, 0, 7); x.arc(cx + r * 0.3, cy - r * 0.75, s * 0.06, 0, 7); x.fill();
    x.fillStyle = '#111'; x.beginPath(); x.arc(cx - r * 0.3, cy - r * 0.75, s * 0.03, 0, 7); x.arc(cx + r * 0.3, cy - r * 0.75, s * 0.03, 0, 7); x.fill();
    x.fillStyle = '#ffd24a'; x.beginPath(); x.moveTo(cx - r * 0.4, cy - r * 0.55); x.lineTo(cx - r * 0.3, cy - r * 0.85); x.lineTo(cx - r * 0.1, cy - r * 0.6); x.lineTo(cx, cy - r * 0.9); x.lineTo(cx + r * 0.1, cy - r * 0.6); x.lineTo(cx + r * 0.3, cy - r * 0.85); x.lineTo(cx + r * 0.4, cy - r * 0.55); x.fill();
  },
  angler(x, z, s) {
    const cx = z / 2 + s * 0.05, cy = z / 2 + s * 0.05, r = s * 0.36;
    x.strokeStyle = '#4a5a7a'; x.lineWidth = s * 0.025; x.beginPath(); x.moveTo(cx - r * 0.2, cy - r * 0.85); x.quadraticCurveTo(cx - r * 0.4, cy - r * 1.5, cx - r, cy - r * 1.15); x.stroke();
    const lg = x.createRadialGradient(cx - r, cy - r * 1.15, 0, cx - r, cy - r * 1.15, s * 0.14); lg.addColorStop(0, '#fffbd0'); lg.addColorStop(0.4, '#ffe066'); lg.addColorStop(1, 'rgba(255,224,102,0)');
    x.fillStyle = lg; x.beginPath(); x.arc(cx - r, cy - r * 1.15, s * 0.14, 0, 7); x.fill();
    x.fillStyle = '#2b3550'; x.beginPath(); x.moveTo(cx + r * 0.9, cy); x.lineTo(cx + r * 1.35, cy - r * 0.45); x.lineTo(cx + r * 1.35, cy + r * 0.45); x.fill();
    const g = x.createRadialGradient(cx - r * 0.2, cy - r * 0.3, 2, cx, cy, r * 1.1); g.addColorStop(0, '#5d6f98'); g.addColorStop(1, '#1d2438');
    x.fillStyle = g; x.beginPath(); x.ellipse(cx, cy, r, r * 0.85, 0, 0, 7); x.fill();
    x.fillStyle = '#120814'; x.beginPath(); x.ellipse(cx - r * 0.55, cy + r * 0.2, r * 0.45, r * 0.32, -0.2, 0, 7); x.fill();
    x.fillStyle = '#f4f0e0';
    for (let i = 0; i < 6; i++) {
      const tx = cx - r * 0.9 + i * r * 0.15;
      x.beginPath(); x.moveTo(tx, cy - r * 0.02); x.lineTo(tx + r * 0.06, cy + r * 0.18); x.lineTo(tx + r * 0.12, cy - r * 0.02); x.fill();
      x.beginPath(); x.moveTo(tx, cy + r * 0.45); x.lineTo(tx + r * 0.06, cy + r * 0.25); x.lineTo(tx + r * 0.12, cy + r * 0.45); x.fill();
    }
    x.fillStyle = '#fff'; x.beginPath(); x.arc(cx - r * 0.25, cy - r * 0.4, s * 0.06, 0, 7); x.fill();
    x.fillStyle = '#111'; x.beginPath(); x.arc(cx - r * 0.28, cy - r * 0.4, s * 0.03, 0, 7); x.fill();
  },
};
const cache = new Map<string, HTMLCanvasElement>();
export function sprite(ic: string, s: number): HTMLCanvasElement {
  const k = ic + s;
  let c = cache.get(k);
  if (c) return c;
  c = document.createElement('canvas');
  const z = Math.ceil(s * 1.35);
  c.width = c.height = z;
  const x = c.getContext('2d')!;
  if (PAINT[ic]) PAINT[ic](x, z, s);
  else {
    x.font = `${s}px 'Segoe UI Emoji','Apple Color Emoji','Noto Color Emoji',sans-serif`;
    x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillText(ic, z / 2, z / 2 + s * 0.06);
  }
  cache.set(k, c);
  return c;
}
/** The stomach wall pattern (classic). */
export function stomach(seed = 3): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const x = c.getContext('2d')!;
  let s = seed;
  const R = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  x.fillStyle = '#3a0f1c'; x.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 26; i++) {
    const px = R() * 256, py = R() * 256, r = 6 + R() * 26, g = x.createRadialGradient(px, py, 0, px, py, r);
    g.addColorStop(0, 'rgba(120,30,50,.55)'); g.addColorStop(1, 'rgba(120,30,50,0)');
    x.fillStyle = g; x.fillRect(px - r, py - r, r * 2, r * 2);
  }
  x.strokeStyle = 'rgba(20,4,10,.35)'; x.lineWidth = 3;
  for (let j = 0; j < 5; j++) { x.beginPath(); const y = j * 52 + 10; x.moveTo(0, y); for (let q = 0; q <= 256; q += 16) x.lineTo(q, y + Math.sin(q * 0.05 + j) * 7); x.stroke(); }
  for (let k = 0; k < 14; k++) { x.fillStyle = 'rgba(255,200,210,.08)'; x.beginPath(); x.arc(R() * 256, R() * 256, 1.5 + R() * 3, 0, 7); x.fill(); }
  return c;
}
