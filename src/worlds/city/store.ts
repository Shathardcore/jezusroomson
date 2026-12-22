/**
 * What the four city shops sell (the panel itself is ui/shop.ts):
 * - clothes: shop-only hats/accessories + the achievement pieces as an expensive shortcut + neon glow;
 * - pets: five animals; the active one follows you everywhere and rides in your car's pet seat.
 *   Colour and nickname of an owned pet are free and can be changed any time;
 * - cars: dealer (buy), garage (pick and deliver an owned car to the lot) and tuning (engine, handling,
 *   nitro levels; paint; rims). Tuning only applies to your own cars, not to stolen ones;
 * - weapons: five guns, each with its own job (see game/weapons.ts). Owned guns: keys 1–5 in the city.
 * Garage choices (colour, rims) are cosmetic and stay in Save ('garage'); ownership is in the wallet.
 */
import * as THREE from 'three';
import { Save } from '@/engine/Save';
import { Avatar } from '@/game/Avatar';
import { CAR_PRICE, CLOTH_PRICE, PAINT_PRICE, PET_PRICE, PRICE, RIMS, TUNE_PARTS, WEAPON_PRICE, fmtTok, type PetId, type Rim, type TunePart, type WeaponId } from '@/game/economy';
import { fitFromStr, fitToStr } from '@/game/outfits';
import { PETS, PET_COLORS, PET_ICON, PET_NAME_MAX, PET_STATS, animatePet, buildPet, cleanPetName, petColor } from '@/game/pet';
import type { WorldContext } from '@/game/types';
import { WEAPONS, WEAPON_IDS, buildGun, weaponBars } from '@/game/weapons';
import { t, type Key } from '@/i18n';
import { shopPanel, type ShopItemView, type ShopTab } from '@/ui/shop';
import type { ShopId } from './shops';
import { COLORS, VDEFS, VKINDS, buildVehicle, type VKind } from './vehicles';

export interface Garage { sel: VKind | ''; cars: Partial<Record<VKind, { c: number; rim: Rim }>> }
export const garage = (): Garage => Save.get<Garage>('garage', { sel: '', cars: {} });
const saveGarage = (g: Garage) => Save.set('garage', g);
const hex = (n: number) => '#' + n.toString(16).padStart(6, '0');

/** Tuning level 0..3 of a part on a car kind (by ownership). */
export function tuneLevel(owns: (id: string) => boolean, kind: VKind, part: TunePart): number {
  let n = 0;
  while (n < 3 && owns(`tune.${kind}.${part}.${n + 1}`)) n++;
  return n;
}
/** What tuning does: engine → power, handling → grip, nitro → seconds of boost and refill speed. */
export const TUNE_FX = {
  eng: (lv: number) => 1 + lv * 0.08,
  hand: (lv: number) => 1 + lv * 0.14,
  nitro: (lv: number) => 3 + lv * 1.4,
};

export interface StoreHooks {
  /** deliver an owned car to the dealer lot */
  deliver(kind: VKind): void;
  /** take a gun in hand right now */
  equip(w: WeaponId): void;
  /** current paint of my delivered car changed */
  repaint(kind: VKind): void;
}

export function openStore(ctx: WorldContext, id: ShopId, hooks: StoreHooks): void {
  const W = ctx.wallet;
  const own = (i: string) => W.owns(i);
  ctx.openPanel((close) => {
    let tabs: ShopTab[] = [];
    let title: Key = 'sh.clothes', icon = '👕', color = '#ff5ad0';
    if (id === 'clothes') tabs = clothesTabs(ctx, own);
    if (id === 'pets') { title = 'sh.pets'; icon = '🐾'; color = '#5affc0'; tabs = petTabs(ctx, own); }
    if (id === 'weapons') { title = 'sh.weapons'; icon = '🔫'; color = '#ff5a3a'; tabs = weaponTabs(own, hooks); }
    if (id === 'cars') { title = 'sh.cars'; icon = '🚗'; color = '#ffd24a'; tabs = carTabs(ctx, own, hooks); }
    return shopPanel({ title: t(title), icon, color, tabs, wallet: W, close, zoom: id === 'pets' ? 1.15 : 1 });
  });
}

