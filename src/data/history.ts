import { addDays } from '../core/date';
import type { Localized } from '../model/message';
import { MODERN_ERA, type EraRules, type Provenance, type RaceWeekend, type SeasonPack, type Sourced } from '../model/season';
import type { Trait } from '../model/world';
import raw from './generated/history.json';
import { SEASON_2026 } from './season-2026';
import { DEFAULT_PEAK, LEAN, PEAK } from './history-ratings';
import { ENGINE_META, TEAM_META } from './history-teams';
import type { DriverSeed, EngineSeed, FreeDriverSeed, SeasonWorld, TeamSeed } from './teams-2026';

/** Takvim, kadro, motor, puan ve doğum tarihi: f1db (CC BY 4.0), `scripts/build-history.mjs` ile üretildi. */
export const HISTORY_SOURCE = 'https://github.com/f1db/f1db';
const RULES = 'https://en.wikipedia.org/wiki/History_of_Formula_One_regulations';
export const FIRST_SEASON = 2000;
export const LAST_HISTORIC = 2025;

type TeamRow = [constructor: string, engine: string, points: number, seats: string[], tests: string[]];
interface SeasonRow { races: [layout: string, gp: string, date: string, sprint: 0 | 1][]; teams: TeamRow[]; order: string[]; champion: string }
const data = raw as unknown as {
  seasons: Record<string, SeasonRow>;
  numbers: Record<string, Record<string, number>>;
  drivers: Record<string, [name: string, birth: string, nat: string, firstYear: number]>;
  constructors: Record<string, string>;
};
export const isHistoric = (year: number): boolean => year >= FIRST_SEASON && year <= LAST_HISTORIC;

