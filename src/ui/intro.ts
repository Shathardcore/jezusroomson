/**
 * First-visit easter egg for players of the classic: the old main menu appears behind glass.
 * Every click cracks the glass where you hit it; the third click shatters it into falling shards
 * and the new menu is underneath. Shown once (Save key `introSeen`), never on invites / test URLs.
 */
import { Audio } from '@/engine/Audio';
import { Save } from '@/engine/Save';
import { t, type Key } from '@/i18n';
import { makeLogo } from './logo';

const NS = 'http://www.w3.org/2000/svg';

export function classicIntro(): void {
  const q = new URLSearchParams(location.search);
  // ?intro forces it (to look at it again); otherwise first visit only
  if (!q.has('intro') && (Save.get('introSeen', false) || q.has('room') || q.has('net'))) return;

  const ov = document.createElement('div');
  ov.id = 'intro';
  const box = document.createElement('div');
  box.className = 'cm';
  const logo = document.createElement('h1');
  logo.className = 'logo-wrap';
  logo.append(makeLogo());
  const top = document.createElement('div');
  top.className = 'cm-top';
  const b1 = document.createElement('div');
  b1.className = 'cm-b';
  b1.textContent = t('intro.cont');
  const b2 = document.createElement('div');
  b2.className = 'cm-b go';
  b2.textContent = t('intro.new');
  top.append(b1, b2);
  const grid = document.createElement('div');
  grid.className = 'cm-grid';
  const tiles: [string, Key][] = [['🗺️', 'intro.levels'], ['⚔️', 'intro.trials'], ['🏆', 'intro.records'], ['🏅', 'intro.ach'], ['👤', 'intro.account'], ['⚙️', 'intro.settings'], ['⌨️', 'intro.controls']];
  for (const [ic, k] of tiles) {
    const d = document.createElement('div');
    d.className = 'cm-t';
    const i = document.createElement('i');
    i.textContent = ic;
    const s = document.createElement('span');
    s.textContent = t(k);
    d.append(i, s);
    grid.append(d);
  }
  const vol = document.createElement('div');
  vol.className = 'cm-vol';
  vol.textContent = '🔊 ' + t('intro.vol');
  const bar = document.createElement('b');
  vol.append(bar);
  box.append(logo, top, grid, vol);
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('class', 'cm-cracks');
  ov.append(box, svg);
  document.body.append(ov);
  // the new menu stays hidden until the glass breaks, so nothing spoils the reveal
  const ui = document.getElementById('ui');
  if (ui) ui.style.visibility = 'hidden';

  let hits = 0;
  const W = () => innerWidth, H = () => innerHeight;
  svg.setAttribute('viewBox', `0 0 ${W()} ${H()}`);

  const path = (d: string, w: number, o = 1) => {
    const p = document.createElementNS(NS, 'path');
    p.setAttribute('d', d);
    p.setAttribute('stroke-width', String(w));
    p.setAttribute('opacity', String(o));
    svg.append(p);
  };
  // jagged radial cracks plus concentric "spider web" rings
  const crack = (x: number, y: number, len: number, n: number, rings: number) => {
    const ends: [number, number][][] = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + (Math.random() - 0.5) * 0.5;
      let px = x, py = y, d = `M${x} ${y}`;
      const pts: [number, number][] = [];
      const L = len * (0.55 + Math.random() * 0.6), seg = 6 + ((Math.random() * 4) | 0);
      for (let s = 1; s <= seg; s++) {
        const r = (L * s) / seg, aa = a + (Math.random() - 0.5) * 0.35;
        px = x + Math.cos(aa) * r; py = y + Math.sin(aa) * r;
        d += ` L${px.toFixed(1)} ${py.toFixed(1)}`;
        pts.push([px, py]);
      }
      path(d, 2.2 - (i % 3) * 0.5);
      ends.push(pts);
      if (Math.random() < 0.5) { // side branch
        const [bx, by] = pts[(pts.length / 2) | 0], ba = a + (Math.random() < 0.5 ? 0.7 : -0.7);
        path(`M${bx} ${by} L${bx + Math.cos(ba) * L * 0.25} ${by + Math.sin(ba) * L * 0.25}`, 1.2, 0.8);
      }
    }
    for (let r = 1; r <= rings; r++) {
      let d = '';
      ends.forEach((pts, i) => {
        const k = Math.min(pts.length - 1, Math.round((pts.length * r) / (rings + 1.5)));
        const [px, py] = pts[k];
        d += (i ? ' L' : 'M') + `${px.toFixed(1)} ${py.toFixed(1)}`;
      });
      path(d + ' Z', 1.1, 0.7);
    }
    const dot = document.createElementNS(NS, 'circle');
    dot.setAttribute('cx', String(x)); dot.setAttribute('cy', String(y)); dot.setAttribute('r', String(4 + rings * 3));
    svg.append(dot);
  };

  const shatter = (x: number, y: number) => {
    Save.set('introSeen', true);
    if (ui) ui.style.visibility = '';
    const N = 11, maxR = Math.hypot(Math.max(x, W() - x), Math.max(y, H() - y)) + 40;
    const radii = [0, 70, 170, 330, maxR * 0.62, maxR];
    const angs = Array.from({ length: N + 1 }, (_, i) => (i / N) * Math.PI * 2 + (i % N ? (Math.random() - 0.5) * 0.35 : 0));
    angs[N] = angs[0] + Math.PI * 2;
    const frag = document.createDocumentFragment();
    for (let r = 0; r < radii.length - 1; r++) for (let i = 0; i < N; i++) {
      const a0 = angs[i], a1 = angs[i + 1], r0 = radii[r], r1 = radii[r + 1];
      const pts = [[a0, r0], [a1, r0], [a1, r1], [(a0 + a1) / 2, r1 * 1.04], [a0, r1]].map(([a, rr]) => `${(x + Math.cos(a) * rr).toFixed(1)}px ${(y + Math.sin(a) * rr).toFixed(1)}px`);
      const sh = ov.cloneNode(true) as HTMLElement;
      sh.removeAttribute('id');
      sh.className = 'cm-shard';
      sh.style.clipPath = `polygon(${pts.join(',')})`;
      const am = (a0 + a1) / 2, push = 60 + r * 50 + Math.random() * 80;
      const dx = Math.cos(am) * push, dy = Math.sin(am) * push * 0.6;
      const rot = (Math.random() - 0.5) * 50, delay = r * 45 + Math.random() * 60, dur = 900 + Math.random() * 600;
      sh.animate([
        { transform: 'translate(0,0) rotate(0)', opacity: 1, transformOrigin: `${x + Math.cos(am) * (r0 + r1) / 2}px ${y + Math.sin(am) * (r0 + r1) / 2}px` },
        { transform: `translate(${dx * 0.5}px, ${dy * 0.5 + 40}px) rotate(${rot * 0.4}deg)`, opacity: 1, offset: 0.35 },
        { transform: `translate(${dx}px, ${dy + H() * 0.9}px) rotate(${rot}deg)`, opacity: 0 },
      ], { duration: dur, delay, easing: 'cubic-bezier(.4,0,.8,.6)', fill: 'both' });
      frag.append(sh);
    }
    const flash = document.createElement('div');
    flash.className = 'cm-flash';
    frag.append(flash);
    document.body.append(frag);
    ov.remove();
    setTimeout(() => { document.querySelectorAll('.cm-shard,.cm-flash').forEach((e) => e.remove()); }, 2400);
  };

  ov.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    e.stopPropagation();
    Audio.unlock();
    hits++;
    ov.classList.remove('hit');
    void ov.offsetWidth;
    ov.classList.add('hit');
    if (hits === 1) { crack(e.clientX, e.clientY, 170, 7, 1); Audio.sfx('crack'); Audio.sfx('hurt'); }
    else if (hits === 2) { crack(e.clientX, e.clientY, 380, 10, 2); Audio.sfx('crack'); Audio.sfx('hurt'); }
    else if (hits === 3) { Audio.sfx('glass'); shatter(e.clientX, e.clientY); }
  });
}
