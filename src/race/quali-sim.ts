import { chance, clamp, gauss, range } from '../core/random';
import { seedRng } from '../core/rng';
import type { Circuit } from '../data/circuits';
import type { EraRules } from '../model/season';
import type { QualiEntry } from '../model/world';
import { bestCompound, compoundLoss } from './tyres';
import { rainAt, type Weather } from './weather';

export type QualiRisk = 'safe' | 'normal' | 'max';
export interface QualiCar {
  driverId: string;
  teamId: string;
  /** Yakıtsız, yumuşak lastikli tur */
  lapTime: number;
  consistency: number;
  wet: number;
  risk: QualiRisk;
}

const GAIN: Record<QualiRisk, number> = { safe: 0.0018, normal: 0, max: -0.0022 };
const ERROR: Record<QualiRisk, number> = { safe: 0.35, normal: 1, max: 2.3 };

/**
 * 2006 öncesi: tek seans. 2000-2002'de bir saat içinde en iyi tur (dört deneme),
 * 2003-2005'te tek tur; hata yapanın ikinci şansı yoktur. Süreler ilk sütuna yazılır.
 */
function runSingleSession(seed: string, circuit: Circuit, weather: Weather, cars: readonly QualiCar[], runs: number): QualiEntry[] {
  const rng = seedRng(`${seed}|quali`);
  const rows = cars.map((c) => {
    let best = Infinity;
    for (let run = 0; run < runs; run++) {
      const rain = rainAt(weather, 400 + (run / runs) * 3000);
      const wetness = clamp(Math.max(rain, run === 0 ? weather.startWetness : 0) * 0.85, 0, 1);
      const tyre = bestCompound(wetness);
      const surface = circuit.baseLap * (tyre === 'dry' ? compoundLoss('soft', wetness) : compoundLoss(tyre, wetness));
      const spoiled = chance(rng, (0.05 + (100 - c.consistency) * 0.0026 + wetness * 0.12 + circuit.incident * 0.03) * ERROR[c.risk]);
      const noise = gauss(rng) * (0.09 + (100 - c.consistency) * 0.0075) * (1 + wetness * 2);
      const skill = wetness > 0.08 ? (90 - c.wet) * 0.0005 * circuit.baseLap * Math.min(1, wetness * 2) : 0;
      best = Math.min(best, c.lapTime + surface + GAIN[c.risk] * circuit.baseLap + noise + skill - run * 0.0012 * circuit.baseLap + (spoiled ? range(rng, 0.8, 4) : 0));
    }
    return { c, time: Math.round(best * 1000) / 1000 };
  });
  return rows.sort((a, b) => a.time - b.time).map(({ c, time }, i) => ({ driverId: c.driverId, teamId: c.teamId, times: [time, null, null], position: i + 1 }));
}

/** Üç bölümlü eleme. 10 araç Q3'e kalır; elenenler iki bölüme eşit dağılır. */
export function runQualifying(seed: string, circuit: Circuit, weather: Weather, cars: readonly QualiCar[], format: EraRules['qualifying'] = 'knockout'): QualiEntry[] {
  if (format !== 'knockout') return runSingleSession(seed, circuit, weather, cars, format === 'hour' ? 4 : 1);
  const rng = seedRng(`${seed}|quali`);
  const entries = new Map<string, QualiEntry>(cars.map((c) => [c.driverId, { driverId: c.driverId, teamId: c.teamId, times: [null, null, null], position: 0 }]));
  const cut = Math.max(0, Math.round((cars.length - 10) / 2));
  let field = [...cars];
  let next = cars.length;
  for (let q = 0; q < 3; q++) {
    const rain = rainAt(weather, q * 1300 + 500);
    const wetness = clamp(Math.max(rain, q === 0 ? weather.startWetness : 0) * 0.85, 0, 1);
    const tyre = bestCompound(wetness);
    const surface = circuit.baseLap * (tyre === 'dry' ? compoundLoss('soft', wetness) : compoundLoss(tyre, wetness));
    const evolution = q * 0.0028 * circuit.baseLap;
    const results = field.map((c) => {
      let best: number | null = null;
      for (let run = 0; run < 2; run++) {
        const spoiled = chance(rng, (0.05 + (100 - c.consistency) * 0.0026 + wetness * 0.12 + circuit.incident * 0.03) * ERROR[c.risk]);
        const noise = gauss(rng) * (0.09 + (100 - c.consistency) * 0.0075) * (1 + wetness * 2);
        const time =
          c.lapTime + surface - evolution + GAIN[c.risk] * circuit.baseLap + noise + (wetness > 0.08 ? (90 - c.wet) * 0.0005 * circuit.baseLap * Math.min(1, wetness * 2) : 0) - run * 0.0008 * circuit.baseLap;
        if (spoiled) {
          // Silinen ya da bozulan tur; ikisi de bozulursa güvenli bir tur kalır.
          if (run === 1 && best === null && chance(rng, 0.85)) best = time + range(rng, 0.8, 2.5);
          continue;
        }
        best = best === null ? time : Math.min(best, time);
      }
      return { c, time: best === null ? null : Math.round(best * 1000) / 1000 };
    });
    results.sort((a, b) => (a.time ?? 9999) - (b.time ?? 9999));
    for (const r of results) entries.get(r.c.driverId)!.times[q as 0 | 1 | 2] = r.time;
    const keep = q === 2 ? 0 : results.length - cut;
    for (let i = results.length - 1; i >= keep; i--) entries.get(results[i]!.c.driverId)!.position = next--;
    field = results.slice(0, keep).map((r) => r.c);
  }
  return [...entries.values()].sort((a, b) => a.position - b.position);
}
