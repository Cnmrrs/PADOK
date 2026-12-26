import { monthOf, yearOf } from '../core/date';
import type { GameSystem, SystemContext } from '../core/engine';
import { clamp } from '../core/random';
import { CAPPED, type GameState, type LedgerCategory } from '../model/game-state';
import type { Message } from '../model/message';
import { FACILITIES } from '../model/world';
import { TEST_DAY_COST, TEST_DAYS } from '../model/testing';
import { MONEY_LIMIT } from './new-game';
import { notify } from './notify';
import { staffSkill, uid } from './people';
import { monthlyPayroll, monthlyStaffPayroll, playerFinance } from './queries';

const M = 1_000_000;
/** Bir önceki sezonun sırasına göre yıllık ödül parası (tahmini dağılım). */
const PRIZE = [175, 165, 156, 147, 138, 129, 120, 111, 102, 93, 86, 80];
export const prizeMoney = (s: GameState, teamId: string): number => {
  const i = s.previousStandings.indexOf(teamId);
  return (PRIZE[i === -1 ? 11 : i] ?? 45) * M;
};
/** Yeni giren takımın ilk yıllardaki desteği: kariyerle kurulan takım (`t1`) ve 2026'da gride katılan Cadillac. Tutarlar oyun kurgusudur. */
const NEWCOMER = [40, 40, 35, 30, 20, 10];
export const newcomerSupport = (s: GameState, teamId: string): number =>
  teamId === 't1' || (teamId === 'cad' && s.startDate.startsWith('2026')) ? (NEWCOMER[yearOf(s.date) - yearOf(s.startDate)] ?? 0) * M : 0;
/** Desteğin ödendiği son yıl */
export const newcomerUntil = (s: GameState): number => yearOf(s.startDate) + NEWCOMER.length - 1;
export const sponsorIncome = (s: GameState, teamId: string): number => s.teams[teamId]!.sponsors.reduce((n, x) => n + x.annual, 0);
export function merchandise(s: GameState, teamId: string): number {
  const t = s.teams[teamId]!;
  return Math.round(t.reputation ** 2 * 3000 * (0.75 + t.facilities.marketing.level * 0.05) * (0.7 + staffSkill(s, teamId, 'commercialDirector') / 230));
}
export const maintenance = (s: GameState, teamId: string): number =>
  FACILITIES.reduce((n, f) => n + s.teams[teamId]!.facilities[f].level ** 1.3 * 26_000, 0) * 12;
export const TRAVEL_PER_RACE = 700_000;

/** Yıllık beklenen gelir ve gider; tahmin ekranı da rakip bütçeleri de bunu kullanır. */
export function annualForecast(s: GameState, teamId: string): { income: [LedgerCategory, number][]; costs: [LedgerCategory, number][]; net: number } {
  const f = s.finances[teamId]!;
  const t = s.teams[teamId]!;
  const income: [LedgerCategory, number][] = [
    ['prize', prizeMoney(s, teamId)], ['newcomer', newcomerSupport(s, teamId)], ['sponsor', sponsorIncome(s, teamId)], ['merchandise', merchandise(s, teamId)], ['owner-funding', f.quarterlyFunding * 4],
  ];
  const costs: [LedgerCategory, number][] = [
    ['fixed-costs', f.monthlyFixedCost * 12], ['payroll', monthlyPayroll(s, teamId) * 12], ['engine', s.engines[t.car.engineSupplierId]!.annualCost],
    ['travel', TRAVEL_PER_RACE * s.seasons[yearOf(s.date)]!.weekends.length], ['maintenance', Math.round(maintenance(s, teamId))],
    ['testing', TEST_DAY_COST * (s.seasons[yearOf(s.date)]!.rules.testDays?.value ?? TEST_DAYS)],
    ['loan', f.loans.reduce((n, l) => n + l.monthly * 12, 0)],
  ];
  return { income, costs, net: income.reduce((n, x) => n + x[1], 0) - costs.reduce((n, x) => n + x[1], 0) };
}

/** Kasaya giren ve çıkan her kuruşun geçtiği tek kapı. */
export function postLedger(ctx: SystemContext, teamId: string, category: LedgerCategory, raw: number): void {
  const amount = Math.round(raw);
  if (amount === 0) return;
  const f = ctx.state.finances[teamId];
  if (!f) throw new Error(`Finans kaydı yok: ${teamId}`);
  const before = f.cash;
  f.cash += amount;
  const totals = (f.totals[yearOf(ctx.state.date)] ??= {});
  totals[category] = (totals[category] ?? 0) + amount;
  if (teamId !== ctx.state.playerTeamId) return;
  f.ledger.push({ id: uid(ctx.state, 'l'), date: ctx.state.date, category, amount, balanceAfter: f.cash });
  ctx.emit('finance:posted', { teamId, category, amount, balanceAfter: f.cash });
  if (before >= 0 && f.cash < 0) ctx.emit('finance:overdrawn', { teamId, balance: f.cash });
}

