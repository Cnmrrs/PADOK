import type { AppContext } from '../../app/context';
import { go } from '../../app/router';
import { SCENARIOS, scenarioById, type Scenario } from '../../data/scenarios';
import { seasonWorld } from '../../data/seasons';
import * as i18n from '../../i18n/i18n';
import { say, t } from '../../i18n/i18n';
import type { GameState } from '../../model/game-state';
import type { ScenarioGoal, ScenarioId } from '../../model/scenario';
import { validateNewGame, BUDGET_TIERS } from '../../simulation/new-game';
import { createScenario } from '../../simulation/scenarios';
import { choices, facts, field, liveryStripe, panel } from '../components';
import { h } from '../dom';
import { identityForm } from '../identity-form';

type GoalTerms = ScenarioGoal extends infer G ? (G extends unknown ? Omit<G, 'state'> : never) : never;

/** firstYear: senaryonun ilk sezonu; o yıl biten hedef için "bir sezonu" demek yanıltıcı olurdu. */
export function goalText(g: GoalTerms, firstYear: number): string {
  switch (g.kind) {
    case 'position':
      return g.by === firstYear
        ? say(`${g.by} sezonunu ilk ${g.max} takım içinde bitir`, `Finish the ${g.by} season in the top ${g.max} teams`)
        : say(`${g.by} sonuna kadar bir sezonu ilk ${g.max} takım içinde bitir`, `Finish a season in the top ${g.max} teams by the end of ${g.by}`);
    case 'finish':
      if (g.max === 1) return say(`${g.by} sonuna kadar bir yarış kazan`, `Win a race by the end of ${g.by}`);
      if (g.max === 3) return say(`${g.by} sonuna kadar podyuma çık`, `Reach the podium by the end of ${g.by}`);
      return say(`${g.by} sonuna kadar bir yarışı ilk ${g.max} içinde bitir`, `Finish a race in the top ${g.max} by the end of ${g.by}`);
    case 'cash': return say(`${g.by} sonunda kasada en az ${i18n.money(g.min)} olsun`, `Have at least ${i18n.money(g.min)} in the bank at the end of ${g.by}`);
    case 'solvent': return say(`${g.by} sonuna kadar kasa hiç eksiye düşmesin`, `Never go below zero in the bank until the end of ${g.by}`);
  }
}

const teamOf = (d: Scenario) => seasonWorld(d.season).teams.find((x) => x.id === d.teamId);
const challengeText = (d: Scenario): string => (d.challenge === 'medium' ? say('Orta', 'Medium') : say('Zor', 'Hard'));

