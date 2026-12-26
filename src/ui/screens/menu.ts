import { BRAND } from '../../app/brand';
import type { AppContext } from '../../app/context';
import { go } from '../../app/router';
import { yearOf } from '../../core/date';
import { getSeasonPack } from '../../data/seasons';
import { summarize, type SaveMeta } from '../../database/save-repository';
import * as i18n from '../../i18n/i18n';
import { say, t } from '../../i18n/i18n';
import { button, link, liveryStripe, pitBoard, seasonStrip } from '../components';
import { h } from '../dom';

export async function menuScreen(app: AppContext): Promise<HTMLElement> {
  const open = app.session.state;
  let latest: SaveMeta | null = null;
  if (!open) {
    try {
      latest = (await app.repo.list())[0] ?? null;
    } catch (error) {
      app.showError(error);
    }
  }
  const summary = open ? summarize(open) : latest?.summary;
  const date = summary?.date ?? '2026-01-01';
  // Açık kariyerin kendi takvimi kullanılır; kayıt için dosyayı açmadan yılın paketi yeter.
  const pack = open?.seasons[yearOf(date)] ?? getSeasonPack(yearOf(date));

  const resume = async (): Promise<void> => {
    if (open || (latest && (await app.openSave(latest)))) go('career/hq');
  };

  return h(
    'div',
    { class: 'menu' },
    h(
      'main',
      { id: 'main', class: 'menu-main', tabindex: -1 },
      h('h1', { class: 'wordmark' }, BRAND.name),
      h('p', { class: 'tagline' }, t('menu.tagline')),
      h(
        'nav',
        { class: 'menu-nav', 'aria-label': t('menu.nav') },
        summary && button(t('menu.continue'), () => void resume(), { key: 'continue' }),
        link('new', t('menu.new'), 'btn'),
        link('scenarios', say('Senaryolar', 'Scenarios'), 'btn'),
        link('saves', t('menu.saves'), 'btn'),
        link('settings', t('menu.settings'), 'btn'),
        link('about', t('menu.about'), 'btn'),
      ),
    ),
    h(
      'aside',
      { class: 'menu-side' },
      pitBoard(pack, date),
      summary
        ? h(
            'div',
            { class: 'menu-career' },
            liveryStripe(summary.primaryColor, summary.secondaryColor),
            h('p', { class: 'menu-career-name' }, summary.teamName),
            h('p', null, `${summary.playerName}, ${t(`mode.${summary.mode}`)}`),
            h('p', null, `${i18n.date(summary.date)}, ${t('shell.cash').toLocaleLowerCase(i18n.getLanguage())} ${i18n.money(summary.cash)}`),
            latest && h('p', { class: 'muted' }, t('menu.lastSaved', { when: i18n.timestamp(latest.savedAt) })),
          )
        : h('p', { class: 'menu-career muted' }, t('menu.noCareer')),
    ),
    h('footer', { class: 'menu-strip' }, seasonStrip(pack, date)),
  );
}
