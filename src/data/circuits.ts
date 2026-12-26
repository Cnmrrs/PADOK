import type { RaceWeekend } from '../model/season';
import paths from './generated/circuit-paths.json';

/**
 * Uzunluk ve viraj sayısı: Wikipedia pist listesi (Aralık 2026).
 * Çizim: github.com/bacinger/f1-circuits (MIT), eski yerleşimler github.com/f1db/f1db (CC BY 4.0). Tur sayısı yarış mesafesi kuralından hesaplanır.
 * Geri kalan özellikler (temel tur süresi, ağırlıklar, olasılıklar) oyun için tahmindir.
 */
export interface Circuit {
  code: string;
  km: number;
  turns: number;
  laps: number;
  sprintLaps: number;
  /** Kuru zeminde en hızlı aracın yaklaşık sıralama turu, saniye */
  baseLap: number;
  /** Toplamı 1 olan ağırlıklar */
  power: number;
  downforce: number;
  mechanical: number;
  /** 0-1 */
  tyreStress: number;
  overtaking: number;
  incident: number;
  rain: number;
  /** Pit geçişinin yeşil bayrakta kaybettirdiği süre */
  pitLoss: number;
  temperature: number;
  street: boolean;
  /** [x0, y0, x1, y1, ...] metre; 240 eşit aralıklı nokta */
  path: number[];
}

type Row = [km: number, turns: number, base: number, power: number, downforce: number, mech: number, tyre: number, overtake: number, incident: number, rain: number, pit: number, temp: number, street?: 1];

