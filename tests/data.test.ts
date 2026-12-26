import { describe, expect, it } from 'vitest';
import { daysBetween, isIsoDate } from '../src/core/date';
import { getSeasonPack } from '../src/data/seasons';
import { en } from '../src/i18n/en';
import * as i18n from '../src/i18n/i18n';
import { tr } from '../src/i18n/tr';
import { contrast, readable, textOn } from '../src/ui/color';

describe('2026 sezon verisi', () => {
  const pack = getSeasonPack(2026);

  it('23 yarış ve 6 sprint içerir, tarih sırasındadır', () => {
    expect(pack.weekends).toHaveLength(23);
    expect(pack.weekends.filter((w) => w.sprint).map((w) => w.code)).toEqual(['SHA', 'MIA', 'MTL', 'SIL', 'ZAN', 'SIN']);
    pack.weekends.forEach((w, i) => {
      expect(w.round).toBe(i + 1);
      expect(isIsoDate(w.race) && daysBetween(w.start, w.race) === 2).toBe(true);
      if (i > 0) expect(w.start > pack.weekends[i - 1]!.race).toBe(true);
    });
    expect(new Set(pack.weekends.map((w) => w.code)).size).toBe(23);
  });

  it('Bakü ve Las Vegas cumartesi, diğerleri pazar günüdür', () => {
    for (const w of pack.weekends) {
      const day = new Date(`${w.race}T00:00:00Z`).getUTCDay();
      expect(day, w.code).toBe(['BAK', 'LVG'].includes(w.code) ? 6 : 0);
    }
  });

  it('gerçek diye işaretlenen her kuralın kaynağı vardır', () => {
    for (const rule of Object.values(pack.rules)) {
      if (rule.provenance === 'current') expect(rule.source).toMatch(/^https:\/\//);
    }
  });

  it.each([2027, 2028, 2032, 2040])('%i için türetilen takvim yıl içinde kalır ve tamamı tahmindir', (year) => {
    const p = getSeasonPack(year);
    expect(p.weekends.every((w) => w.race.startsWith(String(year)))).toBe(true);
    expect(new Date(`${p.weekends[0]!.race}T00:00:00Z`).getUTCDay()).toBe(0);
    expect(Object.values(p.rules).every((r) => r.provenance === 'estimated')).toBe(true);
  });

  it('verisi olmayan geçmiş yıl için veri uydurmaz', () => {
    expect(() => getSeasonPack(1999)).toThrow(RangeError);
  });
});

describe('diller', () => {
  const vars = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

  it('iki sözlükte aynı anahtarlar ve aynı değişkenler vardır', () => {
    expect(Object.keys(en).sort()).toEqual(Object.keys(tr).sort());
    for (const key of Object.keys(tr) as (keyof typeof tr)[]) {
      expect(vars(en[key]), key).toEqual(vars(tr[key]));
      expect(tr[key].trim()).not.toBe('');
    }
  });

  it('para ve tarihleri dile göre yazar', () => {
    i18n.setLanguage('tr');
    expect(i18n.money(1_250_000)).toBe('$1,3\u00a0mn');
    expect(i18n.money(-999_960)).toBe('−$1\u00a0mn');
    expect(i18n.moneyFull(-4500000)).toBe('−$4.500.000');
    expect(i18n.date('2026-03-08')).toBe('8 Mart 2026');
    i18n.setLanguage('en');
    expect(i18n.money(120_000_000)).toBe('$120m');
    i18n.setLanguage('tr');
  });

  it('ileti metnindeki süslü ayraçlı oyuncu girdisini yeniden işlemez', () => {
    expect(i18n.t('msg.renamed.body', { before: '{after}', after: 'X' })).toBe('Eski ad: {after}. Yeni ad: X.');
  });
});

describe('takım rengi', () => {
  it.each(['#000000', '#ffffff', '#c8102e', '#ffd23f', '#1b3f8b', '#808080'])('%s her temada okunur', (c) => {
    expect(contrast(textOn(c), c)).toBeGreaterThanOrEqual(4.5);
    for (const bg of ['#1d272c', '#e7ecee']) expect(contrast(readable(c, bg), bg)).toBeGreaterThanOrEqual(4.5);
  });
});