// ---------------------------------------------------------------- clothes
const ICONS: Record<string, string> = {
  tophat: '🎩', cowboy: '🤠', wizard: '🧙', party: '🥳', crown: '👑', halo: '😇', horns: '😈', catEars: '🐱', dogEars: '🐶',
  bowtie: '🎀', monocle: '🧐', mask: '🦸', chain: '⛓', robe: '👘', apron: '⚒',
};
const ACH_PIECES = ['hat.crown', 'hat.halo', 'hat.horns', 'hat.catEars', 'hat.dogEars', 'top.robe', 'top.apron', 'acc.chain'];
function clothesTabs(ctx: WorldContext, own: (i: string) => boolean): ShopTab[] {
  const fit = () => fitFromStr(Save.get('outfit', 'default'));
  const wear = (f: ReturnType<typeof fitFromStr>) => {
    const s = fitToStr(f);
    Save.set('outfit', s);
    ctx.player.avatar.setOutfit(s);
    ctx.net.setOutfit(s);
  };
  const preview = (slot: string, kind: string) => () => {
    const f = fit();
    if (slot === 'glow') f.glow = true; else (f as unknown as Record<string, string>)[slot] = kind;
    const a = new Avatar(f, undefined, Save.get('look', ''));
    a.root.rotation.y = Math.PI;
    a.root.userData.tick = (dt: number) => a.update(dt);
    a.root.userData.dispose = () => a.dispose();
    return a.root;
  };
  const item = (key: string): ShopItemView => {
    const [slot, kind] = key.split('.') as [string, string];
    const f = fit();
    const id = 'cl.' + key;
    const active = slot === 'glow' ? f.glow : (f as unknown as Record<string, string>)[slot] === kind;
    const name = slot === 'glow' ? t('st.glow') : t(('wd.k.' + kind) as Key);
    const icon = ICONS[kind] ?? (slot === 'glow' ? '✨' : '👕');
    return {
      id, icon, name, price: CLOTH_PRICE[key], owned: own(id), active,
      desc: slot === 'glow' ? t('st.glowD') : ACH_PIECES.includes(key) ? t('st.achPiece') : t('st.newPiece'),
      model: preview(slot, kind),
      focus: slot === 'hat' || slot === 'acc' ? { y: slot === 'hat' ? 0.86 : 0.75, zoom: 0.42 } : undefined,
      use: () => { const g = fit(); if (slot === 'glow') g.glow = true; else (g as unknown as Record<string, string>)[slot] = kind; wear(g); },
      useLabel: t('st.wear'),
      unuse: () => { const g = fit(); if (slot === 'glow') g.glow = false; else (g as unknown as Record<string, string>)[slot] = 'none'; if (slot === 'top') g.top = 'tee'; wear(g); },
      unuseLabel: t('st.takeOff'),
    };
  };
  const keys = Object.keys(CLOTH_PRICE);
  return [
    { id: 'hat', label: t('wd.hat'), items: () => keys.filter((k) => k.startsWith('hat.')).map(item) },
    { id: 'acc', label: t('wd.acc'), items: () => keys.filter((k) => k.startsWith('acc.')).map(item) },
    { id: 'spec', label: t('st.special'), items: () => keys.filter((k) => k.startsWith('top.') || k === 'glow').map(item), hint: t('st.wardHint') },
  ];
}

// ---------------------------------------------------------------- pets
function petTabs(ctx: WorldContext, own: (i: string) => boolean): ShopTab[] {
  const S = [t('st.pSpeed'), t('st.pCute'), t('st.pNoise')];
  return [{
    id: 'pets', label: t('sh.pets'), hint: t('st.petHint'),
    items: () => PETS.map((p): ShopItemView => ({
      id: 'pet.' + p, icon: PET_ICON[p],
      name: own('pet.' + p) && ctx.pet.style(p).n.trim() ? `${ctx.pet.style(p).n.trim()} · ${t(('st.pet.' + p) as Key)}` : t(('st.pet.' + p) as Key), desc: t(('st.petD.' + p) as Key),
      price: PET_PRICE[p], owned: own('pet.' + p), active: ctx.pet.get() === p,
      stats: own('pet.' + p) ? undefined : PET_STATS[p].map((v, i) => ({ label: S[i], v })), // bought: the nickname and colours take their place
      extra: own('pet.' + p) ? (redraw) => petStyler(ctx, p, redraw) : undefined,
      modelKey: String(ctx.pet.style(p).c),
      model: () => {
        const m = buildPet(p, ctx.pet.style(p).c);
        let tm = 0;
        m.root.userData.tick = (dt: number) => { tm += dt; animatePet(m, 1.4 + Math.sin(tm * 0.6) * 1.4, tm, tm * 8, 0, 0); };
        return m.root;
      },
      use: () => { ctx.pet.set(p); ctx.sfx('pickup'); },
      useLabel: t('st.petTake'),
      unuse: () => ctx.pet.set(''),
      unuseLabel: t('st.petLeave'),
    })),
  }];
}

