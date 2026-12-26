import { describe, expect, it } from 'vitest';
import { GameEngine, type GameSystem } from '../src/core/engine';
import { nextRandom, seedRng } from '../src/core/rng';
import { findStateProblems } from '../src/database/validate';
import type { GameState } from '../src/model/game-state';
import { createEngine } from '../src/simulation/create-engine';
import { PRINCIPAL_SALARY, validateNewGame } from '../src/simulation/new-game';
import { monthlyPayroll, playerFinance, playerTeam } from '../src/simulation/queries';
import { SYSTEMS } from '../src/simulation/systems';
import { game, input } from './helpers';

const advanceTo = (engine: GameEngine, date: string): void => {
  while (engine.state.date < date) engine.dispatch('time/advance', { days: 1 });
};
/** Karar bekleyen ileti ilerlemeyi durdurur; sıradaki hafta sonuna varana dek sürdürür. */
const toWeekend = (e: GameEngine): void => {
  const from = e.state.weekend?.id;
  let guard = 0;
  while ((!e.state.weekend || e.state.weekend.id === from) && guard++ < 40) e.dispatch('time/advance', { until: 'nextWeekend' });
};
const ledgerSum = (s: GameState): number => playerFinance(s).ledger.reduce((n, e) => n + e.amount, 0);

describe('yeni kariyer', () => {
  it.each(['owner', 'principal', 'sandbox'] as const)('%s modunda geçerli durum üretir', (mode) => {
    expect(findStateProblems(game(mode))).toEqual([]);
  });

  it('takım kodunu Türkçe kurala göre büyütür', () => {
    const s = game('owner', 'x', { team: { ...input().team, code: 'fix' } });
    expect(playerTeam(s).code).toBe('FİX');
  });

  it('hatalı alanları tek tek bildirir', () => {
    const errors = validateNewGame(input({ playerName: ' ', capital: NaN, team: { ...input().team, code: 'AB', primaryColor: 'red', secondaryColor: '#000000' } }));
    expect(Object.keys(errors).sort()).toEqual(['capital', 'code', 'playerName', 'primaryColor']);
  });

  it('modlar gerçekten farklı işler', () => {
    const owner = game('owner');
    const principal = game('principal');
    expect(playerFinance(owner)).toMatchObject({ cash: 120_000_000, quarterlyFunding: 0 });
    expect(playerFinance(principal)).toMatchObject({ cash: 48_000_000, quarterlyFunding: 18_000_000 });
    const own = (s: GameState) => Object.values(s.contracts).filter((c) => c.personId === s.playerId).map((c) => c.annualSalary);
    expect(own(owner)).toEqual([]);
    expect(own(principal)).toEqual([PRINCIPAL_SALARY]);
    expect(monthlyPayroll(owner, owner.playerTeamId)).toBeGreaterThan(0);
  });
});

describe('zaman', () => {
  it('sonraki yarışa ilerleyince hafta sonunun ilk gününde durur', () => {
    const e = createEngine(game());
    toWeekend(e);
    expect(e.state.date).toBe('2026-03-06');
    toWeekend(e);
    expect(e.state.date).toBe('2026-03-13');
  });

  it('bir haftalık ilerleme yarış hafta sonunu atlamaz', () => {
    const e = createEngine(game());
    advanceTo(e, '2026-03-03');
    e.dispatch('time/advance', { days: 7 });
    expect(e.state.date).toBe('2026-03-06');
  });

  it('gün gün ilerlemek ile toplu ilerlemek aynı durumu verir', () => {
    const a = createEngine(game('principal'));
    const b = createEngine(game('principal'));
    advanceTo(a, '2026-03-06');
    toWeekend(b);
    expect(a.state).toEqual(b.state);
  });

  it('sezon sonunda yeni yıla geçer ve takvimi tahmin olarak işaretler', () => {
    const e = createEngine(game());
    advanceTo(e, '2026-12-10');
    e.dispatch('time/advance', { until: 'nextWeekend' });
    expect(e.state.date).toBe('2027-01-01');
    expect(e.state.seasons['2027']).toMatchObject({ provenance: 'estimated', derivedFrom: 2026 });
    expect(e.state.inbox.some((i) => i.body.key === 'msg.season.estimated')).toBe(true);
    expect(findStateProblems(e.state)).toEqual([]);
  });

});

