/**
 * «Большая змейка» simulation: the PC snake gone open-world. Grid moves, a jump over three cells,
 * enemies are caught by closing a loop of your body around them, the octopus in the central arena
 * must be ringed twice. Pure and seeded (versus runs share the map, apples and spawns).
 */
export const W = 140, H = 140;
export interface Seg { x: number; y: number }
export interface Apple { x: number; y: number; g: boolean; b: boolean; h: boolean }
export interface Foe { x: number; y: number; s: 1 | 2 | 3; t: number; id: number; sent?: boolean }
export interface Oct { x: number; y: number; t: number; len: number[]; ph: 1 | 2; dead: boolean; nextSlam: number; slam: number; slamSide: number; warn: number; caps: number }
export interface Fx { x: number; y: number; vx: number; vy: number; t: number; l: number; c: string; big?: boolean }
/** size → name key, colour, score, move period (s). */
export const EK: Record<1 | 2 | 3, { col: string; sc: number; mv: number }> = {
  1: { col: '#ffb04a', sc: 50, mv: 0.42 },
  2: { col: '#ff6fd8', sc: 160, mv: 0.6 },
  3: { col: '#7ab8ff', sc: 420, mv: 0.86 },
};
const TD = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
export const MAXHP = 4;

export class BigSnake {
  seed: number;
  M = new Uint8Array(W * H);
  s: Seg[] = []; dir: Seg = { x: 0, y: -1 }; q: Seg[] = [];
  tick = 0; step0 = 0.17; spd = 1; zoom = 0; zoomFx = 0;
  hp = 3; inv = 0; stun = 0; shake = 0;
  score = 0; caps = 0; maxLen = 4; grow = 0;
  ap: Apple[] = []; E: Foe[] = []; oct: Oct;
  air = 0; jStep = 0; jumpCd = 0; wantJump = false; jumpFrom: Seg = { x: 0, y: 0 };
  t = 0; sf = 1; fr = 0.17; lastTail: Seg | null = null;
  over = false; win = false;
  msg = ''; msg2 = ''; msgT = 0;
  fx: Fx[] = [];
  /** Things the shell should hear about (sounds, achievements, versus). */
  ev: string[] = [];
  private spT = 0; private nid = 0;
  constructor(seed: number, readonly versus = false) {
    this.seed = seed >>> 0 || 1;
    this.gen();
    const sx = W / 2, sy = H - 15;
    for (let i = 0; i < 4; i++) this.s.push({ x: sx, y: sy + i });
    this.oct = { x: W / 2, y: H / 2, t: 0, len: [3, 3, 3, 3, 3, 3, 3, 3], ph: 1, dead: false, nextSlam: 6, slam: 0, slamSide: 0, warn: 0, caps: 0 };
    for (let i = 0; i < 170; i++) this.spawnApple(false);
    for (let i = 0; i < 40; i++) this.spawnApple(true);
    this.note('bs.m.start', 'bs.m.start2', 3);
  }
  rnd(): number { this.seed = (this.seed * 1664525 + 1013904223) >>> 0; return this.seed / 4294967296; }
  ri(a: number, b: number): number { return a + Math.floor(this.rnd() * (b - a + 1)); }
  idx(x: number, y: number) { return y * W + x; }
  rock(x: number, y: number) { return x < 0 || y < 0 || x >= W || y >= H || this.M[this.idx(x, y)] === 1; }
  note(a: string, b = '', t = 2) { this.msg = a; this.msg2 = b; this.msgT = t; }