/** Nickname field + fur colour chips of an owned pet. */
function petStyler(ctx: WorldContext, p: PetId, redraw: () => void): HTMLElement {
  const box = document.createElement('div');
  box.className = 'shop-pet';
  const name = document.createElement('input');
  name.className = 'ed-input';
  name.placeholder = t('st.petName');
  name.setAttribute('aria-label', t('st.petName'));
  name.maxLength = PET_NAME_MAX;
  name.value = ctx.pet.style(p).n.trim();
  name.autocomplete = 'off';
  name.spellcheck = false;
  // saved on every keystroke, so closing the shop never loses the name; the list is redrawn on Enter
  name.oninput = () => ctx.pet.restyle(p, { n: cleanPetName(name.value) });
  name.onkeydown = (e) => {
    if (e.code === 'Escape') name.blur();
    if (e.key !== 'Enter' || e.isComposing) return;
    ctx.sfx('pickup');
    redraw();
  };
  const sw = document.createElement('div');
  sw.className = 'shop-sw';
  PET_COLORS.forEach((_, i) => {
    const b = document.createElement('button');
    b.style.background = hex(petColor(p, i));
    b.title = i ? t('st.petColor') : t('st.petNatural');
    b.setAttribute('aria-label', b.title);
    b.setAttribute('aria-pressed', String(ctx.pet.style(p).c === i));
    b.onclick = () => { ctx.sfx('ui'); ctx.pet.restyle(p, { c: i }); redraw(); };
    sw.append(b);
  });
  box.append(name, sw);
  return box;
}

// ---------------------------------------------------------------- weapons
function weaponTabs(own: (i: string) => boolean, hooks: StoreHooks): ShopTab[] {
  const L = [t('st.wDmg'), t('st.wRate'), t('st.wRange'), t('st.wAcc'), t('st.wMag')];
  return [{
    id: 'guns', label: t('sh.weapons'), hint: t('st.gunHint'),
    items: () => WEAPON_IDS.map((w, i): ShopItemView => ({
      id: 'w.' + w, icon: WEAPONS[w].icon, name: `${i + 1} · ${t(('wp.' + w) as Key)}`, desc: t(('wp.role.' + w) as Key),
      price: WEAPON_PRICE[w], owned: own('w.' + w),
      stats: weaponBars(WEAPONS[w]).map((v, k) => ({ label: L[k], v })),
      model: () => { const g = buildGun(w).root; g.scale.setScalar(2.2); g.rotation.y = Math.PI / 2; const o = new THREE.Group(); o.add(g); return o; },
      use: () => hooks.equip(w),
      useLabel: t('st.gunTake'),
    })),
  }];
}

