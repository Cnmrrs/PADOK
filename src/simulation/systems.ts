import { addDays, dayOf, yearOf } from '../core/date';
import type { GameSystem } from '../core/engine';
import { applyRules } from '../data/custom-rules';
import { getSeasonPack } from '../data/seasons';
import { cleanRules } from '../model/rules';
import type { Message } from '../model/message';
import { cleanDesign } from '../model/design';
import { normalizeIdentity, validateIdentity } from '../model/team';
import { DRIVER_SKILLS } from '../model/world';
import { boardSystem } from './board';
import { commerceSystem } from './commerce';
import { developmentSystem } from './development';
import { eventSystem } from './events';
import { financeSystem } from './finance';
import { marketSystem } from './market';
import { notify } from './notify';
import { overall } from './people';
import { playerTeam } from './queries';
import { pressSystem } from './press';
import { scenarioSystem } from './scenario-system';
import { seasonSystem } from './season';
import { testingSystem } from './testing';
import { weekendSystem } from './weekend-system';

/** Takvimi yürütür: ay, sezon ve yarış hafta sonu sınırlarını duyurur. */
const calendarSystem: GameSystem = {
  id: 'calendar',
  onDay(ctx) {
    const { state } = ctx;
    const year = yearOf(state.date);
    if (!state.seasons[year]) {
      const pack = applyRules(getSeasonPack(year), state.customRules);
      state.seasons[year] = pack;
      ctx.emit('season:started', { year, approximated: pack.provenance === 'estimated' });
    }
    if (dayOf(state.date) === 1) ctx.emit('month:started', { date: state.date });
    for (const w of state.seasons[year]!.weekends) {
      if (w.start === state.date) ctx.emit('weekend:started', { year, weekendId: w.id });
      if (addDays(w.race, 1) === state.date) ctx.emit('weekend:ended', { year, weekendId: w.id });
    }
  },
};

const teamSystem: GameSystem = {
  id: 'team',
  commands: {
    'team/updateIdentity': (raw, ctx) => {
      const next = normalizeIdentity(raw);
      const firstError = Object.values(validateIdentity(next))[0];
      if (firstError) return { key: firstError };
      const team = playerTeam(ctx.state);
      const previousName = team.name;
      Object.assign(team, next);
      ctx.emit('team:identityChanged', { teamId: team.id, previousName });
      return undefined;
    },
    'team/updateDesign': (d, ctx): Message | undefined => {
      const design = cleanDesign(d);
      if (!design) return { key: 'error.design' };
      playerTeam(ctx.state).design = design;
      return undefined;
    },
    'sandbox/setRules': ({ rules }, ctx): Message | undefined => {
      const { state } = ctx;
      if (state.mode !== 'sandbox') return { key: 'error.sandboxOnly' };
      const clean = rules === null ? null : cleanRules(rules);
      if (rules !== null && !clean) return { key: 'error.rules' };
      if (clean) state.customRules = clean;
      else delete state.customRules;
      notify(ctx, 'career', 'msg.rulesNext.subject', 'msg.rulesNext.body', { year: String(yearOf(state.date) + 1) });
      return undefined;
    },
    'sandbox/editDriver': ({ personId, skills }, ctx): Message | undefined => {
      if (ctx.state.mode !== 'sandbox') return { key: 'error.sandboxOnly' };
      const p = ctx.state.people[personId];
      if (!p?.driver || !DRIVER_SKILLS.every((k) => Number.isFinite(skills[k]) && skills[k] >= 30 && skills[k] <= 99)) return { key: 'error.person' };
      p.driver = { ...skills };
      p.skill = overall(p);
      p.potential = Math.max(p.potential, p.skill);
      return undefined;
    },
    'sandbox/editCar': ({ teamId, level }, ctx): Message | undefined => {
      if (ctx.state.mode !== 'sandbox') return { key: 'error.sandboxOnly' };
      const t = ctx.state.teams[teamId];
      if (!t || !Number.isFinite(level) || level < 30 || level > 98) return { key: 'error.person' };
      const parts = Object.values(t.car.parts);
      const shift = level - parts.reduce((n, x) => n + x.performance, 0) / parts.length;
      for (const x of parts) x.performance = Math.round(Math.min(99, Math.max(20, x.performance + shift)) * 10) / 10;
      return undefined;
    },
  },
};
const inboxSystem: GameSystem = {
  id: 'inbox',
  events: {
    'season:started': ({ year, approximated }, ctx) =>
      notify(ctx, 'career', 'msg.season.subject', approximated ? 'msg.season.estimated' : 'msg.season.body', { year: String(year) }),
    'weekend:started': ({ year, weekendId }, ctx) => {
      const w = ctx.state.seasons[year]!.weekends.find((x) => x.id === weekendId)!;
      notify(ctx, 'race', 'msg.weekend.subject', w.sprint ? 'msg.weekend.sprint' : 'msg.weekend.body', { gp: { text: w.name }, circuit: w.circuit, race: { date: w.race } });
      ctx.stopAdvance();
    },
    'finance:posted': ({ teamId, category, amount, balanceAfter }, ctx) => {
      if (teamId !== ctx.state.playerTeamId || category !== 'owner-funding' || amount < 0) return;
      notify(ctx, 'finance', 'msg.funding.subject', 'msg.funding.body', { amount: { money: amount }, balance: { money: balanceAfter } });
    },
    'finance:overdrawn': ({ teamId, balance }, ctx) => {
      if (teamId !== ctx.state.playerTeamId) return;
      notify(ctx, 'finance', 'msg.overdrawn.subject', 'msg.overdrawn.body', { balance: { money: balance } });
      ctx.stopAdvance();
    },
    'team:identityChanged': ({ teamId, previousName }, ctx) => {
      const team = ctx.state.teams[teamId]!;
      if (team.name === previousName) return;
      notify(ctx, 'team', 'msg.renamed.subject', 'msg.renamed.body', { before: previousName, after: team.name });
    },
  },
  commands: {
    'inbox/markRead': (target, ctx) => {
      for (const item of ctx.state.inbox) {
        if ('all' in target || item.id === target.id) item.read = true;
      }
    },
  },
};

/** Sıra önemlidir: takvim önce çalışır; yıl dönümünde sezon kapanışı, kuruldan önce gelir. */
export const SYSTEMS: readonly GameSystem[] = [
  calendarSystem, inboxSystem, seasonSystem, boardSystem, testingSystem, weekendSystem, financeSystem, developmentSystem, commerceSystem, marketSystem, eventSystem, pressSystem, teamSystem,
  // En sonda: kovulma, iflas ve sonuçlar o gün için kesinleşmiş olmalı.
  scenarioSystem,
];
