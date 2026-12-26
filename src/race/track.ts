import type { Circuit } from '../data/circuits';

export interface TrackPoint { x: number; y: number; /** Yön, radyan */ heading: number; /** km/sa */ speed: number }

/**
 * Pist çizgisinin görüntü için işlenmiş hâli. Yarış motoru aracın turdaki zaman payını bilir;
 * burada virajlar yavaş, düzlükler hızlı geçilecek biçimde konuma çevrilir. Sonucu etkilemez.
 */
export class Track {
  readonly n: number;
  readonly xs: Float64Array;
  readonly ys: Float64Array;
  readonly speeds: Float64Array;
  readonly length: number;
  readonly bounds: { minX: number; minY: number; maxX: number; maxY: number };
  #time: Float64Array;

  constructor(circuit: Pick<Circuit, 'path' | 'km'>, detail = 4) {
    const src = circuit.path.length / 2;
    const n = (this.n = src * detail);
    const xs = (this.xs = new Float64Array(n));
    const ys = (this.ys = new Float64Array(n));
    const p = (i: number, k: 0 | 1): number => circuit.path[(((i % src) + src) % src) * 2 + k]!;
    for (let i = 0; i < src; i++) {
      for (let j = 0; j < detail; j++) {
        const u = j / detail;
        const curve = (k: 0 | 1): number => {
          const [a, b, c, d] = [p(i - 1, k), p(i, k), p(i + 1, k), p(i + 2, k)];
          return 0.5 * (2 * b + (c - a) * u + (2 * a - 5 * b + 4 * c - d) * u * u + (3 * b - a - 3 * c + d) * u ** 3);
        };
        xs[i * detail + j] = curve(0);
        ys[i * detail + j] = curve(1);
      }
    }
    const seg = new Float64Array(n);
    let length = 0;
    for (let i = 0; i < n; i++) length += seg[i] = Math.hypot(xs[(i + 1) % n]! - xs[i]!, ys[(i + 1) % n]! - ys[i]!);
    this.length = length;
    // Viraj hızı eğrilikten, sonra fren ve hızlanma sınırı (m/s).
    const v = new Float64Array(n);
    const span = detail * 2;
    for (let i = 0; i < n; i++) {
      const a = Math.atan2(ys[i]! - ys[(i - span + n) % n]!, xs[i]! - xs[(i - span + n) % n]!);
      const b = Math.atan2(ys[(i + span) % n]! - ys[i]!, xs[(i + span) % n]! - xs[i]!);
      const turn = Math.abs(Math.atan2(Math.sin(b - a), Math.cos(b - a)));
      const radius = (span * (length / n)) / Math.max(turn, 1e-4);
      v[i] = Math.min(92, Math.max(19, Math.sqrt(radius * 32)));
    }
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < n; i++) v[(i + 1) % n] = Math.min(v[(i + 1) % n]!, Math.sqrt(v[i]! ** 2 + 2 * 11 * seg[i]!));
      for (let i = n - 1; i >= 0; i--) v[i] = Math.min(v[i]!, Math.sqrt(v[(i + 1) % n]! ** 2 + 2 * 38 * seg[i]!));
    }
    this.speeds = v.map((x) => x * 3.6);
    this.#time = new Float64Array(n + 1);
    for (let i = 0; i < n; i++) this.#time[i + 1] = this.#time[i]! + (2 * seg[i]!) / (v[i]! + v[(i + 1) % n]!);
    const total = this.#time[n]!;
    for (let i = 0; i <= n; i++) this.#time[i]! /= total;
    this.bounds = { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) };
  }

  /** Turun zaman payı (0-1) → pist üzerindeki kesirli nokta sırası */
  index(phase: number): number {
    const p = ((phase % 1) + 1) % 1;
    let lo = 0;
    let hi = this.n;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (this.#time[mid]! <= p) lo = mid;
      else hi = mid;
    }
    const w = this.#time[hi]! - this.#time[lo]!;
    return lo + (w > 0 ? (p - this.#time[lo]!) / w : 0);
  }

  atIndex(index: number): TrackPoint {
    const n = this.n;
    const i = ((index % n) + n) % n;
    const a = Math.floor(i);
    const b = (a + 1) % n;
    const c = (a + 2) % n;
    const u = i - a;
    const mix = (arr: Float64Array): number => arr[a]! + (arr[b]! - arr[a]!) * u;
    const h1 = Math.atan2(this.ys[b]! - this.ys[a]!, this.xs[b]! - this.xs[a]!);
    const h2 = Math.atan2(this.ys[c]! - this.ys[b]!, this.xs[c]! - this.xs[b]!);
    return { x: mix(this.xs), y: mix(this.ys), heading: h1 + Math.atan2(Math.sin(h2 - h1), Math.cos(h2 - h1)) * u, speed: mix(this.speeds) };
  }
  at(phase: number): TrackPoint {
    return this.atIndex(this.index(phase));
  }
}
