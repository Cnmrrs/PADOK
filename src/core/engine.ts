import type { GameState } from '../model/game-state';
import type { Message } from '../model/message';
import type { PressTone } from '../model/press';
import type { CustomRules } from '../model/rules';
import type { TestPlan } from '../model/testing';
import type { TeamDesign, TeamIdentity } from '../model/team';
import type { CarConcept, ComponentId, DriverJob, DriverSkills, FacilityId, LiveSave, OfferTerms, ProjectFocus, Setup, StintPlan } from '../model/world';
import type { QualiRisk } from '../race/quali-sim';
import type { LoggedOrder } from '../race/race-sim';
import { addDays, type IsoDate } from './date';

/**
 * Sistemler birbirini doğrudan çağırmaz; bu olaylar üzerinden haberleşir.
 * Yeni bir sistem eklemek = yeni olay/komut tanımlamak + createEngine'e kaydetmek.
 */
export interface EventMap {
  'month:started': { date: IsoDate };
  'season:started': { year: number; approximated: boolean };
  'weekend:started': { year: number; weekendId: string };
  'weekend:ended': { year: number; weekendId: string };
  'race:finished': { year: number; weekendId: string };
  'contract:signed': { contractId: string };
  'driver:unavailable': { personId: string; teamId: string };
  'finance:posted': { teamId: string; category: string; amount: number; balanceAfter: number };
  'finance:overdrawn': { teamId: string; balance: number };
  'team:identityChanged': { teamId: string; previousName: string };
}

/** Arayüzün oyunu değiştirebildiği tek yol. */
export interface CommandMap {
  'time/advance': { days: number } | { until: 'nextWeekend' };
  'team/updateIdentity': TeamIdentity;
  'inbox/markRead': { id: string } | { all: true };
  'inbox/choose': { id: string; choice: string };
  'press/answer': { tone?: PressTone; text?: string };
  'sandbox/setFinance': { cash: number; monthlyFixedCost: number };
  /** Gelecek sezondan başlayarak geçerli olur; null gerçek kurallara döner. */
  'sandbox/setRules': { rules: CustomRules | null };
  'sandbox/editDriver': { personId: string; skills: DriverSkills };
  'sandbox/editCar': { teamId: string; level: number };
  'team/updateDesign': TeamDesign;
  'finance/loan': { amount: number };
  'finance/setFactory': { monthly: number };
  'car/startProject': { component: ComponentId; focus: ProjectFocus; budget: number };
  'car/finishPart': { id: string; fit: boolean };
  'car/invest': { amount: number };
  'car/next': { concept: CarConcept; engineSupplierId: string };
  'facility/upgrade': { facility: FacilityId };
  'sponsor/answer': { id: string; answer: 'accept' | 'push' | 'reject' };
  'talk/open': { personId: string; job?: DriverJob };
  'talk/say': { id: string; text?: string; intent?: 'project' | 'praise' | 'loyalty' | 'budget' | 'pressure' | 'respect' | 'role' };
  'talk/offer': { id: string; terms: OfferTerms };
  'talk/leave': { id: string };
  'contract/terminate': { personId: string };
  'contract/job': { personId: string; job: DriverJob };
  'contract/bonus': { personId: string; amount: number };
  'board/meeting': { topic: 'funds' | 'target' | 'support' };
  'career/takeJob': { teamId: string };
  'testing/run': { plan: TestPlan[] };
  'testing/skip': Record<string, never>;
  'weekend/practice': { focus: Record<string, 'setup' | 'racePace' | 'track'> };
  'weekend/assistant': Record<string, never>;
  'weekend/setSetup': { driverId: string; setup: Setup };
  'weekend/setPlan': { driverId: string; plan: StintPlan[] };
  'weekend/qualify': { risk: Record<string, QualiRisk> };
  'weekend/finish': { log: readonly LoggedOrder[] };
  /** Süren yarışı kariyere yazar; sonucu etkilemez. */
  'weekend/checkpoint': Pick<LiveSave, 'tick' | 'log' | 'radio' | 'refused'>;
  'weekend/auto': Record<string, never>;
}

