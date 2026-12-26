import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { Session } from '../src/app/session';
import type { AutosaveMode } from '../src/app/settings';
import { decodeState, encodeState } from '../src/database/codec';
import { checksum } from '../src/database/checksum';
import { migrate, type Migrations } from '../src/database/migrations';
import { SaveRepository } from '../src/database/save-repository';
import { createEngine } from '../src/simulation/create-engine';
import type { GameState } from '../src/model/game-state';
import { game } from './helpers';

let repo: SaveRepository;
let dbName: string;
let n = 0;
beforeEach(() => {
  dbName = `test-${++n}`;
  repo = new SaveRepository(dbName);
});

const at = (state: GameState, date: string): GameState => {
  const e = createEngine(state);
  while (e.state.date < date) e.dispatch('time/advance', { days: 1 });
  return e.state as GameState;
};

/** Diskteki veriyi depo katmanını atlayarak bozar. */
async function corrupt(id: string, alsoPrevious = false): Promise<void> {
  const db = await new Promise<IDBDatabase>((ok, no) => {
    const r = indexedDB.open(dbName);
    r.onsuccess = () => ok(r.result);
    r.onerror = () => no(r.error);
  });
  await new Promise<void>((ok) => {
    const tx = db.transaction('data', 'readwrite');
    const store = tx.objectStore('data');
    const get = store.get(id);
    get.onsuccess = () => {
      const row = get.result as { payload: string; previous?: { payload: string } };
      row.payload = row.payload.slice(0, 100);
      if (alsoPrevious && row.previous) row.previous.payload = 'x';
      store.put(row);
    };
    tx.oncomplete = () => ok();
  });
  db.close();
}

describe('kayıt deposu', () => {
  it('kaydeder, listeler, birebir geri yükler ve siler', async () => {
    const state = at(game('principal'), '2026-05-01');
    const meta = await repo.saveManual(state, '  Mayıs   başı ');
    expect(meta).toMatchObject({ name: 'Mayıs başı', kind: 'manual', summary: { teamName: 'Forece Turkiye', date: '2026-05-01' } });
    expect(await repo.load(meta.id)).toEqual({ state, recovered: false });
    await repo.rename(meta.id, 'Yeni ad');
    expect((await repo.list())[0]!.name).toBe('Yeni ad');
    await repo.delete(meta.id);
    expect(await repo.list()).toEqual([]);
    await expect(repo.load(meta.id)).rejects.toMatchObject({ code: 'notFound' });
  });

  it('elle kayıtlar birbirini ezmez, hızlı kayıt tek kalır', async () => {
    await repo.saveManual(game(), 'A');
    await repo.saveManual(game(), 'A');
    await repo.saveQuick(game());
    await repo.saveQuick(game());
    expect((await repo.list()).map((m) => m.kind).sort()).toEqual(['manual', 'manual', 'quick']);
  });

  it('otomatik kayıt son üç oyun ayını ayrı tutar', async () => {
    let s = game();
    for (const d of ['2026-01-05', '2026-01-20', '2026-02-10', '2026-03-10', '2026-04-10', '2026-04-15']) {
      s = at(s, d);
      await repo.saveAuto(s);
    }
    expect((await repo.list()).map((m) => m.summary.date)).toEqual(['2026-04-15', '2026-03-10', '2026-02-10']);
  });

  it('farklı kariyerlerin otomatik kayıtları karışmaz', async () => {
    await repo.saveAuto(game('owner', 'a'));
    await repo.saveAuto(game('owner', 'b'));
    expect(await repo.list()).toHaveLength(2);
  });

  it('bozulan kayıtta önceki sürüme döner', async () => {
    const first = game();
    const meta = await repo.saveManual(first, 'K');
    await repo.saveManual(at(first, '2026-02-01'), 'K', meta.id);
    await corrupt(meta.id);
    expect(await repo.health(meta.id)).toBe('recoverable');
    const loaded = await repo.load(meta.id);
    expect(loaded).toMatchObject({ recovered: true, state: { date: '2026-01-01' } });
  });

  it('bozuk sürümü "önceki sağlam sürüm" olarak saklamaz', async () => {
    const meta = await repo.saveManual(game(), 'K');
    await repo.saveManual(at(game(), '2026-02-01'), 'K', meta.id);
    await corrupt(meta.id);
    await repo.saveManual(at(game(), '2026-03-01'), 'K', meta.id);
    await corrupt(meta.id);
    expect((await repo.load(meta.id)).state.date).toBe('2026-01-01');
  });

  it('tamamen bozuksa aynı kariyerin sağlam kaydını önerir', async () => {
    const bad = await repo.saveManual(game(), 'Bozuk');
    const good = await repo.saveAuto(game());
    await repo.saveAuto(game('owner', 'other'));
    await corrupt(bad.id, true);
    await expect(repo.load(bad.id)).rejects.toMatchObject({ code: 'corrupt' });
    expect((await repo.findAlternative(bad.id))?.id).toBe(good.id);
  });
});

