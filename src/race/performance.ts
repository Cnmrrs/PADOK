import { clamp } from '../core/random';
import type { Circuit } from '../data/circuits';
import type { GameState } from '../model/game-state';
import type { Car, CarConcept, ComponentId, EngineSupplier, Setup } from '../model/world';
import { SETUP_KEYS } from '../model/world';
import { seedRng } from '../core/rng';
import { range } from '../core/random';

export interface CarRating {
  aero: number;
  power: number;
  mechanical: number;
  /** 0-100; yüksekse lastiği korur */
  tyreCare: number;
  reliability: number;
}

/** Her anlayış bir şey kazandırırken başka bir şey kaybettirir. */
export const CONCEPT_EFFECT: Record<CarConcept, { aero: number; power: number; mechanical: number; tyreCare: number }> = {
  balanced: { aero: 0, power: 0, mechanical: 0, tyreCare: 0 },
  highDownforce: { aero: 3, power: -3.5, mechanical: 0, tyreCare: 1 },
  lowDrag: { aero: -3, power: 4, mechanical: 0, tyreCare: -2 },
  tyreFriendly: { aero: -1, power: -1, mechanical: 0.5, tyreCare: 12 },
  highSpeed: { aero: 2, power: 1.5, mechanical: -3.5, tyreCare: -4 },
};

const wavg = (car: Car, weights: Partial<Record<ComponentId, number>>, key: 'performance' | 'reliability'): number => {
  let total = 0;
  let w = 0;
  for (const [id, k] of Object.entries(weights) as [ComponentId, number][]) {
    total += car.parts[id][key] * k;
    w += k;
  }
  return total / w;
};

export function rateCar(car: Car, engine: EngineSupplier): CarRating {
  const e = CONCEPT_EFFECT[car.concept];
  return {
    aero: wavg(car, { frontWing: 0.2, rearWing: 0.17, floor: 0.4, sidepods: 0.12, engineCover: 0.11 }, 'performance') + e.aero,
    power: engine.power * 0.62 + wavg(car, { sidepods: 0.3, engineCover: 0.25, rearWing: 0.2, gearbox: 0.25 }, 'performance') * 0.38 + e.power,
    mechanical: wavg(car, { suspension: 0.4, chassis: 0.35, brakes: 0.25 }, 'performance') + e.mechanical,
    tyreCare: clamp(wavg(car, { suspension: 0.6, brakes: 0.2, floor: 0.2 }, 'performance') + e.tyreCare, 20, 99),
    reliability:
      wavg(car, { gearbox: 0.25, cooling: 0.25, brakes: 0.15, suspension: 0.1, chassis: 0.05, floor: 0.05, frontWing: 0.05, rearWing: 0.05, sidepods: 0.05 }, 'reliability') * 0.55 +
      engine.reliability * 0.45,
  };
}

export const teamRating = (s: GameState, teamId: string): CarRating => {
  const car = s.teams[teamId]!.car;
  return rateCar(car, s.engines[car.engineSupplierId]!);
};

/** Pistin isteklerine göre tek sayı. */
export const circuitRating = (r: CarRating, c: Circuit): number => r.aero * c.downforce + r.power * c.power + r.mechanical * c.mechanical;
export const averageRating = (r: CarRating): number => r.aero * 0.45 + r.power * 0.31 + r.mechanical * 0.24;

/** Bir puanlık araç farkının tur başına saniyesi. */
export const carDelta = (rating: number, c: Circuit): number => (90 - rating) * 0.0007 * c.baseLap;
/** Bir puanlık pilot farkının tur başına saniyesi. */
export const driverDelta = (skill: number, c: Circuit): number => (95 - skill) * 0.00027 * c.baseLap;

/** En iyi ayar takıma, pilota ve piste göre değişir; oyuncuya gösterilmez. */
export function idealSetup(seed: string, circuit: Circuit, driverId: string): Setup {
  const track = seedRng(`setup|${circuit.code}`);
  const own = seedRng(`${seed}|setup|${driverId}`);
  const wing = clamp(20 + circuit.downforce * 100 + range(track, -8, 8), 12, 88);
  const ideal: Setup = {
    frontWing: wing, rearWing: clamp(wing + range(track, -10, 10), 10, 90),
    rideHeight: circuit.street ? range(track, 55, 80) : range(track, 20, 50),
    stiffness: clamp(85 - circuit.mechanical * 110 + range(track, -8, 8), 12, 88), brakeBias: range(track, 35, 70),
  };
  for (const k of SETUP_KEYS) ideal[k] = Math.round(clamp(ideal[k] + range(own, -9, 9), 5, 95));
  return ideal;
}

/** 1 = kusursuz, 0 = ayar tamamen yanlış */
export function setupQuality(setup: Setup, ideal: Setup): number {
  let error = 0;
  for (const k of SETUP_KEYS) error += Math.min(1, Math.abs(setup[k] - ideal[k]) / 45) ** 1.3;
  return clamp(1 - error / SETUP_KEYS.length, 0, 1);
}
/** Kötü ayarın tur başına en fazla kaybı, saniye. */
export const setupDelta = (quality: number, c: Circuit): number => (1 - quality) * 0.013 * c.baseLap;
