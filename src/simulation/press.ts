import { addDays, monthOf, yearOf } from '../core/date';
import type { GameSystem, SystemContext } from '../core/engine';
import { chance, clamp, pick } from '../core/random';
import type { MsgKey } from '../i18n/keys';
import type { GameState } from '../model/game-state';
import type { Message } from '../model/message';
import { PRESS_TONES, type PressQuestion, type PressTone, type PressTopic } from '../model/press';
import type { Person, RaceResult } from '../model/world';
import { boardConfidence } from './board';
import { notify } from './notify';
import { changeConfidence, changeMorale, changeRelation, futureContractOf, raceDrivers, relation, teamStaff } from './people';
import { teamStandings } from './standings';

/** Kurgu yayınlar */
const OUTLETS = ['Pist Postası', 'Grid Weekly', 'La Curva', 'Paddock Daily', 'Viraj', 'Boxenstopp', 'Son Tur'] as const;
const LOW_CASH = 12_000_000;

const nextRound = (s: GameState, year: number, round: number) => s.seasons[year]!.weekends.find((w) => w.round === round + 1);

/** Sorular yalnızca gerçekten olanlardan çıkar: yarış sonucu, puan durumu, kasa, kurul, sözleşme. */
function questions(ctx: SystemContext, year: number, race: RaceResult, promise: { position: number; kept: boolean } | null): PressQuestion[] {
  const { state } = ctx;
  const id = state.playerTeamId;
  const rows = race.rows.filter((r) => r.teamId === id).sort((a, b) => a.position - b.position);
  const best = rows[0]!;
  const target = (state.board?.targetPosition ?? 6) * 2;
  const next = nextRound(state, year, race.round);
  const name = (p: string): string => state.people[p]!.name;
  const list: PressQuestion[] = [];
  const ask = (topic: PressTopic, params: PressQuestion['params'], promised = 0, who: { a?: string; b?: string } = {}): void => {
    list.push({ topic, outlet: '', params, promise: next ? promised : 0, ...who });
  };
  const lost = rows.find((r) => r.status !== 'finished');
  if (promise) ask(promise.kept ? 'kept' : 'broken', { n: promise.position }, promise.position);
  if (best.status === 'finished' && best.position <= 3) ask(best.position === 1 ? 'win' : 'podium', { driver: name(best.driverId), position: best.position }, 3, { a: best.driverId });
  else if (lost) ask(lost.status === 'mechanical' ? 'dnf' : 'crash', { driver: name(lost.driverId) }, 0, { a: lost.driverId });
  else if (best.position <= target) ask('good', { driver: name(best.driverId), position: best.position }, Math.max(3, best.position), { a: best.driverId });
  else ask('bad', { position: best.position }, Math.max(3, target));

  const first = list.length;
  const [one, two] = rows;
  if (one && two && one.status === 'finished' && two.status === 'finished') {
    const jobs = new Map(raceDrivers(state, id).map((x) => [x.person.id, x.contract.job]));
    if (jobs.get(two.driverId) === 'lead' || relation(state, one.driverId, two.driverId) < -8 || two.position - one.position >= 8) ask('teammates', { a: name(one.driverId), b: name(two.driverId) }, 0, { a: one.driverId, b: two.driverId });
  }
  const table = teamStandings(state, year);
  const ahead = table[table.findIndex((r) => r.id === id) - 1];
  if (ahead && race.round >= 3) ask('rival', { rival: state.teams[ahead.id]!.name }, Math.max(3, best.position - 1), { a: ahead.id });
  if (state.board && boardConfidence(state) < 45) ask('pressure', {});
  if (state.finances[id]!.cash < LOW_CASH) ask('money', {});
  const leaving = monthOf(state.date) >= 6 ? raceDrivers(state, id).find((x) => yearOf(x.contract.end) === year && !futureContractOf(state, x.person.id)) : undefined;
  if (leaving) ask('future', { driver: leaving.person.name }, 0, { a: leaving.person.id });

  if (next) ask('next', { gp: { text: next.name } }, best.status === 'finished' ? Math.max(3, best.position) : Math.max(3, target));

  // Sonuçla ilgili sorular her zaman sorulur; toplam en çok üç soru.
  const extra = list.splice(first);
  while (list.length < 3 && extra.length > 0) list.push(extra.splice(extra.indexOf(pick(state.rng, extra)), 1)[0]!);
  const outlets = [...OUTLETS];
  for (const q of list) q.outlet = outlets.splice(outlets.indexOf(pick(state.rng, outlets)), 1)[0]!;
  return list;
}