describe('yedek dosyası', () => {
  it('dışa aktarılan yedek başka bir veritabanında aynen açılır', async () => {
    const state = at(game('sandbox'), '2026-03-20');
    const meta = await repo.saveManual(state, 'Yedek');
    const { fileName, text } = await repo.exportBackup(meta.id);
    expect(fileName).toBe('padok-forece-turkiye-2026-03-20.json');
    const other = new SaveRepository(`${dbName}-other`);
    const imported = await other.importBackup(text);
    expect(imported.name).toBe('Yedek');
    expect((await other.load(imported.id)).state).toEqual(state);
  });

  it('Türkçe harfli takım adından düzgün dosya adı üretir', async () => {
    const s = game();
    s.teams.t1!.name = 'Işıklı Türkiye Göç';
    const { fileName } = await repo.exportBackup((await repo.saveManual(s, 'x')).id);
    expect(fileName).toBe('padok-isikli-turkiye-goc-2026-01-01.json');
  });

  it.each([
    ['json olmayan', 'merhaba', 'notABackup'],
    ['başka bir json', '{"a":1}', 'notABackup'],
    ['null', 'null', 'notABackup'],
    ['yükü eksik', '{"format":"padok-backup","formatVersion":1}', 'corrupt'],
    ['daha yeni biçim', '{"format":"padok-backup","formatVersion":2}', 'newerVersion'],
  ])('%s dosyayı reddeder', async (_label, text, code) => {
    await expect(repo.importBackup(text)).rejects.toMatchObject({ code });
    expect(await repo.list()).toEqual([]);
  });

  it('özeti tutsa bile yapısı bozuk veriyi reddeder', async () => {
    const breakers: ((s: GameState) => void)[] = [
      (s) => { s.playerTeamId = 'yok'; },
      (s) => { s.playerTeamId = '__proto__'; },
      (s) => { s.date = '2026-02-31'; },
      (s) => { s.seasons = {}; },
      (s) => { s.finances.t1!.cash = 'çok' as never; },
      (s) => { s.teams.t1!.primaryColor = 'url(x)'; },
      (s) => { s.inbox[0]!.body.params = { a: { money: 'x' } as never }; },
    ];
    for (const breakIt of breakers) {
      const s = game();
      breakIt(s);
      const payload = JSON.stringify(s);
      expect(() => decodeState({ payload, checksum: checksum(payload) })).toThrow();
    }
  });
});

describe('sürüm taşıma', () => {
  it('adımları sırayla uygular, eksik adımı ve yeni sürümü reddeder', () => {
    const steps: Migrations = { 1: (s) => ({ ...s, a: 1 }), 2: (s) => ({ ...s, b: (s.a as number) + 1 }) };
    expect(migrate({ schemaVersion: 1 }, steps, 3)).toEqual({ schemaVersion: 3, a: 1, b: 2 });
    expect(() => migrate({ schemaVersion: 1 }, {}, 2)).toThrow();
    expect(() => migrate({ schemaVersion: 9 }, steps, 3)).toThrow(expect.objectContaining({ code: 'newerVersion' }));
    expect(() => migrate({}, steps, 3)).toThrow(expect.objectContaining({ code: 'corrupt' }));
  });

  it('kodlama ve çözme durumu değiştirmez', () => {
    const s = at(game('principal'), '2027-02-01');
    expect(decodeState(encodeState(s))).toEqual(s);
  });
});

describe('oturum', () => {
  const settle = async (s: Session): Promise<void> => {
    for (let i = 0; i < 200 && s.status === 'saving'; i++) await new Promise((r) => setTimeout(r, 5));
  };
  const session = (mode: AutosaveMode): Session => new Session(repo, () => mode);

  it('art arda komutlarda en son durumu otomatik kaydeder', async () => {
    const s = session('always');
    s.startNew(game());
    for (let i = 0; i < 20; i++) s.dispatch('time/advance', { days: 1 });
    await settle(s);
    expect(s.dirty).toBe(false);
    expect((await repo.list())[0]!.summary.date).toBe('2026-01-21');
  });

  it('kapalıyken kaydetmez ve kaydedilmemiş durumu bildirir', async () => {
    const s = session('off');
    s.startNew(game());
    s.dispatch('time/advance', { days: 1 });
    expect(s.dirty).toBe(true);
    expect(await repo.list()).toEqual([]);
    await s.saveQuick();
    expect([s.dirty, s.status]).toEqual([false, 'saved']);
  });

  it('aylık kipte yalnızca ay değişince kaydeder', async () => {
    const s = session('monthly');
    s.resume(at(game(), '2026-01-30'));
    s.dispatch('time/advance', { days: 1 });
    expect(s.status).toBe('unsaved');
    s.dispatch('time/advance', { days: 1 });
    await settle(s);
    expect((await repo.list())[0]!.summary.date).toBe('2026-02-01');
  });
});
