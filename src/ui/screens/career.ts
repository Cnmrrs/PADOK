import type { AppContext } from '../../app/context';
import { go } from '../../app/router';
import { yearOf } from '../../core/date';
import * as i18n from '../../i18n/i18n';
import { say, t } from '../../i18n/i18n';
import type { MsgKey } from '../../i18n/keys';
import type { GameState, InboxItem } from '../../model/game-state';
import type { Sourced } from '../../model/season';
import { normalizeIdentity, validateIdentity } from '../../model/team';
import { DRIVER_SKILLS, type DriverSkill } from '../../model/world';
import { averageRating, teamRating } from '../../race/performance';
import { boardConfidence } from '../../simulation/board';
import { annualForecast } from '../../simulation/finance';
import { pendingDecisions } from '../../simulation/notify';
import { overall, raceDrivers } from '../../simulation/people';
import { currentSeason, daysUntil, nextWeekend, playerFinance, playerTeam, weekendPhase } from '../../simulation/queries';
import { teamStandings } from '../../simulation/standings';
import { button, facts, field, link, panel, pitBoard, provenance } from '../components';
import { toast } from '../dialog';
import { costCap } from '../../simulation/finance';
import { eraNotes, eraOfPack } from '../era';
import { h, type Child } from '../dom';
import { identityForm } from '../identity-form';
import { scenarioPanel } from './scenarios';
import { rulesEditor } from '../rules-editor';
import { getSeasonPack } from '../../data/seasons';
import type { CustomRules } from '../../model/rules';
import { openTestDay } from '../../simulation/testing';
import { act, labelled, meter, moraleWord, personLink, readNumber, select, table, teamName } from '../parts';

const newestFirst = (inbox: InboxItem[]): InboxItem[] => inbox.toReversed();

const mailRow = (item: InboxItem, onclick: () => void, selected = false): HTMLElement =>
  h(
    'li',
    null,
    h(
      'button',
      { type: 'button', class: `mail ${item.read ? '' : 'is-unread'}`, 'aria-current': selected ? 'true' : undefined, 'data-k': `mail-${item.id}`, onclick },
      h('span', { class: 'mail-subject' }, i18n.tm(item.subject), !item.read && h('span', { class: 'sr' }, ` (${t('inbox.unread')})`)),
      h('span', { class: 'mail-meta' }, `${t(`topic.${item.topic}`)}, ${i18n.dateShort(item.date)}`),
    ),
  );

let selectedMail: string | null = null;

