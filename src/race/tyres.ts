import type { Compound } from '../model/world';

export interface TyreSpec {
  /** Yeni lastiğin tur başına farkı, referans turun oranı olarak */
  pace: number;
  /** Tam aşınana kadar gidilen yarış mesafesi oranı (orta zorlukta pist) */
  life: number;
  /** En iyi çalıştığı pist ıslaklığı */
  wetness: number;
}

export const TYRES: Record<Compound, TyreSpec> = {
  soft: { pace: 0, life: 0.34, wetness: 0 },
  medium: { pace: 0.0052, life: 0.5, wetness: 0 },
  hard: { pace: 0.0105, life: 0.72, wetness: 0 },
  inter: { pace: 0.03, life: 0.6, wetness: 0.42 },
  wet: { pace: 0.055, life: 0.75, wetness: 0.85 },
};
/** Yakıt ikmalli yıllarda deponun aldığı yakıt, yarış mesafesinin oranı olarak. Tahmin. */
export const TANK = 0.65;
/** Hortumun takılıp sökülmesi ve bir yarışlık yakıtın dolum süresi, saniye. Tahmin. */
export const fuelTime = (share: number): number => (share > 0 ? 2.2 + share * 12.5 : 0);
/** Dolu depo ile boş depo arasındaki tur farkı, referans turun oranı */
export const fuelLoss = (share: number, laps: number): number => share * 0.034 * Math.min(1, laps / 50);
export const isDry = (c: Compound): boolean => c === 'soft' || c === 'medium' || c === 'hard';

/** Aşınmanın tur kaybı: önce yavaş artar, 0,85'ten sonra uçurum. */
export const wearLoss = (wear: number): number => 0.021 * wear ** 1.5 + (wear > 0.85 ? (wear - 0.85) * 0.17 : 0);

/** Yanlış lastiğin pist ıslaklığına göre kaybı, referans turun oranı. */
export function wetLoss(c: Compound, wetness: number): number {
  const base = wetness * 0.115;
  if (isDry(c)) return base + (wetness > 0.12 ? (wetness - 0.12) ** 1.15 * 0.42 : 0);
  if (c === 'inter') return base + (wetness > 0.62 ? (wetness - 0.62) * 0.3 : 0) + (wetness < 0.2 ? (0.2 - wetness) * 0.12 : 0);
  return base + (wetness < 0.55 ? (0.55 - wetness) * 0.09 : 0);
}

/** Kuru lastik turuna göre toplam yavaşlık; hangi lastiğin doğru olduğunu bulmak için. */
export const compoundLoss = (c: Compound, wetness: number): number => TYRES[c].pace + wetLoss(c, wetness);
export function bestCompound(wetness: number): 'dry' | 'inter' | 'wet' {
  const dry = compoundLoss('medium', wetness);
  const inter = compoundLoss('inter', wetness);
  const wet = compoundLoss('wet', wetness);
  return dry <= inter && dry <= wet ? 'dry' : inter <= wet ? 'inter' : 'wet';
}
