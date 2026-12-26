import type { CommandMap, CommandResult, GameEngine } from '../core/engine';
import type { SaveRepository, SaveMeta } from '../database/save-repository';
import type { GameState } from '../model/game-state';
import { createEngine } from '../simulation/create-engine';
import type { AutosaveMode } from './settings';

export type SaveStatus = 'saved' | 'unsaved' | 'saving' | 'failed';

/** Açık kariyeri, kaydedilme durumunu ve otomatik kaydı yönetir. */
export class Session {
  #engine: GameEngine | null = null;
  #savedState: GameState | null = null;
  #status: SaveStatus = 'saved';
  #autosaveQueued = false;
  #autosaveRunning = false;
  readonly #repo: SaveRepository;
  readonly #autosaveMode: () => AutosaveMode;

  onStateChange: () => void = () => {};
  /** Elle kayıttan hemen önce çağrılır; süren yarış kariyere bu anda yazılır. */
  beforeSave: () => void = () => {};
  onStatusChange: (status: SaveStatus) => void = () => {};
  onAutosaveError: (error: unknown) => void = () => {};

  constructor(repo: SaveRepository, autosaveMode: () => AutosaveMode) {
    this.#repo = repo;
    this.#autosaveMode = autosaveMode;
  }

  get state(): Readonly<GameState> | null {
    return this.#engine?.state ?? null;
  }
  get status(): SaveStatus {
    return this.#status;
  }
  get dirty(): boolean {
    return this.#engine !== null && this.#engine.state !== this.#savedState;
  }

  startNew(state: GameState): void {
    this.#engine = createEngine(state);
    this.#savedState = null;
    this.#setStatus('unsaved');
    if (this.#autosaveMode() !== 'off') this.#queueAutosave();
  }

  resume(state: GameState): void {
    this.#engine = createEngine(state);
    this.#savedState = state;
    this.#setStatus('saved');
  }

  close(): void {
    this.#engine = null;
    this.#savedState = null;
    this.#autosaveQueued = false;
    this.#setStatus('saved');
  }

  /** `quiet`: durum değişir ve kaydedilir ama ekran yeniden çizilmez. */
  dispatch<K extends keyof CommandMap>(type: K, payload: CommandMap[K], { quiet = false } = {}): CommandResult {
    if (!this.#engine) throw new Error('Açık kariyer yok');
    const result = this.#engine.dispatch(type, payload);
    if (result.ok) {
      this.#setStatus('unsaved');
      const mode = this.#autosaveMode();
      if (mode === 'always' || (mode === 'monthly' && result.events.some((e) => e.type === 'month:started'))) {
        this.#queueAutosave();
      }
      if (!quiet) this.onStateChange();
    }
    return result;
  }

  saveQuick(): Promise<SaveMeta> {
    return this.#track((s) => this.#repo.saveQuick(s));
  }

  saveManual(name: string, overwriteId?: string): Promise<SaveMeta> {
    return this.#track((s) => this.#repo.saveManual(s, name, overwriteId));
  }

  async #track(save: (state: GameState) => Promise<SaveMeta>): Promise<SaveMeta> {
    if (!this.#engine) throw new Error('Açık kariyer yok');
    this.beforeSave();
    const state = this.#engine.state as GameState;
    const meta = await save(state);
    this.#markSaved(state);
    return meta;
  }

  #markSaved(state: GameState): void {
    // Kayıt sürerken kariyer değiştiyse ya da kapandıysa durum güncel sayılmaz.
    if (this.#engine?.state !== state) return;
    this.#savedState = state;
    this.#setStatus('saved');
  }

  #setStatus(status: SaveStatus): void {
    this.#status = status;
    this.onStatusChange(status);
  }

  /** Üst üste gelen istekleri birleştirir: her zaman en son durum yazılır. */
  #queueAutosave(): void {
    this.#autosaveQueued = true;
    this.#setStatus('saving');
    if (!this.#autosaveRunning) void this.#pump();
  }

  async #pump(): Promise<void> {
    this.#autosaveRunning = true;
    try {
      while (this.#autosaveQueued && this.#engine) {
        this.#autosaveQueued = false;
        const state = this.#engine.state as GameState;
        this.#setStatus('saving');
        try {
          await this.#repo.saveAuto(state);
          this.#markSaved(state);
        } catch (error) {
          if (this.#engine?.state === state) this.#setStatus('failed');
          this.onAutosaveError(error);
        }
      }
    } finally {
      this.#autosaveRunning = false;
    }
  }
}
