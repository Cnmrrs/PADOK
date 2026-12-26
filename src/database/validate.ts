import { isIsoDate, yearOf } from '../core/date';
import { GAME_MODES, LEDGER_CATEGORIES, type GameState } from '../model/game-state';
import { cleanDesign } from '../model/design';
import { PRESS_TONES, PRESS_TOPICS } from '../model/press';
import { cleanRules } from '../model/rules';
import { EFFORTS, PROGRAMMES } from '../model/testing';
import { CIRCUITS } from '../data/circuits';
import { validateIdentity, type TeamIdentity } from '../model/team';
import { COMPONENTS, COMPOUNDS, DRIVER_SKILLS, FACILITIES } from '../model/world';

type Rec = Record<string, unknown>;

/**
 * Diskten ya da dosyadan gelen veriye güvenilmez. Bu denetim, oyunun
 * çökmesine yol açacak yapı ve bağlantı hatalarını yükleme anında yakalar.
 * Sorun yoksa boş dizi döner.
 */
export function findStateProblems(input: unknown): string[] {
  const problems: string[] = [];
  const check = (ok: boolean, path: string): boolean => {
    if (!ok) problems.push(path);
    return ok;
  };
  const isRec = (v: unknown): v is Rec => typeof v === 'object' && v !== null && !Array.isArray(v);
  const isStr = (v: unknown): v is string => typeof v === 'string';
  const isInt = (v: unknown): v is number => Number.isSafeInteger(v);
  const isText = (v: unknown): boolean => isRec(v) && isStr(v.tr) && isStr(v.en);
  const isMessage = (v: unknown): boolean =>
    isRec(v) && isStr(v.key) && (v.params === undefined || (isRec(v.params) && Object.values(v.params).every(isParam)));
  const isParam = (v: unknown): boolean =>
    isStr(v) ||
    typeof v === 'number' ||
    (isRec(v) && (isInt(v.money) || isIsoDate(v.date) || isStr(v.key) || isText(v.text)));

  if (!isRec(input)) return ['root'];
  const s = input;

  check(isInt(s.schemaVersion), 'schemaVersion');
  check(isStr(s.careerId) && s.careerId.length > 0, 'careerId');
  check((GAME_MODES as readonly unknown[]).includes(s.mode), 'mode');
  check(isIsoDate(s.date), 'date');
  check(isIsoDate(s.startDate), 'startDate');
  check(isRec(s.rng) && isInt(s.rng.s), 'rng');
  check(isInt(s.nextId) && s.nextId > 0, 'nextId');

  for (const key of ['teams', 'people', 'contracts', 'finances', 'seasons', 'engines', 'results', 'negotiations', 'relations', 'eventCooldowns'] as const) {
    check(isRec(s[key]), key);
  }
  for (const key of ['inbox', 'previousStandings', 'bids', 'awards'] as const) check(Array.isArray(s[key]), key);
  check([0, 1, 2].includes(s.difficulty as number), 'difficulty');
  check(s.weekend === null || (isRec(s.weekend) && isStr(s.weekend.stage) && isRec(s.weekend.lineups) && isRec(s.weekend.drivers)), 'weekend');
  if (isRec(s.weekend) && s.weekend.live !== undefined) check(isLiveSave(s.weekend.live, s.people), 'weekend.live');
  check(s.board === null || (isRec(s.board) && Array.isArray(s.board.members) && isInt(s.board.targetPosition)), 'board');
  check(
    s.scenario === undefined || (isRec(s.scenario) && isStr(s.scenario.id) && ['active', 'won', 'lost'].includes(s.scenario.status as string) && Array.isArray(s.scenario.goals)
      && s.scenario.goals.every((g) => isRec(g) && isInt(g.by) && ['open', 'done', 'failed'].includes(g.state as string)
        && (g.kind === 'solvent' || (g.kind === 'cash' ? isInt(g.min) : ['position', 'finish'].includes(g.kind as string) && isInt(g.max))))),
    'scenario',
  );
  check(
    s.press === undefined || (isRec(s.press) && isIsoDate(s.press.expires) && ['waiting', 'open', 'done'].includes(s.press.status as string) && Array.isArray(s.press.questions)
      && s.press.questions.every((q) => isRec(q) && (PRESS_TOPICS as readonly unknown[]).includes(q.topic) && isRec(q.params) && isInt(q.promise) && (q.tone === undefined || (PRESS_TONES as readonly unknown[]).includes(q.tone)))),
    'press',
  );
  check(
    s.testing === undefined || (isRec(s.testing) && isInt(s.testing.year) && isIsoDate(s.testing.start) && isInt(s.testing.days) && isStr(s.testing.circuit) && Object.hasOwn(CIRCUITS, s.testing.circuit) && Array.isArray(s.testing.reports)
      && s.testing.reports.every((r) => isRec(r) && isIsoDate(r.date) && Array.isArray(r.times) && Array.isArray(r.runs)
        && r.times.every((x) => isRec(x) && isStr(x.teamId) && isStr(x.driverId) && isInt(x.laps) && (x.lap === null || typeof x.lap === 'number'))
        && r.runs.every((x) => isRec(x) && isStr(x.driverId) && (PROGRAMMES as readonly unknown[]).includes(x.programme) && (EFFORTS as readonly unknown[]).includes(x.effort) && isInt(x.laps) && isInt(x.planned) && typeof x.reliability === 'number' && (x.fault === undefined || (COMPONENTS as readonly unknown[]).includes(x.fault))))),
    'testing',
  );
  check(s.customRules === undefined || cleanRules(s.customRules) !== null, 'customRules');
  check(s.pressPromise === undefined || (isRec(s.pressPromise) && isInt(s.pressPromise.year) && isInt(s.pressPromise.round) && isInt(s.pressPromise.position)), 'pressPromise');
  check(s.jobOffers === null || Array.isArray(s.jobOffers), 'jobOffers');
  if (problems.length > 0) return problems;

  const teams = s.teams as Rec;
  const people = s.people as Rec;
  const finances = s.finances as Rec;
  const seasons = s.seasons as Rec;
  const engines = s.engines as Rec;
  const isNum = (v: unknown): boolean => typeof v === 'number' && Number.isFinite(v);
  const owns = (r: Rec, k: unknown): boolean => isStr(k) && Object.hasOwn(r, k);

  check(owns(teams, s.playerTeamId), 'playerTeamId');
  check(owns(people, s.playerId), 'playerId');

  for (const [id, t] of Object.entries(teams)) {
    const fields = ['name', 'code', 'nationality', 'headquarters', 'primaryColor', 'secondaryColor'];
    if (!check(isRec(t) && t.id === id && fields.every((f) => isStr(t[f])), `teams.${id}`)) continue;
    check(Object.keys(validateIdentity(t as unknown as TeamIdentity)).length === 0, `teams.${id}`);
    check(owns(finances, id), `finances.${id}`);
    const car = (t as Rec).car;
    const fac = (t as Rec).facilities;
    check(isRec(car) && owns(engines, car.engineSupplierId) && owns(engines, car.nextEngineSupplierId) && isRec(car.parts) && (car.knowledge === undefined || (isRec(car.knowledge) && ['year', 'aero', 'setup', 'race'].every((k) => isNum((car.knowledge as Rec)[k])))) && COMPONENTS.every((c) => { const x = (car.parts as Rec)[c]; return isRec(x) && isNum(x.performance) && isNum(x.reliability); }), `teams.${id}.car`);
    check(isRec(fac) && FACILITIES.every((k) => { const x = fac[k]; return isRec(x) && isInt(x.level); }), `teams.${id}.facilities`);
    check(['projects', 'sponsors', 'sponsorOffers'].every((k) => Array.isArray((t as Rec)[k])) && cleanDesign((t as Rec).design) !== null && isRec((t as Rec).strategy) && isRec((t as Rec).pointsDeduction), `teams.${id}.lists`);
  }
  for (const [id, p] of Object.entries(people)) {
    check(isRec(p) && p.id === id && isStr(p.name) && isStr(p.nationality) && isStr(p.role) && isIsoDate(p.birth) && Array.isArray(p.traits) && Array.isArray(p.history) && ['morale', 'skill', 'fatigue', 'confidence'].every((k) => isNum(p[k])) && (p.role !== 'driver' || (isRec(p.driver) && DRIVER_SKILLS.every((k) => isNum((p.driver as Rec)[k])))), `people.${id}`);
  }
  for (const [id, c] of Object.entries(s.contracts as Rec)) {
    check(
      isRec(c) && owns(people, c.personId) && owns(teams, c.teamId) && isInt(c.annualSalary) && isStr(c.job) && isIsoDate(c.start) && isIsoDate(c.end),
      `contracts.${id}`,
    );
  }
  for (const [id, f] of Object.entries(finances)) {
    if (!check(isRec(f) && isInt(f.cash) && isInt(f.monthlyFixedCost) && isInt(f.quarterlyFunding) && Array.isArray(f.ledger) && isRec(f.totals) && Array.isArray(f.loans), `finances.${id}`)) continue;
    const ledger = (f as Rec).ledger as unknown[];
    check(
      ledger.every((e) => isRec(e) && isIsoDate(e.date) && isInt(e.amount) && isInt(e.balanceAfter) && (LEDGER_CATEGORIES as readonly unknown[]).includes(e.category)),
      `finances.${id}.ledger`,
    );
  }

  check(owns(seasons, String(yearOf(s.date as string))), 'seasons.current');
  const RULE_KEYS = ['racePoints', 'sprintPoints', 'fastestLapPoint', 'entries', 'qualifying', 'costCapUsd', 'minimumWeightKg', 'overtakingAid'];
  for (const [year, p] of Object.entries(seasons)) {
    if (!check(isRec(p) && p.year === Number(year) && Array.isArray(p.weekends) && isRec(p.rules), `seasons.${year}`)) continue;
    const pack = p as Rec;
    check(
      (pack.weekends as unknown[]).every((w) => isRec(w) && isStr(w.id) && isStr(w.code) && isStr(w.circuit) && isText(w.name) && isText(w.place) && isIsoDate(w.start) && isIsoDate(w.race) && isInt(w.round)),
      `seasons.${year}.weekends`,
    );
    const rules = pack.rules as Rec;
    check(
      RULE_KEYS.every((k) => {
        const rule = rules[k];
        return isRec(rule) && isStr(rule.provenance) && rule.value !== undefined && rule.value !== null;
      }) && Array.isArray((rules.racePoints as Rec).value) && Array.isArray((rules.sprintPoints as Rec).value),
      `seasons.${year}.rules`,
    );
  }

  for (const [year, list] of Object.entries(s.results as Rec)) {
    check(Array.isArray(list) && list.every((r) => isRec(r) && isInt(r.round) && Array.isArray(r.rows) && r.rows.every((x) => isRec(x) && owns(people, x.driverId) && owns(teams, x.teamId) && isInt(x.position))), `results.${year}`);
  }
  check(
    (s.inbox as unknown[]).every((i) => isRec(i) && isStr(i.id) && isIsoDate(i.date) && isStr(i.topic) && isMessage(i.subject) && isMessage(i.body)),
    'inbox',
  );
  return problems;
}

