import type { AppContext } from '../../app/context';
import { clamp } from '../../core/random';
import { circuitOf, layoutOf, type Circuit } from '../../data/circuits';
import * as i18n from '../../i18n/i18n';
import { say, t } from '../../i18n/i18n';
import type { GameState } from '../../model/game-state';
import { MODERN_ERA, type EraRules } from '../../model/season';
import { SETUP_KEYS, type DriverWeekend, type SessionResult, type Setup, type StintPlan, type Weekend } from '../../model/world';
import type { QualiRisk } from '../../race/quali-sim';
import { strategyOptions } from '../../race/strategy';
import { Track } from '../../race/track';
import { forecast } from '../../race/weather';
import { overall, staffSkill } from '../../simulation/people';
import { currentSeason, nextWeekend } from '../../simulation/queries';
import { eraFor, sessionWeather, weekendInfo, type PracticeFocus } from '../../simulation/weekend';
import { button, facts, link, panel } from '../components';
import { raceStarted } from '../race/live';
import { h, type Child } from '../dom';
import { act, labelled, lapText, personLink, select, svg, table, tabs, teamName } from '../parts';

export function circuitMap(c: Circuit, cls = 'circuit-map'): SVGElement {
  const tr = new Track(c, 1);
  const b = tr.bounds;
  const pad = 90;
  const pts = Array.from(tr.xs, (x, i) => `${x.toFixed(0)},${(-tr.ys[i]!).toFixed(0)}`).join(' ');
  const start = tr.at(0);
  return svg('svg', { class: cls, viewBox: `${b.minX - pad} ${-b.maxY - pad} ${b.maxX - b.minX + pad * 2} ${b.maxY - b.minY + pad * 2}`, 'aria-hidden': 'true' },
    svg('polygon', { class: 'map-road', points: pts }), svg('circle', { class: 'map-start', cx: start.x, cy: -start.y, r: 38 }));
}

const circuitFacts = (c: Circuit): HTMLElement => {
  const word = (n: number) => (n > 0.66 ? say('Yüksek', 'High') : n > 0.36 ? say('Orta', 'Medium') : say('Düşük', 'Low'));
  const main = c.power >= c.downforce && c.power >= c.mechanical ? say('Motor gücü', 'Engine power') : c.downforce >= c.mechanical ? say('Bastırma kuvveti', 'Downforce') : say('Mekanik tutunma', 'Mechanical grip');
  return facts([[say('Uzunluk', 'Length'), `${i18n.number(c.km)} km`], [say('Yarış', 'Race'), say(`${c.laps} tur`, `${c.laps} laps`)], [say('En çok istediği', 'Rewards most'), main], [say('Lastik aşındırması', 'Tyre stress'), word(c.tyreStress)], [say('Geçiş kolaylığı', 'Overtaking'), word(c.overtaking)], [say('Yağış olasılığı', 'Chance of rain'), `%${Math.round(c.rain * 100)}`], [say('Pit kaybı', 'Pit loss'), say(`${c.pitLoss} sn`, `${c.pitLoss}s`)]]);
};

const focus: Record<string, PracticeFocus> = {};
const risk: Record<string, QualiRisk> = {};
let resultTab: 'race' | 'sprint' | 'quali' = 'race';

/** Pilotun ayar hakkındaki sözü. Kesin sayı verilmez. */
function comment(d: DriverWeekend): string {
  if (d.practiceRuns === 0) return say('Henüz piste çıkmadım, bir şey söyleyemem.', 'I have not run yet, I cannot tell.');
  const q = d.setupQuality;
  return q > 0.94 ? say('Araç tam istediğim gibi. Dokunmayın.', 'The car is exactly how I want it. Leave it.') : q > 0.85 ? say('Çok yakınız, küçük bir dokunuş yeter.', 'Very close, a small tweak is enough.') : q > 0.7 ? say('Fena değil ama virajlarda güvenemiyorum.', 'Not bad, but I cannot trust it in the corners.') : say('Araç dengesiz, bu ayarla zaman kaybediyoruz.', 'The car is unbalanced, we are losing time.');
}

