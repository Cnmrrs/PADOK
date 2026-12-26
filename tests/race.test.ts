import { describe, expect, it } from 'vitest';
import { circuitOf } from '../src/data/circuits';
import { SEASON_2026 } from '../src/data/season-2026';
import { parseRadio } from '../src/race/radio';
import { RaceSim, type RaceInput } from '../src/race/race-sim';
import { strategyOptions } from '../src/race/strategy';
import { Track } from '../src/race/track';
import { rainAt } from '../src/race/weather';
import { createEngine } from '../src/simulation/create-engine';
import { createGame } from '../src/simulation/new-game';
import { raceInputFor, validPlan } from '../src/simulation/weekend';
import { input } from './helpers';

/** Verilen takvim sırasındaki yarışın girdisi; hafta sonunun kendisi de döner. */
function weekendEngine(seed: string, team = 'haa') {
  const e = createEngine(createGame({ ...input({ mode: 'principal' }), existingTeamId: team }, seed));
  // İlk durak sezon öncesi testlerdir.
  while (!e.state.weekend) e.dispatch('time/advance', { until: 'nextWeekend' });
  return e;
}
function raceInput(seed: string): RaceInput {
  const e = weekendEngine(seed);
  e.dispatch('weekend/assistant', {});
  e.dispatch('weekend/qualify', { risk: {} });
  return raceInputFor(e.state, e.state.weekend!, false);
}
const run = (i: RaceInput): RaceSim => RaceSim.replay(i, []);
const POINTS = [25, 18, 15, 12, 10, 8, 6, 4, 2, 1];

describe('yarış motoru', () => {
  const base = raceInput('race-a');

  it('kalkıştan önce hiçbir olay göstermez', () => {
    const sim = new RaceSim(base);
    expect([sim.events.length, sim.flag, sim.time]).toEqual([0, 'green', 0]);
    expect(sim.order.map((c) => c.position)).toEqual(sim.order.map((_, i) => i + 1));
    expect(sim.order.map((c) => c.input.grid)).toEqual([...base.cars].map((c) => c.grid).sort((a, b) => a - b));
  });

  it('aynı girdi aynı sonucu, başka tohum başka yarışı verir', () => {
    const a = run(base).classify(POINTS);
    expect(run(base).classify(POINTS)).toEqual(a);
    expect(run({ ...base, seed: 'other' }).classify(POINTS)).not.toEqual(a);
  });

  it('oyun içinde verilen emirler kayıttan birebir üretilir', () => {
    const sim = new RaceSim(base);
    const me = sim.cars.find((c) => c.input.isPlayer)!.input.driverId;
    while (!sim.finished) {
      if (sim.tick === 200) sim.give(me, { kind: 'pace', value: 2 });
      if (sim.tick === 900) sim.give(me, { kind: 'autoPit', value: false });
      if (sim.tick === 2400) sim.give(me, { kind: 'pit', compound: 'hard' });
      sim.step();
    }
    const again = RaceSim.replay(base, sim.log);
    expect(sim.log.length).toBe(3);
    expect(again.classify(POINTS)).toEqual(sim.classify(POINTS));
    expect(again.events).toEqual(sim.events);
  });

  it('sınıflandırma tutarlıdır: sıralar, puanlar ve dışarıda kalanlar', () => {
    for (const seed of ['s1', 's2', 's3', 's4', 's5', 's6']) {
      const sim = run({ ...base, seed });
      const rows = sim.classify(POINTS).rows;
      expect(rows.map((r) => r.position)).toEqual(rows.map((_, i) => i + 1));
      expect(new Set(rows.map((r) => r.driverId)).size).toBe(base.cars.length);
      const scored = rows.filter((r) => r.points > 0);
      expect(scored.map((r) => r.points)).toEqual(POINTS.slice(0, scored.length));
      expect(sim.time).toBeLessThan(base.laps * base.circuit.baseLap * 2.2);
    }
  });

  it('hızlı araç ortalamada öne geçer, ama her yarışı kazanmaz', () => {
    const target = base.cars[10]!;
    const quick = { ...base, cars: base.cars.map((c) => (c === target ? { ...c, lapTime: Math.min(...base.cars.map((x) => x.lapTime)) - 0.15 } : c)) };
    const place = (i: RaceInput) => Array.from({ length: 8 }, (_, k) => run({ ...i, seed: `q${k}` }).classify(POINTS).rows.find((r) => r.driverId === target.driverId)!.position);
    const mean = (x: number[]) => x.reduce((a, b) => a + b) / x.length;
    const fast = place(quick);
    expect(mean(fast)).toBeLessThan(mean(place(base)) - 2);
    expect(new Set(fast).size).toBeGreaterThan(1);
  });

  it('ıslak yarışta araçlar yağmur lastiği kullanır', () => {
    const wet = { ...base, weather: { ...base.weather, startWetness: 0.75, points: base.weather.points.map((p) => ({ ...p, rain: 0.8 })) } };
    const sim = new RaceSim(wet);
    expect(sim.cars.every((c) => c.compound === 'wet' || c.compound === 'inter')).toBe(true);
    expect(rainAt(wet.weather, 600)).toBeGreaterThan(0.5);
  });
});

