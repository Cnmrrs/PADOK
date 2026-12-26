import { yearOf } from '../core/date';
import { clamp, gauss, range } from '../core/random';
import { seedRng } from '../core/rng';
import { circuitOf, layoutOf, type Circuit } from '../data/circuits';
import type { GameState } from '../model/game-state';
import { MODERN_ERA, type EraRules, type RaceWeekend } from '../model/season';
import { SETUP_KEYS, type Compound, type DriverWeekend, type Person, type QualiEntry, type RaceResult, type SessionResult, type Setup, type StintPlan, type Weekend } from '../model/world';
import { carDelta, circuitRating, driverDelta, idealSetup, setupDelta, setupQuality, teamRating } from '../race/performance';
import { runQualifying, type QualiCar, type QualiRisk } from '../race/quali-sim';
import { RaceSim, type CarInput, type LoggedOrder, type RaceInput } from '../race/race-sim';
import { strategyOptions } from '../race/strategy';
import { TANK } from '../race/tyres';
import { createWeather, type Weather } from '../race/weather';
import { knowledgeEffects, knowledgeOf } from './knowledge';
import { available, isRaceJob, overall, staffSkill, teamDrivers } from './people';

export const weekendInfo = (s: GameState, w: Weekend): RaceWeekend => s.seasons[w.year]!.weekends.find((x) => x.id === w.id)!;
export const circuitFor = (_s: GameState, w: Weekend): Circuit => circuitOf(w.circuit);
export const eraFor = (s: GameState, year: number): EraRules => s.seasons[year]!.rules.era ?? MODERN_ERA;

/** Yarışacak iki pilot: önce yarış pilotları, sonra yedek, gelişim ve genç sırasıyla. */
export function lineup(s: GameState, teamId: string, excluded: ReadonlySet<string>): string[] {
  const all = teamDrivers(s, teamId).filter((x) => available(x.person, s.date) && !excluded.has(x.person.id));
  const racers = all.filter((x) => isRaceJob(x.contract.job));
  const spare = all.filter((x) => !isRaceJob(x.contract.job)).sort((a, b) => overall(b.person) - overall(a.person));
  return [...racers, ...spare].slice(0, 2).map((x) => x.person.id);
}

export function createWeekend(s: GameState, info: RaceWeekend, lineups: Record<string, [string, string]>): Weekend {
  const layout = layoutOf(info);
  const circuit = circuitOf(layout);
  const era = eraFor(s, yearOf(info.race));
  const w: Weekend = {
    id: info.id, year: yearOf(info.race), circuit: layout, sprint: info.sprint, stage: 'practice', seed: `${s.careerId}|${info.id}`,
    practiceLeft: info.sprint ? 1 : 3, lineups, drivers: {},
  };
  const best = strategyOptions(circuit, circuit.laps, 1, era);
  for (const [teamId, ids] of Object.entries(lineups)) {
    const engineer = staffSkill(s, teamId, 'raceEngineer');
    const strategist = staffSkill(s, teamId, 'strategist');
    ids.forEach((id, i) => {
      const rng = seedRng(`${w.seed}|prep|${id}`);
      const mine = teamId === s.playerTeamId;
      const learned = knowledgeEffects(knowledgeOf(s, teamId));
      const spread = mine ? learned.setupSpread : clamp(30 - engineer * 0.25, 5, 26);
      const ideal = idealSetup(w.seed, circuit, id);
      const setup = Object.fromEntries(SETUP_KEYS.map((k) => [k, Math.round(clamp(ideal[k] + gauss(rng) * spread * 0.8, 0, 100))])) as Setup;
      const choice = Math.min(best.length - 1, Math.floor(Math.abs(gauss(rng)) * (1.5 - strategist / 100) * 2) + (i === 1 ? Math.round(range(rng, 0, 1)) : 0));
      const d: DriverWeekend = {
        setup, setupQuality: setupQuality(setup, ideal), window: Object.fromEntries(SETUP_KEYS.map((k) => [k, [0, 100]])) as DriverWeekend['window'],
        practiceRuns: 0, trackKnowledge: mine ? 0.25 : 0.9, racePrep: mine ? learned.racePrep : 0.5, plan: structuredClone(best[choice]!.plan),
      };
      w.drivers[id] = d;
    });
  }
  return w;
}

export type PracticeFocus = 'setup' | 'racePace' | 'track';

