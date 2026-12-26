import { BRAND } from '../../app/brand';
import { SEASON_2026 } from '../../data/season-2026';
import { CIRCUITS_LICENCE } from '../../data/licences';
import { HISTORY_SOURCE } from '../../data/history';
import { getSeasonPack } from '../../data/seasons';
import { TEAMS_SOURCE } from '../../data/teams-2026';
import { say, t } from '../../i18n/i18n';
import type { MsgKey } from '../../i18n/keys';
import { panel } from '../components';
import { h } from '../dom';

export function aboutScreen(): HTMLElement {
  const sources = new Set<string>([SEASON_2026.calendarSource!, TEAMS_SOURCE, HISTORY_SOURCE]);
  for (const pack of [SEASON_2026, getSeasonPack(2025)]) for (const rule of Object.values(pack.rules)) if ('source' in rule && rule.source) sources.add(rule.source);
  return h(
    'div',
    { class: 'stack narrow' },
    h('div', { class: 'page-head' }, h('h1', null, t('about.title')), h('span', { class: 'muted' }, say(`Sürüm ${BRAND.version}`, `Version ${BRAND.version}`))),
    panel(
      t('about.roadmap'),
      h('ol', { class: 'roadmap' }, BRAND.phases.map((state, i) =>
        h('li', { class: state === 'done' ? 'is-done' : '' }, h('span', null, t(`phase.${i + 1}` as MsgKey)), h('span', { class: 'tag' }, state === 'done' ? t('about.done') : state === 'partial' ? say('Kısmen', 'Partly') : t('about.planned'))))),
    ),
    panel(
      t('about.data'),
      h('div', { class: 'stack-s' }, h('p', null, t('about.dataBody'), ' ', h('a', { href: 'https://creativecommons.org/licenses/by/4.0/', target: '_blank', rel: 'noopener noreferrer', class: 'text-link' }, say('CC BY 4.0 lisansı', 'CC BY 4.0 licence'))), h('ul', { class: 'sources' }, [...sources].map((url) => h('li', null, h('a', { href: url, target: '_blank', rel: 'noopener noreferrer', class: 'text-link' }, new URL(url).hostname + decodeURIComponent(new URL(url).pathname).slice(0, 60)))))),
    ),
    panel(say('Pist çizimleri', 'Circuit outlines'), [h('p', null, say('Pist çizgileri bacinger/f1-circuits projesinden (MIT), eski yerleşimlerin bir bölümü f1db projesinden (CC BY 4.0) alındı ve oyun için sadeleştirildi.', 'Circuit outlines come from bacinger/f1-circuits (MIT); some older layouts come from f1db (CC BY 4.0) and were simplified for the game.')), h('details', null, h('summary', null, say('Lisans metni', 'Licence text')), h('pre', { class: 'licence' }, CIRCUITS_LICENCE))]),
    h('p', { class: 'muted' }, t('about.legal')),
  );
}
