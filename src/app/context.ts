import type { SaveMeta, SaveRepository } from '../database/save-repository';
import type { Session } from './session';
import type { Settings } from './settings';

/** Ekranların uygulamadan isteyebildiği her şey. */
export interface AppContext {
  repo: SaveRepository;
  session: Session;
  settings: Readonly<Settings>;
  updateSettings(patch: Partial<Settings>): void;
  /** Kaydı açar, bozuksa sağlam alternatif önerir. Açıldıysa true. */
  openSave(meta: SaveMeta): Promise<boolean>;
  /** Kaydedilmemiş değişiklik varsa sorar. Devam edilebilirse true. */
  confirmLeave(): Promise<boolean>;
  showError(error: unknown): void;
}
