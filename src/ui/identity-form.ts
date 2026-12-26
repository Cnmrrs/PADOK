import { COUNTRY_CODES } from '../data/countries';
import * as i18n from '../i18n/i18n';
import { t } from '../i18n/i18n';
import { HEX_COLOR, HQ_MAX, TEAM_NAME_MAX, type IdentityErrors, type TeamIdentity } from '../model/team';
import { field, type Field } from './components';
import { h } from './dom';

export interface IdentityForm {
  el: HTMLElement;
  read(): TeamIdentity;
  showErrors(errors: IdentityErrors): void;
}

function colorField(label: string, initial: string, onInput: () => void): { field: Field; read(): string } {
  const swatch = h('input', { type: 'color', value: initial, 'aria-label': label, class: 'swatch' });
  const hex = h('input', { type: 'text', value: initial, maxlength: 7, spellcheck: 'false', autocomplete: 'off', class: 'hex', 'aria-label': t('new.hex', { label }) });
  swatch.addEventListener('input', () => {
    hex.value = swatch.value;
    onInput();
  });
  hex.addEventListener('input', () => {
    if (/^[0-9a-f]{6}$/i.test(hex.value)) hex.value = `#${hex.value}`;
    if (HEX_COLOR.test(hex.value)) swatch.value = hex.value.toLowerCase();
    onInput();
  });
  return { field: field(label, hex, undefined, swatch), read: () => hex.value };
}

/** Yeni kariyer ve Takım kimliği ekranlarının ortak formu. */
export function identityForm(initial: TeamIdentity, onInput: () => void): IdentityForm {
  const text = (value: string, max: number) =>
    h('input', { type: 'text', value, maxlength: max, autocomplete: 'off', oninput: onInput });
  const name = text(initial.name, TEAM_NAME_MAX);
  const code = text(initial.code, 3);
  code.classList.add('code-input');
  const hq = text(initial.headquarters, HQ_MAX);
  const nationality = h(
    'select',
    { onchange: onInput },
    COUNTRY_CODES.map((c) => ({ c, label: i18n.country(c) }))
      .sort((a, b) => i18n.compare(a.label, b.label))
      .map(({ c, label }) => h('option', { value: c, selected: c === initial.nationality }, label)),
  );
  const primary = colorField(t('new.primary'), initial.primaryColor, onInput);
  const secondary = colorField(t('new.secondary'), initial.secondaryColor, onInput);

  const fields: Record<keyof TeamIdentity, Field> = {
    name: field(t('new.teamName'), name),
    code: field(t('new.teamCode'), code, t('new.teamCodeHint')),
    nationality: field(t('new.nationality'), nationality),
    headquarters: field(t('new.hq'), hq),
    primaryColor: primary.field,
    secondaryColor: secondary.field,
  };

  return {
    el: h('div', { class: 'form-grid' }, Object.values(fields).map((f) => f.el)),
    read: () => ({
      name: name.value,
      code: code.value,
      nationality: nationality.value,
      headquarters: hq.value,
      primaryColor: primary.read(),
      secondaryColor: secondary.read(),
    }),
    showErrors(errors) {
      for (const key of Object.keys(fields) as (keyof TeamIdentity)[]) fields[key].setError(errors[key]);
    },
  };
}