const l = (tr: string, en: string): Localized => ({ tr, en });
const GP: Record<string, Localized> = {
  australia: l('Avustralya GP', 'Australian GP'), brazil: l('Brezilya GP', 'Brazilian GP'), 'san-marino': l('San Marino GP', 'San Marino GP'), 'great-britain': l('Britanya GP', 'British GP'), spain: l('İspanya GP', 'Spanish GP'),
  europe: l('Avrupa GP', 'European GP'), monaco: l('Monako GP', 'Monaco GP'), canada: l('Kanada GP', 'Canadian GP'), france: l('Fransa GP', 'French GP'), austria: l('Avusturya GP', 'Austrian GP'), germany: l('Almanya GP', 'German GP'),
  hungary: l('Macaristan GP', 'Hungarian GP'), belgium: l('Belçika GP', 'Belgian GP'), italy: l('İtalya GP', 'Italian GP'), 'united-states': l('ABD GP', 'United States GP'), japan: l('Japonya GP', 'Japanese GP'), malaysia: l('Malezya GP', 'Malaysian GP'),
  bahrain: l('Bahreyn GP', 'Bahrain GP'), china: l('Çin GP', 'Chinese GP'), turkey: l('Türkiye GP', 'Turkish GP'), singapore: l('Singapur GP', 'Singapore GP'), 'abu-dhabi': l('Abu Dabi GP', 'Abu Dhabi GP'), korea: l('Kore GP', 'Korean GP'),
  india: l('Hindistan GP', 'Indian GP'), russia: l('Rusya GP', 'Russian GP'), mexico: l('Meksika GP', 'Mexican GP'), azerbaijan: l('Azerbaycan GP', 'Azerbaijan GP'), styria: l('Steiermark GP', 'Styrian GP'), '70th-anniversary': l('70. Yıl GP', '70th Anniversary GP'),
  tuscany: l('Toskana GP', 'Tuscan GP'), eifel: l('Eifel GP', 'Eifel GP'), portugal: l('Portekiz GP', 'Portuguese GP'), 'emilia-romagna': l('Emilia-Romagna GP', 'Emilia Romagna GP'), sakhir: l('Sakhir GP', 'Sakhir GP'), netherlands: l('Hollanda GP', 'Dutch GP'),
  'sao-paulo': l('São Paulo GP', 'São Paulo GP'), qatar: l('Katar GP', 'Qatar GP'), 'saudi-arabia': l('Suudi Arabistan GP', 'Saudi Arabian GP'), miami: l('Miami GP', 'Miami GP'), 'las-vegas': l('Las Vegas GP', 'Las Vegas GP'),
};
/** Pist → [pist adı, yer, ülke]. Yerleşim kodunun ilk üç harfi pisttir. */
const PLACE: Record<string, [string, Localized, string]> = {
  MEL: ['Albert Park Circuit', l('Melbourne', 'Melbourne'), 'AU'], SAO: ['Interlagos', l('São Paulo', 'São Paulo'), 'BR'], IMO: ['Autodromo Enzo e Dino Ferrari', l('Imola', 'Imola'), 'IT'], SIL: ['Silverstone Circuit', l('Silverstone', 'Silverstone'), 'GB'],
  BCN: ['Circuit de Barcelona-Catalunya', l('Montmeló', 'Montmeló'), 'ES'], NUR: ['Nürburgring', l('Nürburg', 'Nürburg'), 'DE'], MCO: ['Circuit de Monaco', l('Monako', 'Monaco'), 'MC'], MTL: ['Circuit Gilles Villeneuve', l('Montreal', 'Montreal'), 'CA'],
  MAG: ['Circuit de Nevers Magny-Cours', l('Magny-Cours', 'Magny-Cours'), 'FR'], SPI: ['Red Bull Ring', l('Spielberg', 'Spielberg'), 'AT'], HOC: ['Hockenheimring', l('Hockenheim', 'Hockenheim'), 'DE'], BUD: ['Hungaroring', l('Mogyoród', 'Mogyoród'), 'HU'],
  SPA: ['Circuit de Spa-Francorchamps', l('Stavelot', 'Stavelot'), 'BE'], MNZ: ['Autodromo Nazionale Monza', l('Monza', 'Monza'), 'IT'], IND: ['Indianapolis Motor Speedway', l('Indianapolis', 'Indianapolis'), 'US'], SUZ: ['Suzuka Circuit', l('Suzuka', 'Suzuka'), 'JP'],
  SEP: ['Sepang International Circuit', l('Sepang', 'Sepang'), 'MY'], BHR: ['Bahrain International Circuit', l('Sakhir', 'Sakhir'), 'BH'], SHA: ['Shanghai International Circuit', l('Şanghay', 'Shanghai'), 'CN'], IST: ['Istanbul Park', l('İstanbul', 'Istanbul'), 'TR'],
  FUJ: ['Fuji Speedway', l('Oyama', 'Oyama'), 'JP'], VAL: ['Valencia Street Circuit', l('Valencia', 'Valencia'), 'ES'], SIN: ['Marina Bay Street Circuit', l('Singapur', 'Singapore'), 'SG'], YAS: ['Yas Marina Circuit', l('Abu Dabi', 'Abu Dhabi'), 'AE'],
  YEO: ['Korea International Circuit', l('Yeongam', 'Yeongam'), 'KR'], NOI: ['Buddh International Circuit', l('Greater Noida', 'Greater Noida'), 'IN'], AUS: ['Circuit of the Americas', l('Austin', 'Austin'), 'US'], SOC: ['Sochi Autodrom', l('Soçi', 'Sochi'), 'RU'],
  MEX: ['Autódromo Hermanos Rodríguez', l('Meksiko', 'Mexico City'), 'MX'], BAK: ['Baku City Circuit', l('Bakü', 'Baku'), 'AZ'], LEC: ['Circuit Paul Ricard', l('Le Castellet', 'Le Castellet'), 'FR'], MUG: ['Autodromo del Mugello', l('Scarperia', 'Scarperia'), 'IT'],
  POR: ['Autódromo Internacional do Algarve', l('Portimão', 'Portimão'), 'PT'], ZAN: ['Circuit Zandvoort', l('Zandvoort', 'Zandvoort'), 'NL'], LUS: ['Lusail International Circuit', l('Lusail', 'Lusail'), 'QA'], JED: ['Jeddah Corniche Circuit', l('Cidde', 'Jeddah'), 'SA'],
  MIA: ['Miami International Autodrome', l('Miami', 'Miami'), 'US'], LVG: ['Las Vegas Strip Circuit', l('Las Vegas', 'Las Vegas'), 'US'],
};

