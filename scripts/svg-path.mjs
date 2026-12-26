// SVG "d" yolunu noktalara çevirir (M L H V C S Q A Z) ve eşit aralıklı noktalara böler.
export function svgPoints(svg) {
  const d = [...svg.matchAll(/ d="([^"]+)"/g)].map((m) => m[1]).sort((a, b) => b.length - a.length)[0];
  const number = /-?\d*\.?\d+(?:e-?\d+)?/g;
  // Yay komutunda bayraklar bitişik yazılabilir ("0 01" gibi), ayrı okunur.
  const arc = /\s*,?\s*(-?\d*\.?\d+)\s*,?\s*(-?\d*\.?\d+)\s*,?\s*(-?\d*\.?\d+)\s*,?\s*([01])\s*,?\s*([01])\s*,?\s*(-?\d*\.?\d+)\s*,?\s*(-?\d*\.?\d+)/g;
  const tokens = [...d.matchAll(/([a-zA-Z])([^a-zA-Z]*)/g)].flatMap(([, c, rest]) => [c, ...(c.toLowerCase() === 'a' ? [...rest.matchAll(arc)].flatMap((m) => m.slice(1)) : (rest.match(number) ?? []))]);
  const out = [];
  let i = 0; let x = 0; let y = 0; let sx = 0; let sy = 0; let px = 0; let py = 0; let cmd = '';
  const n = () => Number(tokens[i++]);
  const cubic = (x1, y1, x2, y2, x3, y3) => {
    for (let k = 1; k <= 24; k++) {
      const u = k / 24; const v = 1 - u;
      out.push([v ** 3 * x + 3 * v * v * u * x1 + 3 * v * u * u * x2 + u ** 3 * x3, v ** 3 * y + 3 * v * v * u * y1 + 3 * v * u * u * y2 + u ** 3 * y3]);
    }
    [px, py, x, y] = [x2, y2, x3, y3];
  };
  while (i < tokens.length) {
    if (/[a-zA-Z]/.test(tokens[i])) cmd = tokens[i++];
    const rel = cmd === cmd.toLowerCase(); const ox = rel ? x : 0; const oy = rel ? y : 0;
    const line = (nx, ny) => { [x, y, px, py] = [nx, ny, nx, ny]; out.push([x, y]); };
    switch (cmd.toLowerCase()) {
      case 'z': line(sx, sy); break;
      case 'm': line(ox + n(), oy + n()); [sx, sy] = [x, y]; cmd = rel ? 'l' : 'L'; break;
      case 'l': line(ox + n(), oy + n()); break;
      case 'h': line(ox + n(), y); break;
      case 'v': line(x, oy + n()); break;
      case 'c': cubic(ox + n(), oy + n(), ox + n(), oy + n(), ox + n(), oy + n()); break;
      case 's': cubic(2 * x - px, 2 * y - py, ox + n(), oy + n(), ox + n(), oy + n()); break;
      case 'q': { const a = ox + n(); const b = oy + n(); const ex = ox + n(); const ey = oy + n(); cubic(x + (2 * (a - x)) / 3, y + (2 * (b - y)) / 3, ex + (2 * (a - ex)) / 3, ey + (2 * (b - ey)) / 3, ex, ey); break; }
      case 'a': {
        let rx = Math.abs(n()); let ry = Math.abs(n()); n();
        const large = n(); const sweep = n(); const ex = ox + n(); const ey = oy + n();
        const dx = (x - ex) / 2; const dy = (y - ey) / 2; const l = (dx / rx) ** 2 + (dy / ry) ** 2;
        if (l > 1) { rx *= Math.sqrt(l); ry *= Math.sqrt(l); }
        const q = (large === sweep ? -1 : 1) * Math.sqrt(Math.max(0, (rx * rx * ry * ry - rx * rx * dy * dy - ry * ry * dx * dx) / (rx * rx * dy * dy + ry * ry * dx * dx)));
        const cx = (q * rx * dy) / ry; const cy = (-q * ry * dx) / rx; const mx = cx + (x + ex) / 2; const my = cy + (y + ey) / 2;
        const a0 = Math.atan2((dy - cy) / ry, (dx - cx) / rx); let da = Math.atan2((-dy - cy) / ry, (-dx - cx) / rx) - a0;
        if (sweep && da < 0) da += 2 * Math.PI;
        if (!sweep && da > 0) da -= 2 * Math.PI;
        for (let k = 1; k <= 16; k++) out.push([mx + rx * Math.cos(a0 + (da * k) / 16), my + ry * Math.sin(a0 + (da * k) / 16)]);
        [x, y, px, py] = [ex, ey, ex, ey];
        break;
      }
      default: throw new Error(`Bilinmeyen SVG komutu: ${cmd}`);
    }
  }
  return out;
}

/** Kapalı çizgiyi eşit aralıklı `count` noktaya böler. */
export function evenPoints(points, count) {
  const m = points.filter((p, i) => i === 0 || Math.hypot(p[0] - points[i - 1][0], p[1] - points[i - 1][1]) > 1e-6);
  if (Math.hypot(m[0][0] - m.at(-1)[0], m[0][1] - m.at(-1)[1]) > 1e-6) m.push(m[0]);
  const cum = [0];
  for (let i = 1; i < m.length; i++) cum.push(cum[i - 1] + Math.hypot(m[i][0] - m[i - 1][0], m[i][1] - m[i - 1][1]));
  const total = cum.at(-1);
  const pts = [];
  let j = 1;
  for (let i = 0; i < count; i++) {
    const d = (total * i) / count;
    while (cum[j] < d) j++;
    const k = (d - cum[j - 1]) / (cum[j] - cum[j - 1] || 1);
    pts.push([m[j - 1][0] + (m[j][0] - m[j - 1][0]) * k, m[j - 1][1] + (m[j][1] - m[j - 1][1]) * k]);
  }
  return { pts, total };
}

/** Ekranda (y aşağı) saat yönü mü? */
export const isClockwise = (p) => p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0) > 0;

/** Ortalar, metreye ölçekler, tam sayıya yuvarlar. */
export function toPath(pts, metresPerUnit) {
  const xs = pts.map((p) => p[0]); const ys = pts.map((p) => p[1]);
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2; const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
  return pts.flatMap(([x, y]) => [Math.round((x - cx) * metresPerUnit), Math.round((y - cy) * metresPerUnit)]);
}
