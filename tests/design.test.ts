import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { DesignStore, HISTORY_MAX } from '../src/database/design-store';
import { findStateProblems } from '../src/database/validate';
import { cleanDesign, cleanLook, defaultKit, designFile, helmetOf, kitOf, lookOf, MAX_IMAGE_CHARS, MAX_LAYERS, parseDesignFile, type DecalLayer, type Look } from '../src/model/design';
import type { GameState } from '../src/model/game-state';
import { teamStrength } from '../src/simulation/market';
import { createEngine } from '../src/simulation/create-engine';
import { game } from './helpers';

const PIXEL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const layer = (id: string, more: Partial<DecalLayer> = {}): DecalLayer => ({ id, kind: 'bar', x: 50, y: 50, size: 10, turn: 0, color: '#ffffff', ...more });
const look = (more: Partial<Look> = {}): Look => ({ pattern: 'stripe', finish: 'gloss', accent: '#f0b429', logoShape: 'shield', logoSymbol: 'star', logoText: 'PDK', primary: '#0b3d2e', secondary: '#f1f1ee', kit: defaultKit('#0b3d2e', '#f1f1ee', '#f0b429'), ...more });

describe('tasarım modeli', () => {
  it('eski kayıtlardaki kitsiz tasarım geçerlidir ve takım renklerinden türetilir', () => {
    const e = createEngine(game('principal', 'design-old', { existingTeamId: 'fer' }));
    const t = e.state.teams.fer!;
    expect(t.design.kit).toBeUndefined();
    expect(findStateProblems(e.state)).toEqual([]);
    expect(kitOf(t).suit.base).toBe(t.primaryColor);
  });

  it('geçersiz değerler geri çevrilir, bilinmeyen alanlar atılır', () => {
    expect(cleanLook({ ...look(), hile: 1 })).toEqual(look());
    expect(cleanLook(look({ primary: 'red' }))).toBeNull();
    expect(cleanLook(look({ secondary: '#0b3d2e' }))).toBeNull();
    expect(cleanDesign({ ...look(), pattern: 'yok' })).toBeNull();
    expect(cleanDesign(look({ layers: [layer('a', { x: 140 })] }))).toBeNull();
    expect(cleanDesign(look({ layers: [layer('a'), layer('a')] }))).toBeNull();
    expect(cleanDesign(look({ layers: Array.from({ length: MAX_LAYERS + 1 }, (_, i) => layer(`l${i}`)) }))).toBeNull();
  });

  it('yalnızca küçük ve nokta tabanlı resimler alınır', () => {
    const image = (src: string) => cleanDesign(look({ layers: [layer('a', { kind: 'image', image: src })] }));
    expect(image(PIXEL)?.layers?.[0]?.image).toBe(PIXEL);
    expect(image('data:image/svg+xml;base64,PHN2Zy8+')).toBeNull();
    expect(image('https://example.com/a.png')).toBeNull();
    expect(image(`data:image/png;base64,${'A'.repeat(MAX_IMAGE_CHARS)}`)).toBeNull();
    expect(cleanDesign(look({ layers: ['a', 'b', 'c', 'd'].map((id) => layer(id, { kind: 'image', image: PIXEL })) }))).toBeNull();
  });

  it('pilotun kendi kaskı takım kaskının önüne geçer', () => {
    const own = { base: '#ff0000', accent: '#00ff00', visor: '#000000', pattern: 'rays' as const };
    const kit = { ...defaultKit('#000000', '#ffffff', '#ff00ff'), driverHelmets: { ali: own } };
    expect(helmetOf(kit, 'ali')).toEqual(own);
    expect(helmetOf(kit, 'veli')).toEqual(kit.helmet);
  });

  it('dosyaya aktarılan tasarım aynen geri gelir, özel kasklar dışarı çıkmaz', () => {
    const l = look({ layers: [layer('a', { kind: 'text', text: 'PADOK' })] });
    l.kit!.driverHelmets = { gizli: l.kit!.helmet };
    const text = designFile('Deneme', l);
    expect(text).not.toContain('gizli');
    const { driverHelmets: _own, ...kit } = l.kit!;
    expect(parseDesignFile(text)).toEqual({ name: 'Deneme', look: { ...l, kit } });
    for (const bad of ['', '{}', 'null', JSON.stringify({ app: 'padok-design', version: 1, name: 'x', look: { primary: 1 } })]) expect(parseDesignFile(bad)).toBeNull();
  });
});