  // ---------------------------------------------------------------- world
  private gen() {
    const M = this.M;
    for (let x = 0; x < W; x++) { M[this.idx(x, 0)] = M[this.idx(x, H - 1)] = 1; }
    for (let y = 0; y < H; y++) { M[this.idx(0, y)] = M[this.idx(W - 1, y)] = 1; }
    for (let k = 0; k < 170; k++) {
      const cx = this.ri(3, W - 4), cy = this.ri(3, H - 4), n = this.ri(2, 7);
      for (let i = 0; i < n; i++) { const ax = cx + this.ri(-2, 2), ay = cy + this.ri(-2, 2); if (ax > 1 && ay > 1 && ax < W - 2 && ay < H - 2) M[this.idx(ax, ay)] = 1; }
      if (this.rnd() < 0.25) {
        const L = this.ri(4, 9), hor = this.rnd() < 0.5;
        for (let i = 0; i < L; i++) { const bx = cx + (hor ? i : 0), by = cy + (hor ? 0 : i); if (bx > 1 && by > 1 && bx < W - 2 && by < H - 2) M[this.idx(bx, by)] = 1; }
      }
    }
    // octopus arena: clean disc ringed by rocks with four gaps
    const ox = W / 2, oy = H / 2;
    for (let y = oy - 16; y <= oy + 16; y++) for (let x = ox - 16; x <= ox + 16; x++) {
      const d = Math.hypot(x - ox, y - oy);
      if (d <= 14) M[this.idx(x, y)] = 0;
      else if (d <= 15.4 && Math.abs(x - ox) > 2 && Math.abs(y - oy) > 2) M[this.idx(x, y)] = 1;
      else if (d <= 16) M[this.idx(x, y)] = 0;
    }
    for (let y = H - 22; y <= H - 12; y++) for (let x = W / 2 - 6; x <= W / 2 + 6; x++) M[this.idx(x, y)] = 0;
  }
  private onBody(x: number, y: number, from = 0, cut = 0) { for (let i = from; i < this.s.length - cut; i++) if (this.s[i].x === x && this.s[i].y === y) return true; return false; }
  eAt(x: number, y: number): Foe | null { for (const e of this.E) if (x >= e.x && y >= e.y && x < e.x + e.s && y < e.y + e.s) return e; return null; }
  octCore(x: number, y: number) { const o = this.oct; return !o.dead && x >= o.x - 2 && y >= o.y - 2 && x < o.x + 2 && y < o.y + 2; }
  private free(x: number, y: number) { return !this.rock(x, y) && !this.onBody(x, y) && !this.ap.some((a) => a.x === x && a.y === y) && !this.eAt(x, y) && !this.octCore(x, y); }
  private spawnApple(near: boolean) {
    for (let k = 0; k < 40; k++) {
      let x: number, y: number;
      if (near) { const a = this.rnd() * 6.28, r = this.ri(6, 30); x = Math.round(this.s[0].x + Math.cos(a) * r); y = Math.round(this.s[0].y + Math.sin(a) * r); }
      else { x = this.ri(2, W - 3); y = this.ri(2, H - 3); }
      if (x > 1 && y > 1 && x < W - 2 && y < H - 2 && this.free(x, y)) {
        const r = this.rnd();
        this.ap.push({ x, y, g: r < 0.07, b: r >= 0.07 && r < 0.11, h: r >= 0.11 && r < 0.125 });
        return;
      }
    }
  }
  private eFree(e: Foe, x: number, y: number) {
    for (let j = 0; j < e.s; j++) for (let i = 0; i < e.s; i++) {
      const cx = x + i, cy = y + j;
      if (this.rock(cx, cy) || this.onBody(cx, cy)) return false;
      const o = this.eAt(cx, cy);
      if (o && o !== e) return false;
      if (!this.oct.dead && (this.octCore(cx, cy) || Math.hypot(cx - this.oct.x, cy - this.oct.y) < 14)) return false;
    }
    return true;
  }
  private spawnE(size?: 1 | 2 | 3, sent = false) {
    const len = this.s.length;
    let sz: 1 | 2 | 3 = size ?? (len >= 26 && this.rnd() < 0.35 ? 3 : len >= 12 && this.rnd() < 0.5 ? 2 : 1);
    if (!size && this.rnd() < 0.25) sz = 1;
    for (let k = 0; k < 20; k++) {
      const a = this.rnd() * 6.28, r = this.ri(sent ? 10 : 15, sent ? 16 : 24), x = Math.round(this.s[0].x + Math.cos(a) * r), y = Math.round(this.s[0].y + Math.sin(a) * r);
      const e: Foe = { x, y, s: sz, t: this.rnd(), id: ++this.nid, sent };
      if (this.eFree(e, x, y)) { this.E.push(e); return; }
    }
  }
  /** Versus: a rival sent us a foe. */
  curse(size: 1 | 2 | 3) { if (!this.over) { this.spawnE(size, true); this.ev.push('cursed'); } }
  private eStep(e: Foe, dt: number) {
    e.t += dt;
    const K = EK[e.s];
    if (e.t < K.mv) return;
    e.t = 0;
    const h = this.s[0], dx = Math.sign(h.x - (e.x + e.s / 2)), dy = Math.sign(h.y - (e.y + e.s / 2)), d = Math.abs(h.x - e.x) + Math.abs(h.y - e.y);
    if (d > 40) { this.E.splice(this.E.indexOf(e), 1); return; }
    let dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    if ((e.s > 1 || e.sent) && d < 14 && this.rnd() < 0.6) dirs.unshift(this.rnd() < 0.5 ? [dx, 0] : [0, dy]);
    else dirs = dirs.sort(() => this.rnd() - 0.5);
    for (const [ddx, ddy] of dirs) {
      if ((ddx || ddy) && this.eFree(e, e.x + ddx, e.y + ddy)) { e.x += ddx; e.y += ddy; break; }
    }
    if (!this.air && h.x >= e.x && h.y >= e.y && h.x < e.x + e.s && h.y < e.y + e.s) this.hurt();
  }

