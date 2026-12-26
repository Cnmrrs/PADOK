import { addDays } from '../core/date';
import type { RaceWeekend, SeasonPack, SeasonRules, Sourced } from '../model/season';
import { FIRST_SEASON, historicPack, historicWorld, isHistoric, LAST_HISTORIC } from './history';
import { SEASON_2026 } from './season-2026';
import { ENGINES_2026, FREE_DRIVERS_2026, TEAMS_2026, type SeasonWorld } from './teams-2026';

const KNOWN: Record<number, SeasonPack> = { 2026: SEASON_2026 };

/** Kariyere başlanabilen, verisi bulunan yıllar: 2000-2026. */
export const availableSeasons = (): number[] => [...Array.from({ length: LAST_HISTORIC - FIRST_SEASON + 1 }, (_, i) => FIRST_SEASON + i), ...Object.keys(KNOWN).map(Number)];

/** Kariyerin başladığı yılın takımları. 2026 sonrası için 2026 dünyası kullanılır. */
export function seasonWorld(year: number): SeasonWorld {
  if (isHistoric(year)) return historicWorld(year);
  // 2025 sıralaması yerine tahmini güç sırası kullanılır: 2026 kariyerlerinin dengesi buna göre kuruldu.
  return { year: 2026, teams: TEAMS_2026, engines: ENGINES_2026, free: FREE_DRIVERS_2026, previousOrder: [...TEAMS_2026].sort((a, b) => b.car - a.car).map((t) => t.id) };
}

/**
 * Verisi olmayan gelecek sezonları son bilinen sezondan türetir ve tümünü
 * "tahmin" diye işaretler. Tarihler tam hafta kaydırılır, haftanın günü korunur.
 */
export function getSeasonPack(year: number): SeasonPack {
  if (isHistoric(year)) return structuredClone(historicPack(year));
  const known = KNOWN[year];
  if (known) return structuredClone(known);

  const baseYear = Math.max(...Object.keys(KNOWN).map(Number).filter((y) => y < year));
  if (!Number.isFinite(baseYear)) throw new RangeError(`${year} sezonu için veri yok`);
  const base = KNOWN[baseYear]!;
  const jan1Gap = Math.round(
    (Date.UTC(year, 0, 1) - Date.UTC(baseYear, 0, 1)) / 86_400_000,
  );
  const shift = Math.round(jan1Gap / 7) * 7;

  const estimate = <T>(s: Sourced<T>): Sourced<T> => ({
    value: structuredClone(s.value),
    provenance: 'estimated',
  });
  const r = base.rules;
  const rules: SeasonRules = {
    racePoints: estimate(r.racePoints),
    sprintPoints: estimate(r.sprintPoints),
    fastestLapPoint: estimate(r.fastestLapPoint),
    entries: estimate(r.entries),
    qualifying: estimate(r.qualifying),
    costCapUsd: estimate(r.costCapUsd),
    minimumWeightKg: estimate(r.minimumWeightKg),
    overtakingAid: estimate(r.overtakingAid),
  };
  const weekends = base.weekends.map((w): RaceWeekend => {
    const { note: _note, ...rest } = w;
    return {
      ...rest,
      name: { ...w.name },
      place: { ...w.place },
      id: `${year}-${w.code.toLowerCase()}`,
      start: addDays(w.start, shift),
      race: addDays(w.race, shift),
    };
  });
  return { year, provenance: 'estimated', derivedFrom: baseYear, weekends, rules };
}
