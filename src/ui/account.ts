/** Account panel: Steam / Google buttons, email sign-in and sign-up, password reset, profile. */
import { Audio } from '@/engine/Audio';
import { Account, AccountError } from '@/net/Account';
import { t, type Key } from '@/i18n';
import { btn, h } from './Menu';

const ICON_STEAM = '<svg viewBox="0 0 32 32" width="20" height="20" aria-hidden="true"><circle cx="16" cy="16" r="15" fill="#1b2838"/><circle cx="20.5" cy="12.5" r="4.6" fill="none" stroke="#c7d5e0" stroke-width="2"/><circle cx="20.5" cy="12.5" r="2" fill="#c7d5e0"/><circle cx="11" cy="21" r="3.2" fill="none" stroke="#c7d5e0" stroke-width="2"/><path d="M2.5 17.5l8.5 3.5M13.5 19l4-3.5" stroke="#c7d5e0" stroke-width="2" stroke-linecap="round"/></svg>';
const ICON_GOOGLE = '<svg viewBox="0 0 48 48" width="20" height="20" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.9 1.2 8 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.9 1.2 8 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>';

type Mode = 'in' | 'up' | 'sent' | 'forgot' | 'recovery';

function errText(e: unknown): string {
  if (e instanceof AccountError && e.code) return t(`acc.e.${e.code}` as Key);
  return (e as Error)?.message || t('acc.e.net');
}

/**
 * Builds the panel. `redraw` re-renders it (after sign-in / sign-out), `back` leaves it.
 * Returns the panel element; the caller puts it on screen.
 */
