import { addDays, yearOf } from '../core/date';
import type { GameSystem, SystemContext } from '../core/engine';
import { chance, clamp, pick, range, round } from '../core/random';
import { SPONSOR_NAMES } from '../data/names';
import type { GameState } from '../model/game-state';
import type { Message } from '../model/message';
import { FACILITIES, FACILITY_MAX, type FacilityId, type Sponsor } from '../model/world';
import { postLedger } from './finance';
import { notify } from './notify';
import { raceDrivers, staffSkill } from './people';
import { teamPosition } from './standings';

export const SLOT_LIMIT: Record<Sponsor['slot'], number> = { title: 1, major: 2, minor: 3 };
const SLOT_SHARE: Record<Sponsor['slot'], number> = { title: 0.42, major: 0.175, minor: 0.077 };

/** Takımın pazarda bir yılda toplayabileceği toplam sponsor geliri. */
export function sponsorPotential(s: GameState, teamId: string): number {
  const t = s.teams[teamId]!;
  const stars = raceDrivers(s, teamId).reduce((n, x) => n + x.person.reputation, 0) / 2;
  const sales = 0.72 + staffSkill(s, teamId, 'commercialDirector') / 320 + t.facilities.marketing.level * 0.02;
  return (28 + 0.0179 * t.reputation ** 2 + stars * 0.22) * 1_000_000 * sales;
}

function makeOffer(ctx: SystemContext, slot: Sponsor['slot']): void {
  const { state } = ctx;
  const t = state.teams[state.playerTeamId]!;
  const used = new Set([...t.sponsors, ...t.sponsorOffers].map((x) => x.name));
  const names = SPONSOR_NAMES.filter((n) => !used.has(n));
  if (names.length === 0) return;
  const annual = round(sponsorPotential(state, t.id) * SLOT_SHARE[slot] * range(state.rng, 0.82, 1.15), 50_000);
  const prev = state.previousStandings.indexOf(t.id) + 1 || 12;
  const ambition = Math.round(range(state.rng, -2, 2));
  t.sponsorOffers.push({
    id: ctx.newId('s'), name: pick(state.rng, names), slot, annual: round(annual * (1 - ambition * 0.05), 50_000), targetPosition: clamp(prev + ambition, 1, 12), satisfaction: 65,
    end: `${yearOf(state.date) + 1 + Math.floor(range(state.rng, 0, 2.4))}-12-31`, signingBonus: round(annual * range(state.rng, 0, 0.12), 50_000), expires: addDays(state.date, 40), rounds: 2,
  });
}

export const upgradeCost = (level: number): number => Math.round(1.6 + level ** 1.55 * 0.95) * 1_000_000;
export const upgradeDays = (level: number): number => 50 + level * 14;

