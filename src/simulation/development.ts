import { addDays, monthOf, yearOf } from '../core/date';
import type { GameSystem, SystemContext } from '../core/engine';
import { chance, clamp, gauss, mean, pick, round } from '../core/random';
import type { GameState } from '../model/game-state';
import type { Message } from '../model/message';
import type { Team } from '../model/team';
import { AERO_COMPONENTS, COMPONENTS, CONCEPTS, PROJECT_FOCUS, type ComponentId, type Project, type ProjectFocus } from '../model/world';
import { averageRating, teamRating } from '../race/performance';
import { capRoom, postLedger } from './finance';
import { knowledgeEffects, knowledgeOf } from './knowledge';
import { notify } from './notify';
import { staffSkill } from './people';
import { teamPosition } from './standings';

const M = 1_000_000;
export const PROJECT_MIN = 1 * M;
export const PROJECT_MAX = 9 * M;
export const isAero = (c: ComponentId): boolean => AERO_COMPONENTS.includes(c);

/** Rüzgâr tüneli hakkı: birinci %70, her sıra %5 fazla. Temmuzdan itibaren güncel sıra geçerlidir. */
export function testingShare(s: GameState, teamId: string): number {
  const banned = s.teams[teamId]!.developmentPenaltyUntil;
  const penalty = banned && banned > s.date ? 0.88 : 1;
  // Sıraya göre test hakkı 2021'de bütçe sınırıyla geldi; öncesinde herkes eşittir.
  const rule = s.seasons[yearOf(s.date)]?.rules.tunnel?.value ?? (yearOf(s.date) < 2021 ? 'equal' : 'ranked');
  if (rule === 'equal') return penalty;
  const prev = s.previousStandings.indexOf(teamId);
  const position = monthOf(s.date) >= 7 ? teamPosition(s, teamId, yearOf(s.date)) : prev === -1 ? 12 : prev + 1;
  const share = clamp(0.7 + (position - 1) * 0.05, 0.7, 1.15);
  return share * penalty;
}
/** Fabrika kadrosu: aylık sabit gider büyüdükçe azalan getiriyle artar. */
export const workforce = (s: GameState, teamId: string): number => clamp((s.finances[teamId]!.monthlyFixedCost / (9.5 * M)) ** 0.3, 0.6, 1.1);
export const maxProjects = (t: Team): number => 2 + Math.floor(t.facilities.factory.level / 3);

export interface ProjectPreview { days: number; gain: number; spread: number; reliability: number }
export function previewProject(s: GameState, teamId: string, component: ComponentId, focus: ProjectFocus, budget: number): ProjectPreview {
  const t = s.teams[teamId]!;
  const part = t.car.parts[component];
  const aero = isAero(component);
  const skill = staffSkill(s, teamId, aero ? 'aerodynamicist' : 'vehiclePerformance') * 0.6 + staffSkill(s, teamId, 'technicalDirector') * 0.4;
  const lab = aero ? (t.facilities.windTunnel.level + t.facilities.cfd.level) / 2 : t.facilities.factory.level;
  const quality = (skill / 75) * (0.7 + lab * 0.045) * workforce(s, teamId);
  const size = (budget / (4 * M)) ** 0.55;
  const room = clamp(((100 - part.performance) / 28) ** 1.35, 0.1, 1.9);
  const learned = knowledgeEffects(knowledgeOf(s, teamId));
  const gain = 2.7 * learned.gain * quality * size * room * (aero ? testingShare(s, teamId) : 1) * { performance: 1.18, balanced: 0.85, reliability: 0.22 }[focus];
  const reliability = { performance: -2, balanced: 0.7 * quality * size, reliability: 5 * quality * size * clamp((100 - part.reliability) / 25, 0.1, 1.3) }[focus];
  return {
    days: Math.round((26 + 17 * (budget / (4 * M)) ** 0.4) * (1.18 - t.facilities.factory.level * 0.03)),
    gain, spread: learned.spread * gain * clamp(0.62 - t.facilities.simulator.level * 0.03 - skill * 0.0015, 0.15, 0.6) + 0.15, reliability,
  };
}

function startProject(ctx: SystemContext, teamId: string, component: ComponentId, focus: ProjectFocus, budget: number): void {
  const p = previewProject(ctx.state, teamId, component, focus, budget);
  ctx.state.teams[teamId]!.projects.push({ id: ctx.newId('d'), component, focus, budget, start: ctx.state.date, end: addDays(ctx.state.date, p.days) });
  postLedger(ctx, teamId, 'development', -budget);
}