export function accountPanel(redraw: () => void, back: () => void, mode0: Mode = 'in', email0 = ''): HTMLElement {
  const u = Account.user;
  const mode: Mode = Account.recovery && u ? 'recovery' : mode0;
  const msg = h('p', { class: 'hint acc-msg' });
  const say = (text: string, bad = false) => { msg.textContent = text; msg.classList.toggle('bad', bad); };
  if (Account.redirectError) { say(t('acc.e.redirect') + ' ' + (Account.redirectError === 'net' ? t('acc.e.net') : Account.redirectError), true); Account.redirectError = ''; }
  if (Account.justConfirmed && u) { say(t('acc.confirmed')); Account.justConfirmed = false; }

  /** Runs an async action with the buttons locked and the error shown under the form. */
  const busy = (root: HTMLElement, fn: () => Promise<void>, ok?: () => void) => {
    const btns = root.querySelectorAll('button');
    btns.forEach((b) => (b.disabled = true));
    say(t('acc.wait'));
    fn().then(() => { say(''); ok?.(); }, (e) => { say(errText(e), true); Audio.sfx('bad'); })
      .finally(() => btns.forEach((b) => (b.disabled = false)));
  };

  const panel = h('div', { class: 'panel acc' }, h('h2', {}, t('acc.title')));

  if (u && mode === 'recovery') {
    const pw = h('input', { class: 'field', type: 'password', placeholder: t('acc.newPass'), autocomplete: 'new-password' });
    const form = h('form', { class: 'acc-form' }, pw, btn('acc.savePass', () => {}, 'primary'));
    form.onsubmit = (e) => { e.preventDefault(); busy(form, () => Account.setPassword(pw.value), () => { say(t('acc.passSaved')); setTimeout(redraw, 900); }); };
    panel.append(h('p', { class: 'hint' }, t('acc.recoveryHint')), form, msg);
    setTimeout(() => pw.focus(), 0);
  } else if (u) {
    const prov = { steam: 'Steam', google: 'Google', email: u.email }[u.provider];
    const who = h('div', { class: 'acc-who' });
    if (u.avatar) who.append(h('img', { src: u.avatar, alt: '', referrerPolicy: 'no-referrer' }));
    else who.append(h('span', { class: 'acc-ava' }, u.name.slice(0, 1).toUpperCase()));
    who.append(h('div', {}, h('b', {}, u.name), h('small', {}, prov)));
    const nick = h('input', { class: 'field', value: u.name, maxLength: 16 });
    const rename = h('form', { class: 'row' }, h('label', {}, t('mp.nick')), nick, btn('acc.saveNick', () => {}, 'small'));
    rename.onsubmit = (e) => { e.preventDefault(); busy(rename, () => Account.setName(nick.value), () => { say(t('acc.nickSaved')); setTimeout(redraw, 700); }); };
    panel.append(who, rename, h('p', { class: 'hint' }, t('acc.inHint')), msg,
      h('div', { class: 'row' }, btn('menu.back', back, 'ghost small'), btn('acc.out', () => busy(panel, () => Account.signOut(), redraw), 'ghost small')));
    return panel;
  } else if (mode === 'sent') {
    panel.append(h('p', {}, t('acc.sent', { email: email0 })), h('p', { class: 'hint' }, t('acc.sentHint')), msg,
      h('div', { class: 'row' },
        btn('acc.resend', () => busy(panel, () => Account.resendConfirm(email0), () => say(t('acc.resent'))), 'small'),
        btn('acc.toIn', () => accountSwap(redraw, back, 'in', email0, panel), 'ghost small')));
  } else {
    // providers
    const prov = (id: 'steam' | 'google', icon: string, key: Key) => {
      const b = h('button', { class: 'btn acc-prov', type: 'button' });
      b.innerHTML = icon;
      b.append(h('span', {}, t(key)));
      b.onclick = () => { Audio.unlock(); Audio.sfx('ui'); busy(panel, () => Account.signIn(id)); };
      return b;
    };
    if (mode !== 'forgot') {
      panel.append(h('p', { class: 'hint' }, t('acc.why')),
        h('div', { class: 'acc-provs' }, prov('steam', ICON_STEAM, 'acc.steam'), prov('google', ICON_GOOGLE, 'acc.google')),
        h('div', { class: 'acc-or' }, h('span', {}, t('acc.or'))));
      const tabs = h('div', { class: 'seg tabs' });
      for (const [id, key] of [['in', 'acc.tabIn'], ['up', 'acc.tabUp']] as const) {
        const b = h('button', { type: 'button', textContent: t(key), onclick: () => { Audio.sfx('ui'); accountSwap(redraw, back, id, email.value, panel); } });
        b.setAttribute('aria-pressed', String(id === mode));
        tabs.append(b);
      }
      panel.append(tabs);
    } else panel.append(h('p', { class: 'hint' }, t('acc.forgotHint')));

    const email = h('input', { class: 'field', type: 'email', placeholder: 'email', value: email0, autocomplete: 'email', required: true });
    const pass = h('input', { class: 'field', type: 'password', placeholder: t('acc.pass'), autocomplete: mode === 'up' ? 'new-password' : 'current-password', required: true, minLength: 6 });
    const nick = h('input', { class: 'field', placeholder: t('mp.nick'), maxLength: 16 });
    const form = h('form', { class: 'acc-form' }, email);
    if (mode === 'up') form.append(nick);
    if (mode !== 'forgot') form.append(pass);
    form.append(btn(mode === 'up' ? 'acc.signUp' : mode === 'forgot' ? 'acc.sendReset' : 'acc.signIn', () => {}, 'primary'));
    form.onsubmit = (e) => {
      e.preventDefault();
      const em = email.value.trim();
      if (mode === 'in') busy(form, () => Account.signInEmail(em, pass.value), redraw);
      else if (mode === 'up') busy(form, () => Account.signUpEmail(em, pass.value, nick.value), () => accountSwap(redraw, back, 'sent', em, panel));
      else busy(form, () => Account.resetPassword(em), () => say(t('acc.resetSent', { email: em })));
    };
    panel.append(form, msg);
    const links = h('div', { class: 'row' }, btn('menu.back', back, 'ghost small'));
    if (mode === 'in') links.append(btn('acc.forgot', () => accountSwap(redraw, back, 'forgot', email.value, panel), 'ghost small'));
    if (mode === 'forgot') links.append(btn('acc.toIn', () => accountSwap(redraw, back, 'in', email.value, panel), 'ghost small'));
    panel.append(links, h('p', { class: 'hint acc-guest' }, t('acc.guest')));
  }
  return panel;
}

/** Replaces the current panel in place with another mode (keeps the typed email). */
function accountSwap(redraw: () => void, back: () => void, mode: Mode, email: string, old: HTMLElement): void {
  old.replaceWith(accountPanel(redraw, back, mode, email));
}
