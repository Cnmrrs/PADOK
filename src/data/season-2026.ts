import { addDays } from '../core/date';
import type { Localized } from '../model/message';
import type { RaceWeekend, SeasonPack } from '../model/season';

const F1_CALENDAR = 'https://www.formula1.com/en/racing/2026';
const F1_RULES =
  'https://www.formula1.com/en/latest/article/from-smaller-cars-to-a-bigger-budget-cap-12-rule-changes-you-need-to-know-in.56uUTFhB0z5j3iZfhC0rGP';
const WIKI_SEASON = 'https://en.wikipedia.org/wiki/2026_Formula_One_World_Championship';
const WIKI_POINTS = 'https://en.wikipedia.org/wiki/List_of_Formula_One_World_Championship_points_scoring_systems';

const l = (tr: string, en: string): Localized => ({ tr, en });

type Row = [code: string, race: string, sprint: 0 | 1, country: string, name: Localized, circuit: string, place: Localized, note?: Localized];

// Takvim: formula1.com ve Wikipedia, Aralık 2026'da kontrol edildi.
const ROWS: Row[] = [
  ['MEL', '2026-03-08', 0, 'AU', l('Avustralya GP', 'Australian GP'), 'Albert Park Circuit', l('Melbourne', 'Melbourne')],
  ['SHA', '2026-03-15', 1, 'CN', l('Çin GP', 'Chinese GP'), 'Shanghai International Circuit', l('Şanghay', 'Shanghai')],
  ['SUZ', '2026-03-29', 0, 'JP', l('Japonya GP', 'Japanese GP'), 'Suzuka Circuit', l('Suzuka', 'Suzuka')],
  ['MIA', '2026-05-03', 1, 'US', l('Miami GP', 'Miami GP'), 'Miami International Autodrome', l('Miami', 'Miami')],
  ['MTL', '2026-05-24', 1, 'CA', l('Kanada GP', 'Canadian GP'), 'Circuit Gilles Villeneuve', l('Montreal', 'Montreal')],
  ['MCO', '2026-06-07', 0, 'MC', l('Monako GP', 'Monaco GP'), 'Circuit de Monaco', l('Monako', 'Monaco')],
  ['BCN', '2026-06-14', 0, 'ES', l('Barselona-Katalonya GP', 'Barcelona-Catalunya GP'), 'Circuit de Barcelona-Catalunya', l('Montmeló', 'Montmeló')],
  ['SPI', '2026-06-28', 0, 'AT', l('Avusturya GP', 'Austrian GP'), 'Red Bull Ring', l('Spielberg', 'Spielberg')],
  ['SIL', '2026-07-05', 1, 'GB', l('Britanya GP', 'British GP'), 'Silverstone Circuit', l('Silverstone', 'Silverstone')],
  ['SPA', '2026-07-19', 0, 'BE', l('Belçika GP', 'Belgian GP'), 'Circuit de Spa-Francorchamps', l('Stavelot', 'Stavelot')],
  ['BUD', '2026-07-26', 0, 'HU', l('Macaristan GP', 'Hungarian GP'), 'Hungaroring', l('Mogyoród', 'Mogyoród')],
  ['ZAN', '2026-08-23', 1, 'NL', l('Hollanda GP', 'Dutch GP'), 'Circuit Zandvoort', l('Zandvoort', 'Zandvoort')],
  ['MNZ', '2026-09-06', 0, 'IT', l('İtalya GP', 'Italian GP'), 'Autodromo Nazionale Monza', l('Monza', 'Monza')],
  ['MAD', '2026-09-13', 0, 'ES', l('İspanya GP', 'Spanish GP'), 'Madring', l('Madrid', 'Madrid')],
  ['BAK', '2026-09-26', 0, 'AZ', l('Azerbaycan GP', 'Azerbaijan GP'), 'Baku City Circuit', l('Bakü', 'Baku'), l('Yarış cumartesi günü.', 'Race held on Saturday.')],
  ['SEP', '2026-10-04', 0, 'MY', l('Bahreyn GP', 'Bahrain GP'), 'Sepang International Circuit', l('Sepang', 'Sepang'), l('Nisandaki yarış ertelendi ve Bahreyn GP adıyla Malezya’ya taşındı.', 'Postponed from April and moved to Malaysia under the Bahrain GP name.')],
  ['SIN', '2026-10-11', 1, 'SG', l('Singapur GP', 'Singapore GP'), 'Marina Bay Street Circuit', l('Singapur', 'Singapore')],
  ['AUS', '2026-10-25', 0, 'US', l('ABD GP', 'United States GP'), 'Circuit of the Americas', l('Austin', 'Austin')],
  ['MEX', '2026-11-01', 0, 'MX', l('Meksiko GP', 'Mexico City GP'), 'Autódromo Hermanos Rodríguez', l('Meksiko', 'Mexico City')],
  ['SAO', '2026-11-08', 0, 'BR', l('São Paulo GP', 'São Paulo GP'), 'Interlagos', l('São Paulo', 'São Paulo')],
  ['LVG', '2026-11-21', 0, 'US', l('Las Vegas GP', 'Las Vegas GP'), 'Las Vegas Strip Circuit', l('Las Vegas', 'Las Vegas'), l('Yarış cumartesi günü.', 'Race held on Saturday.')],
  ['LUS', '2026-11-29', 0, 'QA', l('Katar GP', 'Qatar GP'), 'Lusail International Circuit', l('Lusail', 'Lusail')],
  ['YAS', '2026-12-06', 0, 'AE', l('Abu Dabi GP', 'Abu Dhabi GP'), 'Yas Marina Circuit', l('Abu Dabi', 'Abu Dhabi')],
];

const weekends: RaceWeekend[] = ROWS.map(
  ([code, race, sprint, country, name, circuit, place, note], i) => ({
    id: `2026-${code.toLowerCase()}`,
    round: i + 1,
    code,
    name,
    circuit,
    place,
    country,
    start: addDays(race, -2),
    race,
    sprint: sprint === 1,
    ...(note ? { note } : {}),
  }),
);

export const SEASON_2026: SeasonPack = {
  year: 2026,
  provenance: 'current',
  calendarSource: F1_CALENDAR,
  weekends,
  rules: {
    racePoints: {
      value: [25, 18, 15, 12, 10, 8, 6, 4, 2, 1],
      provenance: 'estimated',
      source: WIKI_POINTS,
      note: l(
        '2010’dan beri kullanılan dağılım. 2026 tablosu ayrıca teyit edilemedi.',
        'Scale in use since 2010. The 2026 table could not be separately confirmed.',
      ),
    },
    sprintPoints: { value: [8, 7, 6, 5, 4, 3, 2, 1], provenance: 'current', source: WIKI_POINTS },
    fastestLapPoint: { value: false, provenance: 'current', source: WIKI_POINTS },
    entries: { value: { teams: 11, cars: 22 }, provenance: 'current', source: F1_RULES },
    qualifying: { value: { eliminatedQ1: 6, eliminatedQ2: 6 }, provenance: 'current', source: F1_RULES },
    costCapUsd: { value: 215_000_000, provenance: 'current', source: WIKI_SEASON },
    minimumWeightKg: { value: 768, provenance: 'current', source: F1_RULES },
    overtakingAid: { value: 'overtake-mode', provenance: 'current', source: F1_RULES },
  },
};
