import type { AppContext } from '../../app/context';
import { go } from '../../app/router';
import * as i18n from '../../i18n/i18n';
import { say, t } from '../../i18n/i18n';
import type { GameState } from '../../model/game-state';
import { COMPOUNDS, type Compound } from '../../model/world';
import type { CarState, Flag, Order } from '../../race/race-sim';
import { isDry } from '../../race/tyres';
import { scoring, weekendInfo } from '../../simulation/weekend';
import { button, link } from '../components';
import { openDialog } from '../dialog';
import { h, type Child } from '../dom';
import { LiveRace, onAir, raceOnAir } from '../race/live';
import { createMap, type RaceView } from '../race/map2d';
import { hush, onVoices, speak, voiceReady } from '../race/voice';
import { act, decimal, lapText, meter, select, teamMark } from '../parts';
import { resultTable } from './weekend';

type Layout = 'single' | 'cols' | 'rows';
interface Pane { view: '2d' | '3d'; camera: string }
let layout: Layout = 'single';
/** İlk pencere yandaki pilot panelini izler, ikincisinin kendi pilotu vardır. */
const panes: [Pane, Pane] = [{ view: '2d', camera: 'broadcast' }, { view: '3d', camera: 'onboard' }];
let second: string | null = null;
let interval = true;
let sidebar: 'driver' | 'radio' | 'control' | 'highlights' = 'driver';
let voice = false;

/** 2005'te kuru lastik değiştirilemez: yalnızca takılı olan ve yağmur lastikleri seçilebilir. */
const pitTyres = (race: LiveRace, c: CarState): readonly Compound[] => race.sim.era.tyres !== 'one-set' || !isDry(c.compound) ? COMPOUNDS : COMPOUNDS.filter((x) => x === c.compound || !isDry(x));

const LETTER: Record<Compound, string> = { soft: 'S', medium: 'M', hard: 'H', inter: 'I', wet: 'W' };
const tyre = (c: Compound): HTMLElement => h('span', { class: `tyre tyre-${c}`, title: t(`tyre.${c}`) }, LETTER[c]);
const FLAG_TEXT: Record<Flag, () => string> = {
  green: () => say('Yeşil bayrak', 'Green flag'), yellow: () => say('Sarı bayrak', 'Yellow flag'), vsc: () => say('Sanal güvenlik aracı', 'Virtual safety car'),
  sc: () => say('Güvenlik aracı', 'Safety car'), red: () => say('Kırmızı bayrak', 'Red flag'), finished: () => say('Yarış bitti', 'Race over'),
};
const CAMERAS = (): [string, string][] => [
  ['broadcast', say('Yayın', 'Broadcast')], ['follow', say('Takip', 'Follow')], ['onboard', say('Araç üstü', 'Onboard')], ['cockpit', say('Kokpit', 'Cockpit')], ['nose', say('Burun', 'Nose')], ['rear', say('Arka', 'Rear')], ['side', say('Yan', 'Side')],
  ['trackside', say('Pist kenarı', 'Trackside')], ['helicopter', say('Helikopter', 'Helicopter')], ['pit', say('Pit yolu', 'Pit lane')], ['free', say('Serbest', 'Free')],
];
const clock = (sec: number): string => `${Math.floor(sec / 3600)}:${String(Math.floor(sec / 60) % 60).padStart(2, '0')}:${String(Math.floor(sec) % 60).padStart(2, '0')}`;

export function resetRace(): void {
  onAir.race = null;
  second = null;
  hush();
}
/** Süren yarışı kariyere yazar. Ekran yeniden çizilmez, kayıt ayarı ne diyorsa o olur. */
export function saveRace(app: AppContext): void {
  const s = app.session.state;
  const race = s && raceOnAir(s);
  const data = race && race.checkpoint();
  if (data && app.session.dispatch('weekend/checkpoint', data, { quiet: true }).ok) race.saved();
}
/** Yarış oynanırken kaç saniyede bir kaydedilir */
const SAVE_EVERY = 10;