/** Yıldan yıla değişen değer: [ilk yıl, değer], son uygun satır geçerlidir. */
const from = <T>(year: number, rows: readonly (readonly [number, T])[]): T => rows.filter(([y]) => y <= year).at(-1)![1];

export function eraOf(year: number): EraRules {
  return {
    ...MODERN_ERA,
    qualifying: from(year, [[2000, 'hour'], [2003, 'single-lap'], [2006, 'knockout']] as const),
    refuelling: year <= 2009,
    tyres: year === 2005 ? 'one-set' : year <= 2006 ? 'free' : 'two',
    vsc: year >= 2015,
    battery: year >= 2011,
    sprintSetsGrid: year === 2021 || year === 2022,
    finalRaceMultiplier: year === 2014 ? 2 : 1,
    failure: from(year, [[2000, 2.9], [2003, 2.5], [2006, 2], [2009, 1.4], [2011, 1.2], [2014, 1.7], [2016, 1.35], [2018, 1.2], [2020, 1]] as const),
    stationary: from(year, [[2000, 0], [2010, 1.5], [2011, 1], [2013, 0.5], [2016, 0.3], [2020, 0.15], [2022, 0.3]] as const),
    // 2025'in 135 milyonluk sınırı ile 2026'nınki arasındaki fark kapsam ve enflasyondan gelir; ikisi eş sayılır.
    capScale: year >= 2021 ? SEASON_2026.rules.costCapUsd.value / 135_000_000 : 1,
    tyreLife: from(year, [[2000, 1.25], [2005, 2.6], [2006, 1.25], [2010, 1.6], [2011, 0.95], [2014, 1.1], [2017, 1.35], [2019, 1.15], [2022, 1.1]] as const),
  };
}

const SCALE = {
  old: [10, 6, 4, 3, 2, 1],
  middle: [10, 8, 6, 5, 4, 3, 2, 1],
  now: [25, 18, 15, 12, 10, 8, 6, 4, 2, 1],
};

