// 2000-2025 takvim, kadro ve sıralamalar → src/data/generated/history.json
// Kaynak: github.com/f1db/f1db (CC BY 4.0). Kullanım: node scripts/build-history.mjs
import { writeFileSync } from 'node:fs';

const RAW = 'https://raw.githubusercontent.com/f1db/f1db/main/src/data/';
const FIRST = 2000;
const LAST = 2025;

/** f1db pist yerleşimi → oyundaki yerleşim. Aynı satırdakiler arasındaki fark birkaç metredir. */
const LAYOUT = {
  'melbourne-1': 'MEL1', 'melbourne-2': 'MEL', 'interlagos-2': 'SAO', 'imola-2': 'IMO1', 'imola-3': 'IMO', 'silverstone-7': 'SIL7', 'silverstone-8': 'SIL',
  'catalunya-2': 'BCN2', 'catalunya-3': 'BCN2', 'catalunya-4': 'BCN3', 'catalunya-5': 'BCN3', 'catalunya-6': 'BCN', 'nurburgring-3': 'NUR1', 'nurburgring-4': 'NUR',
  'monaco-5': 'MCO', 'monaco-6': 'MCO', 'montreal-5': 'MTL', 'montreal-6': 'MTL', 'magny-cours-2': 'MAG1', 'magny-cours-3': 'MAG', 'spielberg-3': 'SPI',
  'hockenheimring-3': 'HOC1', 'hockenheimring-4': 'HOC', 'hungaroring-2': 'BUD0', 'hungaroring-3': 'BUD', 'spa-francorchamps-2': 'SPA', 'spa-francorchamps-3': 'SPA', 'spa-francorchamps-4': 'SPA',
  'monza-7': 'MNZ', 'indianapolis-2': 'IND', 'suzuka-1': 'SUZ', 'suzuka-2': 'SUZ', 'sepang-1': 'SEP', 'bahrain-1': 'BHR', 'bahrain-2': 'BHR2', 'bahrain-3': 'BHR3',
  'shanghai-1': 'SHA', 'istanbul-1': 'IST', 'fuji-2': 'FUJ', 'valencia-1': 'VAL', 'marina-bay-1': 'SIN1', 'marina-bay-2': 'SIN1', 'marina-bay-3': 'SIN1', 'marina-bay-4': 'SIN',
  'yas-marina-1': 'YAS1', 'yas-marina-2': 'YAS', 'yeongam-1': 'YEO', 'buddh-1': 'NOI', 'austin-1': 'AUS', 'sirius-1': 'SOC', 'mexico-city-3': 'MEX', 'baku-1': 'BAK',
  'paul-ricard-3': 'LEC', 'mugello-1': 'MUG', 'portimao-1': 'POR', 'zandvoort-5': 'ZAN', 'lusail-1': 'LUS', 'jeddah-1': 'JED', 'miami-1': 'MIA', 'las-vegas-1': 'LVG',
};
const ISO = {
  italy: 'IT', germany: 'DE', 'united-kingdom': 'GB', france: 'FR', brazil: 'BR', canada: 'CA', japan: 'JP', finland: 'FI', netherlands: 'NL', spain: 'ES', austria: 'AT', argentina: 'AR',
  australia: 'AU', sweden: 'SE', czechia: 'CZ', malaysia: 'MY', colombia: 'CO', hungary: 'HU', ireland: 'IE', denmark: 'DK', belgium: 'BE', india: 'IN', portugal: 'PT', 'united-states-of-america': 'US',
  switzerland: 'CH', poland: 'PL', venezuela: 'VE', israel: 'IL', russia: 'RU', china: 'CN', mexico: 'MX', 'hong-kong': 'HK', monaco: 'MC', 'new-zealand': 'NZ', indonesia: 'ID', thailand: 'TH', estonia: 'EE',
};
/**
 * Kadro ilk yarışa çıkan iki pilottur. Buradaki yıllarda asıl pilot ilk yarışı kaçırmıştı
 * ya da kaynak ikinci pilotu test pilotu olarak yazıyor.
 */
const SEATS = { '2015 mclaren': ['jenson-button', 'fernando-alonso'], '2022 aston-martin': ['lance-stroll', 'sebastian-vettel'], '2005 red-bull': ['david-coulthard', 'christian-klien'], '2017 sauber': ['marcus-ericsson', 'pascal-wehrlein'], '2011 hrt': ['vitantonio-liuzzi', 'narain-karthikeyan'] };
/** Resmî tabloda silinen puanlar yerine pistte alınanlar: araç gücü bunlardan tahmin edilir. */
const TRACK_POINTS = { '2007 mclaren': 203, '2018 force-india': 111, '2020 racing-point': 210 };

const get = async (path) => {
  for (let i = 0; ; i++) {
    try {
      const r = await fetch(RAW + path, { signal: AbortSignal.timeout(15000) });
      if (!r.ok) throw new Error(String(r.status));
      return await r.text();
    } catch (e) {
      if (i >= 4) throw new Error(`${path}: ${e.message}`);
      await new Promise((r) => setTimeout(r, 500 * 2 ** i));
    }
  }
};
const pool = async (items, run, size = 24) => {
  const out = [];
  let k = 0;
  await Promise.all(Array.from({ length: size }, async () => { while (k < items.length) { const i = k++; out[i] = await run(items[i]); } }));
  return out;
};
const fields = (t) => Object.fromEntries([...t.matchAll(/^(\w+):[ \t]*(.*)$/gm)].map((m) => [m[1], m[2].trim()]));
const items = (t) => t.split(/^- /m).slice(1).map((b) => b.replace(/^ {2}/gm, ''));
const rounds = (t) => t.split(',').filter(Boolean).flatMap((p) => { const [a, b = a] = p.split('-').map(Number); return Array.from({ length: b - a + 1 }, (_, i) => a + i); });

