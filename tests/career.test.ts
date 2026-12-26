import { describe, expect, it } from 'vitest';
import { migrate } from '../src/database/migrations';
import { findStateProblems } from '../src/database/validate';
import { createEngine } from '../src/simulation/create-engine';
import { openingAsk } from '../src/simulation/market';
import { createGame } from '../src/simulation/new-game';
import { playerFinance, playerTeam } from '../src/simulation/queries';
import { v1Save } from './fixtures';
import { game, input } from './helpers';

const haas = (seed: string, mode: 'principal' | 'owner' = 'principal') => createEngine(createGame({ ...input({ mode }), existingTeamId: 'haa' }, seed));
const adv = (e: ReturnType<typeof createEngine>, days: number): void => {
  for (let i = 0; i < days; i++) e.dispatch('time/advance', { days: 1 });
};

describe('dünya', () => {
  it('2026 başında on bir takım, yirmi iki koltuk; özel takım on ikinci olur', () => {
    const s = haas('a').state;
    expect(Object.keys(s.teams)).toHaveLength(11);
    const seats = (x: typeof s) => Object.values(x.contracts).filter((c) => ['lead', 'second', 'equal'].includes(c.job));
    expect(seats(s)).toHaveLength(22);
    const own = game('owner');
    expect(Object.keys(own.teams)).toHaveLength(12);
    expect(seats(own)).toHaveLength(24);
    const numbers = seats(own).map((c) => own.people[c.personId]!.number);
    expect(new Set(numbers).size).toBe(24);
  });

  it('kurul üyelerinin adları farklıdır', () => {
    for (const seed of ['b1', 'b2', 'b3', 'b4', 'b5']) expect(new Set(haas(seed).state.board!.members.map((m) => m.name)).size).toBe(4);
  });

  it('aynı tohum aynı dünyayı kurar', () => {
    expect(haas('same').state).toEqual(haas('same').state);
  });
});

describe('v1 kaydı', () => {
  it.each(['owner', 'principal', 'sandbox'] as const)('%s kariyeri açılır, parası ve tarihi korunur, oynanır', (mode) => {
    const s = migrate(v1Save(mode)) as never;
    expect(findStateProblems(s)).toEqual([]);
    const e = createEngine(s);
    expect(playerTeam(e.state)).toMatchObject({ name: 'Forece Turkiye', code: 'FOR' });
    expect(playerFinance(e.state)).toMatchObject({ cash: 43_500_000 });
    expect(e.state.date).toBe('2026-04-10');
    e.dispatch('time/advance', { until: 'nextWeekend' });
    expect(e.dispatch('weekend/auto', {}).ok).toBe(true);
    expect(findStateProblems(e.state)).toEqual([]);
    if (mode === 'principal') expect(Object.values(e.state.contracts).find((c) => c.personId === e.state.playerId)?.end).toBe('2028-12-31');
  });
});

describe('yönetim', () => {
  it('proje parası kasadan çıkar, parça gelir ve aracı değiştirir', () => {
    const e = haas('dev');
    const cash = playerFinance(e.state).cash;
    expect(e.dispatch('car/startProject', { component: 'floor', focus: 'performance', budget: 4_000_000 }).ok).toBe(true);
    expect(playerFinance(e.state).cash).toBe(cash - 4_000_000);
    expect(e.dispatch('car/startProject', { component: 'floor', focus: 'performance', budget: 1e12 }).ok).toBe(false);
    const before = playerTeam(e.state).car.parts.floor.performance;
    let guard = 0;
    while (!playerTeam(e.state).projects.some((p) => p.result) && guard++ < 120) {
      if (e.state.weekend) e.dispatch('weekend/auto', {});
      adv(e, 1);
    }
    const part = playerTeam(e.state).projects.find((p) => p.result)!;
    expect(e.dispatch('car/finishPart', { id: part.id, fit: true }).ok).toBe(true);
    expect(playerTeam(e.state).car.parts.floor.performance).not.toBe(before);
  });

  it('kredi, tesis ve prim gerçek para hareketidir', () => {
    const e = haas('fin');
    const cash = () => playerFinance(e.state).cash;
    const c0 = cash();
    expect(e.dispatch('finance/loan', { amount: 10_000_000 }).ok).toBe(true);
    expect(cash()).toBe(c0 + 10_000_000);
    const c1 = cash();
    const level = playerTeam(e.state).facilities.pitCentre.level;
    expect(e.dispatch('facility/upgrade', { facility: 'pitCentre' }).ok).toBe(true);
    expect(cash()).toBeLessThan(c1);
    expect(playerTeam(e.state).facilities.pitCentre.level).toBe(level);
    const driver = Object.values(e.state.contracts).find((c) => c.teamId === 'haa' && c.job === 'equal')!.personId;
    const morale = e.state.people[driver]!.morale;
    const c2 = cash();
    expect(e.dispatch('contract/bonus', { personId: driver, amount: 500_000 }).ok).toBe(true);
    expect(cash()).toBe(c2 - 500_000);
    expect(e.state.people[driver]!.morale).toBeGreaterThan(morale);
  });

  it('görüşmede istenen koşullar kabul edilir, komik teklif edilmez', () => {
    const e = haas('talk');
    const driver = Object.values(e.state.contracts).find((c) => c.teamId === 'haa' && c.job === 'equal')!.personId;
    const open = () => Object.values(e.state.negotiations).find((n) => n.personId === driver)!;
    expect(e.dispatch('talk/open', { personId: driver }).ok).toBe(true);
    const ask = openingAsk(e.state, e.state.people[driver]!, 'haa', 'equal');
    e.dispatch('talk/offer', { id: open().id, terms: { ...ask, salary: 1_000, signingBonus: 0 } });
    expect(Object.values(e.state.contracts).filter((c) => c.personId === driver)).toHaveLength(1);
    const n = open();
    if (n.status === 'open') {
      e.dispatch('talk/offer', { id: n.id, terms: { ...ask, salary: ask.salary * 3 } });
      expect(open().status).toBe('agreed');
    }
    expect(findStateProblems(e.state)).toEqual([]);
  });

  it('tasarım değişikliği hızı değiştirmez', () => {
    const e = haas('paint');
    const car = playerTeam(e.state).car;
    const { design } = playerTeam(e.state);
    expect(e.dispatch('team/updateDesign', { ...design, pattern: design.pattern === 'split' ? 'stripe' : 'split', finish: 'matte' }).ok).toBe(true);
    expect(playerTeam(e.state).car).toEqual(car);
  });

  it('sandbox düzenlemeleri başka modda çalışmaz', () => {
    const e = haas('sb');
    expect(e.dispatch('sandbox/editCar', { teamId: 'haa', level: 99 }).ok).toBe(false);
  });
});