export function historicPack(year: number): SeasonPack {
  const row = data.seasons[year];
  if (!row || !isHistoric(year)) throw new RangeError(`${year} sezonu için veri yok`);
  const era = eraOf(year);
  const seen = new Map<string, number>();
  const weekends = row.races.map(([layout, gp, race, sprint], i): RaceWeekend => {
    const code = layout.slice(0, 3);
    const [circuit, place, country] = PLACE[code]!;
    const turn = (seen.get(code) ?? 0) + 1;
    seen.set(code, turn);
    return {
      id: `${year}-${code.toLowerCase()}${turn > 1 ? `-${turn}` : ''}`, round: i + 1, code, ...(layout === code ? {} : { layout }),
      name: GP[gp]!, circuit: code === 'SPI' && year < 2014 ? 'A1-Ring' : circuit, place, country, start: addDays(race, -2), race, sprint: sprint === 1,
    };
  });
  const rule = <T>(value: T, provenance: Provenance = 'verified', source: string = RULES, note?: Localized): Sourced<T> => ({ value, provenance, source, ...(note ? { note } : {}) });
  const cars = row.teams.length * 2;
  const cut = cars > 20 ? Math.round((cars - 10) / 2) : 5;
  const eliminated = era.qualifying === 'knockout' ? { eliminatedQ1: cut, eliminatedQ2: cut } : { eliminatedQ1: 0, eliminatedQ2: 0 };
  return {
    year, provenance: 'verified', calendarSource: HISTORY_SOURCE, weekends,
    rules: {
      racePoints: rule(from(year, [[2000, SCALE.old], [2003, SCALE.middle], [2010, SCALE.now]] as const).slice(), 'verified', HISTORY_SOURCE, year === 2014 ? l('Sezonun son yarışında puanlar iki katıdır.', 'Points are doubled at the final race.') : undefined),
      sprintPoints: rule(year < 2021 ? [] : year === 2021 ? [3, 2, 1] : [8, 7, 6, 5, 4, 3, 2, 1], 'verified', HISTORY_SOURCE),
      fastestLapPoint: rule(year >= 2019 && year <= 2024, 'verified', HISTORY_SOURCE, year >= 2019 && year <= 2024 ? l('Yalnızca ilk 10’da bitirirse.', 'Only when finishing in the top 10.') : undefined),
      entries: rule({ teams: row.teams.length, cars }, 'verified', HISTORY_SOURCE),
      qualifying: rule(eliminated, 'verified', HISTORY_SOURCE),
      costCapUsd: rule(from(year, [[2000, 0], [2021, 145_000_000], [2022, 140_000_000], [2023, 135_000_000]] as const), year < 2021 ? 'verified' : 'estimated', RULES,
        year >= 2021 ? l('Temel sınır; o yılki enflasyon ve yarış sayısı düzeltmesi eklenmedi.', 'Base figure; inflation and race-count adjustments are not included.') : undefined),
      minimumWeightKg: rule(from(year, [[2000, 600], [2010, 620], [2011, 640], [2013, 642], [2014, 691], [2015, 702], [2017, 728], [2018, 733], [2019, 743], [2020, 746], [2021, 752], [2022, 798], [2025, 800]] as const), 'estimated'),
      overtakingAid: rule(year >= 2011 ? 'drs' as const : 'none' as const),
      era,
    },
  };
}

/** Ada bağlı, her zaman aynı çıkan 0-1 arası sayı: tahminler oyundan oyuna değişmesin. */
function hash(text: string): number {
  let x = 2166136261;
  for (let i = 0; i < text.length; i++) x = Math.imul(x ^ text.charCodeAt(i), 16777619);
  x ^= x >>> 13;
  x = Math.imul(x, 0x5bd1e995);
  return ((x ^ (x >>> 15)) >>> 0) / 4294967296;
}
const clamp = (n: number, a: number, b: number): number => Math.min(b, Math.max(a, n));

const NAMES: Record<string, string> = { 'carlos-sainz-jr': 'Carlos Sainz', 'nelson-piquet-jr': 'Nelson Piquet Jr', 'alfonso-celis-jr': 'Alfonso Celis', 'guanyu-zhou': 'Zhou Guanyu', 'ma-qinghua': 'Ma Qinghua' };
const nameOf = (id: string): string => NAMES[id] ?? data.drivers[id]![0];

/** Pilotun o yılki seviyesi: ilk yıllarda zirvesinin altında, yaşı ilerleyince düşer. */
function level(id: string, year: number): number {
  const [, birth, , first] = data.drivers[id]!;
  const age = year - Number(birth.slice(0, 4));
  const seasons = Math.max(0, year - first) + (first < FIRST_SEASON && age - (year - first) > 25 ? 4 : 0);
  const learning = [6, 3.5, 2, 1][seasons] ?? 0;
  const ageing = age > 37 ? (age - 37) * 0.9 : 0;
  return clamp((PEAK[id] ?? DEFAULT_PEAK) - learning - ageing, 55, 98);
}
const TRAIT_POOL: Trait[] = ['calm', 'ambitious', 'teamPlayer', 'aggressive', 'mediaSavvy', 'loyal'];

