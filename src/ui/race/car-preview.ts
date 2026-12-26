import { BoxGeometry, CanvasTexture, Color, CylinderGeometry, DirectionalLight, Group, HemisphereLight, Mesh, MeshBasicMaterial, MeshStandardMaterial, PerspectiveCamera, PlaneGeometry, Scene, SRGBColorSpace, WebGLRenderer, type BufferGeometry, type Material, type Texture } from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { kitOf, type Helmet, type Look } from '../../model/design';
import { logoSvg, rasterize } from '../design-art';
import { h } from '../dom';
import { buildCar, type CarModel } from './car-model';
import { addDecals } from './decals';

export type PreviewScene = 'studio' | 'garage';
export interface Preview {
  el: HTMLElement;
  paint(look: Look, options: { halo: boolean; number: number; helmet: Helmet }): void;
  scene(next: PreviewScene): void;
  /** Sunumda kamera kendiliğinden gezer. */
  tour(on: boolean): void;
}
const ROOM = { back: -4.4, front: 3.6, side: 4, height: 3.5 } as const;

/** Tasarım stüdyosundaki araç: döner platformda ya da takım garajında. Fareyle ya da parmakla çevrilir. */
export function createPreview(): Preview {
  const renderer = new WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  const el = h('div', { class: 'car-preview' }, renderer.domElement);
  const scene = new Scene();
  scene.background = new Color('#222b30');
  const sun = new DirectionalLight('#ffffff', 3);
  sun.position.set(5, 9, 6);
  sun.castShadow = true;
  const sky = new HemisphereLight('#dfeaf0', '#39424a', 1.9);
  scene.add(sun, sky);
  const owned: { dispose(): void }[] = [];
  const keep = <T extends { dispose(): void }>(x: T): T => { owned.push(x); return x; };
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

  const floor = new Mesh(keep(new CylinderGeometry(4.4, 4.4, 0.1, 64)), keep(new MeshStandardMaterial({ color: '#2f3a40', roughness: 0.9 })));
  floor.position.y = -0.05;
  floor.receiveShadow = true;
  scene.add(floor);

  // Garaj: üç duvar, zemin, ışık bantları, dolaplar ve arka duvarda logo.
  const room = new Group();
  room.visible = false;
  const wallMat = keep(new MeshStandardMaterial({ roughness: 0.85 }));
  const floorMat = keep(new MeshStandardMaterial({ roughness: 0.45, metalness: 0.1 }));
  const lightMat = keep(new MeshBasicMaterial());
  const stripMat = keep(new MeshStandardMaterial({ roughness: 0.5 }));
  const benchMat = keep(new MeshStandardMaterial({ color: '#23292d', roughness: 0.6 }));
  const signMat = keep(new MeshBasicMaterial({ transparent: true }));
  const put = (geo: BufferGeometry, mat: Material, x: number, y: number, z: number, turn = 0): Mesh => {
    const m = new Mesh(keep(geo), mat);
    m.position.set(x, y, z);
    m.rotation.y = turn;
    m.receiveShadow = true;
    room.add(m);
    return m;
  };
  const long = ROOM.front - ROOM.back;
  const mid = (ROOM.front + ROOM.back) / 2;
  put(new BoxGeometry(long + 3, 0.1, ROOM.side * 2), floorMat, mid + 1.5, -0.05, 0);
  put(new BoxGeometry(0.12, ROOM.height, ROOM.side * 2), wallMat, ROOM.back, ROOM.height / 2, 0);
  for (const s of [1, -1]) {
    put(new BoxGeometry(long, ROOM.height, 0.12), wallMat, mid, ROOM.height / 2, s * ROOM.side);
    put(new BoxGeometry(long, 0.22, 0.05), stripMat, mid, 2.5, s * (ROOM.side - 0.09));
    put(new BoxGeometry(long - 1.5, 0.95, 0.6), benchMat, mid - 0.4, 0.48, s * (ROOM.side - 0.4));
    put(new BoxGeometry(long - 0.6, 0.06, 0.16), lightMat, mid, ROOM.height - 0.1, s * 1.7);
  }
  put(new BoxGeometry(0.05, 0.22, ROOM.side * 2), stripMat, ROOM.back + 0.09, 2.5, 0);
  put(new PlaneGeometry(1.7, 1.7), signMat, ROOM.back + 0.13, 1.5, 0, Math.PI / 2);
  scene.add(room);

  const camera = new PerspectiveCamera(34, 16 / 9, 0.1, 100);
  const orbit = new OrbitControls(camera, renderer.domElement);
  orbit.target.set(0, 0.4, 0);
  orbit.enablePan = false;
  orbit.maxPolarAngle = 1.52;
  orbit.autoRotateSpeed = 1.2;
  let where: PreviewScene = 'studio';
  let touring = false;
  const place = (): void => {
    const garage = where === 'garage';
    room.visible = garage;
    floor.visible = !garage;
    sun.intensity = garage ? 1.5 : 3;
    // Garajın yalnızca önü açık; kamera duvarların arkasına geçemez.
    orbit.minAzimuthAngle = garage ? Math.PI / 2 - 0.5 : -Infinity;
    orbit.maxAzimuthAngle = garage ? Math.PI / 2 + 0.5 : Infinity;
    orbit.minDistance = garage ? 6 : 5;
    orbit.maxDistance = garage ? 13 : 16;
    orbit.autoRotate = !garage && !still;
    orbit.target.set(0, garage ? 0.9 : 0.4, 0);
    camera.position.set(...(garage ? [9.4, 2.4, 3.2] : [6.5, 3.4, 7.5]) as [number, number, number]);
    orbit.update();
  };
  place();

  let car: CarModel | null = null;
  let sign: Texture | null = null;
  let signKey = '';
  let last = '';
  const resize = (): void => {
    if (el.clientWidth === 0) return;
    renderer.setSize(el.clientWidth, el.clientHeight, false);
    camera.aspect = el.clientWidth / el.clientHeight;
    // Dar ekranda araç kenarlardan taşmasın.
    camera.fov = camera.aspect < 1.3 ? Math.min(60, 34 * (1.3 / camera.aspect)) : 34;
    camera.updateProjectionMatrix();
  };
  const observer = new ResizeObserver(resize);
  observer.observe(el);
  let attached = false;
  let closed = false;
  renderer.setAnimationLoop((time) => {
    if (el.isConnected) attached = true;
    else if (attached) {
      closed = true;
      renderer.setAnimationLoop(null);
      observer.disconnect();
      car?.dispose();
      sign?.dispose();
      for (const x of owned) x.dispose();
      orbit.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      return;
    }
    if (el.clientWidth === 0) return;
    if (touring && where === 'garage' && !still) camera.position.set(9.4, 2.2 + Math.sin(time / 3100) * 0.5, Math.sin(time / 4200) * 3.6);
    orbit.update();
    renderer.render(scene, camera);
  });
  return {
    el,
    paint(look, { halo, number, helmet }) {
      const kit = kitOf({ primaryColor: look.primary, secondaryColor: look.secondary, design: look });
      wallMat.color.set(kit.garage.wall);
      floorMat.color.set(kit.garage.floor);
      lightMat.color.set(kit.garage.light);
      sky.color.set(kit.garage.light).lerp(new Color('#dfeaf0'), where === 'garage' ? 0.4 : 1);
      stripMat.color.set(look.primary);
      const logo = JSON.stringify([look.primary, look.secondary, look.accent, look.logoShape, look.logoSymbol, look.logoText]);
      if (logo !== signKey) {
        signKey = logo;
        void rasterize(logoSvg(look, 512), 512, 512).then((canvas) => {
          if (closed || signKey !== logo) return;
          sign?.dispose();
          sign = new CanvasTexture(canvas);
          sign.colorSpace = SRGBColorSpace;
          signMat.map = sign;
          signMat.needsUpdate = true;
        }).catch((error: unknown) => console.error(error));
      }
      // Araç yalnızca kendi görünümü değişince yeniden kurulur.
      const key = JSON.stringify([logo, look.pattern, look.finish, look.layers, halo, number, helmet]);
      if (key === last) return;
      last = key;
      if (car) {
        scene.remove(car.group);
        car.dispose();
      }
      car = buildCar({ primary: look.primary, secondary: look.secondary, accent: look.accent, pattern: look.pattern, finish: look.finish, halo, helmet });
      scene.add(car.group);
      void addDecals(car, look, number).catch((error: unknown) => console.error(error));
    },
    scene(next) {
      if (next === where) return;
      where = next;
      place();
    },
    tour(on) { touring = on; },
  };
}
