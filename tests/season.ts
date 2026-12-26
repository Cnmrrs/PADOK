import { expect } from 'vitest';
import type { GameEngine } from '../src/core/engine';
import { findStateProblems } from '../src/database/validate';
import { teamStandings } from '../src/simulation/standings';

/** Sezonları oynar; her yıl sonunda sonuç, kadro, kasa ve kimlik tutarlılığına bakar. */
export function play(e: GameEngine, years: number): void {
  const first = Number(e.state.date.slice(0, 4));
  for (let y = first; y < first + years; y++) {
    while (e.state.date < `${y + 1}-01-01`) {
      if (e.state.jobOffers) e.dispatch('career/takeJob', { teamId: e.state.jobOffers[0]!.teamId });
      expect(e.state.over ?? null).toBeNull();
      const r = e.dispatch('time/advance', { until: 'nextWeekend' });
      if (!r.ok) throw new Error(JSON.stringify(r.reason));
    }
    const s = e.state;
    expect(findStateProblems(s)).toEqual([]);
    expect(s.results[y]).toHaveLength(s.seasons[y]!.weekends.length);
    const total = teamStandings(s, y).reduce((n, r) => n + r.points, 0);
    // Kapatılan her yarış, sınıflandırılan araçlar kadar puan dağıtır; en çok %15'i arızalar yüzünden boşta kalabilir.
    const pack = s.seasons[y]!;
    const full = pack.weekends.reduce((n, w) => n + pack.rules.racePoints.value.reduce((a, b) => a + b, 0) + (w.sprint ? pack.rules.sprintPoints.value.reduce((a, b) => a + b, 0) : 0), 0);
    expect(total).toBeGreaterThan(full * 0.85);
    expect(s.results[y]!.every((r) => r.rows.length === Object.keys(s.teams).length * 2)).toBe(true);
    // Oyuncunun kadrosunu oyuncu kurar; rakiplerin koltukları boş kalamaz.
    for (const id of Object.keys(s.teams)) {
      expect(Number.isSafeInteger(s.finances[id]!.cash), id).toBe(true);
      if (id === s.playerTeamId) continue;
      const seats = Object.values(s.contracts).filter((c) => c.teamId === id && ['lead', 'second', 'equal'].includes(c.job) && c.start <= s.date && c.end >= s.date);
      expect(seats, `${id} ${s.date}`).toHaveLength(2);
    }
    const mine = s.finances[s.playerTeamId]!;
    expect(mine.ledger.reduce((n, x) => n + x.amount, 0)).toBe(mine.cash);
    const ids = s.inbox.map((i) => i.id);
    expect(new Set(ids).size).toBe(ids.length);
  }
}
