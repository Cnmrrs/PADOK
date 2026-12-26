import { describe, expect, it } from 'vitest';
import { circuitOf, layoutOf } from '../src/data/circuits';
import { debutsIn, realChampions } from '../src/data/history';
import { availableSeasons, getSeasonPack, seasonWorld } from '../src/data/seasons';
import { findStateProblems } from '../src/database/validate';
import { RaceSim, type RaceInput } from '../src/race/race-sim';
import { runQualifying } from '../src/race/quali-sim';
import { strategyOptions } from '../src/race/strategy';
import { Track } from '../src/race/track';
import { isDry } from '../src/race/tyres';
import { MODERN_ERA } from '../src/model/season';
import { createEngine } from '../src/simulation/create-engine';
import { costCap } from '../src/simulation/finance';
import { createGame } from '../src/simulation/new-game';
import { eraFor, raceInputFor, scoring, validPlan } from '../src/simulation/weekend';
import { input } from './helpers';

const PAST = availableSeasons().filter((y) => y < 2026);
const past = (y: number, seed = `h${y}`, team = seasonWorld(y).teams.at(-1)!.id) => createEngine(createGame({ ...input({ mode: 'principal', seasonYear: y }), existingTeamId: team }, seed));
/** Hafta sonu başlayana kadar ilerler; araya giren haberler ilerlemeyi durdurabilir. */
function toWeekend(e: ReturnType<typeof past>): void {
  do {
    const r = e.dispatch('time/advance', { until: 'nextWeekend' });
    if (!r.ok) throw new Error(JSON.stringify(r.reason));
  } while (e.state.weekend?.stage !== 'practice');
}
function race(y: number): { e: ReturnType<typeof past>; i: RaceInput } {
  const e = past(y);
  toWeekend(e);
  e.dispatch('weekend/assistant', {});
  e.dispatch('weekend/qualify', { risk: {} });
  return { e, i: raceInputFor(e.state, e.state.weekend!, false) };
}
const dry = (i: RaceInput): RaceInput => ({ ...i, weather: { ...i.weather, startWetness: 0, points: i.weather.points.map((p) => ({ ...p, rain: 0 })) } });
const run = (i: RaceInput): RaceSim => RaceSim.replay(i, []);

describe('geçmiş sezon verisi', () => {
  it('2000-2026 arasındaki her yıl vardır; bilinen şampiyonlar doğrudur', () => {
    expect(availableSeasons()).toEqual(Array.from({ length: 27 }, (_, i) => 2000 + i));
    expect(realChampions(2000)).toEqual({ driver: 'Michael Schumacher', team: 'Ferrari' });
    expect(realChampions(2009)).toEqual({ driver: 'Jenson Button', team: 'Brawn' });
    expect(realChampions(2021)).toEqual({ driver: 'Max Verstappen', team: 'Mercedes' });
    expect(realChampions(2026)).toBeNull();
    expect(getSeasonPack(2004).weekends).toHaveLength(18);
    expect(getSeasonPack(2020).weekends).toHaveLength(17);
  });

  it.each(PAST)('%i dünyası kurulur ve tutarlıdır', (y) => {
    const pack = getSeasonPack(y);
    const world = seasonWorld(y);
    expect(new Set(pack.weekends.map((w) => w.id)).size).toBe(pack.weekends.length);
    expect(pack.weekends.every((w) => /^[A-Z]{3}$/.test(w.code) && w.name && w.start < w.race && w.race.startsWith(String(y)))).toBe(true);
    expect([...pack.weekends].sort((a, b) => a.race.localeCompare(b.race))).toEqual(pack.weekends);
    expect(pack.rules.entries.value.teams).toBe(world.teams.length);
    expect(world.previousOrder.slice().sort()).toEqual(world.teams.map((t) => t.id).sort());
    const s = past(y).state;
    expect(findStateProblems(s)).toEqual([]);
    expect(Object.keys(s.teams)).toHaveLength(world.teams.length);
    expect(new Set(Object.values(s.teams).map((t) => t.code)).size).toBe(world.teams.length);
    const names = Object.values(s.people).map((p) => p.name);
    for (const t of world.teams) for (const d of t.drivers) expect(names, d.name).toContain(d.name);
  });

  it.each([...new Set(PAST.flatMap((y) => getSeasonPack(y).weekends.map(layoutOf)))])('%s yerleşimi çizilebilir ve her dönemde stratejisi vardır', (code) => {
    const c = circuitOf(code);
    const track = new Track(c);
    // Indianapolis çizimi resmî uzunluktan %3 kısadır; yalnızca görünümü etkiler.
    expect(Math.abs(track.length / (c.km * 1000) - 1)).toBeLessThan(code === 'IND' ? 0.035 : 0.02);
    expect([...track.xs, ...track.ys, ...track.speeds].every(Number.isFinite)).toBe(true);
    for (const y of PAST.filter((x) => getSeasonPack(x).weekends.some((w) => layoutOf(w) === code))) {
      const era = getSeasonPack(y).rules.era!;
      const plans = strategyOptions(c, c.laps, 1, era);
      expect(plans.length, `${code} ${y}`).toBeGreaterThan(1);
      expect(plans.every((p) => validPlan(p.plan, c.laps, era)), `${code} ${y}`).toBe(true);
    }
  });

  it('gerçek çaylaklar kendi yıllarında gelir', () => {
    expect(debutsIn(2007).map((d) => d.name)).toContain('Lewis Hamilton');
    expect(debutsIn(2014).map((d) => d.name)).toContain('Max Verstappen');
    expect(debutsIn(2026)).toEqual([]);
  });

  it('verisi olmayan yıldan kariyer başlamaz', () => {
    expect(() => createGame(input({ seasonYear: 1999 }), 'x')).toThrow();
    expect(() => createGame(input({ seasonYear: 2027 }), 'x')).toThrow();
  });

  it('kendi takımın geçmiş sezona da eklenir', () => {
    const s = createGame(input({ seasonYear: 2008 }), 'own');
    expect(Object.keys(s.teams)).toHaveLength(seasonWorld(2008).teams.length + 1);
    expect(findStateProblems(s)).toEqual([]);
  });
});