describe('oyundaki tasarım', () => {
  it('kaydedilen tasarım durumda kalır ve hıza etki etmez', () => {
    const e = createEngine(game('principal', 'design-save', { existingTeamId: 'fer' }));
    const before = teamStrength(e.state, 'fer');
    const { primary: _p, secondary: _s, ...design } = lookOf(e.state.teams.fer!);
    design.layers = [layer('a', { kind: 'number' })];
    design.kit!.garage.wall = '#112233';
    expect(e.dispatch('team/updateDesign', design).ok).toBe(true);
    expect(e.state.teams.fer!.design).toEqual(design);
    expect(teamStrength(e.state, 'fer')).toBe(before);
    expect(findStateProblems(e.state)).toEqual([]);
    expect(e.dispatch('team/updateDesign', { ...design, accent: 'mavi' })).toMatchObject({ ok: false, reason: { key: 'error.design' } });
  });

  it('aynı sezon farklı tasarımla aynı sonuçları verir', () => {
    const run = (paint: boolean) => {
      const e = createEngine(game('principal', 'design-race', { existingTeamId: 'fer' }));
      if (paint) {
        const { primary: _p, secondary: _s, ...d } = lookOf(e.state.teams.fer!);
        e.dispatch('team/updateDesign', { ...d, pattern: 'blocks', finish: 'carbon', layers: [layer('a')] });
      }
      for (let i = 0; i < 25 && !e.state.results[2026]?.length; i++) e.dispatch('time/advance', { days: 5 });
      return e.state.results[2026]![0]!.rows.map((r) => [r.driverId, r.gap, r.points]);
    };
    expect(run(true)).toEqual(run(false));
  });

  it('bozuk tasarım taşıyan kayıt yakalanır', () => {
    const s = structuredClone(createEngine(game('principal', 'design-bad', { existingTeamId: 'fer' })).state) as GameState;
    s.teams.fer!.design.layers = [layer('a', { kind: 'image', image: 'javascript:alert(1)' })];
    expect(findStateProblems(s)).toContain('teams.fer.lists');
  });
});

describe('tasarım kitaplığı', () => {
  it('ekler, listeler, siler', async () => {
    const store = new DesignStore('test-lib');
    expect(await store.save('Bir', look())).toBe(true);
    await store.save('İki', look({ pattern: 'fade' }), new Date(Date.now() + 1000));
    const list = await store.library();
    expect(list.map((x) => x.name)).toEqual(['İki', 'Bir']);
    await store.remove(list[0]!.id);
    expect((await store.library()).map((x) => x.name)).toEqual(['Bir']);
  });

  it('geçmiş ilk hâli de saklar, takım başına ayrıdır ve sınırlıdır', async () => {
    const store = new DesignStore('test-history');
    const of = (n: number): Look => look({ accent: `#0000${(16 + n).toString(16)}` });
    await store.remember('a', { name: '', look: of(0) }, { name: '1', look: of(1) });
    expect((await store.history('a')).map((x) => x.name)).toEqual(['1', '']);
    await store.remember('a', { name: '', look: of(1) }, { name: 'aynı', look: of(1) });
    expect(await store.history('a')).toHaveLength(2);
    for (let i = 2; i < 20; i++) await store.remember('a', { name: '', look: of(i - 1) }, { name: String(i), look: of(i) });
    const all = await store.history('a');
    expect(all).toHaveLength(HISTORY_MAX);
    expect(all[0]!.name).toBe('19');
    expect(await store.history('b')).toEqual([]);
    expect(await store.library()).toEqual([]);
  });
});
