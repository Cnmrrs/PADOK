import { hrefOf, type Route } from '../app/router';
import { addDays, daysBetween, monthOf } from '../core/date';
import * as i18n from '../i18n/i18n';
import { t } from '../i18n/i18n';
import type { MsgKey } from '../i18n/keys';
import type { Provenance, SeasonPack } from '../model/season';
import { daysUntil, nextWeekend, weekendPhase } from '../simulation/queries';
import { h, type Child } from './dom';

export const link = (route: Route, label: Child, cls = 'text-link'): HTMLElement =>
  h('a', { href: hrefOf(route), class: cls }, label);

export const button = (
  label: Child,
  onclick: (e: Event) => void,
  opts: { tone?: 'primary' | 'danger'; small?: boolean; key?: string } = {},
): HTMLButtonElement =>
  h(
    'button',
    {
      type: 'button',
      class: ['btn', opts.tone && `btn-${opts.tone}`, opts.small && 'btn-small'].filter(Boolean).join(' '),
      'data-k': opts.key,
      onclick,
    },
    label,
  );

export const panel = (title: string, body: Child, action?: Child): HTMLElement =>
  h('section', { class: 'panel' }, h('header', { class: 'panel-head' }, h('h2', null, title), action), body);

export const facts = (rows: [string, Child][]): HTMLElement =>
  h('dl', { class: 'facts' }, rows.map(([k, v]) => h('div', null, h('dt', null, k), h('dd', null, v))));

export const provenance = (p: Provenance): HTMLElement =>
  h('span', { class: `prov prov-${p}` }, t(`prov.${p}`));

export const liveryStripe = (primary: string, secondary: string): HTMLElement =>
  h('span', { class: 'livery', 'aria-hidden': 'true', vars: { '--p': primary, '--s': secondary } });

const tiles = (text: string, cls = ''): HTMLElement =>
  h('span', { class: `tiles ${cls}` }, [...text].map((c) => h('span', { class: 'tile' }, c)));

/** Pit duvarından pilota gösterilen pano: sıradaki yarış, kalan gün, yarış numarası. */
export function pitBoard(pack: SeasonPack, date: string): HTMLElement {
  const w = nextWeekend(pack, date);
  if (!w) {
    return h('div', { class: 'pitboard' }, h('div', { class: 'pitboard-row' }, tiles(String(pack.year + 1), 'tiles-lg')), h('p', { class: 'pitboard-foot' }, t('board.seasonOver')));
  }
  const live = weekendPhase(w, date) === 'live';
  const round = t('board.round', { round: w.round, total: pack.weekends.length });
  return h(
    'div',
    { class: 'pitboard', role: 'img', 'aria-label': `${t('board.label', { gp: { text: w.name }, date: { date: w.race } })}. ${live ? t('board.live') : t('board.days', { n: daysUntil(date, w.race) })}. ${round}` },
    h('div', { class: 'pitboard-row' }, tiles(w.code, 'tiles-lg')),
    h(
      'div',
      { class: 'pitboard-row' },
      live
        ? h('span', { class: 'pitboard-text' }, t('board.live'))
        : [tiles(String(daysUntil(date, w.race)), 'tiles-md'), h('span', { class: 'pitboard-text' }, t('board.days', { n: '' }).trim())],
    ),
    h('p', { class: 'pitboard-foot' }, `${i18n.loc(w.name)}, ${i18n.dateShort(w.race)}`, h('span', null, round)),
  );
}

/** Tüm yılı tek çizgide gösterir; her işaret bir yarış hafta sonudur. */
export function seasonStrip(pack: SeasonPack, date: string): HTMLElement {
  const jan1 = `${pack.year}-01-01`;
  const total = daysBetween(jan1, `${pack.year + 1}-01-01`);
  const at = (d: string): string => `${((daysBetween(jan1, d) / total) * 100).toFixed(3)}%`;
  const done = pack.weekends.filter((w) => weekendPhase(w, date) === 'past').length;
  const next = nextWeekend(pack, date);
  return h(
    'div',
    { class: 'strip', role: 'img', 'aria-label': t('strip.label', { year: String(pack.year), done, total: pack.weekends.length }) },
    h(
      'div',
      { class: 'strip-track' },
      h('span', { class: 'strip-progress', vars: { '--w': at(date) } }),
      pack.weekends.map((w) =>
        h('span', {
          class: `strip-tick is-${weekendPhase(w, date)} ${w.sprint ? 'is-sprint' : ''} ${w === next ? 'is-next' : ''}`,
          vars: { '--x': at(addDays(w.start, 1)) },
          title: `${i18n.loc(w.name)}, ${i18n.dateShort(w.race)}`,
        }),
      ),
      h('span', { class: 'strip-now', vars: { '--x': at(date) } }),
    ),
    h(
      'div',
      { class: 'strip-months' },
      Array.from({ length: 12 }, (_, i) =>
        h('span', { class: monthOf(date) === i + 1 ? 'is-current' : '' }, i18n.monthShort(i + 1)),
      ),
    ),
  );
}

export interface ChoiceOption<T extends string> {
  value: T;
  label: string;
  desc?: string;
}

export function choices<T extends string>(
  name: string,
  legend: string,
  options: ChoiceOption<T>[],
  selected: T,
  onChange: (value: T) => void,
): HTMLFieldSetElement {
  return h(
    'fieldset',
    { class: 'choices' },
    h('legend', null, legend),
    options.map((o) =>
      h(
        'label',
        { class: 'choice' },
        h('input', {
          type: 'radio',
          name,
          value: o.value,
          checked: o.value === selected,
          'data-k': `${name}-${o.value}`,
          onchange: () => onChange(o.value),
        }),
        h('span', null, h('strong', null, o.label), o.desc && h('span', { class: 'choice-desc' }, o.desc)),
      ),
    ),
  );
}

let fieldId = 0;

export interface Field {
  el: HTMLElement;
  setError(key: MsgKey | undefined): void;
}

/** Etiket, ipucu ve hata metnini girdiyle erişilebilir biçimde bağlar. */
export function field(label: string, input: HTMLInputElement | HTMLSelectElement, hint?: string, extra?: Child): Field {
  const id = `f${++fieldId}`;
  input.id = id;
  const error = h('span', { class: 'field-error', id: `${id}-e` });
  error.hidden = true;
  const hintEl = hint ? h('span', { class: 'field-hint', id: `${id}-h` }, hint) : null;
  if (hintEl) input.setAttribute('aria-describedby', hintEl.id);
  return {
    el: h('div', { class: 'field' }, h('label', { class: 'field-label', for: id }, label), extra ? h('div', { class: 'field-row' }, extra, input) : input, hintEl, error),
    setError(key) {
      error.hidden = key === undefined;
      error.textContent = key ? t(key) : '';
      input.toggleAttribute('aria-invalid', key !== undefined);
      if (key) input.setAttribute('aria-invalid', 'true');
      const ids = [hintEl?.id, key && error.id].filter(Boolean).join(' ');
      if (ids) input.setAttribute('aria-describedby', ids);
      else input.removeAttribute('aria-describedby');
    },
  };
}
