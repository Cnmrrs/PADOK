import type { AppContext } from '../app/context';
import { hrefOf } from '../app/router';
import type { CommandMap } from '../core/engine';
import { clamp } from '../core/random';
import * as i18n from '../i18n/i18n';
import { say, t } from '../i18n/i18n';
import type { GameState } from '../model/game-state';
import type { Person } from '../model/world';
import { overall } from '../simulation/people';
import { toast } from './dialog';
import { h, type Child } from './dom';

/** Komutu çalıştırır, reddedilirse nedenini gösterir. */
export function act<K extends keyof CommandMap>(app: AppContext, type: K, payload: CommandMap[K], done?: string): boolean {
  const r = app.session.dispatch(type, payload);
  if (!r.ok) toast(i18n.tm(r.reason), { tone: 'error' });
  else if (done) toast(done);
  return r.ok;
}

export const table = (heads: [string, string?][], rows: Child[], label?: string): HTMLElement =>
  h('div', { class: 'table-wrap', tabindex: 0, role: 'region', 'aria-label': label ?? heads.map((x) => x[0]).join(', ') }, h('table', null, h('thead', null, h('tr', null, heads.map(([text, cls]) => h('th', { class: cls, scope: 'col' }, text)))), h('tbody', null, rows)));

export const teamMark = (color: string): HTMLElement => h('span', { class: 'mark', 'aria-hidden': 'true', vars: { '--c': color } });
export const teamName = (s: GameState, id: string): HTMLElement => h('span', { class: 'team-name' }, teamMark(s.teams[id]!.primaryColor), s.teams[id]!.name);
export const personLink = (p: Person): HTMLElement => h('a', { href: hrefOf('career/person', p.id), class: 'text-link' }, p.name);
export const flagName = (code: string): string => i18n.country(code);

/** Sayının yanında duran ince çubuk; rengi değil uzunluğu ve sayısı anlam taşır. */
export const meter = (value: number, label?: string, max = 100): HTMLElement =>
  h('span', { class: 'meter' }, h('span', { class: 'meter-bar', 'aria-hidden': 'true' }, h('span', { vars: { '--v': `${clamp((value / max) * 100, 0, 100)}%` } })), h('span', { class: 'meter-value' }, label ?? String(Math.round(value))));

export const statList = (rows: [string, number, string?][]): HTMLElement =>
  h('dl', { class: 'stats' }, rows.map(([k, v, label]) => h('div', null, h('dt', null, k), h('dd', null, meter(v, label)))));

export const tabs = <T extends string>(app: AppContext, name: string, options: [T, string][], current: T, set: (v: T) => void): HTMLElement =>
  h('div', { class: 'tabs', role: 'group', 'aria-label': name }, options.map(([id, label]) =>
    h('button', { type: 'button', class: 'tab', 'aria-pressed': id === current ? 'true' : 'false', 'data-k': `tab-${name}-${id}`, onclick: () => { set(id); app.session.onStateChange(); } }, label)));

