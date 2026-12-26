import { clamp, range } from '../core/random';
import { seedRng } from '../core/rng';
import type { Circuit } from '../data/circuits';

export interface WeatherPoint { t: number; rain: number }
export interface Weather {
  /** Yağış şiddeti 0-1, zamana göre doğrusal ara değer */
  points: WeatherPoint[];
  startWetness: number;
  temperature: number;
  wind: number;
}

export function createWeather(seed: string, circuit: Circuit, duration: number): Weather {
  const rng = seedRng(`${seed}|weather`);
  const r = (a: number, b: number) => range(rng, a, b);
  const points: WeatherPoint[] = [{ t: 0, rain: 0 }];
  let startWetness = 0;
  if (r(0, 1) < circuit.rain) {
    const kind = r(0, 1);
    const peak = r(0.25, 0.95);
    if (kind < 0.35) {
      // Baştan yağışlı, sonra kuruyan pist
      startWetness = peak * 0.8;
      points[0]!.rain = peak * 0.7;
      const stop = duration * r(0.15, 0.7);
      points.push({ t: stop * 0.7, rain: peak * 0.5 }, { t: stop, rain: 0 });
    } else if (kind < 0.8) {
      const from = duration * r(0.15, 0.7);
      const to = from + duration * r(0.12, 0.45);
      points.push({ t: from, rain: 0 }, { t: from + 240, rain: peak }, { t: to, rain: peak * r(0.3, 1) }, { t: to + 300, rain: 0 });
    } else {
      startWetness = peak;
      points[0]!.rain = peak;
      points.push({ t: duration * 0.5, rain: r(0.3, 0.95) }, { t: duration, rain: r(0.1, 0.8) });
    }
  }
  points.push({ t: duration * 2, rain: points.at(-1)!.rain });
  return { points, startWetness, temperature: Math.round(circuit.temperature + r(-5, 5)), wind: Math.round(r(2, 28)) };
}

export function rainAt(w: Weather, t: number): number {
  const i = w.points.findIndex((p) => p.t >= t);
  if (i <= 0) return w.points[Math.max(0, i === -1 ? w.points.length - 1 : 0)]!.rain;
  const [a, b] = [w.points[i - 1]!, w.points[i]!];
  return a.rain + (b.rain - a.rain) * ((t - a.t) / Math.max(1, b.t - a.t));
}

/**
 * Tahmin gerçeğin aynısı değildir: ileri bakıldıkça ve ekip zayıfladıkça
 * zaman ve şiddet kayar. Aynı an için hep aynı tahmin çıkar.
 */
export function forecast(w: Weather, seed: string, now: number, ahead: number, skill: number): number {
  const slot = Math.floor((now + ahead) / 300);
  const rng = seedRng(`${seed}|forecast|${slot}|${Math.floor(now / 600)}`);
  const error = (1 - skill / 130) * clamp(ahead / 1800, 0.1, 1);
  const seen = rainAt(w, Math.max(0, now + ahead + range(rng, -900, 900) * error));
  return clamp(seen + range(rng, -0.45, 0.45) * error, 0, 1);
}
