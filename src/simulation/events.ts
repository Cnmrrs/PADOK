import { addDays, monthOf } from '../core/date';
import type { GameSystem, SystemContext } from '../core/engine';
import { chance, clamp, pick, range, round } from '../core/random';
import type { MsgKey } from '../i18n/keys';
import type { InboxItem } from '../model/game-state';
import type { Message } from '../model/message';
import type { Person, Trait } from '../model/world';
import { postLedger } from './finance';
import { acquisition, resolveBid, rivalSign, sign } from './market';
import { notify } from './notify';
import { answerInvite } from './press';
import { available, changeConfidence, changeMorale, changeRelation, contractOf, freeAgents, isRaceJob, marketSalary, overall, raceDrivers, relation, teamDrivers, teamStaff } from './people';

type Ctx = SystemContext;
const team = (ctx: Ctx) => ctx.state.teams[ctx.state.playerTeamId]!;
const board = (ctx: Ctx, by: number, only?: 'brand' | 'profit' | 'results'): void => {
  for (const m of ctx.state.board?.members ?? []) if (!only || m.priority === only) m.confidence = clamp(m.confidence + by, 0, 100);
};
const sponsors = (ctx: Ctx, by: number): void => team(ctx).sponsors.forEach((s) => (s.satisfaction = clamp(s.satisfaction + by, 0, 100)));
const fame = (ctx: Ctx, by: number): void => {
  team(ctx).reputation = Math.round(clamp(team(ctx).reputation + by, 5, 99) * 10) / 10;
};
const pay = (ctx: Ctx, m: number): void => postLedger(ctx, ctx.state.playerTeamId, m > 0 ? 'sponsor' : 'marketing', Math.round(m * 1_000_000));
const crew = (ctx: Ctx, by: number): void => teamStaff(ctx.state, ctx.state.playerTeamId).forEach((p) => p.isPlayer || changeMorale(p, by));

interface Template {
  id: 'tension' | 'unhappy' | 'family' | 'overwork' | 'sponsorDay' | 'school' | 'leak' | 'poach' | 'post' | 'charity' | 'juniorTest' | 'pitDrill' | 'simulator' | 'party';
  choices: string[];
  /** Uygunsa ilgili kişiyi, değilse null döner. */
  when(ctx: Ctx): { a?: Person; b?: Person } | null;
  apply(ctx: Ctx, choice: string, a: Person, b: Person): void;
}
const drivers = (ctx: Ctx): Person[] => raceDrivers(ctx.state, ctx.state.playerTeamId).map((x) => x.person);
const anyDriver = (ctx: Ctx): { a: Person } | null => {
  const list = drivers(ctx).filter((p) => available(p, ctx.state.date));
  return list.length ? { a: pick(ctx.state.rng, list) } : null;
};
const has = (p: Person, ...t: Trait[]): boolean => t.some((x) => p.traits.includes(x));

