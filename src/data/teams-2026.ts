import type { Provenance } from '../model/season';
import type { DriverJob, Trait } from '../model/world';

/**
 * Takım, pilot, numara, doğum tarihi, uyruk, merkez, motor: Wikipedia ve formula1.com (Aralık 2026).
 * Kadro sezon başındaki kadrodur; 2026 içindeki gerçek değişiklikler uygulanmaz.
 * Araç gücü 2026 final sıralamasından, pilot puanları sonuçlardan yola çıkan tahmindir.
 * Maaş, sözleşme süresi, bütçe ve kişilik oyun için kurgudur.
 */
export const TEAMS_SOURCE = 'https://en.wikipedia.org/wiki/2026_Formula_One_World_Championship';

export interface EngineSeed { id: string; name: string; power: number; reliability: number; cost: number; works: string | null }

export const ENGINES_2026: EngineSeed[] = [
  { id: 'mercedes', name: 'Mercedes', power: 88, reliability: 86, cost: 16, works: 'mer' },
  { id: 'ferrari', name: 'Ferrari', power: 84, reliability: 84, cost: 15, works: 'fer' },
  { id: 'rbford', name: 'Red Bull Ford', power: 83, reliability: 82, cost: 15, works: 'rbr' },
  { id: 'audi', name: 'Audi', power: 74, reliability: 74, cost: 14, works: 'aud' },
  { id: 'honda', name: 'Honda', power: 68, reliability: 68, cost: 12, works: 'ast' },
];

/** pace, qualifying, racecraft, wet, tyres, consistency, adaptability, feedback */
type Skills = [number, number, number, number, number, number, number, number];

export interface DriverSeed {
  name: string; no: number; nat: string; birth: string; job: DriverJob;
  skills: Skills; potential: number; reputation: number; traits: Trait[];
  /** Milyon dolar */
  salary: number; until: number;
}

export interface TeamSeed {
  id: string; name: string; code: string; nat: string; hq: string; colors: [string, string, string];
  engine: string; principal: string; principalData: Provenance;
  car: number; reputation: number;
  /** Milyon dolar: kasa, aylık sabit gider, yıllık sponsor geliri */
  money: [number, number, number];
  facilities: number;
  strategy: [spending: number, youth: number, impatience: number, longTerm: number];
  drivers: DriverSeed[];
}

export type FreeDriverSeed = Omit<DriverSeed, 'job' | 'salary' | 'until'>;

/** Bir sezonun başlangıç dünyası. Takımlar güç sırasındadır. */
export interface SeasonWorld { year: number; teams: TeamSeed[]; engines: EngineSeed[]; free: FreeDriverSeed[]; /** Önceki yılın sırası */ previousOrder: string[] }

const d = (name: string, no: number, nat: string, birth: string, job: DriverJob, skills: Skills, potential: number, reputation: number, traits: Trait[], salary: number, until: number): DriverSeed =>
  ({ name, no, nat, birth, job, skills, potential, reputation, traits, salary, until });