  // ---------------------------------------------------------------- octopus
  tentCells(): { x: number; y: number; k: number; L: number }[] {
    const o = this.oct, out: { x: number; y: number; k: number; L: number }[] = [];
    if (o.dead) return out;
    TD.forEach((d, i) => {
      const L = Math.round(o.len[i]);
      let sx = o.x + (d[0] > 0 ? 2 : d[0] < 0 ? -3 : i === 2 ? -1 : 0), sy = o.y + (d[1] > 0 ? 2 : d[1] < 0 ? -3 : i === 0 ? -1 : 0);
      if (d[0] === 0) sx = o.x - 1 + (i === 6 ? 1 : 0);
      if (d[1] === 0) sy = o.y - 1 + (i === 4 ? 1 : 0);
      for (let k = 0; k < L; k++) out.push({ x: sx + d[0] * k, y: sy + d[1] * k, k, L });
    });
    return out;
  }
  private octStep(dt: number) {
    const o = this.oct;
    if (o.dead) return;
    o.t += dt;
    const sp = o.ph === 2 ? 1.6 : 1;
    for (let i = 0; i < 8; i++) {
      const base = Math.sin(o.t * 0.9 * sp + i * 1.7) * 0.5 + 0.5;
      let tgt = 2 + base * (o.ph === 2 ? 10 : 8);
      if (o.slam > 0 && i % 2 === o.slamSide) tgt = 13;
      o.len[i] += (tgt - o.len[i]) * Math.min(1, dt * (o.slam > 0 && o.warn <= 0 ? 6 : 3));
    }
    if (o.slam > 0) o.slam -= dt;
    else if (o.t > o.nextSlam) { o.nextSlam = o.t + (o.ph === 2 ? 4.5 : 6.5); o.slam = 1.9; o.slamSide = this.rnd() < 0.5 ? 0 : 1; o.warn = 0.8; this.ev.push('slam'); }
    if (o.warn > 0) o.warn -= dt;
    const h = this.s[0];
    if (!this.air && this.tentCells().some((c) => c.x === h.x && c.y === h.y)) this.hurt();
    if (!this.air && this.octCore(h.x, h.y)) this.hurt();
  }