/** Cevabın etkisi. Basın sorumlusu iyiyse olumlu etki büyür, olumsuz etki küçülür. */
function respond(ctx: SystemContext, q: PressQuestion, tone: PressTone): Message[] {
  const { state } = ctx;
  const team = state.teams[state.playerTeamId]!;
  const pr = teamStaff(state, team.id, 'communications')[0]?.skill ?? 40;
  const scale = (by: number): number => by * (by > 0 ? 0.8 + pr / 250 : 1.25 - pr / 200);
  const out: Message[] = [];
  const say = (what: 'board' | 'fame' | 'sponsors' | 'crew', by: number): void => { out.push({ key: `press.fx.${what}.${by > 0 ? 'up' : 'down'}` }); };
  const board = (by: number, only?: 'profit' | 'brand'): void => {
    if (!state.board) return;
    // Birden çok soru sorulduğu için tek cevabın kazandırdığı güven küçük tutulur; yoksa hep sakin konuşmak kovulmayı önlerdi.
    const step = scale(by) * (by > 0 ? 0.7 : 1);
    for (const m of state.board.members) if (!only || m.priority === only) m.confidence = Math.round(clamp(m.confidence + step, 0, 100) * 10) / 10;
    say('board', by);
  };
  const fame = (by: number): void => { team.reputation = Math.round(clamp(team.reputation + scale(by), 5, 99) * 10) / 10; say('fame', by); };
  const sponsors = (by: number): void => {
    if (team.sponsors.length === 0) return;
    for (const x of team.sponsors) x.satisfaction = clamp(x.satisfaction + scale(by), 0, 100);
    say('sponsors', by);
  };
  const crew = (by: number): void => { for (const p of teamStaff(state, team.id)) if (!p.isPlayer) changeMorale(p, scale(by)); say('crew', by); };
  const driver = (p: Person | undefined, by: number): void => {
    if (!p) return;
    changeMorale(p, scale(by));
    changeRelation(state, p.id, team.id, by);
    out.push({ key: by > 0 ? 'press.fx.driver.up' : 'press.fx.driver.down', params: { name: p.name } });
  };
  const a = state.people[q.a ?? ''];
  const b = state.people[q.b ?? ''];
  const both = raceDrivers(state, team.id).map((x) => x.person);

  if (tone === 'dodge') {
    fame(-0.3);
    return out;
  }
  const effects: Record<PressTopic, Record<Exclude<PressTone, 'dodge'>, () => void>> = {
    win: { calm: () => { board(1.5); crew(2); }, bold: () => { fame(0.9); sponsors(2); }, blame: () => { crew(-2); board(1); } },
    podium: { calm: () => { board(1.5); crew(2); }, bold: () => { fame(0.7); sponsors(1.5); }, blame: () => { driver(a, -3); board(1); } },
    good: { calm: () => { board(1); crew(1.5); }, bold: () => { fame(0.5); sponsors(1); }, blame: () => { crew(-2); board(1); } },
    bad: { calm: () => { board(1.5); crew(1); }, bold: () => { board(-1.5); crew(2); }, blame: () => { for (const p of both) driver(p, -5); board(0.5); } },
    dnf: { calm: () => { driver(a, 3); crew(1); }, bold: () => { crew(2); sponsors(-1.5); }, blame: () => { crew(-5); driver(a, 2); } },
    crash: { calm: () => { driver(a, 2); }, bold: () => { driver(a, 5); if (a) changeConfidence(a, 4); board(-1.5); }, blame: () => { driver(a, -7); board(1); } },
    kept: { calm: () => { crew(3); board(2); }, bold: () => { fame(0.8); }, blame: () => { fame(0.4); sponsors(-1); } },
    broken: { calm: () => { board(2); crew(1.5); }, bold: () => { board(-2); }, blame: () => { for (const p of both) driver(p, -5); crew(-2); } },
    teammates: { calm: () => { if (a && b) changeRelation(state, a.id, b.id, 4); driver(b, 1.5); }, bold: () => { driver(a, 4); driver(b, -4); }, blame: () => { driver(b, -7); board(1); if (a && b) changeRelation(state, a.id, b.id, -4); } },
    rival: { calm: () => { fame(0.2); }, bold: () => { crew(3); sponsors(1); }, blame: () => { fame(0.6); board(-1); changeRelation(state, team.id, q.a!, -12); out.push({ key: 'press.fx.rival.down', params: { name: state.teams[q.a!]!.name } }); } },
    pressure: { calm: () => { board(3); }, bold: () => { board(chance(state.rng, 0.35 + pr / 250) ? 5 : -4); }, blame: () => { board(-6); crew(5); } },
    future: { calm: () => { driver(a, 3); }, bold: () => { driver(a, 6); board(-1); }, blame: () => { driver(a, -6); board(1.5); } },
    next: { calm: () => { board(0.5); crew(1); }, bold: () => { crew(2); fame(0.4); }, blame: () => { crew(-3); board(-1); } },
    money: { calm: () => { board(1); }, bold: () => { crew(3); board(-4, 'profit'); }, blame: () => { sponsors(-3); board(-2); crew(1); } },
  };
  effects[q.topic][tone]();
  if (tone === 'bold' && q.promise > 0) {
    const last = state.results[yearOf(state.date)]?.at(-1);
    if (last) {
      // Aynı toplantıda birden çok söz verilirse en iddialısı geçerlidir.
      const old = state.pressPromise;
      state.pressPromise = { year: yearOf(state.date), round: last.round + 1, position: old?.round === last.round + 1 ? Math.min(old.position, q.promise) : q.promise };
      out.push({ key: 'press.fx.promise', params: { n: q.promise } });
    }
  }
  return out.length > 0 ? out : [{ key: 'press.fx.none' }];
}

