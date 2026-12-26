import type { Circuit } from '../data/circuits';
import type { Compound, StintPlan } from '../model/world';
import { MODERN_ERA, type EraRules } from '../model/season';
import { fuelLoss, fuelTime, TANK, TYRES, wearLoss } from './tyres';

export interface StrategyOption { plan: StintPlan[]; stops: number; /** En hızlı plana göre tahmini fark, saniye */ delta: number; time: number }

/** Kuru zeminde planların tahmini süresi; trafik ve olaylar hesapta yoktur. */
export function strategyOptions(circuit: Circuit, laps: number, tyreCare = 1, era: EraRules = MODERN_ERA): StrategyOption[] {
  const dry = ['soft', 'medium', 'hard'] as const;
  const wearPerLap = (c: Compound) => (circuit.km / 305 / (TYRES[c].life * era.tyreLife)) * (0.65 + circuit.tyreStress * 0.7) * tyreCare;
  // Bir lastiğin ilk n turdaki toplam kaybı; her plan için yeniden toplanmasın.
  const sums = Object.fromEntries(dry.map((c) => {
    const rate = wearPerLap(c);
    const list = [0];
    for (let i = 0; i < laps; i++) list.push(list[i]! + (TYRES[c].pace + wearLoss(rate * i)));
    return [c, list];
  })) as Record<(typeof dry)[number], number[]>;
  const most = era.refuelling ? Math.floor(laps * TANK) : laps;
  /** Depo ağırlığı ve dolum süresi; ikmalsiz yıllarda her planda aynıdır, sayılmaz. */
  const fuelCost = (lens: number[]): number => !era.refuelling ? 0 : lens.reduce((sum, n, i) => {
    let weight = 0;
    for (let k = 0; k < n; k++) weight += fuelLoss((n - k) / laps, laps);
    return sum + weight * circuit.baseLap + (i === 0 ? 0 : Math.max(0, fuelTime(n / laps) - 2.6)) + Math.max(0, n - most) * 1000;
  }, 0);
  const out: StrategyOption[] = [];
  const add = (compounds: (typeof dry)[number][]): void => {
    if (era.tyres === 'two' && new Set(compounds).size < 2) return;
    if (era.tyres === 'one-set' && new Set(compounds).size > 1) return;
    // Her stint, lastiğinin ömrüyle orantılı uzunlukta başlar; sonra komşu turlarla iyileştirilir.
    const weights = compounds.map((c) => TYRES[c].life);
    const total = weights.reduce((a, b) => a + b, 0);
    const lens = weights.map((w) => Math.max(1, Math.round((laps * w) / total)));
    lens[lens.length - 1]! += laps - lens.reduce((a, b) => a + b, 0);
    if (lens.some((n) => n < 1)) return;
    const cost = (l: number[]) => (era.tyres === 'one-set' ? sums[compounds[0]!][laps]! * circuit.baseLap : l.reduce((s, n, i) => s + sums[compounds[i]!][n]! * circuit.baseLap, 0)) + fuelCost(l);
    let best = cost(lens);
    for (let improved = true; improved; ) {
      improved = false;
      for (let i = 0; i < lens.length; i++) for (let j = 0; j < lens.length; j++) {
        if (i === j || lens[i]! <= 3) continue;
        const next = [...lens];
        next[i]!--;
        next[j]!++;
        const c = cost(next);
        if (c < best - 1e-6) {
          lens.splice(0, lens.length, ...next);
          best = c;
          improved = true;
        }
      }
    }
    if (lens.some((n) => n > most)) return;
    let until = 0;
    out.push({ plan: compounds.map((compound, i) => ({ compound, until: (until += lens[i]!) })), stops: compounds.length - 1, delta: 0, time: best + (compounds.length - 1) * (circuit.pitLoss + 2.6) });
  };
  for (const a of dry) for (const b of dry) {
    add([a, b]);
    for (const c of dry) {
      add([a, b, c]);
      if (era.refuelling) for (const d of dry) add([a, b, c, d]);
    }
  }
  out.sort((a, b) => a.time - b.time);
  // Aynı lastiklerin farklı sıralarından yalnızca en hızlı ikisi kalsın.
  const seen = new Map<string, number>();
  const kept = out.filter((o) => {
    const key = o.plan.map((x) => x.compound).sort().join();
    seen.set(key, (seen.get(key) ?? 0) + 1);
    return seen.get(key)! <= 2;
  });
  const base = kept[0]?.time ?? 0;
  return kept.slice(0, 8).map((o) => ({ ...o, delta: o.time - base }));
}