function driverSeed(id: string, year: number): FreeDriverSeed {
  const [, birth, nat, first] = data.drivers[id]!;
  const now = level(id, year);
  const lean = LEAN[id] ?? [0, 0, 0, 0, 0, 0];
  // Ortalaması sıfır olan küçük farklar; genel seviye tablodaki tahminde kalır.
  const own = [0, 1, 2, 3, 4, 5].map((k) => (hash(`${id}|${k}`) - 0.5) * 3.4);
  const mid = own.reduce((a, b) => a + b, 0) / own.length;
  const veteran = clamp((year - first) * 0.6, 0, 6);
  const skill = (k: number): number => Math.round(clamp(now + (own[k]! - mid) + lean[k]!, 45, 99) * 10) / 10;
  const a = TRAIT_POOL[Math.floor(hash(`${id}|a`) * TRAIT_POOL.length)]!;
  const b = TRAIT_POOL[Math.floor(hash(`${id}|b`) * TRAIT_POOL.length)]!;
  const age = year - Number(birth.slice(0, 4));
  return {
    name: nameOf(id), no: data.numbers[year]?.[id] ?? 0, nat, birth,
    skills: [skill(0), skill(1), skill(2), skill(3), skill(4), skill(5), Math.round(now - 1), Math.round(clamp(now - 3 + veteran, 45, 98))],
    potential: Math.round(clamp(age < 30 ? Math.max(now, (PEAK[id] ?? DEFAULT_PEAK) + 1) : now, 50, 99)),
    reputation: Math.round(clamp(38 + (now - 72) * 2 + clamp(year - first + (first < FIRST_SEASON ? 4 : 0), 0, 8), 18, 99)),
    traits: a === b || (a === 'calm' && b === 'aggressive') || (a === 'aggressive' && b === 'calm') ? [a] : [a, b],
  };
}

const salaryFor = (now: number): number => Math.round(clamp(0.5 * Math.exp((now - 76) * 0.215), 0.4, 60) * 10) / 10;

function teamStrength(year: number): Map<string, number> {
  const rows = data.seasons[year]?.teams ?? [];
  const top = Math.max(1, ...rows.map((r) => r[2]));
  // Puan payı ve sıra birlikte: yalnızca puan alınsa geridekilerin hepsi aynı görünürdü.
  return new Map(rows.map((r, i) => [r[0], 0.5 * Math.sqrt(r[2] / top) + 0.5 * (1 - i / Math.max(1, rows.length - 1))]));
}
const lineOf = (constructor: string): string => TEAM_META[constructor]!.line;

/** Aynı fabrikanın son üç yıldaki ortalama başarısı, 0-1. */
function standing(constructor: string, year: number): number {
  let total = 0;
  let weight = 0;
  for (let k = 0; k < 3; k++) {
    for (const [id, x] of teamStrength(year - k)) {
      if (lineOf(id) !== lineOf(constructor)) continue;
      total += x * (3 - k);
      weight += 3 - k;
    }
  }
  return total / weight;
}
const NAME_WEIGHT: Record<string, number> = { ferrari: 90, mclaren: 84, williams: 70, enstone: 62 };

function teamSeed(row: TeamRow, year: number): TeamSeed {
  const [id, engine, , seats, tests] = row;
  const meta = TEAM_META[id]!;
  const strength = teamStrength(year).get(id)!;
  const reputation = Math.round(clamp(Math.max(42 + 50 * standing(id, year), (NAME_WEIGHT[meta.line] ?? 0) - (year > 2017 && meta.line === 'williams' ? 8 : 0)), 38, 97));
  const [a, b] = seats.map((s) => level(s, year)) as [number, number];
  const seed = (driver: string, job: DriverSeed['job']): DriverSeed => ({
    ...driverSeed(driver, year), job, salary: job === 'reserve' ? 0.5 : salaryFor(level(driver, year)), until: year + (job === 'reserve' ? 0 : Math.floor(hash(`${driver}|${year}`) * 3)),
  });
  const jobs: DriverSeed['job'][] = Math.abs(a - b) < 4 ? ['equal', 'equal'] : a > b ? ['lead', 'second'] : ['second', 'lead'];
  return {
    id, name: data.constructors[id]!, code: meta.code, nat: meta.nat, hq: meta.hq, colors: meta.later?.filter(([y]) => y <= year).at(-1)?.[1] ?? meta.colors, engine,
    principal: from(year, meta.bosses), principalData: 'estimated', car: Math.round((58 + 28 * strength) * 10) / 10, reputation,
    money: [Math.round(45 + (reputation - 45) * 1.9), Math.round((7.4 + (reputation - 50) * 0.085) * 10) / 10, Math.round(92 + (reputation - 50) * 2.7)],
    facilities: clamp(Math.round(4 + (reputation - 45) / 9), 4, 9),
    strategy: [0, 1, 2, 3].map((k) => Math.round((0.3 + hash(`${meta.line}|${k}`) * 0.6) * 100) / 100) as TeamSeed['strategy'],
    drivers: [seed(seats[0]!, jobs[0]!), seed(seats[1]!, jobs[1]!), ...tests.slice(0, 1).map((t) => seed(t, 'reserve'))],
  };
}

