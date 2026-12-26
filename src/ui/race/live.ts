import { say } from '../../i18n/i18n';
import type { GameState } from '../../model/game-state';
import type { Compound, LiveSave, Weekend } from '../../model/world';
import { RaceSim, TICK, type LoggedOrder, type Order, type RaceInput } from '../../race/race-sim';
import { answer, eventRadio, orderReply, parseRadio, refuses, talkReply, type RadioIntent, type RadioLine } from '../../race/radio';
import { Track } from '../../race/track';
import { relation, staffSkill } from '../../simulation/people';
import { raceInputFor } from '../../simulation/weekend';

export interface CarFrame {
  id: string; code: string; color: string; mine: boolean; number: number;
  /** Turdaki zaman payı, kareler arası yumuşatılmış */
  phase: number;
  /** Pitteyse geçişin 0-1 oranı */
  pit: number | null;
  out: boolean;
  /** Yarışı bitirdi; 3B'de düzlüğe park eder. */
  parked: boolean;
  gap: number; position: number;
}

/** Bir yarışın ekrandaki hâli: motoru gerçek zamana bağlar, telsizi tutar. Kurallara karışmaz. */
export class LiveRace {
  readonly key: string;
  readonly input: RaceInput;
  readonly track: Track;
  readonly mine: ReadonlySet<string>;
  readonly teamId: string;
  sim: RaceSim;
  playing = false;
  speed = 5;
  slowOnEvents = true;
  focus: string;
  radio: RadioLine[] = [];
  /** Tekrar izlenirken asıl yarış burada bekler. */
  #main: RaceSim | null = null;
  #replayQueue: LoggedOrder[] = [];
  #replayEnd = 0;
  #acc = 0;
  #prev = new Map<string, number>();
  #seen = 0;
  #asked = new Map<string, number>();
  #savedAt = '';
  readonly #state: GameState;
  onRadio: (line: RadioLine) => void = () => {};

  constructor(s: GameState, w: Weekend) {
    this.#state = s;
    const sprint = w.stage === 'sprint';
    this.key = LiveRace.keyOf(s, w);
    this.teamId = s.playerTeamId;
    const saved = w.live?.stage === w.stage ? w.live : null;
    this.input = saved?.input ?? raceInputFor(s, w, sprint);
    this.track = new Track(this.input.circuit);
    this.sim = saved ? RaceSim.replay(this.input, saved.log, saved.tick) : new RaceSim(this.input);
    if (saved) {
      this.radio = [...saved.radio];
      this.#asked = new Map(saved.refused.map((k) => [k, 1]));
      this.#seen = this.sim.events.length;
      this.#savedAt = this.#mark();
    }
    const mine = this.sim.cars.filter((c) => c.input.isPlayer);
    this.mine = new Set(mine.map((c) => c.input.driverId));
    this.focus = mine[0]?.input.driverId ?? this.sim.cars[0]!.input.driverId;
    this.#snapshot();
  }
  static keyOf(s: GameState, w: Weekend): string {
    return `${s.careerId}|${w.id}|${w.stage}`;
  }

  get replaying(): boolean {
    return this.#main !== null;
  }
  get started(): boolean {
    return this.sim.tick > 0;
  }

