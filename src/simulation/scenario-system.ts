import { yearOf } from '../core/date';
import type { GameSystem, SystemContext } from '../core/engine';
import { notify } from './notify';
import { teamPosition } from './standings';

function finish(ctx: SystemContext, status: 'won' | 'lost', body: 'msg.scenario.won' | 'msg.scenario.goalMissed' | 'msg.scenario.dismissed' | 'msg.scenario.bankrupt'): void {
  const sc = ctx.state.scenario!;
  sc.status = status;
  sc.endedOn = ctx.state.date;
  notify(ctx, 'career', status === 'won' ? 'msg.scenario.wonSubject' : 'msg.scenario.lostSubject', body);
  ctx.stopAdvance();
}

/** Hedeflerin son durumuna göre senaryoyu bitirir. Kovulmak ve iflas her hedeften önce gelir. */
function settle(ctx: SystemContext): void {
  const { state } = ctx;
  const sc = state.scenario;
  if (sc?.status !== 'active') return;
  if (state.over) finish(ctx, 'lost', 'msg.scenario.bankrupt');
  else if (state.jobOffers) finish(ctx, 'lost', 'msg.scenario.dismissed');
  else if (sc.goals.some((g) => g.state === 'failed')) finish(ctx, 'lost', 'msg.scenario.goalMissed');
  else if (sc.goals.every((g) => g.state === 'done')) finish(ctx, 'won', 'msg.scenario.won');
}

export const scenarioSystem: GameSystem = {
  id: 'scenario',
  onDay(ctx) {
    const { state } = ctx;
    const sc = state.scenario;
    if (sc?.status !== 'active' || !state.date.endsWith('-12-31')) return;
    // Bütün yarışlar bitmiştir; sezon kapanışının gelirleri henüz kasaya karışmamıştır.
    const year = yearOf(state.date);
    const cash = state.finances[state.playerTeamId]!.cash;
    const raced = (state.results[year]?.length ?? 0) > 0;
    for (const g of sc.goals) {
      if (g.state !== 'open') continue;
      if (g.kind === 'position' && raced && teamPosition(state, state.playerTeamId, year) <= g.max) g.state = 'done';
      else if (year >= g.by) g.state = g.kind === 'solvent' || (g.kind === 'cash' && cash >= g.min) ? 'done' : 'failed';
    }
    settle(ctx);
  },
  events: {
    'race:finished': ({ year }, ctx) => {
      const { state } = ctx;
      const sc = state.scenario;
      if (sc?.status !== 'active') return;
      const mine = (state.results[year]?.at(-1)?.rows ?? []).filter((r) => r.teamId === state.playerTeamId && r.status === 'finished');
      for (const g of sc.goals) if (g.kind === 'finish' && g.state === 'open' && mine.some((r) => r.position <= g.max)) g.state = 'done';
      settle(ctx);
    },
    'finance:overdrawn': ({ teamId }, ctx) => {
      const sc = ctx.state.scenario;
      if (sc?.status !== 'active' || teamId !== ctx.state.playerTeamId) return;
      for (const g of sc.goals) if (g.kind === 'solvent' && g.state === 'open') g.state = 'failed';
      settle(ctx);
    },
    'month:started': (_p, ctx) => settle(ctx),
    'season:started': (_p, ctx) => settle(ctx),
  },
};
