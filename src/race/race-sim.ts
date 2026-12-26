import { chance, clamp, gauss, range } from '../core/random';
import { nextRandom, seedRng, type RngState } from '../core/rng';
import type { Circuit } from '../data/circuits';
import type { Message } from '../model/message';
import type { Compound, FinishStatus, SessionResult, StintPlan } from '../model/world';
import { MODERN_ERA, type EraRules } from '../model/season';
import { bestCompound, compoundLoss, fuelLoss, fuelTime, isDry, TANK, TYRES, wearLoss, wetLoss } from './tyres';
import { forecast, rainAt, type Weather } from './weather';

/** Yarışı kuran sabit girdiler. Aynı girdi ve aynı emirler hep aynı yarışı verir. */
export interface CarInput {
  driverId: string;
  teamId: string;
  name: string;
  code: string;
  color: string;
  number: number;
  grid: number;
  /** Yakıtsız, yeni yumuşak lastikli kuru tur, saniye */
  lapTime: number;
  racecraft: number;
  wet: number;
  tyreSkill: number;
  consistency: number;
  tyreCare: number;
  aggression: number;
  /** Yarış başına arıza olasılığı */
  failure: number;
  pitMean: number;
  pitError: number;
  strategist: number;
  plan: StintPlan[];
  isPlayer: boolean;
}

export interface RaceInput {
  seed: string;
  circuit: Circuit;
  laps: number;
  sprint: boolean;
  weather: Weather;
  cars: CarInput[];
  /** 'overtake-mode' ya da 'drs' yakın takipte hız verir; 2011 öncesinde 'none'. */
  aid: 'drs' | 'overtake-mode' | 'none';
  /** Geçmiş sezonun kuralları; yoksa bugünküler */
  era?: EraRules;
}

export type PaceMode = -2 | -1 | 0 | 1 | 2;
export type TeamOrder = 'free' | 'hold' | 'letPass';
export type Order =
  | { kind: 'pace'; value: PaceMode }
  | { kind: 'energy'; value: -1 | 0 | 1 }
  | { kind: 'fuel'; value: -1 | 0 | 1 }
  | { kind: 'pit'; compound: Compound | null }
  | { kind: 'defend'; value: boolean }
  | { kind: 'team'; value: TeamOrder }
  /** Tempoyu ve pit zamanını kimin seçtiği ayrı ayrı belirlenir. */
  | { kind: 'auto'; value: boolean }
  | { kind: 'autoPit'; value: boolean };
export interface LoggedOrder { tick: number; driverId: string; order: Order }

export type Flag = 'green' | 'yellow' | 'vsc' | 'sc' | 'red' | 'finished';

export type EventKind =
  | 'start' | 'overtake' | 'pit' | 'slowStop' | 'retire' | 'contact' | 'sc' | 'vsc' | 'yellow' | 'green' | 'red' | 'restart' | 'penalty' | 'warning'
  | 'fastest' | 'rain' | 'dry' | 'mistake' | 'finish' | 'lastLap' | 'order' | 'cliff' | 'fuel';
export interface RaceEvent {
  t: number;
  lap: number;
  kind: EventKind;
  driverId?: string;
  otherId?: string;
  message: Message;
  /** 0-3: öne çıkanlar için önem */
  weight: number;
}

export interface CarState {
  input: CarInput;
  /** Tamamlanan tur + turdaki zaman oranı */
  progress: number;
  position: number;
  compound: Compound;
  wear: number;
  tyreAge: number;
  temp: number;
  /** Depodaki yakıt, bir yarış mesafesinin oranı */
  fuel: number;
  /** Yakıt ikmalli yıllarda deponun yettiği planlı tur */
  fuelTo: number;
  battery: number;
  damage: number;
  pace: PaceMode;
  energy: -1 | 0 | 1;
  fuelMode: -1 | 0 | 1;
  defend: boolean;
  team: TeamOrder;
  auto: boolean;
  autoPit: boolean;
  pitRequest: Compound | null;
  pitLeft: number;
  pitTotal: number;
  stops: number;
  stopTimes: number[];
  used: Compound[];
  planIndex: number;
  lapStart: number;
  lastLap: number;
  bestLap: number;
  lapNoise: number;
  sector: number;
  sectorStart: number;
  sectors: [number, number, number];
  lastSectors: [number, number, number];
  bestSectors: [number, number, number];
  lapHistory: { lap: number; time: number; position: number; compound: Compound }[];
  /** Cezalar: bekleyen saniye, bitince eklenen saniye */
  pendingPenalty: number;
  addedPenalty: number;
  trackLimits: number;
  status: 'running' | FinishStatus;
  outLap: number;
  finishTime: number;
  gapAhead: number;
  gapLeader: number;
  attemptAt: number;
  pressure: number;
  disqualified: boolean;
  cliffTold: boolean;
  /** Temasla çizginin gerisine düşen araç aynı turu iki kez saymasın. */
  lapsDone: number;
}

export const TICK = 0.5;
/** İlk viraja varış, saniye */
const FIRST_CORNER = 9;
const CONTACT_GAP = 0.28;
const MIN_GAP = 0.35;
const SC_FACTOR = 1.48;
const SC_CATCH = 1.12;
const VSC_FACTOR = 1.38;
const NONE: [number, number, number] = [0, 0, 0];
const PIT_COMPOUNDS: Compound[] = ['soft', 'medium', 'hard', 'inter', 'wet'];

export class RaceSim {
  readonly input: RaceInput;
  readonly cars: CarState[];
  readonly events: RaceEvent[] = [];
  readonly log: LoggedOrder[] = [];
  tick = 0;
  flag: Flag = 'green';
  wetness: number;
  /** Bu tarihe kadar süren bayrak, saniye */
  flagUntil = 0;
  yellowSector = -1;
  safetyCars = 0;
  bestLap = Infinity;
  bestLapDriver: string | null = null;
  bestSectors: [number, number, number] = [Infinity, Infinity, Infinity];
  totalRainSeen = 0;
  finished = false;
  readonly era: EraRules;
  #rng: RngState;
  #byId = new Map<string, CarState>();
  #order: CarState[];
  #grip = 0;
  #lastLapTold = false;
  #rainTold: 'dry' | 'inter' | 'wet';
  #winnerTime = 0;

