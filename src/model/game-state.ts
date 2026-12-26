import type { PressConference, PressPromise } from './press';
import type { CustomRules } from './rules';
import type { PreSeason } from './testing';
import type { ScenarioState } from './scenario';
import type { IsoDate } from '../core/date';
import type { RngState } from '../core/rng';
import type { Message } from './message';
import type { SeasonPack } from './season';
import type { Team } from './team';
import type { Board, Contract, EngineSupplier, JobOffer, Loan, Negotiation, Person, RaceResult, RivalBid, Weekend } from './world';

/** Yapı değişince artırılır ve database/migrations.ts'e bir adım eklenir. */
export const SCHEMA_VERSION = 2;

export const GAME_MODES = ['owner', 'principal', 'sandbox'] as const;
export type GameMode = (typeof GAME_MODES)[number];

export const LEDGER_CATEGORIES = [
  'opening', 'fixed-costs', 'payroll', 'owner-funding', 'newcomer', 'adjustment',
  'prize', 'sponsor', 'merchandise', 'engine', 'travel', 'development', 'facility', 'maintenance',
  'signing', 'bonus', 'buyout', 'severance', 'loan', 'interest', 'fine', 'marketing', 'medical', 'testing',
] as const;
export type LedgerCategory = (typeof LEDGER_CATEGORIES)[number];

/** Bütçe sınırına giren kalemler. Pilot maaşı ve pazarlama girmez. */
export const CAPPED: readonly LedgerCategory[] = ['fixed-costs', 'development', 'travel', 'maintenance', 'testing'];

export interface LedgerEntry {
  id: string;
  date: IsoDate;
  category: LedgerCategory;
  amount: number;
  balanceAfter: number;
}

export type YearTotals = Partial<Record<LedgerCategory, number>>;

/** Tüm para birimleri tam sayı ABD dolarıdır. */
export interface TeamFinance {
  cash: number;
  monthlyFixedCost: number;
  /** Takım sahibinin her çeyrek başında yatırdığı ödenek (yalnızca Takım Patronu modunda). */
  quarterlyFunding: number;
  /** Yalnızca oyuncunun takımında tutulur; rakiplerde yıllık toplam yeter. */
  ledger: LedgerEntry[];
  totals: Record<string, YearTotals>;
  /** Yıl içinde bütçe sınırına giren personel maaşı. */
  cappedPayroll: number;
  loans: Loan[];
}

export interface InboxChoice {
  id: string;
  label: Message;
}

export interface InboxItem {
  id: string;
  date: IsoDate;
  topic: 'career' | 'finance' | 'race' | 'team' | 'market' | 'media' | 'board' | 'car';
  subject: Message;
  body: Message;
  read: boolean;
  /** Karar isteyen iletiler: seçim yapılınca chosen dolar. */
  event?: { kind: string; data: Record<string, string>; choices: InboxChoice[]; chosen?: string; expires?: IsoDate };
}

export interface AwardRecord {
  year: number;
  driverId: string;
  driverName: string;
  driverTeam: string;
  teamId: string;
  teamName: string;
  playerPosition: number;
  playerTeamName: string;
}

/** Kaydedilen her şey. Yalnızca düz JSON değerleri içerir. */
export interface GameState {
  schemaVersion: number;
  careerId: string;
  mode: GameMode;
  /** 0 kolay, 1 normal, 2 zor */
  difficulty: 0 | 1 | 2;
  date: IsoDate;
  startDate: IsoDate;
  rng: RngState;
  nextId: number;
  playerId: string;
  playerTeamId: string;
  teams: Record<string, Team>;
  people: Record<string, Person>;
  contracts: Record<string, Contract>;
  engines: Record<string, EngineSupplier>;
  finances: Record<string, TeamFinance>;
  seasons: Record<string, SeasonPack>;
  /** Bir önceki sezonun takım sıralaması; ödül parası ve test hakkı buna göre. */
  previousStandings: string[];
  results: Record<string, RaceResult[]>;
  weekend: Weekend | null;
  negotiations: Record<string, Negotiation>;
  bids: RivalBid[];
  board: Board | null;
  /** Kovulunca dolar; oyuncu birini seçene kadar oyun ilerlemez. */
  jobOffers: JobOffer[] | null;
  over: 'bankrupt' | null;
  /** Yalnızca senaryoyla başlayan kariyerde vardır. */
  scenario?: ScenarioState;
  press?: PressConference;
  /** Basına verilen ve sonraki yarışta sınanacak söz */
  pressPromise?: PressPromise;
  /** Oyuncunun kendi şampiyona kuralları; her yeni sezonun paketine uygulanır. */
  customRules?: CustomRules;
  /** Bu yılın sezon öncesi testleri */
  testing?: PreSeason;
  /** Kişi veya takım çiftleri arasındaki ilişki, "a|b" → -100..100 */
  relations: Record<string, number>;
  awards: AwardRecord[];
  eventCooldowns: Record<string, IsoDate>;
  inbox: InboxItem[];
}

export type { Person, Contract } from './world';
