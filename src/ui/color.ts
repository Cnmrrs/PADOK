type Rgb = [number, number, number];

const parse = (hex: string): Rgb => {
  const n = parseInt(hex.slice(1), 16);
  return [n >> 16, (n >> 8) & 255, n & 255];
};
const toHex = (c: Rgb): string => `#${c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;

function luminance(hex: string): number {
  const [r, g, b] = parse(hex).map((v) => {
    const s = v / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  }) as Rgb;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG karşıtlık oranı, 1-21 */
export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

/** Zemin rengi üzerinde daha okunaklı olan metin rengi. */
export const textOn = (background: string): string =>
  contrast('#ffffff', background) >= contrast('#0b1114', background) ? '#ffffff' : '#0b1114';

/** Rengi, zeminde okunana kadar beyaza ya da siyaha yaklaştırır; tonu korur. */
export function readable(color: string, background: string, min = 4.5): string {
  const target: Rgb = luminance(background) < 0.2 ? [255, 255, 255] : [0, 0, 0];
  const base = parse(color);
  for (let step = 0; step <= 20; step++) {
    const k = step / 20;
    const mixed = toHex(base.map((v, i) => v + (target[i]! - v) * k) as Rgb);
    if (contrast(mixed, background) >= min) return mixed;
  }
  return toHex(target);
}