const ROWS: Record<string, Row> = {
  MEL: [5.278, 16, 77.5, 0.3, 0.42, 0.28, 0.45, 0.45, 0.55, 0.2, 19, 22, 1],
  SHA: [5.451, 16, 91.5, 0.32, 0.42, 0.26, 0.65, 0.6, 0.35, 0.25, 22, 19],
  SUZ: [5.807, 18, 88.0, 0.25, 0.58, 0.17, 0.75, 0.35, 0.35, 0.25, 22, 17],
  MIA: [5.412, 19, 87.0, 0.36, 0.36, 0.28, 0.45, 0.55, 0.4, 0.2, 20, 28, 1],
  MTL: [4.361, 14, 71.5, 0.4, 0.24, 0.36, 0.35, 0.6, 0.55, 0.35, 18, 21, 1],
  MCO: [3.337, 19, 71.0, 0.1, 0.42, 0.48, 0.2, 0.05, 0.6, 0.2, 20, 22, 1],
  BCN: [4.657, 14, 72.5, 0.24, 0.56, 0.2, 0.75, 0.4, 0.25, 0.1, 22, 26],
  SPI: [4.318, 10, 64.5, 0.42, 0.34, 0.24, 0.45, 0.7, 0.3, 0.3, 20, 24],
  SIL: [5.891, 18, 86.0, 0.28, 0.57, 0.15, 0.8, 0.55, 0.35, 0.35, 20, 20],
  SPA: [7.004, 20, 104.0, 0.42, 0.44, 0.14, 0.65, 0.7, 0.4, 0.45, 19, 18],
  BUD: [4.381, 14, 75.5, 0.16, 0.54, 0.3, 0.55, 0.25, 0.25, 0.2, 21, 29],
  ZAN: [4.259, 14, 69.5, 0.2, 0.58, 0.22, 0.65, 0.3, 0.4, 0.35, 21, 19],
  MNZ: [5.793, 11, 79.5, 0.6, 0.2, 0.2, 0.35, 0.65, 0.35, 0.15, 24, 25],
  MAD: [5.414, 22, 90.0, 0.32, 0.4, 0.28, 0.5, 0.4, 0.5, 0.1, 21, 28, 1],
  BAK: [6.003, 20, 101.5, 0.48, 0.2, 0.32, 0.35, 0.65, 0.65, 0.1, 20, 24, 1],
  SEP: [5.543, 15, 91.0, 0.34, 0.46, 0.2, 0.7, 0.65, 0.35, 0.5, 23, 32],
  SIN: [4.94, 19, 91.0, 0.16, 0.44, 0.4, 0.5, 0.2, 0.7, 0.35, 28, 30, 1],
  AUS: [5.513, 20, 93.5, 0.3, 0.5, 0.2, 0.65, 0.6, 0.35, 0.15, 21, 27],
  MEX: [4.304, 17, 76.5, 0.4, 0.34, 0.26, 0.4, 0.45, 0.4, 0.2, 22, 20],
  SAO: [4.309, 15, 70.5, 0.32, 0.4, 0.28, 0.5, 0.7, 0.5, 0.45, 21, 24],
  LVG: [6.201, 17, 93.0, 0.56, 0.16, 0.28, 0.35, 0.7, 0.45, 0.03, 21, 12, 1],
  LUS: [5.419, 16, 80.5, 0.24, 0.6, 0.16, 0.8, 0.45, 0.3, 0.02, 26, 25],
  YAS: [5.281, 16, 83.0, 0.34, 0.4, 0.26, 0.4, 0.5, 0.3, 0.02, 22, 27],
  // Yalnızca 2000-2025 takvimlerinde. Sonu rakamla bitenler aynı pistin eski yerleşimidir; uzunluk ve viraj sayısı f1db'den.
  MEL1: [5.303, 16, 80.0, 0.3, 0.42, 0.28, 0.45, 0.35, 0.55, 0.2, 22, 22, 1],
  BCN2: [4.73, 13, 74.5, 0.26, 0.56, 0.18, 0.75, 0.35, 0.25, 0.1, 22, 26],
  BCN3: [4.655, 16, 76.0, 0.24, 0.52, 0.24, 0.7, 0.35, 0.25, 0.1, 22, 26],
  SIL7: [5.141, 17, 77.5, 0.32, 0.52, 0.16, 0.7, 0.45, 0.35, 0.35, 21, 20],
  BUD0: [3.975, 13, 70.5, 0.16, 0.52, 0.32, 0.5, 0.15, 0.25, 0.2, 19, 29],
  YAS1: [5.554, 21, 95.0, 0.36, 0.36, 0.28, 0.4, 0.35, 0.3, 0.02, 22, 28],
  SIN1: [5.073, 23, 99.0, 0.16, 0.42, 0.42, 0.55, 0.15, 0.7, 0.3, 28, 30, 1],
  BHR: [5.412, 15, 88.0, 0.38, 0.36, 0.26, 0.7, 0.7, 0.35, 0.02, 23, 28],
  BHR2: [6.299, 23, 112.0, 0.32, 0.36, 0.32, 0.65, 0.45, 0.35, 0.02, 23, 28],
  BHR3: [3.543, 11, 53.0, 0.52, 0.24, 0.24, 0.5, 0.7, 0.4, 0.02, 21, 23],
  HOC: [4.574, 17, 71.5, 0.36, 0.38, 0.26, 0.5, 0.65, 0.35, 0.3, 20, 26],
  HOC1: [6.823, 16, 96.0, 0.6, 0.22, 0.18, 0.35, 0.7, 0.4, 0.35, 22, 25],
  NUR: [5.148, 15, 85.0, 0.3, 0.44, 0.26, 0.5, 0.55, 0.35, 0.45, 21, 17],
  NUR1: [4.556, 12, 74.5, 0.34, 0.42, 0.24, 0.5, 0.45, 0.35, 0.45, 21, 17],
  IMO: [4.909, 19, 74.5, 0.3, 0.42, 0.28, 0.5, 0.25, 0.4, 0.2, 27, 20],
  IMO1: [4.933, 22, 79.0, 0.3, 0.38, 0.32, 0.45, 0.2, 0.4, 0.2, 25, 20],
  IND: [4.192, 13, 69.0, 0.46, 0.3, 0.24, 0.5, 0.6, 0.4, 0.25, 20, 26],
  IST: [5.338, 14, 82.5, 0.32, 0.46, 0.22, 0.7, 0.6, 0.35, 0.2, 21, 26],
  JED: [6.174, 27, 87.0, 0.46, 0.34, 0.2, 0.4, 0.55, 0.65, 0.02, 20, 28, 1],
  MAG: [4.411, 17, 73.0, 0.28, 0.48, 0.24, 0.55, 0.35, 0.3, 0.25, 21, 24],
  MAG1: [4.25, 15, 71.0, 0.28, 0.48, 0.24, 0.55, 0.3, 0.3, 0.25, 21, 24],
  MUG: [5.245, 15, 75.5, 0.28, 0.56, 0.16, 0.7, 0.35, 0.5, 0.15, 19, 27],
  LEC: [5.842, 15, 88.5, 0.36, 0.46, 0.18, 0.65, 0.5, 0.25, 0.08, 25, 28],
  POR: [4.653, 15, 76.5, 0.28, 0.5, 0.22, 0.5, 0.5, 0.3, 0.25, 25, 20],
  SOC: [5.848, 18, 91.0, 0.36, 0.36, 0.28, 0.3, 0.45, 0.4, 0.2, 24, 22, 1],
  FUJ: [4.563, 16, 75.0, 0.42, 0.36, 0.22, 0.5, 0.55, 0.35, 0.4, 22, 20],
  VAL: [5.419, 25, 95.0, 0.36, 0.32, 0.32, 0.45, 0.25, 0.35, 0.05, 21, 29, 1],
  YEO: [5.615, 18, 94.0, 0.36, 0.4, 0.24, 0.55, 0.55, 0.45, 0.3, 21, 22],
  NOI: [5.125, 16, 81.5, 0.38, 0.42, 0.2, 0.5, 0.5, 0.3, 0.05, 21, 30],
};

/** Yarış, 305 km'yi (Monako'da 260 km) aşan en az tur sayısıdır; sprint 100 km'dir. */
const lapsFor = (distance: number, km: number): number => Math.ceil(distance / km);

export const CIRCUITS: Record<string, Circuit> = Object.fromEntries(
  Object.entries(ROWS).map(([code, r]) => [
    code,
    {
      code, km: r[0], turns: r[1], laps: lapsFor(code === 'MCO' ? 260 : 305, r[0]), sprintLaps: lapsFor(100, r[0]),
      baseLap: r[2], power: r[3], downforce: r[4], mechanical: r[5], tyreStress: r[6], overtaking: r[7],
      incident: r[8], rain: r[9], pitLoss: r[10], temperature: r[11], street: r[12] === 1,
      path: (paths as Record<string, number[]>)[code]!,
    },
  ]),
);

/** Hafta sonunun koşulduğu yerleşim: eski sezonlarda pistin o yılki hâli. */
export const layoutOf = (w: Pick<RaceWeekend, 'code' | 'layout'>): string => w.layout ?? w.code;

export const circuitOf = (code: string): Circuit => {
  const c = CIRCUITS[code];
  if (!c) throw new Error(`Pist yok: ${code}`);
  return c;
};
