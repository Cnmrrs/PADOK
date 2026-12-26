import { addDays, monthOf, yearOf } from '../core/date';
import type { GameSystem, SystemContext } from '../core/engine';
import { chance, clamp, gauss, pick, range, round } from '../core/random';
import type { GameState } from '../model/game-state';
import type { Message } from '../model/message';
import { DRIVER_JOBS, STAFF_SLOTS, type Contract, type Negotiation, type OfferTerms, type Person, type StaffRole, type Trait } from '../model/world';
import { averageRating, teamRating } from '../race/performance';
import { postLedger } from './finance';
import { notify } from './notify';
import { addContract, ageOn, changeMorale, changeRelation, contractOf, createStaff, futureContractOf, isRaceJob, isStaffRole, marketSalary, marketValue, overall, raceDrivers, relation, teamStaff } from './people';

/** 0 = alanın en zayıfı, 1 = en güçlüsü; araç ve itibar birlikte. */
export function teamStrength(s: GameState, teamId: string): number {
  const all = Object.keys(s.teams).map((id) => averageRating(teamRating(s, id)));
  const min = Math.min(...all);
  const max = Math.max(...all);
  const car = (averageRating(teamRating(s, teamId)) - min) / Math.max(1, max - min);
  return car * 0.6 + (s.teams[teamId]!.reputation / 100) * 0.4;
}
/** Kişinin takıma bakışı: -40 … +40. Güçlü pilot zayıf takıma soğuk bakar. */
export function appeal(s: GameState, p: Person, teamId: string): number {
  const own = p.driver ? clamp((overall(p) - 72) / 22, 0, 1) : clamp((p.skill - 50) / 45, 0, 1) * 0.8;
  const gap = teamStrength(s, teamId) - own * 0.92;
  return clamp(gap * 42 * (gap < 0 ? 0.6 + p.ambition / 160 : 1) + relation(s, p.id, teamId) * 0.12, -40, 40);
}

export interface Acquisition { kind: 'own' | 'free' | 'expiring' | 'buyout'; cost: number; fromTeam?: string }
export function acquisition(s: GameState, p: Person, startNow: boolean): Acquisition {
  const c = contractOf(s, p.id);
  if (!c) return { kind: 'free', cost: 0 };
  if (c.teamId === s.playerTeamId) return { kind: 'own', cost: 0 };
  if (!startNow && yearOf(c.end) === yearOf(s.date)) return { kind: 'expiring', cost: 0, fromTeam: c.teamId };
  const years = Math.max(0.3, (Date.parse(c.end) - Date.parse(s.date)) / 31_557_600_000);
  const cost = c.releaseClause ?? round(marketValue(p, s.date) * (1.1 + years * 0.35) * (isRaceJob(c.job) && startNow ? 1.6 : 1), 50_000);
  return { kind: 'buyout', cost, fromTeam: c.teamId };
}

export function openingAsk(s: GameState, p: Person, teamId: string, job: OfferTerms['job']): OfferTerms {
  const a = appeal(s, p, teamId);
  const current = contractOf(s, p.id);
  const roleCut = job === 'reserve' ? 0.35 : job === 'development' ? 0.25 : job === 'junior' ? 0.18 : 1;
  const base = marketSalary(p, s.date) * (1.12 - a * 0.008) * (p.traits.includes('moneyMinded') ? 1.12 : 1) * roleCut;
  const salary = round(Math.max(job === 'junior' ? 60_000 : 90_000, base, current?.teamId === teamId && current.job === job ? current.annualSalary * 0.85 : 0), 10_000);
  const race = isRaceJob(job);
  return {
    salary, years: preferredYears(p, s.date), signingBonus: round(salary * (race ? 0.1 : 0), 10_000), winBonus: race ? round(salary * 0.015, 10_000) : 0,
    titleBonus: race ? round(salary * 0.1, 10_000) : 0, releaseClause: p.driver && p.ambition > 75 && race ? round(marketValue(p, s.date) * 1.5, 100_000) : null, job, startNow: !current || current.teamId === teamId,
  };
}
const preferredYears = (p: Person, date: string): number => {
  const age = ageOn(p, date);
  return p.driver ? (age > 36 ? 1 : age < 23 ? 3 : 2) : 3;
};

