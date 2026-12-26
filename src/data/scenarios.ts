import type { GameMode } from '../model/game-state';
import type { BudgetTier } from '../simulation/new-game';
import type { Localized } from '../model/message';
import type { ScenarioGoal, ScenarioId } from '../model/scenario';

const M = 1_000_000;

type Goal = ScenarioGoal extends infer G ? (G extends unknown ? Omit<G, 'state'> : never) : never;

/** Kadro, motor ve takvim gerçek sezondandır; kasa, borç ve araç gücü senaryonun kurgusudur. */
export interface Scenario {
  id: ScenarioId;
  name: Localized;
  story: Localized;
  season: number;
  /** Yoksa oyuncu kendi takımını kurar. */
  teamId?: string;
  mode: GameMode;
  difficulty: 0 | 1 | 2;
  /** Deneme oyuncularının kazanma oranına göre verilen etiket; oyunun kurallarını değiştirmez. */
  challenge: 'medium' | 'hard';
  goals: Goal[];
  /** Sıfırdan kurulan takımın bütçe düzeyi */
  budget?: BudgetTier;
  start: {
    /** Takımın açılış kasası */
    cash?: number;
    /** Açılışta süren banka borcu; kasaya eklenmez, taksitleri ödenir */
    debt?: number;
    /** Sponsor gelirlerinin kalan payı */
    sponsors?: number;
    /** Araç parçalarına eklenen puan */
    car?: number;
    morale?: number;
    boardConfidence?: number;
    /** Kariyer bu tarihte devralınır; o güne kadarki yarışlar gerçekten benzetilir. */
    takeOver?: string;
  };
}

export const SCENARIOS: readonly Scenario[] = [
  {
    id: 'rescue', season: 2015, teamId: 'lotus-f1', mode: 'owner', difficulty: 1, challenge: 'medium',
    name: { tr: 'Batan takımı kurtar', en: 'Save the sinking team' },
    story: {
      tr: 'Lotus’u borçlarıyla birlikte satın aldın. Kasada az para var, sponsorlar daha az ödüyor ve taksitler her ay kapıda. Önce ayakta kal, sonra yarış.',
      en: 'You bought Lotus along with its debts. There is little in the bank, sponsors pay less and repayments are due every month. Survive first, race later.',
    },
    goals: [{ kind: 'cash', min: 8 * M, by: 2016 }, { kind: 'position', max: 5, by: 2016 }],
    start: { cash: 20 * M, debt: 30 * M, sponsors: 0.95, car: 1, morale: -14 },
  },
  {
    id: 'rebuild', season: 2019, teamId: 'williams', mode: 'principal', difficulty: 1, challenge: 'hard',
    name: { tr: 'Eski şampiyonu ayağa kaldır', en: 'Rebuild a champion' },
    story: {
      tr: 'Williams dokuz kez takımlar şampiyonu oldu, şimdi gridin sonunda. Kurul sana altı yıl verdi: önce orta sıralar, sonra podyum ve ilk beş.',
      en: 'Williams won nine constructors’ titles and now sits at the back of the grid. The board gives you six years: midfield first, then a podium and the top five.',
    },
    goals: [{ kind: 'position', max: 7, by: 2021 }, { kind: 'finish', max: 3, by: 2024 }, { kind: 'position', max: 5, by: 2024 }],
    start: { boardConfidence: 70 },
  },
  {
    id: 'leadLeaves', season: 2007, teamId: 'renault', mode: 'principal', difficulty: 1, challenge: 'medium',
    name: { tr: 'Yıldız pilot gitti', en: 'The star driver has left' },
    story: {
      tr: 'Renault son iki yılın şampiyonu, ama Fernando Alonso McLaren’e geçti. Yerini doldur ve takımın tek pilottan ibaret olmadığını göster.',
      en: 'Renault won the last two titles, but Fernando Alonso has moved to McLaren. Fill the gap and prove the team was more than one driver.',
    },
    goals: [{ kind: 'position', max: 4, by: 2007 }, { kind: 'finish', max: 1, by: 2008 }],
    start: { morale: -8 },
  },
  {
    id: 'disaster', season: 2020, teamId: 'ferrari', mode: 'principal', difficulty: 1, challenge: 'medium',
    name: { tr: 'Felaket sezon', en: 'Disastrous season' },
    story: {
      tr: 'Sezonun ortasında göreve çağrıldın. Ferrari’nin aracı yavaş, ekip dağınık, kurul sabırsız. Durumu toparla ve iki yıl içinde öne dön.',
      en: 'You are called in mid-season. Ferrari’s car is slow, the crew is shaken and the board is impatient. Steady the ship and return to the front within two years.',
    },
    goals: [{ kind: 'finish', max: 3, by: 2021 }, { kind: 'position', max: 4, by: 2022 }],
    start: { car: -5, morale: -18, boardConfidence: 44, takeOver: '2020-09-15' },
  },
  {
    id: 'budget', season: 2001, teamId: 'minardi', mode: 'owner', difficulty: 1, challenge: 'hard',
    name: { tr: 'Kısıtlı bütçe', en: 'Limited budget' },
    story: {
      tr: 'Minardi gridin en küçük bütçesiyle yarışıyor ve genç Fernando Alonso’ya güveniyor. Kasa üç yıl boyunca bir kez bile eksiye düşmemeli.',
      en: 'Minardi races on the smallest budget on the grid and relies on a young Fernando Alonso. The account must never go below zero in three years.',
    },
    goals: [{ kind: 'solvent', by: 2003 }, { kind: 'position', max: 8, by: 2003 }],
    start: { cash: 24 * M, car: 0.8 },
  },
  {
    id: 'scratch', season: 2026, mode: 'owner', difficulty: 1, challenge: 'medium',
    name: { tr: 'Sıfırdan takım', en: 'New team from scratch' },
    story: {
      tr: 'Gridin 12. takımını sen kuruyorsun. Küçük fabrika, yavaş araç, tanınmayan bir ad. Dört yılda yerini sağlamlaştır.',
      en: 'You build the grid’s twelfth team. A small factory, a slow car and an unknown name. Earn your place within four years.',
    },
    goals: [{ kind: 'finish', max: 10, by: 2028 }, { kind: 'position', max: 10, by: 2029 }],
    budget: 'mid',
    start: {},
  },
];

export const scenarioById = (id: string): Scenario | undefined => SCENARIOS.find((x) => x.id === id);
