import { addDays } from '../core/date';
import type { GameSystem, SystemContext } from '../core/engine';
import { chance, clamp, range } from '../core/random';
import type { GameState } from '../model/game-state';
import type { Message } from '../model/message';
import { SETUP_KEYS, type SessionResult, type Setup, type Weekend } from '../model/world';
import type { LoggedOrder } from '../race/race-sim';
import type { QualiRisk } from '../race/quali-sim';
import { postLedger } from './finance';
import { notify } from './notify';
import { addContract, available, changeConfidence, changeMorale, changeRelation, contractOf, createJunior, freeAgents, marketSalary, overall, relation } from './people';
import { teamStandings } from './standings';
import { applySetup, circuitFor, createWeekend, eraFor, lineup, qualifyingFor, raceInputFor, raceResult, runPractice, runSession, validPlan, weekendInfo } from './weekend';

function buildLineups(ctx: SystemContext): Record<string, [string, string]> {
  const { state } = ctx;
  const used = new Set<string>();
  const out: Record<string, [string, string]> = {};
  for (const teamId of Object.keys(state.teams)) {
    const ids = lineup(state, teamId, used);
    while (ids.length < 2) {
      // Koltuk boş kalamaz: serbest pilotlardan biri yıl sonuna kadar yedek sözleşmesiyle gelir.
      const p = freeAgents(state).filter((x) => x.driver && available(x, state.date) && !used.has(x.id)).sort((a, b) => overall(b) - overall(a))[0] ?? createJunior(state, 6);
      addContract(state, { personId: p.id, teamId, job: 'reserve', annualSalary: Math.round(marketSalary(p, state.date) * 0.6), start: state.date, end: `${state.date.slice(0, 4)}-12-31` });
      p.number ??= 40 + (state.nextId % 59);
      ids.push(p.id);
      if (teamId === state.playerTeamId) notify(ctx, 'team', 'msg.standIn.subject', 'msg.standIn.body', { driver: p.name });
    }
    ids.forEach((id) => used.add(id));
    out[teamId] = [ids[0]!, ids[1]!];
  }
  return out;
}

/** Antrenmanı ekip yapar: kalan seansları ayara harcar ve öğrenilen aralığın ortasını kullanır. */
function assistantPractice(s: GameState, w: Weekend): void {
  for (const id of w.lineups[s.playerTeamId]!) {
    for (let i = 0; i < w.practiceLeft; i++) runPractice(s, w, id, i === 2 ? 'track' : 'setup');
    const d = w.drivers[id]!;
    if (d.practiceRuns > 0) applySetup(w, id, Object.fromEntries(SETUP_KEYS.map((k) => [k, Math.round((d.window[k][0] + d.window[k][1]) / 2)])) as Setup);
  }
  w.practiceLeft = 0;
}

function doQualifying(ctx: SystemContext, w: Weekend, risk: Record<string, QualiRisk>): void {
  if (w.stage === 'sprintQualifying') {
    w.sprintGrid = qualifyingFor(ctx.state, w, 'sprintQuali', risk);
    w.stage = 'sprint';
  } else {
    w.qualifying = qualifyingFor(ctx.state, w, 'quali', risk);
    w.stage = 'race';
  }
}
function leavePractice(w: Weekend): void {
  if (w.stage === 'practice') w.stage = w.sprint ? 'sprintQualifying' : 'qualifying';
}
function doRace(ctx: SystemContext, w: Weekend, log: readonly LoggedOrder[]): void {
  const { state } = ctx;
  const mine = new Set(w.lineups[state.playerTeamId]);
  const orders = log.filter((o) => mine.has(o.driverId));
  teamOrderFallout(state, w, orders);
  if (w.stage === 'sprint') {
    w.sprintResult = runSession(state, w, true, orders);
    delete w.live;
    if (eraFor(state, w.year).sprintSetsGrid) {
      // 2021-2022: cuma sıralaması sprintin, sprint de yarışın ızgarasını belirler.
      w.qualifying = w.sprintResult.rows.map((r, i) => ({ driverId: r.driverId, teamId: r.teamId, times: w.sprintGrid!.find((q) => q.driverId === r.driverId)!.times, position: i + 1 }));
      w.stage = 'race';
    } else w.stage = 'qualifying';
    return;
  }
  const session = runSession(state, w, false, orders);
  delete w.live;
  const result = raceResult(state, w, session);
  (state.results[w.year] ??= []).push(result);
  w.stage = 'done';
  afterRace(ctx, w, session);
  ctx.emit('race:finished', { year: w.year, weekendId: w.id });
}

