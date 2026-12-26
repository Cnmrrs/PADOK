import { clamp } from '../core/random';
import { scenarioById } from '../data/scenarios';
import type { GameState } from '../model/game-state';
import type { ScenarioId } from '../model/scenario';
import type { TeamIdentity } from '../model/team';
import { createEngine } from './create-engine';
import { LOAN_MONTHS, LOAN_RATE } from './finance';
import { BUDGET_TIERS, createGame } from './new-game';

export interface ScenarioInput { id: ScenarioId; playerName: string; team: TeamIdentity }

/** Senaryonun başlangıç durumunu kurar. Bundan sonrası normal kariyerle aynı kurallarda işler. */
export function createScenario(input: ScenarioInput, careerId: string): GameState {
  const def = scenarioById(input.id);
  if (!def) throw new Error(`Senaryo yok: ${input.id}`);
  const { cash, debt, sponsors, car, morale, boardConfidence, takeOver } = def.start;
  let s = createGame({
    mode: def.mode, playerName: input.playerName, team: input.team, seasonYear: def.season, difficulty: def.difficulty, ...BUDGET_TIERS[def.budget ?? 'mid'],
    ...(def.teamId ? { existingTeamId: def.teamId } : {}),
  }, careerId);
  const team = () => s.teams[s.playerTeamId]!;
  const finance = () => s.finances[s.playerTeamId]!;
  if (car) for (const p of Object.values(team().car.parts)) p.performance = Math.round(clamp(p.performance + car, 20, 99) * 10) / 10;
  if (sponsors) for (const x of team().sponsors) x.annual = Math.round((x.annual * sponsors) / 50_000) * 50_000;

  if (takeOver) {
    // Devralınan güne kadar sezon gerçekten oynanır; kurul bu süreden yeni patronu sorumlu tutmaz.
    const welcome = s.inbox;
    const board = s.board;
    s.board = null;
    const engine = createEngine(s);
    while (engine.state.date < takeOver) {
      const days = Math.round((Date.parse(takeOver) - Date.parse(engine.state.date)) / 86_400_000);
      const r = engine.dispatch('time/advance', { days });
      if (!r.ok) throw new Error(`Senaryo kurulamadı: ${r.reason.key}`);
    }
    s = structuredClone(engine.state) as GameState;
    s.board = board;
    s.startDate = s.date;
    s.inbox = welcome.map((m) => ({ ...m, date: s.date }));
    s.eventCooldowns = {};
    s.negotiations = {};
    s.bids = [];
    delete s.press;
    delete s.pressPromise;
    const mine = Object.values(s.contracts).find((c) => c.personId === s.playerId);
    if (mine) mine.start = s.date;
  }

  if (morale) for (const c of Object.values(s.contracts)) if (c.teamId === s.playerTeamId && c.personId !== s.playerId) { const p = s.people[c.personId]!; p.morale = clamp(p.morale + morale, 10, 100); }
  if (boardConfidence !== undefined) for (const m of s.board?.members ?? []) m.confidence = boardConfidence;
  if (cash !== undefined) {
    const f = finance();
    f.cash = cash;
    f.ledger = [{ id: 'l1', date: s.date, category: 'opening', amount: cash, balanceAfter: cash }];
    for (const m of s.inbox) if (m.body.params && 'opening' in m.body.params) m.body.params.opening = { money: cash };
  }
  if (debt) {
    const r = LOAN_RATE / 12;
    finance().loans.push({ id: `n${s.nextId++}`, principal: debt, remaining: debt, monthly: Math.ceil((debt * r) / (1 - (1 + r) ** -LOAN_MONTHS)), annualRate: LOAN_RATE });
  }
  s.scenario = { id: def.id, status: 'active', goals: def.goals.map((g) => ({ ...g, state: 'open' as const })) };
  return s;
}
