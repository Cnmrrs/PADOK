import { yearOf, type IsoDate } from '../core/date';
import { chance, clamp, gauss, mean, pick, range, round } from '../core/random';
import { NAME_POOL } from '../data/names';
import type { GameState } from '../model/game-state';
import { DRIVER_SKILLS, STAFF_ROLES, TRAITS, type Contract, type DriverSkills, type Person, type StaffRole, type Trait } from '../model/world';

export const uid = (s: GameState, prefix: string): string => `${prefix}${s.nextId++}`;

export const isStaffRole = (r: string): r is StaffRole => (STAFF_ROLES as readonly string[]).includes(r);

/** Pilotun genel puanı: hız ağırlıklı, 0-100. */
export function driverOverall(k: DriverSkills): number {
  return (
    k.pace * 0.3 + k.qualifying * 0.14 + k.racecraft * 0.16 + k.consistency * 0.13 + k.tyres * 0.1 + k.wet * 0.07 + k.adaptability * 0.05 + k.feedback * 0.05
  );
}
export const overall = (p: Person): number => Math.round(p.driver ? driverOverall(p.driver) : p.skill);

export const ageOn = (p: Person, date: IsoDate): number =>
  yearOf(date) - yearOf(p.birth) - (date.slice(5) < p.birth.slice(5) ? 1 : 0);

export function basePerson(s: GameState, role: Person['role'], name: string, nationality: string, birth: IsoDate): Person {
  return {
    id: uid(s, 'p'), name, nationality, birth, role, isPlayer: false, real: false, traits: [], reputation: 40, morale: 65,
    loyalty: 50, ambition: 50, potential: 60, skill: 50, confidence: 60, fitness: 80, fatigue: 0, history: [],
  };
}

function randomName(s: GameState, nat?: string): { name: string; nat: string } {
  const taken = new Set(Object.values(s.people).map((p) => p.name));
  for (let i = 0; i < 60; i++) {
    const pool = (nat && i < 20 && NAME_POOL.find((p) => p.nat === nat)) || pick(s.rng, NAME_POOL);
    const name = `${pick(s.rng, pool.first)} ${pick(s.rng, pool.last)}`;
    if (!taken.has(name)) return { name, nat: pool.nat };
  }
  const pool = pick(s.rng, NAME_POOL);
  return { name: `${pick(s.rng, pool.first)} ${pick(s.rng, pool.last)}-${pick(s.rng, pool.last)}`, nat: pool.nat };
}

const randomTraits = (s: GameState): Trait[] => {
  const a = pick(s.rng, TRAITS);
  const b = pick(s.rng, TRAITS);
  return a === b || (a === 'calm' && b === 'aggressive') || (a === 'aggressive' && b === 'calm') ? [a] : [a, b];
};

const birthFor = (s: GameState, age: number): IsoDate => {
  const m = String(1 + Math.floor(range(s.rng, 0, 12))).padStart(2, '0');
  const d = String(1 + Math.floor(range(s.rng, 0, 28))).padStart(2, '0');
  return `${yearOf(s.date) - age}-${m}-${d}`;
};

export function createStaff(s: GameState, role: StaffRole | 'principal', level: number, nat?: string): Person {
  const { name, nat: from } = randomName(s, nat);
  const age = Math.round(range(s.rng, 32, 60));
  const p = basePerson(s, role, name, from, birthFor(s, age));
  p.skill = Math.round(clamp(level + gauss(s.rng) * 5, 25, 97));
  p.potential = Math.round(clamp(p.skill + range(s.rng, 0, 12), p.skill, 98));
  p.reputation = Math.round(clamp(p.skill + gauss(s.rng) * 8, 10, 98));
  p.traits = randomTraits(s);
  p.loyalty = Math.round(range(s.rng, 30, 80));
  p.ambition = Math.round(range(s.rng, 30, 85));
  p.morale = Math.round(range(s.rng, 58, 78));
  s.people[p.id] = p;
  return p;
}

export function createJunior(s: GameState, bonus = 0): Person {
  const { name, nat } = randomName(s);
  const p = basePerson(s, 'driver', name, nat, birthFor(s, Math.round(range(s.rng, 17, 20))));
  const base = 62 + bonus + gauss(s.rng) * 4;
  p.driver = Object.fromEntries(
    DRIVER_SKILLS.map((k) => [k, Math.round(clamp(base + gauss(s.rng) * 4, 48, 80))]),
  ) as DriverSkills;
  p.skill = overall(p);
  // Çoğu genç orta seviyede kalır, çok azı yıldız olur.
  p.potential = Math.round(clamp(p.skill + 6 + Math.abs(gauss(s.rng)) * 9 + bonus * 0.5, p.skill + 3, 97));
  p.reputation = Math.round(range(s.rng, 12, 28));
  p.traits = randomTraits(s);
  p.ambition = Math.round(range(s.rng, 50, 95));
  p.loyalty = Math.round(range(s.rng, 30, 80));
  s.people[p.id] = p;
  return p;
}