export type GameEvent = {
  [K in keyof EventMap]: { type: K; payload: EventMap[K] };
}[keyof EventMap];

export type CommandResult =
  | { ok: true; events: GameEvent[] }
  | { ok: false; reason: Message };

export interface SystemContext {
  readonly state: GameState;
  emit<K extends keyof EventMap>(type: K, payload: EventMap[K]): void;
  /** Kayıt içinde benzersiz, tekrarlanabilir kimlik üretir. */
  newId(prefix: string): string;
  /** Çok günlük ilerlemeyi bu günün sonunda durdurur. */
  stopAdvance(): void;
}

export interface GameSystem {
  id: string;
  onDay?(ctx: SystemContext): void;
  events?: { [K in keyof EventMap]?: (payload: EventMap[K], ctx: SystemContext) => void };
  commands?: {
    [K in Exclude<keyof CommandMap, 'time/advance'>]?: (
      payload: CommandMap[K],
      ctx: SystemContext,
    ) => Message | void;
  };
}

const MAX_EVENTS_PER_DAY = 10_000;
export const MAX_ADVANCE_DAYS = 370;

export class GameEngine {
  #state: GameState;
  readonly #systems: readonly GameSystem[];
  readonly #resolveTarget: (state: GameState) => IsoDate;
  readonly #blocked: (state: GameState) => Message | null;

  constructor(
    state: GameState,
    systems: readonly GameSystem[],
    /** "Sonraki yarışa ilerle" komutunun hedef tarihi. */
    resolveTarget: (state: GameState) => IsoDate,
    /** Zamanın neden ilerleyemeyeceği; engel yoksa null. */
    blocked: (state: GameState) => Message | null = () => null,
  ) {
    this.#state = state;
    this.#systems = systems;
    this.#resolveTarget = resolveTarget;
    this.#blocked = blocked;
  }

  get state(): Readonly<GameState> {
    return this.#state;
  }

  /**
   * Komutlar durumun kopyası üzerinde çalışır. Herhangi bir sistem hata verirse
   * ya da komutu reddederse asıl durum hiç değişmez.
   */
  dispatch<K extends keyof CommandMap>(type: K, payload: CommandMap[K]): CommandResult {
    const draft = structuredClone(this.#state);
    const log: GameEvent[] = [];
    const queue: GameEvent[] = [];
    let stop = false;

    const ctx: SystemContext = {
      state: draft,
      emit: (t, p) => {
        queue.push({ type: t, payload: p } as GameEvent);
      },
      newId: (prefix) => `${prefix}${draft.nextId++}`,
      stopAdvance: () => {
        stop = true;
      },
    };

    const drain = (): void => {
      let handled = 0;
      for (let event = queue.shift(); event; event = queue.shift()) {
        if (++handled > MAX_EVENTS_PER_DAY) throw new Error(`Olay döngüsü: ${event.type}`);
        log.push(event);
        for (const system of this.#systems) {
          const handler = system.events?.[event.type] as
            | ((p: unknown, c: SystemContext) => void)
            | undefined;
          handler?.(event.payload, ctx);
        }
      }
    };

    if (type === 'time/advance') {
      const reason = this.#blocked(draft);
      if (reason) return { ok: false, reason };
      const p = payload as CommandMap['time/advance'];
      const target =
        'days' in p
          ? addDays(draft.date, Math.min(Math.max(1, Math.trunc(p.days)), MAX_ADVANCE_DAYS))
          : this.#resolveTarget(draft);
      while (draft.date < target && !stop) {
        draft.date = addDays(draft.date, 1);
        for (const system of this.#systems) system.onDay?.(ctx);
        drain();
      }
    } else {
      const system = this.#systems.find((s) => s.commands?.[type as never]);
      if (!system) throw new Error(`Komutu işleyen sistem yok: ${type}`);
      const run = system.commands![type as never] as (
        p: unknown,
        c: SystemContext,
      ) => Message | void;
      const rejection = run(payload, ctx);
      if (rejection) return { ok: false, reason: rejection };
      drain();
    }

    this.#state = draft;
    return { ok: true, events: log };
  }
}