function setupPanel(app: AppContext, w: Weekend, driverId: string, locked: boolean): Child {
  const d = w.drivers[driverId]!;
  const values: Setup = { ...d.setup };
  return h('div', { class: 'stack' }, h('blockquote', null, comment(d)),
    h('div', { class: 'sliders' }, SETUP_KEYS.map((k) => {
      const [lo, hi] = d.window[k];
      const out = h('output', null, values[k]);
      const input = h('input', { type: 'range', min: 0, max: 100, value: values[k], disabled: locked, 'data-k': `set-${driverId}-${k}`, 'aria-label': t(`setup.${k}`), oninput: () => { values[k] = Number(input.value); out.textContent = input.value; }, onchange: () => act(app, 'weekend/setSetup', { driverId, setup: { ...values } }) });
      return h('label', { class: 'slider' }, h('span', null, t(`setup.${k}`), ' ', out), h('span', { class: 'slider-window', vars: { '--lo': `${lo}%`, '--hi': `${100 - hi}%` }, 'aria-hidden': 'true' }), input, h('span', { class: 'field-hint' }, d.practiceRuns ? say(`Pilotun önerdiği aralık: ${Math.round(lo)}–${Math.round(hi)}`, `Suggested range: ${Math.round(lo)}–${Math.round(hi)}`) : say('Aralık antrenmanda belli olur', 'Range is learned in practice')));
    })));
}

export const planText = (plan: StintPlan[], era: EraRules = MODERN_ERA): string => {
  const stops = plan.slice(0, -1).map((x) => x.until).join(', ');
  // 2005'te durakta lastik değişmez, yalnızca yakıt alınır.
  if (era.tyres === 'one-set') return t(`tyre.${plan[0]!.compound}`) + (stops ? say(`, yakıt: ${stops}. tur`, `, fuel: lap ${stops}`) : '');
  return tyreText(plan);
};
const tyreText = (plan: StintPlan[]): string => plan.map((x) => t(`tyre.${x.compound}`)).join(' → ') + (plan.length > 1 ? say(` (${plan.slice(0, -1).map((x) => x.until).join(', ')}. tur)`, ` (lap ${plan.slice(0, -1).map((x) => x.until).join(', ')})`) : '');

function strategyPanel(app: AppContext, w: Weekend, driverId: string, c: Circuit): Child {
  const d = w.drivers[driverId]!;
  const era = eraFor(app.session.state!, w.year);
  if (raceStarted(app.session.state!)) return h('p', null, h('strong', null, say('Yarış planı', 'Race plan')), `: ${planText(d.plan, era)}`);
  const options = strategyOptions(c, c.laps, 1, era);
  const same = (a: StintPlan[], b: StintPlan[]) => JSON.stringify(a) === JSON.stringify(b);
  const all = options.some((o) => same(o.plan, d.plan)) ? options : [{ plan: d.plan, delta: 0, stops: d.plan.length - 1, time: 0 }, ...options];
  const at = Math.max(0, all.findIndex((o) => same(o.plan, d.plan)));
  return labelled(say('Yarış planı', 'Race plan'), select(all.map((o, i) => [String(i), `${planText(o.plan, era)}${o.delta > 0 ? `, +${Math.round(o.delta)} ${say('sn', 's')}` : ''}`] as [string, string]), String(at), (v) => act(app, 'weekend/setPlan', { driverId, plan: all[Number(v)]!.plan }), `plan-${driverId}`), say('Süre farkları kuru yarış tahminidir.', 'Time differences are dry-race estimates.'));
}