/** 0 ve üstü: kabul. Oyuncuya sayı olarak değil, kişinin sözleriyle yansır. */
export function offerScore(s: GameState, p: Person, teamId: string, o: OfferTerms, mood = 0): number {
  const ask = openingAsk(s, p, teamId, o.job);
  const extras = (o.signingBonus * 0.5) / o.years + o.winBonus * 3 + o.titleBonus * 0.4;
  const askExtras = (ask.signingBonus * 0.5) / ask.years + ask.winBonus * 3 + ask.titleBonus * 0.4;
  const pay = 58 * Math.log((Math.max(1, o.salary) + extras) / (ask.salary + askExtras));
  let score = 5 + clamp(pay, -80, 24) + appeal(s, p, teamId) * 0.35 + mood + (p.morale - 65) * (contractOf(s, p.id)?.teamId === teamId ? 0.2 : -0.05);
  score -= Math.abs(o.years - ask.years) * 3.5;
  if (p.driver) {
    const o_ = overall(p);
    if (o.job === 'lead') score += 6 + p.ambition * 0.04;
    if (o.job === 'second') score -= o_ > 84 ? 6 + p.ambition * 0.07 : 1;
    if (o.job === 'reserve') score -= clamp((o_ - 78) * 6, 0, 60);
    if (o.job === 'development') score -= clamp((o_ - 75) * 7, 0, 70);
    if (o.job === 'junior') score -= ageOn(p, s.date) > 21 ? 60 : clamp((o_ - 70) * 7, 0, 60);
    if (ask.releaseClause !== null && o.releaseClause === null) score -= 4;
  }
  const c = contractOf(s, p.id);
  if (c && c.teamId !== teamId) score -= p.loyalty * 0.07;
  if (c?.teamId === teamId) score += p.loyalty * 0.05;
  return score;
}

export const TALK_INTENTS = ['project', 'praise', 'loyalty', 'budget', 'pressure', 'respect', 'role'] as const;
export type TalkIntent = (typeof TALK_INTENTS)[number];
const WORDS: Record<TalkIntent, RegExp> = {
  pressure: /son teklif|son şans|hemen karar|yoksa|başka aday|ya da|final offer|take it or|last chance|otherwise|other candidate/i,
  budget: /bütçe|para yok|maaş|param[ıi]z|sınır|indir|budget|money|afford|salary|limit|lower/i,
  role: /lider|birinci pilot|bir numara|öncelik|ilk pilot|number one|lead driver|priority|first driver/i,
  project: /proje|gelecek|araç|araba|gelişt|şampiyon|kazan|hedef|project|future|car|champion|win|develop/i,
  loyalty: /aile|birlikte|sadak|yıllar|yuva|bağl|family|together|loyal|home|years/i,
  praise: /harika|yetenek|hayran|en iyi|mükemmel|inan[ıi]yor|great|talent|admire|best|believe|amazing/i,
  respect: /saygı|anlıyor|dinle|haklı|teşekkür|lütfen|respect|understand|listen|thank|please/i,
};
/** Serbest metinden niyet çıkarır; anlaşılmazsa null döner, uydurmaz. */
export const readIntent = (text: string): TalkIntent | null => (Object.keys(WORDS) as TalkIntent[]).find((k) => WORDS[k].test(text)) ?? null;