const lastSeen = new Map<string, number>();
for (const [year, s] of Object.entries(data.seasons)) for (const t of s.teams) for (const id of [...t[3], ...t[4]]) lastSeen.set(id, Math.max(lastSeen.get(id) ?? 0, Number(year)));

export function historicWorld(year: number): SeasonWorld {
  const row = data.seasons[year];
  if (!row || !isHistoric(year)) throw new RangeError(`${year} sezonu için veri yok`);
  const teams = row.teams.map((t) => teamSeed(t, year)).sort((a, b) => b.car - a.car);
  const engines = [...new Set([...row.teams.map((t) => t[1]), 'ferrari'])].map((id): EngineSeed => {
    const meta = ENGINE_META[id]!;
    const [, power, reliability] = meta.form.filter(([y]) => y <= year).at(-1) ?? meta.form[0]!;
    return { id, name: meta.name, power, reliability, cost: Math.round(9 + (power - 60) * 0.22), works: row.teams.find((t) => t[1] === id && meta.works?.includes(t[0]))?.[0] ?? null };
  });
  // Motor gücünün ortalaması oyunun her yılında 79,5'tir; yalnızca aradaki farklar önemlidir.
  const shift = 79.5 - engines.reduce((n, e) => n + e.power, 0) / engines.length;
  for (const e of engines) e.power = Math.round(clamp(e.power + shift, 60, 95) * 10) / 10;

  const seated = new Set(row.teams.flatMap((t) => [...t[3], ...t[4].slice(0, 1)]));
  const free = Object.keys(data.drivers)
    .filter((id) => !seated.has(id) && data.drivers[id]![3] <= year && lastSeen.get(id)! >= year - 1)
    .sort((a, b) => level(b, year) - level(a, year)).slice(0, 14).map((id) => driverSeed(id, year));

  // Geçen yılın gerçek sırası; aynı fabrikanın adı değiştiyse yeni adıyla. Yeni takımlar sona eklenir.
  const before = data.seasons[year - 1]!.order.map((id) => row.teams.find((t) => lineOf(t[0]) === lineOf(id))?.[0]).filter((id): id is string => id !== undefined);
  const previousOrder = [...new Set([...before, ...teams.map((t) => t.id)])];
  return { year, teams, engines, free, previousOrder };
}

/** O yıl ilk kez kadrolara giren gerçek pilotlar; geçmişte başlayan kariyere sırası gelince katılırlar. */
export const debutsIn = (year: number): FreeDriverSeed[] =>
  isHistoric(year) ? Object.keys(data.drivers).filter((id) => data.drivers[id]![3] === year).sort().map((id) => ({ ...driverSeed(id, year), no: 0 })) : [];

/** Gerçekte ne oldu: pilotlar şampiyonu ve takımlar şampiyonu. */
export function realChampions(year: number): { driver: string; team: string } | null {
  const s = isHistoric(year) ? data.seasons[year] : undefined;
  return s ? { driver: nameOf(s.champion), team: data.constructors[s.order[0]!]! } : null;
}