describe('dönem kuralları', () => {
  it('2004: yakıt depoyu aşmaz, herkes ikmal yapar ve kimsenin yakıtı bitmez', () => {
    const { i } = race(2004);
    for (const seed of ['a', 'b', 'c']) {
      const sim = new RaceSim({ ...dry(i), seed });
      while (!sim.finished) {
        sim.step();
        for (const c of sim.cars) if (c.fuel > 0.69) throw new Error(`${c.input.name} ${c.fuel}`);
      }
      const done = sim.cars.filter((c) => c.status === 'finished');
      expect(done.every((c) => c.stops >= 1)).toBe(true);
      expect(sim.events.filter((x) => x.kind === 'fuel')).toEqual([]);
      expect(sim.events.filter((x) => x.kind === 'vsc')).toEqual([]);
      expect(sim.cars.every((c) => c.battery === 0)).toBe(true);
    }
  });

  it('ikmalde pit kararı oyuncudayken de yakıt bitmeden pite girilir', () => {
    const { i } = race(2004);
    const base = dry(i);
    const me = base.cars.find((c) => c.isPlayer)!;
    // Arızasız tek araçla, yalnızca yakıt kuralı sınanır.
    const sim = RaceSim.replay({ ...base, cars: [{ ...me, failure: 0, consistency: 100, grid: 1 }] }, [{ tick: 0, driverId: me.driverId, order: { kind: 'autoPit', value: false } }]);
    const car = sim.car(me.driverId)!;
    if (car.status === 'finished') expect(car.stops).toBeGreaterThan(0);
    expect(sim.events.some((x) => x.kind === 'fuel')).toBe(false);
  });

  it('2005: kuru yarışta duraklar lastiği değiştirmez, oyuncu istese bile', () => {
    const { i } = race(2005);
    const base = dry(i);
    const me = base.cars.find((c) => c.isPlayer)!;
    const other = me.plan[0]!.compound === 'hard' ? 'soft' : 'hard';
    const sim = RaceSim.replay(base, [{ tick: 1500, driverId: me.driverId, order: { kind: 'pit', compound: other } }]);
    expect(sim.cars.some((c) => c.stops > 0)).toBe(true);
    for (const c of sim.cars) {
      expect(c.used).toHaveLength(1);
      if (c.status === 'finished') expect(c.tyreAge).toBe(c.lapsDone);
    }
  });

  it('iki hamur zorunluluğu 2007 ile başlar', () => {
    const { i: a } = race(2004);
    const { i: b } = race(2008);
    const single = (x: RaceInput): RaceInput => ({ ...dry(x), cars: x.cars.map((c) => ({ ...c, plan: [{ compound: 'hard' as const, until: Math.floor(x.laps / 2) }, { compound: 'hard' as const, until: x.laps }] })) });
    expect(run(single(a)).cars.some((c) => c.status === 'disqualified')).toBe(false);
    expect(validPlan([{ compound: 'hard', until: 30 }, { compound: 'hard', until: 60 }], 60, a.era)).toBe(true);
    expect(validPlan([{ compound: 'hard', until: 30 }, { compound: 'hard', until: 60 }], 60, b.era)).toBe(false);
    // Depoya sığmayan stint kabul edilmez.
    expect(validPlan([{ compound: 'hard', until: 45 }, { compound: 'soft', until: 60 }], 60, a.era)).toBe(false);
    expect(run(dry(b)).cars.filter((c) => c.status === 'finished').every((c) => new Set(c.used.filter(isDry)).size >= 2)).toBe(true);
  });

  it('puanlar: 2002, 2014 finali ve en hızlı tur', () => {
    const points = (y: number, last = false) => {
      const e = past(y);
      const w = e.state.seasons[y]!.weekends.at(last ? -1 : 0)!;
      return scoring(e.state, { id: w.id, year: y } as never, false);
    };
    expect(points(2002)).toEqual({ points: [10, 6, 4, 3, 2, 1], fastestLap: false });
    expect(points(2014).points[0]).toBe(25);
    expect(points(2014, true).points).toEqual([50, 36, 30, 24, 20, 16, 12, 8, 4, 2]);
    expect(points(2022).fastestLap).toBe(true);
    const sim = run(race(2022).i);
    const plain = sim.classify([25, 18]);
    const bonus = sim.classify([25, 18], true);
    const extra = bonus.rows.filter((r, k) => r.points !== plain.rows[k]!.points);
    const holder = plain.rows.find((r) => r.driverId === plain.fastestLapDriver)!;
    expect(extra.map((r) => r.driverId)).toEqual(holder.position <= 10 && holder.status === 'finished' ? [holder.driverId] : []);
  });

  it('yarıştaki kısaltmalar her sezonda tektir', () => {
    for (const y of [2000, 2004, 2005, 2012, 2021]) {
      const codes = race(y).i.cars.map((c) => c.code);
      expect(new Set(codes).size, codes.join()).toBe(codes.length);
    }
    expect(race(2004).i.cars.map((c) => c.code)).toEqual(expect.arrayContaining(['MSC', 'RSC']));
  });

  it('sıralama biçimi döneme uyar', () => {
    const { e, i } = race(2004);
    const grid = e.state.weekend!.qualifying!;
    expect(grid.every((q) => q.times[0] !== null && q.times[1] === null && q.times[2] === null)).toBe(true);
    expect(grid.map((q) => q.times[0]!)).toEqual(grid.map((q) => q.times[0]!).sort((a, b) => a - b));
    const cars = i.cars.map((c) => ({ driverId: c.driverId, teamId: c.teamId, lapTime: c.lapTime, consistency: 80, wet: 80, risk: 'normal' as const }));
    const best = (f: 'hour' | 'single-lap') => runQualifying('q', i.circuit, dry(i).weather, cars, f).reduce((n, q) => n + q.times[0]!, 0);
    expect(best('hour')).toBeLessThan(best('single-lap'));
  });

  it('2021 sprinti yarışın ızgarasını kurar, 2023 sprinti kurmaz', () => {
    for (const [y, next] of [[2021, 'race'], [2023, 'qualifying']] as const) {
      const e = past(y);
      do {
        toWeekend(e);
        if (!e.state.weekend!.sprint) e.dispatch('weekend/auto', {});
      } while (!e.state.weekend!.sprint);
      e.dispatch('weekend/qualify', { risk: {} });
      expect(e.dispatch('weekend/finish', { log: [] }).ok).toBe(true);
      const w = e.state.weekend!;
      expect(w.stage).toBe(next);
      if (y === 2021) expect(w.qualifying!.map((q) => q.driverId)).toEqual(w.sprintResult!.rows.map((r) => r.driverId));
      expect(e.dispatch('weekend/auto', {}).ok).toBe(true);
      expect(e.state.results[y]!.at(-1)!.rows).toHaveLength(Object.keys(e.state.teams).length * 2);
    }
  });

  it('bütçe sınırı 2021’de başlar; 2026’nın kuralları değişmez', () => {
    expect(costCap(past(2020).state, 2020)).toBe(Infinity);
    expect(costCap(past(2021).state, 2021)).toBe(Math.round((145 * 215e6) / 135));
    // Sınır, sabit giderin üstünde kalmalı; yoksa ceza kaçınılmaz olur.
    for (const y of [2021, 2022, 2025]) {
      const s = past(y).state;
      for (const id of Object.keys(s.teams)) expect(s.finances[id]!.monthlyFixedCost * 12, `${y} ${id}`).toBeLessThan(costCap(s, y) * 0.7);
    }
    expect(eraFor(past(2026).state, 2026)).toEqual(MODERN_ERA);
  });
});