export function intentEffect(s: GameState, p: Person, teamId: string, intent: TalkIntent): number {
  const has = (t: Trait) => p.traits.includes(t);
  switch (intent) {
    case 'project': return teamStrength(s, teamId) > 0.45 ? (has('ambitious') ? 6 : 4) : has('ambitious') ? -2 : 2;
    case 'praise': return has('mediaSavvy') ? 5 : has('calm') ? 2 : 3;
    case 'loyalty': return has('loyal') || has('teamPlayer') ? 6 : has('moneyMinded') ? -3 : 2;
    case 'budget': return has('moneyMinded') ? -5 : has('teamPlayer') ? 4 : 1;
    case 'pressure': return has('impatient') || has('aggressive') ? -9 : chance(s.rng, 0.4) ? 6 : -6;
    case 'respect': return has('diplomatic') || has('calm') ? 5 : 3;
    case 'role': return p.driver ? (has('ambitious') || has('aggressive') ? 6 : 2) : 0;
  }
}

const say = (n: Negotiation, who: 'me' | 'them', text: Message | string): void => {
  n.lines.push({ who, text });
  if (n.lines.length > 60) n.lines.splice(0, n.lines.length - 60);
};
const mine = (s: GameState, id: string): Negotiation | undefined => {
  const n = s.negotiations[id];
  return n?.status === 'open' ? n : undefined;
};
const walkAway = (ctx: SystemContext, n: Negotiation): void => {
  n.status = 'failed';
  n.updated = ctx.state.date;
  changeRelation(ctx.state, n.personId, ctx.state.playerTeamId, -8);
  say(n, 'them', { key: 'talk.leave' });
};
/** Sonuçsuz görüşmeden sonra 45 gün masaya dönmez. */
export const talkBlockedUntil = (s: GameState, personId: string): string | null => {
  const last = Object.values(s.negotiations).filter((n) => n.personId === personId && n.status === 'failed').map((n) => addDays(n.updated, 45)).sort().at(-1);
  return last && last > s.date ? last : null;
};

/** İmza: eski sözleşmeyi kapatır, bedelleri öder, yenisini yazar. */
export function sign(ctx: SystemContext, p: Person, teamId: string, o: OfferTerms, buyout: number): Contract {
  const { state } = ctx;
  const old = contractOf(state, p.id);
  const start = o.startNow ? state.date : `${yearOf(state.date) + 1}-01-01`;
  if (old && (o.startNow || buyout > 0)) {
    if (o.startNow) {
      if (old.start === state.date) delete state.contracts[old.id];
      else old.end = addDays(state.date, -1);
    } else old.end = `${yearOf(state.date)}-12-31`;
  }
  const ahead = futureContractOf(state, p.id);
  if (ahead && ahead.teamId === teamId) delete state.contracts[ahead.id];
  const c = addContract(state, {
    personId: p.id, teamId, job: o.job, annualSalary: o.salary, winBonus: o.winBonus, titleBonus: o.titleBonus, releaseClause: o.releaseClause,
    start, end: `${yearOf(start) + o.years - 1}-12-31`,
  });
  if (o.signingBonus > 0) postLedger(ctx, teamId, 'signing', -o.signingBonus);
  if (buyout > 0) {
    postLedger(ctx, teamId, 'buyout', -buyout);
    if (old && old.teamId !== teamId) {
      postLedger(ctx, old.teamId, 'buyout', buyout);
      changeRelation(state, old.teamId, teamId, -10);
    }
  }
  state.bids = state.bids.filter((b) => b.personId !== p.id);
  p.unavailableUntil && p.unavailableUntil < state.date && delete p.unavailableUntil;
  ctx.emit('contract:signed', { contractId: c.id });
  return c;
}

const seats = (s: GameState, date: string, except: string): number => raceDrivers(s, s.playerTeamId, date).filter((x) => x.person.id !== except).length;