// ---------------------------------------------------------------- cars
function carTabs(ctx: WorldContext, own: (i: string) => boolean, hooks: StoreHooks): ShopTab[] {
  const W = ctx.wallet;
  const kinds = [...VKINDS].sort((a, b) => CAR_PRICE[a] - CAR_PRICE[b]);
  const look = (k: VKind) => garage().cars[k] ?? { c: k === 'sport' ? 0x2a9a9a : COLORS[VKINDS.indexOf(k) % COLORS.length], rim: 'steel' as Rim };
  const carModel = (k: VKind) => () => {
    const l = look(k);
    return buildVehicle(k, l.c, l.rim).root;
  };
  const stats = (k: VKind) => {
    const d = VDEFS[k];
    const lv = (p: TunePart) => tuneLevel(own, k, p);
    return [
      { label: t('st.cSpeed'), v: (d.max * TUNE_FX.eng(lv('eng'))) / 42 },
      { label: t('st.cAcc'), v: (d.acc * TUNE_FX.eng(lv('eng'))) / 18 },
      { label: t('st.cGrip'), v: (d.grip * TUNE_FX.hand(lv('hand'))) / 15 },
      { label: t('st.cHp'), v: d.hp / 260 },
      { label: t('st.cSeats'), v: d.seats.filter((s) => !s.pet).length / 9 },
    ];
  };
  const pick = (k: VKind) => { const g = garage(); g.sel = k; g.cars[k] ??= look(k); saveGarage(g); };
  const dealer: ShopTab = {
    id: 'dealer', label: t('st.dealer'), hint: t('st.dealerHint'),
    items: () => kinds.map((k): ShopItemView => ({
      id: 'car.' + k, icon: '🚗', name: t(('st.car.' + k) as Key), desc: t('st.seats', { n: VDEFS[k].seats.filter((s) => !s.pet).length }),
      price: CAR_PRICE[k], owned: own('car.' + k), active: garage().sel === k,
      stats: stats(k), model: carModel(k),
      use: () => { pick(k); hooks.deliver(k); },
      useLabel: t('st.deliver'),
    })),
  };
  const sel = (): VKind | '' => { const g = garage(); return g.sel && own('car.' + g.sel) ? g.sel : ''; };
  let paintPick = -1;
  const tune: ShopTab = {
    id: 'tune', label: t('st.tune'),
    get hint() { const k = sel(); return k ? t('st.tuneFor', { car: t(('st.car.' + k) as Key) }) : t('st.tuneNone'); },
    items: () => {
      const k = sel();
      if (!k) return [];
      const parts = TUNE_PARTS.map((p): ShopItemView => {
        const lv = tuneLevel(own, k, p), next = Math.min(3, lv + 1);
        const id = `tune.${k}.${p}.${next}`;
        return {
          id: 'part.' + p, icon: { eng: '⚙', hand: '🛞', nitro: '🔥' }[p], name: `${t(('st.part.' + p) as Key)} ${'●'.repeat(lv)}${'○'.repeat(3 - lv)}`,
          desc: t(('st.partD.' + p) as Key), price: PRICE[id]?.price ?? 0, owned: lv >= 3, item: id,
          stats: stats(k), model: carModel(k),
        };
      });
      const l = look(k);
      if (paintPick < 0) paintPick = l.c;
      const paint: ShopItemView = {
        id: 'paint', icon: '🎨', name: t('st.paint'), desc: t('st.paintD', { p: fmtTok(PAINT_PRICE) }), price: PAINT_PRICE, owned: false, swatch: hex(l.c),
        model: carModel(k),
        extra: (redraw) => {
          const box = document.createElement('div');
          box.className = 'shop-sw';
          for (const c of [...COLORS, 0xff4fa3, 0x6a3cff, 0x5be3a8, 0xf4f0ea]) {
            const b = document.createElement('button');
            b.style.background = hex(c);
            b.setAttribute('aria-pressed', String(paintPick === c));
            b.onclick = () => { paintPick = c; redraw(); };
            box.append(b);
          }
          return box;
        },
        buy: async () => {
          if (paintPick === l.c) return t('st.paintSame');
          const r = await W.buy('paint');
          if (!r.ok) return t((r.why === 'funds' ? 'sh.e.funds' : 'sh.e.off') as Key);
          const g = garage(); g.cars[k] = { ...look(k), c: paintPick }; saveGarage(g);
          hooks.repaint(k);
          return null;
        },
      };
      const rims = RIMS.map((r): ShopItemView => ({
        id: 'rim.' + r, icon: '⭕', name: t(('st.rim.' + r) as Key), price: PRICE['rim.' + r]?.price ?? 0, owned: own('rim.' + r), active: look(k).rim === r,
        model: () => buildVehicle(k, look(k).c, r).root,
        use: () => { const g = garage(); g.cars[k] = { ...look(k), rim: r }; saveGarage(g); hooks.repaint(k); },
        useLabel: t('st.rimPut'),
      }));
      return [...parts, paint, ...rims];
    },
  };
  return [dealer, tune];
}
