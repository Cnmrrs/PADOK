import { addDays, daysBetween, yearOf } from '../core/date';
import type { GameSystem, SystemContext } from '../core/engine';
import { chance, clamp, range } from '../core/random';
import { seedRng } from '../core/rng';
import { circuitOf, layoutOf, type Circuit } from '../data/circuits';
import type { GameState } from '../model/game-state';
import type { Message } from '../model/message';
import { EFFORTS, PROGRAMMES, TEST_DAYS, TEST_DAY_COST, type CarKnowledge, type Effort, type PreSeason, type Programme, type TestPlan, type TestRun } from '../model/testing';
import { COMPONENTS, type ComponentId } from '../model/world';
import { carDelta, circuitRating, driverDelta, teamRating } from '../race/performance';
import { postLedger } from './finance';
import { notify } from './notify';
import { available, changeConfidence, staffSkill, teamDrivers } from './people';
import { lineup } from './weekend';

export const TEST_REPAIR = 350_000;
/** Bir seansta hedeflenen yol, km */
const SESSION_KM = 330;
export const EFFORT: Record<Effort, { laps: number; risk: number; fatigue: number }> = {
  careful: { laps: 0.8, risk: 0.4, fatigue: 3 }, normal: { laps: 1, risk: 1, fatigue: 5 }, push: { laps: 1.18, risk: 2, fatigue: 10 },
};
/** Programların taşıdığı yakıtın tur başına cezası, tur süresinin oranı */
const FUEL: Record<Programme, [number, number]> = { mileage: [0.018, 0.028], aero: [0.012, 0.02], setup: [0.002, 0.009], race: [0.022, 0.034] };
/** Mühendislerin kendi planı: her alana sırayla bakılır. */
const CREW: [Programme, Programme][] = [['mileage', 'setup'], ['aero', 'race'], ['mileage', 'aero'], ['setup', 'race']];

/** Seansta duracak kadar ciddi arıza olasılığı. */
export const faultRisk = (reliability: number, effort: Effort): number => clamp((100 - reliability) * 0.0072, 0.03, 0.4) * EFFORT[effort].risk;
/** Bir turun ne kadar öğrettiği: pilotun geri bildirimi, mühendis ve simülatör. */
export const testQuality = (s: GameState, teamId: string, driverId: string): number =>
  clamp((s.people[driverId]!.driver!.feedback * 0.5 + staffSkill(s, teamId, 'raceEngineer') * 0.35 + s.teams[teamId]!.facilities.simulator.level * 1.5) / 100, 0.3, 1);

export function crewPlan(s: GameState, teamId: string, day: number): TestPlan[] {
  const drivers = lineup(s, teamId, new Set());
  return drivers.length === 0 ? [] : CREW[day % CREW.length]!.map((programme, i) => ({ driverId: drivers[(i + day) % drivers.length]!, programme, effort: 'normal' }));
}
/** Bugün koşulacak test günü; bugün test yoksa, gün koşulduysa ya da takım gelmediyse null. */
export function openTestDay(s: GameState): number | null {
  const t = s.testing;
  if (!t || t.skipped) return null;
  const day = daysBetween(t.start, s.date);
  return day >= 0 && day < t.days && t.reports.length === day ? day : null;
}
/** Bu sezonun testlerinin ilk günü; kural gereği test yoksa null. */
export function testStart(s: GameState, year: number): { start: string; days: number } | null {
  const pack = s.seasons[year];
  const first = pack?.weekends[0];
  const days = pack?.rules.testDays?.value ?? TEST_DAYS;
  // Son test gününden iki hafta sonra ilk yarış hafta sonu başlar.
  return first && days > 0 ? { start: addDays(first.start, -(days + 13)), days } : null;
}
/** Bir seansta atılması beklenen tur */
export const targetLaps = (circuit: string, effort: Effort): number => Math.round((SESSION_KM / circuitOf(circuit).km) * EFFORT[effort].laps);
export const testCircuit = (s: GameState, year: number): string => {
  const wanted = year >= 2021 ? 'BHR' : 'BCN';
  const local = s.seasons[year]!.weekends.find((w) => w.code === wanted);
  return local ? layoutOf(local) : wanted;
};