function finishProject(ctx: SystemContext, team: Team, project: Project): void {
  const { state } = ctx;
  const p = previewProject(state, team.id, project.component, project.focus, project.budget);
  const part = team.car.parts[project.component];
  const rival = team.isPlayer ? 1 : [0.88, 1, 1.1][state.difficulty]!;
  project.result = {
    performance: round(clamp(part.performance + (p.gain + gauss(state.rng) * p.spread) * rival, 10, 100), 0.1),
    reliability: round(clamp(part.reliability + p.reliability + gauss(state.rng) * 1.2, 20, 99), 0.1),
  };
  if (team.isPlayer) {
    notify(ctx, 'car', 'msg.projectDone.subject', project.result.performance >= part.performance ? 'msg.projectDone.good' : 'msg.projectDone.bad', { part: { key: `part.${project.component}` } });
  } else if (project.result.performance > part.performance || project.focus === 'reliability') fit(team, project);
  else team.projects = team.projects.filter((x) => x !== project);
}
function fit(team: Team, project: Project): void {
  const part = team.car.parts[project.component];
  Object.assign(part, project.result);
  part.version++;
  team.projects = team.projects.filter((x) => x.id !== project.id);
}

/** Geride kalan, rakiplerin çözümlerinden daha çok öğrenir; yalnızca gelecek yıla para ayırınca işler. */
export const catchUp = (gap: number): number => 1 + clamp(-gap, 0, 15) * 0.12;

/** Yeni yılın aracı: eski araç, kadro, tesis ve ayrılan paradan. Ölçek sabit kalsın diye alan ortalanır. */
export function newCars(ctx: SystemContext, year: number): void {
  const { state } = ctx;
  const reset = isRegulationYear(year);
  const keep = reset ? 0.4 : 0.68;
  const old = new Map(Object.keys(state.teams).map((id) => [id, averageRating(teamRating(state, id))]));
  const field = mean([...old.values()]);
  const raw = Object.values(state.teams).map((t) => {
    const tech = staffSkill(state, t.id, 'technicalDirector') * 0.4 + staffSkill(state, t.id, 'aerodynamicist') * 0.35 + staffSkill(state, t.id, 'vehiclePerformance') * 0.25;
    const lab = (t.facilities.windTunnel.level + t.facilities.cfd.level + t.facilities.factory.level + t.facilities.simulator.level) / 4;
    const potential = 28 + tech * 0.34 + lab * 1.7 + 5 * Math.log(1 + t.car.nextYearInvestment / (12 * M)) * workforce(state, t.id) * catchUp(old.get(t.id)! - field) - (t.car.nextConcept === t.car.concept ? 0 : 1.2);
    return { t, value: (old.get(t.id)! - field) * keep + potential * (1 - keep) * 1.35 + gauss(state.rng) * (reset ? 3.4 : 1.7) };
  });
  const shift = 70 - mean(raw.map((r) => r.value));
  for (const { t, value } of raw) {
    const level = value + shift;
    const trend = level - averageRating(teamRating(state, t.id));
    for (const c of COMPONENTS) {
      const part = t.car.parts[c];
      part.performance = round(clamp(part.performance * 0.3 + (level + 0) * 0.7 + trend * 0.3 + gauss(state.rng) * 1.8, 20, 97), 0.1);
      part.reliability = round(clamp(part.reliability * 0.45 + 42 + gauss(state.rng) * 4 + (reset ? -4 : 0), 45, 96), 0.1);
      part.version = 1;
    }
    t.car.concept = t.car.nextConcept;
    t.car.engineSupplierId = t.car.nextEngineSupplierId;
    t.car.nextYearInvestment = 0;
    delete t.car.knowledge;
    t.projects = [];
  }
  const engines = Object.values(state.engines);
  for (const e of engines) {
    e.power = e.power + gauss(state.rng) * (reset ? 4 : 1.8);
    e.reliability = round(clamp(e.reliability * 0.7 + 25 + gauss(state.rng) * 3, 60, 95), 0.1);
  }
  const es = 79.5 - mean(engines.map((e) => e.power));
  for (const e of engines) e.power = round(clamp(e.power + es, 60, 95), 0.1);
}
const REAL_RESETS = [2009, 2014, 2017, 2022, 2026];
/** Büyük teknik değişiklik yılları: 2026'ya kadar gerçek, sonrasında oyun kurgusu olarak beş yılda bir. */
export const isRegulationYear = (year: number): boolean => REAL_RESETS.includes(year) || year > 2026 && (year - 2026) % 5 === 0;

