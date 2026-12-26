import { addDays, monthOf, yearOf } from '../core/date';
import type { GameSystem, SystemContext } from '../core/engine';
import { debutsIn } from '../data/history';
import { chance, clamp, gauss, mean, range } from '../core/random';
import { DRIVER_SKILLS, type Person } from '../model/world';
import { renewSponsors } from './commerce';
import { isRegulationYear, newCars } from './development';
import { cappedSpend, costCap, postLedger } from './finance';
import { rivalSeats, rivalStaff } from './market';
import { notify } from './notify';
import { addContract, ageOn, changeMorale, contractOf, createJunior, createStaff, futureContractOf, marketSalary, overall, raceDrivers, teamStaff } from './people';
import { driverStandings, teamStandings } from './standings';
import { addDriver, ensureNumbers } from './world-gen';

/** Yaş ve potansiyele göre yıllık değişim. */
function developPerson(ctx: SystemContext, p: Person, year: number): void {
  const { rng } = ctx.state;
  const age = ageOn(p, ctx.state.date);
  p.fatigue = 0;
  p.confidence = Math.round((p.confidence + 60) / 2);
  if (p.driver) {
    const now = overall(p);
    const c = contractOf(ctx.state, p.id);
    const team = c ? ctx.state.teams[c.teamId] : undefined;
    const care = (team ? 0.85 + team.facilities.simulator.level * 0.02 + (c!.job === 'junior' || c!.job === 'development' ? team.facilities.academy.level * 0.05 : 0) : 0.7);
    const growth = age < 28 ? clamp((p.potential - now) * 0.24, 0, 4) * care : 0;
    const decline = age > 34 ? (age - 34) * 0.16 + (age > 38 ? (age - 38) * 0.35 : 0) : 0;
    for (const k of DRIVER_SKILLS) {
      const slow = k === 'racecraft' || k === 'feedback' || k === 'tyres' ? 0.45 : 1;
      p.driver[k] = Math.round(clamp(p.driver[k] + growth - decline * slow + gauss(rng) * 0.6, 40, 99) * 10) / 10;
    }
    p.skill = overall(p);
    const results = ctx.state.results[year - 1];
    if (results?.some((r) => r.rows.some((x) => x.driverId === p.id))) {
      const row = driverStandings(ctx.state, year - 1).find((r) => r.id === p.id)!;
      p.history.push({ year: year - 1, teamId: row.teamId, position: row.position, points: row.points, wins: row.wins });
      p.reputation = Math.round(clamp(p.reputation * 0.85 + clamp(104 - row.position * 4, 10, 100) * 0.15 + row.wins * 0.4, 5, 99));
    }
    const seat = futureContractOf(ctx.state, p.id) ?? c;
    const quit = age >= 41 ? 0.45 : age >= 38 ? 0.18 : age >= 35 && !seat ? 0.4 : age >= 25 && !seat && overall(p) < 76 ? 0.35 : 0;
    if (quit > 0 && !(c && c.teamId === ctx.state.playerTeamId && c.end >= ctx.state.date) && chance(rng, quit)) retire(ctx, p);
  } else if (!p.isPlayer && p.role !== 'owner') {
    p.skill = Math.round(clamp(p.skill + (age < 48 ? (p.potential - p.skill) * 0.15 : age > 60 ? -0.8 : 0) + gauss(rng) * 0.8, 25, 98));
    if (age >= 66 && !(contractOf(ctx.state, p.id)?.teamId === ctx.state.playerTeamId) && chance(rng, 0.4)) retire(ctx, p);
  }
}
function retire(ctx: SystemContext, p: Person): void {
  p.retired = true;
  for (const c of Object.values(ctx.state.contracts)) {
    if (c.personId !== p.id || c.end < ctx.state.date) continue;
    if (c.start >= ctx.state.date) delete ctx.state.contracts[c.id];
    else c.end = addDays(ctx.state.date, -1);
  }
  if (p.driver && p.reputation > 45) notify(ctx, 'market', 'msg.retired.subject', 'msg.retired.body', { driver: p.name });
}