function drive(ctx: SystemContext, teamId: string, t: PreSeason, day: number, slot: number, plan: TestPlan, wet: boolean, share: number): TestRun {
  const { state } = ctx;
  const circuit: Circuit = circuitOf(t.circuit);
  const rng = seedRng(`${state.careerId}|test|${t.year}|${day}|${slot}|${teamId}`);
  const team = state.teams[teamId]!;
  const p = state.people[plan.driverId]!;
  const effort = EFFORT[plan.effort];
  const target = SESSION_KM / circuit.km;
  const planned = Math.round(target * effort.laps * range(rng, 0.94, 1.06) * (wet ? 0.6 : 1) * share);
  const rating = teamRating(state, teamId);
  const broken = chance(rng, faultRisk(rating.reliability, plan.effort));
  const laps = broken ? Math.round(planned * range(rng, 0.15, 0.7)) : planned;
  // Yavaş parça değil, dayanıksız parça bozulur.
  const weakest = [...COMPONENTS].sort((a, b) => team.car.parts[a].reliability - team.car.parts[b].reliability);
  const fault: ComponentId | undefined = broken ? weakest[Math.floor(range(rng, 0, 1) ** 2 * weakest.length)] : undefined;

  const done = laps / target;
  const quality = testQuality(state, teamId, p.id);
  const k = (team.car.knowledge ??= { year: t.year, aero: 0, setup: 0, race: 0 }) as CarKnowledge;
  for (const axis of ['aero', 'setup', 'race'] as const) {
    const focus = plan.programme === axis ? 0.55 * (wet && axis !== 'race' ? 0.5 : 1) : 0.08;
    k[axis] = Math.round(clamp(k[axis] + (1 - k[axis]) * focus * done * quality, 0, 1) * 1000) / 1000;
  }
  let reliability = 0;
  const improve = (c: ComponentId, by: number): void => {
    const part = team.car.parts[c];
    const next = Math.round(clamp(part.reliability + by, 20, 99) * 10) / 10;
    reliability += next - part.reliability;
    part.reliability = next;
  };
  for (const c of weakest.slice(0, 4)) improve(c, (100 - team.car.parts[c].reliability) * 0.13 * done * quality * (plan.programme === 'mileage' ? 1 : 0.25));
  if (fault) {
    // Testte çıkan kusur yarışta çıkmaz, ama tamir para tutar.
    improve(fault, 2.5);
    postLedger(ctx, teamId, 'testing', -TEST_REPAIR);
  }
  p.fatigue = clamp(p.fatigue + effort.fatigue, 0, 100);
  changeConfidence(p, fault ? -1 : done * (plan.programme === 'race' ? 2.2 : 1.2));
  const [lo, hi] = FUEL[plan.programme];
  const lap = circuit.baseLap * (1 + range(rng, lo, hi) + (wet ? 0.09 : 0)) + carDelta(circuitRating(rating, circuit), circuit) + driverDelta(p.driver!.pace, circuit);
  return { ...plan, planned, laps, best: laps < 4 ? null : Math.round(lap * 1000) / 1000, ...(fault ? { fault } : {}), reliability: Math.round(reliability * 10) / 10 };
}

/** Bütün takımların bir test günü. Oyuncu plan vermezse ekip kendi planını uygular. */
function runDay(ctx: SystemContext, own: TestPlan[] | null): void {
  const { state } = ctx;
  const t = state.testing!;
  const day = t.reports.length;
  const wet = chance(seedRng(`${state.careerId}|test|${t.year}|${day}|wet`), circuitOf(t.circuit).rain);
  const report = { date: addDays(t.start, day), wet, runs: [] as TestRun[], times: [] as PreSeason['reports'][number]['times'] };
  for (const teamId of Object.keys(state.teams)) {
    const mine = teamId === state.playerTeamId;
    if (mine && t.skipped) continue;
    postLedger(ctx, teamId, 'testing', -TEST_DAY_COST);
    let share = 1;
    (mine && own ? own : crewPlan(state, teamId, day)).forEach((plan, slot) => {
      const run = drive(ctx, teamId, t, day, slot, plan, wet, share);
      // Sabah bozulan araç öğleden sonraya geç hazırlanır.
      if (run.fault) share = 0.75;
      if (mine) report.runs.push(run);
      report.times.push({ teamId, driverId: run.driverId, lap: run.best, laps: run.laps });
    });
  }
  report.times.sort((a, b) => (a.lap ?? Infinity) - (b.lap ?? Infinity));
  t.reports.push(report);
  if (t.reports.length < t.days) return;
  if (t.skipped) return;
  const runs = t.reports.flatMap((r) => r.runs);
  notify(ctx, 'car', 'msg.testDone.subject', 'msg.testDone.body', { laps: runs.reduce((n, r) => n + r.laps, 0), faults: runs.filter((r) => r.fault).length, circuit: circuitName(state) });
}
export const circuitName = (s: GameState): { key: 'testing.bhr' | 'testing.bcn' } => ({ key: s.testing!.circuit.startsWith('BHR') ? 'testing.bhr' : 'testing.bcn' });

export const testingSystem: GameSystem = {
  id: 'testing',
  onDay(ctx) {
    const { state } = ctx;
    const year = yearOf(state.date);
    const plan = testStart(state, year);
    if (plan && state.date === plan.start) {
      const { days } = plan;
      state.testing = { year, circuit: testCircuit(state, year), start: state.date, days, reports: [] };
      for (const team of Object.values(state.teams)) team.car.knowledge = { year, aero: 0, setup: 0, race: 0 };
      notify(ctx, 'car', 'msg.testStart.subject', 'msg.testStart.body', { circuit: circuitName(state), days, cost: { money: TEST_DAY_COST } });
      ctx.stopAdvance();
      return;
    }
    const t = state.testing;
    if (t?.year !== year) return;
    const past = Math.min(t.days, daysBetween(t.start, state.date));
    while (t.reports.length < past) runDay(ctx, null);
  },
  commands: {
    'testing/run': ({ plan }, ctx): Message | undefined => {
      const { state } = ctx;
      if (openTestDay(state) === null) return { key: 'error.testing' };
      const drivers = new Set(teamDrivers(state, state.playerTeamId).filter((x) => available(x.person, state.date)).map((x) => x.person.id));
      if (!Array.isArray(plan) || plan.length !== 2 || !plan.every((p) => drivers.has(p.driverId) && PROGRAMMES.includes(p.programme) && EFFORTS.includes(p.effort))) return { key: 'error.testPlan' };
      runDay(ctx, plan.map(({ driverId, programme, effort }) => ({ driverId, programme, effort })));
      return undefined;
    },
    'testing/skip': (_p, ctx): Message | undefined => {
      if (openTestDay(ctx.state) !== 0) return { key: 'error.testing' };
      ctx.state.testing!.skipped = true;
      return undefined;
    },
  },
};