function weatherPanel(s: GameState, w: Weekend, c: Circuit, sprint: boolean): HTMLElement {
  const weather = sessionWeather(w, sprint ? 'sprint' : 'race');
  const total = ((sprint ? c.sprintLaps : c.laps) * c.baseLap * 1.08) / 60;
  const skill = staffSkill(s, s.playerTeamId, 'strategist');
  return panel(sprint ? say('Sprint için hava tahmini', 'Sprint forecast') : say('Yarış için hava tahmini', 'Race forecast'), [h('ul', { class: 'forecast' }, [0, 0.2, 0.4, 0.6, 0.8].map((k) => {
    const n = forecast(weather, w.seed, 0, k * total * 60, skill);
    return h('li', null, h('span', { class: 'muted' }, say(`${Math.round(k * total)}. dk`, `${Math.round(k * total)} min`)), h('strong', null, n > 0.55 ? say('Kuvvetli yağmur', 'Heavy rain') : n > 0.18 ? say('Yağmur', 'Rain') : say('Kuru', 'Dry')));
  })), h('p', { class: 'muted' }, say(`Pist çevresi ${weather.temperature} °C, rüzgâr ${weather.wind} km/sa. Tahmin strateji ekibinin seviyesine göre yanılabilir.`, `Ambient ${weather.temperature} °C, wind ${weather.wind} km/h. Accuracy depends on your strategy team.`))]);
}

export function resultTable(s: GameState, r: SessionResult): HTMLElement {
  const winner = r.rows[0]!;
  return table([['', 'num'], [t('role.driver')], [say('Takım', 'Team')], [say('Başlangıç', 'Grid'), 'num'], [say('Fark', 'Gap'), 'num'], [say('Pit', 'Stops'), 'num'], [say('En iyi tur', 'Best lap'), 'num'], [say('Puan', 'Points'), 'num']], r.rows.map((x) => h('tr', { class: x.teamId === s.playerTeamId ? 'is-mine' : '' }, h('td', { class: 'num' }, x.position), h('td', null, personLink(s.people[x.driverId]!), x.penalty > 0 && h('span', { class: 'cell-note' }, say(`${x.penalty} sn ceza`, `${x.penalty}s penalty`))), h('td', null, teamName(s, x.teamId)), h('td', { class: 'num' }, x.grid),
    h('td', { class: 'num nowrap' }, x.status !== 'finished' ? t(`status.${x.status}`) : x === winner ? say(`${x.laps} tur`, `${x.laps} laps`) : x.laps < winner.laps ? say(`+${winner.laps - x.laps} tur`, `+${winner.laps - x.laps} lap`) : `+${lapText(Math.max(0.001, x.gap))}`), h('td', { class: 'num' }, x.stops), h('td', { class: 'num' }, lapText(x.bestLap), r.fastestLapDriver === x.driverId && h('span', { class: 'tag' }, say('En hızlı', 'Fastest'))), h('td', { class: 'num' }, x.points || ''))));
}

function gridTable(s: GameState, grid: NonNullable<Weekend['qualifying']>): HTMLElement {
  // 2006 öncesinde elemeli sıralama yoktu; tek süre yazılır.
  const heads = s.weekend && eraFor(s, s.weekend.year).qualifying !== 'knockout' ? [say('Süre', 'Time')] : ['Q1', 'Q2', 'Q3'];
  return table([['', 'num'], [t('role.driver')], [say('Takım', 'Team')], ...heads.map((x): [string, 'num'] => [x, 'num'])], grid.map((q) => h('tr', { class: q.teamId === s.playerTeamId ? 'is-mine' : '' }, h('td', { class: 'num' }, q.position), h('td', null, personLink(s.people[q.driverId]!)), h('td', null, teamName(s, q.teamId)), q.times.slice(0, heads.length).map((x) => h('td', { class: 'num' }, x === null ? '' : lapText(x))))));
}

const STAGES = ['practice', 'sprintQualifying', 'sprint', 'qualifying', 'race'] as const;
const stageName = (x: (typeof STAGES)[number]): string => ({ practice: say('Antrenman', 'Practice'), sprintQualifying: say('Sprint sıralaması', 'Sprint qualifying'), sprint: 'Sprint', qualifying: say('Sıralama', 'Qualifying'), race: say('Yarış', 'Race') })[x];

