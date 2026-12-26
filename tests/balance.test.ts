import { describe, expect, it } from 'vitest';
import type { GameState } from '../src/model/game-state';
import { COMPONENTS } from '../src/model/world';
import { averageRating, teamRating } from '../src/race/performance';
import { createEngine } from '../src/simulation/create-engine';
import { catchUp, maxProjects, previewProject } from '../src/simulation/development';
import { annualForecast, capRoom, newcomerSupport } from '../src/simulation/finance';
import { createGame } from '../src/simulation/new-game';
import { input } from './helpers';

const M = 1_000_000;
const start = (teamId: string): GameState => createGame(input({ existingTeamId: teamId }), 'denge-1');
/** Aracın saha ortalamasına farkı */
const relative = (s: GameState): number => {
  const all = Object.keys(s.teams).map((id) => averageRating(teamRating(s, id)));
  return averageRating(teamRating(s, s.playerTeamId)) - all.reduce((n, x) => n + x, 0) / all.length;
};

describe('geliştirme dengesi', () => {
  it('her gerçek takımın yıllık geliri geliştirmeye pay bırakır', () => {
    const s = start('haa');
    for (const id of Object.keys(s.teams)) expect(annualForecast(s, id).net, id).toBeGreaterThan(20 * M);
  });

  it('yeni kurulan takım azalan bir destek alır; 2026’da katılan Cadillac da alır, ötekiler almaz', () => {
    const s = createGame(input(), 'denge-2');
    expect(s.playerTeamId).toBe('t1');
    const yearly = [0, 1, 2, 3, 4, 5, 6].map((n) => newcomerSupport({ ...s, date: `${Number(s.startDate.slice(0, 4)) + n}-05-01` }, 't1'));
    expect(yearly).toEqual(yearly.toSorted((a, b) => b - a));
    expect(yearly[0]).toBeGreaterThan(0);
    expect(yearly[6]).toBe(0);
    for (const id of Object.keys(s.teams)) if (id !== 't1' && id !== 'cad') expect(newcomerSupport(s, id)).toBe(0);
    const e = createEngine(s);
    e.dispatch('time/advance', { until: 'nextWeekend' });
    expect(e.state.finances.t1!.ledger.some((x) => x.category === 'newcomer' && x.amount === Math.round(yearly[0]! / 12))).toBe(true);
  });

  it('aynı para zayıf parçada daha çok kazandırır', () => {
    const s = start('haa');
    const gains = [50, 60, 72, 85, 95].map((performance) => {
      s.teams.haa!.car.parts.floor.performance = performance;
      return previewProject(s, 'haa', 'floor', 'balanced', 4 * M).gain;
    });
    expect(gains).toEqual(gains.toSorted((a, b) => b - a));
    expect(gains[1]! / gains[3]!).toBeGreaterThan(2);
    expect(gains[4]).toBeGreaterThan(0);
  });

  it('gelecek yıla ayrılan para yalnızca sahanın gerisindeki takımda daha etkilidir', () => {
    expect(catchUp(8)).toBe(1);
    expect(catchUp(-10)).toBeGreaterThan(catchUp(-4));
    expect(catchUp(-60)).toBe(catchUp(-15));
  });

  it('dipteki takımda iki yıl geliştirmeye harcamak, harcamamaktan belirgin biçimde iyi araç verir', { timeout: 60_000 }, () => {
    const play = (spend: boolean): GameState => {
      const e = createEngine(start('cad'));
      while (e.state.date < '2027-10-01') {
        const id = e.state.playerTeamId;
        for (const p of e.state.teams[id]!.projects.filter((x) => x.result)) e.dispatch('car/finishPart', { id: p.id, fit: p.result!.performance >= e.state.teams[id]!.car.parts[p.component].performance });
        for (let n = 0; spend && n < maxProjects(e.state.teams[id]!); n++) {
          const s = e.state;
          if (s.finances[id]!.cash < 25 * M || capRoom(s, id) < 6 * M) break;
          const part = COMPONENTS.filter((c) => !s.teams[id]!.projects.some((p) => p.component === c)).sort((a, b) => s.teams[id]!.car.parts[a].performance - s.teams[id]!.car.parts[b].performance)[0]!;
          if (!e.dispatch('car/startProject', { component: part, focus: 'balanced', budget: 4 * M }).ok) break;
        }
        expect(e.dispatch('time/advance', { until: 'nextWeekend' }).ok).toBe(true);
      }
      return e.state;
    };
    const spent = play(true);
    expect(relative(spent) - relative(play(false))).toBeGreaterThan(3);
    expect(spent.finances[spent.playerTeamId]!.cash).toBeGreaterThan(0);
  });
});
