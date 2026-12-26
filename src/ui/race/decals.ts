import { BufferGeometry, CanvasTexture, Float32BufferAttribute, Mesh, MeshStandardMaterial, SRGBColorSpace } from 'three';
import type { Look } from '../../model/design';
import { layersSvg, rasterize, SIDE } from '../design-art';
import { HELMET_AT, type CarModel } from './car-model';

const WIDTH = 2048;
const HEIGHT = Math.round((WIDTH * SIDE.height) / SIDE.length);

/** Aracın bir yanındaki üçgenleri alır ve resmi yandan yansıtır. */
function sideGeometry(shell: BufferGeometry, sign: 1 | -1): BufferGeometry {
  const pos = shell.getAttribute('position');
  const nor = shell.getAttribute('normal');
  const [p, n, uv]: [number[], number[], number[]] = [[], [], []];
  for (let i = 0; i < pos.count; i += 3) {
    const at = [i, i + 1, i + 2];
    const mean = (f: (k: number) => number): number => at.reduce((s, k) => s + f(k), 0) / 3;
    const y = mean((k) => pos.getY(k));
    if (mean((k) => nor.getZ(k)) * sign < 0.5 || mean((k) => pos.getZ(k)) * sign <= 0 || y < 0.13) continue;
    // Kask ve baş koruması araç boyası sayılmaz.
    if (Math.hypot(mean((k) => pos.getX(k)) - HELMET_AT[0], y - HELMET_AT[1]) < 0.36 && y > 0.68) continue;
    for (const k of at) {
      const u = (pos.getX(k) - SIDE.x0) / SIDE.length;
      p.push(pos.getX(k), pos.getY(k), pos.getZ(k));
      n.push(nor.getX(k), nor.getY(k), nor.getZ(k));
      uv.push(sign > 0 ? u : 1 - u, pos.getY(k) / SIDE.height);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(p, 3));
  g.setAttribute('normal', new Float32BufferAttribute(n, 3));
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  return g;
}

/** Serbest katmanları araca giydirir. Araç bu arada kaldırıldıysa sessizce vazgeçer. */
export async function addDecals(car: CarModel, look: Look, number: number): Promise<void> {
  const layers = look.layers ?? [];
  if (layers.length === 0) return;
  const canvases = await Promise.all([false, true].map((mirror) => rasterize(layersSvg(layers, look, number, mirror), WIDTH, HEIGHT)));
  if (car.disposed()) return;
  canvases.forEach((canvas, i) => {
    // Kenar noktaları saydam kalmalı, yoksa resim kenarı araç boyunca uzar.
    const c = canvas.getContext('2d')!;
    c.clearRect(0, 0, WIDTH, 2); c.clearRect(0, HEIGHT - 2, WIDTH, 2); c.clearRect(0, 0, 2, HEIGHT); c.clearRect(WIDTH - 2, 0, 2, HEIGHT);
    const map = new CanvasTexture(canvas);
    map.colorSpace = SRGBColorSpace;
    map.anisotropy = 4;
    const geo = sideGeometry(car.shell, i === 0 ? 1 : -1);
    const mat = new MeshStandardMaterial({ map, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, roughness: 0.45 });
    car.group.add(new Mesh(geo, mat));
    car.onDispose(() => { geo.dispose(); mat.dispose(); map.dispose(); });
  });
}
