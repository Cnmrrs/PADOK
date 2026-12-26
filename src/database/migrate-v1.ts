import { clamp } from '../core/random';
import { seasonWorld } from '../data/seasons';
import type { GameMode, GameState } from '../model/game-state';
import { addContract, basePerson } from '../simulation/people';
import { emptyState } from '../simulation/new-game';
import { addCustomTeam, buildWorld, createBoard, emptyFinance, ensureNumbers, fillSeats } from '../simulation/world-gen';
import type { RawState } from './migrations';

/**
 * v1'de dünyada yalnızca oyuncunun takımı vardı. Takım, kasa, defter, tarih ve
 * iletiler korunur; rakipler, pilotlar ve personel o günkü tarihle kurulur.
 */
export function migrateV1(raw: RawState): RawState {
  const old = raw as unknown as Pick<GameState, 'careerId' | 'date' | 'startDate' | 'rng' | 'nextId' | 'playerId' | 'playerTeamId' | 'teams' | 'seasons' | 'inbox' | 'people' | 'finances' | 'contracts'> & { mode: GameMode };
  const s = emptyState(old.mode, old.careerId, old.date, 1);
  s.startDate = old.startDate;
  s.rng = { ...old.rng };
  s.nextId = Math.max(10, old.nextId);
  s.seasons = old.seasons;
  // Karşılama metni v2'de kurul hedefini de söyler.
  s.inbox = old.inbox.map((i) => (i.body.key.startsWith('msg.welcome.') ? { ...i, body: { ...i.body, params: { ...i.body.params, target: 12 } } } : i));
  buildWorld(s, seasonWorld(2026));
  const t = old.teams[old.playerTeamId]!;
  const f = old.finances[old.playerTeamId]!;
  s.playerTeamId = old.playerTeamId;
  addCustomTeam(s, {
    identity: { name: t.name, code: t.code, nationality: t.nationality, headquarters: t.headquarters, primaryColor: t.primaryColor, secondaryColor: t.secondaryColor },
    engineSupplierId: 'ferrari', strength: clamp((f.monthlyFixedCost - 2_500_000) / 5_500_000, 0, 1),
  }, old.playerTeamId);
  s.finances[old.playerTeamId] = { ...emptyFinance(f.cash, f.monthlyFixedCost, f.quarterlyFunding), ledger: f.ledger };
  s.previousStandings.push(old.playerTeamId);
  for (const id of Object.keys(s.teams)) fillSeats(s, id);
  ensureNumbers(s);
  const me = old.people[old.playerId]!;
  s.playerId = me.id;
  s.people[me.id] = { ...basePerson(s, me.role, me.name, me.nationality, `${Number(old.date.slice(0, 4)) - 42}-05-19`), id: me.id, isPlayer: true };
  for (const c of Object.values(old.contracts)) addContract(s, { personId: c.personId, teamId: c.teamId, job: 'staff', annualSalary: c.annualSalary, start: c.start, end: c.end });
  s.board = createBoard(s, 12);
  return s as unknown as RawState;
}