export function hqScreen(_app: AppContext, s: GameState): HTMLElement {
  const pack = currentSeason(s);
  const upcoming = pack.weekends.filter((w) => weekendPhase(w, s.date) !== 'past').slice(0, 5);
  const finance = playerFinance(s);
  const net = annualForecast(s, s.playerTeamId).net;
  const decisions = pendingDecisions(s.inbox, s.date);
  const live = s.weekend && s.weekend.stage !== 'done';
  const open = (id: string) => () => { selectedMail = id; go('career/inbox'); };
  const standings = teamStandings(s, yearOf(s.date));
  const me = standings.findIndex((r) => r.id === s.playerTeamId);
  const around = standings.slice(Math.max(0, Math.min(me - 2, standings.length - 5)), Math.max(5, me + 3));
  const team = playerTeam(s);
  const ready = team.projects.filter((p) => p.result).length;
  return h('div', { class: 'stack' },
    h('h1', { class: 'sr' }, t('nav.hq')),
    live && h('div', { class: 'notice row' }, h('span', null, say('Yarış hafta sonu sürüyor. Oynamazsan ekip yarıştan sonra kendisi tamamlar.', 'A race weekend is on. If you skip it, the crew completes it for you.')), link('career/weekend', say('Hafta sonuna git', 'Go to the weekend'), 'btn btn-small')),
    openTestDay(s) !== null && h('div', { class: 'notice row' }, h('span', null, say(`Sezon öncesi test, ${openTestDay(s)! + 1}. gün. Program seçmezsen mühendisler kendi planını koşar.`, `Pre-season testing, day ${openTestDay(s)! + 1}. If you pick no programme, the engineers run their own plan.`)), link('career/testing', say('Test programına git', 'Go to the test programme'))),
    s.press?.status === 'open' && h('div', { class: 'notice row' }, h('span', null, say('Basın toplantısı yarım kaldı. Gazeteciler hâlâ salonda.', 'The press conference is unfinished. The reporters are still in the room.')), link('career/press', say('Toplantıya dön', 'Back to the conference'))),
    decisions.length > 0 && panel(say('Karar bekleyenler', 'Waiting for your decision'), h('ul', { class: 'mail-list' }, decisions.map((m) => mailRow(m, open(m.id))))),
    h('div', { class: 'hq' },
      h('div', { class: 'stack' }, pitBoard(pack, s.date), scenarioPanel(s),
        panel(t('hq.money'), facts([[t('finance.cash'), i18n.money(finance.cash)], [say('Yıllık beklenen fark', 'Expected annual balance'), h('span', { class: net < 0 ? 'is-out' : '' }, i18n.money(net))], ...(s.board ? [[say('Kurul güveni', 'Board confidence'), `%${boardConfidence(s)}`] as [string, Child]] : [])]), link('career/finance', t('finance.ledger'))),
        panel(say('Garaj', 'Garage'), [h('ul', { class: 'plain' }, raceDrivers(s, s.playerTeamId).map(({ person: p }) => h('li', null, personLink(p), h('span', { class: 'cell-note' }, `${say('Seviye', 'Skill')} ${overall(p)}, ${say('moral', 'morale')}: ${moraleWord(p.morale).toLocaleLowerCase(i18n.getLanguage())}`)))),
          h('p', null, say(`Süren proje: ${team.projects.length - ready}`, `Active projects: ${team.projects.length - ready}`), ready > 0 && h('strong', null, say(`, takılmayı bekleyen: ${ready}`, `, ready to fit: ${ready}`)))], link('career/car', t('nav.car')))),
      h('div', { class: 'stack' },
        panel(t('hq.latest'), h('ul', { class: 'mail-list' }, newestFirst(s.inbox).slice(0, 5).map((m) => mailRow(m, open(m.id)))), link('career/inbox', t('hq.allMail'))),
        panel(t('nav.standings'), h('ul', { class: 'race-list' }, around.map((r) => h('li', { class: r.id === s.playerTeamId ? 'is-mine' : '' }, h('span', { class: 'code' }, `${r.position}.`), teamName(s, r.id), h('span', { class: 'num' }, r.points)))), link('career/standings', say('Tüm tablo', 'Full table'))),
        panel(t('hq.upcoming'), upcoming.length === 0 ? h('p', null, t('board.seasonOver')) : h('ul', { class: 'race-list' }, upcoming.map((w) => h('li', null, h('span', { class: 'code' }, w.code), h('span', null, i18n.loc(w.name)), h('span', { class: 'muted num' }, i18n.dateShort(w.race))))), link('career/calendar', t('hq.fullCalendar'))))));
}

function decision(app: AppContext, s: GameState, m: InboxItem): Child {
  const e = m.event;
  if (!e) return null;
  const chosen = e.choices.find((c) => c.id === e.chosen);
  if (chosen) return h('p', { class: 'muted' }, say('Kararın: ', 'Your decision: '), h('strong', null, i18n.tm(chosen.label)));
  if (e.chosen || (e.expires && e.expires < s.date)) return h('p', { class: 'muted' }, say('Bu konu kapandı.', 'This matter is closed.'));
  return [h('div', { class: 'actions' }, e.choices.map((c) => button(i18n.tm(c.label), () => { if (act(app, 'inbox/choose', { id: m.id, choice: c.id }) && e.kind === 'press' && c.id === 'attend') go('career/press'); }, { key: `c-${c.id}` }))), e.expires && h('p', { class: 'muted' }, say(`Son gün: ${i18n.date(e.expires)}`, `Decide by ${i18n.date(e.expires)}`))];
}

