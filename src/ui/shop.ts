/**
 * Shop panel used by every city shop: live 3D preview of the picked item on the left, tabs + item list
 * on the right, the picked item's details and buy / use buttons under the preview, balance in the header.
 * Content builds `ShopTab`s; this file only draws them and calls back.
 */
import * as THREE from 'three';
import { Audio } from '@/engine/Audio';
import { fmtTok } from '@/game/economy';
import type { WalletApi } from '@/game/types';
import { t } from '@/i18n';
import { setRich } from './rich';

type El = HTMLElement;
function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> & { class?: string } = {}, ...kids: (El | string)[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  const { class: cls, ...rest } = props;
  if (cls) e.className = cls;
  Object.assign(e, rest);
  e.append(...kids);
  return e;
}

export interface ShopItemView {
  id: string;
  icon: string;
  name: string;
  desc?: string;
  /** bars 0..1 */
  stats?: { label: string; v: number }[];
  /** price in tokens (0 = free / nothing to buy) */
  price: number;
  owned: boolean;
  /** currently worn / taken / selected */
  active?: boolean;
  /** why it can't be bought yet (shown instead of the buy button) */
  lock?: string;
  /** wallet item id to buy (default: `id`) */
  item?: string;
  /** custom purchase; return an error text or null */
  buy?: () => Promise<string | null>;
  /** after buying or for an owned item: wear / take / pick */
  use?: () => void;
  useLabel?: string;
  /** shown when active: take off / leave at home */
  unuse?: () => void;
  unuseLabel?: string;
  /** 3D preview (rebuilt on pick) */
  model?: () => THREE.Object3D;
  /** rebuild the preview when this changes for the same item (colour) */
  modelKey?: string;
  /** preview camera: look at this fraction of the model height and zoom in (hats: the head) */
  focus?: { y: number; zoom: number };
  /** colour chip instead of an emoji */
  swatch?: string;
  /** extra controls under the details (paint chips etc). */
  extra?: (redraw: () => void) => El | null;
}
export interface ShopTab { id: string; label: string; items: () => ShopItemView[]; hint?: string }

export interface ShopOpts {
  title: string;
  icon: string;
  color: string;
  tabs: ShopTab[];
  wallet: WalletApi;
  close: () => void;
  /** preview camera distance multiplier */
  zoom?: number;
}

const WHY: Record<string, string> = { funds: 'sh.e.funds', owned: 'sh.e.owned', needs: 'sh.e.needs', off: 'sh.e.off', bad: 'sh.e.bad' };