  // ---------------------------------------------------------------- moves
  turn(dx: number, dy: number) {
    if (this.over) return;
    const l = this.q.length ? this.q[this.q.length - 1] : this.dir;
    if ((dx === -l.x && dy === -l.y) || (dx === l.x && dy === l.y)) return;
    if (this.q.length < 3) this.q.push({ x: dx, y: dy });
  }
  jump() { if (!this.over && this.jumpCd <= 0 && !this.air) this.wantJump = true; }
  hurt() {
    if (this.inv > 0 || this.over) return;
    this.hp--; this.inv = 1.4;
    this.ev.push('hurt');
    this.boomFx(this.s[0].x, this.s[0].y, '#ff5a6a');
    if (this.hp <= 0) { this.over = true; this.ev.push('over'); return; }
    // classic: bumping stops you until you turn (no knock-back)
    this.stun = 0.45; this.shake = 0.25;
  }
  boomFx(x: number, y: number, c: string, n = 10) {
    for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, v = 2 + Math.random() * 5; this.fx.push({ x: x + 0.5, y: y + 0.5, vx: Math.cos(a) * v, vy: Math.sin(a) * v, t: 0, l: 0.5 + Math.random() * 0.3, c }); }
  }
  private blocked(x: number, y: number) { return this.rock(x, y) || !!this.eAt(x, y) || this.octCore(x, y); }
  private move() {
    const h = this.s[0];
    if (this.air > 0) {
      const d0 = this.dir, ax = h.x + d0.x, ay = h.y + d0.y;
      this.air--; this.jStep++;
      if (this.air === 0) {
        if (this.blocked(ax, ay) || this.onBody(ax, ay, 1, 1)) { this.jStep = 0; this.hurt(); return; }
        this.advance(ax, ay, true, true);
        this.ev.push('land');
        return;
      }
      this.advance(ax, ay, false, true);
      return;
    }
    if (this.q.length) { const q = this.q.shift()!; if (!(q.x === -this.dir.x && q.y === -this.dir.y)) this.dir = q; }
    const d = this.dir;
    if (this.wantJump) {
      this.wantJump = false;
      const lx = h.x + d.x * 3, ly = h.y + d.y * 3;
      if (!this.blocked(lx, ly) && !this.onBody(lx, ly, 0, 3)) {
        this.air = 2; this.jStep = 1; this.jumpCd = 0.5; this.jumpFrom = { x: h.x, y: h.y };
        this.ev.push('jump');
        this.advance(h.x + d.x, h.y + d.y, false, true);
        return;
      }
      this.ev.push('deny');
    }
    const nx = h.x + d.x, ny = h.y + d.y;
    if (this.rock(nx, ny) || this.onBody(nx, ny, 1, 1) || this.eAt(nx, ny) || this.octCore(nx, ny)) { this.hurt(); return; }
    this.advance(nx, ny, false, false);
  }
  private advance(nx: number, ny: number, landed: boolean, airStep: boolean) {
    if (!airStep) this.jStep = 0;
    const grow = this.grow > 0, lt = this.s[this.s.length - 1];
    this.s.unshift({ x: nx, y: ny });
    if (grow) this.grow--; else this.s.pop();
    this.lastTail = grow ? null : { x: lt.x, y: lt.y };
    this.sf = 0;
    for (let i = this.ap.length - 1; i >= 0; i--) { const a = this.ap[i]; if (a.x === nx && a.y === ny) this.eat(a, i); }
    this.maxLen = Math.max(this.maxLen, this.s.length);
    if (landed) this.boomFx(nx, ny, '#5be3a8', 6);
    this.capture();
  }
  private eat(a: Apple, i: number) {
    this.ap.splice(i, 1);
    this.grow += a.g ? 3 : 1;
    this.score += a.g ? 40 : a.b ? 25 : a.h ? 30 : 10;
    this.ev.push(a.g || a.b || a.h ? 'bonus' : 'eat');
    this.boomFx(a.x, a.y, a.g ? '#ffd24a' : a.b ? '#5aa8ff' : a.h ? '#ff9ad0' : '#ff6b6b', 6);
    if (a.b && this.zoom < 9) { this.zoom++; this.spd *= 0.94; this.zoomFx = 0.6; this.note('bs.m.wide', '', 0.9); }
    if (a.h) { if (this.hp < MAXHP) { this.hp++; this.note('bs.m.heart', '', 0.9); } else this.score += 40; }
    this.spawnApple(true);
  }
  /** Ring: head touches a body segment past the neck → everything enclosed is caught. */
  private capture() {
    const h = this.s[0];
    let k = -1;
    for (let i = 4; i < this.s.length; i++) { const s = this.s[i]; if (Math.abs(s.x - h.x) + Math.abs(s.y - h.y) === 1) { k = i; break; } }
    if (k < 0) return;
    const loop = this.s.slice(0, k + 1);
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (const s of loop) { x0 = Math.min(x0, s.x); y0 = Math.min(y0, s.y); x1 = Math.max(x1, s.x); y1 = Math.max(y1, s.y); }
    if (x1 - x0 < 2 || y1 - y0 < 2) return;
    x0--; y0--; x1++; y1++;
    const w = x1 - x0 + 1, hh = y1 - y0 + 1, g = new Uint8Array(w * hh);
    for (const s of loop) g[(s.y - y0) * w + (s.x - x0)] = 1;
    const st: [number, number][] = [[0, 0]];
    g[0] = 2;
    while (st.length) {
      const [px, py] = st.pop()!;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const X = px + dx, Y = py + dy;
        if (X < 0 || Y < 0 || X >= w || Y >= hh) continue;
        const q = Y * w + X;
        if (g[q]) continue;
        g[q] = 2; st.push([X, Y]);
      }
    }
    const inside = (x: number, y: number) => { x -= x0; y -= y0; return x >= 0 && y >= 0 && x < w && y < hh && g[y * w + x] === 0; };
    let got = 0;
    for (let i = this.E.length - 1; i >= 0; i--) {
      const e = this.E[i];
      let all = true;
      for (let j = 0; j < e.s && all; j++) for (let m = 0; m < e.s; m++) if (!inside(e.x + m, e.y + j)) { all = false; break; }
      if (!all) continue;
      this.E.splice(i, 1);
      got++;
      // a bigger ring catch pays more: chains in one loop multiply
      const sc = EK[e.s].sc * got;
      this.score += sc; this.grow += e.s; this.caps++;
      this.ev.push('cap' + e.s);
      this.boomFx(e.x + e.s / 2 - 0.5, e.y + e.s / 2 - 0.5, EK[e.s].col, 8 + e.s * 6);
      this.note('bs.m.cap' + e.s, '+' + sc, 1.2);
    }
    for (let i = this.ap.length - 1; i >= 0; i--) { const a = this.ap[i]; if (inside(a.x, a.y)) this.eat(a, i); }
    const o = this.oct;
    if (!o.dead) {
      let ok = true;
      for (let j = -2; j < 2 && ok; j++) for (let m = -2; m < 2; m++) if (!inside(o.x + m, o.y + j)) { ok = false; break; }
      if (ok) {
        o.caps++;
        this.score += 2500;
        this.boomFx(o.x, o.y, '#c060ff', 30);
        got++;
        if (o.caps >= 2) {
          o.dead = true; this.win = true; this.over = true; this.score += 5000 + this.hp * 500;
          this.ev.push('octDead'); this.note('bs.m.octWin', '', 4);
        } else {
          o.ph = 2; o.nextSlam = o.t + 2.5;
          this.ev.push('octHit'); this.note('bs.m.octHit', 'bs.m.octHit2', 2.4);
          // jumps elsewhere in the arena, inks the screen
          const a2 = this.rnd() * 6.28;
          o.x = Math.round(W / 2 + Math.cos(a2) * 5); o.y = Math.round(H / 2 + Math.sin(a2) * 5);
          for (let i = 0; i < 20; i++) this.fx.push({ x: o.x + (Math.random() - 0.5) * 8, y: o.y + (Math.random() - 0.5) * 8, vx: 0, vy: 0, t: 0, l: 1.6, c: '#1a0a2a', big: true });
        }
      }
    }
    if (got && this.s.length > 3) this.ev.push('ring');
  }

  update(dt: number) {
    this.t += dt;
    if (this.msgT > 0) this.msgT -= dt;
    if (this.inv > 0) this.inv -= dt;
    if (this.jumpCd > 0) this.jumpCd -= dt;
    for (const f of this.fx) { f.t += dt; f.x += f.vx * dt; f.y += f.vy * dt; f.vx *= 0.9; f.vy *= 0.9; }
    this.fx = this.fx.filter((f) => f.t < f.l);
    if (this.over) return;
    if (this.shake > 0) this.shake -= dt;
    if (this.zoomFx > 0) this.zoomFx -= dt;
    if (this.sf < 1) this.sf = Math.min(1, this.sf + dt / Math.max(0.05, this.fr));
    if (this.stun > 0) { this.stun -= dt; this.tick = 0; }
    else {
      this.tick += dt;
      const st = Math.max(0.075, (this.step0 - this.s.length * 0.0004) * this.spd);
      this.fr = st;
      if (this.tick >= st) { this.tick -= st; this.move(); }
    }
    this.spT -= dt;
    if (this.spT <= 0) { this.spT = 1.6; if (this.E.length < 22) this.spawnE(); }
    for (let i = this.E.length - 1; i >= 0; i--) if (this.E[i]) this.eStep(this.E[i], dt);
    this.octStep(dt);
  }
}
