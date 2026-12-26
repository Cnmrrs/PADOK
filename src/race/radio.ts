import { seedRng } from '../core/rng';
import { pick, chance } from '../core/random';
import { say } from '../i18n/i18n';
import type { Compound, Person } from '../model/world';
import type { CarState, Order, RaceEvent, RaceSim } from './race-sim';

export type RadioAsk = 'tyres' | 'gap' | 'weather' | 'car' | 'plan';
export type RadioTalk = 'praise' | 'calm' | 'push' | 'scold';
export type RadioIntent = { order: Order } | { ask: RadioAsk } | { talk: RadioTalk };
export interface RadioLine { t: number; lap: number; who: 'me' | 'driver' | 'engineer' | 'rival'; name: string; text: string; driverId: string }

const plain = (s: string): string =>
  s.toLocaleLowerCase('tr').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ı/g, 'i').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();

const COMPOUND_WORDS: [RegExp, Compound][] = [
  [/tam islak|yagmur lastig|full wet|\bwets?\b/, 'wet'], [/gecis|intermediate|\binters?\b/, 'inter'], [/yumusak|\bsofts?\b/, 'soft'], [/\borta|medium/, 'medium'], [/\bsert|\bhards?\b/, 'hard'],
];

/** Serbest yazıyı emre, soruya ya da konuşmaya çevirir. Anlaşılmazsa null döner. */
export function parseRadio(raw: string, fallback: Compound): RadioIntent | null {
  const s = plain(raw);
  if (!s) return null;
  const has = (r: RegExp): boolean => r.test(s);
  const compound = COMPOUND_WORDS.find(([r]) => r.test(s))?.[1];
  if (has(/pite girme|pit iptal|pistte kal|disarida kal|girme|stay out|cancel (the )?(pit|stop)/)) return { order: { kind: 'pit', compound: null } };
  if (has(/kac tur|ne durumda|nasil|durum|how (are|is)|status|\bne\b.*\b(var|yapacak)/) || raw.trim().endsWith('?')) {
    if (has(/lasti|tyre|tire/)) return { ask: 'tyres' };
    if (has(/yagmur|hava|rain|weather/)) return { ask: 'weather' };
    if (has(/fark|gap|mesafe|arkada|onde/)) return { ask: 'gap' };
    if (has(/plan|strateji|strategy|\bpit/)) return { ask: 'plan' };
    return { ask: 'car' };
  }
  if (has(/\bpit|box|iceri gel|iceri gir|lastik degis/) || (compound && has(/tak|gec|gir/))) return { order: { kind: 'pit', compound: compound ?? fallback } };
  if (has(/yol ver|yer degis|gecsin|let (him|her|them|your)|swap/)) return { order: { kind: 'team', value: 'letPass' } };
  if (has(/yerini koru|pozisyon(unu)? koru|sirani koru|gecme|hold position/)) return { order: { kind: 'team', value: 'hold' } };
  if (has(/serbest|yarisabilirsin|free to race/)) return { order: { kind: 'team', value: 'free' } };
  if (has(/yakit.*(tasarruf|koru|idare)|lift and coast|save fuel|fuel save/)) return { order: { kind: 'fuel', value: -1 } };
  if (has(/batarya.*(kullan|bas)|enerji.*(kullan|bas)|gecis modu|overtake mode|use (the )?(battery|energy)/)) return { order: { kind: 'energy', value: 1 } };
  if (has(/batarya.*(doldur|sarj|koru)|enerji.*(topla|koru|sarj)|\bsarj|recharge|harvest/)) return { order: { kind: 'energy', value: -1 } };
  if (has(/savun|kapat|defend/)) return { order: { kind: 'defend', value: true } };
  if (has(/lastik.*(koru|idare)|yavasla|tempoyu dusur|manage|save.*(tyre|tire)|slow down/)) return { order: { kind: 'pace', value: -1 } };
  if (has(/sakin|acele etme|calm|relax/)) return { talk: 'calm' };
  if (has(/tam gaz|sonuna kadar|full push|flat out|everything/)) return { order: { kind: 'pace', value: 2 } };
  if (has(/\bbas\b|bastir|hizlan|atak|saldir|push|attack|faster/)) return { order: { kind: 'pace', value: 1 } };
  if (has(/normal tempo|standart|normal pace/)) return { order: { kind: 'pace', value: 0 } };
  if (has(/aferin|harika|bravo|super|cok iyi|tebrik|great|good job|well done/)) return { talk: 'praise' };
  if (has(/ne yapiyorsun|rezalet|yeter|kabul edilemez|unacceptable|what are you doing/)) return { talk: 'scold' };
  if (has(/hadi|yapabilirsin|come on|you can/)) return { talk: 'push' };
  return null;
}

