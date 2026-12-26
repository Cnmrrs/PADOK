/**
 * Tohumlu rastgele sayı üreteci (mulberry32).
 * Durumu kayıt dosyasında tutulur: aynı kayıt + aynı kararlar = aynı sonuç.
 * Oyun mantığında Math.random() kullanılmaz.
 */
export interface RngState {
  s: number;
}

export function seedRng(seed: string): RngState {
  let h = 0x811c9dc5;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 0x01000193);
  return { s: h >>> 0 };
}

/** [0, 1) aralığında sayı; durumu ilerletir. */
export function nextRandom(rng: RngState): number {
  rng.s = (rng.s + 0x6d2b79f5) >>> 0;
  let t = rng.s;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export const randomInt = (rng: RngState, min: number, max: number): number =>
  min + Math.floor(nextRandom(rng) * (max - min + 1));
