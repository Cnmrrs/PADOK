import { applyRules, circuitCatalogue, defaultTunnel, roundsOf, rulesOfSeason } from '../data/custom-rules';
import { availableSeasons } from '../data/seasons';
import { loadRuleSets, RULE_SETS_MAX, storeRuleSets } from '../database/rules-store';
import * as i18n from '../i18n/i18n';
import { say, t } from '../i18n/i18n';
import { CAP_MAX, CAP_MIN, parsePoints, parseRuleFile, ROUNDS_MAX, ROUNDS_MIN, RULE_NAME_MAX, ruleFile, type CustomRound, type CustomRules } from '../model/rules';
import type { SeasonPack } from '../model/season';
import { TEST_DAYS, TEST_DAYS_MAX } from '../model/testing';
import { button } from './components';
import { toast } from './dialog';
import { h, type Child } from './dom';
import { eraNotes, eraOfPack } from './era';
import { labelled, moneyInput, select } from './parts';

const download = (text: string, name: string): void => {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  h('a', { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};
const FAILURE: [number, string, string][] = [[0, 'Hiç yok', 'None'], [0.5, 'Az', 'Low'], [1, 'Bugünkü gibi', 'As today'], [1.7, 'Çok', 'High'], [2.9, '2000’lerin başı gibi', 'Like the early 2000s'], [4, 'Aşırı', 'Extreme']];
const LIFE: [number, string, string][] = [[0.5, 'Çok kısa', 'Very short'], [0.75, 'Kısa', 'Short'], [1, 'Bugünkü gibi', 'As today'], [1.4, 'Uzun', 'Long'], [2, 'Çok uzun', 'Very long']];

export interface RulesEditor {
  el: HTMLElement;
  read(): CustomRules;
  /** Yazım hatası olan bir alan varsa false */
  valid(): boolean;
  /** Başlangıç sezonu değişince: oyuncunun dokunmadığı alanlar yeni sezonunkine döner. */
  rebase(base: SeasonPack): void;
}

export function rulesEditor(initial: SeasonPack, start: CustomRules, onChange: () => void): RulesEditor {
  let base = initial;
  let rules: CustomRules = structuredClone(start);
  let template = '2008';
  let adding = 'IST';
  const bad = new Set<string>();
  const el = h('div', { class: 'stack rules-editor' });
  const summary = h('div', { class: 'stack-s', 'aria-live': 'polite' });

  const changed = (): void => {
    showSummary();
    onChange();
  };
  /** Sezonun kendi değerine dönen alan setten çıkar. */
  const put = <K extends keyof CustomRules>(key: K, value: CustomRules[K], original: CustomRules[K]): void => {
    if (JSON.stringify(value) === JSON.stringify(original)) delete rules[key];
    else rules[key] = value;
    changed();
  };
  const showSummary = (): void => {
    const pack = applyRules(base, rules);
    const count = Object.keys(rules).length;
    const notes = eraNotes(pack);
    summary.replaceChildren(
      h('p', null, h('strong', null, count === 0 ? say('Kurallar sezonun kendisi.', 'The season’s own rules.') : say(`${count} alan değişti.`, `${count} fields changed.`)), ' ', say(`${pack.weekends.length} yarış, ${pack.weekends.filter((w) => w.sprint).length} sprint.`, `${pack.weekends.length} races, ${pack.weekends.filter((w) => w.sprint).length} sprints.`)),
      ...(notes.length > 0 ? [h('ul', { class: 'bullets' }, notes.map((x) => h('li', { class: 'muted' }, x)))] : []));
  };
  const group = (title: string, ...body: Child[]): HTMLElement => h('fieldset', { class: 'choices' }, h('legend', null, title), body);
  const key = (name: string): string => `rule-${name}`;

  const pointsInput = (name: 'racePoints' | 'sprintPoints', label: string): HTMLElement => {
    const original = base.rules[name].value;
    const hint = h('span', { class: 'field-hint' });
    const input = h('input', { type: 'text', autocomplete: 'off', value: (rules[name] ?? original).join(', '), 'data-k': key(name), oninput: () => {
      const list = parsePoints(input.value);
      const ok = list !== null && (name === 'sprintPoints' || list.some((n) => n > 0));
      input.setAttribute('aria-invalid', ok ? 'false' : 'true');
      if (ok) bad.delete(name);
      else bad.add(name);
      hint.textContent = ok ? say(`${list.length} sıra puan alır.`, `${list.length} positions score.`) : say('Virgülle ayrılmış en çok 26 tam sayı yaz.', 'Enter up to 26 whole numbers separated by commas.');
      if (ok) put(name, list, original);
    } });
    hint.textContent = say(`${(rules[name] ?? original).length} sıra puan alır.`, `${(rules[name] ?? original).length} positions score.`);
    return h('label', { class: 'field' }, h('span', { class: 'field-label' }, label), input, hint);
  };
  const pick = <T extends string>(name: keyof CustomRules, label: string, options: [T, string][], original: T, hint?: string): HTMLElement =>
    labelled(label, select(options, (rules[name] as T | undefined) ?? original, (v) => put(name, v as never, original as never), key(name)), hint);
  const count = (name: 'finalRaceMultiplier' | 'testDays', label: string, options: [number, string][], original: number): HTMLElement =>
    labelled(label, select(options.map(([v, l]) => [String(v), l] as [string, string]), String(rules[name] ?? original), (v) => put(name, Number(v), original), key(name)));
  const flag = (name: 'fastestLapPoint' | 'sprintSetsGrid' | 'refuelling' | 'vsc' | 'battery', label: string, original: boolean, hint?: string): HTMLElement =>
    labelled(label, select([['1', t('rules.yes')], ['0', t('rules.no')]], (rules[name] ?? original) ? '1' : '0', (v) => put(name, v === '1', original), key(name)), hint);
  /** Hazır düzeylerde olmayan sezon değeri de listeye girer, seçim kaybolmaz. */
  const level = (name: 'failure' | 'tyreLife', label: string, levels: typeof FAILURE, original: number): HTMLElement => {
    const now = rules[name] ?? original;
    const list = [...levels.map(([v, tr, en]) => [v, say(tr, en)] as [number, string]), ...[...new Set([original, now])].filter((v) => !levels.some((x) => x[0] === v)).map((v) => [v, `× ${i18n.number(v)}`] as [number, string])].sort((a, b) => a[0] - b[0]);
    return labelled(label, select(list.map(([v, l]) => [String(v), l] as [string, string]), String(now), (v) => put(name, Number(v), original), key(name)));
  };

  const calendar = (): HTMLElement => {
    const original = roundsOf(base);
    const rounds: CustomRound[] = structuredClone(rules.rounds ?? original);
    const all = circuitCatalogue();
    const twice = new Set(all.map((c) => c.circuit).filter((c, i, l) => l.indexOf(c) !== i));
    const label = (layout: string): string => { const c = all.find((x) => x.layout === layout)!; return `${c.circuit}${twice.has(c.circuit) ? say(` (${c.lastYear} yerleşimi)`, ` (${c.lastYear} layout)`) : ''}`; };
    const dates = applyRules(base, rules).weekends;
    const update = (next: CustomRound[], focus?: string): void => {
      put('rounds', next, original);
      draw(focus);
    };
    return group(say('Takvim', 'Calendar'),
      h('p', { class: 'muted' }, say('Pistleri veya sırasını değiştirirsen yarışlar mart ile kasım arasına eşit aralıkla dağıtılır. Yalnızca sprintleri değiştirirsen tarihler aynı kalır.', 'If you change the circuits or their order, races are spread evenly from March to November. Changing only the sprints keeps the dates.')),
      h('ol', { class: 'round-list' }, rounds.map((r, i) => h('li', null,
        h('span', { class: 'num' }, i + 1), h('span', { class: 'round-name' }, label(r.layout), h('span', { class: 'cell-note' }, dates[i] ? i18n.dateShort(dates[i].race) : '')),
        h('label', { class: 'round-sprint' }, h('input', { type: 'checkbox', checked: r.sprint, 'data-k': `round-sprint-${i}`, onchange: () => update(rounds.map((x, j) => (j === i ? { ...x, sprint: !x.sprint } : x)), `round-sprint-${i}`) }), 'Sprint'),
        h('span', { class: 'round-buttons' },
          h('button', { type: 'button', class: 'btn btn-small', disabled: i === 0, 'aria-label': say(`${label(r.layout)}, yukarı al`, `Move ${label(r.layout)} up`), 'data-k': `round-up-${i}`, onclick: () => update(swap(rounds, i, i - 1), `round-up-${Math.max(1, i - 1)}`) }, '↑'),
          h('button', { type: 'button', class: 'btn btn-small', disabled: i === rounds.length - 1, 'aria-label': say(`${label(r.layout)}, aşağı al`, `Move ${label(r.layout)} down`), 'data-k': `round-down-${i}`, onclick: () => update(swap(rounds, i, i + 1), `round-down-${Math.min(rounds.length - 2, i + 1)}`) }, '↓'),
          h('button', { type: 'button', class: 'btn btn-small', disabled: rounds.length <= ROUNDS_MIN, 'aria-label': say(`${label(r.layout)}, çıkar`, `Remove ${label(r.layout)}`), 'data-k': `round-del-${i}`, onclick: () => update(rounds.filter((_, j) => j !== i), `round-del-${Math.min(i, rounds.length - 2)}`) }, say('Çıkar', 'Remove')))))),
      h('div', { class: 'field-row' }, select(all.map((c) => [c.layout, `${label(c.layout)}, ${i18n.country(c.country)}`] as [string, string]), adding, (v) => { adding = v; }, 'round-pick'),
        h('button', { type: 'button', class: 'btn btn-small', disabled: rounds.length >= ROUNDS_MAX, 'data-k': 'round-add', onclick: () => update([...rounds, { layout: adding, sprint: false }], 'round-add') }, say('Pisti ekle', 'Add circuit'))),
      h('p', { class: 'field-hint' }, say(`En az ${ROUNDS_MIN}, en çok ${ROUNDS_MAX} yarış.`, `Between ${ROUNDS_MIN} and ${ROUNDS_MAX} races.`)));
  };

  const load = (next: CustomRules): void => {
    // Sezonla aynı olan alanlar "değişti" sayılmasın.
    const era = eraOfPack(base);
    const r = base.rules;
    const own: CustomRules = {
      ...era, racePoints: r.racePoints.value, sprintPoints: r.sprintPoints.value, fastestLapPoint: r.fastestLapPoint.value, aid: r.overtakingAid.value,
      costCapUsd: Math.round(r.costCapUsd.value * era.capScale), tunnel: defaultTunnel(base.year), testDays: TEST_DAYS, rounds: roundsOf(base),
    };
    rules = Object.fromEntries(Object.entries(structuredClone(next)).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(own[k as keyof CustomRules]))) as CustomRules;
    bad.clear();
    draw();
    changed();
  };

  const library = (): HTMLElement => {
    const sets = loadRuleSets();
    const names = Object.keys(sets).sort((a, b) => a.localeCompare(b, 'tr'));
    let chosen = names[0] ?? '';
    const file = h('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: async () => {
      const f = file.files?.[0];
      file.value = '';
      if (!f) return;
      const got = f.size < 200_000 ? parseRuleFile(await f.text()) : null;
      if (got) load(got);
      toast(got ? say('Kural seti yüklendi.', 'Rule set loaded.') : say('Bu dosya bir PADOK kural seti değil.', 'This file is not a PADOK rule set.'), got ? {} : { tone: 'error' });
    } });
    return group(say('Hazır set', 'Presets'),
      h('div', { class: 'field-row' }, select(availableSeasons().sort((a, b) => b - a).map((y) => [String(y), say(`${y} kuralları`, `${y} rules`)] as [string, string]), template, (v) => { template = v; }, 'rule-template'),
        button(say('Kurallarını al', 'Use its rules'), () => load({ ...rules, ...rulesOfSeason(Number(template), false) }), { small: true, key: 'rule-copy' }),
        button(say('Takvimiyle al', 'Rules and calendar'), () => load({ ...rules, ...rulesOfSeason(Number(template), true) }), { small: true, key: 'rule-copy-all' })),
      names.length > 0 && h('div', { class: 'field-row' }, select(names.map((n) => [n, n] as [string, string]), chosen, (v) => { chosen = v; }, 'rule-set'),
        button(say('Aç', 'Load'), () => load(sets[chosen]!), { small: true, key: 'rule-load' }),
        button(say('Sil', 'Delete'), () => { const { [chosen]: _gone, ...rest } = loadRuleSets(); storeRuleSets(rest); draw('rule-save'); toast(say(`“${chosen}” silindi.`, `“${chosen}” deleted.`)); }, { small: true, key: 'rule-delete' })),
      h('div', { class: 'actions' },
        button(say('Kitaplığa kaydet', 'Save to library'), () => {
          const all = loadRuleSets();
          const name = rules.name ?? '';
          if (!name) return toast(say('Önce şampiyonaya bir ad ver.', 'Name the championship first.'), { tone: 'error' });
          if (bad.size > 0) return toast(say('Önce puan alanlarındaki hatayı düzelt.', 'Fix the points fields first.'), { tone: 'error' });
          if (!all[name] && Object.keys(all).length >= RULE_SETS_MAX) return toast(say(`Kitaplıkta en çok ${RULE_SETS_MAX} set durur.`, `The library holds up to ${RULE_SETS_MAX} sets.`), { tone: 'error' });
          const ok = storeRuleSets({ ...all, [name]: rules });
          draw('rule-save');
          return toast(ok ? say(`“${name}” kaydedildi.`, `“${name}” saved.`) : say('Tarayıcı kaydetmeye izin vermedi.', 'The browser did not allow saving.'), ok ? {} : { tone: 'error' });
        }, { small: true, key: 'rule-save' }),
        button(say('Dosyaya aktar', 'Export'), () => download(ruleFile(rules), `${(rules.name ?? 'kurallar').replace(/[^\p{L}\p{N}]+/gu, '-').toLowerCase()}.padok-kural.json`), { small: true, key: 'rule-export' }),
        button(say('Dosyadan al', 'Import'), () => file.click(), { small: true, key: 'rule-import' }),
        button(say('Hepsini sıfırla', 'Reset all'), () => load({}), { small: true, key: 'rule-reset' }), file));
  };

  function draw(focus?: string): void {
    const r = base.rules;
    const era = eraOfPack(base);
    const name = h('input', { type: 'text', maxlength: RULE_NAME_MAX, autocomplete: 'off', value: rules.name ?? '', 'data-k': 'rule-name', oninput: () => put('name', name.value.trim() || undefined, undefined) });
    const cap = Math.round(r.costCapUsd.value * era.capScale);
    const capNow = rules.costCapUsd ?? cap;
    const capInput = moneyInput(capNow || 200_000_000, CAP_MIN, 1_000_000);
    capInput.max = String(CAP_MAX);
    capInput.dataset.k = 'rule-cap';
    const capField = labelled(say('Sınır (dolar, 2026 ölçeği)', 'Cap (USD, 2026 scale)'), capInput);
    capField.hidden = capNow === 0;
    const setCap = (): void => {
      const n = Number(capInput.value);
      const ok = Number.isSafeInteger(n) && n >= CAP_MIN && n <= CAP_MAX;
      capInput.setAttribute('aria-invalid', ok ? 'false' : 'true');
      if (ok) { bad.delete('cap'); put('costCapUsd', n, cap); } else bad.add('cap');
    };
    capInput.addEventListener('input', setCap);
    el.replaceChildren(
      summary, library(),
      group(say('Şampiyona', 'Championship'), labelled(say('Adı', 'Name'), name, say('Takvim ve kural sayfalarında görünür.', 'Shown on the calendar and rules pages.'))),
      group(say('Puan', 'Points'), h('div', { class: 'form-grid' }, pointsInput('racePoints', t('rules.racePoints')), pointsInput('sprintPoints', t('rules.sprintPoints')),
        flag('fastestLapPoint', t('rules.fastestLap'), r.fastestLapPoint.value, say('İlk 10’da bitiren alır.', 'Awarded inside the top 10.')),
        count('finalRaceMultiplier', say('Son yarışın puanı', 'Final race points'), [[1, say('Normal', 'Normal')], [2, say('İki kat', 'Double')], [3, say('Üç kat', 'Triple')], [4, say('Dört kat', 'Quadruple')], [5, say('Beş kat', 'Five times')]], era.finalRaceMultiplier))),
      group(say('Hafta sonu', 'Weekend'), h('div', { class: 'form-grid' },
        pick('qualifying', say('Sıralama', 'Qualifying'), [['knockout', say('Elemeli (Q1, Q2, Q3)', 'Knockout (Q1, Q2, Q3)')], ['hour', say('Bir saatlik seans', 'One-hour session')], ['single-lap', say('Tek tur', 'Single lap')]], era.qualifying),
        flag('sprintSetsGrid', say('Sprint sonucu yarış ızgarasını belirler', 'Sprint result sets the race grid'), era.sprintSetsGrid))),
      group(say('Yarış', 'Race'), h('div', { class: 'form-grid' },
        pick('tyres', say('Kuru lastik kuralı', 'Dry tyre rule'), [['two', say('İki farklı hamur zorunlu', 'Two compounds required')], ['free', say('Serbest', 'Free choice')], ['one-set', say('Yarış boyunca tek set', 'One set for the race')]], era.tyres),
        flag('refuelling', say('Yarışta yakıt ikmali', 'Refuelling'), era.refuelling),
        pick('aid', t('rules.overtaking'), [['overtake-mode', t('rules.overtakeMode')], ['drs', t('rules.drs')], ['none', t('rules.no')]], r.overtakingAid.value),
        flag('battery', say('Batarya desteği', 'Battery boost'), era.battery, say('Sollama modu bataryayla çalışır; batarya kapalıysa o da kapanır.', 'Overtake mode needs the battery; without it, that is off too.')),
        flag('vsc', say('Sanal güvenlik aracı', 'Virtual safety car'), era.vsc),
        level('tyreLife', say('Lastik ömrü', 'Tyre life'), LIFE, era.tyreLife), level('failure', say('Mekanik arıza', 'Mechanical failures'), FAILURE, era.failure))),
      group(say('Takımlar', 'Teams'), h('div', { class: 'form-grid' },
        labelled(t('rules.costCap'), select([['1', say('Var', 'Yes')], ['0', say('Yok', 'No')]], capNow === 0 ? '0' : '1', (v) => { capField.hidden = v === '0'; if (v === '0') { bad.delete('cap'); put('costCapUsd', 0, cap); } else setCap(); }, 'rule-has-cap')), capField,
        pick('tunnel', say('Rüzgâr tüneli hakkı', 'Wind tunnel allowance'), [['ranked', say('Gerideki takıma daha çok', 'More for slower teams')], ['equal', say('Herkese eşit', 'Equal for all')]], defaultTunnel(base.year)),
        count('testDays', say('Sezon öncesi test günü', 'Pre-season test days'), Array.from({ length: TEST_DAYS_MAX + 1 }, (_, i) => [i, i === 0 ? say('Test yok', 'No testing') : String(i)] as [number, string]), TEST_DAYS))),
      calendar());
    showSummary();
    if (focus) el.querySelector<HTMLElement>(`[data-k="${focus}"]`)?.focus({ preventScroll: true });
  }
  draw();
  return {
    el,
    read: () => structuredClone(rules),
    valid: () => bad.size === 0,
    rebase: (next) => { base = next; load(rules); },
  };
}
const swap = <T>(list: T[], a: number, b: number): T[] => list.map((x, i) => (i === a ? list[b]! : i === b ? list[a]! : x));
