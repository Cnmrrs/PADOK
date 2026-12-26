import { addDays } from '../core/date';
import type { CustomRound, CustomRules } from '../model/rules';
import { MODERN_ERA, type EraRules, type RaceWeekend, type SeasonPack, type Sourced } from '../model/season';
import { TEST_DAYS } from '../model/testing';
import { layoutOf } from './circuits';
import { FIRST_SEASON } from './history';
import { availableSeasons, getSeasonPack } from './seasons';

export type CatalogueEntry = Pick<RaceWeekend, 'code' | 'name' | 'circuit' | 'place' | 'country'> & { layout: string; lastYear: number };

let catalogue: CatalogueEntry[] | null = null;
/** Oyunda çizimi olan bütün yerleşimler, en son kullanıldıkları yarışın adıyla. */
export function circuitCatalogue(): CatalogueEntry[] {
  if (catalogue) return catalogue;
  const found = new Map<string, CatalogueEntry>();
  for (const year of availableSeasons().sort((a, b) => b - a)) {
    for (const w of getSeasonPack(year).weekends) {
      const layout = layoutOf(w);
      // 2026'da Bahreyn GP adıyla Sepang'da koşulan yarış, pistin kendi adını almasın.
      if (found.has(layout) || (year === 2026 && w.code === 'SEP')) continue;
      found.set(layout, { layout, code: w.code, name: w.name, circuit: w.circuit, place: w.place, country: w.country, lastYear: year });
    }
  }
  return (catalogue = [...found.values()].sort((a, b) => a.circuit.localeCompare(b.circuit, 'en') || b.lastYear - a.lastYear));
}

export const roundsOf = (pack: SeasonPack): CustomRound[] => pack.weekends.map((w) => ({ layout: layoutOf(w), sprint: w.sprint }));

/** Yarışlar martın ikinci pazarından kasım sonuna eşit aralıkla dağıtılır; aynı hafta iki yarış olmaz. */
function buildCalendar(year: number, rounds: CustomRound[]): RaceWeekend[] {
  const march = `${year}-03-08`;
  const first = addDays(march, (7 - new Date(`${march}T00:00:00Z`).getUTCDay()) % 7);
  const seen = new Map<string, number>();
  return rounds.map(({ layout, sprint }, i) => {
    const c = circuitCatalogue().find((x) => x.layout === layout)!;
    const turn = (seen.get(c.code) ?? 0) + 1;
    seen.set(c.code, turn);
    const race = addDays(first, Math.round((i * 37) / Math.max(1, rounds.length - 1)) * 7);
    return {
      id: `${year}-${c.code.toLowerCase()}${turn > 1 ? `-${turn}` : ''}`, round: i + 1, code: c.code, ...(layout === c.code ? {} : { layout }),
      name: c.name, circuit: c.circuit, place: c.place, country: c.country, start: addDays(race, -2), race, sprint,
    };
  });
}

/** Sezonun kendi kurallarının üstüne oyuncunun değiştirdiklerini yazar; değişen her kural "kurgu" diye işaretlenir. */
export function applyRules(pack: SeasonPack, rules: CustomRules | undefined): SeasonPack {
  if (!rules || Object.keys(rules).length === 0) return pack;
  const out = structuredClone(pack);
  const r = out.rules;
  const set = <T>(rule: Sourced<T>, value: T | undefined): Sourced<T> =>
    value === undefined || JSON.stringify(value) === JSON.stringify(rule.value) ? rule : { value: structuredClone(value), provenance: 'fictional' };
  if (rules.name) out.title = rules.name;
  r.racePoints = set(r.racePoints, rules.racePoints);
  r.sprintPoints = set(r.sprintPoints, rules.sprintPoints);
  r.fastestLapPoint = set(r.fastestLapPoint, rules.fastestLapPoint);
  r.overtakingAid = set(r.overtakingAid, rules.aid);

  const now: EraRules = r.era ?? MODERN_ERA;
  const era: EraRules = { ...now };
  for (const k of ['qualifying', 'sprintSetsGrid', 'tyres', 'refuelling', 'vsc', 'battery', 'failure', 'tyreLife', 'finalRaceMultiplier'] as const) {
    if (rules[k] !== undefined) (era as unknown as Record<string, unknown>)[k] = rules[k];
  }
  if (rules.costCapUsd !== undefined && rules.costCapUsd !== Math.round(r.costCapUsd.value * now.capScale)) {
    r.costCapUsd = { value: rules.costCapUsd, provenance: 'fictional' };
    era.capScale = 1;
  }
  // Sollama modu bataryadan beslenir: batarya yoksa o da yoktur.
  if (!era.battery && r.overtakingAid.value === 'overtake-mode') r.overtakingAid = { value: 'none', provenance: 'fictional' };
  if (JSON.stringify(era) !== JSON.stringify(now)) r.era = era;
  if (era.qualifying !== now.qualifying) {
    const cars = r.entries.value.cars;
    const cut = cars > 20 ? Math.round((cars - 10) / 2) : 5;
    r.qualifying = { value: era.qualifying === 'knockout' ? { eliminatedQ1: cut, eliminatedQ2: cut } : { eliminatedQ1: 0, eliminatedQ2: 0 }, provenance: 'fictional' };
  }
  if (rules.testDays !== undefined && rules.testDays !== TEST_DAYS) r.testDays = { value: rules.testDays, provenance: 'fictional' };
  if (rules.tunnel !== undefined && rules.tunnel !== defaultTunnel(pack.year)) r.tunnel = { value: rules.tunnel, provenance: 'fictional' };

  if (rules.rounds) {
    const same = rules.rounds.length === out.weekends.length && rules.rounds.every((x, i) => x.layout === layoutOf(out.weekends[i]!));
    if (!same) out.weekends = buildCalendar(pack.year, rules.rounds);
    else out.weekends.forEach((w, i) => { w.sprint = rules.rounds![i]!.sprint; });
    if (!same || rules.rounds.some((x, i) => x.sprint !== pack.weekends[i]!.sprint)) {
      out.provenance = 'fictional';
      delete out.calendarSource;
      delete out.derivedFrom;
    }
  }
  return out;
}
export const defaultTunnel = (year: number): 'ranked' | 'equal' => (year < 2021 ? 'equal' : 'ranked');

/** Bir sezonun kural setini, başka bir sezona uygulanabilecek biçimde verir. Takvim istenirse eklenir. */
export function rulesOfSeason(year: number, withCalendar: boolean): CustomRules {
  const pack = getSeasonPack(Math.max(FIRST_SEASON, year));
  const era = pack.rules.era ?? MODERN_ERA;
  const { qualifying, sprintSetsGrid, tyres, refuelling, vsc, battery, failure, tyreLife, finalRaceMultiplier } = era;
  return {
    qualifying, sprintSetsGrid, tyres, refuelling, vsc, battery, failure, tyreLife, finalRaceMultiplier,
    racePoints: [...pack.rules.racePoints.value], sprintPoints: [...pack.rules.sprintPoints.value], fastestLapPoint: pack.rules.fastestLapPoint.value,
    aid: pack.rules.overtakingAid.value, costCapUsd: Math.round(pack.rules.costCapUsd.value * era.capScale), tunnel: defaultTunnel(year),
    ...(withCalendar ? { rounds: roundsOf(pack) } : {}),
  };
}
