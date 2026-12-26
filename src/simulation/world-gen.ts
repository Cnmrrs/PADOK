import { addDays, yearOf } from '../core/date';
import { clamp, gauss, pick, range, round, shuffle } from '../core/random';
import { SPONSOR_NAMES } from '../data/names';
import type { FreeDriverSeed, SeasonWorld, TeamSeed } from '../data/teams-2026';
import type { GameState, TeamFinance } from '../model/game-state';
import type { Team, TeamDesign, TeamIdentity } from '../model/team';
import {
  COMPONENTS, DRIVER_SKILLS, FACILITIES, STAFF_ROLES, STAFF_SLOTS,
  type Board, type Car, type CarConcept, type DriverJob, type DriverSkills, type FacilityId, type Person, type Sponsor, type Strategy,
} from '../model/world';
import { addContract, basePerson, createJunior, createStaff, driverOverall, marketSalary, overall, uid } from './people';

const M = 1_000_000;

export const emptyFinance = (cash: number, monthlyFixedCost: number, quarterlyFunding = 0): TeamFinance => ({
  cash, monthlyFixedCost, quarterlyFunding, ledger: [], totals: {}, cappedPayroll: 0, loans: [],
});

export function createCar(s: GameState, level: number, engineSupplierId: string, concept: CarConcept): Car {
  const parts = Object.fromEntries(
    COMPONENTS.map((c) => [c, {
      performance: Math.round(clamp(level + gauss(s.rng) * 2.5, 20, 99) * 10) / 10,
      reliability: Math.round(clamp(78 + (level - 70) * 0.25 + gauss(s.rng) * 4, 45, 98) * 10) / 10,
      version: 1,
    }]),
  ) as Car['parts'];
  return { parts, concept, nextConcept: concept, nextYearInvestment: 0, engineSupplierId, nextEngineSupplierId: engineSupplierId };
}

const facilities = (s: GameState, level: number): Team['facilities'] =>
  Object.fromEntries(FACILITIES.map((f) => [f, { level: Math.round(clamp(level + gauss(s.rng) * 0.9, 1, 10)) }])) as Record<FacilityId, { level: number }>;

export const defaultDesign = (t: TeamIdentity, i: number, accent = '#f4f4f2'): TeamDesign => ({
  pattern: (['stripe', 'split', 'chevron', 'fade', 'blocks', 'solid'] as const)[i % 6]!,
  finish: 'gloss', accent, logoShape: (['shield', 'circle', 'hexagon', 'diamond', 'bar'] as const)[i % 5]!, logoSymbol: 'none', logoText: t.code,
});

/** Yıllık toplam sponsor gelirini bir ana, iki büyük ve üç küçük sponsora böler. */
export function createSponsors(s: GameState, annual: number, targetPosition: number): Sponsor[] {
  const year = yearOf(s.date);
  const names = shuffle(s.rng, SPONSOR_NAMES);
  const slots: [Sponsor['slot'], number][] = [['title', 0.42], ['major', 0.19], ['major', 0.16], ['minor', 0.09], ['minor', 0.08], ['minor', 0.06]];
  return slots.map(([slot, share], i) => ({
    id: uid(s, 's'), name: names[i]!, slot, annual: round(annual * share, 50_000),
    targetPosition: clamp(targetPosition + Math.round(range(s.rng, 0, 2)), 1, 12), satisfaction: 62,
    end: `${year + 1 + (i % 3)}-12-31`, signingBonus: 0,
  }));
}

export function addDriver(s: GameState, d: FreeDriverSeed): Person {
  const p = basePerson(s, 'driver', d.name, d.nat, d.birth);
  p.real = true;
  p.driver = Object.fromEntries(DRIVER_SKILLS.map((k, i) => [k, d.skills[i]!])) as DriverSkills;
  p.skill = overall(p);
  p.potential = d.potential;
  p.reputation = d.reputation;
  p.traits = [...d.traits];
  p.ambition = d.traits.includes('ambitious') ? 85 : 60;
  p.loyalty = d.traits.includes('loyal') ? 82 : 50;
  if (d.no > 0) p.number = d.no;
  s.people[p.id] = p;
  return p;
}

function addStaffSet(s: GameState, teamId: string, level: number, nat: string): void {
  const year = yearOf(s.date);
  for (const role of STAFF_ROLES) {
    for (let i = 0; i < STAFF_SLOTS[role]; i++) {
      const p = createStaff(s, role, level, i === 0 && role === 'commercialDirector' ? nat : undefined);
      addContract(s, { personId: p.id, teamId, job: 'staff', annualSalary: marketSalary(p, s.date), start: s.date, end: `${year + Math.floor(range(s.rng, 0, 3))}-12-31` });
    }
  }
}

