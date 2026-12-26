import { cleanLook, DESIGN_NAME_MAX, shareable, type Look } from '../model/design';
import { openDatabase, req, transact } from './idb';

/** Kariyerlerden bağımsız tasarım kitaplığı ve kariyer başına sürüm geçmişi. Kayıt dosyalarını büyütmemek için ayrı durur. */
export interface DesignEntry {
  id: string;
  kind: 'saved' | 'history';
  /** Kitaplıkta boş, geçmişte kariyerin ve takımın kimliği */
  owner: string;
  name: string;
  /** Gerçek zaman, ISO */
  at: string;
  /** Aynı anda yazılanların sırası */
  order: number;
  look: Look;
}
export const HISTORY_MAX = 12;
export const LIBRARY_MAX = 60;

export class DesignStore {
  #db: Promise<IDBDatabase> | null = null;
  readonly #name: string;
  constructor(name = 'padok-designs') { this.#name = name; }

  #open(): Promise<IDBDatabase> {
    this.#db ??= openDatabase(this.#name, () => { this.#db = null; }).catch((error: unknown) => {
      this.#db = null;
      throw error;
    });
    return this.#db;
  }

  async #all(): Promise<DesignEntry[]> {
    const rows = await transact(await this.#open(), 'readonly', (_m, data) => req(data.getAll() as IDBRequest<DesignEntry[]>));
    // Bozulmuş bir satır bütün listeyi düşürmesin.
    return rows.filter((r) => cleanLook(r.look)).sort((a, b) => b.at.localeCompare(a.at) || b.order - a.order);
  }
  async library(): Promise<DesignEntry[]> { return (await this.#all()).filter((r) => r.kind === 'saved'); }
  async history(owner: string): Promise<DesignEntry[]> { return (await this.#all()).filter((r) => r.kind === 'history' && r.owner === owner); }

  /** Kitaplık doluysa false döner. */
  async save(name: string, look: Look, now = new Date()): Promise<boolean> {
    if ((await this.library()).length >= LIBRARY_MAX) return false;
    await this.#put({ id: crypto.randomUUID(), kind: 'saved', owner: '', name: name.trim().slice(0, DESIGN_NAME_MAX), at: now.toISOString(), order: 0, look: shareable(look) });
    return true;
  }

  /** Kaydedilen her görünümü sürüm olarak ekler. İlk kayıtta önceki hâl de saklanır ki geri dönülebilsin. */
  async remember(owner: string, before: { name: string; look: Look }, after: { name: string; look: Look }, now = new Date()): Promise<void> {
    const old = await this.history(owner);
    const same = (a: Look, b: Look): boolean => JSON.stringify(a) === JSON.stringify(b);
    const order = (old[0]?.order ?? 0) + 1;
    const add: DesignEntry[] = [];
    const entry = (x: { name: string; look: Look }, n: number): DesignEntry => ({ id: crypto.randomUUID(), kind: 'history', owner, name: x.name, at: now.toISOString(), order: order + n, look: structuredClone(x.look) });
    if (old.length === 0) add.push(entry(before, 0));
    if (!same((add[0] ?? old[0]!).look, after.look)) add.push(entry(after, 1));
    if (add.length === 0) return;
    const drop = [...add.toReversed(), ...old].slice(HISTORY_MAX);
    await transact(await this.#open(), 'readwrite', async (_m, data) => {
      for (const e of add) await req(data.put(e));
      for (const e of drop) await req(data.delete(e.id));
    });
  }

  async remove(id: string): Promise<void> {
    await transact(await this.#open(), 'readwrite', (_m, data) => req(data.delete(id)));
  }
  async #put(e: DesignEntry): Promise<void> {
    await transact(await this.#open(), 'readwrite', (_m, data) => req(data.put(e)));
  }
}
export const designStore = new DesignStore();
