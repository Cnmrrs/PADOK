import type { CarKnowledge } from './testing';
import type { LoggedOrder, RaceInput } from '../race/race-sim';
import type { RadioLine } from '../race/radio';
import type { IsoDate } from '../core/date';
import type { Message, Localized } from './message';

/* ---------- Kişiler ---------- */

export const STAFF_ROLES = [
  'technicalDirector', 'aerodynamicist', 'vehiclePerformance', 'raceEngineer', 'strategist',
  'sportingDirector', 'pitChief', 'commercialDirector', 'communications', 'academyHead', 'doctor',
] as const;
export type StaffRole = (typeof STAFF_ROLES)[number];
/** Takım başına kadro; yarış mühendisi iki kişidir. */
export const STAFF_SLOTS: Record<StaffRole, number> = {
  technicalDirector: 1, aerodynamicist: 1, vehiclePerformance: 1, raceEngineer: 2, strategist: 1,
  sportingDirector: 1, pitChief: 1, commercialDirector: 1, communications: 1, academyHead: 1, doctor: 1,
};

export const TRAITS = ['aggressive', 'calm', 'ambitious', 'loyal', 'diplomatic', 'impatient', 'mediaSavvy', 'teamPlayer', 'moneyMinded'] as const;
export type Trait = (typeof TRAITS)[number];

export const DRIVER_SKILLS = ['pace', 'qualifying', 'racecraft', 'wet', 'tyres', 'consistency', 'adaptability', 'feedback'] as const;
export type DriverSkill = (typeof DRIVER_SKILLS)[number];
export type DriverSkills = Record<DriverSkill, number>;

export interface SeasonRecord {
  year: number;
  teamId: string;
  position: number;
  points: number;
  wins: number;
}

export interface Person {
  id: string;
  name: string;
  nationality: string;
  birth: IsoDate;
  role: 'owner' | 'principal' | 'driver' | StaffRole;
  isPlayer: boolean;
  /** Gerçek kişi mi. Yetenek puanları her durumda oyun tahminidir. */
  real: boolean;
  traits: Trait[];
  /** 0-100 */
  reputation: number;
  morale: number;
  loyalty: number;
  ambition: number;
  potential: number;
  /** Personelin mesleki seviyesi; pilotlarda genel puandan hesaplanır. */
  skill: number;
  driver?: DriverSkills;
  number?: number;
  confidence: number;
  fitness: number;
  fatigue: number;
  unavailableUntil?: IsoDate;
  unavailableReason?: 'illness' | 'injury' | 'exhaustion';
  retired?: boolean;
  history: SeasonRecord[];
}

export const RACE_JOBS = ['lead', 'equal', 'second'] as const;
export const DRIVER_JOBS = [...RACE_JOBS, 'reserve', 'development', 'junior'] as const;
export type DriverJob = (typeof DRIVER_JOBS)[number];

export interface Contract {
  id: string;
  personId: string;
  teamId: string;
  job: DriverJob | 'staff';
  annualSalary: number;
  winBonus: number;
  titleBonus: number;
  /** Başka takımın sözleşmeyi bozmak için ödeyeceği bedel; null ise madde yok. */
  releaseClause: number | null;
  start: IsoDate;
  end: IsoDate;
}

/* ---------- Araç ---------- */

export const COMPONENTS = ['frontWing', 'rearWing', 'floor', 'sidepods', 'engineCover', 'chassis', 'suspension', 'brakes', 'cooling', 'gearbox'] as const;
export type ComponentId = (typeof COMPONENTS)[number];
export const AERO_COMPONENTS: readonly ComponentId[] = ['frontWing', 'rearWing', 'floor', 'sidepods', 'engineCover'];

export interface CarPart {
  performance: number;
  reliability: number;
  /** Araçta kaçıncı sürüm takılı. */
  version: number;
}

export const CONCEPTS = ['balanced', 'highDownforce', 'lowDrag', 'tyreFriendly', 'highSpeed'] as const;
export type CarConcept = (typeof CONCEPTS)[number];

export const PROJECT_FOCUS = ['performance', 'balanced', 'reliability'] as const;
export type ProjectFocus = (typeof PROJECT_FOCUS)[number];

export interface Project {
  id: string;
  component: ComponentId;
  focus: ProjectFocus;
  budget: number;
  start: IsoDate;
  end: IsoDate;
  /** Bitince belli olur; oyuncu takmadan önce karşılaştırır. */
  result?: { performance: number; reliability: number };
}

export interface Car {
  parts: Record<ComponentId, CarPart>;
  concept: CarConcept;
  nextConcept: CarConcept;
  /** Gelecek yılın aracına bugüne kadar harcanan. */
  nextYearInvestment: number;
  engineSupplierId: string;
  nextEngineSupplierId: string;
  /** Sezon öncesi testlerde öğrenilenler */
  knowledge?: CarKnowledge;
}

export interface EngineSupplier {
  id: string;
  name: string;
  power: number;
  reliability: number;
  annualCost: number;
  /** Kendi motorunu üreten takım. */
  worksTeamId: string | null;
}

/* ---------- Tesis ve sponsor ---------- */

export const FACILITIES = ['factory', 'windTunnel', 'cfd', 'simulator', 'pitCentre', 'fitnessCentre', 'marketing', 'academy'] as const;
export type FacilityId = (typeof FACILITIES)[number];
export const FACILITY_MAX = 10;

export interface Facility {
  level: number;
  upgradeDone?: IsoDate;
}

export interface Sponsor {
  id: string;
  name: string;
  slot: 'title' | 'major' | 'minor';
  annual: number;
  /** Beklenen en kötü takım sıralaması. */
  targetPosition: number;
  satisfaction: number;
  end: IsoDate;
  signingBonus: number;
}