export const commerceSystem: GameSystem = {
  id: 'commerce',
  onDay(ctx) {
    const { state } = ctx;
    for (const t of Object.values(state.teams)) {
      for (const f of FACILITIES) {
        const x = t.facilities[f];
        if (x.upgradeDone !== state.date) continue;
        x.level++;
        delete x.upgradeDone;
        if (t.isPlayer) notify(ctx, 'team', 'msg.facility.subject', 'msg.facility.body', { facility: { key: `facility.${f}` }, level: x.level });
      }
      if (t.isPlayer) t.sponsorOffers = t.sponsorOffers.filter((o) => o.expires >= state.date);
    }
  },
  events: {
    'month:started': (_p, ctx) => {
      const { state } = ctx;
      const t = state.teams[state.playerTeamId]!;
      const nextYear = `${yearOf(state.date) + 1}-01-01`;
      const before = t.sponsorOffers.length;
      for (const slot of ['title', 'major', 'minor'] as const) {
        const held = t.sponsors.filter((x) => x.slot === slot && (state.date.slice(5, 7) < '09' || x.end >= nextYear)).length;
        const waiting = t.sponsorOffers.filter((o) => o.slot === slot).length;
        const free = SLOT_LIMIT[slot] - held;
        if (free > 0 && waiting < free + 1 && chance(state.rng, 0.35 + staffSkill(state, t.id, 'commercialDirector') / 200)) makeOffer(ctx, slot);
      }
      if (t.sponsorOffers.length > before) notify(ctx, 'finance', 'msg.sponsorOffer.subject', 'msg.sponsorOffer.body', { count: t.sponsorOffers.length - before });
      // Rakiplerin tesis yatırımı
      for (const r of Object.values(state.teams)) {
        if (r.isPlayer || !chance(state.rng, 0.12 * r.strategy.longTerm + 0.04)) continue;
        const f = [...FACILITIES].sort((a, b) => r.facilities[a].level - r.facilities[b].level)[0]!;
        const x = r.facilities[f];
        if (x.level >= FACILITY_MAX || x.upgradeDone || state.finances[r.id]!.cash < upgradeCost(x.level) * 4) continue;
        postLedger(ctx, r.id, 'facility', -upgradeCost(x.level));
        x.upgradeDone = addDays(state.date, upgradeDays(x.level));
      }
    },
    'race:finished': ({ year }, ctx) => {
      const { state } = ctx;
      const t = state.teams[state.playerTeamId]!;
      const pos = teamPosition(state, t.id, year);
      const pr = (staffSkill(state, t.id, 'communications') - 55) * 0.012;
      for (const sp of t.sponsors) sp.satisfaction = Math.round(clamp(sp.satisfaction + clamp((sp.targetPosition - pos) * 0.8, -4, 3) + 0.4 + pr, 0, 100) * 10) / 10;
      for (const sp of t.sponsors.filter((x) => x.satisfaction < 12)) {
        t.sponsors = t.sponsors.filter((x) => x !== sp);
        notify(ctx, 'finance', 'msg.sponsorLeft.subject', 'msg.sponsorLeft.body', { sponsor: sp.name });
      }
    },
  },
  commands: {
    'sponsor/answer': ({ id, answer }, ctx): Message | undefined => {
      const { state } = ctx;
      const t = state.teams[state.playerTeamId]!;
      const o = t.sponsorOffers.find((x) => x.id === id);
      if (!o) return { key: 'error.offerGone' };
      if (answer === 'reject') {
        t.sponsorOffers = t.sponsorOffers.filter((x) => x !== o);
        return undefined;
      }
      if (answer === 'push') {
        if (o.rounds <= 0) return { key: 'error.offerFinal' };
        o.rounds--;
        const skill = staffSkill(state, t.id, 'commercialDirector');
        if (chance(state.rng, 0.3 + skill / 220)) {
          o.annual = round(o.annual * range(state.rng, 1.05, 1.13), 50_000);
          o.rounds = Math.max(0, o.rounds);
          return undefined;
        }
        if (chance(state.rng, 0.45)) {
          t.sponsorOffers = t.sponsorOffers.filter((x) => x !== o);
          notify(ctx, 'finance', 'msg.sponsorWithdrew.subject', 'msg.sponsorWithdrew.body', { sponsor: o.name });
        } else o.rounds = 0;
        return undefined;
      }
      const active = t.sponsors.filter((x) => x.slot === o.slot && x.end >= state.date);
      if (active.length >= SLOT_LIMIT[o.slot]) {
        // Yalnızca bu yıl biten sponsorun yerine geçebilir.
        const ending = active.filter((x) => yearOf(x.end) === yearOf(state.date)).sort((a, b) => a.annual - b.annual)[0];
        if (!ending) return { key: 'error.sponsorSlot' };
        t.sponsors = t.sponsors.filter((x) => x !== ending);
      }
      const { expires: _e, rounds: _r, ...sponsor } = o;
      t.sponsors.push(sponsor);
      t.sponsorOffers = t.sponsorOffers.filter((x) => x !== o);
      postLedger(ctx, t.id, 'signing', o.signingBonus);
      return undefined;
    },
    'facility/upgrade': ({ facility }, ctx): Message | undefined => {
      const { state } = ctx;
      const x = state.teams[state.playerTeamId]!.facilities[facility as FacilityId];
      if (!x) return { key: 'error.project' };
      if (x.upgradeDone) return { key: 'error.upgrading' };
      if (x.level >= FACILITY_MAX) return { key: 'error.maxLevel' };
      const cost = upgradeCost(x.level);
      if (state.finances[state.playerTeamId]!.cash < cost) return { key: 'error.cash' };
      postLedger(ctx, state.playerTeamId, 'facility', -cost);
      x.upgradeDone = addDays(state.date, upgradeDays(x.level));
      return undefined;
    },
  },
};

/** Yıl dönümü: biten sponsorlar ayrılır ya da memnuniyetine göre kendiliğinden yeniler. */
export function renewSponsors(ctx: SystemContext, teamId: string): void {
  const { state } = ctx;
  const t = state.teams[teamId]!;
  const potential = sponsorPotential(state, teamId);
  for (const sp of [...t.sponsors]) {
    if (sp.end >= state.date) continue;
    const renews = teamId !== state.playerTeamId || sp.satisfaction >= 55;
    if (!renews) {
      t.sponsors = t.sponsors.filter((x) => x !== sp);
      notify(ctx, 'finance', 'msg.sponsorEnded.subject', 'msg.sponsorEnded.body', { sponsor: sp.name });
      continue;
    }
    const market = potential * SLOT_SHARE[sp.slot];
    sp.annual = round(sp.annual * 0.5 + market * 0.5 * (0.8 + sp.satisfaction / 300), 50_000);
    sp.end = `${yearOf(state.date) + 1}-12-31`;
    sp.satisfaction = clamp(sp.satisfaction, 55, 75);
  }
}
