import { describe, expect, it } from 'vitest';
import { SCENARIOS, scenarioById } from '../src/data/scenarios';
import { findStateProblems } from '../src/database/validate';
import type { GameState } from '../src/model/game-state';
import type { ScenarioGoal, ScenarioId } from '../src/model/scenario';
import { createEngine } from '../src/simulation/create-engine';
import { createScenario } from '../src/simulation/scenarios';
import { game, input } from './helpers';

const make = (id: ScenarioId, career = 'sc-1'): GameState => createScenario({ id, playerName: 'Deniz Işık', team: input().team }, career);
/** Yalnızca hedef takibini denemek için hedefleri ve tarihi değiştirir. */
const at = (id: ScenarioId, date: string, goals: ScenarioGoal[], change: (s: GameState) => void = () => {}): ReturnType<typeof createEngine> => {
  const s = make(id);
  s.date = date;
  s.scenario!.goals = goals;
  change(s);
  return createEngine(s);
};
const cash = (s: GameState) => s.finances[s.playerTeamId]!;

describe('senaryolar', () => {
  it.each(SCENARIOS.map((x) => x.id))('%s geçerli bir kariyer kurar ve tekrarlanabilir', (id) => {
    const s = make(id);
    const def = scenarioById(id)!;
    expect(findStateProblems(s)).toEqual([]);
    expect(s.scenario).toMatchObject({ id, status: 'active' });
    expect(s.scenario!.goals.map((g) => g.state)).toEqual(def.goals.map(() => 'open'));
    expect(s.playerTeamId).toBe(def.teamId ?? 't1');
    expect(cash(s).ledger.reduce((n, x) => n + x.amount, 0)).toBe(cash(s).cash);
    if (def.start.cash !== undefined) expect(cash(s).cash).toBe(def.start.cash);
    if (def.start.debt) expect(cash(s).loans[0]).toMatchObject({ remaining: def.start.debt });
    expect(make(id)).toEqual(s);
    expect(createEngine(s).dispatch('time/advance', { until: 'nextWeekend' }).ok).toBe(true);
  });

  it('sezon ortasında devralınan takımın önceki yarışları gerçekten koşulmuştur', () => {
    const s = make('disaster');
    expect(s.date).toBe('2020-09-15');
    expect(s.results[2020]).toHaveLength(s.seasons[2020]!.weekends.filter((w) => w.race < s.date).length);
    expect(s.board!.members.every((m) => m.confidence === 44)).toBe(true);
    expect(s.inbox).toHaveLength(1);
  });

  it('bütün hedefler tamamlanınca kazanılır ve kariyer sürer', () => {
    const e = at('budget', '2001-12-30', [{ kind: 'solvent', by: 2001, state: 'open' }, { kind: 'cash', min: 1_000_000, by: 2001, state: 'open' }]);
    e.dispatch('time/advance', { days: 5 });
    expect(e.state.scenario).toMatchObject({ status: 'won', endedOn: '2001-12-31' });
    expect(e.state.inbox.at(-1)!.body.key).toBe('msg.scenario.won');
    expect(e.dispatch('time/advance', { days: 5 }).ok).toBe(true);
    expect(e.state.scenario!.endedOn).toBe('2001-12-31');
  });

  it('süresi dolan hedef senaryoyu kaybettirir, süresi dolmayan beklemede kalır', () => {
    const e = at('budget', '2001-12-30', [{ kind: 'cash', min: 900_000_000, by: 2001, state: 'open' }, { kind: 'finish', max: 1, by: 2002, state: 'open' }]);
    e.dispatch('time/advance', { days: 5 });
    expect(e.state.scenario!.status).toBe('lost');
    expect(e.state.scenario!.goals.map((g) => g.state)).toEqual(['failed', 'open']);
  });

  it('yarış ve sezon sıralaması hedefleri gerçek sonuçtan okunur', () => {
    const s = make('leadLeaves');
    s.scenario!.goals = [{ kind: 'finish', max: 22, by: 2007, state: 'open' }, { kind: 'position', max: 11, by: 2008, state: 'open' }];
    const e = createEngine(s);
    while (e.state.scenario!.goals[0]!.state === 'open' && e.state.date < '2007-08-01') e.dispatch('time/advance', { until: 'nextWeekend' });
    const mine = e.state.results[2007]!.at(-1)!.rows.filter((r) => r.teamId === 'renault' && r.status === 'finished');
    expect(mine.length).toBeGreaterThan(0);
    // Sezon sırası ancak yıl bitince sayılır.
    expect(e.state.scenario!.goals.map((g) => g.state)).toEqual(['done', 'open']);
  });

  it('kasa eksiye düşünce "eksiye düşmesin" hedefi o gün kaçar', () => {
    const e = at('budget', '2001-01-30', [{ kind: 'solvent', by: 2003, state: 'open' }], (s) => { cash(s).ledger = []; cash(s).cash = 0; cash(s).monthlyFixedCost = 30_000_000; });
    e.dispatch('time/advance', { days: 5 });
    expect(e.state.scenario).toMatchObject({ status: 'lost', endedOn: '2001-02-01' });
  });

  it('kovulmak ve iflas senaryoyu bitirir', () => {
    const broke = (s: GameState): void => { cash(s).cash = -90_000_000; s.eventCooldowns.insolvent = '2030-01-01'; };
    const fired = at('leadLeaves', '2007-01-30', [{ kind: 'finish', max: 1, by: 2008, state: 'open' }], broke);
    fired.dispatch('time/advance', { days: 5 });
    expect(fired.state.jobOffers).not.toBeNull();
    expect(fired.state.scenario!.status).toBe('lost');
    expect(fired.state.inbox.at(-1)!.body.key).toBe('msg.scenario.dismissed');
    const bust = at('scratch', '2026-01-30', [{ kind: 'finish', max: 1, by: 2028, state: 'open' }], broke);
    bust.dispatch('time/advance', { days: 5 });
    expect(bust.state.over).toBe('bankrupt');
    expect(bust.state.inbox.at(-1)!.body.key).toBe('msg.scenario.bankrupt');
  });

  it('bozuk senaryo kaydı yakalanır, senaryosuz kariyer etkilenmez', () => {
    const s = make('rescue');
    delete (s.scenario!.goals[0] as { min?: number }).min;
    expect(findStateProblems(s)).toContain('scenario');
    expect(game().scenario).toBeUndefined();
    expect(findStateProblems(game())).toEqual([]);
  });
});