const ORDER_VALUES: Record<string, readonly unknown[]> = {
  pace: [-2, -1, 0, 1, 2], energy: [-1, 0, 1], fuel: [-1, 0, 1], defend: [true, false], team: ['free', 'hold', 'letPass'], auto: [true, false], autoPit: [true, false], pit: [null, ...COMPOUNDS],
};
/** Yarıda kalan yarış, motorun ve ekranın çökmeden yeniden üretebileceği biçimde mi? */
function isLiveSave(v: unknown, people: unknown): boolean {
  const rec = (x: unknown): x is Rec => typeof x === 'object' && x !== null && !Array.isArray(x);
  const num = (x: unknown): boolean => typeof x === 'number' && Number.isFinite(x);
  if (!rec(v) || !['sprint', 'race'].includes(v.stage as string) || !Number.isSafeInteger(v.tick) || (v.tick as number) < 1 || !rec(people)) return false;
  const { input, log, radio, refused } = v;
  if (!rec(input) || typeof input.seed !== 'string' || !Number.isSafeInteger(input.laps) || !rec(input.weather) || !rec(input.circuit) || !Array.isArray(input.circuit.path) || !input.circuit.path.every(num) || !Array.isArray(input.cars) || input.cars.length === 0) return false;
  if (!input.cars.every((c) => rec(c) && typeof c.driverId === 'string' && Object.hasOwn(people, c.driverId) && typeof c.name === 'string' && num(c.lapTime) && num(c.grid) && Array.isArray(c.plan))) return false;
  return Array.isArray(log) && log.every((o) => rec(o) && Number.isSafeInteger(o.tick) && typeof o.driverId === 'string' && rec(o.order) && typeof o.order.kind === 'string' && Object.hasOwn(ORDER_VALUES, o.order.kind) && ORDER_VALUES[o.order.kind]!.includes(o.order.kind === 'pit' ? o.order.compound : o.order.value))
    && Array.isArray(radio) && radio.every((l) => rec(l) && num(l.t) && num(l.lap) && typeof l.name === 'string' && typeof l.text === 'string' && typeof l.driverId === 'string' && ['me', 'driver', 'engineer', 'rival'].includes(l.who as string))
    && Array.isArray(refused) && refused.every((k) => typeof k === 'string');
}

export function assertValidState(input: unknown): asserts input is GameState {
  const problems = findStateProblems(input);
  if (problems.length > 0) throw new Error(`Geçersiz alanlar: ${problems.slice(0, 5).join(', ')}`);
}