function checkOffer(s: GameState, n: Negotiation, o: OfferTerms): Message | null {
  const p = s.people[n.personId]!;
  const money = [o.salary, o.signingBonus, o.winBonus, o.titleBonus, o.releaseClause ?? 0];
  if (!money.every((x) => Number.isSafeInteger(x) && x >= 0 && x <= 500_000_000) || o.salary < 10_000) return { key: 'error.money' };
  if (!Number.isInteger(o.years) || o.years < 1 || o.years > 5) return { key: 'error.years' };
  if (p.driver ? !(DRIVER_JOBS as readonly string[]).includes(o.job) : o.job !== 'staff') return { key: 'error.job' };
  const start = o.startNow ? s.date : `${yearOf(s.date) + 1}-01-01`;
  if (p.driver && isRaceJob(o.job) && seats(s, start, p.id) >= 2) return { key: 'error.seatsFull' };
  if (!p.driver && p.role !== 'principal' && isStaffRole(p.role) && teamStaff(s, s.playerTeamId, p.role).filter((x) => x.id !== p.id && (o.startNow || (contractOf(s, x.id)?.end ?? '') > start)).length >= STAFF_SLOTS[p.role]) return { key: 'error.staffFull' };
  const future = futureContractOf(s, p.id);
  if (future && future.teamId !== s.playerTeamId) return { key: 'error.signedElsewhere' };
  const a = acquisition(s, p, o.startNow);
  if (s.finances[s.playerTeamId]!.cash < a.cost + o.signingBonus) return { key: 'error.cash' };
  return null;
}

/** Sözleşme bitmeden ayrılmanın tazminatı: kalan maaşın yarısı, en fazla bir yıllık maaş. */
export const severance = (s: GameState, c: Contract): number =>
  round(Math.min(c.annualSalary, ((c.annualSalary * Math.max(0, Date.parse(c.end) - Date.parse(s.date))) / 31_557_600_000) * 0.5), 10_000);

function rivalWants(s: GameState, teamId: string, p: Person): number {
  const t = s.teams[teamId]!;
  return overall(p) + t.strategy.youth * clamp(p.potential - overall(p), 0, 15) * 0.4 - (ageOn(p, s.date) > 37 ? 4 : 0) + relation(s, teamId, p.id) * 0.03;
}
export function rivalSign(ctx: SystemContext, teamId: string, p: Person, job: Contract['job'], startNow: boolean, years = 2, salary?: number): void {
  const { state } = ctx;
  const pay = salary ?? round(marketSalary(p, state.date) * (1.05 - appeal(state, p, teamId) * 0.005) * (job === 'reserve' ? 0.4 : 1), 10_000);
  sign(ctx, p, teamId, { salary: pay, years, signingBonus: 0, winBonus: round(pay * 0.015, 10_000), titleBonus: round(pay * 0.1, 10_000), releaseClause: null, job, startNow }, 0);
}