describe('finans', () => {
  it('ay başında gideri, çeyrek başında ödeneği işler', () => {
    const e = createEngine(game('principal'));
    advanceTo(e, '2026-04-01');
    const f = playerFinance(e.state);
    const count = (c: string) => f.ledger.filter((x) => x.category === c).length;
    expect([count('fixed-costs'), count('payroll'), count('owner-funding')]).toEqual([3, 3, 1]);
    expect(f.ledger.filter((x) => x.category === 'fixed-costs').every((x) => x.amount === -4_500_000)).toBe(true);
    expect(f.ledger.find((x) => x.category === 'owner-funding')!.amount).toBe(18_000_000);
    expect(ledgerSum(e.state)).toBe(f.cash);
  });

  it('kasa eksiye düşünce bir kez uyarır', () => {
    const e = createEngine(game('owner', 'x', { capital: 5_000_000, monthlyFixedCost: 20_000_000 }));
    let guard = 0;
    while (playerFinance(e.state).cash >= 0 && guard++ < 60) e.dispatch('time/advance', { days: 1 });
    expect(playerFinance(e.state).cash).toBeLessThan(0);
    for (let i = 0; i < 5; i++) e.dispatch('time/advance', { days: 1 });
    expect(e.state.inbox.filter((i) => i.subject.key === 'msg.overdrawn.subject')).toHaveLength(1);
  });

  it('serbest düzenleme yalnızca Serbest Mod’da çalışır ve deftere yazılır', () => {
    const owner = createEngine(game('owner'));
    expect(owner.dispatch('sandbox/setFinance', { cash: 1, monthlyFixedCost: 1 })).toMatchObject({ ok: false });
    const sandbox = createEngine(game('sandbox'));
    sandbox.dispatch('sandbox/setFinance', { cash: 7_000_000, monthlyFixedCost: 10 });
    expect(playerFinance(sandbox.state).cash).toBe(7_000_000);
    expect(ledgerSum(sandbox.state)).toBe(7_000_000);
    expect(sandbox.dispatch('sandbox/setFinance', { cash: NaN, monthlyFixedCost: 1 })).toMatchObject({ ok: false });
  });
});

describe('motor', () => {
  it('reddedilen ya da çöken komut durumu değiştirmez', () => {
    const e = createEngine(game());
    const before = e.state;
    expect(e.dispatch('team/updateIdentity', { ...input().team, name: '' })).toMatchObject({ ok: false });
    expect(e.state).toBe(before);

    const broken: GameSystem = { id: 'broken', onDay: (ctx) => { if (ctx.state.date === '2026-01-03') throw new Error('x'); } };
    const crashing = new GameEngine(game(), [...SYSTEMS, broken], () => '2026-02-01');
    const start = crashing.state;
    expect(() => crashing.dispatch('time/advance', { days: 5 })).toThrow('x');
    expect(crashing.state).toBe(start);
  });

  it('sonsuz olay döngüsünü keser', () => {
    const loop: GameSystem = { id: 'loop', events: { 'month:started': (p, ctx) => ctx.emit('month:started', p) } };
    const e = new GameEngine(game(), [...SYSTEMS, loop], () => '2026-02-02');
    expect(() => e.dispatch('time/advance', { until: 'nextWeekend' })).toThrow('Olay döngüsü');
  });

  it('takım adı değişince ileti düşer, yalnızca renk değişince düşmez', () => {
    const e = createEngine(game());
    e.dispatch('team/updateIdentity', { ...input().team, primaryColor: '#00aa88' });
    expect(e.state.inbox).toHaveLength(1);
    e.dispatch('team/updateIdentity', { ...input().team, name: 'Anka Racing' });
    expect(e.state.inbox.at(-1)?.body.params).toEqual({ before: 'Forece Turkiye', after: 'Anka Racing' });
  });

  it('rastgele üreteç aynı tohumla aynı diziyi verir', () => {
    const [a, b] = [seedRng('t'), seedRng('t')];
    const xs = Array.from({ length: 1000 }, () => nextRandom(a));
    expect(Array.from({ length: 1000 }, () => nextRandom(b))).toEqual(xs);
    expect(xs.every((x) => x >= 0 && x < 1)).toBe(true);
    expect(Math.abs(xs.reduce((p, c) => p + c) / 1000 - 0.5)).toBeLessThan(0.05);
  });
});