export const TEAMS_2026: TeamSeed[] = [
  {
    id: 'mer', name: 'Mercedes', code: 'MER', nat: 'DE', hq: 'Brackley', colors: ['#00a19b', '#0c1214', '#c8ccce'], engine: 'mercedes',
    principal: 'Toto Wolff', principalData: 'current', car: 86, reputation: 92, money: [130, 11, 205], facilities: 9, strategy: [0.8, 0.7, 0.4, 0.5],
    drivers: [
      d('George Russell', 63, 'GB', '1998-02-15', 'equal', [92, 94, 88, 89, 88, 90, 89, 92], 94, 88, ['ambitious', 'mediaSavvy'], 24, 2027),
      d('Kimi Antonelli', 12, 'IT', '2006-08-25', 'equal', [94, 93, 90, 90, 88, 87, 92, 85], 98, 84, ['calm', 'ambitious'], 9, 2027),
      d('Frederik Vesti', 0, 'DK', '2002-01-13', 'reserve', [77, 77, 75, 75, 76, 78, 77, 80], 81, 34, ['teamPlayer'], 0.6, 2026),
    ],
  },
  {
    id: 'fer', name: 'Ferrari', code: 'FER', nat: 'IT', hq: 'Maranello', colors: ['#c8102e', '#ffe14a', '#ffffff'], engine: 'ferrari',
    principal: 'Frédéric Vasseur', principalData: 'estimated', car: 82, reputation: 94, money: [135, 11, 220], facilities: 9, strategy: [0.85, 0.35, 0.8, 0.4],
    drivers: [
      d('Charles Leclerc', 16, 'MC', '1997-10-16', 'equal', [94, 96, 90, 87, 86, 88, 90, 90], 95, 92, ['loyal', 'ambitious'], 32, 2028),
      d('Lewis Hamilton', 44, 'GB', '1985-01-07', 'equal', [91, 89, 94, 94, 93, 91, 86, 94], 91, 99, ['mediaSavvy', 'ambitious'], 50, 2027),
      d('Antonio Giovinazzi', 99, 'IT', '1993-12-14', 'reserve', [75, 77, 73, 74, 74, 74, 78, 82], 75, 40, ['loyal'], 0.7, 2026),
    ],
  },
  {
    id: 'rbr', name: 'Red Bull Racing', code: 'RBR', nat: 'AT', hq: 'Milton Keynes', colors: ['#1b2a5e', '#e8b923', '#d81f33'], engine: 'rbford',
    principal: 'Laurent Mekies', principalData: 'current', car: 80, reputation: 90, money: [125, 11, 200], facilities: 9, strategy: [0.8, 0.8, 0.85, 0.45],
    drivers: [
      d('Max Verstappen', 3, 'NL', '1997-09-30', 'lead', [98, 97, 98, 97, 95, 95, 96, 94], 98, 98, ['aggressive', 'impatient'], 60, 2028),
      d('Isack Hadjar', 6, 'FR', '2004-09-28', 'second', [86, 87, 83, 83, 80, 81, 84, 81], 92, 66, ['aggressive', 'ambitious'], 6, 2027),
      d('Yuki Tsunoda', 22, 'JP', '2000-05-11', 'reserve', [82, 84, 80, 80, 78, 78, 80, 79], 84, 60, ['aggressive', 'impatient'], 2, 2026),
    ],
  },
  {
    id: 'mcl', name: 'McLaren', code: 'MCL', nat: 'GB', hq: 'Woking', colors: ['#f47600', '#1c2226', '#59c6e8'], engine: 'mercedes',
    principal: 'Andrea Stella', principalData: 'current', car: 81, reputation: 91, money: [130, 10.8, 200], facilities: 9, strategy: [0.75, 0.6, 0.2, 0.55],
    drivers: [
      d('Lando Norris', 1, 'GB', '1999-11-13', 'equal', [94, 94, 89, 91, 90, 90, 89, 91], 95, 93, ['mediaSavvy', 'loyal'], 30, 2028),
      d('Oscar Piastri', 81, 'AU', '2001-04-06', 'equal', [92, 91, 91, 84, 88, 90, 89, 88], 95, 87, ['calm', 'ambitious'], 24, 2028),
      d('Leonardo Fornaroli', 0, 'IT', '2004-12-03', 'reserve', [77, 77, 78, 76, 80, 82, 78, 76], 87, 32, ['calm'], 0.5, 2027),
    ],
  },
  {
    id: 'rbs', name: 'Racing Bulls', code: 'RBS', nat: 'IT', hq: 'Faenza', colors: ['#e9ecf2', '#1634cb', '#d81f33'], engine: 'rbford',
    principal: 'Alan Permane', principalData: 'current', car: 73, reputation: 66, money: [70, 8.6, 115], facilities: 7, strategy: [0.5, 0.95, 0.7, 0.45],
    drivers: [
      d('Liam Lawson', 30, 'NZ', '2002-02-11', 'equal', [85, 84, 86, 84, 82, 82, 86, 81], 88, 62, ['aggressive', 'teamPlayer'], 3, 2026),
      d('Arvid Lindblad', 41, 'GB', '2007-08-08', 'equal', [83, 84, 82, 78, 77, 76, 82, 76], 94, 52, ['ambitious', 'aggressive'], 1.2, 2027),
      d('Ayumu Iwasa', 90, 'JP', '2001-09-22', 'reserve', [76, 76, 76, 75, 76, 77, 76, 77], 81, 32, ['teamPlayer'], 0.5, 2026),
    ],
  },
  {
    id: 'alp', name: 'Alpine', code: 'ALP', nat: 'FR', hq: 'Enstone', colors: ['#0090d0', '#ff87bc', '#101820'], engine: 'mercedes',
    principal: 'Flavio Briatore', principalData: 'estimated', car: 71, reputation: 64, money: [70, 8.8, 115], facilities: 7, strategy: [0.6, 0.5, 0.95, 0.35],
    drivers: [
      d('Pierre Gasly', 10, 'FR', '1996-02-07', 'lead', [87, 88, 87, 87, 85, 87, 85, 88], 88, 74, ['teamPlayer', 'ambitious'], 12, 2028),
      d('Franco Colapinto', 43, 'AR', '2003-05-27', 'second', [82, 82, 82, 79, 79, 78, 83, 78], 88, 62, ['mediaSavvy', 'aggressive'], 2, 2026),
      d('Kush Maini', 0, 'IN', '2000-09-22', 'reserve', [72, 73, 72, 72, 72, 72, 73, 73], 76, 26, ['calm'], 0.4, 2026),
    ],
  },
  {
    id: 'haa', name: 'Haas', code: 'HAA', nat: 'US', hq: 'Kannapolis', colors: ['#e6e9eb', '#d4002a', '#14181b'], engine: 'ferrari',
    principal: 'Ayao Komatsu', principalData: 'current', car: 67.5, reputation: 56, money: [58, 7.8, 98], facilities: 5, strategy: [0.4, 0.6, 0.5, 0.4],
    drivers: [
      d('Esteban Ocon', 31, 'FR', '1996-09-17', 'equal', [83, 83, 84, 85, 84, 82, 82, 84], 84, 68, ['aggressive', 'impatient'], 7, 2026),
      d('Oliver Bearman', 87, 'GB', '2005-05-08', 'equal', [86, 86, 84, 82, 81, 81, 86, 81], 94, 63, ['ambitious', 'calm'], 3, 2027),
      d('Ryo Hirakawa', 50, 'JP', '1994-03-07', 'reserve', [75, 75, 77, 76, 78, 80, 77, 82], 75, 34, ['calm'], 0.6, 2026),
    ],
  },
  {
    id: 'aud', name: 'Audi', code: 'AUD', nat: 'DE', hq: 'Hinwil', colors: ['#b9bec1', '#e10b17', '#16191b'], engine: 'audi',
    principal: 'Jonathan Wheatley', principalData: 'current', car: 67.5, reputation: 65, money: [95, 9.2, 135], facilities: 7, strategy: [0.75, 0.55, 0.5, 0.7],
    drivers: [
      d('Nico Hülkenberg', 27, 'DE', '1987-08-19', 'equal', [84, 87, 85, 88, 84, 87, 84, 90], 84, 70, ['calm', 'teamPlayer'], 7, 2026),
      d('Gabriel Bortoleto', 5, 'BR', '2004-10-14', 'equal', [85, 85, 83, 80, 82, 82, 85, 82], 93, 60, ['calm', 'ambitious'], 3, 2027),
    ],
  },
  {
    id: 'wil', name: 'Williams', code: 'WIL', nat: 'GB', hq: 'Grove', colors: ['#1868db', '#0a1a3a', '#ffffff'], engine: 'mercedes',
    principal: 'James Vowles', principalData: 'current', car: 64.5, reputation: 68, money: [80, 8.8, 125], facilities: 6, strategy: [0.65, 0.5, 0.2, 0.85],
    drivers: [
      d('Alexander Albon', 23, 'TH', '1996-03-23', 'equal', [87, 87, 86, 83, 86, 86, 86, 87], 87, 74, ['calm', 'loyal'], 9, 2027),
      d('Carlos Sainz', 55, 'ES', '1994-09-01', 'equal', [88, 88, 89, 85, 88, 87, 87, 92], 88, 83, ['ambitious', 'diplomatic'], 13, 2027),
      d('Luke Browning', 46, 'GB', '2002-01-31', 'reserve', [77, 77, 77, 75, 76, 78, 77, 76], 84, 32, ['ambitious'], 0.5, 2027),
    ],
  },
  {
    id: 'ast', name: 'Aston Martin', code: 'AST', nat: 'GB', hq: 'Silverstone', colors: ['#00594f', '#cedc00', '#e9f2ef'], engine: 'honda',
    principal: 'Adrian Newey', principalData: 'estimated', car: 62, reputation: 76, money: [120, 10.4, 160], facilities: 9, strategy: [0.95, 0.2, 0.6, 0.6],
    drivers: [
      d('Fernando Alonso', 14, 'ES', '1981-07-29', 'lead', [89, 88, 95, 92, 91, 91, 88, 94], 89, 95, ['aggressive', 'ambitious'], 24, 2026),
      d('Lance Stroll', 18, 'CA', '1998-10-29', 'second', [80, 79, 81, 84, 80, 78, 79, 77], 81, 62, ['calm', 'loyal'], 3, 2028),
      d('Jak Crawford', 34, 'US', '2005-05-02', 'reserve', [77, 77, 78, 76, 77, 78, 77, 77], 85, 32, ['calm'], 0.5, 2027),
    ],
  },
  {
    id: 'cad', name: 'Cadillac', code: 'CAD', nat: 'US', hq: 'Fishers', colors: ['#1c1f22', '#d9dcde', '#a3a8ab'], engine: 'ferrari',
    principal: 'Graeme Lowdon', principalData: 'current', car: 58.5, reputation: 60, money: [110, 9, 135], facilities: 6, strategy: [0.8, 0.35, 0.4, 0.75],
    drivers: [
      d('Sergio Pérez', 11, 'MX', '1990-01-26', 'equal', [82, 79, 88, 82, 91, 81, 78, 86], 82, 79, ['calm', 'moneyMinded'], 8, 2027),
      d('Valtteri Bottas', 77, 'FI', '1989-08-28', 'equal', [83, 86, 80, 80, 85, 86, 83, 90], 83, 76, ['calm', 'teamPlayer'], 7, 2027),
      d('Zhou Guanyu', 24, 'CN', '1999-05-30', 'reserve', [77, 76, 78, 77, 79, 80, 78, 79], 78, 50, ['calm', 'teamPlayer'], 1, 2026),
    ],
  },
];