/** Rakiplerin gelecek yıl kadrosu. final=true ise (1 Ocak) boş koltuk bırakılmaz. */
export function rivalSeats(ctx: SystemContext, final: boolean): void {
  const { state } = ctx;
  const nextStart = final ? state.date : `${yearOf(state.date) + 1}-01-01`;
  const order = [...Object.keys(state.teams)].sort((a, b) => teamStrength(state, b) - teamStrength(state, a));
  for (const teamId of order) {
    if (teamId === state.playerTeamId) continue;
    const rich = state.finances[teamId]!.cash > 10_000_000;
    for (let guard = 0; guard < 3; guard++) {
      if (raceDrivers(state, teamId, nextStart).length >= 2 || (!final && !chance(state.rng, 0.45))) break;
      const own = new Set(raceDrivers(state, teamId).map((x) => x.person.id));
      const pool = Object.values(state.people).filter((p) => {
        if (!p.driver || p.retired || futureContractOf(state, p.id)) return false;
        const c = contractOf(state, p.id, nextStart);
        if (c && isRaceJob(c.job)) return false;
        if (c && c.teamId !== teamId) return false;
        const now = contractOf(state, p.id);
        if (now?.teamId === state.playerTeamId) return false; // oyuncunun pilotuna teklif ayrı bir olaydır
        return appeal(state, p, teamId) > -20 || own.has(p.id) || final;
      });
      const best = pool
        .map((p) => ({ p, v: rivalWants(state, teamId, p) + (own.has(p.id) ? 2.2 - state.teams[teamId]!.strategy.impatience * 2 : 0) + gauss(state.rng) * 1.4 + appeal(state, p, teamId) * 0.03 - (rich ? 0 : marketSalary(p, state.date) / 4_000_000) }))
        .sort((a, b) => b.v - a.v)[0]?.p;
      if (!best) break;
      const was = contractOf(state, best.id)?.teamId;
      const reserve = contractOf(state, best.id, nextStart);
      if (reserve && final) reserve.end = addDays(state.date, -1);
      const age = ageOn(best, state.date);
      rivalSign(ctx, teamId, best, 'equal', final, age > 36 ? 1 : 1 + Math.floor(range(state.rng, 0.5, 3)));
      if (was !== teamId) {
        notify(ctx, 'market', 'msg.rivalSigned.subject', 'msg.rivalSigned.body', { driver: best.name, team: state.teams[teamId]!.name });
      }
    }
    if (final && !Object.values(state.contracts).some((c) => c.teamId === teamId && c.job === 'reserve' && c.end >= state.date && c.start <= state.date)) {
      const spare = Object.values(state.people).filter((p) => p.driver && !p.retired && !contractOf(state, p.id) && !futureContractOf(state, p.id) && overall(p) < 82).sort((a, b) => rivalWants(state, teamId, b) - rivalWants(state, teamId, a))[0];
      if (spare) rivalSign(ctx, teamId, spare, 'reserve', true, 1);
    }
  }
}

/** Oyuncunun sözleşmesi biten pilotlarına rakip teklifleri. */
function rivalBids(ctx: SystemContext): void {
  const { state } = ctx;
  const next = `${yearOf(state.date) + 1}-01-01`;
  for (const { person: p, contract: c } of raceDrivers(state, state.playerTeamId)) {
    if (contractOf(state, p.id, next) || futureContractOf(state, p.id) || state.bids.some((b) => b.personId === p.id)) continue;
    const suitors = Object.values(state.teams).filter((t) => !t.isPlayer && raceDrivers(state, t.id, next).length < 2 && appeal(state, p, t.id) > -8 && rivalWants(state, t.id, p) > 79);
    if (suitors.length === 0 || !chance(state.rng, 0.4)) continue;
    const team = pick(state.rng, suitors);
    const salary = round(Math.max(c.annualSalary, marketSalary(p, state.date)) * range(state.rng, 1, 1.25), 50_000);
    const bid = { id: ctx.newId('b'), personId: p.id, teamId: team.id, salary, years: 2, expires: addDays(state.date, 25) };
    state.bids.push(bid);
    notify(ctx, 'market', 'msg.bid.subject', 'msg.bid.body', { driver: p.name, team: team.name, salary: { money: salary }, expires: { date: bid.expires } }, {
      kind: 'bid', data: { bid: bid.id, person: p.id }, expires: bid.expires,
      choices: [{ id: 'match', label: { key: 'choice.bid.match', params: { salary: { money: salary } } } }, { id: 'let', label: { key: 'choice.bid.let' } }],
    });
  }
}
export function resolveBid(ctx: SystemContext, bidId: string, keep: boolean): void {
  const { state } = ctx;
  const bid = state.bids.find((b) => b.id === bidId);
  if (!bid) return;
  state.bids = state.bids.filter((b) => b !== bid);
  const p = state.people[bid.personId]!;
  const team = state.teams[bid.teamId]!;
  if (futureContractOf(state, p.id) || contractOf(state, p.id, `${yearOf(state.date) + 1}-01-01`)) return;
  const now = contractOf(state, p.id);
  const likes = appeal(state, p, state.playerTeamId) - appeal(state, p, bid.teamId) + p.loyalty * 0.2 + (p.morale - 65) * 0.4;
  if (keep && now && likes > -14) {
    sign(ctx, p, state.playerTeamId, { salary: bid.salary, years: bid.years, signingBonus: 0, winBonus: now.winBonus, titleBonus: now.titleBonus, releaseClause: now.releaseClause, job: now.job, startNow: false }, 0);
    changeMorale(p, 6);
    notify(ctx, 'market', 'msg.bidKept.subject', 'msg.bidKept.body', { driver: p.name });
    return;
  }
  if (raceDrivers(state, bid.teamId, `${yearOf(state.date) + 1}-01-01`).length >= 2) return;
  rivalSign(ctx, bid.teamId, p, 'equal', false, bid.years, bid.salary);
  notify(ctx, 'market', 'msg.bidLost.subject', keep ? 'msg.bidLost.refused' : 'msg.bidLost.body', { driver: p.name, team: team.name });
}

