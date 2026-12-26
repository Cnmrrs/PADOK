import { SaveError, toSaveError } from './errors';

const DB_VERSION = 1;
export const STORE_META = 'meta';
export const STORE_DATA = 'data';

export function openDatabase(name: string, onLost: () => void): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    let request: IDBOpenDBRequest;
    try {
      if (typeof indexedDB === 'undefined') throw new Error('indexedDB yok');
      request = indexedDB.open(name, DB_VERSION);
    } catch (error) {
      reject(new SaveError('unavailable', undefined, { cause: error }));
      return;
    }
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_META)) db.createObjectStore(STORE_META, { keyPath: 'id' });
      if (!db.objectStoreNames.contains(STORE_DATA)) db.createObjectStore(STORE_DATA, { keyPath: 'id' });
    };
    request.onsuccess = () => {
      const db = request.result;
      // Başka sekme veritabanını yükseltirse bağlantıyı bırak, sonraki işlemde yeniden aç.
      db.onversionchange = () => {
        db.close();
        onLost();
      };
      db.onclose = onLost;
      resolve(db);
    };
    request.onerror = () =>
      reject(new SaveError('unavailable', request.error?.message, { cause: request.error }));
  });
}

/** İşlem tamamen diske yazılınca çözülür; hata olursa hiçbir değişiklik kalmaz. */
export function transact<T>(
  db: IDBDatabase,
  mode: IDBTransactionMode,
  work: (meta: IDBObjectStore, data: IDBObjectStore) => Promise<T>,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction([STORE_META, STORE_DATA], mode);
    let result: T;
    let failure: unknown;
    tx.oncomplete = () => resolve(result);
    tx.onabort = () => reject(toSaveError(failure ?? tx.error));
    work(tx.objectStore(STORE_META), tx.objectStore(STORE_DATA)).then(
      (value) => {
        result = value;
      },
      (error: unknown) => {
        failure = error;
        try {
          tx.abort();
        } catch {
          reject(toSaveError(error));
        }
      },
    );
  });
}

export const req = <T>(request: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