const TONE_WORDS: [PressTone, RegExp][] = [
  ['dodge', /yorum (yok|yapm)|sıradaki soru|sonraki soru|cevap verm|no comment|next question/],
  ['calm', /sorumluluk bende|hata ben|haklısın|my (fault|responsibility)|on me\b|you are right/],
  ['blame', /hata|suç|yetersiz|yetmez|beceremed|hayal kırık|kabul edilemez|berbat|hesab|utanç|fault|blame|unacceptable|mistake|not enough|disappoint|terrible/],
  ['bold', /kazan|şampiyon|podyum|geçeceğiz|göreceksiniz|göster|söz ver|en iyi|garanti|win|champion|podium|promise|will see|the best|guarantee/],
  ['calm', /emek|teşekkür|ekip|çalış|adım|sabır|sakin|planımız|bakacağız|inceley|birlikte|thank|team|work|step|patient|plan|together|look into/],
];
export const readTone = (text: string): PressTone | null => {
  const clean = text.toLocaleLowerCase('tr').replace(/i̇/g, 'i');
  // Türkçe küçültme İngilizcedeki büyük I harfini ı yapar; iki biçime de bakılır.
  const plain = text.toLowerCase();
  return TONE_WORDS.find(([, re]) => re.test(clean) || re.test(plain))?.[0] ?? null;
};

