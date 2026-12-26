import { svg } from '../parts';
import { pitIndex, type CarFrame, type LiveRace } from './live';

export interface RaceView {
  el: HTMLElement | SVGElement;
  draw(frames: CarFrame[], dt: number): void;
  dispose(): void;
}

/** Yukarıdan bakış. Harita bir kez çizilir, her karede yalnızca araçlar taşınır. */
export function createMap(live: LiveRace, onPick: (id: string) => void, focus: () => string = () => live.focus): RaceView {
  const { track } = live;
  const { minX, minY, maxX, maxY } = track.bounds;
  const portrait = maxY - minY > (maxX - minX) * 1.05;
  // Uzun pistler yatay ekrana sığsın diye çeyrek tur döndürülür.
  const put = (x: number, y: number): [number, number] => (portrait ? [y, x] : [x, -y]);
  const [w, hh] = portrait ? [maxY - minY, maxX - minX] : [maxX - minX, maxY - minY];
  const [x0, y0] = portrait ? [minY, minX] : [minX, -maxY];
  const unit = Math.max(w, hh * 1.7) / 100;
  const pad = unit * 5;
  const line = (from: number, to: number): string => {
    const out: string[] = [];
    for (let i = from; i <= to; i++) out.push(put(track.xs[((i % track.n) + track.n) % track.n]!, track.ys[((i % track.n) + track.n) % track.n]!).map((v) => v.toFixed(0)).join(','));
    return out.join(' ');
  };
  const offset = (index: number, side: number): [number, number] => {
    const p = track.atIndex(index);
    return put(p.x - Math.sin(p.heading) * side, p.y + Math.cos(p.heading) * side);
  };
  const sector = [0, 1, 2].map((k) => svg('polyline', { class: `map-sector s${k + 1}`, points: line(Math.floor(track.index(k / 3)), Math.ceil(k === 2 ? track.n : track.index((k + 1) / 3))), 'stroke-width': unit * 0.9 }));
  const pitLine = Array.from({ length: 21 }, (_, i) => offset(pitIndex(track, i / 20), unit * 3).map((v) => v.toFixed(0)).join(',')).join(' ');
  const [sx, sy] = put(track.xs[0]!, track.ys[0]!);
  const [ex, ey] = offset(0, unit * 1.6);
  const root = svg('svg', { class: 'race-map', viewBox: `${x0 - pad} ${y0 - pad} ${w + pad * 2} ${hh + pad * 2}`, role: 'img' },
    svg('polygon', { class: 'map-road', points: line(0, track.n - 1), 'stroke-width': unit * 1.9 }), svg('polyline', { class: 'map-pit', points: pitLine, 'stroke-width': unit * 0.6 }), ...sector,
    svg('line', { class: 'map-line', x1: sx * 2 - ex, y1: sy * 2 - ey, x2: ex, y2: ey, 'stroke-width': unit * 0.5 }));
  const cars = new Map(live.sim.cars.map((c) => {
    const text = svg('text', { y: -unit * 1.9, 'font-size': unit * 1.9, 'text-anchor': 'middle' });
    text.textContent = c.input.code;
    const g = svg('g', { class: `map-car ${c.input.isPlayer ? 'is-mine' : ''}` }, svg('circle', { r: unit * (c.input.isPlayer ? 1.35 : 1.05), fill: c.input.color, 'stroke-width': unit * 0.3 }), text);
    g.addEventListener('click', () => onPick(c.input.driverId));
    root.append(g);
    return [c.input.driverId, g] as const;
  }));
  for (const id of live.mine) root.append(cars.get(id)!);
  return {
    el: root,
    draw(frames) {
      const { flag, yellowSector } = live.sim;
      root.dataset.flag = flag;
      sector.forEach((el, i) => el.classList.toggle('is-yellow', flag === 'yellow' && i === yellowSector));
      for (const f of frames) {
        const g = cars.get(f.id)!;
        const [x, y] = f.pit !== null ? offset(pitIndex(track, f.pit), unit * 3) : (() => { const p = track.at(f.phase); return put(p.x, p.y); })();
        g.setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)})`);
        g.classList.toggle('is-out', f.out && live.sim.flag !== 'finished');
        g.classList.toggle('is-focus', f.id === focus());
      }
    },
    dispose() {},
  };
}