export function inboxScreen(app: AppContext, s: GameState): HTMLElement {
  const items = newestFirst(s.inbox);
  const current = items.find((i) => i.id === selectedMail);
  if (current && !current.read) {
    // Çizim bittikten sonra okundu say; komut ekranı yeniden çizdirir.
    queueMicrotask(() => app.session.dispatch('inbox/markRead', { id: current.id }));
  }
  return h(
    'div',
    { class: 'stack' },
    h('div', { class: 'page-head' }, h('h1', null, t('inbox.title')), s.inbox.some((i) => !i.read) && button(t('inbox.markAll'), () => app.session.dispatch('inbox/markRead', { all: true }), { small: true })),
    h(
      'div',
      { class: 'inbox' },
      h('ul', { class: 'mail-list panel', 'aria-label': t('inbox.list') }, items.map((m) => mailRow(m, () => {
        selectedMail = m.id;
        // Okunmuş iletide komut gerekmez, yalnızca seçim değişir.
        if (m.read) app.session.onStateChange();
        else app.session.dispatch('inbox/markRead', { id: m.id });
      }, m === current))),
      h(
        'article',
        { class: 'panel mail-body', 'aria-live': 'polite' },
        current
          ? [h('p', { class: 'muted' }, `${t(`topic.${current.topic}`)}, ${i18n.date(current.date)}`), h('h2', null, i18n.tm(current.subject)), h('p', null, i18n.tm(current.body)), decision(app, s, current)]
          : h('p', { class: 'muted' }, t('inbox.pick')),
      ),
    ),
  );
}

export function calendarScreen(_app: AppContext, s: GameState): HTMLElement {
  const pack = currentSeason(s);
  const next = nextWeekend(pack, s.date);
  return h(
    'div',
    { class: 'stack' },
    h('div', { class: 'page-head' }, h('h1', null, t('calendar.title', { year: String(pack.year) }), pack.title && h('span', { class: 'cell-note' }, pack.title)), provenance(pack.provenance)),
    pack.derivedFrom !== undefined && h('p', { class: 'notice' }, t('calendar.estimated', { year: String(pack.year), from: String(pack.derivedFrom) })),
    table(
      [[t('calendar.round'), 'num'], [t('calendar.race')], [t('calendar.circuit')], [t('calendar.dates')], [t('calendar.status')]],
      pack.weekends.map((w) => {
        const phase = weekendPhase(w, s.date);
        return h(
          'tr',
          { class: `is-${phase} ${w === next ? 'is-next' : ''}` },
          h('td', { class: 'num' }, w.round),
          h('td', null, h('strong', null, i18n.loc(w.name)), w.sprint && h('span', { class: 'tag' }, t('calendar.sprint')), w.note && h('span', { class: 'cell-note' }, i18n.loc(w.note))),
          h('td', null, w.circuit, h('span', { class: 'cell-note' }, [...new Set([i18n.loc(w.place), i18n.country(w.country)])].join(', '))),
          h('td', { class: 'nowrap' }, i18n.dateRange(w.start, w.race)),
          h('td', { class: 'nowrap' }, phase === 'past' ? t('calendar.past') : phase === 'live' ? t('calendar.live') : t('calendar.in', { n: daysUntil(s.date, w.start) })),
        );
      }),
    ),
  );
}

export function teamScreen(app: AppContext, s: GameState): HTMLElement {
  const { name, code, nationality, headquarters, primaryColor, secondaryColor } = playerTeam(s);
  const form = identityForm({ name, code, nationality, headquarters, primaryColor, secondaryColor }, () => {});
  return h(
    'div',
    { class: 'stack narrow' },
    h('div', { class: 'page-head' }, h('h1', null, t('team.title')), link('career/design', t('nav.design'))),
    h(
      'form',
      {
        class: 'stack',
        novalidate: true,
        onsubmit: (e: Event) => {
          e.preventDefault();
          const errors = validateIdentity(normalizeIdentity(form.read()));
          form.showErrors(errors);
          if (Object.keys(errors).length > 0) {
            form.el.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
            return;
          }
          const result = app.session.dispatch('team/updateIdentity', form.read());
          toast(result.ok ? t('team.saved') : i18n.tm(result.reason), result.ok ? {} : { tone: 'error' });
        },
      },
      form.el,
      h('p', { class: 'muted' }, t('team.note')),
      h('div', { class: 'actions' }, h('button', { type: 'submit', class: 'btn btn-primary', 'data-k': 'team-save' }, t('common.save'))),
    ),
  );
}

