import type { IsoDate } from '../core/date';
import type { ComponentId } from './world';

export const PROGRAMMES = ['mileage', 'aero', 'setup', 'race'] as const;
export type Programme = (typeof PROGRAMMES)[number];
export const EFFORTS = ['careful', 'normal', 'push'] as const;
export type Effort = (typeof EFFORTS)[number];

/** Testlerde araç hakkında öğrenilenler, 0-1. Yalnızca o sezonun aracı için geçerlidir. */
export interface CarKnowledge { year: number; aero: number; setup: number; race: number }

/** Bir seansın planı: araç sabah ve öğleden sonra birer kez çıkar. */
export interface TestPlan { driverId: string; programme: Programme; effort: Effort }

export interface TestRun extends TestPlan {
  planned: number;
  laps: number;
  /** Zamanlı tur atılmadıysa null */
  best: number | null;
  /** Seansı bitiren arızanın parçası */
  fault?: ComponentId;
  /** Parçalara eklenen toplam dayanıklılık */
  reliability: number;
}
export interface TestTime { teamId: string; driverId: string; lap: number | null; laps: number }
export interface TestDay { date: IsoDate; wet: boolean; runs: TestRun[]; times: TestTime[] }

export interface PreSeason {
  year: number;
  circuit: string;
  start: IsoDate;
  days: number;
  reports: TestDay[];
  /** Takım testlere katılmadı */
  skipped?: true;
}
export const TEST_DAYS_MAX = 8;
export const TEST_DAYS = 3;
/** Bir test gününün takım başına gideri, dolar */
export const TEST_DAY_COST = 400_000;
