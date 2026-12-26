import { describe, expect, it } from 'vitest';
import type { GameEngine } from '../src/core/engine';
import { findStateProblems } from '../src/database/validate';
import type { CustomRules } from '../src/model/rules';
import type { Effort, Programme } from '../src/model/testing';
import { COMPONENTS } from '../src/model/world';
import { createEngine } from '../src/simulation/create-engine';
import { previewProject } from '../src/simulation/development';
import { knowledgeEffects } from '../src/simulation/knowledge';
import { createGame } from '../src/simulation/new-game';
import { crewPlan, openTestDay } from '../src/simulation/testing';
import { input } from './helpers';

function atTests(seed: string, rules?: CustomRules, year = 2026): GameEngine {
  const e = createEngine(createGame({ ...input({ mode: 'sandbox', seasonYear: year, ...(rules ? { rules } : {}) }), existingTeamId: year === 2026 ? 'haa' : 'ferrari' }, seed));
  let guard = 0;
  while (openTestDay(e.state) === null && guard++ < 10) e.dispatch('time/advance', { until: 'nextWeekend' });
  return e;
}
const runAll = (e: GameEngine, programme: Programme, effort: Effort = 'normal'): void => {
  for (let day = openTestDay(e.state); day !== null; day = openTestDay(e.state)) {
    const [a, b] = crewPlan(e.state, e.state.playerTeamId, day);
    expect(e.dispatch('testing/run', { plan: [{ driverId: a!.driverId, programme, effort }, { driverId: b!.driverId, programme, effort }] }).ok).toBe(true);
    e.dispatch('time/advance', { days: 1 });
  }
};
const me = (e: GameEngine) => e.state.teams[e.state.playerTeamId]!;
const reliability = (e: GameEngine): number => COMPONENTS.reduce((n, c) => n + me(e).car.parts[c].reliability, 0) / COMPONENTS.length;
const spent = (e: GameEngine): number => 0 - (e.state.finances[e.state.playerTeamId]!.totals[2026]?.testing ?? 0);

describe('sezon öncesi testler', () => {
  it('ilk yarıştan önce durur ve üç gün sürer', () => {
    const e = atTests('t1');
    expect(e.state.date).toBe('2026-02-18');
    expect(e.state.testing).toMatchObject({ circuit: 'BHR', days: 3, reports: [] });
    runAll(e, 'aero');
    expect(e.state.testing!.reports).toHaveLength(3);
    expect(e.state.testing!.reports[0]!.times).toHaveLength(Object.keys(e.state.teams).length * 2);
    expect(findStateProblems(e.state)).toEqual([]);
    expect(e.state.inbox.some((i) => i.subject.key === 'msg.testDone.subject')).toBe(true);
  });

  it('aynı gün iki kez koşulmaz, yabancı pilot ve bozuk plan reddedilir', () => {
    const e = atTests('t2');
    const plan = crewPlan(e.state, e.state.playerTeamId, 0);
    const rival = crewPlan(e.state, 'fer', 0)[0]!;
    expect(e.dispatch('testing/run', { plan: [plan[0]!, rival] }).ok).toBe(false);
    expect(e.dispatch('testing/run', { plan: [plan[0]!] }).ok).toBe(false);
    expect(e.dispatch('testing/run', { plan: [plan[0]!, { ...plan[1]!, programme: 'x' as Programme }] }).ok).toBe(false);
    expect(e.dispatch('testing/run', { plan }).ok).toBe(true);
    expect(e.dispatch('testing/run', { plan }).ok).toBe(false);
    expect(e.dispatch('testing/skip', {}).ok).toBe(false);
  });

  it('ilgilenilmezse ekip kendi planını koşar', () => {
    const e = atTests('t3');
    while (!e.state.weekend) e.dispatch('time/advance', { until: 'nextWeekend' });
    expect(e.state.testing!.reports.map((r) => r.runs.length)).toEqual([2, 2, 2]);
    expect(me(e).car.knowledge!.aero).toBeGreaterThan(0.2);
  });

  it('her program kendi alanını geliştirir', () => {
    const [aero, setup, race, mileage] = (['aero', 'setup', 'race', 'mileage'] as const).map((p) => { const e = atTests('t4'); const before = reliability(e); runAll(e, p); return { k: me(e).car.knowledge!, rel: reliability(e) - before }; });
    expect(aero!.k.aero).toBeGreaterThan(Math.max(setup!.k.aero, race!.k.aero, mileage!.k.aero) + 0.25);
    expect(setup!.k.setup).toBeGreaterThan(Math.max(aero!.k.setup, race!.k.setup, mileage!.k.setup) + 0.25);
    expect(race!.k.race).toBeGreaterThan(Math.max(aero!.k.race, setup!.k.race, mileage!.k.race) + 0.25);
    expect(mileage!.rel).toBeGreaterThan(Math.max(aero!.rel, setup!.rel, race!.rel) + 0.8);
  });

  it('teste katılmamak para kazandırır ama geliştirmeyi ve ayarı kötüleştirir', () => {
    const go = atTests('t5');
    const stay = atTests('t5');
    expect(stay.dispatch('testing/skip', {}).ok).toBe(true);
    runAll(go, 'aero');
    stay.dispatch('time/advance', { days: 3 });
    expect(spent(stay)).toBe(0);
    expect(spent(go)).toBeGreaterThanOrEqual(1_200_000);
    expect(stay.state.testing!.reports).toHaveLength(3);
    const gain = (e: GameEngine) => previewProject(e.state, 'haa', 'floor', 'performance', 4_000_000);
    expect(gain(go).gain).toBeGreaterThan(gain(stay).gain * 1.03);
    expect(gain(go).spread).toBeLessThan(gain(stay).spread);
    expect(knowledgeEffects(me(stay).car.knowledge!).setupSpread).toBeGreaterThan(knowledgeEffects(null).setupSpread);
  });

  it('bilgi ertesi yılın aracına taşınmaz', () => {
    const e = atTests('t6');
    while (e.state.date < '2027-01-01') e.dispatch('time/advance', { until: 'nextWeekend' });
    expect(me(e).car.knowledge).toBeUndefined();
  }, 60_000);

  it('test günü kuralı uygulanır, sıfırsa test yapılmaz', () => {
    expect(atTests('t7', { testDays: 6 }).state.testing!.days).toBe(6);
    const none = atTests('t7', { testDays: 0 });
    expect(none.state.testing).toBeUndefined();
    expect(none.state.weekend).not.toBeNull();
    expect(none.state.finances.haa!.totals[2026]?.testing).toBeUndefined();
  });

  it('eski sezonda Barselona kullanılır ve aynı kariyer aynı sonucu verir', () => {
    const a = atTests('t8', undefined, 2004);
    const b = atTests('t8', undefined, 2004);
    expect(a.state.testing!.circuit.slice(0, 3)).toBe('BCN');
    runAll(a, 'race', 'push');
    runAll(b, 'race', 'push');
    expect(a.state).toEqual(b.state);
  });
});
