import { describe, expect, it } from 'vitest';
import type { GameEngine } from '../src/core/engine';
import { findStateProblems } from '../src/database/validate';
import { en } from '../src/i18n/en';
import { strings } from '../src/i18n/strings';
import type { GameState } from '../src/model/game-state';
import { PRESS_TONES, PRESS_TOPICS } from '../src/model/press';
import { createEngine } from '../src/simulation/create-engine';
import { answerKey, readTone } from '../src/simulation/press';
import { game } from './helpers';

const start = (career = 'press-1', team = 'fer'): GameEngine => createEngine(game('principal', career, { existingTeamId: team }));
/** Davet gelene kadar zamanı ilerletir. */
function invited(e: GameEngine, max = 25): void {
  for (let i = 0; i < max && e.state.press?.status !== 'waiting'; i++) expect(e.dispatch('time/advance', { days: 4 }).ok).toBe(true);
  expect(e.state.press?.status).toBe('waiting');
}
const choose = (e: GameEngine, choice: string) => e.dispatch('inbox/choose', { id: e.state.inbox.findLast((m) => m.event?.kind === 'press')!.id, choice });
/** Durumu değiştirilmiş yeni bir motor kurar. */
const edit = (e: GameEngine, change: (s: GameState) => void): GameEngine => {
  const s = structuredClone(e.state) as GameState;
  change(s);
  return createEngine(s);
};
const trust = (s: GameState): number => s.board!.members.reduce((n, m) => n + m.confidence, 0);

