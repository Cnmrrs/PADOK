import { say } from '../i18n/i18n';
import { MODERN_ERA, type EraRules, type SeasonPack } from '../model/season';

export const eraOfPack = (pack: SeasonPack): EraRules => pack.rules.era ?? MODERN_ERA;

/** Sezonun bugünden ayrılan, oyunda gerçekten uygulanan kuralları. */
export function eraNotes(pack: SeasonPack): string[] {
  const e = eraOfPack(pack);
  const out: string[] = [];
  if (e.qualifying === 'hour') out.push(say('Sıralama tek seans, bir saat; en iyi tur geçerli.', 'One-hour qualifying session, best lap counts.'));
  if (e.qualifying === 'single-lap') out.push(say('Sıralamada her pilotun tek turu var.', 'Each driver gets a single qualifying lap.'));
  if (e.refuelling) out.push(say('Yarışta yakıt ikmali yapılır; durak zamanını depo belirler.', 'Refuelling in the race; the tank decides when you stop.'));
  if (e.tyres === 'one-set') out.push(say('Kuru lastik yarış boyunca değiştirilemez.', 'Dry tyres cannot be changed during the race.'));
  if (e.tyres === 'free') out.push(say('İki farklı hamur kullanma zorunluluğu yok.', 'No need to use two different compounds.'));
  if (!e.battery) out.push(say('Araçta batarya desteği yok.', 'The cars have no battery boost.'));
  if (pack.rules.overtakingAid.value === 'none') out.push(say('DRS yok, geçmek zordur.', 'No DRS, overtaking is hard.'));
  if (!e.vsc) out.push(say('Sanal güvenlik aracı yok.', 'No virtual safety car.'));
  if (e.sprintSetsGrid) out.push(say('Sprint sonucu yarışın başlangıç sırasını belirler.', 'The sprint result sets the race grid.'));
  if (e.finalRaceMultiplier > 1) out.push(say('Son yarışta puanlar iki katı.', 'Double points at the final race.'));
  if (pack.rules.costCapUsd.value === 0) out.push(say('Bütçe sınırı yok.', 'No cost cap.'));
  if (pack.rules.testDays) out.push(pack.rules.testDays.value === 0 ? say('Sezon öncesi test yok.', 'No pre-season testing.') : say(`Sezon öncesi test ${pack.rules.testDays.value} gün.`, `${pack.rules.testDays.value} days of pre-season testing.`));
  if (pack.rules.tunnel) out.push(pack.rules.tunnel.value === 'equal' ? say('Rüzgâr tüneli hakkı herkese eşit.', 'Equal wind tunnel allowance for all.') : say('Gerideki takıma daha çok rüzgâr tüneli hakkı.', 'Slower teams get more wind tunnel time.'));
  return out;
}
