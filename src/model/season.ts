import type { IsoDate } from '../core/date';
import type { Localized } from './message';

/**
 * Her veri nereden geldiğini taşır:
 * verified  - doğrulanmış geçmiş veri
 * current   - güncel gerçek dünya verisi
 * estimated - tahmin ya da yaklaşık değer
 * fictional - oyun için uydurulmuş değer
 */
export type Provenance = 'verified' | 'current' | 'estimated' | 'fictional';

export interface Sourced<T> {
  value: T;
  provenance: Provenance;
  source?: string;
  note?: Localized;
}

export interface RaceWeekend {
  id: string;
  round: number;
  /** Pit panosunda görünen 3 harfli kod (oyuna özgü, resmî değil). */
  code: string;
  /** Pistin o yılki yerleşimi `code` ile aynı değilse yerleşimin kodu. */
  layout?: string;
  name: Localized;
  circuit: string;
  place: Localized;
  /** ISO 3166-1 alpha-2 */
  country: string;
  start: IsoDate;
  race: IsoDate;
  sprint: boolean;
  note?: Localized;
}

export interface SeasonRules {
  racePoints: Sourced<number[]>;
  sprintPoints: Sourced<number[]>;
  fastestLapPoint: Sourced<boolean>;
  entries: Sourced<{ teams: number; cars: number }>;
  qualifying: Sourced<{ eliminatedQ1: number; eliminatedQ2: number }>;
  /** 0: sınır yok */
  costCapUsd: Sourced<number>;
  minimumWeightKg: Sourced<number>;
  overtakingAid: Sourced<'drs' | 'overtake-mode' | 'none'>;
  /** Geçmiş sezonların bugünden ayrılan yarış kuralları. Yoksa bugünkü kurallar geçerlidir. */
  era?: EraRules;
  /** Sezon öncesi test günleri; yoksa üç gün. */
  testDays?: Sourced<number>;
  /** Rüzgâr tüneli hakkı sıraya göre mi, eşit mi; yoksa 2021'den itibaren sıraya göre. */
  tunnel?: Sourced<'ranked' | 'equal'>;
}

/** Yarış motorunun bildiği dönem farkları. */
export interface EraRules {
  /** Tek turluk, bir saatlik ya da elemeli sıralama */
  qualifying: 'knockout' | 'single-lap' | 'hour';
  refuelling: boolean;
  /** two: kuru yarışta iki hamur zorunlu, free: serbest, one-set: yarış boyunca tek set */
  tyres: 'two' | 'free' | 'one-set';
  vsc: boolean;
  /** KERS ya da hibrit batarya */
  battery: boolean;
  /** Sprint sonucu yarışın başlangıç sırasını belirler (2021-2022) */
  sprintSetsGrid: boolean;
  /** Son yarışın puan çarpanı (2014'te 2) */
  finalRaceMultiplier: number;
  /** Bugüne göre mekanik arıza oranı, tahmin */
  failure: number;
  /** Bugüne göre pit duruşuna eklenen süre, saniye, tahmin */
  stationary: number;
  /** Bugüne göre lastik ömrü, tahmin */
  tyreLife: number;
  /** Oyundaki bütün paralar 2026 ölçeğindedir; o yılın resmî bütçe sınırı bu katsayıyla çevrilerek uygulanır. */
  capScale: number;
}
export const MODERN_ERA: EraRules = {
  qualifying: 'knockout', refuelling: false, tyres: 'two', vsc: true, battery: true, sprintSetsGrid: false, finalRaceMultiplier: 1, failure: 1, stationary: 0, tyreLife: 1, capScale: 1,
};

export interface SeasonPack {
  year: number;
  provenance: Provenance;
  calendarSource?: string;
  /** Bu yıl için gerçek veri yoksa hangi yıldan türetildiği. */
  derivedFrom?: number;
  /** Oyuncunun kendi şampiyonasına verdiği ad */
  title?: string;
  weekends: RaceWeekend[];
  rules: SeasonRules;
}
