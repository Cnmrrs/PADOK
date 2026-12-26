import { monthKey } from '../core/date';
import type { GameMode, GameState } from '../model/game-state';
import { playerFinance, playerTeam } from '../simulation/queries';
import { decodeState, encodeState, type Encoded } from './codec';
import { SaveError, toSaveError } from './errors';
import { openDatabase, req, transact } from './idb';

export type SaveKind = 'manual' | 'auto' | 'quick';

export interface CareerSummary {
  teamName: string;
  teamCode: string;
  primaryColor: string;
  secondaryColor: string;
  playerName: string;
  mode: GameMode;
  date: string;
  cash: number;
}

export interface SaveMeta {
  id: string;
  kind: SaveKind;
  /** Otomatik ve hızlı kayıtlarda boştur; arayüz türüne göre ad gösterir. */
  name: string;
  careerId: string;
  savedAt: number;
  schemaVersion: number;
  size: number;
  summary: CareerSummary;
}

interface SaveData extends Encoded {
  id: string;
  /** Üzerine yazılan son sağlam sürüm; bozulma durumunda buradan dönülür. */
  previous?: Encoded;
}

export interface LoadResult {
  state: GameState;
  /** Asıl veri bozuk olduğu için bir önceki sürüm açıldıysa true. */
  recovered: boolean;
}

interface BackupFile {
  format: 'padok-backup';
  formatVersion: 1;
  exportedAt: string;
  name: string;
  checksum: string;
  payload: string;
}

export const AUTO_SLOTS = 3;
export const SAVE_NAME_MAX = 60;
export const MAX_BACKUP_BYTES = 50 * 1024 * 1024;

export function summarize(state: GameState): CareerSummary {
  const team = playerTeam(state);
  return {
    teamName: team.name,
    teamCode: team.code,
    primaryColor: team.primaryColor,
    secondaryColor: team.secondaryColor,
    playerName: state.people[state.playerId]!.name,
    mode: state.mode,
    date: state.date,
    cash: playerFinance(state).cash,
  };
}

const cleanName = (name: string): string => name.trim().replace(/\s+/g, ' ').slice(0, SAVE_NAME_MAX);

export class SaveRepository {
  readonly #dbName: string;
  readonly #now: () => number;
  #db: Promise<IDBDatabase> | null = null;
  #lastStamp = 0;

  constructor(dbName = 'padok-saves', now: () => number = Date.now) {
    this.#dbName = dbName;
    this.#now = now;
  }

