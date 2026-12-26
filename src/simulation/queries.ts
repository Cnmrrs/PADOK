import { daysBetween, yearOf } from '../core/date';
import type { Contract, GameState, TeamFinance } from '../model/game-state';
import type { RaceWeekend, SeasonPack } from '../model/season';
import type { Team } from '../model/team';

/** Durumdan türetilen, hiçbir şeyi değiştirmeyen okumalar. */

export const playerTeam = (s: GameState): Team => s.teams[s.playerTeamId]!;
export const playerFinance = (s: GameState): TeamFinance => s.finances[s.playerTeamId]!;
export const currentSeason = (s: GameState): SeasonPack => s.seasons[yearOf(s.date)]!;
export const unreadCount = (s: GameState): number => s.inbox.filter((i) => !i.read || (i.event && !i.event.chosen)).length;

export const activeContracts = (s: GameState, teamId: string): Contract[] =>
  Object.values(s.contracts).filter(
    (c) => c.teamId === teamId && c.start <= s.date && c.end >= s.date,
  );

export const monthlyPayroll = (s: GameState, teamId: string): number =>
  Math.round(activeContracts(s, teamId).reduce((sum, c) => sum + c.annualSalary, 0) / 12);

/** Bütçe sınırına giren maaşlar: pilotlar ve en yüksek üç maaş hariçtir. */
export function monthlyStaffPayroll(s: GameState, teamId: string): number {
  const pay = activeContracts(s, teamId).filter((c) => c.job === 'staff').map((c) => c.annualSalary).sort((a, b) => b - a);
  return Math.round(pay.slice(3).reduce((n, x) => n + x, 0) / 12);
}



export type WeekendPhase = 'past' | 'live' | 'upcoming';

export const weekendPhase = (w: RaceWeekend, date: string): WeekendPhase =>
  date > w.race ? 'past' : date >= w.start ? 'live' : 'upcoming';

/** Süren ya da sıradaki yarış hafta sonu; sezon bittiyse undefined. */
export const nextWeekend = (pack: SeasonPack, date: string): RaceWeekend | undefined =>
  pack.weekends.find((w) => w.race >= date);

export const daysUntil = (from: string, to: string): number => Math.max(0, daysBetween(from, to));