/** Her olayın bir nedeni ve her seçimin bir bedeli vardır. */
export const TEMPLATES: Template[] = [
  {
    id: 'tension', choices: ['mediate', 'back', 'ignore'],
    when: (c) => { const [a, b] = drivers(c); return a && b && relation(c.state, a.id, b.id) < -8 ? { a, b } : null; },
    apply: (c, x, a, b) => {
      if (x === 'mediate') { changeRelation(c.state, a.id, b.id, 16); changeMorale(a, -1); changeMorale(b, -1); }
      if (x === 'back') { changeMorale(a, 7); changeMorale(b, -10); changeRelation(c.state, a.id, b.id, -10); changeRelation(c.state, b.id, c.state.playerTeamId, -8); }
      if (x === 'ignore') changeRelation(c.state, a.id, b.id, -8);
    },
  },
  {
    id: 'unhappy', choices: ['promise', 'honest', 'bonus'],
    when: (c) => { const a = drivers(c).find((p) => p.morale < 48); return a ? { a } : null; },
    apply: (c, x, a) => {
      if (x === 'promise') { changeMorale(a, 9); changeRelation(c.state, a.id, c.state.playerTeamId, -3); }
      if (x === 'honest') { changeMorale(a, has(a, 'calm', 'loyal', 'teamPlayer') ? 7 : 1); changeRelation(c.state, a.id, c.state.playerTeamId, 5); }
      if (x === 'bonus') { postLedger(c, c.state.playerTeamId, 'bonus', -500_000); changeMorale(a, has(a, 'moneyMinded') ? 14 : 6); }
    },
  },
  {
    id: 'family', choices: ['leave', 'stay'], when: anyDriver,
    apply: (c, x, a) => {
      if (x === 'leave') { changeMorale(a, 9); a.fatigue = Math.max(0, a.fatigue - 15); changeRelation(c.state, a.id, c.state.playerTeamId, 6); pay(c, -0.1); }
      else { changeMorale(a, -8); changeRelation(c.state, a.id, c.state.playerTeamId, -5); }
    },
  },
  {
    id: 'overwork', choices: ['overtime', 'rest', 'ignore'], when: () => ({}),
    apply: (c, x) => {
      if (x === 'overtime') { pay(c, -0.6); crew(c, 4); }
      if (x === 'rest') { crew(c, 7); for (const p of team(c).projects) if (!p.result && p.end > c.state.date) p.end = addDays(p.end, 5); }
      if (x === 'ignore') crew(c, -6);
    },
  },
  {
    id: 'sponsorDay', choices: ['both', 'one', 'decline'], when: (c) => (team(c).sponsors.length ? anyDriver(c) : null),
    apply: (c, x, a) => {
      if (x === 'both') { sponsors(c, 6); pay(c, 0.4); drivers(c).forEach((p) => { p.fatigue = clamp(p.fatigue + 9, 0, 100); changeMorale(p, has(p, 'mediaSavvy') ? 2 : -2); }); }
      if (x === 'one') { sponsors(c, 2.5); a.fatigue = clamp(a.fatigue + 7, 0, 100); }
      if (x === 'decline') { sponsors(c, -5); drivers(c).forEach((p) => changeMorale(p, 2)); }
    },
  },
  {
    id: 'school', choices: ['open', 'decline'], when: () => ({}),
    apply: (c, x) => { if (x === 'open') { pay(c, -0.15); fame(c, 0.8); board(c, 3, 'brand'); } else board(c, -1, 'brand'); },
  },
  {
    id: 'leak', choices: ['investigate', 'quiet'], when: (c) => (team(c).projects.some((p) => !p.result) ? {} : null),
    apply: (c, x) => { if (x === 'investigate') { pay(c, -0.4); crew(c, -3); board(c, 2); } else { const r = pick(c.state.rng, Object.values(c.state.teams).filter((t) => !t.isPlayer)); r.car.parts.floor.performance = Math.min(99, Math.round((r.car.parts.floor.performance + 0.8) * 10) / 10); } },
  },
  {
    id: 'poach', choices: ['raise', 'persuade', 'let'],
    when: (c) => { const list = teamStaff(c.state, c.state.playerTeamId).filter((p) => !p.isPlayer && p.role !== 'principal' && p.skill > 68); return list.length ? { a: pick(c.state.rng, list) } : null; },
    apply: (c, x, a) => {
      const k = contractOf(c.state, a.id);
      if (!k) return;
      if (x === 'raise') { k.annualSalary = round(k.annualSalary * 1.25, 10_000); changeMorale(a, 8); return; }
      if (x === 'persuade' && a.loyalty + a.morale * 0.5 + (has(a, 'loyal') ? 25 : 0) > 78) { changeMorale(a, 2); return; }
      const to = pick(c.state.rng, Object.values(c.state.teams).filter((t) => !t.isPlayer));
      const fee = round(k.annualSalary * 0.8, 10_000);
      postLedger(c, c.state.playerTeamId, 'buyout', fee);
      postLedger(c, to.id, 'buyout', -fee);
      rivalSign(c, to.id, a, 'staff', true, 2);
      notify(c, 'market', 'msg.staffLeft.subject', 'msg.staffLeft.body', { name: a.name, team: to.name, fee: { money: fee } });
    },
  },
  {
    id: 'post', choices: ['defend', 'apologise', 'fine'], when: (c) => { const a = drivers(c).find((p) => has(p, 'aggressive', 'impatient', 'mediaSavvy')); return a ? { a } : null; },
    apply: (c, x, a) => {
      if (x === 'defend') { changeMorale(a, 6); sponsors(c, -3); board(c, -3, 'brand'); }
      if (x === 'apologise') { changeMorale(a, -2); sponsors(c, 1); }
      if (x === 'fine') { changeMorale(a, -8); changeRelation(c.state, a.id, c.state.playerTeamId, -6); board(c, 4, 'brand'); postLedger(c, c.state.playerTeamId, 'fine', 100_000); }
    },
  },
  {
    id: 'charity', choices: ['give', 'small', 'decline'], when: () => ({}),
    apply: (c, x) => { if (x === 'give') { pay(c, -1); fame(c, 1.4); board(c, 4, 'brand'); board(c, -2, 'profit'); } if (x === 'small') { pay(c, -0.2); fame(c, 0.4); } if (x === 'decline') fame(c, -0.4); },
  },
  {
    id: 'juniorTest', choices: ['fund', 'decline'],
    when: (c) => { const a = teamDrivers(c.state, c.state.playerTeamId).find((x) => x.contract.job === 'junior' || x.contract.job === 'development')?.person; return a ? { a } : null; },
    apply: (c, x, a) => { if (x === 'fund') { pay(c, -0.5); if (a.driver) { a.driver.pace = Math.min(95, a.driver.pace + 0.8); a.driver.consistency = Math.min(95, a.driver.consistency + 1); a.driver.feedback = Math.min(95, a.driver.feedback + 1); a.skill = overall(a); } changeMorale(a, 10); } else changeMorale(a, -5); },
  },
  {
    id: 'pitDrill', choices: ['drill', 'skip'], when: (c) => { const a = teamStaff(c.state, c.state.playerTeamId, 'pitChief')[0]; return a ? { a } : null; },
    apply: (c, x, a) => { if (x === 'drill') { pay(c, -0.25); a.skill = Math.min(98, a.skill + 1.5); changeMorale(a, -1); } else changeMorale(a, 1); },
  },
  {
    id: 'simulator', choices: ['extra', 'rest'], when: anyDriver,
    apply: (_c, x, a) => { if (x === 'extra') { a.fatigue = clamp(a.fatigue + 10, 0, 100); changeConfidence(a, 7); } else { a.fatigue = Math.max(0, a.fatigue - 8); changeMorale(a, 2); } },
  },
  {
    id: 'party', choices: ['warn', 'laugh'], when: (c) => { const a = drivers(c).find((p) => p.morale > 78); return a ? { a } : null; },
    apply: (c, x, a) => { if (x === 'warn') { changeMorale(a, -4); board(c, 1); } else { changeMorale(a, 3); a.fatigue = clamp(a.fatigue + 8, 0, 100); board(c, -2, 'brand'); } },
  },
];

