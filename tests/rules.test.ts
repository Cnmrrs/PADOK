import { describe, expect, it } from 'vitest';
import { applyRules, circuitCatalogue, rulesOfSeason, roundsOf } from '../src/data/custom-rules';
import { CIRCUITS } from '../src/data/circuits';
import { getSeasonPack } from '../src/data/seasons';
import { findStateProblems } from '../src/database/validate';
import { cleanRules, parsePoints, parseRuleFile, ruleFile, type CustomRules } from '../src/model/rules';
import { MODERN_ERA } from '../src/model/season';
import { strategyOptions } from '../src/race/strategy';
import { createEngine } from '../src/simulation/create-engine';
import { testingShare } from '../src/simulation/development';
import { costCap } from '../src/simulation/finance';
import { createGame } from '../src/simulation/new-game';
import { validPlan } from '../src/simulation/weekend';
import { teamStandings } from '../src/simulation/standings';
import { game, input } from './helpers';

const start = (rules: CustomRules, seed = 'r', year = 2026) => createEngine(createGame({ ...input({ mode: 'sandbox', seasonYear: year, rules }), existingTeamId: year === 2026 ? 'fer' : 'ferrari' }, seed));
const short: CustomRules = { name: 'Üç Kıta Kupası', rounds: [{ layout: 'IST', sprint: true }, { layout: 'MCO', sprint: false }, { layout: 'IST', sprint: false }] };