function close(ctx: SystemContext): void {
  const { state } = ctx;
  const press = state.press!;
  press.status = 'done';
  const tones = press.questions.flatMap((q) => (q.tone ? [q.tone] : []));
  const count = (t: PressTone): number => tones.filter((x) => x === t).length;
  const main = [...PRESS_TONES].sort((x, y) => count(y) - count(x))[0]!;
  notify(ctx, 'media', 'press.headline.subject', `press.headline.${main}`, { outlet: press.questions[0]!.outlet, team: state.teams[state.playerTeamId]!.name });
}

/** Davetin cevabı. Gelen kutusundaki seçim buraya gelir. */
export function answerInvite(ctx: SystemContext, choice: string): void {
  const { state } = ctx;
  if (state.press?.status !== 'waiting') return;
  if (choice === 'attend') {
    state.press.status = 'open';
    return;
  }
  delete state.press;
  const team = state.teams[state.playerTeamId]!;
  const pr = teamStaff(state, team.id, 'communications')[0]?.skill ?? 40;
  team.reputation = Math.round(clamp(team.reputation + (pr - 55) / 150, 5, 99) * 10) / 10;
}

export const pressSystem: GameSystem = {
  id: 'press',
  onDay(ctx) {
    const { state } = ctx;
    const press = state.press;
    if (!press || press.status === 'done' || press.expires >= state.date) return;
    // Daveti cevapsız bırakmak ya da toplantıyı yarıda kesmek itibar kaybettirir.
    const team = state.teams[state.playerTeamId]!;
    team.reputation = Math.round(clamp(team.reputation - (press.status === 'open' ? 0.4 : 0.2), 5, 99) * 10) / 10;
    delete state.press;
  },
  events: {
    'race:finished': ({ year }, ctx) => {
      const { state } = ctx;
      const race = state.results[year]!.at(-1)!;
      const mine = race.rows.filter((r) => r.teamId === state.playerTeamId);
      if (mine.length === 0) return;
      const best = Math.min(...mine.map((r) => (r.status === 'finished' ? r.position : 99)));
      const given = state.pressPromise;
      delete state.pressPromise;
      let settled: { position: number; kept: boolean } | null = null;
      if (given && given.year === year && given.round === race.round) {
        settled = { position: given.position, kept: best <= given.position };
        const team = state.teams[state.playerTeamId]!;
        const by = settled.kept ? 1 : -1;
        team.reputation = Math.round(clamp(team.reputation + by * 0.8, 5, 99) * 10) / 10;
        for (const m of state.board?.members ?? []) m.confidence = clamp(m.confidence + by * 3, 0, 100);
        for (const x of team.sponsors) x.satisfaction = clamp(x.satisfaction + by * 2, 0, 100);
      }
      if (!settled && best > 3 && !chance(state.rng, 0.6)) return;
      const list = questions(ctx, year, race, settled);
      const expires = addDays(state.date, 5);
      state.press = { gp: race.name, expires, status: 'waiting', questions: list };
      notify(ctx, 'media', 'press.subject', 'press.invite', { gp: { text: race.name }, count: list.length }, {
        kind: 'press', data: {}, expires, choices: (['attend', 'send'] as const).map((id) => ({ id, label: { key: `press.${id}` } })),
      });
    },
  },
  commands: {
    'press/answer': ({ tone, text }, ctx): Message | undefined => {
      const { state } = ctx;
      const q = state.press?.status === 'open' ? state.press.questions.find((x) => !x.tone) : undefined;
      if (!q) return { key: 'error.press' };
      const said = (text ?? '').trim().slice(0, 240);
      const chosen = tone ?? readTone(said);
      if (!chosen || !PRESS_TONES.includes(chosen)) return { key: 'error.pressUnclear' };
      q.effects = respond(ctx, q, chosen);
      q.tone = chosen;
      if (said) q.said = said;
      if (state.press!.questions.every((x) => x.tone)) close(ctx);
      return undefined;
    },
  },
};

export const answerKey = (q: PressQuestion, tone: PressTone): MsgKey => (tone === 'dodge' ? 'press.a.dodge' : `press.a.${q.topic}.${tone}`);