const isHot = (p: Person): boolean => p.traits.includes('aggressive') || p.traits.includes('impatient');
const rngFor = (sim: RaceSim, id: string, salt: string) => seedRng(`${sim.input.seed}|radio|${id}|${sim.tick}|${salt}`);
const secs = (n: number): string => n.toFixed(1);

/** Emir pilota uymuyorsa itiraz eder; bastıran patronu ikinci kez dinler. */
export function refuses(sim: RaceSim, p: Person, car: CarState, order: Order, bond: number, asked: number): boolean {
  if (order.kind !== 'team' || order.value === 'free' || asked > 0 || p.traits.includes('teamPlayer')) return false;
  const chanceOf = 0.12 + (p.ambition - 60) * 0.008 + (isHot(p) ? 0.2 : 0) - bond * 0.004 + (car.position <= 5 ? 0.12 : 0) - (p.morale - 60) * 0.003;
  return chance(rngFor(sim, p.id, 'refuse'), Math.min(0.8, Math.max(0, chanceOf)));
}

export function orderReply(sim: RaceSim, p: Person, car: CarState, order: Order, refused: boolean): string {
  const rng = rngFor(sim, p.id, 'reply');
  const hot = isHot(p);
  if (refused) return pick(rng, [say('Bunu neden şimdi istiyorsunuz? Ben ondan daha hızlıyım.', 'Why now? I am faster than that.'), say('Hayır, bu adil değil. Bir daha düşünün.', 'No, that is not fair. Think again.')]);
  switch (order.kind) {
    case 'pace':
      if (order.value >= 1 && car.wear > 0.7) return say(`Basarım ama lastiklerin yüzde ${Math.round(car.wear * 100)} kadarı gitti, uzun sürmez.`, `I will push, but the tyres are ${Math.round(car.wear * 100)}% gone. It will not last.`);
      if (order.value >= 1) return hot ? say('Sonunda! Basıyorum.', 'Finally! Pushing now.') : say('Anlaşıldı, tempoyu artırıyorum.', 'Copy, raising the pace.');
      if (order.value < 0) return hot ? say('Bu tempoda uyuyacağım ama tamam.', 'I will fall asleep at this pace, but fine.') : say('Tamam, lastikleri idare ediyorum.', 'Okay, managing the tyres.');
      return say('Normal tempoya döndüm.', 'Back to normal pace.');
    case 'pit': return order.compound ? pick(rng, [say('Anlaşıldı, bu tur içeri geliyorum.', 'Copy, in this lap.'), say('Tamam, pite giriyorum. Hazır olun.', 'Okay, boxing. Be ready.')]) : say('Tamam, dışarıda kalıyorum.', 'Okay, staying out.');
    case 'energy': return !sim.era.battery ? say('Bu araçta batarya yok.', 'There is no battery in this car.') : order.value === 1 ? say('Bataryayı kullanıyorum.', 'Using the battery.') : order.value === -1 ? say('Şarj ediyorum, düzlükte biraz yavaş kalacağım.', 'Charging. I will be slower on the straights.') : say('Enerji dengeli moda alındı.', 'Energy back to balanced.');
    case 'fuel': return order.value === -1 ? say('Yakıt tasarrufundayım.', 'Saving fuel.') : say('Yakıt modu tamam.', 'Fuel mode set.');
    case 'defend': return order.value ? say('Kapıyı kapatıyorum.', 'Closing the door.') : say('Tamam, kendi çizgime dönüyorum.', 'Okay, back to my own line.');
    case 'team': return order.value === 'letPass' ? (hot ? say('Tamam ama yarıştan sonra bunu konuşacağız.', 'Fine, but we will talk after the race.') : say('Anlaşıldı, yer veriyorum.', 'Copy, letting them through.')) : order.value === 'hold' ? say('Tamam, arkasında kalıyorum.', 'Okay, staying behind.') : say('Güzel, yarışıyoruz.', 'Good, we are racing.');
    default: return say('Anlaşıldı.', 'Copy.');
  }
}

