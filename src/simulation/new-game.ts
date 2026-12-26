import { seedRng } from '../core/rng';
import { applyRules } from '../data/custom-rules';
import { availableSeasons, getSeasonPack, seasonWorld } from '../data/seasons';
import type { MsgKey } from '../i18n/keys';
import { clamp } from '../core/random';
import { cleanRules, type CustomRules } from '../model/rules';
import { SCHEMA_VERSION, type GameMode, type GameState } from '../model/game-state';
import { normalizeIdentity, validateIdentity, type IdentityErrors, type TeamIdentity } from '../model/team';
import { addContract, basePerson, teamStaff } from './people';
import { addCustomTeam, buildWorld, createBoard, emptyFinance, ensureNumbers, fillSeats } from './world-gen';

export const BUDGET_TIERS = {
  low: { capital: 60_000_000, monthlyFixedCost: 2_500_000 },
  mid: { capital: 120_000_000, monthlyFixedCost: 4_500_000 },
  high: { capital: 220_000_000, monthlyFixedCost: 8_000_000 },
} as const;
export type BudgetTier = keyof typeof BUDGET_TIERS;

export const PRINCIPAL_SALARY = 1_800_000;
export const PRINCIPAL_CONTRACT_YEARS = 3;
export const MONEY_LIMIT = 100_000_000_000;

export interface NewGameInput {
  mode: GameMode;
  playerName: string;
  team: TeamIdentity;
  seasonYear: number;
  capital: number;
  monthlyFixedCost: number;
  /** Verilirse var olan takım yönetilir; kimlik ve bütçe takımın kendisinden gelir. */
  existingTeamId?: string;
  engineSupplierId?: string;
  difficulty?: 0 | 1 | 2;
  rules?: CustomRules;
}

export type NewGameErrors = IdentityErrors & {
  playerName?: MsgKey;
  capital?: MsgKey;
  monthlyFixedCost?: MsgKey;
};

export interface FundingPlan {
  opening: number;
  quarterly: number;
}

/**
 * Sahip ve Serbest modda sermayenin tamamı baştan kasadadır.
 * Takım Patronu modunda para sahibindir: %40'ı açılışta, sonra her çeyrek %15'i gelir.
 */
export function fundingPlan(mode: GameMode, capital: number): FundingPlan {
  return mode === 'principal'
    ? { opening: Math.round(capital * 0.4), quarterly: Math.round(capital * 0.15) }
    : { opening: capital, quarterly: 0 };
}

const isMoney = (n: number, max = MONEY_LIMIT): boolean => Number.isSafeInteger(n) && n >= 0 && n <= max;

export function validateNewGame(input: NewGameInput): NewGameErrors {
  const errors: NewGameErrors = input.existingTeamId ? {} : validateIdentity(normalizeIdentity(input.team));
  const name = input.playerName.trim();
  if (name.length < 2 || name.length > 40) errors.playerName = 'error.playerName';
  if (!isMoney(input.capital)) errors.capital = 'error.money';
  if (!isMoney(input.monthlyFixedCost)) errors.monthlyFixedCost = 'error.money';
  return errors;
}