function addRealTeam(s: GameState, t: TeamSeed, i: number): Team {
  const identity: TeamIdentity = { name: t.name, code: t.code, nationality: t.nat, headquarters: t.hq, primaryColor: t.colors[0], secondaryColor: t.colors[1] };
  const [spending, youth, impatience, longTerm] = t.strategy;
  const strategy: Strategy = { spending, youth, impatience, longTerm };
  const team: Team = {
    ...identity, id: t.id, isPlayer: false, real: true, reputation: t.reputation,
    car: createCar(s, t.car, t.engine, pick(s.rng, ['balanced', 'balanced', 'highDownforce', 'lowDrag', 'tyreFriendly', 'highSpeed'])),
    projects: [], facilities: facilities(s, t.facilities), sponsors: createSponsors(s, t.money[2] * M, i + 1), sponsorOffers: [],
    strategy, pointsDeduction: {}, design: defaultDesign(identity, i, t.colors[2]),
  };
  s.teams[t.id] = team;
  s.finances[t.id] = emptyFinance(t.money[0] * M, Math.round(t.money[1] * M));
  const year = yearOf(s.date);
  const boss = createStaff(s, 'principal', clamp(t.reputation, 60, 92));
  boss.name = t.principal;
  boss.real = true;
  addContract(s, { personId: boss.id, teamId: t.id, job: 'staff', annualSalary: marketSalary(boss, s.date), start: s.date, end: `${year + 2}-12-31` });
  for (const d of t.drivers) {
    const p = addDriver(s, d);
    addContract(s, {
      personId: p.id, teamId: t.id, job: d.job, annualSalary: Math.round(d.salary * M), winBonus: d.job === 'reserve' ? 0 : round(d.salary * M * 0.015, 10_000),
      titleBonus: d.job === 'reserve' ? 0 : round(d.salary * M * 0.1, 50_000), start: s.date, end: `${d.until}-12-31`,
    });
  }
  addStaffSet(s, t.id, 52 + t.facilities * 3.2 + (t.car - 70) * 0.3, t.nat);
  return team;
}

export interface CustomTeamSpec {
  identity: TeamIdentity;
  engineSupplierId: string;
  /** 0-1: bütçeyle orantılı başlangıç seviyesi */
  strength: number;
}

export function addCustomTeam(s: GameState, spec: CustomTeamSpec, id: string): Team {
  const k = spec.strength;
  const team: Team = {
    ...spec.identity, id, isPlayer: true, real: false, reputation: Math.round(30 + k * 22),
    car: createCar(s, 52 + k * 11, spec.engineSupplierId, 'balanced'), projects: [], facilities: facilities(s, 3 + k * 3.5),
    sponsors: createSponsors(s, (38 + k * 62) * M, 12), sponsorOffers: [],
    strategy: { spending: 0.5, youth: 0.5, impatience: 0.5, longTerm: 0.5 }, pointsDeduction: {}, design: defaultDesign(spec.identity, 1),
  };
  s.teams[id] = team;
  addStaffSet(s, id, 48 + k * 17, spec.identity.nationality);
  return team;
}

/** Boş koltuklara, takımın gücünün yettiği en iyi serbest pilotları yerleştirir. */
export function fillSeats(s: GameState, teamId: string): void {
  const year = yearOf(s.date);
  const busy = new Set(Object.values(s.contracts).filter((c) => c.end >= s.date).map((c) => c.personId));
  const free = Object.values(s.people)
    .filter((p) => p.driver && !busy.has(p.id) && !p.retired)
    .sort((a, b) => driverOverall(b.driver!) - driverOverall(a.driver!));
  const has = (job: DriverJob[]) => Object.values(s.contracts).filter((c) => c.teamId === teamId && c.start <= s.date && c.end >= s.date && job.includes(c.job as DriverJob)).length;
  const sign = (job: DriverJob, years: number): void => {
    const p = free.shift() ?? createJunior(s);
    addContract(s, { personId: p.id, teamId, job, annualSalary: marketSalary(p, s.date), start: s.date, end: `${year + years - 1}-12-31` });
  };
  while (has(['lead', 'equal', 'second']) < 2) sign('equal', 1);
  if (has(['reserve']) === 0) sign('reserve', 1);
}

export function ensureNumbers(s: GameState): void {
  const used = new Set(Object.values(s.people).flatMap((p) => (p.number ? [p.number] : [])));
  for (const c of Object.values(s.contracts)) {
    const p = s.people[c.personId]!;
    if (!p.driver || p.number || c.end < s.date) continue;
    let n = 2 + Math.floor(range(s.rng, 0, 97));
    while (used.has(n)) n = (n % 98) + 1;
    p.number = n;
    used.add(n);
  }
}

export function createBoard(s: GameState, expected: number): Board {
  const team = s.teams[s.playerTeamId]!;
  // Dördü birden üretilir ki adlar çakışmasın; üyeler dünyadaki kişilerden sayılmaz.
  const made = (['results', 'profit', 'brand', 'youth'] as const).map((priority) => ({ priority, p: createStaff(s, 'principal', 60, team.nationality) }));
  for (const { p } of made) delete s.people[p.id];
  return {
    members: made.map(({ p, priority }) => ({ name: p.name, priority, confidence: 60 })),
    targetPosition: expected, minimumCash: 5 * M, warnings: 0,
  };
}

/** Bütün dünyayı kurar: motorlar, takımlar, serbest pilotlar, gençler ve boştaki personel. */
export function buildWorld(s: GameState, world: SeasonWorld): void {
  for (const e of world.engines) {
    s.engines[e.id] = { id: e.id, name: e.name, power: e.power, reliability: e.reliability, annualCost: e.cost * M, worksTeamId: e.works };
  }
  world.teams.forEach((t, i) => addRealTeam(s, t, i));
  for (const d of world.free) addDriver(s, d);
  for (let i = 0; i < 12; i++) createJunior(s);
  for (const role of STAFF_ROLES) for (let i = 0; i < 4; i++) createStaff(s, role, range(s.rng, 48, 78));
  for (let i = 0; i < 4; i++) createStaff(s, 'principal', range(s.rng, 55, 80));
  // Test hakkı ve ödül parası geçen yılın sırasına bağlıdır.
  s.previousStandings = [...world.previousOrder];
}

export const seasonStart = (year: number): string => `${year}-01-01`;
export const dayAfter = (d: string): string => addDays(d, 1);