export function shopPanel(o: ShopOpts): El {
  // ---- preview renderer
  const W = 320, H = 240;
  const pr = Math.min(2, devicePixelRatio);
  const canvas = h('canvas', { class: 'shop-view', width: W * pr, height: H * pr });
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(pr);
  renderer.setSize(W, H, false);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(32, W / H, 0.05, 80);
  scene.add(new THREE.HemisphereLight(0xd8c8ff, 0x2a1a3a, 1.5));
  const key = new THREE.DirectionalLight(0xfff0e0, 2.4);
  key.position.set(2, 3, 2.5);
  scene.add(key);
  const rimL = new THREE.DirectionalLight(new THREE.Color(o.color), 3);
  rimL.position.set(-2.5, 1.5, -2);
  scene.add(rimL);
  const turn = new THREE.Group();
  scene.add(turn);
  let yaw = Math.PI - 0.6, drag: number | null = null, last = performance.now();
  canvas.addEventListener('pointerdown', (e) => { drag = e.clientX; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', (e) => { if (drag !== null) { yaw += (e.clientX - drag) * 0.012; drag = e.clientX; } });
  canvas.addEventListener('pointerup', () => (drag = null));
  let model: THREE.Object3D | null = null;
  const setModel = (m: THREE.Object3D | null, focus?: { y: number; zoom: number }): void => {
    // models share cached/global materials with the main scene: never dispose them here (a model may set userData.dispose)
    if (model) { turn.remove(model); (model.userData.dispose as (() => void) | undefined)?.(); }
    model = m;
    if (!m) return;
    turn.add(m);
    const b = new THREE.Box3().setFromObject(m);
    const c = b.getCenter(new THREE.Vector3()), s = b.getSize(new THREE.Vector3());
    m.position.sub(new THREE.Vector3(c.x, b.min.y, c.z));
    // fit the bounding sphere into the view from a slightly raised angle
    const r = (s.length() / 2) * (o.zoom ?? 1) * (focus?.zoom ?? 1);
    const dist = r / Math.sin(THREE.MathUtils.degToRad(cam.fov / 2) * Math.min(1, cam.aspect)) * 0.92;
    const fy = s.y * (focus?.y ?? 0.45);
    cam.position.set(0, fy + dist * 0.38, dist * 0.92);
    cam.lookAt(0, fy, 0);
  };
  const loop = (): void => {
    if (!canvas.isConnected && performance.now() - last > 500) {
      setModel(null);
      renderer.dispose();
      renderer.forceContextLoss();
      return;
    }
    const now = performance.now(), dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (drag === null) yaw += dt * 0.35;
    turn.rotation.y = yaw;
    model?.traverse((q) => (q.userData.tick as ((dt: number) => void) | undefined)?.(dt));
    renderer.render(scene, cam);
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);

  // ---- state
  let tab = o.tabs[0];
  let pickId = '';
  const bal = h('div', { class: 'shop-bal' });
  const msg = h('p', { class: 'hint shop-msg' });
  const list = h('div', { class: 'shop-list' });
  const info = h('div', { class: 'shop-info' });
  const tabs = h('div', { class: 'seg tabs' });
  const hint = h('p', { class: 'hint' });
  let busy = false;

  const drawBal = (): void => { bal.textContent = fmtTok(o.wallet.bal); };
  const off = o.wallet.on(() => { drawBal(); if (!list.isConnected) off(); });

  const drawInfo = (it: ShopItemView | undefined): void => {
    info.replaceChildren();
    if (!it) return;
    info.append(h('div', { class: 'shop-name' }, h('b', {}, it.name), it.owned ? h('span', { class: 'shop-own' }, it.active ? t('sh.active') : t('sh.owned')) : h('span', { class: 'shop-price' }, fmtTok(it.price))));
    if (it.desc) info.append(h('p', { class: 'hint' }, it.desc));
    if (it.stats?.length) {
      const st = h('div', { class: 'shop-stats' });
      for (const s of it.stats) {
        const bar = h('i', {});
        bar.style.width = `${Math.round(Math.max(0.04, Math.min(1, s.v)) * 100)}%`;
        st.append(h('label', {}, s.label), h('span', { class: 'shop-bar' }, bar));
      }
      info.append(st);
    }
    const ex = it.extra?.(draw);
    if (ex) info.append(ex);
    const row = h('div', { class: 'row' });
    if (!it.owned) {
      if (it.lock) row.append(h('span', { class: 'hint' }, '🔒 ' + it.lock));
      else {
        const can = o.wallet.bal >= it.price;
        const b = h('button', { class: 'btn small primary', disabled: !can || busy, textContent: `${t('sh.buy')} · ${fmtTok(it.price)}` });
        b.onclick = async () => {
          if (busy) return;
          busy = true; b.disabled = true;
          Audio.unlock();
          let err: string | null = null;
          if (it.buy) err = await it.buy();
          else { const r = await o.wallet.buy(it.item ?? it.id); err = r.ok ? null : t((WHY[r.why ?? 'bad'] ?? 'sh.e.bad') as never); }
          busy = false;
          if (err) { Audio.sfx('bad'); msg.textContent = err; }
          else { Audio.sfx('coin'); msg.textContent = t('sh.bought', { name: it.name }); it.use?.(); }
          draw();
        };
        row.append(b);
        if (!can) row.append(h('span', { class: 'hint' }, t('sh.e.funds')));
      }
    } else if (it.active && it.unuse) {
      row.append(h('button', { class: 'btn small', textContent: it.unuseLabel ?? t('sh.unuse'), onclick: () => { Audio.sfx('ui'); it.unuse!(); draw(); } }));
    } else if (!it.active && it.use) {
      row.append(h('button', { class: 'btn small primary', textContent: it.useLabel ?? t('sh.use'), onclick: () => { Audio.sfx('ui'); it.use!(); draw(); } }));
    }
    if (row.childElementCount) info.append(row);
  };

  let shownModel = '';
  const draw = (): void => {
    const items = tab.items();
    let it = items.find((q) => q.id === pickId);
    if (!it) { it = items[0]; pickId = it?.id ?? ''; }
    list.replaceChildren(...items.map((q) => {
      const ic = h('span', { class: 'shop-ic' }, q.swatch ? '' : q.icon);
      if (q.swatch) ic.style.background = q.swatch;
      const b = h('button', { class: 'shop-item' + (q.owned ? ' own' : '') + (q.active ? ' act' : '') },
        ic, h('span', { class: 'shop-it' }, q.name), h('small', {}, q.owned ? (q.active ? '✓' : t('sh.owned')) : q.lock ? '🔒' : fmtTok(q.price)));
      b.setAttribute('aria-pressed', String(q.id === pickId));
      b.onclick = () => { Audio.sfx('ui'); pickId = q.id; msg.textContent = ''; draw(); };
      return b;
    }));
    const key = `${tab.id}:${pickId}:${it?.modelKey ?? ''}`;
    if (key !== shownModel) { shownModel = key; setModel(it?.model?.() ?? null, it?.focus); }
    drawInfo(it);
    setRich(hint, tab.hint ?? '');
    hint.style.justifyContent = 'flex-start';
    hint.hidden = !tab.hint;
    drawBal();
  };
  for (const tb of o.tabs) {
    const b = h('button', { textContent: tb.label, onclick: () => { Audio.sfx('ui'); tab = tb; pickId = ''; msg.textContent = ''; tabs.querySelectorAll('button').forEach((q) => q.setAttribute('aria-pressed', String(q === b))); draw(); } });
    b.setAttribute('aria-pressed', String(tb === tab));
    tabs.append(b);
  }
  if (o.tabs.length < 2) tabs.hidden = true;
  draw();
  const guest = !o.wallet.signedIn ? h('p', { class: 'hint' }, t('ec.guest')) : !o.wallet.canStake ? h('p', { class: 'hint' }, t('ec.down')) : '';
  const title = h('h2', {}, `${o.icon} ${o.title}`);
  title.style.color = o.color;
  return h('div', { class: 'panel shop' },
    h('div', { class: 'shop-hd' }, title, bal),
    h('div', { class: 'shop-grid' },
      h('div', { class: 'shop-left' }, canvas, info, msg),
      h('div', { class: 'shop-right' }, tabs, hint, list)),
    h('div', { class: 'row' }, h('button', { class: 'btn ghost small', textContent: t('sh.leave'), onclick: () => { Audio.sfx('ui'); o.close(); } }), guest),
  );
}