  #mark(): string {
    const sim = this.#main ?? this.sim;
    return `${sim.tick}|${sim.log.length}|${this.radio.length}|${this.radio.at(-1)?.t}`;
  }
  /** Kariyere yazılacak hâli; son kayıttan beri değişmediyse null. */
  checkpoint(): Pick<LiveSave, 'tick' | 'log' | 'radio' | 'refused'> | null {
    const sim = this.#main ?? this.sim;
    if (sim.tick === 0 || this.#mark() === this.#savedAt) return null;
    return { tick: sim.tick, log: [...sim.log], radio: this.radio.slice(-120), refused: [...this.#asked].filter(([, n]) => n > 0).map(([k]) => k) };
  }
  saved(): void {
    this.#savedAt = this.#mark();
  }

  #snapshot(): void {
    for (const c of this.sim.cars) this.#prev.set(c.input.driverId, c.progress);
  }

  /** Gerçek geçen süreyi yarış adımlarına çevirir. */
  advance(seconds: number): void {
    if (!this.playing || this.sim.finished) return;
    this.#acc += Math.min(seconds, 0.25) * this.speed;
    while (this.#acc >= TICK && !this.sim.finished) {
      this.#acc -= TICK;
      this.#tick();
      if (!this.playing) break;
    }
    if (this.sim.finished) this.#acc = 0;
  }
  #tick(): void {
    this.#snapshot();
    if (this.#main) {
      while (this.#replayQueue[0] && this.#replayQueue[0].tick <= this.sim.tick) {
        const o = this.#replayQueue.shift()!;
        this.sim.give(o.driverId, o.order);
      }
      this.sim.step();
      if (this.sim.tick >= this.#replayEnd) this.playing = false;
      return;
    }
    this.sim.step();
    this.#read(true);
  }
  #read(live: boolean): void {
    const fresh = this.sim.events.slice(this.#seen);
    this.#seen = this.sim.events.length;
    for (const e of fresh) {
      const line = eventRadio(this.sim, e, this.#state.people, this.mine);
      if (line) this.#push(line, live);
      const ours = (e.driverId && this.mine.has(e.driverId)) || (e.otherId && this.mine.has(e.otherId));
      if (live && this.slowOnEvents && this.speed > 5 && (['sc', 'red', 'rain', 'dry', 'finish'].includes(e.kind) || (ours && ['retire', 'contact', 'cliff', 'penalty'].includes(e.kind)))) this.speed = 5;
    }
  }
  #push(line: RadioLine, aloud: boolean): void {
    this.radio.push(line);
    if (this.radio.length > 200) this.radio.shift();
    if (aloud) this.onRadio(line);
  }

  skipToEnd(): void {
    if (this.#main) return;
    while (!this.sim.finished) this.sim.step();
    this.#read(false);
    this.#snapshot();
    this.playing = false;
  }

  /** Önemli anı, aynı girdi ve emirlerle yeniden üreterek gösterir. */
  replay(t: number): void {
    const main = this.#main ?? this.sim;
    if (!main.finished) return;
    const from = Math.max(0, Math.floor((t - 14) / TICK));
    const sim = new RaceSim(this.input);
    this.#replayQueue = [...main.log].sort((a, b) => a.tick - b.tick);
    while (sim.tick < from && !sim.finished) {
      while (this.#replayQueue[0] && this.#replayQueue[0].tick <= sim.tick) {
        const o = this.#replayQueue.shift()!;
        sim.give(o.driverId, o.order);
      }
      sim.step();
    }
    this.#main = main;
    this.sim = sim;
    this.#replayEnd = from + Math.round(24 / TICK);
    this.speed = 1;
    this.#acc = 0;
    this.#snapshot();
    this.playing = true;
  }
  endReplay(): void {
    if (!this.#main) return;
    this.sim = this.#main;
    this.#main = null;
    this.playing = false;
    this.#snapshot();
  }

  /** Emri telsizden verir. Pilot reddederse emir yarışa ve kayda girmez. */
  order(driverId: string, order: Order, words?: string): void {
    const car = this.sim.car(driverId);
    const p = this.#state.people[driverId];
    if (this.#main || !car || !p || !this.mine.has(driverId) || car.status !== 'running' || this.sim.finished) return;
    if (words) this.#say(driverId, words);
    const askKey = `${driverId}|${JSON.stringify(order)}`;
    const refused = refuses(this.sim, p, car, order, relation(this.#state, driverId, this.teamId), this.#asked.get(askKey) ?? 0);
    this.#asked.set(askKey, refused ? 1 : 0);
    if (!refused) this.sim.give(driverId, order);
    if (order.kind !== 'auto' && order.kind !== 'autoPit') this.#answer(driverId, orderReply(this.sim, p, car, order, refused));
  }

  /** Serbest metni yorumlar. Anlaşılmazsa pilot tekrar ister. */
  talk(driverId: string, text: string): void {
    const car = this.sim.car(driverId);
    const p = this.#state.people[driverId];
    if (!car || !p || this.#main) return;
    const intent: RadioIntent | null = parseRadio(text, this.suggestCompound(driverId));
    if (intent && 'order' in intent) {
      this.order(driverId, intent.order, text);
      return;
    }
    this.#say(driverId, text);
    if (car.status !== 'running') return;
    if (!intent) this.#answer(driverId, say('Anlayamadım, tekrar eder misiniz?', 'I did not get that, say again?'));
    else if ('ask' in intent) this.#answer(driverId, answer(this.sim, p, car, intent.ask, staffSkill(this.#state, this.teamId, 'strategist')));
    else this.#answer(driverId, talkReply(this.sim, p, intent.talk));
  }
  suggestCompound(driverId: string): Compound {
    const car = this.sim.car(driverId);
    if (this.sim.wetness > 0.6) return 'wet';
    if (this.sim.wetness > 0.18) return 'inter';
    const next = car?.input.plan[car.planIndex + 1]?.compound;
    return next ?? (car?.compound === 'hard' ? 'medium' : 'hard');
  }
  #say(driverId: string, text: string): void {
    this.#push({ t: this.sim.time, lap: this.sim.leaderLap, who: 'me', name: say('Sen', 'You'), text, driverId }, false);
  }
  #answer(driverId: string, text: string): void {
    const engineer = /^(Mühendis|Engineer): /.exec(text);
    this.#push({ t: this.sim.time, lap: this.sim.leaderLap, who: engineer ? 'engineer' : 'driver', name: engineer ? say('Yarış mühendisi', 'Race engineer') : this.#state.people[driverId]!.name, text: engineer ? text.slice(engineer[0].length) : text, driverId }, true);
  }

  frames(): CarFrame[] {
    const a = this.#acc / TICK;
    return this.sim.order.map((c) => {
      const before = this.#prev.get(c.input.driverId) ?? c.progress;
      return {
        id: c.input.driverId, code: c.input.code, color: c.input.color, number: c.input.number, mine: c.input.isPlayer,
        phase: Math.abs(c.progress - before) > 0.2 ? c.progress : before + (c.progress - before) * a,
        pit: c.pitLeft > 0 && c.status === 'running' ? 1 - Math.max(0, c.pitLeft - this.#acc) / Math.max(1, c.pitTotal) : null, out: c.status !== 'running', parked: c.status === 'finished' || c.disqualified, gap: c.gapAhead, position: c.position,
      };
    });
  }
}

/** Ekranlar arasında geçerken kaybolmayan canlı yarış. */
export const onAir: { race: LiveRace | null } = { race: null };
/** Bellekte süren yarış; başka hafta sonunun ya da henüz başlamamışsa null. */
export const raceOnAir = (s: GameState): LiveRace | null => {
  const race = onAir.race;
  return s.weekend && race?.started && race.key === LiveRace.keyOf(s, s.weekend) ? race : null;
};
/** Canlı yarış bu hafta sonu için başlatıldı mı? Başladıktan sonra plan değişmez. */
export const raceStarted = (s: GameState): boolean =>
  !!s.weekend && (s.weekend.stage === 'race' || s.weekend.stage === 'sprint') && (raceOnAir(s) !== null || s.weekend.live?.stage === s.weekend.stage);

/** Pit yolu: başlangıç çizgisinin çevresinde, pistin yanında giden şerit. */
export const PIT_SPAN = 320;
export function pitIndex(track: Track, ratio: number): number {
  const perPoint = track.length / track.n;
  return ((ratio - 0.35) * PIT_SPAN) / perPoint;
}