/** Bütçe sınırına giren harcama: sabit gider, geliştirme, seyahat, bakım ve personel maaşı. */
export function cappedSpend(s: GameState, teamId: string, year: number): number {
  const f = s.finances[teamId]!;
  const totals = f.totals[year] ?? {};
  return -CAPPED.reduce((n, c) => n + (totals[c] ?? 0), 0) + (year === yearOf(s.date) ? f.cappedPayroll : 0);
}
/** Oyunda uygulanan sınır: resmî rakamın 2026 ölçeğine çevrilmiş hâli. Sınırın olmadığı yıllarda (2021 öncesi) sonsuzdur. */
export function costCap(s: GameState, year: number): number {
  const rules = s.seasons[year]!.rules;
  return Math.round(rules.costCapUsd.value * (rules.era?.capScale ?? 1)) || Infinity;
}
export const capRemaining = (s: GameState, teamId: string): number => {
  const year = yearOf(s.date);
  return costCap(s, year) - cappedSpend(s, teamId, year);
};
/** Yıl sonuna kadar zaten yapılacak sınır içi giderler düşülünce geliştirmeye kalan pay. */
export function capRoom(s: GameState, teamId: string): number {
  const f = s.finances[teamId]!;
  const months = 12 - monthOf(s.date);
  const year = yearOf(s.date);
  const races = s.seasons[year]!.weekends.filter((w) => w.race > s.date).length;
  return capRemaining(s, teamId) - months * (f.monthlyFixedCost + monthlyStaffPayroll(s, teamId) + maintenance(s, teamId) / 12) - races * TRAVEL_PER_RACE;
}
export const loanLimit = (s: GameState, teamId: string): number => {
  const owed = s.finances[teamId]!.loans.reduce((n, l) => n + l.remaining, 0);
  return Math.max(0, Math.round(s.teams[teamId]!.reputation * 0.9) * M - owed);
};
export const LOAN_RATE = 0.09;
export const LOAN_MONTHS = 24;

const isAmount = (n: number, max = MONEY_LIMIT): boolean => Number.isSafeInteger(n) && n > 0 && n <= max;

export const financeSystem: GameSystem = {
  id: 'finance',
  events: {
    'month:started': ({ date }, ctx) => {
      const { state } = ctx;
      const quarter = (monthOf(date) - 1) % 3 === 0;
      for (const [teamId, f] of Object.entries(state.finances)) {
        const team = state.teams[teamId]!;
        if (quarter) postLedger(ctx, teamId, 'owner-funding', f.quarterlyFunding);
        postLedger(ctx, teamId, 'prize', prizeMoney(state, teamId) / 12);
        postLedger(ctx, teamId, 'newcomer', newcomerSupport(state, teamId) / 12);
        postLedger(ctx, teamId, 'sponsor', sponsorIncome(state, teamId) / 12);
        postLedger(ctx, teamId, 'merchandise', merchandise(state, teamId) / 12);
        postLedger(ctx, teamId, 'fixed-costs', -f.monthlyFixedCost);
        postLedger(ctx, teamId, 'payroll', -monthlyPayroll(state, teamId));
        f.cappedPayroll += monthlyStaffPayroll(state, teamId);
        postLedger(ctx, teamId, 'engine', -state.engines[team.car.engineSupplierId]!.annualCost / 12);
        postLedger(ctx, teamId, 'maintenance', -maintenance(state, teamId) / 12);
        for (const loan of f.loans) {
          const interest = Math.round((loan.remaining * loan.annualRate) / 12);
          const capital = Math.min(loan.remaining, loan.monthly - interest);
          postLedger(ctx, teamId, 'interest', -interest);
          postLedger(ctx, teamId, 'loan', -capital);
          loan.remaining -= capital;
        }
        f.loans = f.loans.filter((l) => l.remaining > 0);
      }
    },
    'race:finished': (_p, ctx) => {
      for (const teamId of Object.keys(ctx.state.teams)) postLedger(ctx, teamId, 'travel', -TRAVEL_PER_RACE);
    },
  },
  commands: {
    'sandbox/setFinance': ({ cash, monthlyFixedCost }, ctx) => {
      if (ctx.state.mode !== 'sandbox') return { key: 'error.sandboxOnly' };
      const valid = (n: number) => Number.isSafeInteger(n) && Math.abs(n) <= MONEY_LIMIT;
      if (!valid(cash) || !valid(monthlyFixedCost) || monthlyFixedCost < 0) return { key: 'error.money' };
      const f = playerFinance(ctx.state);
      f.monthlyFixedCost = monthlyFixedCost;
      postLedger(ctx, ctx.state.playerTeamId, 'adjustment', cash - f.cash);
      return undefined;
    },
    'finance/loan': ({ amount }, ctx): Message | undefined => {
      const { state } = ctx;
      if (!isAmount(amount)) return { key: 'error.money' };
      if (amount > loanLimit(state, state.playerTeamId)) return { key: 'error.loanLimit' };
      const r = LOAN_RATE / 12;
      const monthly = Math.ceil((amount * r) / (1 - (1 + r) ** -LOAN_MONTHS));
      playerFinance(state).loans.push({ id: ctx.newId('n'), principal: amount, remaining: amount, monthly, annualRate: LOAN_RATE });
      postLedger(ctx, state.playerTeamId, 'loan', amount);
      return undefined;
    },
    'finance/setFactory': ({ monthly }, ctx): Message | undefined => {
      // Fabrika gideri kadro büyüklüğüdür; bir seferde en fazla %15 değişir.
      const f = playerFinance(ctx.state);
      if (!isAmount(monthly, 40 * M)) return { key: 'error.money' };
      const last = ctx.state.eventCooldowns.factory;
      if (last && last > ctx.state.date) return { key: 'error.factoryCooldown', params: { date: { date: last } } };
      const next = Math.round(clamp(monthly, f.monthlyFixedCost * 0.85, f.monthlyFixedCost * 1.15));
      if (next < 1.5 * M) return { key: 'error.money' };
      const cut = next < f.monthlyFixedCost;
      f.monthlyFixedCost = next;
      ctx.state.eventCooldowns.factory = new Date(Date.parse(ctx.state.date) + 90 * 86_400_000).toISOString().slice(0, 10);
      notify(ctx, 'finance', 'msg.factory.subject', cut ? 'msg.factory.cut' : 'msg.factory.grow', { amount: { money: next } });
      return undefined;
    },
  },
};