/** Bir antrenman seansı. Ayar odaklıysa pilotun yorumu her ayarın doğru aralığını daraltır. */
export function runPractice(s: GameState, w: Weekend, driverId: string, focus: PracticeFocus): void {
  const d = w.drivers[driverId]!;
  const p = s.people[driverId]!;
  const teamId = Object.keys(w.lineups).find((t) => w.lineups[t]!.includes(driverId))!;
  const circuit = circuitOf(w.circuit);
  const ideal = idealSetup(w.seed, circuit, driverId);
  const rng = seedRng(`${w.seed}|practice|${driverId}|${d.practiceRuns}`);
  const quality = clamp((p.driver!.feedback * 0.5 + staffSkill(s, teamId, 'raceEngineer') * 0.35 + s.teams[teamId]!.facilities.simulator.level * 1.5) / 100, 0.3, 1);
  const depth = focus === 'setup' ? 1 : 0.35;
  const learned = teamId === s.playerTeamId ? knowledgeEffects(knowledgeOf(s, teamId)).window : 1;
  for (const k of SETUP_KEYS) {
    const half = clamp(learned * (26 - quality * 17) / (1 + d.practiceRuns * 0.8) / (0.4 + depth * 0.6), 3, 48);
    const centre = ideal[k] + gauss(rng) * half * 0.35;
    const [lo, hi] = d.window[k];
    const a = Math.round(clamp(centre - half, 0, 100));
    const b = Math.round(clamp(centre + half, 0, 100));
    // Yeni bilgi eskisiyle kesişir; çelişirse yenisi geçerlidir.
    d.window[k] = Math.max(lo, a) < Math.min(hi, b) ? [Math.max(lo, a), Math.min(hi, b)] : [a, b];
  }
  d.trackKnowledge = clamp(d.trackKnowledge + (focus === 'track' ? 0.34 : focus === 'racePace' ? 0.2 : 0.15) * (0.7 + p.driver!.adaptability / 250), 0, 1);
  if (focus === 'racePace') d.racePrep = clamp(d.racePrep + 0.4, 0, 1);
  d.practiceRuns++;
}

export function applySetup(w: Weekend, driverId: string, setup: Setup): void {
  const d = w.drivers[driverId]!;
  d.setup = setup;
  d.setupQuality = setupQuality(setup, idealSetup(w.seed, circuitOf(w.circuit), driverId));
}

/** Moral, güven ve yorgunluğun pilot puanına etkisi. */
export const formBonus = (p: Person): number => (p.morale - 65) * 0.045 + (p.confidence - 60) * 0.04 - p.fatigue * 0.035 + (p.fitness - 80) * 0.02;

const RIVAL_PACE = [0.0022, 0, -0.0016] as const;

function dryLap(s: GameState, w: Weekend, driverId: string, teamId: string, circuit: Circuit, key: 'pace' | 'qualifying'): number {
  const p = s.people[driverId]!;
  const d = w.drivers[driverId]!;
  const skill = p.driver![key] + formBonus(p);
  // Hafta sonu formu: aynı araç her pistte aynı çalışmaz.
  const teamForm = gauss(seedRng(`${w.seed}|form|${teamId}`)) * 0.0016;
  const ownForm = gauss(seedRng(`${w.seed}|form|${driverId}`)) * 0.0011;
  return (
    (teamForm + ownForm) * circuit.baseLap +
    circuit.baseLap + carDelta(circuitRating(teamRating(s, teamId), circuit), circuit) + driverDelta(skill, circuit) +
    setupDelta(d.setupQuality, circuit) + (1 - d.trackKnowledge) * 0.0028 * circuit.baseLap +
    (teamId === s.playerTeamId ? 0 : RIVAL_PACE[s.difficulty] * circuit.baseLap)
  );
}

export const sessionWeather = (w: Weekend, session: 'sprintQuali' | 'sprint' | 'quali' | 'race'): Weather => {
  const c = circuitOf(w.circuit);
  const duration = session === 'race' ? c.laps * c.baseLap * 1.08 : session === 'sprint' ? c.sprintLaps * c.baseLap * 1.08 : 3900;
  return createWeather(`${w.seed}|${session}`, c, duration);
};

export function qualifyingFor(s: GameState, w: Weekend, session: 'sprintQuali' | 'quali', risks: Record<string, QualiRisk>): QualiEntry[] {
  const circuit = circuitOf(w.circuit);
  const cars: QualiCar[] = Object.entries(w.lineups).flatMap(([teamId, ids]) =>
    ids.map((id) => ({
      driverId: id, teamId, lapTime: dryLap(s, w, id, teamId, circuit, 'qualifying'), consistency: s.people[id]!.driver!.consistency, wet: s.people[id]!.driver!.wet,
      risk: risks[id] ?? (s.people[id]!.traits.includes('aggressive') ? 'max' : 'normal'),
    })),
  );
  return runQualifying(`${w.seed}|${session}`, circuit, sessionWeather(w, session), cars, eraFor(s, w.year).qualifying);
}

export function pitStats(s: GameState, teamId: string): { mean: number; error: number } {
  const skill = staffSkill(s, teamId, 'pitChief') * 0.6 + s.teams[teamId]!.facilities.pitCentre.level * 4;
  return { mean: 2.15 + clamp(92 - skill, 0, 70) * 0.017, error: 0.025 + clamp(92 - skill, 0, 70) * 0.0018 };
}

