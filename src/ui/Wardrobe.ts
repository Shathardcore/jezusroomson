/**
 * Character screen: live 3D preview (own small renderer) + tabs for body, clothes, ready-made sets and the pet.
 * Edits a copy of the look/fit/pet; `apply` is called on Done with the wire strings, the pet goes to `pet`.
 */
import * as THREE from 'three';
import { Audio } from '@/engine/Audio';
import { Save } from '@/engine/Save';
import { Avatar, lookFromStr, lookToStr, type Look } from '@/game/Avatar';
import { HAIRSTYLES, defaultHair } from '@/game/hair';
import {
  ACCS, BOTTOMS, HATS, OUTFITS, SHOES, TOPS, fitFromOutfit, fitFromStr, fitToStr, pieceSource, pieceUnlocked, type Fit,
} from '@/game/outfits';
import type { PetId } from '@/game/economy';
import { PETS, PET_COLORS, animatePet, buildPet, petColor, type PetMesh, type PetStyle } from '@/game/pet';
import type { WorldContext } from '@/game/types';
import { t, type Key } from '@/i18n';
import { Wallet } from '@/game/wallet';
import { petNameInput } from './petName';

type El = HTMLElement;
function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> & { class?: string } = {}, ...kids: (El | string)[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  const { class: cls, ...rest } = props;
  if (cls) e.className = cls;
  Object.assign(e, rest);
  e.append(...kids);
  return e;
}

const PALETTE = [0xf4f0ea, 0x9a96a8, 0x2a2540, 0x14111f, 0xff5a5a, 0xff9a3a, 0xffd24a, 0x5be3a8, 0x3aa0ff, 0x5b8fd9, 0x6a3cff, 0xb46bff, 0xff4fa3, 0x8a1a2a, 0x6a4a3a, 0x3a4a63];
const SKINS = [0xf6d2b4, 0xf0c8a0, 0xe8b98f, 0xd9a37a, 0xc98a5a, 0xa86b45, 0x7a4a2e, 0x4e2f1d, 0xd96a5a, 0x9ad0e8, 0xa8e0a0];
const HAIRC = [0x111111, 0x2a1a10, 0x3a2a1e, 0x54382b, 0x8a5a35, 0xd9b45a, 0xf2d38a, 0xf0f0f0, 0xb33a2a, 0xff4fa3, 0x6a3cff, 0x3aa0ff, 0x5be3a8];
const hex = (n: number): string => '#' + n.toString(16).padStart(6, '0');
const kindName = (slot: string, k: string): string => t(('wd.k.' + (slot === 'top' && k === 'long' ? 'longsl' : k)) as Key);
const flagOf = (f: string): boolean => !!Save.get<Record<string, boolean>>('flags', {})[f];

export interface WardrobeOpts {
  look: string;
  fit: string;
  pet: WorldContext['pet'];
  apply(look: string, fit: string): void;
  back(): void;
}