function closeSeason(ctx: SystemContext, year: number): void {
  const { state } = ctx;
  const last = year - 1;
  if (!state.results[last]?.length) return;
  const drivers = driverStandings(state, last);
  const teams = teamStandings(state, last);
  const champ = drivers[0]!;
  const best = teams[0]!;
  const me = teams.find((t) => t.id === state.playerTeamId)!;
  state.previousStandings = teams.map((t) => t.id);
  state.awards.push({
    year: last, driverId: champ.id, driverName: state.people[champ.id]!.name, driverTeam: state.teams[champ.teamId]!.name, teamId: best.id, teamName: state.teams[best.id]!.name,
    playerPosition: me.position, playerTeamName: state.teams[state.playerTeamId]!.name,
  });
  const contract = Object.values(state.contracts).find((c) => c.personId === champ.id && c.teamId === champ.teamId && c.end >= `${last}-12-31`);
  if (contract && contract.titleBonus > 0) postLedger(ctx, champ.teamId, 'bonus', -contract.titleBonus);
  for (const row of teams) {
    const t = state.teams[row.id]!;
    t.reputation = Math.round(clamp(t.reputation * 0.86 + clamp(102 - row.position * 6, 25, 98) * 0.14 + (row.position === 1 ? 1 : 0), 10, 99));
  }
  notify(ctx, 'career', 'msg.seasonEnd.subject', 'msg.seasonEnd.body', { year: String(last), driver: state.people[champ.id]!.name, team: state.teams[best.id]!.name, position: me.position, points: me.points });
}

/** Bütçe sınırı denetimi şubatta, önceki yılın gerçek harcamasıyla yapılır. */
function audit(ctx: SystemContext, year: number): void {
  const { state } = ctx;
  if (!state.results[year]?.length) return;
  const cap = costCap(state, year);
  for (const t of Object.values(state.teams)) {
    const f = state.finances[t.id]!;
    const spend = cappedSpend(state, t.id, year) + (f.totals[year]?.medical ?? 0) * 0;
    const over = spend / cap - 1;
    if (over <= 0) continue;
    const major = over > 0.05;
    const fine = Math.round(major ? 15_000_000 + (spend - cap) : 2_000_000 + (spend - cap) * 0.6);
    postLedger(ctx, t.id, 'fine', -fine);
    t.developmentPenaltyUntil = addDays(state.date, 330);
    if (major) t.pointsDeduction[yearOf(state.date)] = (t.pointsDeduction[yearOf(state.date)] ?? 0) + Math.round(20 + over * 200);
    if (t.isPlayer && state.board) for (const m of state.board.members) m.confidence = clamp(m.confidence - (major ? 18 : 7), 0, 100);
    notify(ctx, 'finance', 'msg.audit.subject', major ? 'msg.audit.major' : 'msg.audit.minor', { team: t.name, over: { money: Math.round(spend - cap) }, fine: { money: fine } });
  }
}

/** Kayıt yıllarca şişmesin: eski sonuçlar özet olarak kişilerin geçmişinde kalır. */
function tidy(ctx: SystemContext, year: number): void {
  const { state } = ctx;
  for (const y of Object.keys(state.results)) if (Number(y) < year - 2) delete state.results[y];
  for (const y of Object.keys(state.seasons)) if (Number(y) < year - 2) delete state.seasons[y];
  for (const c of Object.values(state.contracts)) if (c.end < `${year - 2}-01-01`) delete state.contracts[c.id];
  const used = new Set([...Object.values(state.contracts).map((c) => c.personId), ...Object.values(state.results).flatMap((l) => l.flatMap((r) => r.rows.map((x) => x.driverId)))]);
  for (const p of Object.values(state.people)) if (p.retired && !used.has(p.id) && p.history.length === 0) delete state.people[p.id];
  const f = state.finances[state.playerTeamId]!;
  for (const x of Object.values(state.finances)) for (const y of Object.keys(x.totals)) if (Number(y) < year - 10) delete x.totals[y];
  const cut = f.ledger.findIndex((e) => e.date >= `${year - 2}-01-01`);
  if (cut > 0) {
    // Eski satırlar tek bir devir satırında toplanır; defter toplamı kasaya eşit kalır.
    const balance = f.ledger[cut - 1]!.balanceAfter;
    f.ledger.splice(0, cut, { id: ctx.newId('l'), date: `${year - 2}-01-01`, category: 'opening', amount: balance, balanceAfter: balance });
  }
  if (state.inbox.length > 260) state.inbox.splice(0, state.inbox.length - 260);
  for (const [k, d] of Object.entries(state.eventCooldowns)) if (d < state.date) delete state.eventCooldowns[k];
}