/** 0.10 ve öncesinin tek soruluk basın iletileri; eski kayıtlarda bekleyen varsa cevaplanabilsin diye durur. */
function answerMedia(ctx: Ctx, data: Record<string, string>, choice: string): void {
  const { state } = ctx;
  const d = state.people[data.driver!];
  const pr = teamStaff(state, state.playerTeamId, 'communications')[0]?.skill ?? 40;
  const good = data.kind === 'win' || data.kind === 'podium' || data.kind === 'good';
  if (choice === 'humble') { board(ctx, 1.5); fame(ctx, 0.2 + pr / 400); crew(ctx, good ? 2 : 1); }
  if (choice === 'bold') { fame(ctx, good ? 0.9 : 0.2); sponsors(ctx, good ? 2 : -1); board(ctx, good ? 1 : -2.5); if (d) changeConfidence(d, 3); }
  if (choice === 'critical') {
    if (data.kind === 'rival') { changeRelation(state, state.playerTeamId, data.rival!, -12); fame(ctx, 0.5); } else if (good) { if (d) changeMorale(d, -3); board(ctx, 1, 'results'); } else { crew(ctx, -4); if (d) changeMorale(d, data.kind === 'dnf' ? 3 : -7); board(ctx, 2, 'results'); }
  }
}

function unavailable(ctx: Ctx, p: Person, teamId: string): void {
  const { state } = ctx;
  if (teamId !== state.playerTeamId) {
    if (p.driver && p.reputation > 55) notify(ctx, 'market', 'msg.rivalOut.subject', 'msg.rivalOut.body', { driver: p.name, team: state.teams[teamId]!.name, until: { date: p.unavailableUntil! } });
    return;
  }
  const job = contractOf(state, p.id)?.job;
  if (!job || !isRaceJob(job)) return;
  const spare = teamDrivers(state, teamId).find((x) => !isRaceJob(x.contract.job) && available(x.person, state.date))?.person;
  const free = freeAgents(state).filter((x) => x.driver && available(x, state.date) && acquisition(state, x, true).kind === 'free').sort((a, b) => overall(b) - overall(a))[0];
  notify(ctx, 'team', 'msg.driverOut.subject', p.unavailableReason === 'injury' ? 'msg.driverOut.injury' : 'msg.driverOut.illness', { driver: p.name, until: { date: p.unavailableUntil! } }, {
    kind: 'standin', data: { free: free?.id ?? '' }, expires: addDays(state.date, 10),
    choices: [
      ...(spare ? [{ id: 'reserve', label: { key: 'choice.standin.reserve' as const, params: { name: spare.name, skill: overall(spare) } } }] : []),
      ...(free ? [{ id: 'free', label: { key: 'choice.standin.free' as const, params: { name: free.name, skill: overall(free), salary: { money: marketSalary(free, state.date) } } } }] : []),
    ],
  });
  ctx.stopAdvance();
}