export function raceInputFor(s: GameState, w: Weekend, sprint: boolean): RaceInput {
  const circuit = circuitOf(w.circuit);
  const grid = sprint ? w.sprintGrid : w.qualifying;
  if (!grid) throw new Error('Sıralama yapılmadı');
  const laps = sprint ? circuit.sprintLaps : circuit.laps;
  const rules = s.seasons[w.year]!.rules;
  const era = eraFor(s, w.year);
  const codes = driverCodes(grid.map((q) => s.people[q.driverId]!));
  const cars = grid.map((q): CarInput => {
    const p = s.people[q.driverId]!;
    const team = s.teams[q.teamId]!;
    const k = p.driver!;
    const rating = teamRating(s, q.teamId);
    const pit = pitStats(s, q.teamId);
    const form = formBonus(p);
    const mine = q.teamId === s.playerTeamId;
    const plan: StintPlan[] = sprint ? [{ compound: laps * circuit.km > 90 && circuit.tyreStress > 0.6 ? 'medium' : 'soft', until: laps }] : w.drivers[q.driverId]!.plan;
    return {
      driverId: p.id, teamId: q.teamId, name: p.name, code: codes.get(p.id)!, color: team.primaryColor, number: p.number ?? 0, grid: q.position,
      lapTime: dryLap(s, w, p.id, q.teamId, circuit, 'pace') + 0.012 * circuit.baseLap, racecraft: k.racecraft + form, wet: k.wet, tyreSkill: k.tyres + w.drivers[q.driverId]!.racePrep * 7, consistency: clamp(k.consistency + form, 30, 100), tyreCare: rating.tyreCare,
      aggression: p.traits.includes('aggressive') ? 0.82 : p.traits.includes('calm') ? 0.35 : 0.55, failure: clamp((100 - rating.reliability) * 0.0036, 0.008, 0.3) * (sprint ? 0.33 : 1) * era.failure,
      pitMean: pit.mean + era.stationary, pitError: pit.error, strategist: staffSkill(s, q.teamId, 'strategist'), plan, isPlayer: mine,
    };
  });
  return { seed: `${w.seed}|${sprint ? 'sprint' : 'race'}`, circuit, laps, sprint, weather: sessionWeather(w, sprint ? 'sprint' : 'race'), cars, aid: rules.overtakingAid.value, ...(rules.era ? { era: rules.era } : {}) };
}

export const driverCode = (p: Person): string => {
  const last = p.name.split(' ').at(-1)!;
  return last.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ı/g, 'i').replace(/[^A-Za-z]/g, '').slice(0, 3).toUpperCase().padEnd(3, 'X');
};

/** Soyadı aynı harflerle başlayanlar adının ilk harfiyle ayrılır: Michael ve Ralf Schumacher MSC ve RSC olur. */
export function driverCodes(people: readonly Person[]): Map<string, string> {
  const plain = people.map(driverCode);
  const taken = new Set<string>();
  return new Map(people.map((p, i) => {
    let code = plain[i]!;
    if (plain.indexOf(code) !== plain.lastIndexOf(code)) code = driverCode({ name: `${p.name[0]!}${code}` } as Person);
    // Adları da aynı harfle başlıyorsa son harf değişir.
    for (let k = 65; taken.has(code) && k <= 90; k++) code = code.slice(0, 2) + String.fromCharCode(k);
    taken.add(code);
    return [p.id, code];
  }));
}

export function runSession(s: GameState, w: Weekend, sprint: boolean, log: readonly LoggedOrder[]): SessionResult {
  const { points, fastestLap } = scoring(s, w, sprint);
  const input = w.live?.stage === w.stage ? w.live.input : raceInputFor(s, w, sprint);
  return RaceSim.replay(input, log).classify(points, fastestLap);
}

/** O hafta sonunun puanları. 2014'te sezonun son yarışı iki kat puan verir. */
export function scoring(s: GameState, w: Weekend, sprint: boolean): { points: number[]; fastestLap: boolean } {
  const pack = s.seasons[w.year]!;
  if (sprint) return { points: pack.rules.sprintPoints.value, fastestLap: false };
  const factor = pack.weekends.at(-1)!.id === w.id ? eraFor(s, w.year).finalRaceMultiplier : 1;
  return { points: pack.rules.racePoints.value.map((p) => p * factor), fastestLap: pack.rules.fastestLapPoint.value };
}

export function raceResult(s: GameState, w: Weekend, result: SessionResult): RaceResult {
  const info = weekendInfo(s, w);
  return {
    ...result, weekendId: w.id, round: info.round, name: info.name, date: info.race, ...(w.sprintResult ? { sprint: w.sprintResult } : {}),
    qualifying: (w.qualifying ?? []).map((q) => ({ driverId: q.driverId, position: q.position })),
  };
}

export function validPlan(plan: StintPlan[], laps: number, era: EraRules = MODERN_ERA): boolean {
  const compounds: readonly Compound[] = ['soft', 'medium', 'hard', 'inter', 'wet'];
  if (plan.length < 1 || plan.length > 5 || plan.at(-1)!.until !== laps) return false;
  let last = 0;
  for (const p of plan) {
    if (!compounds.includes(p.compound) || !Number.isInteger(p.until) || p.until <= last || p.until > laps) return false;
    last = p.until;
  }
  if (era.refuelling && plan.some((p, i) => p.until - (plan[i - 1]?.until ?? 0) > Math.floor(laps * TANK))) return false;
  const kinds = new Set(plan.map((p) => p.compound)).size;
  return era.tyres === 'two' ? kinds >= 2 : era.tyres === 'one-set' ? kinds === 1 : true;
}
