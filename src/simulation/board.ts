import { addDays, yearOf } from '../core/date';
import type { GameSystem, SystemContext } from '../core/engine';
import { chance, clamp, mean, round } from '../core/random';
import type { GameState } from '../model/game-state';
import type { Message } from '../model/message';
import { averageRating, teamRating } from '../race/performance';
import { annualForecast, postLedger } from './finance';
import { notify } from './notify';
import { addContract, ageOn, contractOf, createStaff, marketSalary, raceDrivers, teamDrivers } from './people';
import { teamPosition } from './standings';
import { createBoard } from './world-gen';

export const boardConfidence = (s: GameState): number => (s.board ? Math.round(mean(s.board.members.map((m) => m.confidence))) : 100);

/** Kurulun beklentisi: araç gücü ve itibar sırasının ortalaması. */
export function expectedPosition(s: GameState, teamId: string): number {
  const rank = (score: (id: string) => number) => Object.keys(s.teams).filter((id) => score(id) > score(teamId)).length + 1;
  const car = rank((id) => averageRating(teamRating(s, id)));
  const fame = rank((id) => s.teams[id]!.reputation);
  return clamp(Math.round(car * 0.65 + fame * 0.35) + (s.difficulty === 0 ? 1 : s.difficulty === 2 ? -1 : 0), 1, Object.keys(s.teams).length);
}

function adjust(ctx: SystemContext, afterRace: boolean): void {
  const { state } = ctx;
  const b = state.board;
  if (!b) return;
  const teamId = state.playerTeamId;
  const pos = teamPosition(state, teamId, yearOf(state.date));
  const f = state.finances[teamId]!;
  const net = annualForecast(state, teamId).net;
  const young = teamDrivers(state, teamId).filter((x) => ageOn(x.person, state.date) < 23).length;
  const mild = state.difficulty === 0 ? 0.7 : state.difficulty === 2 ? 1.25 : 1;
  for (const m of b.members) {
    let d = 0;
    const gap = b.targetPosition - pos;
    if (m.priority === 'results' && afterRace) d = gap >= 0 ? 0.8 + gap * 0.7 : gap * 1.25 * mild;
    else if (afterRace) d = gap >= 0 ? 0.3 + gap * 0.25 : gap * 0.4 * mild;
    else if (m.priority === 'profit') d = f.cash < 0 ? -9 : f.cash < b.minimumCash ? -4 : net < 0 && f.cash < -net ? -2.5 : 1;
    else if (m.priority === 'youth') d = young >= 2 ? 1 : young === 1 ? 0.2 : -1;
    else if (m.priority === 'brand') d = (state.teams[teamId]!.reputation - 50) * 0.03 + (mean(raceDrivers(state, teamId).map((x) => x.person.reputation)) - 60) * 0.02;
    m.confidence = Math.round(clamp(m.confidence + d + (m.confidence > 60 ? -0.25 : 0.25), 0, 100) * 10) / 10;
  }
  if (!afterRace || (state.results[yearOf(state.date)]?.length ?? 0) < 6 || state.mode === 'sandbox') return;
  const wait = state.eventCooldowns.boardWarning;
  if (boardConfidence(state) >= 28 || (wait && wait > state.date)) return;
  b.warnings++;
  state.eventCooldowns.boardWarning = addDays(state.date, 55);
  if (state.mode === 'principal' && b.warnings >= 2) return dismiss(ctx, 'msg.dismissed.results');
  notify(ctx, 'board', 'msg.boardWarning.subject', state.mode === 'principal' ? 'msg.boardWarning.principal' : 'msg.boardWarning.owner', { target: b.targetPosition, position: pos });
  ctx.stopAdvance();
}

export function dismiss(ctx: SystemContext, reason: 'msg.dismissed.results' | 'msg.dismissed.money' | 'msg.dismissed.contract'): void {
  const { state } = ctx;
  const c = contractOf(state, state.playerId);
  if (c) c.end = c.start === state.date ? c.start : addDays(state.date, -1);
  const me = state.people[state.playerId]!;
  me.reputation = clamp(me.reputation - 8, 5, 100);
  const last = state.awards.at(-1);
  const wins = last ? clamp(13 - last.playerPosition, 0, 12) : 3;
  const candidates = Object.values(state.teams)
    .filter((t) => t.id !== state.playerTeamId)
    .sort((a, b) => Math.abs(a.reputation - (45 + wins * 3 + me.reputation * 0.15)) - Math.abs(b.reputation - (45 + wins * 3 + me.reputation * 0.15)))
    .slice(0, 3);
  state.jobOffers = candidates.map((t) => ({ teamId: t.id, salary: round(900_000 + t.reputation * 22_000, 50_000) }));
  notify(ctx, 'board', 'msg.dismissed.subject', reason, { team: state.teams[state.playerTeamId]!.name });
  ctx.stopAdvance();
}