export function raceScreen(app: AppContext, s: GameState): HTMLElement {
  const w = s.weekend;
  if (!w || (w.stage !== 'race' && w.stage !== 'sprint')) {
    onAir.race = null;
    return h('div', { class: 'stack' }, h('h1', null, t('nav.race')), h('p', null, say('Şu an başlatılabilecek bir yarış yok. Önce sıralama yapılmalı.', 'There is no race to start. Qualifying comes first.')), h('div', { class: 'actions' }, link('career/weekend', t('nav.weekend'), 'btn')));
  }
  // Yarış başlamadıysa plan değişmiş olabilir; motor güncel planla kurulur.
  const race = raceOnAir(s) ?? (onAir.race = new LiveRace(s, w));
  const { laps, circuit } = race.input;

  const root = h('div', { class: 'race' });
  const stage = h('div', { class: 'race-stage' });
  const flagEl = h('strong', { class: 'race-flag' });
  const lapEl = h('span', { class: 'race-lap' });
  const timeEl = h('span', { class: 'num' });
  const weatherEl = h('span');
  const tower = h('ol', { class: 'tower', 'aria-label': say('Zamanlama kulesi', 'Timing tower') });
  const side = h('div', { class: 'race-side-body' });
  const controls = h('div', { class: 'race-controls' });
  let current: RaceView[] = [];
  let captions: HTMLElement[] = [];
  const shownPanes = (): Pane[] => (layout === 'single' ? [panes[0]] : panes);
  /** İkinci pencere, seçim yapılana kadar takım arkadaşını izler. */
  const paneDriver = (i: number): string => {
    if (i === 0) return race.focus;
    if (second === null || !race.sim.car(second)) second = [...race.mine].find((id) => id !== race.focus) ?? race.sim.cars.find((c) => c.input.driverId !== race.focus)!.input.driverId;
    return second;
  };
  const pickPane = (i: number, id: string): void => {
    if (i === 0) return pick(id);
    second = id;
    paintCaptions();
    paintControls();
  };
  const paintCaptions = (): void => {
    captions.forEach((el, i) => {
      const c = race.sim.car(paneDriver(i))!;
      const lost = c.status === 'accident' || c.status === 'mechanical';
      const text = lost
        ? (panes[i]!.view === '3d' ? say('yarış dışı, lider gösteriliyor', 'out, showing the leader') : say('yarış dışı', 'out'))
        : `${say(`${c.position}. sıra`, `P${c.position}`)}${c.position > 1 && race.sim.time > 0 && c.gapAhead > 0 ? `, +${decimal(c.gapAhead)}` : ''}`;
      const key = `${c.input.name}|${text}`;
      if (el.dataset.key === key) return;
      el.dataset.key = key;
      el.replaceChildren(teamMark(c.input.color), h('strong', null, c.input.name), h('span', null, text));
    });
  };

  const rows = race.sim.cars.map(() => {
    const row = { id: '', pos: h('span', { class: 'tw-pos' }), mark: h('span', { class: 'mark', 'aria-hidden': 'true' }), code: h('span', { class: 'tw-code' }), gap: h('span', { class: 'tw-gap' }), tyre: h('span', { class: 'tw-tyre' }), el: null as unknown as HTMLButtonElement, tyreKey: '' };
    row.el = h('button', { type: 'button', class: 'tw-row', onclick: () => pick(row.id) }, row.pos, row.mark, row.code, row.gap, row.tyre);
    tower.append(h('li', null, row.el));
    return row;
  });
  const gapText = (c: CarState, i: number, lead: CarState): string => {
    if (c.status === 'accident' || c.status === 'mechanical' || c.disqualified) return say('Dışarıda', 'Out');
    if (c.pitLeft > 0) return 'PIT';
    if (i === 0) return interval ? say('Fark', 'Interval') : say('Lider', 'Leader');
    if (c.status === 'finished' && lead.status === 'finished') return Math.floor(lead.progress) > Math.floor(c.progress) ? `+${Math.floor(lead.progress) - Math.floor(c.progress)} ${say('tur', 'lap')}` : `+${decimal(c.finishTime + c.pendingPenalty + c.addedPenalty - lead.finishTime - lead.pendingPenalty - lead.addedPenalty)}`;
    const down = Math.floor(lead.progress - c.progress);
    if (!interval && down >= 1) return `+${down} ${say('tur', 'lap')}`;
    return `+${decimal(interval ? c.gapAhead : c.gapLeader)}`;
  };
  const paintTower = (): void => {
    const order = race.sim.order;
    order.forEach((c, i) => {
      const r = rows[i]!;
      r.id = c.input.driverId;
      r.pos.textContent = String(i + 1);
      r.mark.style.setProperty('--c', c.input.color);
      r.code.textContent = c.input.code;
      r.gap.textContent = gapText(c, i, order[0]!);
      const key = `${c.compound}${c.tyreAge}${c.pendingPenalty}`;
      if (r.tyreKey !== key) {
        r.tyreKey = key;
        r.tyre.replaceChildren(tyre(c.compound), String(c.tyreAge));
      }
      r.el.title = `${c.input.name}${c.pendingPenalty ? say(`, ${c.pendingPenalty} sn ceza bekliyor`, `, ${c.pendingPenalty}s penalty pending`) : ''}`;
      r.el.className = `tw-row ${c.input.isPlayer ? 'is-mine' : ''} ${c.input.driverId === race.focus ? 'is-focus' : ''} ${c.status === 'running' || c.status === 'finished' ? '' : 'is-out'} ${race.sim.bestLapDriver === c.input.driverId ? 'is-fastest' : ''}`;
    });
  };
  const paintTop = (): void => {
    const { sim } = race;
    flagEl.textContent = race.replaying ? say('Tekrar', 'Replay') : FLAG_TEXT[sim.flag]();
    flagEl.dataset.flag = sim.flag;
    lapEl.textContent = say(`Tur ${sim.leaderLap} / ${laps}`, `Lap ${sim.leaderLap} / ${laps}`);
    timeEl.textContent = clock(sim.time);
    const rain = sim.rain();
    weatherEl.textContent = `${rain > 0.5 ? say('Kuvvetli yağmur', 'Heavy rain') : rain > 0.08 ? say('Yağmur', 'Rain') : sim.wetness > 0.1 ? say('Pist kuruyor', 'Drying track') : say('Kuru', 'Dry')}, ${sim.input.weather.temperature} °C`;
  };

  /* ---------- Yan panel ---------- */
  let sideKey = '';
  const order = (o: Order): void => {
    race.order(race.focus, o);
    refresh();
  };
  const segment = <T extends string | number>(label: string, options: [T, string][], value: T, set: (v: T) => void): HTMLElement =>
    h('div', { class: 'segment', role: 'group', 'aria-label': label }, h('span', { class: 'segment-label' }, label), h('div', null, options.map(([v, text]) => h('button', { type: 'button', 'aria-pressed': v === value ? 'true' : 'false', 'data-k': `sg-${label}-${v}`, onclick: () => set(v) }, text))));
  const toggle = (label: string, on: boolean, set: (v: boolean) => void): HTMLElement => h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: on, 'data-k': `tg-${label}`, onchange: () => set(!on) }), label);

  const driverPanel = (): Child => {
    const c = race.sim.car(race.focus)!;
    const own = race.mine.has(race.focus);
    const mates = [...race.mine];
    const best = race.sim.bestSectors;
    const sector = (i: 0 | 1 | 2) => h('span', { class: `sector ${c.lastSectors[i] > 0 && c.lastSectors[i] <= best[i] + 1e-6 ? 'is-best' : c.lastSectors[i] > 0 && c.lastSectors[i] <= c.bestSectors[i] + 1e-6 ? 'is-pb' : ''}` }, h('span', { class: 'muted' }, `S${i + 1}`), c.lastSectors[i] > 0 ? lapText(c.lastSectors[i]) : '–', c.lastSectors[i] > 0 && c.lastSectors[i] <= best[i] + 1e-6 ? h('span', { class: 'sr' }, say('genel en iyi', 'overall best')) : null);
    return [
      h('div', { class: 'segment' }, h('div', null, mates.map((id) => h('button', { type: 'button', 'aria-pressed': id === race.focus ? 'true' : 'false', 'data-k': `mate-${id}`, onclick: () => pick(id) }, race.sim.car(id)!.input.name)))),
      h('div', { class: 'driver-head' }, teamMark(c.input.color), h('strong', null, c.input.name), h('span', null, say(`${c.position}. sıra`, `P${c.position}`)), tyre(c.compound), h('span', { class: 'muted' }, say(`${c.tyreAge} tur, ${c.stops} pit`, `${c.tyreAge} laps, ${c.stops} stops`))),
      h('div', { class: 'sectors' }, sector(0), sector(1), sector(2)),
      h('dl', { class: 'facts tight' }, h('div', null, h('dt', null, say('Son tur', 'Last lap')), h('dd', null, lapText(c.lastLap))), h('div', null, h('dt', null, say('En iyi tur', 'Best lap')), h('dd', null, lapText(c.bestLap)))),
      own ? h('dl', { class: 'stats' }, ([[say('Lastik aşınması', 'Tyre wear'), c.wear * 100, `%${Math.round(c.wear * 100)}`], [say('Lastik ısısı', 'Tyre temperature'), c.temp * 100, c.temp < 0.4 ? say('Soğuk', 'Cold') : c.temp > 0.78 ? say('Aşırı sıcak', 'Overheating') : say('Uygun', 'Good')], [say('Yakıt', 'Fuel'), c.fuel * 100, race.sim.refuelling ? say(`${Math.max(0, Math.floor(race.sim.fuelLaps(c)))} tur`, `${Math.max(0, Math.floor(race.sim.fuelLaps(c)))} laps`) : `%${Math.max(0, Math.round(c.fuel * 100))}`], ...(race.sim.era.battery ? [[say('Batarya', 'Battery'), c.battery * 100, `%${Math.round(c.battery * 100)}`] as [string, number, string]] : []), [say('Hasar', 'Damage'), c.damage * 100, c.damage > 0.02 ? `%${Math.round(c.damage * 100)}` : say('Yok', 'None')]] as [string, number, string][]).map(([k, v, l]) => h('div', null, h('dt', null, k), h('dd', null, meter(v, l))))) : h('p', { class: 'muted' }, say('Rakibin lastik ve yakıt verisi görünmez.', 'A rival’s tyre and fuel data is hidden.')),
      own && c.status === 'running' && !race.replaying && h('div', { class: 'orders' },
        toggle(say('Tempoyu ekip ayarlasın', 'Crew manages pace'), c.auto, (v) => order({ kind: 'auto', value: v })),
        segment(say('Tempo', 'Pace'), [[-2, say('Koru', 'Save')], [-1, say('Sakin', 'Easy')], [0, 'Normal'], [1, say('Bas', 'Push')], [2, say('Tam', 'Max')]], c.pace, (v) => order({ kind: 'pace', value: v as -2 | -1 | 0 | 1 | 2 })),
        race.sim.era.battery && segment(say('Batarya', 'Battery'), [[-1, say('Şarj', 'Charge')], [0, say('Denge', 'Balance')], [1, say('Kullan', 'Deploy')]], c.energy, (v) => order({ kind: 'energy', value: v as -1 | 0 | 1 })),
        segment(say('Yakıt', 'Fuel'), [[-1, say('Tasarruf', 'Save')], [0, 'Normal'], [1, say('Zengin', 'Rich')]], c.fuelMode, (v) => order({ kind: 'fuel', value: v as -1 | 0 | 1 })),
        segment(say('Savunma', 'Defence'), [[0, say('Kapalı', 'Off')], [1, say('Açık', 'On')]], c.defend ? 1 : 0, (v) => order({ kind: 'defend', value: v === 1 })),
        segment(say('Takım emri', 'Team order'), [['free', say('Serbest', 'Free')], ['hold', say('Yerini koru', 'Hold')], ['letPass', say('Yol ver', 'Let by')]], c.team, (v) => order({ kind: 'team', value: v as 'free' | 'hold' | 'letPass' })),
        toggle(say('Pit zamanını ekip seçsin', 'Crew picks pit stops'), c.autoPit, (v) => order({ kind: 'autoPit', value: v })),
        segment(c.pitRequest ? say('Bu tur pite giriyor', 'Pitting this lap') : race.sim.era.tyres === 'one-set' ? say('Yakıt için pite çağır (kuru lastik değişmez)', 'Call in for fuel (dry tyres stay on)') : say('Pite çağır', 'Call to pit'), pitTyres(race, c).map((x) => [x, t(`tyre.${x}`)] as [Compound, string]), c.pitRequest ?? ('' as Compound), (v) => order({ kind: 'pit', compound: v })),
        c.pitRequest && button(say('Pit çağrısını iptal et', 'Cancel the stop'), () => order({ kind: 'pit', compound: null }), { small: true, key: 'pit-cancel' })),
    ];
  };

  const text = h('input', { type: 'text', maxlength: 160, autocomplete: 'off', placeholder: say('Pilota yaz: “lastikleri koru”', 'Write to the driver: “save the tyres”'), 'aria-label': say('Telsiz mesajı', 'Radio message'), 'data-k': 'radio-text' });
  const radioList = h('ol', { class: 'radio', 'aria-live': 'polite' });
  const radioPanel = h('div', { class: 'stack' },
    h('form', { class: 'field-row', onsubmit: (e: Event) => { e.preventDefault(); if (!text.value.trim()) return; if (!race.mine.has(race.focus)) race.focus = [...race.mine][0]!; race.talk(race.focus, text.value.trim()); text.value = ''; refresh(); } }, text, h('button', { type: 'submit', class: 'btn' }, say('Gönder', 'Send'))),
    h('div', { class: 'actions' }, ([[say('Lastikler nasıl?', 'How are the tyres?')], [say('Fark ne durumda?', 'What is the gap?')], [say('Hava nasıl?', 'How is the weather?')], [say('Pit planı ne durumda?', 'What is the pit plan?')], [say('Harika gidiyorsun', 'Great job')], [say('Sakin ol', 'Stay calm')]] as [string][]).map(([x]) => button(x, () => { if (!race.mine.has(race.focus)) race.focus = [...race.mine][0]!; race.talk(race.focus, x); refresh(); }, { small: true }))),
    h('div', { class: 'voice' }), radioList);
  const voiceSlot = radioPanel.querySelector<HTMLElement>('.voice')!;
  const paintVoice = (): void => {
    voiceSlot.replaceChildren(voiceReady() ? toggle(say('Telsizi sesli oku', 'Read the radio aloud'), voice, (v) => { voice = v; if (!v) hush(); paintVoice(); }) : h('p', { class: 'muted' }, say('Bu bilgisayarda kurulu bir Türkçe ses bulunamadı, telsiz yazıyla sürer. Windows ayarlarından Türkçe konuşma paketi eklenebilir.', 'No local English voice was found on this computer, so radio stays text only.')));
  };
  paintVoice();
  onVoices(paintVoice);

  const names = { me: say('Sen', 'You') };
  const paintSide = (force = false): void => {
    const { sim } = race;
    const c = sim.car(race.focus)!;
    const key = sidebar === 'driver'
      ? [sidebar, race.focus, c.position, c.lastLap, c.lastSectors.join(), Math.round(c.wear * 50), Math.round(c.battery * 20), Math.round(c.fuel * 50), c.temp < 0.4, c.temp > 0.78, c.pace, c.energy, c.fuelMode, c.defend, c.team, c.auto, c.autoPit, c.pitRequest, c.compound, c.status, race.replaying].join('|')
      : sidebar === 'radio' ? `radio${race.radio.length}` : `${sidebar}${sim.events.length}${sim.finished}${race.replaying}`;
    if (!force && key === sideKey) return;
    sideKey = key;
    if (sidebar === 'radio') {
      radioList.replaceChildren(...race.radio.toReversed().slice(0, 40).map((l) => h('li', { class: `is-${l.who}` }, h('span', { class: 'radio-head' }, h('strong', null, l.who === 'me' ? `${names.me} → ${sim.car(l.driverId)?.input.code ?? ''}` : l.name), h('span', { class: 'muted' }, `${l.who === 'rival' ? say('Rakip telsizi, ', 'Rival radio, ') : ''}${say(`tur ${l.lap}`, `lap ${l.lap}`)}`)), h('span', null, l.text))));
      if (radioPanel.parentElement !== side) side.replaceChildren(radioPanel);
      return;
    }
    const focused = (document.activeElement as HTMLElement | null)?.dataset.k;
    const events = sim.events.toReversed();
    if (sidebar === 'driver') side.replaceChildren(h('div', { class: 'stack' }, driverPanel()));
    else if (sidebar === 'control') side.replaceChildren(h('ol', { class: 'feed' }, events.slice(0, 60).map((e) => h('li', { class: `w${e.weight} ${(e.driverId && race.mine.has(e.driverId)) || (e.otherId && race.mine.has(e.otherId)) ? 'is-mine' : ''}` }, h('span', { class: 'muted' }, say(`Tur ${e.lap}`, `Lap ${e.lap}`)), i18n.tm(e.message)))));
    else side.replaceChildren(h('div', { class: 'stack' }, race.replaying && button(say('Tekrardan çık', 'Leave replay'), () => { race.endReplay(); refresh(); }, { tone: 'primary' }), !sim.finished && !race.replaying ? h('p', { class: 'muted' }, say('Önemli anlar yarış bitince buradan yeniden izlenir.', 'Key moments can be replayed here after the race.')) : highlights()));
    if (focused) side.querySelector<HTMLElement>(`[data-k="${CSS.escape(focused)}"]`)?.focus({ preventScroll: true });
  };
  let moments: { t: number; lap: number; text: string }[] = [];
  const highlights = (): HTMLElement => {
    if (!race.replaying) moments = race.sim.events.filter((e) => e.weight >= 2 && e.t > 0).map((e) => ({ t: e.t, lap: e.lap, text: i18n.tm(e.message) }));
    return h('ol', { class: 'feed' }, moments.map((m, i) => h('li', null, h('span', { class: 'muted' }, say(`Tur ${m.lap}`, `Lap ${m.lap}`)), h('span', null, m.text), button(say('İzle', 'Watch'), () => { race.replay(m.t); refresh(); }, { small: true, key: `hl-${i}` }))));
  };

  const sideTabs = h('div', { class: 'tabs', role: 'group' });
  const paintTabs = (): void => {
    sideTabs.replaceChildren(...([['driver', t('role.driver')], ['radio', say('Telsiz', 'Radio')], ['control', say('Yarış kontrol', 'Race control')], ['highlights', say('Öne çıkanlar', 'Highlights')]] as [typeof sidebar, string][]).map(([id, label]) => h('button', { type: 'button', class: 'tab', 'aria-pressed': id === sidebar ? 'true' : 'false', onclick: () => { sidebar = id; paintTabs(); paintSide(true); } }, label)));
  };
  function pick(id: string): void {
    if (!race.sim.car(id)) return;
    race.focus = id;
    if (sidebar === 'control' || sidebar === 'highlights') sidebar = 'driver';
    paintTabs();
    refresh();
  }

  /* ---------- Kumanda ---------- */
  let controlKey = '';
  const paintControls = (): void => {
    const key = [race.playing, race.speed, layout, JSON.stringify(panes), layout === 'single' ? '' : `${race.focus}|${paneDriver(1)}`, race.sim.finished, race.started, race.replaying, race.slowOnEvents, interval].join();
    if (key === controlKey) return;
    controlKey = key;
    const focused = (document.activeElement as HTMLElement | null)?.dataset.k;
    const done = race.sim.finished && !race.replaying;
    controls.replaceChildren(
      ...(done ? [button(say('Sonucu onayla', 'Confirm the result'), () => void commit(), { tone: 'primary', key: 'r-commit' })] : [button(race.playing ? say('Duraklat', 'Pause') : race.started ? say('Sürdür', 'Resume') : say('Yarışı başlat', 'Start the race'), () => { race.playing = !race.playing; if (!race.playing) saveRace(app); paintControls(); }, { tone: 'primary', key: 'r-play' }),
        segment(say('Hız', 'Speed'), [1, 5, 15, 40].map((n) => [n, `${n}×`] as [number, string]), race.speed, (n) => { race.speed = n; paintControls(); })]),
      segment(say('Ekran', 'Screen'), [['single', say('Tek', 'Single')], ['cols', say('Yan yana', 'Side by side')], ['rows', say('Üst üste', 'Stacked')]], layout, (v) => setLayout(v as Layout)),
      ...(layout === 'single' ? [
        segment(say('Görünüm', 'View'), [['2d', '2B'], ['3d', '3B']], panes[0].view, (v) => { panes[0].view = v as '2d' | '3d'; void mount(); }),
        ...(panes[0].view === '3d' ? [segment(say('Kamera', 'Camera'), CAMERAS(), panes[0].camera, (v) => { panes[0].camera = v; paintControls(); })] : []),
      ] : panes.map((p, i) => paneControls(p, i))),
      segment(say('Fark', 'Gaps'), [[1, say('Öndekine', 'Ahead')], [0, say('Lidere', 'Leader')]], interval ? 1 : 0, (v) => { interval = v === 1; paintControls(); paintTower(); }),
      ...(done || race.replaying ? [] : [toggle(say('Önemli anda yavaşla', 'Slow down for key moments'), race.slowOnEvents, (v) => { race.slowOnEvents = v; controlKey = ''; paintControls(); }), button(say('Sona atla', 'Skip to the end'), () => { race.skipToEnd(); saveRace(app); refresh(); showResult(); }, { small: true, key: 'r-skip' })]));
    if (focused) controls.querySelector<HTMLElement>(`[data-k="${CSS.escape(focused)}"]`)?.focus({ preventScroll: true });
  };
  const paneControls = (p: Pane, i: number): HTMLElement => {
    const name = say(`${i + 1}. ekran`, `Screen ${i + 1}`);
    const pickFrom = (label: string, key: string, options: [string, string][], value: string, set: (v: string) => void): HTMLElement => {
      const el = select(options, value, set, `pane-${key}-${i}`);
      el.setAttribute('aria-label', `${name}, ${label}`);
      return el;
    };
    return h('div', { class: 'pane-controls', role: 'group', 'aria-label': name }, h('span', { class: 'muted' }, name),
      pickFrom(say('görünüm', 'view'), 'view', [['2d', say('2B harita', '2D map')], ['3d', '3B']], p.view, (v) => { p.view = v as '2d' | '3d'; void mount(); }),
      p.view === '3d' && pickFrom(say('kamera', 'camera'), 'camera', CAMERAS(), p.camera, (v) => { p.camera = v; paintControls(); }),
      pickFrom(say('pilot', 'driver'), 'driver', race.sim.cars.map((c) => [c.input.driverId, c.input.name] as [string, string]).sort((a, b) => a[1].localeCompare(b[1], 'tr')), paneDriver(i), (v) => pickPane(i, v)));
  };
  /** Yan yana ile üst üste arasında sahne yeniden kurulmaz, pencereler yer değiştirir. */
  const setLayout = (next: Layout): void => {
    const rebuild = (next === 'single') !== (layout === 'single');
    layout = next;
    stage.dataset.layout = layout;
    if (rebuild) void mount();
    else paintControls();
  };
  const commit = async (): Promise<void> => {
    saveRace(app);
    if (act(app, 'weekend/finish', { log: [...race.sim.log] })) {
      resetRace();
      go('career/weekend');
    }
  };

  const result = h('div');
  const showResult = (): void => {
    if (result.childElementCount || !race.sim.finished || race.replaying) return;
    const score = scoring(s, w, race.input.sprint);
    result.replaceChildren(h('h2', null, say('Resmî sonuç', 'Classification')), resultTable(s, race.sim.classify(score.points, score.fastestLap)));
  };
  function refresh(): void {
    paintTop();
    paintTower();
    paintSide(true);
    paintCaptions();
    controlKey = '';
    paintControls();
  }

  /** 3B dosyası yalnızca istenince yüklenir; açılamazsa harita kalır. */
  let mounts = 0;
  const mount = async (): Promise<void> => {
    const turn = ++mounts;
    for (const v of current) v.dispose();
    current = [];
    captions = [];
    stage.dataset.layout = layout;
    let build: ((pads: HTMLElement[]) => RaceView) | null = null;
    if (shownPanes().some((p) => p.view === '3d')) {
      stage.replaceChildren(h('p', { class: 'race-loading' }, say('3B sahne hazırlanıyor…', 'Preparing the 3D scene…')));
      controlKey = '';
      paintControls();
      const { createScene } = await import('../race/view3d').catch((error: unknown) => { console.error(error); return { createScene: null }; });
      // Beklerken görünüm yeniden değişmiş ya da sayfadan çıkılmış olabilir.
      if (turn !== mounts) return;
      build = (pads) => {
        if (!createScene) throw new Error('3B dosyası yüklenemedi');
        return createScene(race, s, shownPanes().map((p, i) => ({ p, i })).filter(({ p }) => p.view === '3d').map(({ i }) => ({ pad: pads[i]!, mode: () => panes[i]!.camera, focus: () => paneDriver(i), pick: (id) => pickPane(i, id) })));
      };
    }
    const frames = (): HTMLElement[] => shownPanes().map((p) => h('div', { class: `race-pane is-${p.view}`, ...(p.view === '3d' ? { role: 'img', 'aria-label': say('Yarışın 3B görünümü', '3D view of the race') } : {}) }));
    let pads = frames();
    if (build) {
      try {
        const scene = build(pads);
        current.push(scene);
        stage.replaceChildren(scene.el, ...pads);
      } catch (error) {
        console.error(error);
        for (const p of shownPanes()) p.view = '2d';
        pads = frames();
        stage.replaceChildren(...pads);
        void openDialog({ title: say('3B görünüm açılamadı', '3D view is unavailable'), body: h('p', null, say('Bu tarayıcı ya da ekran kartı WebGL 2 desteklemiyor. Yarış 2B haritada sürüyor, hiçbir şey kaybolmadı.', 'This browser or graphics card does not support WebGL 2. The race continues on the 2D map.')), actions: [] });
      }
    } else stage.replaceChildren(...pads);
    shownPanes().forEach((p, i) => {
      if (p.view === '2d') {
        const map = createMap(race, (id) => pickPane(i, id), () => paneDriver(i));
        current.push(map);
        pads[i]!.append(map.el);
      }
      if (layout !== 'single') {
        const caption = h('p', { class: 'pane-caption' });
        captions.push(caption);
        pads[i]!.append(caption);
      }
    });
    paintCaptions();
    controlKey = '';
    paintControls();
  };

  race.onRadio = (line) => {
    if (voice && race.speed <= 5) speak(line.text, 0.85 + (line.driverId.length * 7 + line.driverId.charCodeAt(line.driverId.length - 1)) % 5 * 0.08);
  };

  root.append(
    h('header', { class: 'race-top' }, h('h1', null, `${i18n.loc(weekendInfo(s, w).name)}${race.input.sprint ? ', sprint' : ''}`), flagEl, lapEl, timeEl, weatherEl),
    h('div', { class: 'race-grid' }, tower, h('div', { class: 'race-main' }, stage, controls), h('aside', { class: 'race-side panel' }, sideTabs, side)), result);
  root.dataset.circuit = circuit.code;
  paintTabs();
  refresh();
  void mount();
  showResult();

  let last = performance.now();
  let slow = 0;
  let sinceSave = 0;
  const frame = (now: number): void => {
    if (!root.isConnected) {
      mounts++;
      for (const v of current) v.dispose();
      hush();
      saveRace(app);
      return;
    }
    const dt = Math.min(0.25, (now - last) / 1000);
    last = now;
    const was = race.sim.finished;
    race.advance(dt);
    const frames = race.frames();
    for (const v of current) v.draw(frames, dt);
    if ((slow += dt) > 0.2) {
      slow = 0;
      paintTop();
      paintTower();
      paintSide();
      paintCaptions();
      paintControls();
    }
    if (race.playing && (sinceSave += dt) > SAVE_EVERY) {
      sinceSave = 0;
      saveRace(app);
    }
    if (!was && race.sim.finished) {
      saveRace(app);
      refresh();
      showResult();
    }
    requestAnimationFrame(frame);
  };
  // Ekran henüz belgeye eklenmedi; ilk kare eklendikten sonra başlar.
  requestAnimationFrame(() => requestAnimationFrame(frame));
  return root;
}
