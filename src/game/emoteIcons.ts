/**
 * Drawn emote icons (no emoji). One SVG path set per emote on a 24×24 grid, used both by the
 * HUD wheel (inline SVG) and by the speech bubble over a character's head (canvas Path2D).
 * `f` = filled shape, everything else is stroked with round caps.
 */
import * as THREE from 'three';
import type { Emote } from './Avatar';

interface Icon { s: string; f?: string; c: string }
const FACE = 'M21 12a9 9 0 1 1-18 0a9 9 0 1 1 18 0Z';
const HEAD = (x: number, y: number, r = 2.1): string => `M${x + r} ${y}a${r} ${r} 0 1 1-${r * 2} 0a${r} ${r} 0 1 1 ${r * 2} 0Z`;

export const ICONS: Record<Emote, Icon> = {
  wave: {
    c: '#ffd24a',
    s: 'M8.5 12.5V6.8a1.4 1.4 0 0 1 2.8 0V11M11.3 10.6V4.9a1.4 1.4 0 0 1 2.8 0v5.7M14.1 10.8V6.2a1.4 1.4 0 0 1 2.8 0v6.3'
      + 'M8.5 12.2 7 10.6a1.5 1.5 0 0 0-2.2 2l3.6 4.6c1.4 1.9 2.9 2.8 5.2 2.8 2.9 0 3.3-2.4 3.3-4.6v-2.6'
      + 'M18.8 3.2q1.9 1.6 2 4.2M3.6 4.8q-.9 1.7-.4 3.6',
  },
  dance: {
    c: '#b46bff',
    s: 'M9 17.5V6.2l10-2.2v11.4M9 9.4l10-2.2',
    f: 'M9 17.5a2.6 2.1 0 1 1-5.2 0a2.6 2.1 0 1 1 5.2 0ZM19 15.4a2.6 2.1 0 1 1-5.2 0a2.6 2.1 0 1 1 5.2 0Z',
  },
  laugh: {
    c: '#ffd24a',
    s: FACE + 'M7.3 9.8q1.6-1.8 3.2 0M13.5 9.8q1.6-1.8 3.2 0',
    f: 'M7.2 13.2h9.6a4.8 4.8 0 0 1-9.6 0Z',
  },
  heart: {
    c: '#ff5c8a',
    s: '',
    f: 'M12 20.6C6.1 16.3 3 12.9 3 9.2a4.4 4.4 0 0 1 9-1.6a4.4 4.4 0 0 1 9 1.6c0 3.7-3.1 7.1-9 11.4Z',
  },
  angry: {
    c: '#ff6a4a',
    s: FACE + 'M6.8 8.2l3.8 1.7M17.2 8.2l-3.8 1.7M9 12.6v.1M15 12.6v.1M8.6 17.2q3.4-2.6 6.8 0',
  },
  sit: {
    c: '#5be3a8',
    s: 'M7 3.5v17M7 12.2h10.5v8.3M7 16.6h10.5M7 7.5h4',
  },
  clap: {
    c: '#ffd24a',
    s: 'M6.4 11.6l4.3-2.7 3.1 7.2a3.4 3.4 0 0 1-6.1 2.8ZM17.6 11.6l-4.3-2.7M12 2.2v2.6M7.4 3.6l1.3 2.1M16.6 3.6l-1.3 2.1',
  },
  cheer: {
    c: '#5be3a8',
    s: HEAD(12, 5.2) + 'M12 7.6v6.8M12 9.6 7.6 4.6M12 9.6l4.4-5M12 14.4l-3.4 6.2M12 14.4l3.4 6.2M3.5 11.5h2.2M18.3 11.5h2.2',
  },
  shrug: {
    c: '#b9acd8',
    s: HEAD(12, 5.4) + 'M12 8v6.8M12 14.8l-2.8 5.7M12 14.8l2.8 5.7M12 10.2H8.2L5.4 7.6M12 10.2h3.8l2.8-2.6',
  },
  bow: {
    c: '#ff9ad5',
    s: HEAD(6.2, 9.3) + 'M15.2 12.2 8.6 10.6M15.2 12.2l-1.1 8.4M15.2 12.2l2 8.4M11 11.2l-.6 5.6',
  },
};

/** Inline SVG markup for the HUD. */
export function iconSvg(e: Emote, size = 34): string {
  const i = ICONS[e];
  return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true">`
    + (i.f ? `<path d="${i.f}" fill="currentColor"/>` : '')
    + (i.s ? `<path d="${i.s}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>` : '')
    + '</svg>';
}

/** Speech bubble with the icon, for over a character's head. A fresh texture each call (the avatar disposes it). */
export function iconSprite(e: Emote, scale = 1): THREE.Sprite {
  const S = 128;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const x = c.getContext('2d')!;
  // bubble with a small tail
  x.fillStyle = 'rgba(255,255,255,.94)';
  x.beginPath();
  x.arc(S / 2, S / 2 - 6, 52, 0, Math.PI * 2);
  x.moveTo(S / 2 - 12, S - 22);
  x.lineTo(S / 2, S - 4);
  x.lineTo(S / 2 + 12, S - 22);
  x.fill();
  const i = ICONS[e];
  x.save();
  x.translate(S / 2 - 36, S / 2 - 42);
  x.scale(3, 3);
  x.fillStyle = x.strokeStyle = shade(i.c);
  x.lineWidth = 2;
  x.lineCap = x.lineJoin = 'round';
  if (i.f) x.fill(new Path2D(i.f));
  if (i.s) x.stroke(new Path2D(i.s));
  x.restore();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthWrite: false, toneMapped: false }));
  s.scale.set(0.42 * scale, 0.42 * scale, 1);
  s.renderOrder = 10;
  return s;
}

/** Icon colours are tuned for a dark HUD; on the white bubble darken the light ones. */
function shade(hex: string): string {
  const c = new THREE.Color(hex);
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl);
  return '#' + c.setHSL(hsl.h, Math.min(1, hsl.s + 0.1), Math.min(hsl.l, 0.5)).getHexString();
}