describe('pistler ve strateji', () => {
  it.each(SEASON_2026.weekends.map((w) => [w.code, w] as const))('%s çizimi ve strateji seçenekleri geçerlidir', (code) => {
    const c = circuitOf(code);
    const track = new Track(c);
    expect(Math.abs(track.length / (c.km * 1000) - 1)).toBeLessThan(0.02);
    expect([...track.xs, ...track.ys, ...track.speeds].every(Number.isFinite)).toBe(true);
    const phases = Array.from({ length: 40 }, (_, i) => track.index(i / 40));
    expect(phases.every((x, i) => i === 0 || x > phases[i - 1]!)).toBe(true);
    const plans = strategyOptions(c, c.laps);
    expect(plans.length).toBeGreaterThan(2);
    expect(plans.every((p) => validPlan(p.plan, c.laps))).toBe(true);
  });
});

describe('telsiz', () => {
  it.each([
    ['Lastikleri koru, biraz yavaşla', { order: { kind: 'pace', value: -1 } }],
    ['lastikler nasıl', { ask: 'tyres' }],
    ['Bu tur pite gel, sert tak', { order: { kind: 'pit', compound: 'hard' } }],
    ['box box', { order: { kind: 'pit', compound: 'medium' } }],
    ['pite girme, dışarıda kal', { order: { kind: 'pit', compound: null } }],
    ['Takım arkadaşına yol ver', { order: { kind: 'team', value: 'letPass' } }],
    ['Şimdi bas!', { order: { kind: 'pace', value: 1 } }],
    ['yağmur geliyor mu, hava nasıl', { ask: 'weather' }],
    ['yakıt tasarrufu yap', { order: { kind: 'fuel', value: -1 } }],
    ['Harika gidiyorsun', { talk: 'praise' }],
    ['save the tyres', { order: { kind: 'pace', value: -1 } }],
    ['asdf qwe', null],
    ['', null],
  ])('"%s" doğru anlaşılır', (text, want) => {
    expect(parseRadio(text, 'medium')).toEqual(want);
  });
});

describe('hafta sonu komutları', () => {
  it('antrenman, ayar, sıralama ve yarış sırayla işler; sıra dışı komutları reddeder', () => {
    const e = weekendEngine('w1');
    const [a, b] = e.state.weekend!.lineups[e.state.playerTeamId]!;
    const { laps } = circuitOf(e.state.weekend!.circuit);
    expect(e.dispatch('weekend/finish', { log: [] }).ok).toBe(false);
    expect(e.dispatch('weekend/practice', { focus: { [a]: 'setup', [b]: 'racePace' } }).ok).toBe(true);
    expect(e.dispatch('weekend/setPlan', { driverId: a, plan: [{ compound: 'soft', until: laps }] }).ok).toBe(false);
    expect(e.dispatch('weekend/setPlan', { driverId: a, plan: [{ compound: 'medium', until: 20 }, { compound: 'hard', until: laps }] }).ok).toBe(true);
    expect(e.dispatch('weekend/qualify', { risk: { [a]: 'max' } }).ok).toBe(true);
    expect(e.dispatch('weekend/setSetup', { driverId: a, setup: e.state.weekend!.drivers[a]!.setup }).ok).toBe(false);
    expect(raceInputFor(e.state, e.state.weekend!, false).cars.find((c) => c.driverId === a)!.plan[0]!.compound).toBe('medium');
    expect(e.dispatch('weekend/finish', { log: [] }).ok).toBe(true);
    expect(e.state.results[2026]).toHaveLength(1);
    expect(e.dispatch('weekend/finish', { log: [] }).ok).toBe(false);
  });

  it('oynanan yarış ile ekibe bırakılan yarış aynı motordan çıkar', () => {
    const [a, b] = [weekendEngine('w2'), weekendEngine('w2')];
    a.dispatch('weekend/auto', {});
    b.dispatch('weekend/assistant', {});
    b.dispatch('weekend/qualify', { risk: {} });
    b.dispatch('weekend/finish', { log: [] });
    expect(b.state.results[2026]![0]!.rows).toEqual(a.state.results[2026]![0]!.rows);
  });
});