export const moraleWord = (n: number): string => (n >= 80 ? say('Çok iyi', 'Very good') : n >= 65 ? say('İyi', 'Good') : n >= 50 ? say('Orta', 'Fair') : n >= 35 ? say('Düşük', 'Low') : say('Çok düşük', 'Very low'));
export const traits = (p: Person): string => p.traits.map((x) => t(`trait.${x}`)).join(', ') || say('Belirgin değil', 'Not distinct');
export const ratingOf = (p: Person): number => overall(p);
export const signedNumber = (n: number, digits = 1): string => `${n > 0 ? '+' : n < 0 ? '−' : ''}${new Intl.NumberFormat(i18n.getLanguage() === 'tr' ? 'tr-TR' : 'en-GB', { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(Math.abs(n))}`;
export const decimal = (n: number, digits = 1): string => new Intl.NumberFormat(i18n.getLanguage() === 'tr' ? 'tr-TR' : 'en-GB', { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(n);

/** 1:23.456 */
export function lapText(sec: number, digits = 3): string {
  if (!Number.isFinite(sec) || sec <= 0) return '–';
  const ms = Math.round(sec * 10 ** digits);
  const whole = Math.floor(ms / 10 ** digits);
  const m = Math.floor(whole / 60);
  const rest = `${String(whole % 60).padStart(m > 0 ? 2 : 1, '0')}.${String(ms % 10 ** digits).padStart(digits, '0')}`;
  return m > 0 ? `${m}:${rest}` : rest;
}

const NS = 'http://www.w3.org/2000/svg';
export function svg(tag: string, attrs: Record<string, string | number>, ...children: Node[]): SVGElement {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  el.append(...children);
  return el;
}

export interface Point { label: string; value: number }
/** Tek serili çizgi. Üzerine gelince ya da ok tuşlarıyla değer okunur. */
export function lineChart(title: string, points: Point[], format: (n: number) => string): HTMLElement {
  if (points.length < 2) return h('p', { class: 'muted' }, say('Grafik için yeterli veri yok.', 'Not enough data for a chart yet.'));
  const W = 640;
  const H = 180;
  const pad = { l: 8, r: 8, t: 14, b: 8 };
  const values = points.map((p) => p.value);
  const min = Math.min(0, ...values);
  const max = Math.max(0.0001, ...values);
  const x = (i: number) => pad.l + (i / (points.length - 1)) * (W - pad.l - pad.r);
  const y = (v: number) => pad.t + (1 - (v - min) / (max - min || 1)) * (H - pad.t - pad.b);
  const cross = svg('line', { class: 'chart-cross', y1: pad.t, y2: H - pad.b, x1: 0, x2: 0 });
  const dot = svg('circle', { class: 'chart-dot', r: 5, cx: 0, cy: 0 });
  const readout = h('p', { class: 'chart-readout', 'aria-live': 'polite' });
  const root = svg('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart', role: 'img', tabindex: 0, 'aria-label': title },
    svg('line', { class: 'chart-zero', x1: pad.l, x2: W - pad.r, y1: y(0), y2: y(0) }),
    svg('path', { class: 'chart-line', d: points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(p.value).toFixed(1)}`).join('') }), cross, dot);
  let at = points.length - 1;
  const show = (i: number): void => {
    at = clamp(i, 0, points.length - 1);
    const p = points[at]!;
    cross.setAttribute('x1', String(x(at)));
    cross.setAttribute('x2', String(x(at)));
    dot.setAttribute('cx', String(x(at)));
    dot.setAttribute('cy', String(y(p.value)));
    readout.replaceChildren(h('strong', null, format(p.value)), ` ${p.label}`);
  };
  root.addEventListener('pointermove', (e) => {
    const box = root.getBoundingClientRect();
    show(Math.round((((e.clientX - box.left) / box.width) * W - pad.l) / ((W - pad.l - pad.r) / (points.length - 1))));
  });
  root.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft') show(at - 1);
    else if (e.key === 'ArrowRight') show(at + 1);
    else return;
    e.preventDefault();
  });
  show(at);
  return h('figure', { class: 'figure' }, h('figcaption', null, title), readout, root as unknown as HTMLElement);
}

export const moneyInput = (value: number, min = 0, step = 100_000): HTMLInputElement => h('input', { type: 'number', min, step, value, inputmode: 'numeric', 'data-money': true });
export const readNumber = (i: HTMLInputElement): number => (i.value === '' ? NaN : Number(i.value));
export const select = <T extends string>(options: [T, string][], value: T, onchange?: (v: T) => void, key?: string): HTMLSelectElement => {
  const el = h('select', { 'data-k': key, onchange: () => onchange?.(el.value as T) }, options.map(([v, label]) => h('option', { value: v, selected: v === value }, label)));
  return el;
};
/** Uzun sayılar okunmaz; yazılan tutarın kısa hâli alanın altında durur. */
const amountHint = (input: HTMLInputElement): HTMLElement => {
  const el = h('span', { class: 'field-hint' });
  const paint = (): void => { el.textContent = input.value === '' ? '' : i18n.money(Number(input.value)); };
  input.addEventListener('input', paint);
  paint();
  return el;
};
export const labelled = (label: string, input: HTMLElement, hint?: Child): HTMLElement =>
  h('label', { class: 'field' }, h('span', { class: 'field-label' }, label), input, input instanceof HTMLInputElement && input.dataset.money !== undefined && amountHint(input), hint ? h('span', { class: 'field-hint' }, hint) : null);