const years = Array.from({ length: LAST - FIRST + 1 }, (_, i) => FIRST + i);
const tree = await (await fetch('https://api.github.com/repos/f1db/f1db/git/trees/main:src%2Fdata%2Fseasons?recursive=1')).json();
if (!tree.tree || tree.truncated) throw new Error(`Dosya listesi alınamadı: ${tree.message ?? 'eksik'}`);
const files = tree.tree.map((x) => x.path);
const raceFiles = files.filter((p) => /\/race\.yml$/.test(p) && +p.slice(0, 4) >= FIRST && +p.slice(0, 4) <= LAST).sort();
const sprints = new Set(files.filter((p) => p.endsWith('sprint-race-results.yml')).map((p) => p.replace(/\/[^/]+$/, '')));

const seasons = Object.fromEntries(years.map((y) => [y, { races: [], teams: [] }]));
const races = await pool(raceFiles, async (p) => ({ year: p.slice(0, 4), dir: p.replace('/race.yml', ''), ...fields(await get(`seasons/${p}`)) }));
for (const r of races) {
  const layout = LAYOUT[r.circuitLayoutId];
  if (!layout) throw new Error(`Yerleşim eşlenmedi: ${r.circuitLayoutId}`);
  seasons[r.year].races.push([layout, r.grandPrixId, r.date, sprints.has(r.dir) ? 1 : 0]);
}

const standings = (t) => items(t).map(fields);
const numbers = {};
const firstSeen = {};
await pool([FIRST - 1, ...years], async (y) => {
  const [entrants, teams, drivers] = await Promise.all(['entrants', 'constructor-standings', 'driver-standings'].map((f) => get(`seasons/${y}/${f}.yml`)));
  const teamRows = new Map();
  for (const r of standings(teams)) if (!teamRows.has(r.constructorId) || r.position !== 'EX') teamRows.set(r.constructorId, { position: Number(r.position) || 99, points: TRACK_POINTS[`${y} ${r.constructorId}`] ?? Number(r.points) });
  const lines = new Map();
  for (const block of items(entrants)) {
    const e = fields(block);
    const line = lines.get(e.constructorId) ?? { engine: e.engineManufacturerId, drivers: [] };
    for (const m of block.matchAll(/- driverId: (\S+)((?:\n {4}\S.*)*)/g)) {
      const d = fields(m[2].replace(/^ {4}/gm, ''));
      line.drivers.push({ id: m[1], rounds: rounds(d.rounds ?? ''), test: d.testDriver === 'true' });
      firstSeen[m[1]] = Math.min(firstSeen[m[1]] ?? 9999, y);
    }
    lines.set(e.constructorId, line);
  }
  const s = (seasons[y] ??= { races: [], teams: [] });
  s.order = [...teamRows].sort((a, b) => a[1].position - b[1].position || b[1].points - a[1].points).map(([id]) => id);
  s.champion = standings(drivers)[0].driverId;
  if (y < FIRST) return;
  const opener = races.find((r) => r.year === String(y) && r.round === '1');
  numbers[y] = Object.fromEntries(items(await get(`seasons/${opener.dir}/race-results.yml`)).map(fields).map((r) => [r.driverId, Number(r.driverNumber) || 0]));
  for (const [id, line] of lines) {
    const seats = SEATS[`${y} ${id}`] ?? line.drivers.filter((d) => !d.test && d.rounds.includes(1)).map((d) => d.id);
    if (seats.length !== 2) throw new Error(`${y} ${id}: ${seats.length} yarış pilotu (${line.drivers.map((d) => d.id).join(', ')})`);
    const tests = [...new Set(line.drivers.filter((d) => d.test && !seats.includes(d.id)).map((d) => d.id))].slice(0, 2);
    s.teams.push([id, line.engine, teamRows.get(id)?.points ?? 0, seats, tests]);
  }
  s.teams.sort((a, b) => b[2] - a[2] || s.order.indexOf(a[0]) - s.order.indexOf(b[0]));
});

const ids = [...new Set(years.flatMap((y) => [seasons[y].champion, ...seasons[y].teams.flatMap((t) => [...t[3], ...t[4]])]))].sort();
const drivers = Object.fromEntries((await pool(ids, async (id) => {
  const d = fields(await get(`drivers/${id}.yml`));
  if (!ISO[d.nationalityCountryId]) throw new Error(`Ülke eşlenmedi: ${d.nationalityCountryId}`);
  return [id, [d.name, d.dateOfBirth, ISO[d.nationalityCountryId], firstSeen[id]]];
})));
const constructors = [...new Set(Object.values(seasons).flatMap((s) => s.order))].sort();
const names = Object.fromEntries(await pool(constructors, async (id) => [id, fields(await get(`constructors/${id}.yml`)).name]));

writeFileSync('src/data/generated/history.json', JSON.stringify({ seasons, numbers, drivers, constructors: names }));
console.log(years.length, 'sezon,', races.length, 'yarış,', ids.length, 'pilot,', constructors.length, 'takım');
