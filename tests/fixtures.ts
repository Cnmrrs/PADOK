import { SEASON_2026 } from '../src/data/season-2026';
import type { RawState } from '../src/database/migrations';

/** Faz 1'de yayımlanan v1 kaydının biçimi. Kullanıcıların elinde olabilir, değiştirilmez. */
export function v1Save(mode: 'owner' | 'principal' | 'sandbox' = 'principal'): RawState {
  const principal = mode === 'principal';
  return structuredClone({
    schemaVersion: 1, careerId: 'old-1', mode, date: '2026-04-10', startDate: '2026-01-01', rng: { s: 123456 }, nextId: 6, playerId: 'p1', playerTeamId: 't1',
    teams: { t1: { id: 't1', isPlayer: true, name: 'Forece Turkiye', code: 'FOR', nationality: 'TR', headquarters: 'İstanbul', primaryColor: '#c8102e', secondaryColor: '#f4f4f2' } },
    people: { p1: { id: 'p1', name: 'Deniz Işık', nationality: 'TR', role: principal ? 'principal' : 'owner', isPlayer: true } },
    contracts: principal ? { c1: { id: 'c1', personId: 'p1', teamId: 't1', annualSalary: 1_800_000, start: '2026-01-01', end: '2028-12-31' } } : {},
    finances: { t1: { cash: 43_500_000, monthlyFixedCost: 4_500_000, quarterlyFunding: principal ? 18_000_000 : 0, ledger: [
      { id: 'l1', date: '2026-01-01', category: 'opening', amount: 48_000_000, balanceAfter: 48_000_000 },
      { id: 'l2', date: '2026-02-01', category: 'fixed-costs', amount: -4_500_000, balanceAfter: 43_500_000 },
    ] } },
    seasons: { 2026: SEASON_2026 },
    inbox: [{ id: 'i1', date: '2026-01-01', topic: 'career', subject: { key: 'msg.welcome.subject', params: { team: 'Forece Turkiye' } }, body: { key: `msg.welcome.${mode}`, params: { player: 'Deniz Işık', opening: { money: 48_000_000 }, quarterly: { money: 18_000_000 } } }, read: false }],
  }) as unknown as RawState;
}