describe('kural düzenleyici', () => {
  it('değişmeyen kurallar gerçek veride kalır, değişen kurgu olur', () => {
    const base = getSeasonPack(2026);
    expect(applyRules(base, undefined)).toBe(base);
    expect(applyRules(base, { racePoints: [...base.rules.racePoints.value], vsc: true, testDays: 3, tunnel: 'ranked', rounds: roundsOf(base) })).toEqual(base);
    const p = applyRules(base, { racePoints: [10, 6, 4], tyres: 'free' });
    expect(p.rules.racePoints).toEqual({ value: [10, 6, 4], provenance: 'fictional' });
    expect(p.rules.sprintPoints).toEqual(base.rules.sprintPoints);
    expect(p.rules.era).toEqual({ ...MODERN_ERA, tyres: 'free' });
    expect(base.rules.era).toBeUndefined();
  });

  it('bozuk ve sınır dışı setleri reddeder', () => {
    for (const bad of [null, [], { racePoints: [] }, { racePoints: [0, 0] }, { racePoints: [1.5] }, { racePoints: 'x' }, { tyres: 'x' }, { failure: NaN }, { failure: 9 }, { costCapUsd: 5 }, { testDays: 40 }, { rounds: [] }, { rounds: Array(3).fill({ layout: 'constructor', sprint: true }) }, { rounds: Array(3).fill({ layout: 'MCO' }) }]) expect(cleanRules(bad), JSON.stringify(bad)).toBeNull();
    expect(cleanRules({ name: '  a  b ', extra: 1 })).toEqual({ name: 'a b' });
    expect(parsePoints('25, 18 15;12')).toEqual([25, 18, 15, 12]);
    expect(parsePoints('25, x')).toBeNull();
    expect(parsePoints('')).toEqual([]);
    expect(parseRuleFile(ruleFile(short))).toEqual(short);
    expect(parseRuleFile('{"app":"padok-design"}')).toBeNull();
    expect(parseRuleFile('{')).toBeNull();
  });

  it('batarya yoksa sollama modu da kapanır', () => {
    expect(applyRules(getSeasonPack(2026), { battery: false }).rules.overtakingAid.value).toBe('none');
    expect(applyRules(getSeasonPack(2026), { battery: false, aid: 'drs' }).rules.overtakingAid.value).toBe('drs');
  });

  it('takvim çakışmadan ve sırayla kurulur', () => {
    const all = circuitCatalogue();
    expect(new Set(all.map((c) => c.layout)).size).toBe(all.length);
    for (const year of [2000, 2026, 2031]) {
      for (const n of [3, 24, 30]) {
        const w = applyRules(getSeasonPack(year), { rounds: Array.from({ length: n }, (_, i) => ({ layout: all[i % all.length]!.layout, sprint: i % 2 === 0 })) }).weekends;
        expect(w).toHaveLength(n);
        expect(new Set(w.map((x) => x.id)).size).toBe(n);
        expect(w.every((x, i) => x.round === i + 1 && new Date(x.race).getUTCDay() === 0 && x.race < `${year}-12-05` && (i === 0 || x.start > w[i - 1]!.race))).toBe(true);
      }
    }
    const names = Object.fromEntries(all.map((c) => [c.layout, c.name.en]));
    expect(names.SEP).toBe('Malaysian GP');
    expect(names.IST).toBe('Turkish GP');
  });

  it('her kural karışımında her pistte geçerli bir strateji vardır', () => {
    for (const refuelling of [true, false]) for (const tyres of ['two', 'free', 'one-set'] as const) for (const tyreLife of [0.5, 1, 2]) {
      const era = { ...MODERN_ERA, refuelling, tyres, tyreLife };
      for (const c of Object.values(CIRCUITS)) {
        const options = strategyOptions(c, c.laps, 1, era);
        expect(options.length, `${c.code} ${refuelling} ${tyres} ${tyreLife}`).toBeGreaterThan(0);
        expect(options.every((o) => validPlan(o.plan, c.laps, era)), `${c.code} ${refuelling} ${tyres}`).toBe(true);
      }
    }
  });

  it('kısa şampiyona sonuna kadar oynanır ve ertesi yıl sürer', () => {
    const e = start({ ...short, racePoints: [10, 6, 4], sprintPoints: [5], finalRaceMultiplier: 3, fastestLapPoint: false, refuelling: true, tyres: 'free', qualifying: 'hour', aid: 'none' });
    expect(findStateProblems(e.state)).toEqual([]);
    while (e.state.date < '2027-01-01') { const r = e.dispatch('time/advance', { until: 'nextWeekend' }); expect(r.ok).toBe(true); }
    const s = e.state;
    expect(s.results[2026]).toHaveLength(3);
    expect(teamStandings(s, 2026).reduce((n, x) => n + x.points, 0)).toBe(20 + 5 + 20 + 60);
    expect(s.seasons[2027]!.weekends.map((w) => w.code)).toEqual(['IST', 'MCO', 'IST']);
    expect(s.seasons[2027]!.title).toBe('Üç Kıta Kupası');
    expect(findStateProblems(s)).toEqual([]);
  }, 60_000);

  it('uç kurallarla da sezon biter', () => {
    const e = start({ rounds: [{ layout: 'SPA', sprint: true }, { layout: 'MNZ', sprint: true }, { layout: 'MCO', sprint: true }], tyres: 'one-set', failure: 4, tyreLife: 0.5, battery: false, vsc: false, sprintSetsGrid: true, qualifying: 'single-lap', costCapUsd: 0, testDays: 8 }, 'x', 2005);
    while (e.state.date < '2006-01-01') expect(e.dispatch('time/advance', { until: 'nextWeekend' }).ok).toBe(true);
    expect(e.state.results[2005]!.every((r) => r.rows.length === 20 && r.sprint)).toBe(true);
    expect(findStateProblems(e.state)).toEqual([]);
  }, 60_000);

  it('bütçe sınırı ve tünel hakkı oyunda uygulanır', () => {
    const s = start({ costCapUsd: 90_000_000, tunnel: 'equal' }).state;
    expect(costCap(s, 2026)).toBe(90_000_000);
    expect(testingShare(s, 'fer')).toBe(1);
    expect(costCap(start({ costCapUsd: 0 }).state, 2026)).toBe(Infinity);
    expect(testingShare(start({ tunnel: 'ranked' }, 'r', 2008).state, 'ferrari')).toBeLessThan(0.9);
    expect(costCap(start({ costCapUsd: 90_000_000 }, 'r', 2023).state, 2023)).toBe(90_000_000);
  });

  it('başka bir sezonun kuralları kopyalanır', () => {
    const p = applyRules(getSeasonPack(2026), rulesOfSeason(2008, false));
    const old = getSeasonPack(2008).rules;
    expect(p.rules.racePoints.value).toEqual(old.racePoints.value);
    expect({ ...p.rules.era, stationary: 0, capScale: 1 }).toEqual({ ...old.era, stationary: 0, capScale: 1 });
    expect(p.weekends).toHaveLength(getSeasonPack(2026).weekends.length);
    expect(applyRules(getSeasonPack(2026), rulesOfSeason(2026, true))).toEqual(getSeasonPack(2026));
  });

  it('yalnızca Serbest modda ve gelecek sezondan başlayarak değişir', () => {
    expect(createEngine(game('owner')).dispatch('sandbox/setRules', { rules: { tyres: 'free' } }).ok).toBe(false);
    const e = createEngine(game('sandbox'));
    expect(e.dispatch('sandbox/setRules', { rules: { failure: 99 } }).ok).toBe(false);
    expect(e.dispatch('sandbox/setRules', { rules: short }).ok).toBe(true);
    expect(e.state.seasons[2026]).toEqual(getSeasonPack(2026));
    expect(e.state.customRules).toEqual(short);
    e.dispatch('sandbox/setRules', { rules: null });
    expect(e.state.customRules).toBeUndefined();
  });
});
