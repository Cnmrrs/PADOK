import type { AppContext } from '../../app/context';
import { go } from '../../app/router';
import * as i18n from '../../i18n/i18n';
import { say, t } from '../../i18n/i18n';
import { realChampions } from '../../data/history';
import { availableSeasons, getSeasonPack, seasonWorld } from '../../data/seasons';
import { GAME_MODES, type GameMode } from '../../model/game-state';
import { HEX_COLOR } from '../../model/team';
import {
  BUDGET_TIERS, PRINCIPAL_CONTRACT_YEARS, PRINCIPAL_SALARY, createGame, fundingPlan, validateNewGame,
  type BudgetTier, type NewGameInput,
} from '../../simulation/new-game';
import { choices, facts, field, liveryStripe } from '../components';
import { eraNotes } from '../era';
import { labelled, select } from '../parts';
import { rulesEditor } from '../rules-editor';
import { applyRules } from '../../data/custom-rules';
import { h } from '../dom';
import { identityForm } from '../identity-form';


export function newCareerScreen(app: AppContext): HTMLElement {
  const seasons = availableSeasons().sort((a, b) => b - a);
  let season = seasons[0]!;
  let world = seasonWorld(season);
  let mode: GameMode = 'owner';
  let tier: BudgetTier = 'mid';
  let submitted = false;
  let source: 'existing' | 'custom' = 'existing';
  let existing = 'haa';
  let engine = 'ferrari';
  let difficulty: '0' | '1' | '2' = '1';

  const playerName = h('input', { type: 'text', maxlength: 40, autocomplete: 'off', oninput: () => update() });
  const player = field(t('new.playerName'), playerName);
  const identity = identityForm(
    { name: 'Forece Turkiye', code: 'FOR', nationality: 'TR', headquarters: 'İstanbul', primaryColor: '#c8102e', secondaryColor: '#f4f4f2' },
    () => update(),
  );
  const numberInput = (value: number) =>
    h('input', { type: 'number', min: 0, step: 100000, value, inputmode: 'numeric', oninput: () => update() });
  const capitalInput = numberInput(BUDGET_TIERS.mid.capital);
  const costInput = numberInput(BUDGET_TIERS.mid.monthlyFixedCost);
  const capital = field(t('new.capital'), capitalInput);
  const cost = field(t('new.monthlyCost'), costInput);

  const editor = rulesEditor(getSeasonPack(season), {}, () => update());
  const read = (): NewGameInput => {
    const money = mode === 'sandbox'
      ? { capital: capitalInput.value === '' ? NaN : Number(capitalInput.value), monthlyFixedCost: costInput.value === '' ? NaN : Number(costInput.value) }
      : BUDGET_TIERS[tier];
    return {
      mode, playerName: playerName.value, team: identity.read(), seasonYear: season, difficulty: Number(difficulty) as 0 | 1 | 2, engineSupplierId: engine, ...money,
      ...(source === 'existing' ? { existingTeamId: existing } : {}), ...(Object.keys(editor.read()).length > 0 ? { rules: editor.read() } : {}),
    };
  };

  const tierPicker = choices(
    'tier',
    t('new.moneySection'),
    (Object.keys(BUDGET_TIERS) as BudgetTier[]).map((value) => ({
      value,
      label: t(`new.tier.${value}`),
      desc: t('new.tier.desc', { capital: { money: BUDGET_TIERS[value].capital }, cost: { money: BUDGET_TIERS[value].monthlyFixedCost } }),
    })),
    tier,
    (v) => {
      tier = v;
      update();
    },
  );
  const customMoney = h('fieldset', { class: 'choices' }, h('legend', null, t('new.moneySection')), h('div', { class: 'form-grid' }, capital.el, cost.el));

  const teamPicker = h('div');
  const enginePicker = h('div');
  /** Takım ve motor listesi sezona göre yeniden kurulur; seçili olan o yıl yoksa en yakın karşılığı seçilir. */
  const fillPickers = (): void => {
    if (!world.teams.some((x) => x.id === existing)) existing = world.teams.at(-1)!.id;
    if (!world.engines.some((x) => x.id === engine)) engine = 'ferrari';
    teamPicker.replaceChildren(labelled(say('Takım', 'Team'), select(world.teams.map((x) => [x.id, x.name] as [string, string]), existing, (v) => { existing = v; update(); }, 'new-team')));
    enginePicker.replaceChildren(labelled(say('Motor tedarikçisi', 'Power unit supplier'), select(world.engines.map((e) => [e.id, e.name] as [string, string]), engine, (v) => { engine = v; }, 'new-engine')));
  };
  fillPickers();
  const seasonPicker = labelled(t('new.season'), select(seasons.map((y) => [String(y), String(y)] as [string, string]), String(season), (v) => {
    season = Number(v);
    world = seasonWorld(season);
    fillPickers();
    editor.rebase(getSeasonPack(season));
    update();
  }, 'new-season'), say('2000–2026 arası bir sezonla başlayabilirsin.', 'Start in any season from 2000 to 2026.'));
  const sourcePicker = choices('source', say('Hangi takım?', 'Which team?'), [
    { value: 'existing', label: say('Var olan bir takım', 'An existing team'), desc: say('O sezonun pilotları ve motoruyla başlarsın.', 'Start with that season’s drivers and power unit.') },
    { value: 'custom', label: say('Kendi takımın', 'Your own team'), desc: say('Gerçek takımların yanına sıfırdan kurulur, en geride başlar.', 'Built from scratch alongside the real teams, starting at the back.') },
  ], source, (v) => { source = v; update(); });
  const customTeam = h('div', { class: 'stack' }, identity.el, enginePicker);

  const preview = h('div');
  const showErrors = (): boolean => {
    const errors = validateNewGame(read());
    player.setError(errors.playerName);
    identity.showErrors(errors);
    capital.setError(errors.capital);
    cost.setError(errors.monthlyFixedCost);
    return Object.keys(errors).length > 0;
  };

  const update = (): void => {
    const input = read();
    const own = source === 'custom';
    teamPicker.hidden = own;
    customTeam.hidden = !own;
    tierPicker.hidden = !own || mode === 'sandbox';
    customMoney.hidden = !own || mode !== 'sandbox';
    if (submitted) showErrors();
    const hex = (c: string, fallback: string) => (HEX_COLOR.test(c) ? c : fallback);
    const plan = fundingPlan(mode, Number.isFinite(input.capital) ? input.capital : 0);
    const salary = mode === 'principal' ? PRINCIPAL_SALARY : 0;
    const chosen = world.teams.find((x) => x.id === existing)!;
    const pack = applyRules(getSeasonPack(season), input.rules);
    const real = realChampions(season);
    const seasonInfo = h('div', { class: 'stack-s season-info' }, h('h3', null, say(`${season} sezonu`, `${season} season`)),
      facts([[say('Yarış sayısı', 'Races'), String(pack.weekends.length)], [say('Takım sayısı', 'Teams'), String(world.teams.length)], ...(real ? [[say('Gerçekte şampiyon', 'Real champion'), `${real.driver}, ${real.team}`] as [string, string]] : [])]),
      h('ul', { class: 'plain' }, eraNotes(pack).map((x) => h('li', { class: 'muted' }, x))));
    if (!own) {
      preview.replaceChildren(liveryStripe(chosen.colors[0], chosen.colors[1]), h('p', { class: 'preview-code' }, chosen.code), h('p', { class: 'preview-name' }, chosen.name), facts([
        [t('hq.role'), t(`mode.${mode}`)], [t('new.season'), String(season)], [say('Merkez', 'Base'), chosen.hq], [say('Motor', 'Power unit'), world.engines.find((e) => e.id === chosen.engine)!.name],
        [say('Yarış pilotları', 'Race drivers'), chosen.drivers.slice(0, 2).map((d) => d.name).join(', ')], [t('new.opening'), i18n.money(chosen.money[0] * 1_000_000)],
      ]), seasonInfo);
      return;
    }
    preview.replaceChildren(
      liveryStripe(hex(input.team.primaryColor, '#888888'), hex(input.team.secondaryColor, '#cccccc')),
      h('p', { class: 'preview-code' }, input.team.code.toLocaleUpperCase('tr') || '···'),
      h('p', { class: 'preview-name' }, input.team.name.trim() || t('new.teamName')),
      facts([
        [t('hq.role'), t(`mode.${mode}`)],
        [t('new.season'), String(season)],
        [t('new.opening'), i18n.money(plan.opening)],
        ...(plan.quarterly > 0 ? ([[t('new.quarterly'), i18n.money(plan.quarterly)]] as [string, string][]) : []),
        [t('new.outgoings'), i18n.money((Number.isFinite(input.monthlyFixedCost) ? input.monthlyFixedCost : 0) + salary / 12)],
        ...(salary > 0
          ? ([
              [t('new.salary'), i18n.money(salary)],
              [t('new.contract'), i18n.date(`${season + PRINCIPAL_CONTRACT_YEARS - 1}-12-31`)],
            ] as [string, string][])
          : []),
      ]),
      seasonInfo,
    );
  };

  const rulesBox = h('details', { class: 'rules-box' }, h('summary', { 'data-k': 'new-rules' }, say('Kural ve takvim düzenleyici', 'Rules and calendar editor')),
    h('p', { class: 'muted' }, say('İstersen kendi şampiyonanı kur. Dokunmadığın her kural seçtiğin sezondaki gibi kalır. Seçimlerin sonraki sezonlarda da sürer.', 'Build your own championship if you like. Every rule you leave alone stays as in the chosen season. Your choices carry on into later seasons.')), editor.el) as HTMLDetailsElement;
  const form = h(
    'form',
    {
      class: 'split',
      novalidate: true,
      onsubmit: async (e: Event) => {
        e.preventDefault();
        submitted = true;
        if (!editor.valid()) rulesBox.open = true;
        if (showErrors() || !editor.valid()) {
          form.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
          return;
        }
        const input = read();
        if (!(await app.confirmLeave())) return;
        app.session.startNew(createGame(input, crypto.randomUUID()));
        go('career/hq');
      },
    },
    h(
      'div',
      { class: 'stack' },
      choices('mode', t('new.modeSection'), GAME_MODES.map((value) => ({ value, label: t(`mode.${value}`), desc: t(`mode.${value}.desc`) })), mode, (v) => {
        mode = v;
        update();
      }),
      h('fieldset', { class: 'choices' }, h('legend', null, say('Sen', 'You')), player.el),
      seasonPicker, sourcePicker, teamPicker, customTeam,
      tierPicker,
      customMoney,
      choices('difficulty', say('Zorluk', 'Difficulty'), [
        { value: '0', label: say('Kolay', 'Easy'), desc: say('Rakipler biraz yavaş, kurul daha sabırlı.', 'Rivals are slightly slower and the board is more patient.') }, { value: '1', label: 'Normal', desc: say('Dengeli ayar.', 'Balanced.') }, { value: '2', label: say('Zor', 'Hard'), desc: say('Rakipler daha hızlı gelişir, beklenti yüksektir.', 'Rivals develop faster and expectations are higher.') },
      ], difficulty, (v) => { difficulty = v; }),
      rulesBox,
      h('p', { class: 'muted' }, say('Takım, pilot, motor ve takvim gerçek sezondandır. Yetenek puanları, maaşlar, bütçeler, renkler ve kişilikler oyun için tahmindir.', 'Teams, drivers, power units and the calendar are from the real season. Ratings, salaries, budgets, colours and personalities are game estimates.')),
    ),
    h(
      'aside',
      { class: 'panel preview' },
      h('h2', null, t('new.preview')),
      preview,
      h('p', { class: 'muted' }, t('new.seasonNote')),
      h('button', { type: 'submit', class: 'btn btn-primary btn-wide' }, t('new.start')),
    ),
  );
  update();
  return h('div', null, h('h1', null, t('new.title')), form);
}