export function weekendScreen(app: AppContext, s: GameState): HTMLElement {
  const w = s.weekend;
  const next = nextWeekend(currentSeason(s), s.date);
  if (!w) {
    return h('div', { class: 'stack' }, h('h1', null, t('nav.weekend')), next ? h('div', { class: 'two' }, h('section', { class: 'panel' }, h('h2', null, i18n.loc(next.name)), h('p', null, next.circuit, `, ${i18n.dateRange(next.start, next.race)}`), circuitMap(circuitOf(layoutOf(next))) as unknown as HTMLElement), panel(say('Pist', 'Circuit'), circuitFacts(circuitOf(layoutOf(next))))) : h('p', null, t('board.seasonOver')), h('p', { class: 'muted' }, say('Hafta sonu başladığında antrenman, sıralama ve yarışı buradan yönetirsin.', 'Once the weekend starts you run practice, qualifying and the race from here.')));
  }
  const c = circuitOf(w.circuit);
  const info = weekendInfo(s, w);
  const mine = w.lineups[s.playerTeamId]!;
  const sprintGrid = w.sprint && eraFor(s, w.year).sprintSetsGrid;
  const stages = STAGES.filter((x) => (w.sprint || (x !== 'sprintQualifying' && x !== 'sprint')) && !(sprintGrid && x === 'qualifying'));
  const at = w.stage === 'done' ? stages.length : stages.indexOf(w.stage as (typeof STAGES)[number]);
  const racing = w.stage === 'race' || w.stage === 'sprint';
  const onTrack = raceStarted(s);
  const quali = () => act(app, 'weekend/qualify', { risk: Object.fromEntries(mine.map((id) => [id, risk[id] ?? 'normal'])) as Record<string, QualiRisk> });
  const head = h('div', { class: 'page-head' }, h('div', null, h('h1', null, i18n.loc(info.name)), h('p', { class: 'muted' }, `${info.circuit}, ${i18n.dateRange(info.start, info.race)}`)), w.stage !== 'done' && !onTrack && button(say('Kalanını ekibe bırak', 'Let the crew finish'), () => act(app, 'weekend/auto', {}), { key: 'w-auto' }));
  const steps = h('ol', { class: 'stages' }, stages.map((x, i) => h('li', { class: i < at ? 'is-done' : i === at ? 'is-now' : '', 'aria-current': i === at ? 'step' : undefined }, stageName(x))));

  if (w.stage === 'done') {
    const race = s.results[w.year]?.find((r) => r.weekendId === w.id);
    if (!race) return h('div', { class: 'stack' }, head, steps);
    if (resultTab === 'sprint' && !race.sprint) resultTab = 'race';
    return h('div', { class: 'stack' }, head, steps, tabs(app, say('Sonuçlar', 'Results'), [['race', say('Yarış', 'Race')], ...(race.sprint ? [['sprint', 'Sprint'] as ['sprint', string]] : []), ['quali', say('Sıralama', 'Qualifying')]], resultTab, (v) => { resultTab = v; }), resultTab === 'quali' ? gridTable(s, w.qualifying ?? []) : resultTable(s, resultTab === 'sprint' ? race.sprint! : race), next && next.id !== w.id && h('p', { class: 'muted' }, say(`Sıradaki yarış: ${i18n.loc(next.name)}, ${i18n.date(next.race)}.`, `Next race: ${i18n.loc(next.name)}, ${i18n.date(next.race)}.`)));
  }

  const locked = w.stage !== 'practice' && w.stage !== 'qualifying';
  return h('div', { class: 'stack' }, head, steps,
    racing && h('section', { class: 'panel' }, h('h2', null, stageName(w.stage as 'race')), h('p', null, say('Yarışı canlı izleyip yönetebilir ya da ekibe bırakabilirsin. İkisi de aynı yarış motorunu kullanır.', 'Watch and manage it live, or leave it to the crew. Both use the same race engine.')), h('div', { class: 'actions' }, link('career/race', onTrack ? say('Yarışa kaldığın yerden dön', 'Return to the race') : say('Canlı yarışa geç', 'Go to the live race'), 'btn btn-primary'), !onTrack && button(say('Ekip yönetsin, sonucu göster', 'Let the crew run it'), () => act(app, 'weekend/finish', { log: [] }), { key: 'w-skip' }))),
    w.stage === 'practice' && h('section', { class: 'panel' }, h('header', { class: 'panel-head' }, h('h2', null, say(`Antrenman, kalan seans: ${w.practiceLeft}`, `Practice sessions left: ${w.practiceLeft}`))), h('p', { class: 'muted' }, say('Ayar çalışması doğru aralığı daraltır. Yarış temposu lastik bilgisini, pist çalışması pilotun pist bilgisini artırır.', 'Setup work narrows the ideal range. Race pace builds tyre knowledge and track work builds track knowledge.')),
      h('div', { class: 'actions' }, w.practiceLeft > 0 && button(say('Seansı yap', 'Run session'), () => act(app, 'weekend/practice', { focus: Object.fromEntries(mine.map((id) => [id, focus[id] ?? 'setup'])) as Record<string, PracticeFocus> }), { tone: 'primary', key: 'w-practice' }), w.practiceLeft > 0 && button(say('Mühendisler halletsin', 'Let engineers do it'), () => act(app, 'weekend/assistant', {}, say('Mühendisler ayarı hazırladı.', 'Engineers prepared the setup.')), { key: 'w-assist' }), button(say('Sıralamayı başlat', 'Start qualifying'), quali, { key: 'w-quali', ...(w.practiceLeft === 0 ? { tone: 'primary' as const } : {}) }))),
    (w.stage === 'qualifying' || w.stage === 'sprintQualifying') && h('section', { class: 'panel' }, h('h2', null, stageName(w.stage)), h('p', { class: 'muted' }, say('Risk arttıkça tur hızlanır ama hata olasılığı da artar.', 'More risk means a faster lap and a higher chance of a mistake.')), h('div', { class: 'actions' }, button(say('Sıralamayı başlat', 'Start qualifying'), quali, { tone: 'primary', key: 'w-quali' }))),
    h('div', { class: 'two' }, mine.map((id) => {
      const p = s.people[id]!;
      const grid = (w.stage === 'sprint' ? w.sprintGrid : w.qualifying)?.find((q) => q.driverId === id);
      return h('section', { class: 'panel' }, h('header', { class: 'panel-head' }, h('h2', null, personLink(p)), h('span', { class: 'muted' }, grid ? say(`${grid.position}. sıradan başlıyor`, `Starts P${grid.position}`) : `${say('Seviye', 'Skill')} ${overall(p)}`)),
        w.stage === 'practice' && w.practiceLeft > 0 && labelled(say('Seans programı', 'Session programme'), select([['setup', say('Ayar', 'Setup')], ['racePace', say('Yarış temposu', 'Race pace')], ['track', say('Pist', 'Track')]], focus[id] ?? 'setup', (v) => { focus[id] = v; }, `focus-${id}`)),
        (w.stage === 'practice' || w.stage === 'qualifying' || w.stage === 'sprintQualifying') && labelled(say('Sıralama riski', 'Qualifying risk'), select([['safe', say('Temkinli', 'Safe')], ['normal', 'Normal'], ['max', say('En yüksek', 'Maximum')]], risk[id] ?? 'normal', (v) => { risk[id] = v; }, `risk-${id}`)),
        strategyPanel(app, w, id, c), h('details', { open: !locked }, h('summary', null, locked ? say('Ayar (kapalı park, değiştirilemez)', 'Setup (parc fermé, locked)') : say('Ayar', 'Setup')), setupPanel(app, w, id, locked)));
    })),
    h('div', { class: 'two' }, weatherPanel(s, w, c, w.sprint && at <= 2), panel(say('Pist', 'Circuit'), [circuitMap(c) as unknown as HTMLElement, circuitFacts(c)])),
    w.sprintResult && panel(say('Sprint sonucu', 'Sprint result'), resultTable(s, w.sprintResult)), w.stage === 'race' && w.qualifying && panel(say('Başlangıç sırası', 'Starting grid'), gridTable(s, w.qualifying)), w.stage === 'sprint' && w.sprintGrid && panel(say('Sprint başlangıç sırası', 'Sprint grid'), gridTable(s, w.sprintGrid)));
}

export function resetWeekendViews(): void {
  for (const k of Object.keys(focus)) delete focus[k];
  for (const k of Object.keys(risk)) delete risk[k];
  resultTab = 'race';
}
export const percent = (n: number): number => Math.round(clamp(n, 0, 1) * 100);