export function answer(sim: RaceSim, p: Person, car: CarState, ask: RadioAsk, strategist: number): string {
  if (ask === 'tyres') return car.wear > 0.8 ? say('Lastikler bitti, araç kayıyor.', 'The tyres are gone, I am sliding.') : car.wear > 0.5 ? say('Arka taraf gitmeye başladı ama idare ederim.', 'The rear is starting to go, but I can manage.') : say('Lastikler iyi durumda.', 'The tyres are in good shape.');
  if (ask === 'gap') return car.position === 1 ? say('Öndeyim, önüm temiz.', 'I am leading in clean air.') : say(`Öndekine fark ${secs(car.gapAhead)} saniye. ${car.gapAhead < 1.5 ? 'Kirli hava zorluyor.' : 'Yetişmem zaman alır.'}`, `Gap ahead is ${secs(car.gapAhead)}. ${car.gapAhead < 1.5 ? 'Dirty air is hurting.' : 'It will take time to catch up.'}`);
  if (ask === 'weather') {
    const rain = sim.forecastRain(12, strategist);
    return rain > 0.35 ? say('Mühendis: Radara göre yaklaşık on dakikaya yağmur var.', 'Engineer: radar shows rain in about ten minutes.') : sim.wetness > 0.1 ? say('Mühendis: Pist hâlâ ıslak, radar şimdilik sakin.', 'Engineer: the track is still wet, radar is calm for now.') : say('Mühendis: Yakın zamanda yağmur görmüyoruz.', 'Engineer: we see no rain any time soon.');
  }
  if (ask === 'plan') {
    const next = car.input.plan[car.planIndex];
    return next && next.until < sim.input.laps ? say(`Mühendis: Plan ${next.until}. tur civarında durmak.`, `Engineer: the plan is to stop around lap ${next.until}.`) : say('Mühendis: Plana göre bu lastikle bitiriyoruz.', 'Engineer: the plan is to finish on this set.');
  }
  return car.damage > 0.2 ? say('Araçta hasar var, virajlarda dengesiz.', 'I have damage, the car is unstable in corners.') : p.confidence > 65 ? say('Araç iyi, kendimi rahat hissediyorum.', 'The car is good, I feel comfortable.') : say('İdare eder. Ön taraf biraz tembel.', 'It is okay. The front is a bit lazy.');
}

export function talkReply(sim: RaceSim, p: Person, talk: RadioTalk): string {
  const rng = rngFor(sim, p.id, 'talk');
  if (talk === 'praise') return pick(rng, [say('Teşekkürler, ekip de iyi iş çıkarıyor.', 'Thanks, the crew is doing a great job too.'), say('Sağ ol. Henüz bitmedi.', 'Thanks. It is not over yet.')]);
  if (talk === 'calm') return isHot(p) ? say('Sakinim! Ben sadece yarışıyorum.', 'I am calm! I am just racing.') : say('Sakinim, merak etmeyin.', 'I am calm, no worries.');
  if (talk === 'scold') return p.confidence < 50 ? say('Biliyorum... elimden geleni yapıyorum.', 'I know... I am doing what I can.') : say('Bunu sonra konuşalım, şu an araç kullanıyorum.', 'Let us talk later, I am driving.');
  return say('Hadi yapalım bunu.', 'Let us do this.');
}

/** Olaylara kendiliğinden gelen kısa telsizler. Çoğu olay sessiz geçer. */
export function eventRadio(sim: RaceSim, e: RaceEvent, people: Record<string, Person>, mine: ReadonlySet<string>): RadioLine | null {
  const id = e.kind === 'overtake' && e.otherId && mine.has(e.otherId) ? e.otherId : e.driverId;
  const p = id ? people[id] : undefined;
  if (!p || !id) return null;
  const own = mine.has(id);
  const rng = seedRng(`${sim.input.seed}|chatter|${id}|${e.t}|${e.kind}`);
  if (!chance(rng, own ? 0.9 : 0.3)) return null;
  const hot = isHot(p);
  const lost = id === e.otherId;
  const text = ((): string | null => {
    switch (e.kind) {
      case 'overtake': return lost ? (own ? say('Tutamadım, düzlükte çok hızlıydı.', 'I could not hold it, too fast on the straight.') : null) : e.weight >= 2 || own ? pick(rng, [say('Geçtim! Sıradaki kim?', 'Got it! Who is next?'), say('Temiz geçiş, devam ediyoruz.', 'Clean move, on we go.')]) : null;
      case 'contact': return hot ? say('Bana çarptı! Hakemler bunu görüyor mu?', 'They hit me! Are the stewards seeing this?') : say('Temas oldu, aracı kontrol edin.', 'We had contact, check the car.');
      case 'retire': return say('Benim yarışım bitti. Üzgünüm.', 'That is it for me. Sorry, everyone.');
      case 'mistake': return own ? say('Hata bende, geniş gittim.', 'My mistake, I ran wide.') : null;
      case 'penalty': return hot ? say('Ceza mı? Şaka yapıyor olmalısınız.', 'A penalty? You must be joking.') : say('Anlaşıldı. Farkı açmamız gerek.', 'Understood. We need to build a gap.');
      case 'cliff': return say('Lastikler tamamen bitti, içeri almanız lazım.', 'The tyres are completely gone, you need to box me.');
      case 'slowStop': return say('Ne oldu orada? Çok uzun sürdü.', 'What happened there? That took ages.');
      case 'finish': return say('İşte bu! Herkese teşekkürler!', 'Yes! Thank you, everyone!');
      default: return null;
    }
  })();
  return text ? { t: e.t, lap: e.lap, who: own ? 'driver' : 'rival', name: p.name, text, driverId: id } : null;
}
