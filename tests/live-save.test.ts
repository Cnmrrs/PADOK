import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { Session } from '../src/app/session';
import { decodeState, encodeState } from '../src/database/codec';
import { SaveRepository } from '../src/database/save-repository';
import { findStateProblems } from '../src/database/validate';
import type { GameState } from '../src/model/game-state';
import { createEngine } from '../src/simulation/create-engine';
import { createGame } from '../src/simulation/new-game';
import { LiveRace, onAir, raceOnAir, raceStarted } from '../src/ui/race/live';
import { input } from './helpers';

function ready(year: number, seed: string) {
  const e = createEngine(createGame(input({ mode: 'principal', existingTeamId: year === 2005 ? 'minardi' : 'haa', seasonYear: year }), seed));
  while (!e.state.weekend) expect(e.dispatch('time/advance', { until: 'nextWeekend' }).ok).toBe(true);
  e.dispatch('weekend/assistant', {});
  while (e.state.weekend!.stage !== 'race' && e.state.weekend!.stage !== 'sprint') expect(e.dispatch('weekend/qualify', { risk: {} }).ok).toBe(true);
  return e;
}
const run = (race: LiveRace, ticks: number): void => {
  race.playing = true;
  race.speed = 1;
  race.slowOnEvents = false;
  const until = race.sim.tick + ticks;
  while (race.sim.tick < until && !race.sim.finished) race.advance(0.25);
};
const picture = (r: LiveRace): string => JSON.stringify([r.sim.tick, r.sim.flag, r.sim.wetness, r.sim.log, r.sim.events, r.sim.cars.map(({ input: _i, ...c }) => c)]);
const through = async (s: GameState): Promise<GameState> => decodeState(JSON.parse(JSON.stringify(encodeState(s))) as never);

describe('yarıda kalan yarış', () => {
  for (const [year, seed] of [[2026, 'yarim-1'], [2005, 'yarim-2']] as const) {
    it(`${year}: kayıttan aynı an, aynı devam ve aynı sonuç çıkar`, async () => {
      const e = ready(year, seed);
      const race = new LiveRace(e.state, e.state.weekend!);
      const [a, b] = [...race.mine] as [string, string];
      run(race, 400);
      race.order(a, { kind: 'pace', value: 1 });
      run(race, 900);
      race.order(b, { kind: 'pit', compound: race.suggestCompound(b) });
      race.order(a, { kind: 'autoPit', value: false });
      expect(race.sim.log.length).toBeGreaterThan(0);
      expect(e.dispatch('weekend/checkpoint', race.checkpoint()!).ok).toBe(true);

      const saved = await through(e.state);
      expect(findStateProblems(saved)).toEqual([]);
      const back = new LiveRace(saved, saved.weekend!);
      expect(back.checkpoint()).toBeNull();
      expect(picture(back)).toBe(picture(race));
      expect(back.radio).toEqual(race.radio);

      for (const r of [race, back]) {
        run(r, 300);
        r.order(a, { kind: 'pace', value: -1 });
        r.skipToEnd();
      }
      expect(picture(back)).toBe(picture(race));

      const other = createEngine(saved);
      expect(e.dispatch('weekend/finish', { log: [...race.sim.log] }).ok).toBe(true);
      expect(other.dispatch('weekend/finish', { log: [...back.sim.log] }).ok).toBe(true);
      expect(other.state).toEqual(e.state);
      expect(e.state.weekend?.live).toBeUndefined();
    });
  }

  it('yarış sürerken değişen plan ve kadro, süren yarışı bozmaz', () => {
    const e = ready(2026, 'yarim-3');
    const race = new LiveRace(e.state, e.state.weekend!);
    const id = [...race.mine][0]!;
    run(race, 200);
    e.dispatch('weekend/checkpoint', race.checkpoint()!);
    const laps = race.input.laps;
    expect(e.dispatch('weekend/setPlan', { driverId: id, plan: [{ compound: 'hard', until: laps - 6 }, { compound: 'soft', until: laps }] }).ok).toBe(true);
    race.skipToEnd();
    e.dispatch('weekend/checkpoint', race.checkpoint()!);
    e.dispatch('weekend/finish', { log: [...race.sim.log] });
    expect(e.state.results[2026]!.at(-1)!.rows.map((r) => r.driverId)).toEqual(race.sim.classify([25], false).rows.map((r) => r.driverId));
  });

  it('bozuk yarış kaydı yüklenmez, başlamamış yarış kaydedilmez', () => {
    const e = ready(2026, 'yarim-4');
    const race = new LiveRace(e.state, e.state.weekend!);
    expect(race.checkpoint()).toBeNull();
    expect(e.dispatch('weekend/checkpoint', { tick: 0, log: [], radio: [], refused: [] }).ok).toBe(false);
    run(race, 50);
    e.dispatch('weekend/checkpoint', race.checkpoint()!);
    for (const spoil of [
      (l: Record<string, unknown>) => { l.tick = 'x'; },
      (l: Record<string, unknown>) => { l.log = [{ tick: 1, driverId: 'a', order: { kind: 'turbo', value: 1 } }]; },
      (l: Record<string, unknown>) => { (l.input as { cars: { driverId: string }[] }).cars[0]!.driverId = 'yok'; },
      (l: Record<string, unknown>) => { delete l.radio; },
    ]) {
      const s = structuredClone(e.state) as GameState;
      spoil(s.weekend!.live as unknown as Record<string, unknown>);
      expect(findStateProblems(s)).toEqual(['weekend.live']);
    }
  });

  it('elle kayıt süren yarışı da yazar ve ekranı yeniden çizdirmez', async () => {
    const e = ready(2026, 'yarim-5');
    const repo = new SaveRepository();
    const session = new Session(repo, () => 'off');
    session.resume(e.state as GameState);
    const race = (onAir.race = new LiveRace(e.state, e.state.weekend!));
    run(race, 120);
    let drawn = 0;
    session.onStateChange = () => { drawn++; };
    session.beforeSave = () => {
      const data = raceOnAir(session.state!)?.checkpoint();
      if (data && session.dispatch('weekend/checkpoint', data, { quiet: true }).ok) race.saved();
    };
    const meta = await session.saveQuick();
    expect([drawn, session.dirty]).toEqual([0, false]);
    onAir.race = null;
    const { state } = await repo.load(meta.id);
    expect(raceStarted(state)).toBe(true);
    expect(new LiveRace(state, state.weekend!).sim.tick).toBe(race.sim.tick);
  });
});