/** Yer verdirilen pilot bunu unutmaz; takım oyuncusu olan daha kolay kabul eder. */
function teamOrderFallout(s: GameState, w: Weekend, orders: readonly LoggedOrder[]): void {
  const [a, b] = w.lineups[s.playerTeamId]!;
  for (const id of [a, b]) {
    const count = orders.filter((o) => o.driverId === id && o.order.kind === 'team' && o.order.value !== 'free').length;
    if (count === 0) continue;
    const p = s.people[id]!;
    const hurt = Math.min(3, count) * (p.traits.includes('teamPlayer') ? 1 : p.ambition > 75 ? 3.5 : 2.2);
    changeMorale(p, -hurt);
    changeRelation(s, a, b, -hurt * 1.5);
    changeRelation(s, id, s.playerTeamId, -hurt);
  }
}

/** Sonucun insanlara ve kasaya yansıması. */
function afterRace(ctx: SystemContext, w: Weekend, result: SessionResult): void {
  const { state } = ctx;
  const strength = new Map(teamStandings(state, w.year).map((r) => [r.id, r.position]));
  const info = weekendInfo(state, w);
  for (const row of result.rows) {
    const p = state.people[row.driverId]!;
    const c = contractOf(state, p.id);
    const expected = strength.get(row.teamId)! * 2 - 0.5;
    const better = clamp((expected - row.position) / 3, -2.5, 3);
    const fault = row.status === 'mechanical' ? -2 : row.status === 'accident' ? -2.5 : better;
    changeMorale(p, fault * 0.9 + (row.position === 1 ? 4 : row.position <= 3 ? 2 : 0));
    changeConfidence(p, (row.status === 'accident' ? -5 : better * 1.2) + (row.position === 1 ? 3 : 0));
    p.fatigue = clamp(p.fatigue + (w.sprint ? 11 : 8) - p.fitness * 0.03, 0, 100);
    if (row.position === 1 && row.status === 'finished') {
      p.reputation = Math.min(99, p.reputation + 0.6);
      if (c && c.winBonus > 0) postLedger(ctx, row.teamId, 'bonus', -c.winBonus);
    }
    if (row.status === 'accident') {
      postLedger(ctx, row.teamId, 'maintenance', -Math.round(range(state.rng, 0.4, 1.6) * 1_000_000));
      if (chance(state.rng, 0.045)) {
        const days = Math.round(range(state.rng, 9, 38));
        p.unavailableUntil = addDays(info.race, days);
        p.unavailableReason = 'injury';
        changeMorale(p, -6);
        ctx.emit('driver:unavailable', { personId: p.id, teamId: row.teamId });
      }
    }
  }
  for (const [a, b] of Object.values(w.lineups)) {
    const [ra, rb] = [result.rows.find((r) => r.driverId === a)!, result.rows.find((r) => r.driverId === b)!];
    // Takım arkadaşı hep gerideyse sessizce huzursuzlanır.
    const loser = ra.position > rb.position ? a : b;
    const p = state.people[loser]!;
    if (p.ambition > 70 && Math.abs(ra.position - rb.position) > 5) changeRelation(state, a, b, -1.5);
    else if (relation(state, a, b) < 20) changeRelation(state, a, b, 1);
  }
  const mine = result.rows.filter((r) => r.teamId === state.playerTeamId);
  notify(ctx, 'race', 'msg.raceDone.subject', 'msg.raceDone.body', {
    gp: { text: info.name }, a: state.people[mine[0]!.driverId]!.name, pa: mine[0]!.position, b: state.people[mine[1]!.driverId]!.name, pb: mine[1]!.position, points: mine.reduce((n, r) => n + r.points, 0),
  });
}

function autoComplete(ctx: SystemContext, w: Weekend): void {
  if (w.stage === 'practice') assistantPractice(ctx.state, w);
  leavePractice(w);
  while (w.stage !== 'done') {
    if (w.stage === 'sprintQualifying' || w.stage === 'qualifying') doQualifying(ctx, w, {});
    else doRace(ctx, w, []);
  }
}

const RISKS: readonly unknown[] = ['safe', 'normal', 'max'];
const open = (s: GameState): Weekend | null => (s.weekend && s.weekend.stage !== 'done' ? s.weekend : null);