/** Sözleşmesiz ya da alt seride yarışan gerçek pilotlar. Doğum tarihleri ve puanlar tahmini olabilir. */
export const FREE_DRIVERS_2026: FreeDriverSeed[] = [
  { name: 'Jack Doohan', no: 7, nat: 'AU', birth: '2003-01-20', skills: [78, 79, 76, 75, 76, 75, 78, 77], potential: 84, reputation: 42, traits: ['calm'] },
  { name: 'Stoffel Vandoorne', no: 0, nat: 'BE', birth: '1992-03-26', skills: [77, 77, 77, 77, 80, 82, 79, 87], potential: 77, reputation: 48, traits: ['calm', 'teamPlayer'] },
  { name: 'Colton Herta', no: 0, nat: 'US', birth: '2000-03-30', skills: [80, 81, 79, 77, 76, 76, 74, 76], potential: 85, reputation: 50, traits: ['aggressive', 'ambitious'] },
  { name: 'Théo Pourchaire', no: 0, nat: 'FR', birth: '2003-08-20', skills: [78, 78, 78, 77, 78, 77, 78, 78], potential: 85, reputation: 38, traits: ['ambitious'] },
  { name: 'Rafael Câmara', no: 51, nat: 'BR', birth: '2005-05-05', skills: [78, 79, 77, 76, 76, 77, 79, 75], potential: 90, reputation: 36, traits: ['calm', 'ambitious'] },
];