function rivalDevelopment(ctx: SystemContext): void {
  const { state } = ctx;
  for (const t of Object.values(state.teams)) {
    if (t.isPlayer) continue;
    const f = state.finances[t.id]!;
    const month = monthOf(state.date);
    const room = Math.max(0, capRoom(state, t.id));
    const spendable = Math.max(0, f.cash - f.monthlyFixedCost * 2.5);
    const monthly = Math.min(room / Math.max(1, 13 - month), spendable * 0.4) * (0.65 + t.strategy.spending * 0.35);
    const future = month >= 5 ? monthly * clamp(t.strategy.longTerm * (month / 9), 0, 0.85) : 0;
    if (future > 0.2 * M) {
      t.car.nextYearInvestment += Math.round(future);
      postLedger(ctx, t.id, 'development', -Math.round(future));
    }
    let left = monthly - future;
    const free = maxProjects(t) - t.projects.length;
    for (let i = 0; i < free && left >= PROJECT_MIN; i++) {
      const budget = Math.round(clamp(left / Math.max(1, Math.min(2, free - i)), PROJECT_MIN, PROJECT_MAX));
      const busy = new Set(t.projects.map((p) => p.component));
      const options = COMPONENTS.filter((c) => !busy.has(c)).sort((a, b) => t.car.parts[a].performance - (isAero(a) ? 3 : 0) - (t.car.parts[b].performance - (isAero(b) ? 3 : 0)));
      const component = chance(state.rng, 0.6) ? options[0]! : pick(state.rng, options.slice(0, 5));
      const weak = t.car.parts[component].reliability < 68;
      startProject(ctx, t.id, component, weak ? 'reliability' : chance(state.rng, 0.6) ? 'performance' : 'balanced', budget);
      left -= budget;
    }
  }
}

export const developmentSystem: GameSystem = {
  id: 'development',
  onDay(ctx) {
    for (const t of Object.values(ctx.state.teams)) {
      for (const p of [...t.projects]) if (p.end === ctx.state.date && !p.result) finishProject(ctx, t, p);
    }
  },
  events: {
    'month:started': (_p, ctx) => rivalDevelopment(ctx),
  },
  commands: {
    'car/startProject': ({ component, focus, budget }, ctx): Message | undefined => {
      const { state } = ctx;
      const t = state.teams[state.playerTeamId]!;
      if (!COMPONENTS.includes(component) || !PROJECT_FOCUS.includes(focus) || !Number.isSafeInteger(budget) || budget < PROJECT_MIN || budget > PROJECT_MAX) return { key: 'error.project' };
      if (t.projects.filter((p) => !p.result).length >= maxProjects(t)) return { key: 'error.projectSlots' };
      if (t.projects.some((p) => p.component === component)) return { key: 'error.projectBusy' };
      if (state.finances[t.id]!.cash < budget) return { key: 'error.cash' };
      startProject(ctx, t.id, component, focus, budget);
      return undefined;
    },
    'car/finishPart': ({ id, fit: use }, ctx): Message | undefined => {
      const t = ctx.state.teams[ctx.state.playerTeamId]!;
      const p = t.projects.find((x) => x.id === id);
      if (!p?.result) return { key: 'error.project' };
      if (use) fit(t, p);
      else t.projects = t.projects.filter((x) => x.id !== id);
      return undefined;
    },
    'car/invest': ({ amount }, ctx): Message | undefined => {
      const { state } = ctx;
      if (!Number.isSafeInteger(amount) || amount <= 0) return { key: 'error.money' };
      if (state.finances[state.playerTeamId]!.cash < amount) return { key: 'error.cash' };
      state.teams[state.playerTeamId]!.car.nextYearInvestment += amount;
      postLedger(ctx, state.playerTeamId, 'development', -amount);
      return undefined;
    },
    'car/next': ({ concept, engineSupplierId }, ctx): Message | undefined => {
      const { car } = ctx.state.teams[ctx.state.playerTeamId]!;
      if (!CONCEPTS.includes(concept) || !ctx.state.engines[engineSupplierId]) return { key: 'error.project' };
      car.nextConcept = concept;
      car.nextEngineSupplierId = engineSupplierId;
      return undefined;
    },
  },
};