  constructor(input: RaceInput) {
    this.input = input;
    this.era = input.era ?? MODERN_ERA;
    const refuel = this.refuelling;
    this.#rng = seedRng(`${input.seed}|race`);
    this.wetness = input.weather.startWetness;
    this.#rainTold = bestCompound(this.wetness);
    this.cars = [...input.cars]
      .sort((a, b) => a.grid - b.grid)
      .map((c, i) => {
        const first = c.plan[0]?.compound ?? 'medium';
        const want = bestCompound(this.wetness);
        // Islak kalkışta herkes koşula uygun lastiği takar; oyuncunun seçimi de ancak bu durumda değişir.
        const compound: Compound = want === 'dry' ? (isDry(first) ? first : 'medium') : isDry(first) ? want : first;
        const car: CarState = {
          input: c, progress: -(i * 0.16) / c.lapTime, position: i + 1, compound, wear: 0, tyreAge: 0, temp: 0.55, fuel: 1, fuelTo: input.laps, battery: this.era.battery ? 0.9 : 0, damage: 0,
          pace: 0, energy: 0, fuelMode: 0, defend: false, team: 'free', auto: true, autoPit: true, pitRequest: null, pitLeft: 0, pitTotal: 0, stops: 0, stopTimes: [],
          used: [compound], planIndex: 0, lapStart: 0, lastLap: 0, bestLap: Infinity, lapNoise: 0, sector: 0, sectorStart: 0,
          sectors: [...NONE], lastSectors: [...NONE], bestSectors: [Infinity, Infinity, Infinity], lapHistory: [], pendingPenalty: 0, addedPenalty: 0,
          trackLimits: 0, status: 'running', outLap: 0, finishTime: 0, gapAhead: 0, gapLeader: 0, attemptAt: 0, pressure: 0, disqualified: false, cliffTold: false, lapsDone: 0,
        };
        if (refuel) this.#fill(car, 0, c.plan[0]?.until);
        this.#byId.set(c.driverId, car);
        return car;
      });
    this.#order = [...this.cars];
  }