export const seasonSystem: GameSystem = {
  id: 'season',
  events: {
    'season:started': ({ year }, ctx) => {
      const { state } = ctx;
      closeSeason(ctx, year);
      for (const p of Object.values(state.people)) if (!p.retired) developPerson(ctx, p, year);
      // Rakip patronlar: beklentinin gerisinde kalan sabırsız takım değiştirir.
      for (const t of Object.values(state.teams)) {
        if (t.isPlayer) continue;
        const boss = teamStaff(state, t.id, 'principal')[0];
        const expected = Object.values(state.teams).filter((x) => x.reputation > t.reputation).length + 1;
        const got = state.previousStandings.indexOf(t.id) + 1;
        if (!boss || (got - expected >= 2 && chance(state.rng, 0.25 + t.strategy.impatience * 0.55))) {
          const old = boss && contractOf(state, boss.id);
          if (old) old.end = addDays(state.date, -1);
          const next = createStaff(state, 'principal', clamp(t.reputation, 55, 90));
          addContract(state, { personId: next.id, teamId: t.id, job: 'staff', annualSalary: marketSalary(next, state.date), start: state.date, end: `${year + 2}-12-31` });
          t.strategy.impatience = clamp(t.strategy.impatience + range(state.rng, -0.2, 0.2), 0.1, 0.95);
          t.strategy.youth = clamp(t.strategy.youth + range(state.rng, -0.25, 0.25), 0.1, 0.95);
          if (boss) notify(ctx, 'market', 'msg.newBoss.subject', 'msg.newBoss.body', { team: t.name, old: boss.name, name: next.name });
        }
      }
      rivalStaff(ctx);
      // Geçmişte başlayan kariyerde o yılın gerçek çaylakları serbest pilot olarak gelir, uydurma genç sayısı azalır.
      const known = new Set(Object.values(state.people).map((p) => p.name));
      const debuts = debutsIn(year).filter((d) => !known.has(d.name));
      for (const d of debuts) addDriver(state, d);
      for (let i = 0; i < (debuts.length > 0 ? 2 : 5); i++) createJunior(state, i === 0 && debuts.length === 0 ? 3 : 0);
      rivalSeats(ctx, true);
      ensureNumbers(state);
      newCars(ctx, year);
      for (const id of Object.keys(state.teams)) renewSponsors(ctx, id);
      for (const [id, f] of Object.entries(state.finances)) {
        f.cappedPayroll = 0;
        // Fazla nakit sahibine gider; sahip modunda para zaten oyuncunundur.
        const keep = id === state.playerTeamId ? (state.mode === 'principal' ? 110_000_000 : Infinity) : 150_000_000;
        if (f.cash > keep) {
          const taken = Math.round((f.cash - keep) * 0.7);
          postLedger(ctx, id, 'owner-funding', -taken);
          if (id === state.playerTeamId) notify(ctx, 'finance', 'msg.dividend.subject', 'msg.dividend.body', { amount: { money: taken } });
        }
        // Zor durumdaki rakibi sahibi ayakta tutar.
        if (id !== state.playerTeamId && f.cash < 15_000_000) postLedger(ctx, id, 'owner-funding', 30_000_000 - f.cash);
      }
      const team = state.teams[state.playerTeamId]!;
      if (team.facilities.academy.level >= 2) {
        const p = createJunior(state, team.facilities.academy.level * 0.7 + mean(teamStaff(state, team.id, 'academyHead').map((x) => x.skill - 60)) * 0.12);
        addContract(state, { personId: p.id, teamId: team.id, job: 'junior', annualSalary: 80_000, start: state.date, end: `${year + 1}-12-31` });
        notify(ctx, 'team', 'msg.academy.subject', 'msg.academy.body', { driver: p.name });
      }
      if (raceDrivers(state, team.id).length < 2) notify(ctx, 'team', 'msg.seatEmpty.subject', 'msg.seatEmpty.body');
      if (isRegulationYear(year)) notify(ctx, 'car', 'msg.regulation.subject', 'msg.regulation.body', { year: String(year) });
      if (isRegulationYear(year + 1)) notify(ctx, 'car', 'msg.regulationSoon.subject', 'msg.regulationSoon.body', { year: String(year + 1) });
      tidy(ctx, year);
    },
    'month:started': ({ date }, ctx) => {
      if (monthOf(date) === 2) audit(ctx, yearOf(date) - 1);
      for (const p of Object.values(ctx.state.people)) {
        // Moral zamanla dengeye döner.
        if (Math.abs(p.morale - 65) > 1) changeMorale(p, (65 - p.morale) * 0.08);
      }
    },
  },
};
