import { nextRandom, type RngState } from './rng';

export const clamp = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const chance = (rng: RngState, p: number): boolean => nextRandom(rng) < p;
export const range = (rng: RngState, min: number, max: number): number => min + nextRandom(rng) * (max - min);
export const pick = <T>(rng: RngState, list: readonly T[]): T => {
  if (list.length === 0) throw new Error('Boş listeden seçim');
  return list[Math.floor(nextRandom(rng) * list.length)]!;
};
/** Ortalama 0, standart sapma 1; ±3 ile sınırlı. */
export function gauss(rng: RngState): number {
  const u = Math.max(1e-9, nextRandom(rng));
  return clamp(Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * nextRandom(rng)), -3, 3);
}
export function shuffle<T>(rng: RngState, list: readonly T[]): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(nextRandom(rng) * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}
export const sum = (list: readonly number[]): number => list.reduce((a, b) => a + b, 0);
export const mean = (list: readonly number[]): number => (list.length ? sum(list) / list.length : 0);
export const round = (n: number, step: number): number => Math.round(n / step) * step;
