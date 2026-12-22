/** Nickname field of a pet (pet shop and character screen). `set` runs on every keystroke, `enter` on Enter. */
import { PET_NAME_MAX, cleanPetName } from '@/game/pet';
import { t } from '@/i18n';

export function petNameInput(value: string, set: (n: string) => void, enter?: () => void): HTMLInputElement {
  const e = document.createElement('input');
  e.className = 'ed-input';
  e.placeholder = t('st.petName');
  e.setAttribute('aria-label', t('st.petName'));
  e.maxLength = PET_NAME_MAX;
  e.value = value.trim();
  e.autocomplete = 'off';
  e.spellcheck = false;
  e.oninput = () => set(cleanPetName(e.value));
  e.onkeydown = (k) => {
    if (k.code === 'Escape') e.blur();
    if (k.key !== 'Enter' || k.isComposing) return;
    e.blur();
    enter?.();
  };
  return e;
}