export function rulesScreen(app: AppContext, s: GameState): HTMLElement {
  const pack = currentSeason(s);
  const r = pack.rules;
  const era = eraOfPack(pack);
  const notes = eraNotes(pack);
  const yesNo = (v: boolean) => t(v ? 'rules.yes' : 'rules.no');
  const points = (list: number[]) => h('ol', { class: 'points' }, list.map((p, i) => h('li', null, h('span', { class: 'points-pos' }, i + 1), p)));
  const row = <T>(label: MsgKey, rule: Sourced<T>, show: (v: T) => Child, extra?: string): HTMLElement =>
    h(
      'li',
      { class: 'rule' },
      h('h2', null, t(label)),
      h('div', { class: 'rule-value' }, show(rule.value)),
      h('p', { class: 'rule-source' }, provenance(rule.provenance), rule.source && h('a', { href: /^https:\/\//.test(rule.source) ? rule.source : '#', target: '_blank', rel: 'noopener noreferrer', class: 'text-link' }, t('common.source')), rule.note && h('span', { class: 'muted' }, i18n.loc(rule.note)), extra && h('span', { class: 'muted' }, extra)),
    );
  return h(
    'div',
    { class: 'stack' },
    h('h1', null, t('rules.title', { year: String(pack.year) }), pack.title && h('span', { class: 'cell-note' }, pack.title)),
    h('p', { class: 'muted' }, t('rules.intro')),
    h(
      'ul',
      { class: 'rules panel' },
      row('rules.racePoints', r.racePoints, points),
      row('rules.sprintPoints', r.sprintPoints, (v) => (v.length ? points(v) : say('Sprint yok', 'No sprints'))),
      row('rules.fastestLap', r.fastestLapPoint, yesNo),
      row('rules.entries', r.entries, (v) => t('rules.entriesValue', v), pack.year <= 2026 ? t('rules.entriesNote', { year: String(pack.year) }) : undefined),
      row('rules.qualifying', r.qualifying, (v) => era.qualifying === 'knockout' ? t('rules.qualifyingValue', { q1: v.eliminatedQ1, q2: v.eliminatedQ2 }) : era.qualifying === 'hour' ? say('Bir saatlik tek seans', 'Single one-hour session') : say('Tek turluk sıralama', 'Single-lap qualifying')),
      row('rules.costCap', r.costCapUsd, (v) => (v === 0 ? say('Sınır yok', 'No limit') : i18n.moneyFull(v)), era.capScale !== 1 ? say(`Oyundaki paralar 2026 ölçeğinde olduğu için sınır ${i18n.money(costCap(s, pack.year))} olarak uygulanır.`, `Game money is on the 2026 scale, so the cap is applied as ${i18n.money(costCap(s, pack.year))}.`) : undefined),
      row('rules.weight', r.minimumWeightKg, (v) => `${i18n.number(v)} kg`),
      row('rules.overtaking', r.overtakingAid, (v) => v === 'none' ? t('rules.no') : t(v === 'drs' ? 'rules.drs' : 'rules.overtakeMode')),
    ),
    notes.length > 0 && h('section', { class: 'panel' }, h('h2', null, say('Dönemin yarış kuralları', 'Rules of the era')), h('ul', { class: 'bullets' }, notes.map((x) => h('li', null, x))), h('p', { class: 'muted' }, say('Arıza sıklığı, lastik ömrü ve pit süresi de döneme göre ayarlanır; bunlar oyun tahminidir.', 'Failure rates, tyre life and pit times also follow the era; those are game estimates.'))),
    s.mode === 'sandbox' && nextRules(app, s),
  );
}

/** Serbest modda gelecek sezonun kuralları. Taslak, kaydedilene kadar yalnızca bu sayfada durur. */
let ruleDraft: { key: string; rules: CustomRules } | null = null;
function nextRules(app: AppContext, s: GameState): HTMLElement {
  const year = yearOf(s.date) + 1;
  const key = `${s.careerId}|${year}|${JSON.stringify(s.customRules ?? {})}`;
  if (ruleDraft?.key !== key) ruleDraft = { key, rules: structuredClone(s.customRules ?? {}) };
  const editor = rulesEditor(getSeasonPack(year), ruleDraft.rules, () => { ruleDraft = { key, rules: editor.read() }; });
  return panel(say(`${year} ve sonrası için kural düzenleyici`, `Rules editor for ${year} onwards`), [
    h('p', { class: 'muted' }, say('Serbest modda kuralları sen koyarsın. Değişiklikler kaydettiğinde değil, yeni sezon başlayınca geçerli olur.', 'In Sandbox you make the rules. Changes apply when the new season starts, not when you save them.')),
    editor.el,
    h('div', { class: 'actions' }, button(say('Gelecek sezona uygula', 'Apply from next season'), () => {
      if (!editor.valid()) return toast(say('Kırmızı işaretli alanları düzelt.', 'Fix the highlighted fields.'), { tone: 'error' });
      const rules = editor.read();
      act(app, 'sandbox/setRules', { rules: Object.keys(rules).length > 0 ? rules : null }, say(`Kurallar ${year} için kaydedildi.`, `Rules saved for ${year}.`));
    }, { tone: 'primary', key: 'rules-apply' }))]);
}

let editTeam = '';
let editDriver = '';
export function sandboxScreen(app: AppContext, s: GameState): HTMLElement {
  const f = playerFinance(s);
  const cashInput = h('input', { type: 'number', step: 100000, value: f.cash });
  const costInput = h('input', { type: 'number', step: 100000, min: 0, value: f.monthlyFixedCost });
  if (!s.teams[editTeam]) editTeam = s.playerTeamId;
  const drivers = raceDrivers(s, editTeam).map((x) => x.person);
  const p = drivers.find((d) => d.id === editDriver) ?? drivers[0];
  const level = Math.round(averageRating(teamRating(s, editTeam)));
  const parts = Object.values(s.teams[editTeam]!.car.parts);
  const car = h('input', { type: 'number', min: 30, max: 98, value: Math.round(parts.reduce((n, x) => n + x.performance, 0) / parts.length) });
  const skills = Object.fromEntries(DRIVER_SKILLS.map((k) => [k, h('input', { type: 'number', min: 30, max: 99, value: p?.driver?.[k] ?? 50 })])) as Record<DriverSkill, HTMLInputElement>;
  const refresh = () => app.session.onStateChange();
  const form = (submit: () => void, ...body: Child[]) => h('form', { class: 'stack', novalidate: true, onsubmit: (e: Event) => { e.preventDefault(); submit(); } }, body, h('div', { class: 'actions' }, h('button', { type: 'submit', class: 'btn btn-primary' }, t('common.apply'))));
  return h('div', { class: 'stack narrow' }, h('h1', null, t('sandbox.title')), h('p', { class: 'muted' }, t('sandbox.intro')),
    panel(t('nav.finance'), form(() => act(app, 'sandbox/setFinance', { cash: readNumber(cashInput), monthlyFixedCost: readNumber(costInput) }, t('sandbox.done')), h('div', { class: 'form-grid' }, field(t('new.capital'), cashInput).el, field(t('new.monthlyCost'), costInput).el))),
    labelled(say('Düzenlenecek takım', 'Team to edit'), select(Object.values(s.teams).map((x) => [x.id, x.name] as [string, string]), editTeam, (v) => { editTeam = v; refresh(); }, 'sb-team')),
    panel(say('Araç', 'Car'), form(() => act(app, 'sandbox/editCar', { teamId: editTeam, level: readNumber(car) }, say('Araç güncellendi.', 'Car updated.')), labelled(say('Parça ortalaması (30–98)', 'Average part level (30–98)'), car, meter(level, say(`Genel seviye ${level}`, `Overall ${level}`))))),
    p && panel(say('Pilot', 'Driver'), [labelled(t('role.driver'), select(drivers.map((d) => [d.id, d.name] as [string, string]), p.id, (v) => { editDriver = v; refresh(); }, 'sb-driver')),
      form(() => act(app, 'sandbox/editDriver', { personId: p.id, skills: Object.fromEntries(DRIVER_SKILLS.map((k) => [k, readNumber(skills[k])])) as Record<DriverSkill, number> }, say('Pilot güncellendi.', 'Driver updated.')), h('div', { class: 'form-grid' }, DRIVER_SKILLS.map((k) => labelled(t(`skill.${k}`), skills[k]))))]));
}

/** Kariyer değişince seçimler sıfırlansın. */
export function resetCareerViews(): void {
  selectedMail = null;
  editTeam = '';
  editDriver = '';
  ruleDraft = null;
}