export const boardSystem: GameSystem = {
  id: 'board',
  events: {
    'race:finished': (_p, ctx) => adjust(ctx, true),
    'month:started': (_p, ctx) => {
      adjust(ctx, false);
      const { state } = ctx;
      const cash = state.finances[state.playerTeamId]!.cash;
      if (state.mode === 'sandbox' || cash >= -15_000_000) {
        delete state.eventCooldowns.insolvent;
        return;
      }
      // İki ay üst üste ağır borç iflastır.
      if (!state.eventCooldowns.insolvent) {
        state.eventCooldowns.insolvent = addDays(state.date, 400);
        notify(ctx, 'finance', 'msg.insolvent.subject', 'msg.insolvent.body', { cash: { money: cash } });
        ctx.stopAdvance();
      } else if (state.mode === 'principal') dismiss(ctx, 'msg.dismissed.money');
      else {
        state.over = 'bankrupt';
        notify(ctx, 'finance', 'msg.bankrupt.subject', 'msg.bankrupt.body');
        ctx.stopAdvance();
      }
    },
    'season:started': ({ year }, ctx) => {
      const { state } = ctx;
      if (!state.board || state.jobOffers) return;
      const last = state.awards.at(-1);
      if (last) {
        const met = last.playerPosition <= state.board.targetPosition;
        for (const m of state.board.members) m.confidence = clamp(m.confidence + (met ? 7 : -7), 0, 100);
        state.people[state.playerId]!.reputation = clamp(state.people[state.playerId]!.reputation + (met ? 5 : -3) + (last.playerPosition === 1 ? 8 : 0), 5, 100);
      }
      state.board.warnings = 0;
      state.board.targetPosition = expectedPosition(state, state.playerTeamId);
      notify(ctx, 'board', 'msg.boardTarget.subject', 'msg.boardTarget.body', { target: state.board.targetPosition, year: String(year) });
      if (state.mode === 'principal' && !contractOf(state, state.playerId)) {
        if (boardConfidence(state) < 42) return dismiss(ctx, 'msg.dismissed.contract');
        const old = Object.values(state.contracts).filter((c) => c.personId === state.playerId).at(-1);
        const salary = round((old?.annualSalary ?? 1_800_000) * (1 + (boardConfidence(state) - 40) / 200), 10_000);
        const c = addContract(state, { personId: state.playerId, teamId: state.playerTeamId, job: 'staff', annualSalary: salary, start: state.date, end: `${year + 1}-12-31` });
        notify(ctx, 'career', 'msg.contractExtended.subject', 'msg.contractExtended.body', { end: { date: c.end }, salary: { money: salary } });
      }
    },
  },
  commands: {
    'board/meeting': ({ topic }, ctx): Message | undefined => {
      const { state } = ctx;
      const b = state.board;
      if (!b || !['funds', 'target', 'support'].includes(topic)) return { key: 'error.stage' };
      const wait = state.eventCooldowns.boardMeeting;
      if (wait && wait > state.date) return { key: 'error.boardCooldown', params: { date: { date: wait } } };
      state.eventCooldowns.boardMeeting = addDays(state.date, 75);
      const trust = boardConfidence(state);
      if (topic === 'support') {
        for (const m of b.members) m.confidence = clamp(m.confidence + (m.confidence < 45 ? 5 : 2), 0, 100);
        notify(ctx, 'board', 'msg.meeting.subject', 'msg.meeting.support');
      } else if (topic === 'target') {
        const ok = b.targetPosition < Object.keys(state.teams).length && trust >= 50;
        if (ok) b.targetPosition++;
        for (const m of b.members) m.confidence = clamp(m.confidence - (ok ? 6 : 3), 0, 100);
        notify(ctx, 'board', 'msg.meeting.subject', ok ? 'msg.meeting.targetYes' : 'msg.meeting.targetNo', { target: b.targetPosition });
      } else {
        const ok = chance(state.rng, clamp((trust - 25) / 55, 0.03, 0.92));
        const amount = round((6 + trust * 0.22) * 1_000_000, 500_000);
        if (ok) postLedger(ctx, state.playerTeamId, 'owner-funding', amount);
        for (const m of b.members) m.confidence = clamp(m.confidence - (m.priority === 'profit' ? 9 : ok ? 4 : 2), 0, 100);
        notify(ctx, 'board', 'msg.meeting.subject', ok ? 'msg.meeting.fundsYes' : 'msg.meeting.fundsNo', { amount: { money: amount } });
      }
      return undefined;
    },
    'career/takeJob': ({ teamId }, ctx): Message | undefined => {
      const { state } = ctx;
      const offer = state.jobOffers?.find((o) => o.teamId === teamId);
      if (!offer) return { key: 'error.offerGone' };
      const old = state.teams[state.playerTeamId]!;
      const next = state.teams[teamId]!;
      const year = yearOf(state.date);
      old.isPlayer = false;
      old.sponsorOffers = [];
      old.projects = old.projects.filter((p) => !p.result);
      state.finances[old.id]!.ledger = [];
      state.finances[old.id]!.cash = Math.max(state.finances[old.id]!.cash, 20_000_000);
      next.isPlayer = true;
      state.playerTeamId = teamId;
      const f = state.finances[teamId]!;
      f.ledger = [{ id: ctx.newId('l'), date: state.date, category: 'opening', amount: f.cash, balanceAfter: f.cash }];
      for (const c of Object.values(state.contracts)) {
        if (c.teamId === teamId && state.people[c.personId]!.role === 'principal' && c.end >= state.date) {
          if (c.start >= state.date) delete state.contracts[c.id];
          else c.end = addDays(state.date, -1);
        }
      }
      const boss = createStaff(state, 'principal', clamp(old.reputation, 55, 90));
      addContract(state, { personId: boss.id, teamId: old.id, job: 'staff', annualSalary: marketSalary(boss, state.date), start: state.date, end: `${year + 2}-12-31` });
      addContract(state, { personId: state.playerId, teamId, job: 'staff', annualSalary: offer.salary, start: state.date, end: `${year + 2}-12-31` });
      state.board = createBoard(state, expectedPosition(state, teamId));
      state.jobOffers = null;
      delete state.press;
      delete state.pressPromise;
      state.negotiations = {};
      state.bids = [];
      for (const k of Object.keys(state.eventCooldowns)) delete state.eventCooldowns[k];
      // Süren hafta sonu eski takımın emirleriyle sürmesin.
      notify(ctx, 'career', 'msg.newJob.subject', 'msg.newJob.body', { team: next.name, target: state.board.targetPosition });
      return undefined;
    },
  },
};