describe('basın toplantısı', () => {
  it('her konu ve tonun iki dilde metni vardır', () => {
    const known = { ...strings, ...en } as Record<string, unknown>;
    for (const topic of PRESS_TOPICS) {
      expect(known[`press.q.${topic}`], topic).toBeDefined();
      for (const tone of PRESS_TONES) expect(known[answerKey({ topic, outlet: '', params: {}, promise: 0 }, tone)], `${topic}.${tone}`).toBeDefined();
    }
  });

  it('sorular gerçek yarış sonucundan çıkar', () => {
    const e = start();
    invited(e);
    const s = e.state;
    expect(findStateProblems(s)).toEqual([]);
    const list = s.press!.questions;
    expect(list.length).toBeGreaterThanOrEqual(1);
    expect(list.length).toBeLessThanOrEqual(3);
    expect(new Set(list.map((q) => q.outlet)).size).toBe(list.length);
    const mine = s.results[2026]!.at(-1)!.rows.filter((r) => r.teamId === 'fer').sort((a, b) => a.position - b.position);
    const first = list[0]!;
    if (first.topic === 'win') expect(mine[0]!.position).toBe(1);
    if (first.topic === 'podium') expect([2, 3]).toContain(mine[0]!.position);
    if (first.topic === 'dnf') expect(mine.some((r) => r.status === 'mechanical')).toBe(true);
    if (first.topic === 'crash') expect(mine.some((r) => r.status === 'accident')).toBe(true);
  });

  it('davet kabul edilmeden cevap verilemez; bütün sorular bitince manşet gelir', () => {
    const e = start();
    invited(e);
    expect(e.dispatch('press/answer', { tone: 'calm' }).ok).toBe(false);
    expect(choose(e, 'attend').ok).toBe(true);
    const total = e.state.press!.questions.length;
    for (let i = 0; i < total; i++) expect(e.dispatch('press/answer', { tone: 'calm' }).ok).toBe(true);
    expect(e.state.press!.status).toBe('done');
    expect(e.state.press!.questions.every((q) => q.effects!.length > 0)).toBe(true);
    expect(e.state.inbox.at(-1)!.body.key).toBe('press.headline.calm');
    expect(e.dispatch('press/answer', { tone: 'calm' }).ok).toBe(false);
    expect(findStateProblems(e.state)).toEqual([]);
  });

  it('tonlar gerçekten farklı sonuç verir', () => {
    const base = start();
    invited(base);
    choose(base, 'attend');
    const ask = (tone: 'calm' | 'bold' | 'blame') => {
      const e = edit(base, (s) => { s.press!.questions = [{ topic: 'pressure', outlet: 'Viraj', params: {}, promise: 0 }]; });
      const before = trust(e.state);
      e.dispatch('press/answer', { tone });
      return trust(e.state) - before;
    };
    expect(ask('calm')).toBeGreaterThan(0);
    expect(ask('blame')).toBeLessThan(0);
    const driver = Object.values(base.state.people).find((p) => p.name === 'Charles Leclerc')!;
    const e = edit(base, (s) => { s.press!.questions = [{ topic: 'future', outlet: 'Viraj', params: { driver: driver.name }, promise: 0, a: driver.id }]; });
    e.dispatch('press/answer', { tone: 'blame' });
    expect(e.state.people[driver.id]!.morale).toBeLessThan(driver.morale);
  });

  it('verilen söz sonraki yarışta sınanır', () => {
    const base = start();
    invited(base);
    choose(base, 'attend');
    const promise = (position: number): GameEngine => {
      const e = edit(base, (s) => { s.press!.questions = [{ topic: 'bad', outlet: 'Viraj', params: { position: 9 }, promise: position }]; });
      e.dispatch('press/answer', { tone: 'bold' });
      const round = e.state.results[2026]!.length;
      expect(e.state.pressPromise).toEqual({ year: 2026, round: round + 1, position });
      while (e.state.results[2026]!.length === round) e.dispatch('time/advance', { days: 1 });
      return e;
    };
    const kept = promise(22);
    const best = Math.min(...kept.state.results[2026]!.at(-1)!.rows.filter((r) => r.teamId === 'fer' && r.status === 'finished').map((r) => r.position));
    expect(best).toBeLessThanOrEqual(22);
    expect(kept.state.press!.questions[0]!.topic).toBe('kept');
    const broken = promise(0 + 1);
    const won = broken.state.results[2026]!.at(-1)!.rows[0]!.teamId === 'fer';
    expect(broken.state.press!.questions[0]!.topic).toBe(won ? 'kept' : 'broken');
    if (!won) expect(trust(broken.state)).toBeLessThan(trust(kept.state));
  });

  it('cevapsız davet ve yarım kalan toplantı kapanır', () => {
    for (const attend of [false, true]) {
      const e = start();
      invited(e);
      if (attend) choose(e, 'attend');
      const before = e.state.teams.fer!.reputation;
      const left = e.state.press!.expires;
      while (e.state.date <= left) e.dispatch('time/advance', { days: 1 });
      expect(e.state.press).toBeUndefined();
      expect(e.state.teams.fer!.reputation).toBeLessThan(before);
    }
  });

  it('basın sorumlusu gönderilince toplantı açılmaz', () => {
    const e = start();
    invited(e);
    expect(choose(e, 'send').ok).toBe(true);
    expect(e.state.press).toBeUndefined();
  });

  it('serbest metnin tonu iki dilde anlaşılır, anlaşılmayan geri çevrilir', () => {
    expect(readTone('Ekip çok çalıştı, teşekkür ederim')).toBe('calm');
    expect(readTone('GELECEK YARIŞI KAZANACAĞIZ')).toBe('bold');
    expect(readTone('I will win the next race')).toBe('bold');
    expect(readTone('Pilotların hatası, kabul edilemez')).toBe('blame');
    expect(readTone('Haklısınız, sorumluluk bende')).toBe('calm');
    expect(readTone('Yorum yok')).toBe('dodge');
    expect(readTone('NO COMMENT')).toBe('dodge');
    expect(readTone('mavi masa')).toBeNull();
    const e = start();
    invited(e);
    choose(e, 'attend');
    const r = e.dispatch('press/answer', { text: 'mavi masa' });
    expect(r).toMatchObject({ ok: false, reason: { key: 'error.pressUnclear' } });
    expect(e.dispatch('press/answer', { text: 'Ekibe teşekkür ederim' }).ok).toBe(true);
    expect(e.state.press!.questions[0]).toMatchObject({ tone: 'calm', said: 'Ekibe teşekkür ederim' });
  });

  it('bozuk basın kaydı yakalanır', () => {
    const e = start();
    invited(e);
    const s = structuredClone(e.state) as GameState;
    (s.press!.questions[0] as { topic: string }).topic = 'yok';
    expect(findStateProblems(s)).toContain('press');
  });
});
