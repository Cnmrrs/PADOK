import type { AppContext } from '../../app/context';
import { go } from '../../app/router';
import { SaveError } from '../../database/errors';
import { MAX_BACKUP_BYTES, SAVE_NAME_MAX, type SaveMeta } from '../../database/save-repository';
import * as i18n from '../../i18n/i18n';
import { t } from '../../i18n/i18n';
import { playerTeam } from '../../simulation/queries';
import { button, liveryStripe } from '../components';
import { askName, openDialog, toast } from '../dialog';
import { h } from '../dom';

const titleOf = (m: SaveMeta): string => m.name || t(`saves.kind.${m.kind}`);

export async function savesScreen(app: AppContext): Promise<HTMLElement> {
  const root = h('div', { class: 'stack' });

  /** Kayıt işlemini çalıştırır, sonucu bildirir ve listeyi yeniler. */
  const act = async (work: () => Promise<unknown>, done: string): Promise<void> => {
    try {
      if ((await work()) === null) return;
      toast(done);
    } catch (error) {
      app.showError(error);
    }
    await refresh();
  };

  const createManual = (): Promise<void> =>
    act(async () => {
      const state = app.session.state!;
      const suggestion = `${playerTeam(state).name}, ${i18n.date(state.date)}`.slice(0, SAVE_NAME_MAX);
      const name = await askName(t('saves.newManual'), t('saves.nameLabel'), suggestion, SAVE_NAME_MAX);
      return name === null ? null : app.session.saveManual(name);
    }, t('saves.created'));

  const importFile = async (file: File): Promise<void> => {
    await act(async () => {
      if (file.size > MAX_BACKUP_BYTES) throw new SaveError('fileTooLarge');
      return app.repo.importBackup(await file.text());
    }, t('saves.imported'));
  };

  const exportSave = (m: SaveMeta): Promise<void> =>
    act(async () => {
      const { fileName, text } = await app.repo.exportBackup(m.id);
      const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
      h('a', { href: url, download: fileName }).click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      return undefined;
    }, t('saves.exported'));

  const confirmAction = async (title: string, body: string, label: string): Promise<boolean> =>
    (await openDialog({ title, body, actions: [{ id: 'yes', label, tone: 'danger' }] })) === 'yes';

  const row = (m: SaveMeta): HTMLElement => {
    const health = h('p', { class: 'save-health' });
    health.hidden = true;
    void app.repo.health(m.id).then((state) => {
      if (state === 'ok') return;
      health.hidden = false;
      health.textContent = t(`saves.health.${state}`);
    });
    const s = m.summary;
    return h(
      'li',
      { class: 'save' },
      liveryStripe(s.primaryColor, s.secondaryColor),
      h(
        'div',
        { class: 'save-info' },
        h('h3', null, titleOf(m)),
        h('p', null, `${i18n.date(s.date)}, ${t('shell.cash').toLocaleLowerCase(i18n.getLanguage())} ${i18n.money(s.cash)}`),
        h('p', { class: 'muted' }, t('saves.savedAt', { when: i18n.timestamp(m.savedAt) })),
        health,
      ),
      h(
        'div',
        { class: 'actions' },
        button(t('saves.load'), async () => {
          if ((await app.confirmLeave()) && (await app.openSave(m))) go('career/hq');
        }, { tone: 'primary', small: true }),
        m.kind === 'manual' && app.session.state &&
          button(t('saves.overwrite'), async () => {
            if (await confirmAction(t('saves.overwriteTitle'), t('saves.overwriteBody', { name: titleOf(m) }), t('saves.overwrite'))) {
              await act(() => app.session.saveManual(m.name, m.id), t('saves.created'));
            }
          }, { small: true }),
        m.kind === 'manual' &&
          button(t('saves.rename'), () =>
            act(async () => {
              const name = await askName(t('saves.rename'), t('saves.nameLabel'), m.name, SAVE_NAME_MAX);
              return name === null ? null : app.repo.rename(m.id, name);
            }, t('saves.renamed')), { small: true }),
        button(t('saves.export'), () => exportSave(m), { small: true }),
        button(t('common.delete'), async () => {
          if (await confirmAction(t('saves.deleteTitle'), t('saves.deleteBody', { name: titleOf(m) }), t('common.delete'))) {
            await act(() => app.repo.delete(m.id), t('saves.deleted'));
          }
        }, { small: true, tone: 'danger' }),
      ),
    );
  };

  const refresh = async (): Promise<void> => {
    let saves: SaveMeta[] = [];
    try {
      saves = await app.repo.list();
    } catch (error) {
      app.showError(error);
    }
    const careers = Map.groupBy(saves, (m) => m.careerId);
    const picker = h('input', {
      type: 'file',
      accept: '.json,application/json',
      hidden: true,
      onchange: () => {
        const file = picker.files?.[0];
        if (file) void importFile(file);
      },
    });
    const estimate = await navigator.storage?.estimate?.().catch(() => null);
    const persisted = await navigator.storage?.persisted?.().catch(() => false);

    root.replaceChildren(
      h(
        'div',
        { class: 'page-head' },
        h('h1', null, t('saves.title')),
        h(
          'div',
          { class: 'actions' },
          app.session.state && button(t('saves.newManual'), createManual, { tone: 'primary' }),
          button(t('saves.import'), () => picker.click()),
          picker,
        ),
      ),
      saves.length === 0
        ? h('p', { class: 'panel' }, t('saves.empty'))
        : h('div', { class: 'stack' }, [...careers.values()].map((list) => {
            const s = list[0]!.summary;
            return h(
              'section',
              { class: 'panel' },
              h(
                'header',
                { class: 'panel-head' },
                h('h2', null, s.teamName),
                h('span', { class: 'muted' }, `${s.playerName}, ${t(`mode.${s.mode}`)}`),
                list[0]!.careerId === app.session.state?.careerId && h('span', { class: 'tag' }, t('saves.active')),
              ),
              h('ul', { class: 'save-list' }, list.map(row)),
            );
          })),
      h(
        'p',
        { class: 'muted' },
        t('saves.where'),
        persisted ? ` ${t('saves.persisted')}` : '',
        estimate?.usage !== undefined ? ` ${t('saves.storage', { used: i18n.fileSize(estimate.usage) })}` : '',
      ),
    );
  };

  await refresh();
  return root;
}
