import type { GameState } from '../model/game-state';
import type { ResultRow } from '../model/world';

export interface StandingRow { id: string; teamId: string; points: number; wins: number; podiums: number; position: number; best: number[] }

/** Puan eşitliğinde en iyi dereceler sırayla karşılaştırılır. */
function rank(rows: StandingRow[], fallback: string[]): StandingRow[] {
  rows.sort((a, b) => {
    if (a.points !== b.points) return b.points - a.points;
    for (let i = 0; i < 24; i++) if ((a.best[i] ?? 0) !== (b.best[i] ?? 0)) return (b.best[i] ?? 0) - (a.best[i] ?? 0);
    return fallback.indexOf(a.teamId) - fallback.indexOf(b.teamId) || a.id.localeCompare(b.id, 'en', { numeric: true });
  });
  rows.forEach((r, i) => (r.position = i + 1));
  return rows;
}
const count = (row: StandingRow, r: ResultRow): void => {
  if (r.status !== 'finished') return;
  row.best[r.position - 1] = (row.best[r.position - 1] ?? 0) + 1;
  if (r.position === 1) row.wins++;
  if (r.position <= 3) row.podiums++;
};
const blank = (id: string, teamId: string): StandingRow => ({ id, teamId, points: 0, wins: 0, podiums: 0, position: 0, best: [] });

export function driverStandings(s: GameState, year: number, upTo = Infinity): StandingRow[] {
  const rows = new Map<string, StandingRow>();
  for (const c of Object.values(s.contracts)) {
    if (['lead', 'equal', 'second'].includes(c.job) && c.start <= `${year}-12-31` && c.end >= `${year}-01-01` && yearNow(s, year, c.start, c.end)) rows.set(c.personId, blank(c.personId, c.teamId));
  }
  for (const race of (s.results[year] ?? []).filter((r) => r.round <= upTo)) {
    for (const [session, main] of [[race.sprint, false], [race, true]] as const) {
      for (const r of session?.rows ?? []) {
        const row = rows.get(r.driverId) ?? blank(r.driverId, r.teamId);
        row.teamId = r.teamId;
        row.points += r.points;
        if (main) count(row, r);
        rows.set(r.driverId, row);
      }
    }
  }
  return rank([...rows.values()], s.previousStandings);
}
/** Yalnızca o yılın bugüne düşen kadrosu sayılır; ayrılmış pilot sonuç aldıysa zaten listededir. */
const yearNow = (s: GameState, year: number, start: string, end: string): boolean =>
  s.date.startsWith(String(year)) ? start <= s.date && end >= s.date : start <= `${year}-12-31` && end >= `${year}-12-31`;

export function teamStandings(s: GameState, year: number, upTo = Infinity): StandingRow[] {
  const rows = new Map(Object.keys(s.teams).map((id) => [id, blank(id, id)]));
  for (const race of (s.results[year] ?? []).filter((r) => r.round <= upTo)) {
    for (const r of race.sprint?.rows ?? []) rows.get(r.teamId)!.points += r.points;
    for (const r of race.rows) {
      const row = rows.get(r.teamId)!;
      row.points += r.points;
      count(row, r);
    }
  }
  for (const row of rows.values()) row.points -= s.teams[row.id]!.pointsDeduction[year] ?? 0;
  return rank([...rows.values()], s.previousStandings);
}
export const teamPosition = (s: GameState, teamId: string, year: number): number =>
  teamStandings(s, year).find((r) => r.id === teamId)?.position ?? 0;