function choose(ctx: Ctx, item: InboxItem, choice: string): void {
  const e = item.event!;
  e.chosen = choice;
  item.read = true;
  const { state } = ctx;
  if (e.kind === 'bid') resolveBid(ctx, e.data.bid!, choice === 'match');
  else if (e.kind === 'media') answerMedia(ctx, e.data, choice);
  else if (e.kind === 'press') answerInvite(ctx, choice);
  else if (e.kind === 'standin') {
    const p = state.people[e.data.free!];
    if (choice === 'free' && p && !contractOf(state, p.id)) sign(ctx, p, state.playerTeamId, { salary: marketSalary(p, state.date), years: 1, signingBonus: 0, winBonus: 0, titleBonus: 0, releaseClause: null, job: 'reserve', startNow: true }, 0);
  } else {
    const t = TEMPLATES.find((x) => x.id === e.kind);
    const a = state.people[e.data.a ?? ''];
    const b = state.people[e.data.b ?? ''];
    if (t) t.apply(ctx, choice, a ?? state.people[state.playerId]!, b ?? state.people[state.playerId]!);
  }
}

export const eventSystem: GameSystem = {
  id: 'events',
  onDay(ctx) {
    const { state } = ctx;
    for (const i of state.inbox) {
      const e = i.event;
      // Süresi geçen karar, son (genelde en pasif) seçenekle kapanır. Teklifin süresini piyasa yürütür.
      if (e && !e.chosen && e.expires && e.expires < state.date) {
        if (e.kind === 'bid' || e.kind === 'standin' || e.kind === 'press') e.chosen = 'expired';
        else if (e.kind === 'media') { e.chosen = 'expired'; fame(ctx, -0.2); }
        else choose(ctx, i, e.choices.at(-1)!.id);
      }
    }
    for (const c of Object.values(state.contracts)) {
      if (!isRaceJob(c.job) || c.end < state.date || c.start > state.date) continue;
      const p = state.people[c.personId]!;
      if (p.unavailableUntil && p.unavailableUntil <= state.date) {
        delete p.unavailableUntil;
        delete p.unavailableReason;
        if (c.teamId === state.playerTeamId) notify(ctx, 'team', 'msg.driverBack.subject', 'msg.driverBack.body', { driver: p.name });
      }
      const care = c.teamId === state.playerTeamId ? 1.35 - (teamStaff(state, c.teamId, 'doctor')[0]?.skill ?? 35) / 130 - team(ctx).facilities.fitnessCentre.level * 0.03 : 0.75;
      if (!p.unavailableUntil && chance(state.rng, (0.0007 + p.fatigue * 0.00004) * care)) {
        p.unavailableUntil = addDays(state.date, Math.round(range(state.rng, 3, 11)));
        p.unavailableReason = p.fatigue > 60 ? 'exhaustion' : 'illness';
        ctx.emit('driver:unavailable', { personId: p.id, teamId: c.teamId });
      }
    }
    if (state.weekend && state.weekend.stage !== 'done') return;
    if (!chance(state.rng, 1 / 17)) return;
    const fresh = TEMPLATES.filter((t) => !state.eventCooldowns[`event:${t.id}`]);
    if (fresh.length === 0) return;
    const t = pick(state.rng, fresh);
    const people = t.when(ctx);
    if (!people) return;
    state.eventCooldowns[`event:${t.id}`] = addDays(state.date, 150);
    notify(ctx, 'team', `event.${t.id}.subject`, `event.${t.id}.body`, { a: people.a?.name ?? '', b: people.b?.name ?? '' }, {
      kind: t.id, data: { ...(people.a ? { a: people.a.id } : {}), ...(people.b ? { b: people.b.id } : {}) }, expires: addDays(state.date, 9),
      choices: t.choices.map((id) => ({ id, label: { key: `event.${t.id}.${id}` as MsgKey, params: { a: people.a?.name ?? '', b: people.b?.name ?? '' } } })),
    });
  },
  events: {
    'driver:unavailable': ({ personId, teamId }, ctx) => unavailable(ctx, ctx.state.people[personId]!, teamId),
    'month:started': ({ date }, ctx) => {
      for (const [k, d] of Object.entries(ctx.state.eventCooldowns)) if (k.startsWith('event:') && d < date) delete ctx.state.eventCooldowns[k];
      if (monthOf(date) % 3 === 0) for (const p of drivers(ctx)) p.fitness = clamp(p.fitness + (team(ctx).facilities.fitnessCentre.level - 4) * 0.4, 50, 99);
    },
  },
  commands: {
    'inbox/choose': ({ id, choice }, ctx): Message | undefined => {
      const item = ctx.state.inbox.find((i) => i.id === id);
      if (!item?.event || item.event.chosen || !item.event.choices.some((c) => c.id === choice)) return { key: 'error.offerGone' };
      if (item.event.expires && item.event.expires < ctx.state.date) return { key: 'error.offerGone' };
      choose(ctx, item, choice);
      return undefined;
    },
  },
};