export const marketSystem: GameSystem = {
  id: 'market',
  onDay(ctx) {
    for (const b of [...ctx.state.bids]) if (b.expires < ctx.state.date) resolveBid(ctx, b.id, false);
  },
  events: {
    'month:started': ({ date }, ctx) => {
      const m = monthOf(date);
      if (m >= 6 && m <= 12) rivalSeats(ctx, false);
      if (m >= 6 && m <= 11) rivalBids(ctx);
      if (m === 5 || m === 9 || m === 12) {
        const ending = Object.values(ctx.state.contracts).filter((c) => c.teamId === ctx.state.playerTeamId && c.personId !== ctx.state.playerId && c.end === `${yearOf(date)}-12-31` && !futureContractOf(ctx.state, c.personId));
        if (ending.length > 0) notify(ctx, 'market', 'msg.expiring.subject', 'msg.expiring.body', { count: ending.length, names: ending.slice(0, 6).map((c) => ctx.state.people[c.personId]!.name).join(', ') });
      }
      for (const [id, n] of Object.entries(ctx.state.negotiations)) if (addDays(n.updated, 200) < date) delete ctx.state.negotiations[id];
    },
  },
  commands: {
    'talk/open': ({ personId, job }, ctx): Message | undefined => {
      const { state } = ctx;
      const p = state.people[personId];
      if (!p || p.isPlayer || p.retired || p.role === 'owner') return { key: 'error.person' };
      if (p.role === 'principal' && state.mode === 'principal') return { key: 'error.person' };
      if (talkBlockedUntil(state, personId)) return { key: 'error.talkBlocked', params: { date: { date: talkBlockedUntil(state, personId)! } } };
      if (Object.values(state.negotiations).some((n) => n.personId === personId && n.status === 'open')) return undefined;
      const future = futureContractOf(state, personId);
      if (future && future.teamId !== state.playerTeamId) return { key: 'error.signedElsewhere' };
      const ask = openingAsk(state, p, state.playerTeamId, p.driver ? (job ?? 'equal') : 'staff');
      const n: Negotiation = {
        id: ctx.newId('g'), personId, patience: p.traits.includes('impatient') ? 3 : p.traits.includes('diplomatic') ? 6 : 4, mood: 0, usedIntents: [], ask,
        lines: [], status: 'open', buyout: 0, updated: state.date, ...(isStaffRole(p.role) ? { staffRole: p.role as StaffRole } : {}),
      };
      const a = appeal(state, p, state.playerTeamId);
      say(n, 'them', { key: a > 8 ? 'talk.helloWarm' : a > -12 ? 'talk.helloNeutral' : 'talk.helloCold', params: { name: p.name } });
      say(n, 'them', { key: 'talk.ask', params: { salary: { money: ask.salary }, years: ask.years } });
      state.negotiations[n.id] = n;
      return undefined;
    },
    'talk/say': ({ id, text, intent: given }, ctx): Message | undefined => {
      const { state } = ctx;
      const n = mine(state, id);
      if (!n) return { key: 'error.talkClosed' };
      const p = state.people[n.personId]!;
      const clean = (text ?? '').trim().slice(0, 240);
      const intent = given ?? readIntent(clean);
      say(n, 'me', clean || { key: `talk.me.${intent ?? 'respect'}` });
      n.updated = state.date;
      if (!intent) {
        say(n, 'them', { key: 'talk.unclear' });
        return undefined;
      }
      if (n.usedIntents.includes(intent)) {
        n.mood = clamp(n.mood - 1.5, -20, 20);
        say(n, 'them', { key: 'talk.repeat' });
        return undefined;
      }
      n.usedIntents.push(intent);
      const effect = intentEffect(state, p, state.playerTeamId, intent);
      n.mood = clamp(n.mood + effect, -20, 20);
      say(n, 'them', { key: effect >= 4 ? 'talk.react.good' : effect > 0 ? 'talk.react.ok' : 'talk.react.bad' });
      if (n.mood <= -15) walkAway(ctx, n);
      return undefined;
    },
    'talk/offer': ({ id, terms }, ctx): Message | undefined => {
      const { state } = ctx;
      const n = mine(state, id);
      if (!n) return { key: 'error.talkClosed' };
      const problem = checkOffer(state, n, terms);
      if (problem) return problem;
      const p = state.people[n.personId]!;
      const score = offerScore(state, p, state.playerTeamId, terms, n.mood);
      n.updated = state.date;
      say(n, 'me', { key: 'talk.me.offer', params: { salary: { money: terms.salary }, years: terms.years, job: { key: `job.${terms.job}` } } });
      if (score >= 0) {
        const a = acquisition(state, p, terms.startNow);
        n.status = 'agreed';
        n.buyout = a.cost;
        sign(ctx, p, state.playerTeamId, terms, a.cost);
        changeMorale(p, 5);
        changeRelation(state, p.id, state.playerTeamId, 6);
        say(n, 'them', { key: 'talk.accept' });
        notify(ctx, 'market', 'msg.signed.subject', terms.startNow ? 'msg.signed.now' : 'msg.signed.next', { name: p.name, salary: { money: terms.salary }, years: terms.years });
        return undefined;
      }
      n.patience--;
      if (n.patience <= 0 || score < -65) {
        walkAway(ctx, n);
        return undefined;
      }
      // Karşı teklif: isteği, konuşmanın gidişatına göre biraz yaklaşır.
      n.ask = { ...openingAsk(state, p, state.playerTeamId, terms.job), startNow: terms.startNow };
      const give = clamp(1 - n.mood * 0.006 - (4 - n.patience) * 0.015, 0.8, 1.1);
      n.ask.salary = round(Math.max(n.ask.salary * give, terms.salary * 1.02), 10_000);
      const why = terms.salary < n.ask.salary * 0.9 ? 'salary' : terms.job === 'second' || terms.job === 'reserve' || terms.job === 'development' ? 'job' : appeal(state, p, state.playerTeamId) < -10 ? 'team' : Math.abs(terms.years - n.ask.years) > 1 ? 'years' : 'salary';
      say(n, 'them', { key: `talk.counter.${why}`, params: { salary: { money: n.ask.salary }, years: n.ask.years } });
      return undefined;
    },
    'talk/leave': ({ id }, ctx): Message | undefined => {
      const n = mine(ctx.state, id);
      if (!n) return { key: 'error.talkClosed' };
      delete ctx.state.negotiations[id];
      return undefined;
    },
    'contract/terminate': ({ personId }, ctx): Message | undefined => {
      const { state } = ctx;
      const c = contractOf(state, personId);
      if (!c || c.teamId !== state.playerTeamId || personId === state.playerId) return { key: 'error.person' };
      const cost = severance(state, c);
      const p = state.people[personId]!;
      postLedger(ctx, state.playerTeamId, 'severance', -cost);
      if (c.start === state.date) delete state.contracts[c.id];
      else c.end = addDays(state.date, -1);
      changeRelation(state, personId, state.playerTeamId, -35);
      changeMorale(p, -20);
      for (const x of teamStaff(state, state.playerTeamId)) if (!x.isPlayer) changeMorale(x, -1.5);
      notify(ctx, 'team', 'msg.fired.subject', 'msg.fired.body', { name: p.name, cost: { money: cost } });
      return undefined;
    },
    'contract/job': ({ personId, job }, ctx): Message | undefined => {
      const { state } = ctx;
      const c = contractOf(state, personId);
      const p = state.people[personId];
      if (!c || !p?.driver || c.teamId !== state.playerTeamId || !(DRIVER_JOBS as readonly string[]).includes(job)) return { key: 'error.job' };
      if (c.job === job) return undefined;
      if (isRaceJob(job) && !isRaceJob(c.job) && seats(state, state.date, personId) >= 2) return { key: 'error.seatsFull' };
      if (state.weekend && state.weekend.stage !== 'done' && isRaceJob(job) !== isRaceJob(c.job)) return { key: 'error.weekendRunning' };
      const value = { lead: 5, equal: 4, second: 3, reserve: 1, development: 1, junior: 0 };
      const change = value[job] - value[c.job as keyof typeof value];
      c.job = job;
      changeMorale(p, change * (change < 0 ? 6 : 4));
      if (change < 0) changeRelation(state, personId, state.playerTeamId, change * 6);
      const mate = raceDrivers(state, state.playerTeamId).find((x) => x.person.id !== personId);
      if (mate && job === 'lead') {
        if (mate.contract.job === 'lead') mate.contract.job = 'equal';
        changeMorale(mate.person, -5);
        changeRelation(state, personId, mate.person.id, -6);
      }
      return undefined;
    },
    'contract/bonus': ({ personId, amount }, ctx): Message | undefined => {
      const { state } = ctx;
      const c = contractOf(state, personId);
      if (!c || c.teamId !== state.playerTeamId || personId === state.playerId) return { key: 'error.person' };
      if (!Number.isSafeInteger(amount) || amount < 10_000) return { key: 'error.money' };
      if (state.finances[state.playerTeamId]!.cash < amount) return { key: 'error.cash' };
      const wait = state.eventCooldowns[`bonus:${personId}`];
      if (wait && wait > state.date) return { key: 'error.bonusCooldown', params: { date: { date: wait } } };
      state.eventCooldowns[`bonus:${personId}`] = addDays(state.date, 60);
      postLedger(ctx, state.playerTeamId, 'bonus', -amount);
      changeMorale(state.people[personId]!, clamp((amount / Math.max(100_000, c.annualSalary)) * 60, 1, 14));
      return undefined;
    },
  },
};

/** Rakip personel: biten sözleşmeler çoğunlukla uzar, kalanı serbest piyasadan dolar. */
export function rivalStaff(ctx: SystemContext): void {
  const { state } = ctx;
  for (const t of Object.values(state.teams)) {
    if (t.isPlayer) continue;
    const level = 50 + t.reputation * 0.35;
    for (const [role, slots] of Object.entries(STAFF_SLOTS) as [StaffRole, number][]) {
      while (teamStaff(state, t.id, role).length < slots) {
        const free = Object.values(state.people).filter((p) => p.role === role && !p.retired && !contractOf(state, p.id) && !futureContractOf(state, p.id) && p.skill > level - 12).sort((a, b) => b.skill - a.skill);
        const p = free.length > 0 && chance(state.rng, 0.75) ? free[Math.floor(range(state.rng, 0, Math.min(3, free.length)))]! : createStaff(state, role, level);
        addContract(state, { personId: p.id, teamId: t.id, job: 'staff', annualSalary: marketSalary(p, state.date), start: state.date, end: `${yearOf(state.date) + 1 + Math.floor(range(state.rng, 0, 3))}-12-31` });
      }
    }
  }
}