export function wardrobePanel(o: WardrobeOpts): HTMLElement {
  const look: Look = lookFromStr(o.look);
  let fit: Fit = fitFromStr(o.fit);
  // ---- preview
  const W = 300, H = 400;
  const canvas = h('canvas', { class: 'wd-view', width: W * Math.min(2, devicePixelRatio), height: H * Math.min(2, devicePixelRatio) });
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(2, devicePixelRatio));
  renderer.setSize(W, H, false);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(30, W / H, 0.1, 20);
  cam.position.set(0, 1.05, 3.6);
  cam.lookAt(0, 0.88, 0);
  scene.add(new THREE.HemisphereLight(0xd8c8ff, 0x2a1a3a, 1.6));
  const key = new THREE.DirectionalLight(0xfff0e0, 2.2);
  key.position.set(1.5, 2.5, 2.5);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0xb46bff, 2.5);
  rim.position.set(-2, 1.5, -2);
  scene.add(rim);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(0.7, 40), new THREE.MeshBasicMaterial({ color: 0x5be3a8, transparent: true, opacity: 0.12 }));
  floor.rotation.x = -Math.PI / 2;
  scene.add(floor);
  const av = new Avatar(fit, undefined, look);
  av.root.rotation.y = Math.PI + 0.35;
  scene.add(av.root);
  // the pet tab shows the pet alone, close up
  let petKind = o.pet.get() as PetId | '';
  const petEdits: Partial<Record<PetId, PetStyle>> = {};
  const petStyle = (k: PetId): PetStyle => petEdits[k] ?? o.pet.style(k);
  let petMesh: PetMesh | null = null, petT = 0, petTab = false;
  const dropPet = (): void => {
    if (!petMesh) return;
    scene.remove(petMesh.root);
    petMesh.root.traverse((q) => (q as THREE.Mesh).geometry?.dispose());
    petMesh = null;
  };
  const showPet = (): void => {
    dropPet();
    av.root.visible = !petTab;
    cam.position.set(0, petTab ? 0.75 : 1.05, petTab ? 2 : 3.6);
    cam.lookAt(0, petTab ? 0.3 : 0.88, 0);
    if (petTab && petKind) { petMesh = buildPet(petKind, petStyle(petKind).c); scene.add(petMesh.root); }
  };
  let yaw = Math.PI + 0.35, drag: number | null = null, last = performance.now();
  canvas.addEventListener('pointerdown', (e) => { drag = e.clientX; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', (e) => { if (drag !== null) { yaw += (e.clientX - drag) * 0.012; drag = e.clientX; } });
  canvas.addEventListener('pointerup', () => (drag = null));
  const loop = (): void => {
    if (!canvas.isConnected && performance.now() - last > 500) { // panel closed: free the GL context
      av.dispose();
      dropPet();
      renderer.dispose();
      renderer.forceContextLoss();
      return;
    }
    const now = performance.now(), dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (drag === null) yaw += dt * 0.15;
    av.root.rotation.y = yaw;
    av.update(dt);
    if (petMesh) {
      petT += dt;
      petMesh.root.rotation.y = yaw;
      animatePet(petMesh, 1.4 + Math.sin(petT * 0.6) * 1.4, petT, petT * 8, 0, 0);
    }
    renderer.render(scene, cam);
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
  const refresh = (): void => { av.setLook(look); av.setOutfit(fit); };

  // ---- controls
  const chips = <T extends string>(slot: string, list: readonly T[], cur: () => T, set: (v: T) => void, unlocked: (v: T) => boolean = () => true, lockName?: (v: T) => string | undefined): HTMLElement => {
    const box = h('div', { class: 'wd-chips' });
    const draw = (): void => {
      box.replaceChildren(...list.map((k) => {
        const ok = unlocked(k);
        const b = h('button', { class: 'chip', textContent: (ok ? '' : '🔒 ') + kindName(slot, k), disabled: !ok });
        b.setAttribute('aria-pressed', String(cur() === k));
        if (!ok) { const n = lockName?.(k); b.title = n ? t('wd.locked', { name: n }) + ' · ' + t('wd.shop') : t('wd.shop'); }
        b.onclick = () => { Audio.sfx('ui'); set(k); refresh(); draw(); };
        return b;
      }));
    };
    draw();
    return box;
  };
  const swatches = (cols: number[], cur: () => number, set: (c: number) => void): HTMLElement => {
    const box = h('div', { class: 'wd-sw' });
    const draw = (): void => {
      box.replaceChildren(...cols.map((c) => {
        const b = h('button', { class: 'sw' });
        b.style.background = hex(c);
        b.setAttribute('aria-pressed', String(cur() === c));
        b.onclick = () => { set(c); refresh(); draw(); };
        return b;
      }));
    };
    draw();
    return box;
  };
  const row = (label: Key, ...kids: El[]): HTMLElement => h('div', { class: 'wd-row' }, h('label', {}, t(label)), ...kids);

  const tabBody = (): HTMLElement => {
    const r = h('input', { type: 'range', min: '0', max: '100', step: '1', value: String(Math.round(look.body * 100)) });
    r.oninput = () => { look.body = +r.value / 100; refresh(); };
    return h('div', { class: 'wd-tab' },
      row('wd.look', h('div', { class: 'wd-range' }, h('span', {}, '♂'), r, h('span', {}, '♀'))),
      row('wd.hair', chips('hair', HAIRSTYLES, () => look.hair ?? defaultHair(look.body), (v) => (look.hair = v))),
      row('wd.hairC', swatches(HAIRC, () => fit.hairC, (c) => (fit.hairC = c))),
      row('wd.skin', swatches(SKINS, () => fit.skin, (c) => (fit.skin = c))),
    );
  };
  const tabClothes = (): HTMLElement => {
    type S = 'top' | 'bottom' | 'shoe' | 'hat' | 'acc';
    const ok = (s: S) => (k: string) => pieceUnlocked(s, k, flagOf, (i) => Wallet.owns(i));
    const src = (s: S) => (k: string) => pieceSource(s, k)?.name;
    const slot = <T extends string>(s: S, label: Key, list: readonly T[], cc: 'topC' | 'bottomC' | 'shoeC' | 'hatC' | 'accC', noColor: (k: T) => boolean = () => false): HTMLElement[] => [
      row(label, chips(s, list, () => fit[s] as T, (v) => { (fit[s] as string) = v; }, ok(s), src(s))),
      h('div', { class: 'wd-row sub' }, h('label', {}), swatches(PALETTE, () => fit[cc], (c) => { fit[cc] = c; if (s === 'top') fit.glow = false; })),
    ].filter((_, i) => i === 0 || !noColor(fit[s] as T));
    return h('div', { class: 'wd-tab' },
      ...slot('top', 'wd.top', TOPS, 'topC'),
      ...slot('bottom', 'wd.bottom', BOTTOMS, 'bottomC'),
      ...slot('shoe', 'wd.shoe', SHOES, 'shoeC'),
      ...slot('hat', 'wd.hat', HATS, 'hatC'),
      ...slot('acc', 'wd.acc', ACCS, 'accC'),
    );
  };
  const tabSets = (): HTMLElement => h('div', { class: 'wd-tab wd-sets' }, ...OUTFITS.map((s) => {
    const ok = !s.unlock || flagOf(s.unlock);
    const b = h('button', { class: 'chip set', disabled: !ok }, h('i', {}), (ok ? '' : '🔒 ') + s.name);
    (b.firstChild as HTMLElement).style.background = `linear-gradient(135deg, ${hex(s.shirt)} 50%, ${hex(s.pants)} 50%)`;
    b.onclick = () => { Audio.sfx('ui'); fit = fitFromOutfit(s); refresh(); };
    return b;
  }));

  const tabPet = (): HTMLElement => {
    const box = h('div', { class: 'wd-tab' });
    const draw = (): void => {
      showPet();
      const kinds = h('div', { class: 'wd-chips' }, ...(['', ...PETS] as const).map((k) => {
        const ok = !k || Wallet.owns('pet.' + k);
        const b = h('button', { class: 'chip', textContent: (ok ? '' : '🔒 ') + (k ? t(('st.pet.' + k) as Key) : t('wd.noPet')), disabled: !ok });
        b.setAttribute('aria-pressed', String(petKind === k));
        if (!ok) b.title = t('wd.petShop');
        b.onclick = () => { Audio.sfx('ui'); petKind = k; draw(); };
        return b;
      }));
      box.replaceChildren(row('wd.pet', kinds));
      if (petKind) {
        const p = petKind;
        const sw = h('div', { class: 'wd-sw' }, ...PET_COLORS.map((_, i) => {
          const b = h('button', { class: 'sw', title: i ? '' : t('st.petNatural') });
          b.style.background = hex(petColor(p, i));
          b.setAttribute('aria-pressed', String(petStyle(p).c === i));
          b.onclick = () => { Audio.sfx('ui'); petEdits[p] = { ...petStyle(p), c: i }; draw(); };
          return b;
        }));
        box.append(row('st.petName', petNameInput(petStyle(p).n, (n) => (petEdits[p] = { ...petStyle(p), n }))), row('st.petColor', sw));
      }
      if (PETS.some((k) => !Wallet.owns('pet.' + k))) box.append(h('p', { class: 'hint' }, t('wd.petShop')));
    };
    draw();
    return box;
  };
  const applyPet = (): void => {
    for (const k of PETS) { const s = petEdits[k]; if (s) o.pet.restyle(k, s); }
    if (petKind !== o.pet.get()) o.pet.set(petKind);
  };

  const body = h('div', { class: 'wd-body' });
  const tabs = h('div', { class: 'seg tabs' });
  const pick = (id: 'body' | 'clothes' | 'sets' | 'pet'): void => {
    petTab = id === 'pet';
    showPet();
    body.replaceChildren(id === 'body' ? tabBody() : id === 'clothes' ? tabClothes() : id === 'sets' ? tabSets() : tabPet());
    tabs.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.id === id)));
  };
  for (const [id, label] of [['body', 'wd.body'], ['clothes', 'wd.clothes'], ['sets', 'wd.sets'], ['pet', 'wd.pet']] as const) {
    const b = h('button', { textContent: t(label), onclick: () => { Audio.sfx('ui'); pick(id); } });
    b.dataset.id = id;
    tabs.append(b);
  }
  pick('body');
  const done = h('button', { class: 'btn primary small', textContent: t('wd.done'), onclick: () => { Audio.sfx('ui'); o.apply(lookToStr(look), fitToStr(fit)); applyPet(); o.back(); } });
  const cancel = h('button', { class: 'btn ghost small', textContent: t('wd.cancel'), onclick: () => { Audio.sfx('ui'); o.back(); } });
  return h('div', { class: 'panel wd' },
    h('h2', {}, t('menu.character')),
    h('div', { class: 'wd-grid' },
      h('div', { class: 'wd-left' }, canvas, h('small', { class: 'hint' }, t('wd.spin'))),
      h('div', { class: 'wd-right' }, tabs, body)),
    h('div', { class: 'row' }, done, cancel),
  );
}
