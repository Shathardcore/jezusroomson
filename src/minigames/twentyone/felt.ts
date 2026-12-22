/** Draws the current «Двадцать одно» table onto the felt canvas so onlookers see the game in 3D. */
import { total, type T21 } from './rules';

export function drawFelt(c: CanvasRenderingContext2D, st: T21 | null): void {
  const W = c.canvas.width, H = c.canvas.height;
  c.clearRect(0, 0, W, H);
  if (!st || st.phase === 'lobby') return;
  const reveal = st.phase !== 'play';
  const card = (x: number, y: number, v: number | null, rot: number) => {
    c.save();
    c.translate(x, y);
    c.rotate(rot);
    c.shadowColor = 'rgba(0,0,0,.45)';
    c.shadowBlur = 10;
    c.fillStyle = v === null ? '#6a1626' : '#efe6d2';
    c.beginPath(); c.roundRect(-34, -48, 68, 96, 9); c.fill();
    c.shadowBlur = 0;
    if (v === null) { c.strokeStyle = '#d9b05a'; c.lineWidth = 3; c.strokeRect(-26, -40, 52, 80); }
    else { c.fillStyle = v % 2 ? '#1a1622' : '#b0202e'; c.font = '700 46px Georgia, serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(String(v), 0, 2); }
    c.restore();
  };
  // seat 0 (the Dealer) sits across the table: its cards are upside down at the top
  const n = st.seats.length;
  st.seats.forEach((s, i) => {
    if (s.out) return;
    const cards: (number | null)[] = [reveal ? s.hidden : null, ...s.open];
    const top = i === 0;
    const cx = top ? W / 2 : W * ((i - 0.5) / Math.max(1, n - 1)) * 0.9 + W * 0.05;
    const cy = top ? 90 : H - 90;
    // squeeze a long hand so neighbours at a full table don't overlap
    const room = top ? W * 0.6 : (W * 0.9) / Math.max(1, n - 1) - 74;
    const gap = Math.min(56, room / Math.max(1, cards.length - 1));
    cards.forEach((v, k) => card(cx + (k - (cards.length - 1) / 2) * gap, cy, v, top ? Math.PI : 0));
    if (reveal) {
      c.fillStyle = st.winners.includes(i) ? '#ffd24a' : 'rgba(255,255,255,.6)';
      c.font = '700 30px system-ui, sans-serif';
      c.textAlign = 'center';
      c.fillText(String(total(s)), cx, top ? 175 : H - 175);
    }
  });
  c.fillStyle = 'rgba(232,192,112,.9)';
  c.font = '800 64px Georgia, serif';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText(String(st.target), W / 2, H / 2);
}
