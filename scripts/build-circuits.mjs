// Pist çizgileri → src/data/generated/circuit-paths.json
//   f1-circuits.geojson: github.com/bacinger/f1-circuits (MIT, Tomislav Bacinger)
//   eski yerleşimler:    github.com/f1db/f1db (CC BY 4.0)
// Kullanım: node scripts/build-circuits.mjs   (iki kaynağı da ağdan okur)
import { writeFileSync } from 'node:fs';
import { evenPoints, isClockwise, svgPoints, toPath } from './svg-path.mjs';

const POINTS = 240;
const GEO = 'https://raw.githubusercontent.com/bacinger/f1-circuits/master/f1-circuits.geojson';
const F1DB = 'https://raw.githubusercontent.com/f1db/f1db/main/src/assets/circuits/black-outline/';

const IDS = {
  MEL: 'au-1953', SHA: 'cn-2004', SUZ: 'jp-1962', MIA: 'us-2022', MTL: 'ca-1978', MCO: 'mc-1929', BCN: 'es-1991',
  SPI: 'at-1969', SIL: 'gb-1948', SPA: 'be-1925', BUD: 'hu-1986', ZAN: 'nl-1948', MNZ: 'it-1922', MAD: 'es-2026',
  BAK: 'az-2016', SEP: 'my-1999', SIN: 'sg-2008', AUS: 'us-2012', MEX: 'mx-1962', SAO: 'br-1940', LVG: 'us-2023',
  LUS: 'qa-2004', YAS: 'ae-2009',
  // Yalnızca eski sezonlarda kullanılanlar
  BHR: 'bh-2002', HOC: 'de-1932', NUR: 'de-1927', IMO: 'it-1953', IND: 'us-1909', IST: 'tr-2005', JED: 'sa-2021',
  MAG: 'fr-1960', MUG: 'it-1914', LEC: 'fr-1969', POR: 'pt-2008', SOC: 'ru-2014',
};
/** Çizimin başladığı yer start çizgisi değilse: start çizgisinin nokta sırası (240 üzerinden). */
const START = { MCO: 172, SIL: 128 };
const ANTICLOCKWISE = new Set(['MIA', 'BAK', 'SIN', 'AUS', 'SAO', 'LVG', 'YAS', 'IMO', 'IST', 'JED', 'IMO1', 'YEO', 'SIN1', 'YAS1']);

/** Eski yerleşimler: f1db yerleşimi, uzunluk (km), start çizgisinin nokta sırası (çizimden okunarak belirlendi). */
const LAYOUTS = {
  MEL1: ['melbourne-1', 5.303, 21], BCN2: ['catalunya-2', 4.73, 17], BCN3: ['catalunya-4', 4.655, 18], SIL7: ['silverstone-7', 5.141, 75],
  BUD0: ['hungaroring-2', 3.975, 221], YAS1: ['yas-marina-1', 5.554, 'YAS'], SIN1: ['marina-bay-1', 5.073, 'SIN'], HOC1: ['hockenheimring-3', 6.823, 9],
  NUR1: ['nurburgring-3', 4.556, 22], IMO1: ['imola-2', 4.933, 230], MAG1: ['magny-cours-2', 4.25, 10], BHR2: ['bahrain-2', 6.299, 19],
  BHR3: ['bahrain-3', 3.543, 139], FUJ: ['fuji-2', 4.563, 205], VAL: ['valencia-1', 5.419, 157], YEO: ['yeongam-1', 5.615, 222], NOI: ['buddh-1', 5.125, 207],
};

const roll = (pts, k) => [...pts.slice(k), ...pts.slice(0, k)];
const reverse = (pts) => [pts[0], ...pts.slice(1).reverse()];
const pairs = (flat) => Array.from({ length: flat.length / 2 }, (_, i) => [flat[i * 2], flat[i * 2 + 1]]);

/** a ile aynı yere düşen b noktasının sırası (iki çizim aynı yönde olmalı). */
function matchStart(a, b) {
  const norm = (p) => { const cx = p.reduce((s, q) => s + q[0], 0) / p.length; const cy = p.reduce((s, q) => s + q[1], 0) / p.length; return p.map((q) => [q[0] - cx, q[1] - cy]); };
  const [x, y] = [norm(a), norm(b)];
  let best = [-Infinity, 0];
  for (let k = 0; k < y.length; k++) {
    let c = 0; let s = 0;
    x.forEach((p, i) => { const q = y[(i + k) % y.length]; c += p[0] * q[0] + p[1] * q[1]; s += p[1] * q[0] - p[0] * q[1]; });
    if (Math.hypot(c, s) > best[0]) best = [Math.hypot(c, s), k];
  }
  return best[1];
}

const text = async (url) => { const r = await fetch(url); if (!r.ok) throw new Error(`${url}: ${r.status}`); return r.text(); };
const geo = JSON.parse(await text(GEO));
const out = {};
for (const [code, id] of Object.entries(IDS)) {
  const f = geo.features.find((x) => x.properties.id === id);
  if (!f) throw new Error(`${code} (${id}) yok`);
  const c = f.geometry.type === 'MultiLineString' ? f.geometry.coordinates.flat() : f.geometry.coordinates;
  const lat0 = (c.reduce((s, p) => s + p[1], 0) / c.length) * (Math.PI / 180);
  let { pts, total } = evenPoints(c.map(([lon, lat]) => [lon * 111320 * Math.cos(lat0), -lat * 110540]), POINTS);
  if (isClockwise(pts) === ANTICLOCKWISE.has(code)) { pts = reverse(pts); console.log(code, 'yönü çevrildi'); }
  out[code] = toPath(roll(pts, START[code] ?? 0), 1);
  if (Math.abs(total / f.properties.length - 1) > 0.02) console.log(code, 'uzunluk farkı', Math.round(total), f.properties.length);
}
await Promise.all(Object.entries(LAYOUTS).map(async ([code, [layout, km, start]]) => {
  let { pts, total } = evenPoints(svgPoints(await text(`${F1DB}${layout}.svg`)), POINTS);
  if (isClockwise(pts) === ANTICLOCKWISE.has(code)) pts = reverse(pts);
  const k = typeof start === 'string' ? matchStart(pairs(out[start]), pts) : start;
  out[code] = toPath(roll(pts, k), (km * 1000) / total);
}));
const sorted = Object.fromEntries([...Object.keys(IDS), ...Object.keys(LAYOUTS)].map((k) => [k, out[k]]));
writeFileSync('src/data/generated/circuit-paths.json', JSON.stringify(sorted));
console.log(Object.keys(sorted).length, 'yerleşim yazıldı');