export function createGame(input: NewGameInput, careerId: string): GameState {
  const errors = validateNewGame(input);
  if (Object.keys(errors).length > 0) {
    throw new Error(`Geçersiz kariyer bilgisi: ${Object.keys(errors).join(', ')}`);
  }

  if (!availableSeasons().includes(input.seasonYear)) throw new Error(`Bu sezondan başlanamaz: ${input.seasonYear}`);
  const world = seasonWorld(input.seasonYear);
  const date = `${input.seasonYear}-01-01`;
  const playerName = input.playerName.trim().replace(/\s+/g, ' ');
  const s = emptyState(input.mode, careerId, date, input.difficulty ?? 1);
  const rules = input.rules ? cleanRules(input.rules) : null;
  if (input.rules && !rules) throw new Error('Geçersiz kural seti');
  if (rules && Object.keys(rules).length > 0) s.customRules = rules;
  s.seasons[input.seasonYear] = applyRules(getSeasonPack(input.seasonYear), s.customRules);
  buildWorld(s, world);

  const role = input.mode === 'principal' ? 'principal' : 'owner';
  let opening: number;
  let quarterly = 0;
  if (input.existingTeamId) {
    const seed = world.teams.find((t) => t.id === input.existingTeamId);
    if (!seed) throw new Error(`Takım yok: ${input.existingTeamId}`);
    s.playerTeamId = seed.id;
    s.teams[seed.id]!.isPlayer = true;
    opening = s.finances[seed.id]!.cash;
    // Yeni patron eskisinin yerine geçer; sahip modunda patron görevde kalır.
    if (input.mode === 'principal') {
      for (const boss of teamStaff(s, seed.id, 'principal')) {
        for (const c of Object.values(s.contracts)) if (c.personId === boss.id) delete s.contracts[c.id];
      }
    }
  } else {
    const plan = fundingPlan(input.mode, input.capital);
    opening = plan.opening;
    quarterly = plan.quarterly;
    const strength = clamp((input.monthlyFixedCost - 2_500_000) / 5_500_000, 0, 1);
    s.playerTeamId = 't1';
    addCustomTeam(s, { identity: normalizeIdentity(input.team), engineSupplierId: input.engineSupplierId && s.engines[input.engineSupplierId] ? input.engineSupplierId : 'ferrari', strength }, 't1');
    s.finances.t1 = emptyFinance(opening, input.monthlyFixedCost, quarterly);
    s.previousStandings.push('t1');
    fillSeats(s, 't1');
  }
  for (const id of Object.keys(s.teams)) fillSeats(s, id);
  ensureNumbers(s);

  const team = s.teams[s.playerTeamId]!;
  const me = basePerson(s, role, playerName, team.nationality, `${input.seasonYear - 42}-05-19`);
  me.id = 'p1';
  me.isPlayer = true;
  s.people.p1 = me;
  if (input.mode === 'principal') {
    addContract(s, { personId: 'p1', teamId: team.id, job: 'staff', annualSalary: PRINCIPAL_SALARY, start: date, end: `${input.seasonYear + PRINCIPAL_CONTRACT_YEARS - 1}-12-31` });
  }
  const f = s.finances[team.id]!;
  f.ledger.push({ id: 'l1', date, category: 'opening', amount: opening, balanceAfter: opening });
  // Beklenti aracın gücüne göredir: geçen yılın sırası, kadrosu değişmiş bir takım için yanıltıcı olurdu.
  const byStrength = [...world.teams].sort((a, b) => b.car - a.car).map((t) => t.id);
  const expected = byStrength.includes(team.id) ? byStrength.indexOf(team.id) + 1 : byStrength.length + 1;
  s.board = createBoard(s, Math.min(Object.keys(s.teams).length, expected + (s.difficulty === 0 ? 1 : 0)));
  s.inbox.push({
    id: 'i1', date, topic: 'career',
    subject: { key: 'msg.welcome.subject', params: { team: team.name } },
    body: {
      key: quarterly === 0 && input.mode === 'principal' ? 'msg.welcome.hired' : `msg.welcome.${input.mode}`,
      params: { player: playerName, opening: { money: opening }, quarterly: { money: quarterly }, target: s.board.targetPosition },
    },
    read: false,
  });
  return s;
}

export function emptyState(mode: GameMode, careerId: string, date: string, difficulty: 0 | 1 | 2): GameState {
  return {
    schemaVersion: SCHEMA_VERSION, careerId, mode, difficulty, date, startDate: date, rng: seedRng(careerId), nextId: 10, playerId: 'p1', playerTeamId: '',
    teams: {}, people: {}, contracts: {}, engines: {}, finances: {}, seasons: {}, previousStandings: [], results: {}, weekend: null, negotiations: {}, bids: [],
    board: null, jobOffers: null, over: null, relations: {}, awards: [], eventCooldowns: {}, inbox: [],
  };
}
