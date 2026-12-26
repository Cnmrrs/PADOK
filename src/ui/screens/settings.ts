import type { AppContext } from '../../app/context';
import { offlineStatus } from '../../app/offline';
import { AUTOSAVE_MODES, THEMES } from '../../app/settings';
import { LANGUAGES, t, type Language } from '../../i18n/i18n';
import { choices } from '../components';
import { h } from '../dom';

export async function settingsScreen(app: AppContext): Promise<HTMLElement> {
  const { settings } = app;
  const offline = await offlineStatus();
  return h(
    'div',
    { class: 'stack narrow' },
    h('h1', null, t('settings.title')),
    choices('language', t('settings.language'), (Object.keys(LANGUAGES) as Language[]).map((value) => ({ value, label: LANGUAGES[value] })), settings.language, (language) => app.updateSettings({ language })),
    choices('theme', t('settings.theme'), THEMES.map((value) => ({ value, label: t(`settings.theme.${value}`) })), settings.theme, (theme) => app.updateSettings({ theme })),
    choices('autosave', t('settings.autosave'), AUTOSAVE_MODES.map((value) => ({ value, label: t(`settings.autosave.${value}`) })), settings.autosave, (autosave) => app.updateSettings({ autosave })),
    settings.autosave === 'off' && h('p', { class: 'notice' }, t('settings.autosaveOff')),
    h('section', null, h('h2', null, t('settings.offline')), h('p', null, t(`settings.offline.${offline}`))),
  );
}