  /** Sprintte ikmal yoktur. */
  get refuelling(): boolean {
    return this.era.refuelling && !this.input.sprint;
  }
  /** Depodaki yakıtın yettiği tur sayısı */
  fuelLaps(car: CarState): number {
    return car.fuel * this.input.laps;
  }
  /** Depoyu bir sonraki planlı durağa, durak kalmadıysa sona yetecek kadar doldurur. Eklenen payı verir. */
  #fill(car: CarState, lap: number, until: number | undefined): number {
    const { laps } = this.input;
    const most = lap + Math.floor(laps * TANK);
    car.fuelTo = Math.min(until !== undefined && until - lap >= 4 ? until : laps, most);
    const target = Math.max(car.fuel * (lap > 0 ? 1 : 0), Math.min(TANK + 0.03, (car.fuelTo - lap + (car.fuelTo >= laps ? 0.6 : 1.5)) / laps));
    const added = lap > 0 ? target - car.fuel : target;
    car.fuel = target;
    return added;
  }

  get time(): number {
    return this.tick * TICK;
  }
  get order(): readonly CarState[] {
    return this.#order;
  }
  get leaderLap(): number {
    return clamp(Math.floor(this.#order[0]?.progress ?? 0) + 1, 1, this.input.laps);
  }
  car(id: string): CarState | undefined {
    return this.#byId.get(id);
  }
  rain(): number {
    return rainAt(this.input.weather, this.time);
  }
  forecastRain(minutes: number, skill: number): number {
    return forecast(this.input.weather, this.input.seed, this.time, minutes * 60, skill);
  }

  /** Emir verir ve kayda geçirir; kayıttan aynı yarış yeniden üretilebilir. */
  give(driverId: string, order: Order): boolean {
    const car = this.#byId.get(driverId);
    if (!car || car.status !== 'running' || this.finished) return false;
    this.log.push({ tick: this.tick, driverId, order });
    this.#apply(car, order);
    return true;
  }

  #apply(car: CarState, order: Order): void {
    switch (order.kind) {
      case 'pace': car.pace = clamp(Math.round(order.value), -2, 2) as PaceMode; car.auto = false; break;
      case 'energy':
        if (!this.era.battery) break;
        car.energy = order.value;
        car.auto = false;
        break;
      case 'fuel': car.fuelMode = order.value; car.auto = false; break;
      case 'pit': car.pitRequest = order.compound; break;
      case 'defend': car.defend = order.value; car.auto = false; break;
      case 'team': car.team = order.value; break;
      case 'auto': car.auto = order.value; break;
      case 'autoPit': car.autoPit = order.value; break;
    }
  }

  /** Yarışı kayıtlı emirlerle sonuna ya da verilen adıma kadar yürütür. */
  static replay(input: RaceInput, log: readonly LoggedOrder[], until = Infinity): RaceSim {
    const sim = new RaceSim(input);
    const queue = [...log].sort((a, b) => a.tick - b.tick);
    for (;;) {
      while (queue[0] && queue[0].tick <= sim.tick) {
        const o = queue.shift()!;
        sim.give(o.driverId, o.order);
      }
      if (sim.finished || sim.tick >= until) return sim;
      sim.step();
    }
  }

  #event(kind: EventKind, message: Message, weight: number, driverId?: string, otherId?: string): void {
    this.events.push({ t: this.time, lap: this.leaderLap, kind, message, weight, ...(driverId ? { driverId } : {}), ...(otherId ? { otherId } : {}) });
  }

  #start(): void {
    const rng = this.#rng;
    for (const car of this.cars) {
      const c = car.input;
      const launch = gauss(rng) * 0.32 + (c.racecraft - 80) * 0.012 + (c.aggression - 0.5) * 0.15;
      car.progress += launch / c.lapTime;
      if (chance(rng, 0.004)) {
        car.pendingPenalty += 5;
        this.#event('penalty', { key: 'race.falseStart', params: { driver: c.name } }, 2, c.driverId);
      }
      car.lapNoise = gauss(rng) * 0.2;
    }
    this.#event('start', { key: 'race.start' }, 1);
    this.#rank();
  }

  /** İlk viraj teması: orta sırada daha olası. */
  #firstCorner(): void {
    const rng = this.#rng;
    const p = this.input.circuit.incident * 0.5;
    if (chance(rng, p)) {
      const i = 3 + Math.floor(nextRandom(rng) * Math.max(1, this.#order.length - 5));
      const [a, b] = [this.#order[i], this.#order[i + 1]];
      if (a && b) this.#contact(b, a, 0.45);
    }
  }

  #contact(attacker: CarState, victim: CarState, severity: number): void {
    const rng = this.#rng;
    this.#event('contact', { key: 'race.contact', params: { a: attacker.input.name, b: victim.input.name } }, 2, attacker.input.driverId, victim.input.driverId);
    for (const [car, k] of [[attacker, 1], [victim, 0.85]] as const) {
      const roll = nextRandom(rng) * k;
      if (roll > 1 - severity * 0.42) this.#retire(car, 'accident');
      else if (roll > 0.45) {
        car.damage = clamp(car.damage + range(rng, 0.25, 0.8) * severity * 2, 0, 1);
        car.progress -= range(rng, 1, 5) / car.input.lapTime;
      }
    }
    if (chance(rng, 0.42)) {
      const seconds = severity > 0.6 ? 10 : 5;
      attacker.pendingPenalty += seconds;
      this.#event('penalty', { key: 'race.penaltyContact', params: { driver: attacker.input.name, seconds } }, 2, attacker.input.driverId);
    }
  }

  #retire(car: CarState, why: 'mechanical' | 'accident'): void {
    if (car.status !== 'running') return;
    const rng = this.#rng;
    car.status = why;
    car.outLap = Math.max(0, Math.floor(car.progress));
    car.pitLeft = 0;
    this.#event('retire', { key: why === 'mechanical' ? 'race.mechanical' : 'race.accident', params: { driver: car.input.name } }, 3, car.input.driverId);
    if (this.flag === 'red' || this.flag === 'finished') return;
    const roll = nextRandom(rng);
    const street = this.input.circuit.street ? 0.12 : 0;
    if (why === 'accident') {
      if (roll < 0.03 + street * 0.25 && this.leaderLap > 1) this.#redFlag();
      else if (roll < 0.52 + street) this.#safetyCar();
      else if (roll < 0.76) this.#vsc();
      else this.#yellow(car.sector);
    } else if (roll < 0.14 + street) this.#safetyCar();
    else if (roll < 0.42) this.#vsc();
    else this.#yellow(car.sector);
  }

  #safetyCar(): void {
    if (this.flag === 'sc') {
      this.flagUntil = Math.max(this.flagUntil, this.time + this.input.circuit.baseLap * 2);
      return;
    }
    if (this.input.laps - this.leaderLap < 1) return this.#yellow(0);
    this.flag = 'sc';
    this.safetyCars++;
    this.flagUntil = this.time + this.input.circuit.baseLap * SC_FACTOR * range(this.#rng, 2.6, 4.6);
    this.#event('sc', { key: 'race.safetyCar' }, 3);
  }
  #vsc(): void {
    // 2015 öncesinde sanal güvenlik aracı yoktu; aynı olay sarı bayrakla geçilir.
    if (!this.era.vsc) return this.#yellow(0);
    if (this.flag === 'sc' || this.flag === 'vsc') return;
    this.flag = 'vsc';
    this.flagUntil = this.time + this.input.circuit.baseLap * range(this.#rng, 0.9, 2);
    this.#event('vsc', { key: 'race.vsc' }, 2);
  }
  #yellow(sector: number): void {
    if (this.flag !== 'green') return;
    this.flag = 'yellow';
    this.yellowSector = sector;
    this.flagUntil = this.time + range(this.#rng, 25, 70);
    this.#event('yellow', { key: 'race.yellow', params: { sector: sector + 1 } }, 1);
  }
  /** Yarış durur, sıra korunur, lastik değişimi serbesttir, dururken kalkışla sürer. */
  #redFlag(): void {
    this.flag = 'red';
    this.flagUntil = this.time + 40;
    this.#event('red', { key: 'race.red' }, 3);
  }

  #restart(): void {
    const rng = this.#rng;
    const lead = this.#order.find((c) => c.status === 'running');
    if (!lead) return;
    const base = Math.floor(lead.progress);
    let i = 0;
    for (const car of this.#order) {
      if (car.status !== 'running') continue;
      const lapsDown = Math.max(0, base - Math.floor(car.progress + 0.02));
      car.progress = base - lapsDown - (i * 0.18 - gauss(rng) * 0.25) / car.input.lapTime;
      car.pitLeft = 0;
      car.temp = 0.4;
      car.damage *= 0.3;
      const left = this.input.laps - base;
      const choice = this.#chooseCompound(car, left);
      const next = this.#sameSet(car, choice) ? car.compound : choice;
      if (!this.#sameSet(car, next)) {
        car.wear = 0;
        car.tyreAge = 0;
      }
      car.compound = next;
      if (!car.used.includes(next)) car.used.push(next);
      car.pitRequest = null;
      car.lapStart = this.time;
      car.sectorStart = this.time;
      i++;
    }
    this.flag = 'green';
    this.#event('restart', { key: 'race.restart' }, 2);
    this.#rank();
  }

  /** 2005: kuru lastik yarış boyunca değişmez, durakta yalnızca yakıt alınır. */
  #sameSet(car: CarState, next: Compound): boolean {
    return this.era.tyres === 'one-set' && isDry(car.compound) && isDry(next);
  }

  #rank(): void {
    this.#order.sort((a, b) => {
      const ra = a.status === 'running' || a.status === 'finished';
      const rb = b.status === 'running' || b.status === 'finished';
      if (ra !== rb) return ra ? -1 : 1;
      if (a.status === 'finished' && b.status === 'finished') return Math.floor(b.progress) - Math.floor(a.progress) || a.finishTime - b.finishTime;
      if (a.status === 'finished') return -1;
      if (b.status === 'finished') return 1;
      return b.progress - a.progress || a.input.grid - b.input.grid;
    });
    const leader = this.#order[0];
    this.#order.forEach((c, i) => {
      c.position = i + 1;
      if (c.status !== 'running' || !leader) return;
      const lap = c.input.lapTime * 1.04;
      c.gapLeader = Math.max(0, (leader.progress - c.progress) * lap);
      c.gapAhead = i === 0 ? 0 : Math.max(0, (this.#order[i - 1]!.progress - c.progress) * lap);
    });
  }

  /** Aracın şu anki koşulda, trafiksiz bir tur süresi. */
  cleanLap(car: CarState): number {
    const c = car.input;
    const ref = this.input.circuit.baseLap;
    const left = clamp(car.fuel, 0, 1);
    const wetSkill = this.wetness > 0.08 ? (90 - c.wet) * 0.00045 * ref * Math.min(1, this.wetness * 2) : 0;
    const temp = car.temp < 0.4 ? (0.4 - car.temp) * 0.035 : car.temp > 0.78 ? (car.temp - 0.78) * 0.05 : 0;
    const pace = [0.0105, 0.005, 0, -0.0035, -0.0062][car.pace + 2]!;
    const energy = car.energy === 1 && car.battery > 0.05 ? -0.0022 : car.energy === -1 ? 0.0028 : 0;
    const fuelMode = car.fuelMode === 1 ? -0.0016 : car.fuelMode === -1 ? 0.0032 : 0;
    return (
      c.lapTime +
      ref * (TYRES[car.compound].pace + wearLoss(car.wear) + wetLoss(car.compound, this.wetness) + temp + pace + energy + fuelMode + fuelLoss(left, this.input.laps) + car.damage * 0.022 - this.#grip) +
      wetSkill + car.lapNoise
    );
  }

  #wearRate(car: CarState): number {
    const { circuit } = this.input;
    const stress = 0.65 + circuit.tyreStress * 0.7;
    const care = 1.32 - car.input.tyreSkill * 0.0025 - car.input.tyreCare * 0.0021;
    const pace = [0.68, 0.83, 1, 1.22, 1.5][car.pace + 2]!;
    const heat = car.temp > 0.78 ? 1 + (car.temp - 0.78) * 2 : 1;
    const dryOut = !isDry(car.compound) && this.wetness < 0.2 ? 2.6 : 1;
    const wet = isDry(car.compound) ? 1 - this.wetness * 0.5 : 1;
    // Lastik ömrü tur sayısına değil yaklaşık 305 km'lik mesafeye bağlıdır.
    const lapShare = circuit.km / 305;
    return (lapShare / (TYRES[car.compound].life * this.era.tyreLife)) * stress * care * pace * heat * dryOut * wet;
  }

  #chooseCompound(car: CarState, lapsLeft: number): Compound {
    const want = bestCompound(this.wetness);
    if (want !== 'dry') return want;
    const wetRace = car.used.some((c) => !isDry(c));
    const needOther = this.era.tyres === 'two' && !this.input.sprint && !wetRace && new Set(car.used.filter(isDry)).size < 2;
    const share = (lapsLeft * this.input.circuit.km) / 305;
    const stress = 0.65 + this.input.circuit.tyreStress * 0.7;
    const options = (['soft', 'medium', 'hard'] as const).filter((c) => !needOther || !car.used.includes(c));
    let best: Compound = options[0] ?? 'hard';
    let bestCost = Infinity;
    for (const c of options) {
      const end = Math.min(1.6, (share / (TYRES[c].life * this.era.tyreLife)) * stress);
      const cost = TYRES[c].pace + wearLoss(end) * 0.45 + (end > 1 ? (end - 1) * 0.1 : 0);
      if (cost < bestCost) [best, bestCost] = [c, cost];
    }
    return best;
  }

  /** Duvardaki stratejist: plan, aşınma, hava, güvenlik aracı ve rakibe göre karar verir. */
  #strategist(car: CarState): void {
    const { laps, circuit } = this.input;
    const lap = Math.floor(car.progress);
    const left = laps - lap;
    if (left < 1 || car.pitLeft > 0) return;
    const rng = this.#rng;
    const skill = car.input.strategist;

    const want = bestCompound(this.wetness);
    const have = isDry(car.compound) ? 'dry' : car.compound;
    if (want !== have) {
      const gain = (compoundLoss(car.compound, this.wetness) - compoundLoss(want === 'dry' ? 'medium' : want, this.wetness)) * circuit.baseLap;
      const caution = 1.2 + (90 - skill) * 0.03 + nextRandom(rng) * 1.5;
      // Yeni lastik takmışken kararsız havada yeniden pite koşma.
      const settled = car.tyreAge >= 6 || gain > circuit.baseLap * 0.06;
      if (settled && gain > caution && gain * Math.min(left, 10) > circuit.pitLoss) {
        car.pitRequest = this.#chooseCompound(car, left);
        return;
      }
    }
    if (left <= 1) return;
    const plan = car.input.plan;
    const wetRace = car.used.some((c) => !isDry(c));
    const needOther = this.era.tyres === 'two' && !this.input.sprint && !wetRace && new Set(car.used).size < 2;
    if (this.refuelling) return this.#fuelStop(car, lap, left, want, needOther);
    const rate = this.#wearRate(car);
    const endWear = car.wear + rate * left;
    const cheap = this.flag === 'sc' ? 0.45 : this.flag === 'vsc' ? 0.6 : 1;
    const planned = plan[car.planIndex];
    const due = planned && isDry(car.compound) && !this.input.sprint ? lap >= planned.until && planned.until < laps - 1 : false;
    const worn = car.wear > 0.84 && left > 3 && endWear > 1.02;
    const bargain = cheap < 1 && left > 4 && (car.wear > 0.32 || needOther) && (needOther || endWear > 0.9) && chance(rng, 0.55 + skill * 0.004);
    const mustNow = needOther && left <= 3 && isDry(car.compound) && want === 'dry';
    // Yeni lastik, pit kaybını kalan turlarda geri kazandırmıyorsa durma.
    const future = wearLoss(Math.min(1.5, endWear)) * circuit.baseLap * left * 0.6;
    const damaged = car.damage > 0.45 && left > 5;
    if ((due && (needOther || future > circuit.pitLoss * 0.8)) || worn || bargain || mustNow || damaged) {
      const next = plan[car.planIndex + 1]?.compound;
      const usable = next && isDry(next) && want === 'dry' && (!needOther || !car.used.includes(next)) && left * rate * 0.8 < 1.25;
      car.pitRequest = usable ? next : this.#chooseCompound(car, left);
    }
  }

  /** Yakıt ikmalli yıllar: durak zamanını depo belirler, güvenlik aracında öne çekilebilir. */
  #fuelStop(car: CarState, lap: number, left: number, want: 'dry' | 'inter' | 'wet', needOther: boolean): void {
    const short = this.fuelLaps(car) < left;
    const oneSet = this.era.tyres === 'one-set';
    const due = short && lap >= car.fuelTo;
    const worn = !oneSet && car.wear > 0.86 && left > 5;
    const bargain = this.flag === 'sc' && short && left > 4 && car.fuelTo - lap < this.input.laps * 0.16 && chance(this.#rng, 0.55 + car.input.strategist * 0.004);
    const mustNow = needOther && left <= 3 && isDry(car.compound) && want === 'dry';
    if (!due && !worn && !bargain && !mustNow && !(car.damage > 0.45 && left > 5)) return;
    const step = car.input.plan[car.planIndex + 1];
    const end = step && step.until - lap >= 4 ? step.until : this.input.laps;
    const usable = step && isDry(step.compound) && want === 'dry' && (!needOther || !car.used.includes(step.compound));
    car.pitRequest = usable ? step.compound : this.#chooseCompound(car, end - lap);
  }

  /** Otomatik tempo: yakında rakip varsa bastırır, lastik ya da yakıt azsa korur. */
  #autoPace(car: CarState): void {
    const left = this.input.laps - car.progress;
    const ending = car.wear + this.#wearRate(car) * Math.min(left, 12);
    const fighting = car.gapAhead > 0 && car.gapAhead < 1.8;
    const threatened = (this.#order[car.position]?.gapAhead ?? 9) < 1.2;
    let pace = 0;
    if (car.wear > 0.75 && left > 4) pace = -1;
    else if (left < 6 && ending < 1) pace = 1;
    else if (fighting && car.wear < 0.6) pace = car.input.aggression > 0.55 ? 1 : 0;
    if (this.flag === 'sc' || this.flag === 'vsc') pace = -2;
    if (fighting && left < 3 && car.wear < 0.9) pace = 2;
    car.pace = pace as PaceMode;
    if (this.era.battery) car.energy = car.battery > 0.55 && (fighting || threatened) ? 1 : car.battery < 0.25 ? -1 : 0;
    car.defend = threatened;
    car.fuelMode = car.fuel < ((this.refuelling ? car.fuelTo - car.progress : left) / this.input.laps) * 0.985 ? -1 : 0;
  }

  step(): void {
    if (this.finished) return;
    // Izgara, start verilene kadar olaysız durur.
    if (this.tick === 0) this.#start();
    this.tick++;
    if (this.time === FIRST_CORNER) this.#firstCorner();
    const { circuit, laps, weather } = this.input;
    const rain = rainAt(weather, this.time);
    this.totalRainSeen = Math.max(this.totalRainSeen, rain);
    // Yağmur ıslatır; güneş, rüzgâr ve araçlar kurutur.
    const drying = this.wetness > 0 ? (0.00042 + weather.temperature * 0.000009 + weather.wind * 0.000006) * (1 - rain) : 0;
    this.wetness = clamp(this.wetness + (rain > 0.03 ? rain * 0.0042 * (rain > this.wetness ? 1 : 0.15) : -drying) * TICK * 2, 0, 1);
    // Kuru zeminde lastik izi pisti hızlandırır, yağmur siler.
    this.#grip = clamp(this.#grip + (this.wetness > 0.1 ? -0.00002 : 0.0000012), 0, 0.007);
    if (this.time % 20 === 0) {
      const now = bestCompound(this.wetness);
      if (now !== this.#rainTold) {
        this.#event(now === 'dry' ? 'dry' : 'rain', { key: now === 'dry' ? 'race.nowDry' : now === 'inter' ? 'race.nowInter' : 'race.nowWet' }, 2);
        this.#rainTold = now;
      }
    }

    if (this.flag !== 'green' && this.flag !== 'finished' && this.time >= this.flagUntil) {
      if (this.flag === 'red') this.#restart();
      else {
        const was = this.flag;
        this.flag = 'green';
        this.yellowSector = -1;
        if (was !== 'yellow') this.#event('green', { key: was === 'sc' ? 'race.scIn' : 'race.vscEnd' }, 2);
      }
    }
    if (this.flag === 'red') return;

    const running = this.#order.filter((c) => c.status === 'running');
    if (running.length === 0) return this.#finish();

    const pitBusy = new Set<string>();
    for (const c of running) if (c.pitLeft > 0) pitBusy.add(c.input.teamId);

    // Pist üzerindeki sıra (tur bindirme dahil): en önde olandan geriye.
    const phase = (c: CarState): number => ((c.progress % 1) + 1) % 1;
    const onTrack = running.filter((c) => c.pitLeft <= 0).sort((a, b) => phase(b) - phase(a));
    const lead = running[0]!;

    for (let i = 0; i < onTrack.length; i++) {
      const car = onTrack[i]!;
      const ref = car.input.lapTime * 1.04;
      let lapTime = this.cleanLap(car);
      const ahead = onTrack.length > 1 ? onTrack[(i - 1 + onTrack.length) % onTrack.length]! : undefined;
      let gap = Infinity;
      if (ahead && ahead !== car) gap = (((phase(ahead) - phase(car)) % 1) + 1) % 1 * ref;

      if (this.flag === 'sc') {
        const queued = car === lead || gap < 1.1;
        lapTime = circuit.baseLap * (queued ? SC_FACTOR + (gap < 0.7 && car !== lead ? 0.08 : 0) : SC_CATCH);
      } else if (this.flag === 'vsc') lapTime = circuit.baseLap * VSC_FACTOR;
      else if (this.flag === 'yellow' && car.sector === this.yellowSector) lapTime *= 1.06;

      let step = TICK / lapTime;
      if (ahead && ahead !== car && this.flag !== 'sc' && this.flag !== 'vsc') step = this.#traffic(car, ahead, gap, step, ref);
      else if (this.flag === 'sc' && car !== lead && gap < 0.5) step *= 0.5;

      if (this.era.battery) car.battery = clamp(car.battery + (car.energy === 1 ? -0.0016 : car.energy === -1 ? 0.0019 : 0.0007) * TICK * (this.flag === 'sc' ? 2 : 1), 0, 1);
      if (car.energy === 1 && car.battery <= 0.02) car.energy = 0;
      const heat = 0.5 + car.pace * 0.07 + (circuit.temperature - 24) * 0.004 + (gap < 1 ? 0.12 : 0) - (this.flag === 'sc' ? 0.28 : 0) - this.wetness * 0.12 * (isDry(car.compound) ? 1.6 : 0.4);
      car.temp += (heat - car.temp) * 0.012 * TICK;
      const slow = this.flag === 'sc' || this.flag === 'vsc';
      car.wear += this.#wearRate(car) * step * (slow ? 0.35 : 1);
      car.fuel -= (step / laps) * (car.fuelMode === 1 ? 1.055 : car.fuelMode === -1 ? 0.94 : 0.992) * (slow ? 0.5 : 1);
      const before = car.progress;
      car.progress += step;
      this.#sectors(car, step);
      if (Math.floor(car.progress) > Math.floor(before) && Math.floor(car.progress) > car.lapsDone) this.#lineCrossed(car, pitBusy, this.time - ((car.progress % 1) / step) * TICK);
    }

    for (const car of running) {
      if (car.pitLeft <= 0 || car.status !== 'running') continue;
      car.pitLeft -= TICK;
      car.pitLeft = Math.max(0, car.pitLeft);
    }
    if (!this.finished) this.#rank();
    if (this.#order.every((c) => c.status !== 'running')) this.#finish();
  }

  /** Öndeki araca göre: tur bindirme, takım emri, kirli hava ve geçiş denemesi. */
  #traffic(car: CarState, ahead: CarState, gap: number, step: number, ref: number): number {
    const rng = this.#rng;
    if (gap > 2.2) return step;
    const lapped = ahead.progress < car.progress - 0.5;
    if (lapped) return gap < 0.8 ? step * 0.997 : step;
    const lapping = ahead.progress > car.progress + 0.5;
    if (lapping) return step; // öndeki zaten tur bindiriyor

    // Kirli hava: arka bastırma kaybı, bastırma isteyen pistte daha çok.
    if (gap < 1.6) step *= 1 - (1.6 - gap) * 0.0052 * (0.4 + this.input.circuit.downforce);
    const attack = step * ref;
    const wouldGap = gap - (attack - TICK / (this.cleanLap(ahead) / ref));
    if (gap > MIN_GAP + 0.15 && wouldGap > MIN_GAP) return step;

    const mate = car.input.teamId === ahead.input.teamId;
    if (mate && ahead.team === 'letPass') {
      ahead.team = 'free';
      this.#event('order', { key: 'race.swapped', params: { a: car.input.name, b: ahead.input.name } }, 2, car.input.driverId, ahead.input.driverId);
      return this.#pass(ahead, gap, ref);
    }
    const hold = Math.min(step, TICK / this.cleanLap(ahead) + Math.max(0, gap - MIN_GAP) / ref);
    if (mate && car.team === 'hold') return hold;
    if (this.flag === 'yellow' || this.time < car.attemptAt) return hold;

    // Turda birkaç uygun nokta vardır; her birinde tek deneme.
    car.attemptAt = this.time + this.input.circuit.baseLap / (this.input.circuit.overtaking > 0.5 ? 3 : 2);
    const faster = (this.cleanLap(ahead) - this.cleanLap(car)) / this.input.circuit.baseLap;
    // DRS yağmurda ve ilk iki turda kapalıdır.
    const drs = this.input.aid === 'drs' && this.wetness < 0.1 && this.leaderLap > 2 ? 0.0055 : 0;
    const boost = this.input.aid === 'overtake-mode' ? (car.battery > 0.2 ? 0.006 : 0) : drs + (car.battery > 0.2 ? 0.001 : 0);
    const guard = ahead.defend ? 0.004 : 0;
    const skill = (car.input.racecraft - ahead.input.racecraft) * 0.00022;
    const edge = faster + boost - guard + skill + (car.input.aggression - 0.5) * 0.002;
    const first = this.time < this.input.circuit.baseLap ? 1.6 : 1;
    const p = clamp((0.05 + edge * 23) * (0.12 + this.input.circuit.overtaking * 1.25) * first, 0.003, 0.85);
    car.battery = Math.max(0, car.battery - 0.05);
    if (ahead.defend) ahead.wear += 0.0012;
    if (chance(rng, p)) {
      this.#event('overtake', { key: 'race.overtake', params: { a: car.input.name, b: ahead.input.name, pos: ahead.position } }, ahead.position <= 3 ? 3 : 1, car.input.driverId, ahead.input.driverId);
      return this.#pass(ahead, gap, ref);
    }
    const risk = 0.0035 * (0.5 + car.input.aggression) * (1 + this.wetness) * (car.pace === 2 ? 1.7 : 1) * (ahead.defend ? 1.25 : 1) * (mate ? 0.5 : 1);
    if (gap < CONTACT_GAP + 0.25 && chance(rng, risk)) this.#contact(car, ahead, range(rng, 0.3, 0.9));
    return hold;
  }

  #pass(ahead: CarState, gap: number, ref: number): number {
    ahead.attemptAt = this.time + this.input.circuit.baseLap * 0.4;
    ahead.progress -= 0.12 / ref;
    return (gap + 0.3) / ref;
  }

  #sectors(car: CarState, step: number): void {
    const phase = car.progress - Math.floor(car.progress);
    const now = Math.min(2, Math.floor(phase * 3));
    if (now === car.sector || car.progress < 0) return;
    // Yarım saniyelik adım içinde çizgiyi tam ne zaman geçtiği
    const exact = this.time - ((phase - now / 3) / step) * TICK;
    const time = exact - car.sectorStart;
    car.sectors[car.sector as 0 | 1 | 2] = time;
    const s = car.sector as 0 | 1 | 2;
    if (time > 5 && this.flag !== 'sc') {
      car.bestSectors[s] = Math.min(car.bestSectors[s], time);
      this.bestSectors[s] = Math.min(this.bestSectors[s], time);
    }
    car.sector = now;
    car.sectorStart = exact;
  }

  #lineCrossed(car: CarState, pitBusy: Set<string>, exact: number): void {
    const { laps, circuit } = this.input;
    const rng = this.#rng;
    const lap = Math.floor(car.progress);
    const c = car.input;
    car.lapsDone = lap;
    car.lastLap = exact - car.lapStart;
    car.lapStart = exact;
    car.lastSectors = [...car.sectors];
    car.tyreAge++;
    if (lap > 1 || car.lastLap > circuit.baseLap * 0.8) {
      if (car.lastLap < car.bestLap && lap > 1) car.bestLap = car.lastLap;
      if (lap > 1 && car.lastLap < this.bestLap && this.flag === 'green') {
        this.bestLap = car.lastLap;
        if (lap > 5 && this.bestLapDriver !== c.driverId) this.#event('fastest', { key: 'race.fastest', params: { driver: c.name } }, 1, c.driverId);
        this.bestLapDriver = c.driverId;
      }
    }
    car.lapHistory.push({ lap, time: car.lastLap, position: car.position, compound: car.compound });

    if (lap >= laps || this.#winnerTime > 0) {
      car.status = 'finished';
      car.finishTime = exact;
      if (this.#winnerTime === 0) {
        this.#winnerTime = this.time;
        this.#event('finish', { key: 'race.winner', params: { driver: c.name } }, 3, c.driverId);
      }
      return;
    }
    if (lap === laps - 1 && !this.#lastLapTold) {
      this.#lastLapTold = true;
      this.#event('lastLap', { key: 'race.lastLap' }, 1);
    }

    car.lapNoise = gauss(rng) * (0.06 + (100 - c.consistency) * 0.0085) * (1 + this.wetness);
    const mistake = 0.0025 + (100 - c.consistency) * 0.00026 * (1 + Math.max(0, car.pace) * 0.7) * (1 + this.wetness * 2.5) * (car.wear > 0.85 ? 2 : 1);
    if (this.flag === 'green' && chance(rng, mistake)) {
      if (chance(rng, 0.11 + this.wetness * 0.1 + (circuit.street ? 0.08 : 0))) return this.#retire(car, 'accident');
      const lost = range(rng, 1, 6);
      car.lapNoise += lost;
      this.#event('mistake', { key: 'race.mistake', params: { driver: c.name } }, 1, c.driverId);
    }
    if (this.flag === 'green' && chance(rng, 0.012 + Math.max(0, car.pace) * 0.011)) {
      car.trackLimits++;
      if (car.trackLimits === 3) this.#event('warning', { key: 'race.limitsWarning', params: { driver: c.name } }, 1, c.driverId);
      if (car.trackLimits >= 4) {
        car.trackLimits = 0;
        car.pendingPenalty += 5;
        this.#event('penalty', { key: 'race.penaltyLimits', params: { driver: c.name, seconds: 5 } }, 2, c.driverId);
      }
    }
    if (chance(rng, (c.failure / laps) * (1 + Math.max(0, car.pace) * 0.18 + (car.fuelMode === 1 ? 0.12 : 0) + (circuit.temperature > 28 ? 0.15 : 0)))) return this.#retire(car, 'mechanical');
    if (car.fuel <= 0.002 && laps - lap > 0.5) {
      this.#event('fuel', { key: 'race.outOfFuel', params: { driver: c.name } }, 3, c.driverId);
      return this.#retire(car, 'mechanical');
    }
    if (car.wear > 0.86 && !car.cliffTold && c.isPlayer) {
      car.cliffTold = true;
      this.#event('cliff', { key: 'race.cliff', params: { driver: c.name } }, 1, c.driverId);
    }

    if (car.auto) this.#autoPace(car);
    if (car.autoPit && !car.pitRequest) this.#strategist(car);
    // Depo bir tur daha yetmeyecekse, pit kararı oyuncuda olsa bile araç içeri girer.
    if (this.refuelling && !car.pitRequest && laps - lap > 1 && this.fuelLaps(car) < 1.25) car.pitRequest = isDry(car.compound) === (bestCompound(this.wetness) === 'dry') ? car.compound : this.#chooseCompound(car, laps - lap);
    if (car.pitRequest && PIT_COMPOUNDS.includes(car.pitRequest)) this.#pit(car, car.pitRequest, pitBusy);
  }

  #pit(car: CarState, compound: Compound, pitBusy: Set<string>): void {
    const rng = this.#rng;
    const c = car.input;
    let stop = Math.max(1.8, c.pitMean + gauss(rng) * 0.22);
    if (chance(rng, c.pitError)) {
      stop += range(rng, 2.5, 11);
      this.#event('slowStop', { key: 'race.slowStop', params: { driver: c.name, time: stop.toFixed(1) } }, 2, c.driverId);
    }
    // Yakıt ve lastik aynı anda alınır; uzun süren belirler.
    const lap = Math.floor(car.progress);
    if (this.refuelling) stop = Math.max(stop, fuelTime(this.#fill(car, lap, c.plan[car.planIndex + 1]?.until)) + gauss(rng) * 0.15);
    const wait = pitBusy.has(c.teamId) ? range(rng, 3, 6) : 0;
    const speed = this.flag === 'sc' ? 0.62 : this.flag === 'vsc' ? 0.7 : 1;
    if (car.damage > 0.2) stop += 6 * car.damage;
    const served = car.pendingPenalty;
    car.pendingPenalty = 0;
    car.pitLeft = Math.round((this.input.circuit.pitLoss * speed + stop + wait + served) / TICK) * TICK;
    car.pitTotal = car.pitLeft;
    pitBusy.add(c.teamId);
    car.stops++;
    car.stopTimes.push(stop);
    car.planIndex++;
    if (this.#sameSet(car, compound)) compound = car.compound;
    else {
      car.wear = 0;
      car.tyreAge = 0;
    }
    car.compound = compound;
    if (!car.used.includes(compound)) car.used.push(compound);
    car.temp = 0.32;
    car.damage *= 0.25;
    car.pitRequest = null;
    car.cliffTold = false;
    this.#event('pit', { key: served > 0 ? 'race.pitPenalty' : 'race.pit', params: { driver: c.name, time: stop.toFixed(1), tyre: { key: `tyre.${compound}` }, seconds: served } }, 1, c.driverId);
    if (chance(rng, 0.006)) {
      car.addedPenalty += 5;
      this.#event('penalty', { key: 'race.penaltyPit', params: { driver: c.name, seconds: 5 } }, 2, c.driverId);
    }
  }

  #finish(): void {
    if (this.finished) return;
    this.finished = true;
    this.flag = 'finished';
    // 2007'den beri kuru yarışta iki farklı hamur zorunludur.
    if (!this.input.sprint && this.era.tyres === 'two') {
      for (const car of this.cars) {
        if (car.status === 'finished' && car.used.every(isDry) && new Set(car.used).size < 2) {
          car.status = 'disqualified';
          car.disqualified = true;
          this.#event('penalty', { key: 'race.dsqTyres', params: { driver: car.input.name } }, 3, car.input.driverId);
        }
      }
    }
  }

  /** Cezalar eklenmiş resmî sıralama. Puanlar sezon kurallarından gelir; en hızlı tur puanı yalnızca ilk 10'a verilir. */
  classify(points: readonly number[], fastestLapPoint = false): SessionResult {
    if (!this.finished) throw new Error('Yarış bitmedi');
    const total = (c: CarState) => c.finishTime + c.pendingPenalty + c.addedPenalty;
    const lapsOf = (c: CarState) => (c.status === 'finished' || c.disqualified ? Math.min(this.input.laps, Math.floor(c.progress)) : c.outLap);
    const done = this.cars.filter((c) => c.status === 'finished').sort((a, b) => lapsOf(b) - lapsOf(a) || total(a) - total(b));
    const out = this.cars.filter((c) => c.status !== 'finished').sort((a, b) => Number(a.disqualified) - Number(b.disqualified) || lapsOf(b) - lapsOf(a) || a.input.grid - b.input.grid);
    const winner = done[0];
    const pit: SessionResult['pit'] = {};
    for (const c of this.cars) {
      for (const t of c.stopTimes) {
        const p = (pit[c.input.teamId] ??= { best: 99, total: 0, count: 0 });
        p.best = Math.round(Math.min(p.best, t) * 100) / 100;
        p.total = Math.round((p.total + t) * 100) / 100;
        p.count++;
      }
    }
    return {
      rows: [...done, ...out].map((c, i) => ({
        driverId: c.input.driverId, teamId: c.input.teamId, position: i + 1, grid: c.input.grid, laps: lapsOf(c),
        gap: c.status === 'finished' && winner ? Math.round((total(c) - total(winner)) * 1000) / 1000 : 0,
        status: c.status === 'running' ? 'mechanical' : c.status,
        points: c.status === 'finished' ? (points[i] ?? 0) + (fastestLapPoint && i < 10 && c.input.driverId === this.bestLapDriver ? 1 : 0) : 0, stops: c.stops,
        bestLap: Number.isFinite(c.bestLap) ? Math.round(c.bestLap * 1000) / 1000 : 0, penalty: c.pendingPenalty + c.addedPenalty,
      })),
      fastestLapDriver: this.bestLapDriver, safetyCars: this.safetyCars, wet: this.totalRainSeen > 0.15, pit,
    };
  }
}