export interface SponsorOffer extends Sponsor {
  expires: IsoDate;
  rounds: number;
}

/* ---------- Rakip karakteri ---------- */

export interface Strategy {
  /** 0-1: araç geliştirmede ve ödemede ne kadar cömert */
  spending: number;
  /** 0-1: genç pilota yatkınlık */
  youth: number;
  /** 0-1: sabırsızlık; yüksekse patron ve pilot daha çabuk değişir */
  impatience: number;
  /** 0-1: gelecek yılın aracına ayrılan pay */
  longTerm: number;
}

/* ---------- Yarış hafta sonu ---------- */

export const COMPOUNDS = ['soft', 'medium', 'hard', 'inter', 'wet'] as const;
export type Compound = (typeof COMPOUNDS)[number];

export const SETUP_KEYS = ['frontWing', 'rearWing', 'rideHeight', 'stiffness', 'brakeBias'] as const;
export type SetupKey = (typeof SETUP_KEYS)[number];
/** Her ayar 0-100 */
export type Setup = Record<SetupKey, number>;

export interface StintPlan {
  compound: Compound;
  /** Bu stintin son turu; son stintte yarış mesafesi. */
  until: number;
}

export interface DriverWeekend {
  setup: Setup;
  /** 0-1; ideale yakınlık. Oyuncuya yalnızca pilot yorumu olarak görünür. */
  setupQuality: number;
  /** Antrenmanda öğrenilen aralık: [en az, en çok] */
  window: Record<SetupKey, [number, number]>;
  practiceRuns: number;
  /** 0-1; pist bilgisi */
  trackKnowledge: number;
  /** 0-1; uzun koşularda öğrenilen lastik idaresi */
  racePrep: number;
  plan: StintPlan[];
}

export type WeekendStage = 'practice' | 'sprintQualifying' | 'sprint' | 'qualifying' | 'race' | 'done';

export interface Weekend {
  id: string;
  year: number;
  circuit: string;
  sprint: boolean;
  stage: WeekendStage;
  seed: string;
  practiceLeft: number;
  /** Takım → yarışacak iki pilot */
  lineups: Record<string, [string, string]>;
  drivers: Record<string, DriverWeekend>;
  sprintGrid?: QualiEntry[];
  sprintResult?: SessionResult;
  qualifying?: QualiEntry[];
  /** Yarıda kalan canlı yarış */
  live?: LiveSave;
}

/** Motor belirlenimci olduğu için aynı girdi ve emirler, aynı anı yeniden üretmeye yeter. */
export interface LiveSave {
  stage: 'sprint' | 'race';
  /** Kalkıştaki girdi; yarış sürerken takımda değişen şeyler yarışı bozmaz. */
  input: RaceInput;
  tick: number;
  log: LoggedOrder[];
  radio: RadioLine[];
  /** Pilotun bir kez reddettiği emirler */
  refused: string[];
}

export interface QualiEntry {
  driverId: string;
  teamId: string;
  /** Saniye; tur atamadıysa null */
  times: [number | null, number | null, number | null];
  position: number;
}

export type FinishStatus = 'finished' | 'mechanical' | 'accident' | 'disqualified';

export interface ResultRow {
  driverId: string;
  teamId: string;
  position: number;
  grid: number;
  laps: number;
  /** Kazanana fark, saniye. */
  gap: number;
  status: FinishStatus;
  points: number;
  stops: number;
  bestLap: number;
  penalty: number;
}

export interface SessionResult {
  rows: ResultRow[];
  fastestLapDriver: string | null;
  safetyCars: number;
  wet: boolean;
  /** Takım → en iyi ve ortalama pit süresi */
  pit: Record<string, { best: number; total: number; count: number }>;
}

export interface RaceResult extends SessionResult {
  weekendId: string;
  round: number;
  name: Localized;
  date: IsoDate;
  sprint?: SessionResult;
  /** Sıralama turlarındaki yerler */
  qualifying: { driverId: string; position: number }[];
}

/* ---------- Pazarlık ---------- */

export interface OfferTerms {
  salary: number;
  years: number;
  signingBonus: number;
  winBonus: number;
  titleBonus: number;
  releaseClause: number | null;
  job: DriverJob | 'staff';
  /** Hemen mi, gelecek sezon mu başlayacak. */
  startNow: boolean;
}

export interface TalkLine {
  who: 'me' | 'them';
  text: Message | string;
}

export interface Negotiation {
  id: string;
  personId: string;
  staffRole?: StaffRole;
  /** 0 olunca masadan kalkar. */
  patience: number;
  /** -20..+20; konuşmanın tonuyla değişir. */
  mood: number;
  usedIntents: string[];
  ask: OfferTerms;
  lines: TalkLine[];
  status: 'open' | 'agreed' | 'failed';
  /** Başka takımın sözleşmesini bozma bedeli */
  buyout: number;
  updated: IsoDate;
}

/** Rakibin oyuncunun çalışanına yaptığı teklif. */
export interface RivalBid {
  id: string;
  personId: string;
  teamId: string;
  salary: number;
  years: number;
  expires: IsoDate;
}

/* ---------- Yönetim kurulu ---------- */

export type BoardPriority = 'results' | 'profit' | 'brand' | 'youth';

export interface BoardMember {
  name: string;
  priority: BoardPriority;
  confidence: number;
}

export interface Board {
  members: BoardMember[];
  targetPosition: number;
  minimumCash: number;
  warnings: number;
  lastFundingRequest?: IsoDate;
}

export interface Loan {
  id: string;
  principal: number;
  remaining: number;
  monthly: number;
  annualRate: number;
}

export interface JobOffer {
  teamId: string;
  salary: number;
}