/** Yıllık maaş beklentisi, dolar. Aynı formülü pazarlık ve rakipler de kullanır. */
export function marketSalary(p: Person, date: IsoDate): number {
  if (p.driver) {
    const o = driverOverall(p.driver);
    const star = 0.4 + Math.exp((o - 70) / 6.4) * 0.62;
    const fame = 0.7 + p.reputation / 170;
    const age = ageOn(p, date);
    const youth = age < 22 ? 0.45 : age < 24 ? 0.7 : age > 38 ? 0.8 : 1;
    return round(clamp(star * fame * youth, 0.3, 65) * 1e6, 50_000);
  }
  const factor = p.role === 'technicalDirector' || p.role === 'principal' ? 1.8 : p.role === 'aerodynamicist' ? 1.3 : 1;
  return round((0.12 + Math.exp((p.skill - 60) / 14) * 0.32) * factor * 1e6, 10_000);
}

export const marketValue = (p: Person, date: IsoDate): number => {
  const age = ageOn(p, date);
  const upside = p.driver ? 1 + clamp(p.potential - driverOverall(p.driver), 0, 20) / 18 : 1;
  return round(marketSalary(p, date) * 1.6 * upside * (age > 36 ? 0.5 : 1), 50_000);
};

export function addContract(s: GameState, c: Omit<Contract, 'id' | 'winBonus' | 'titleBonus' | 'releaseClause'> & Partial<Contract>): Contract {
  const contract: Contract = { winBonus: 0, titleBonus: 0, releaseClause: null, ...c, id: uid(s, 'c') };
  s.contracts[contract.id] = contract;
  return contract;
}

export const contractOf = (s: GameState, personId: string, date = s.date): Contract | undefined =>
  Object.values(s.contracts).find((c) => c.personId === personId && c.start <= date && c.end >= date);
export const futureContractOf = (s: GameState, personId: string): Contract | undefined =>
  Object.values(s.contracts).find((c) => c.personId === personId && c.start > s.date);

const JOB_ORDER = ['lead', 'equal', 'second', 'reserve', 'development', 'junior'];
export function teamContracts(s: GameState, teamId: string, date = s.date): Contract[] {
  return Object.values(s.contracts).filter((c) => c.teamId === teamId && c.start <= date && c.end >= date);
}
export function teamDrivers(s: GameState, teamId: string, date = s.date): { person: Person; contract: Contract }[] {
  return teamContracts(s, teamId, date)
    .map((contract) => ({ contract, person: s.people[contract.personId]! }))
    .filter((x) => x.person.role === 'driver')
    .sort((a, b) => JOB_ORDER.indexOf(a.contract.job) - JOB_ORDER.indexOf(b.contract.job) || a.contract.id.localeCompare(b.contract.id, 'en', { numeric: true }));
}
export const isRaceJob = (job: Contract['job']): boolean => job === 'lead' || job === 'equal' || job === 'second';
export const raceDrivers = (s: GameState, teamId: string, date = s.date) => teamDrivers(s, teamId, date).filter((x) => isRaceJob(x.contract.job));
export const teamStaff = (s: GameState, teamId: string, role?: Person['role']): Person[] =>
  teamContracts(s, teamId).map((c) => s.people[c.personId]!).filter((p) => (role ? p.role === role : p.role !== 'driver'));

/** Boş görev, vasat bir ekiple geçici doldurulmuş sayılır. */
export const VACANT_SKILL = 35;
export function staffSkill(s: GameState, teamId: string, role: StaffRole): number {
  const list = teamStaff(s, teamId, role).filter((p) => available(p, s.date));
  if (list.length === 0) return VACANT_SKILL;
  return mean(list.map((p) => p.skill * (0.88 + p.morale / 540)));
}

export const available = (p: Person, date: IsoDate): boolean => !p.unavailableUntil || p.unavailableUntil <= date;
export const freeAgents = (s: GameState): Person[] => {
  const busy = new Set(Object.values(s.contracts).filter((c) => c.end >= s.date).map((c) => c.personId));
  return Object.values(s.people).filter((p) => !busy.has(p.id) && !p.isPlayer && !p.retired && p.role !== 'owner');
};

export const relationKey = (a: string, b: string): string => (a < b ? `${a}|${b}` : `${b}|${a}`);
export const relation = (s: GameState, a: string, b: string): number => s.relations[relationKey(a, b)] ?? 0;
export function changeRelation(s: GameState, a: string, b: string, by: number): void {
  if (a !== b) s.relations[relationKey(a, b)] = Math.round(clamp(relation(s, a, b) + by, -100, 100)) + 0;  // + 0: eksi sıfırı temizler, kayıt gidiş dönüşte aynı kalır
}
export function changeMorale(p: Person, by: number): void {
  const calm = p.traits.includes('calm') ? 0.7 : 1;
  p.morale = Math.round(clamp(p.morale + by * calm, 0, 100) * 10) / 10;
}
export function changeConfidence(p: Person, by: number): void {
  p.confidence = Math.round(clamp(p.confidence + by, 0, 100) * 10) / 10;
}
export const maybe = chance;