export function scenariosScreen(app: AppContext): HTMLElement {
  let id: ScenarioId = SCENARIOS[0]!.id;
  let submitted = false;
  const playerName = h('input', { type: 'text', maxlength: 40, autocomplete: 'off', oninput: () => update() });
  const player = field(t('new.playerName'), playerName);
  const identity = identityForm({ name: 'Forece Turkiye', code: 'FOR', nationality: 'TR', headquarters: 'İstanbul', primaryColor: '#c8102e', secondaryColor: '#f4f4f2' }, () => update());
  const custom = h('div', { class: 'stack' }, identity.el);
  const preview = h('div', { class: 'stack-s' });

  const showErrors = (): boolean => {
    const d = scenarioById(id)!;
    const errors = validateNewGame({ mode: d.mode, playerName: playerName.value, team: identity.read(), seasonYear: d.season, ...BUDGET_TIERS.low, ...(d.teamId ? { existingTeamId: d.teamId } : {}) });
    player.setError(errors.playerName);
    identity.showErrors(errors);
    return Object.keys(errors).length > 0;
  };
  const update = (): void => {
    const d = scenarioById(id)!;
    const team = teamOf(d);
    custom.hidden = Boolean(d.teamId);
    if (submitted) showErrors();
    preview.replaceChildren(
      ...(team ? [liveryStripe(team.colors[0], team.colors[1])] : []),
      h('p', null, i18n.loc(d.story)),
      facts([
        [t('new.season'), String(d.season)], [say('Takım', 'Team'), team?.name ?? say('Kendi takımın', 'Your own team')], [t('hq.role'), t(`mode.${d.mode}`)],
        ...(d.start.takeOver ? [[say('Göreve başlama', 'You take over'), i18n.date(d.start.takeOver)] as [string, string]] : []),
        [say('Zorluk', 'Difficulty'), challengeText(d)],
      ]),
      h('h3', null, say('Hedefler', 'Goals')),
      h('ul', { class: 'bullets' }, d.goals.map((g) => h('li', null, goalText(g, d.season)))),
      h('p', { class: 'muted' }, d.mode === 'principal'
        ? say('Hedeflerden biri kaçarsa ya da görevine son verilirse senaryo kaybedilir.', 'Missing any goal or being dismissed loses the scenario.')
        : say('Hedeflerden biri kaçarsa ya da takım iflas ederse senaryo kaybedilir.', 'Missing any goal or going bankrupt loses the scenario.')),
    );
  };
  const form = h('form', {
    class: 'split', novalidate: true,
    onsubmit: async (e: Event) => {
      e.preventDefault();
      submitted = true;
      if (showErrors()) {
        form.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
        return;
      }
      if (!(await app.confirmLeave())) return;
      app.session.startNew(createScenario({ id, playerName: playerName.value, team: identity.read() }, crypto.randomUUID()));
      go('career/hq');
    },
  },
  h('div', { class: 'stack' },
    choices('scenario', say('Senaryo seç', 'Choose a scenario'), SCENARIOS.map((d) => ({
      value: d.id, label: i18n.loc(d.name), desc: `${teamOf(d)?.name ?? say('Kendi takımın', 'Your own team')}, ${d.season}. ${say('Zorluk', 'Difficulty')}: ${challengeText(d).toLocaleLowerCase(i18n.getLanguage())}`,
    })), id, (v) => { id = v; update(); }),
    h('fieldset', { class: 'choices' }, h('legend', null, say('Sen', 'You')), player.el),
    custom,
    h('p', { class: 'muted' }, say('Kadro, motor ve takvim gerçek sezondandır. Kasa, borç, araç gücü ve moral bu senaryo için kurgulandı.', 'Line-ups, power units and calendars are from the real season. Cash, debt, car strength and morale are fictional for the scenario.')),
  ),
  h('aside', { class: 'panel preview' }, h('h2', null, say('Görev', 'Your task')), preview, h('button', { type: 'submit', class: 'btn btn-primary btn-wide' }, say('Senaryoyu başlat', 'Start scenario'))));
  update();
  return h('div', null, h('h1', null, say('Senaryolar', 'Scenarios')), form);
}

/** Karargâhtaki ilerleme panosu; senaryosuz kariyerde boştur. */
export function scenarioPanel(s: GameState): HTMLElement | null {
  const sc = s.scenario;
  if (!sc) return null;
  const def = scenarioById(sc.id);
  const word = { open: say('Sürüyor', 'In progress'), done: say('Tamam', 'Done'), failed: say('Kaçtı', 'Missed') };
  const status = sc.status === 'won' ? say('Senaryoyu kazandın', 'You won the scenario') : sc.status === 'lost' ? say('Senaryo kaybedildi', 'Scenario lost') : '';
  return panel(def ? i18n.loc(def.name) : say('Senaryo', 'Scenario'), [
    status && h('p', null, h('strong', null, status), sc.endedOn ? `, ${i18n.date(sc.endedOn)}` : ''),
    h('ul', { class: 'plain goals' }, sc.goals.map((g) => h('li', { class: `row is-${g.state}` }, h('span', null, goalText(g, Number(s.startDate.slice(0, 4)))), h('span', { class: 'tag' }, word[g.state])))),
  ]);
}