  #open(): Promise<IDBDatabase> {
    this.#db ??= openDatabase(this.#dbName, () => {
      this.#db = null;
    }).catch((error: unknown) => {
      this.#db = null;
      throw error;
    });
    return this.#db;
  }

  async #run<T>(
    mode: IDBTransactionMode,
    work: (meta: IDBObjectStore, data: IDBObjectStore) => Promise<T>,
  ): Promise<T> {
    try {
      return await transact(await this.#open(), mode, work);
    } catch (error) {
      throw toSaveError(error);
    }
  }

  /** Aynı milisaniyede iki kayıt olsa bile sıralama korunur. */
  #stamp(): number {
    this.#lastStamp = Math.max(this.#now(), this.#lastStamp + 1);
    return this.#lastStamp;
  }

  async list(): Promise<SaveMeta[]> {
    const all = await this.#run('readonly', (meta) => req(meta.getAll() as IDBRequest<SaveMeta[]>));
    return all.sort((a, b) => b.savedAt - a.savedAt);
  }

  async #write(
    state: GameState,
    kind: SaveKind,
    name: string,
    pickId: (existing: SaveMeta[]) => string,
  ): Promise<SaveMeta> {
    const encoded = encodeState(state);
    const summary = summarize(state);
    return this.#run('readwrite', async (metaStore, dataStore) => {
      const existing = await req(metaStore.getAll() as IDBRequest<SaveMeta[]>);
      const id = pickId(existing);
      const old = (await req(dataStore.get(id))) as SaveData | undefined;
      const meta: SaveMeta = {
        id,
        kind,
        name,
        careerId: state.careerId,
        savedAt: this.#stamp(),
        schemaVersion: state.schemaVersion,
        size: encoded.payload.length,
        summary,
      };
      const data: SaveData = { id, ...encoded };
      const previous = old && healthyVersion(old);
      if (previous) data.previous = previous;
      dataStore.put(data);
      metaStore.put(meta);
      return meta;
    });
  }

  saveManual(state: GameState, name: string, overwriteId?: string): Promise<SaveMeta> {
    return this.#write(state, 'manual', cleanName(name), (existing) => {
      if (overwriteId === undefined) return crypto.randomUUID();
      const target = existing.find((m) => m.id === overwriteId);
      if (!target) throw new SaveError('notFound');
      return target.id;
    });
  }

  saveQuick(state: GameState): Promise<SaveMeta> {
    return this.#write(state, 'quick', '', () => `quick:${state.careerId}`);
  }

  /**
   * Her kariyerin üç otomatik kaydı vardır ve her biri farklı bir oyun ayını tutar.
   * Aynı ay içinde en yenisi güncellenir; ay değişince en eskisinin yerine yazılır.
   */
  saveAuto(state: GameState): Promise<SaveMeta> {
    return this.#write(state, 'auto', '', (existing) => {
      const slots = existing
        .filter((m) => m.kind === 'auto' && m.careerId === state.careerId)
        .sort((a, b) => b.savedAt - a.savedAt);
      const newest = slots[0];
      if (newest && monthKey(newest.summary.date) === monthKey(state.date)) return newest.id;
      if (slots.length >= AUTO_SLOTS) return slots.at(-1)!.id;
      const used = new Set(slots.map((m) => m.id));
      for (let n = 1; ; n++) {
        const id = `auto:${state.careerId}:${n}`;
        if (!used.has(id)) return id;
      }
    });
  }

  async load(id: string): Promise<LoadResult> {
    const data = (await this.#run('readonly', (_m, store) => req(store.get(id)))) as SaveData | undefined;
    if (!data) throw new SaveError('notFound');
    try {
      return { state: decodeState(data), recovered: false };
    } catch (error) {
      if (data.previous && toSaveError(error).code === 'corrupt') {
        try {
          return { state: decodeState(data.previous), recovered: true };
        } catch {
          // Önceki sürüm de açılmıyorsa asıl hatayı bildir.
        }
      }
      throw toSaveError(error);
    }
  }

  /** ok: açılır, recoverable: yalnızca önceki sürümü açılır, broken: açılamaz. */
  async health(id: string): Promise<'ok' | 'recoverable' | 'broken'> {
    try {
      return (await this.load(id)).recovered ? 'recoverable' : 'ok';
    } catch {
      return 'broken';
    }
  }

  /** Aynı kariyerin açılabilen en yeni diğer kaydı. */
  async findAlternative(id: string): Promise<SaveMeta | null> {
    const all = await this.list();
    const careerId = all.find((m) => m.id === id)?.careerId;
    for (const m of all) {
      if (m.careerId === careerId && m.id !== id && (await this.health(m.id)) !== 'broken') return m;
    }
    return null;
  }

  rename(id: string, name: string): Promise<void> {
    return this.#run('readwrite', async (metaStore) => {
      const meta = (await req(metaStore.get(id))) as SaveMeta | undefined;
      if (!meta) throw new SaveError('notFound');
      metaStore.put({ ...meta, name: cleanName(name) });
    });
  }

  delete(id: string): Promise<void> {
    return this.#run('readwrite', async (metaStore, dataStore) => {
      metaStore.delete(id);
      dataStore.delete(id);
    });
  }

  async exportBackup(id: string): Promise<{ fileName: string; text: string }> {
    const meta = (await this.list()).find((m) => m.id === id);
    if (!meta) throw new SaveError('notFound');
    const { state } = await this.load(id);
    const encoded = encodeState(state);
    const file: BackupFile = {
      format: 'padok-backup',
      formatVersion: 1,
      exportedAt: new Date(this.#now()).toISOString(),
      name: meta.name,
      ...encoded,
    };
    const slug = meta.summary.teamName
      .toLocaleLowerCase('tr')
      .replace(/ı/g, 'i')
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    return { fileName: `padok-${slug || 'kariyer'}-${state.date}.json`, text: JSON.stringify(file) };
  }

  /** Yedek her zaman yeni bir elle kayıt olarak eklenir; var olan kaydın üzerine yazmaz. */
  async importBackup(text: string): Promise<SaveMeta> {
    if (text.length > MAX_BACKUP_BYTES) throw new SaveError('fileTooLarge');
    let file: Partial<BackupFile> | null;
    try {
      file = JSON.parse(text) as Partial<BackupFile> | null;
    } catch (error) {
      throw new SaveError('notABackup', undefined, { cause: error });
    }
    if (typeof file !== 'object' || file === null || file.format !== 'padok-backup') {
      throw new SaveError('notABackup');
    }
    if (file.formatVersion !== 1) throw new SaveError('newerVersion');
    const state = decodeState({ payload: file.payload as string, checksum: file.checksum as string });
    return this.saveManual(state, typeof file.name === 'string' ? file.name : '');
  }
}

function healthyVersion(data: SaveData): Encoded | undefined {
  try {
    decodeState(data);
    return { payload: data.payload, checksum: data.checksum };
  } catch {
    return data.previous;
  }
}