export const weekendSystem: GameSystem = {
  id: 'weekend',
  onDay(ctx) {
    for (const p of Object.values(ctx.state.people)) if (p.fatigue > 0) p.fatigue = Math.max(0, Math.round((p.fatigue - 0.55) * 100) / 100);
  },
  events: {
    'weekend:started': ({ year, weekendId }, ctx) => {
      const info = ctx.state.seasons[year]!.weekends.find((x) => x.id === weekendId)!;
      ctx.state.weekend = createWeekend(ctx.state, info, buildLineups(ctx));
    },
    'weekend:ended': ({ weekendId }, ctx) => {
      const w = open(ctx.state);
      if (w && w.id === weekendId) autoComplete(ctx, w);
    },
  },
  commands: {
    'weekend/practice': ({ focus }, ctx): Message | undefined => {
      const w = open(ctx.state);
      if (!w || w.stage !== 'practice' || w.practiceLeft < 1) return { key: 'error.stage' };
      for (const id of w.lineups[ctx.state.playerTeamId]!) {
        const f = focus[id] ?? 'setup';
        if (!['setup', 'racePace', 'track'].includes(f)) return { key: 'error.stage' };
        runPractice(ctx.state, w, id, f);
      }
      w.practiceLeft--;
      return undefined;
    },
    'weekend/setSetup': ({ driverId, setup }, ctx): Message | undefined => {
      const w = open(ctx.state);
      if (!w || (w.stage !== 'practice' && w.stage !== 'qualifying')) return { key: 'error.parcFerme' };
      if (!w.lineups[ctx.state.playerTeamId]!.includes(driverId) || !SETUP_KEYS.every((k) => Number.isFinite(setup[k]) && setup[k] >= 0 && setup[k] <= 100)) return { key: 'error.stage' };
      applySetup(w, driverId, Object.fromEntries(SETUP_KEYS.map((k) => [k, Math.round(setup[k])])) as Setup);
      return undefined;
    },
    'weekend/setPlan': ({ driverId, plan }, ctx): Message | undefined => {
      const w = open(ctx.state);
      if (!w || !w.lineups[ctx.state.playerTeamId]!.includes(driverId)) return { key: 'error.stage' };
      if (!validPlan(plan, circuitFor(ctx.state, w).laps, eraFor(ctx.state, w.year))) return { key: 'error.plan' };
      w.drivers[driverId]!.plan = structuredClone(plan);
      return undefined;
    },
    'weekend/qualify': ({ risk }, ctx): Message | undefined => {
      const w = open(ctx.state);
      if (!w) return { key: 'error.stage' };
      leavePractice(w);
      if (w.stage !== 'sprintQualifying' && w.stage !== 'qualifying') return { key: 'error.stage' };
      if (Object.values(risk).some((r) => !RISKS.includes(r))) return { key: 'error.stage' };
      const mine = new Set(w.lineups[ctx.state.playerTeamId]);
      doQualifying(ctx, w, Object.fromEntries(Object.entries(risk).filter(([id]) => mine.has(id))));
      return undefined;
    },
    'weekend/finish': ({ log }, ctx): Message | undefined => {
      const w = open(ctx.state);
      if (!w || (w.stage !== 'sprint' && w.stage !== 'race')) return { key: 'error.stage' };
      doRace(ctx, w, log);
      return undefined;
    },
    'weekend/checkpoint': ({ tick, log, radio, refused }, ctx): Message | undefined => {
      const w = open(ctx.state);
      if (!w || (w.stage !== 'sprint' && w.stage !== 'race') || !Number.isSafeInteger(tick) || tick < 1) return { key: 'error.stage' };
      const mine = new Set(w.lineups[ctx.state.playerTeamId]);
      const input = w.live?.stage === w.stage ? w.live.input : raceInputFor(ctx.state, w, w.stage === 'sprint');
      w.live = structuredClone({ stage: w.stage, input, tick, log: log.filter((o) => mine.has(o.driverId)), radio, refused });
      return undefined;
    },
    'weekend/assistant': (_p, ctx): Message | undefined => {
      const w = open(ctx.state);
      if (!w || w.stage !== 'practice' || w.practiceLeft < 1) return { key: 'error.stage' };
      assistantPractice(ctx.state, w);
      return undefined;
    },
    'weekend/auto': (_p, ctx): Message | undefined => {
      const w = open(ctx.state);
      if (!w) return { key: 'error.stage' };
      autoComplete(ctx, w);
      return undefined;
    },
  },
};
