import * as THREE from 'three';
import { TRIBES } from '../engine/data';
import {
  around, cityIncome, has, idx, ownerOf, popNeeded, sees, tileAt, unitAt,
} from '../engine/rules';
import type { GameEvent, GameState, Terrain, Tile, TribeId, Unit } from '../engine/types';
import { Geo, shade } from './geo';
import * as M from './models';

const LAND_Y = 0.24;
const FLAT_Y = 0.02;
const LOW_WATER = -0.07;
const HIGH_WATER = 0.11;
const FLOOR = -0.9;
const DIR = new THREE.Vector3(1, 1.12, 1).normalize();

const BIOME: Record<TribeId, { field: string; wood: string; tree: string; rock: string }> = {
  family: { field: '#a6cf55', wood: '#7db54a', tree: '#2f8550', rock: '#7f8893' },
  wild: { field: '#6fc257', wood: '#4fa150', tree: '#157a5b', rock: '#5b626e' },
  feds: { field: '#c3d078', wood: '#98b661', tree: '#4c8a4f', rock: '#929cab' },
  tourists: { field: '#eed66f', wood: '#b9c657', tree: '#5fa345', rock: '#b08d7d' },
};

type Anim = { start: number; ms: number; fn: (k: number) => void; done: () => void };
type Float = { x: number; y: number; z: number; text: string; color: string; born: number; size: number };
type Marks = { moves: { r: number; c: number; risky: boolean }[]; hits: { r: number; c: number; label: string; kills: boolean }[]; sel: { r: number; c: number } | null };
type Piece = { group: THREE.Group; body: THREE.Mesh; boat: THREE.Mesh | null; key: string; x: number; y: number; z: number; phase: number };

const ease = (k: number) => (k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2);
const pop = (k: number) => 1 + 2.7 * (k - 1) ** 3 + 1.7 * (k - 1) ** 2;

/** Glues many small prefab geometries into one mesh. */
class Merger {
  private items: { g: THREE.BufferGeometry; x: number; y: number; z: number }[] = [];
  add(g: THREE.BufferGeometry, x: number, y: number, z: number) { this.items.push({ g, x, y, z }); }
  build(): THREE.BufferGeometry {
    let n = 0;
    for (const i of this.items) n += i.g.getAttribute('position').count;
    const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3);
    let o = 0;
    for (const { g, x, y, z } of this.items) {
      const p = g.getAttribute('position').array;
      nor.set(g.getAttribute('normal').array, o);
      col.set(g.getAttribute('color').array, o);
      for (let i = 0; i < p.length; i += 3) {
        pos[o + i] = p[i] + x;
        pos[o + i + 1] = p[i + 1] + y;
        pos[o + i + 2] = p[i + 2] + z;
      }
      o += p.length;
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    out.setAttribute('color', new THREE.BufferAttribute(col, 3));
    return out;
  }
}

const prefabs = new Map<string, THREE.BufferGeometry>();
function prefab(key: string, make: (g: Geo) => void): THREE.BufferGeometry {
  let g = prefabs.get(key);
  if (!g) {
    const b = new Geo();
    make(b);
    g = b.build();
    prefabs.set(key, g);
  }
  return g;
}

export class Board {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 200);
  private sun = new THREE.DirectionalLight('#fff3dc', 2.5);
  private sky = new THREE.HemisphereLight('#e3f4ff', '#8fa37a', 1.7);
  private ctx: CanvasRenderingContext2D;
  private mat = new THREE.MeshLambertMaterial({ vertexColors: true });
  private spent = new THREE.MeshLambertMaterial({ vertexColors: true, color: '#a4abb5' });
  private flash = new THREE.MeshBasicMaterial({ color: '#ffffff' });
  private cloudMat = new THREE.MeshLambertMaterial({ vertexColors: true, emissive: '#b8d6e2', emissiveIntensity: 0.38 });
  private basic = new THREE.MeshBasicMaterial({ vertexColors: true });
  private waterMat = new THREE.MeshLambertMaterial({ color: '#2fb3c9', transparent: true, opacity: 0.66 });
  private land = new THREE.Mesh(new THREE.BufferGeometry(), this.mat);
  private borders = new THREE.Mesh(new THREE.BufferGeometry(), this.basic);
  private water = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), this.waterMat);
  private clouds: THREE.InstancedMesh | null = null;
  private cloudScale = new Float32Array(0);
  private selFrame: THREE.Mesh;
  private hitFrames: THREE.Mesh[] = [];
  private pieces = new Map<number, Piece>();
  private anims: Anim[] = [];
  private floats: Float[] = [];
  private bits: { mesh: THREE.Mesh; v: THREE.Vector3; born: number }[] = [];
  private level = LOW_WATER;
  private size = 0;
  private w = 1;
  private h = 1;
  private last = 0;
  private shadowDirty = true;
  private showAll = false;
  private calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

  target = new THREE.Vector3();
  ppu = 62;
  state: GameState | null = null;
  viewer: TribeId = 'family';
  marks: Marks = { moves: [], hits: [], sel: null };
  /** Title screen: drift slowly and hide labels. */
  attract = false;
  /** Pixels at the bottom of the screen covered by panels. */
  inset = 0;

  constructor(private canvas: HTMLCanvasElement, private overlay: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.ctx = overlay.getContext('2d')!;
    this.land.castShadow = this.land.receiveShadow = true;
    this.water.receiveShadow = true;
    this.water.renderOrder = 2;
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.02;
    this.scene.add(this.land, this.borders, this.water, this.sun, this.sun.target, this.sky);
    this.selFrame = new THREE.Mesh(frame('#ffffff'), this.basic);
    this.selFrame.visible = false;
    this.scene.add(this.selFrame);
    this.resize();
    window.addEventListener('resize', () => this.resize());
    requestAnimationFrame((t) => this.tick(t));
  }

  resize(): void {
    this.w = this.canvas.clientWidth || window.innerWidth;
    this.h = this.canvas.clientHeight || window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(this.w, this.h, false);
    this.overlay.width = Math.round(this.w * dpr);
    this.overlay.height = Math.round(this.h * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  /* ----------------------------------------------------------- the scene */

  load(s: GameState, viewer: TribeId, showAll = false): void {
    this.state = s;
    this.viewer = viewer;
    this.showAll = showAll;
    this.size = s.size;
    this.level = s.tide === 'low' ? LOW_WATER : HIGH_WATER;
    for (const p of this.pieces.values()) this.scene.remove(p.group);
    this.pieces.clear();
    this.floats = [];
    if (this.clouds) { this.scene.remove(this.clouds); this.clouds.dispose(); }
    const n = s.size;
    this.clouds = new THREE.InstancedMesh(prefab('cloud', cloudModel), this.cloudMat, n * n);
    this.clouds.castShadow = true;
    this.clouds.frustumCulled = false;
    this.cloudScale = new Float32Array(n * n);
    for (let i = 0; i < n * n; i++) this.setCloud(i, this.seen(s.tiles[i]) ? 0 : 1);
    this.scene.add(this.clouds);
    const mid = (n - 1) / 2;
    const cam = this.sun.shadow.camera;
    const ext = n * 0.78;
    cam.left = cam.bottom = -ext;
    cam.right = cam.top = ext;
    cam.near = 1;
    cam.far = 80;
    cam.updateProjectionMatrix();
    this.sun.position.set(mid - 14, 26, mid + 5);
    this.sun.target.position.set(mid, 0, mid);
    this.refresh();
  }

  private seen(t: Tile): boolean {
    return this.showAll || sees(this.state!, this.viewer, t.r, t.c);
  }

  private setCloud(i: number, k: number): void {
    const n = this.size, r = Math.floor(i / n), c = i % n;
    this.cloudScale[i] = k;
    const m = new THREE.Matrix4();
    m.compose(
      new THREE.Vector3(c, 0.1, r),
      new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ((i * 13) % 4) * 1.5708),
      new THREE.Vector3(k, k, k),
    );
    this.clouds!.setMatrixAt(i, m);
    this.clouds!.instanceMatrix.needsUpdate = true;
    this.shadowDirty = true;
  }

  /** Bring everything on the board in line with the game state. */
  refresh(skip: Tile | null = null): void {
    const s = this.state;
    if (!s) return;
    const land = new Merger();
    const lines = new Geo();
    for (const t of s.tiles) {
      const i = idx(s, t.r, t.c);
      if (!this.seen(t)) continue;
      if (this.cloudScale[i] === 1) {
        this.cloudScale[i] = 0.99;
        void this.animate(this.calm ? 1 : 340, (k) => this.setCloud(i, (1 - ease(k)) * 0.99));
      }
      this.ground(land, t);
      if (t !== skip) this.props(land, t, t.c, this.baseY(t), t.r);
      this.border(lines, t);
    }
    this.land.geometry.dispose();
    this.land.geometry = land.build();
    this.borders.geometry.dispose();
    this.borders.geometry = lines.build();
    this.syncUnits();
    this.shadowDirty = true;
  }

  private baseY(t: Tile): number {
    if (t.terrain === 'deep' || t.terrain === 'shallow') return HIGH_WATER - 0.05;
    return t.terrain === 'flat' ? FLAT_Y : LAND_Y;
  }

  private ground(m: Merger, t: Tile): void {
    const odd = (t.r + t.c) % 2;
    const b = BIOME[t.biome];
    const top: Record<Terrain, string> = { deep: '#14618c', shallow: '#5fd0c4', flat: '#d6b27c', field: b.field, forest: b.wood, mountain: b.wood };
    const y: Record<Terrain, number> = { deep: -0.62, shallow: -0.32, flat: FLAT_Y, field: LAND_Y, forest: LAND_Y, mountain: LAND_Y };
    const key = `ground:${t.terrain}:${t.biome}:${odd}`;
    m.add(prefab(key, (g) => {
      const h = y[t.terrain], c = shade(top[t.terrain], odd ? 0.965 : 1.02);
      const land = h === LAND_Y;
      if (land) {
        // A slim turf cap over a sandy bank, so shorelines read at a glance.
        g.box(1, 0.09, 1, 0, h - 0.09, 0, c).box(1, h - 0.09 - FLOOR, 1, 0, FLOOR, 0, '#d9b981');
      } else g.box(1, h - FLOOR, 1, 0, FLOOR, 0, c);
      if (t.terrain === 'flat') {
        for (let i = 0; i < 3; i++) g.box(0.34 - i * 0.07, 0.012, 0.035, -0.22 + i * 0.2, h, -0.26 + i * 0.25, '#e8cb9b', 0, 0.4);
        g.cyl(0.13, 0.13, 0.006, 0.24, h, -0.2, '#79c9cf', 9).cyl(0.08, 0.08, 0.006, -0.26, h, 0.28, '#79c9cf', 8);
      }
      if (t.terrain === 'field') {
        for (const [x, z] of [[-0.33, -0.28], [0.3, 0.34], [0.36, -0.36]]) g.cyl(0, 0.025, 0.08, x, h, z, shade(c, 0.8), 3).cyl(0, 0.02, 0.06, x + 0.04, h, z + 0.02, shade(c, 0.86), 3);
      }
    }), t.c, 0, t.r);
  }

  private props(m: Merger, t: Tile, x: number, y: number, z: number): void {
    const s = this.state!;
    const b = BIOME[t.biome];
    const seed = (t.r * 7 + t.c * 13) % 5;
    if (t.city !== null) {
      const c = s.cities[t.city];
      const key = `city:${c.tribe}:${Math.min(c.level, 7)}:${c.capitalOf ? 1 : 0}:${c.stockade ? 1 : 0}:${c.landmarks}`;
      m.add(prefab(key, (g) => M.cityModel(g, c)), x, y, z);
      if (t.owner === null) return;
    }
    if (t.trail || (t.city !== null && s.cities[t.city].tribe)) this.trail(m, t, x, y, z);
    if (t.city !== null) return;
    if (t.terrain === 'mountain') m.add(prefab(`mt:${t.biome}:${seed}`, (g) => g.at(-0.05, 0, -0.05, (h) => M.mountain(h, seed, b.rock))), x, y, z);
    if (t.terrain === 'forest' && t.building !== 'lumber') {
      const deer = t.resource === 'deer';
      m.add(prefab(`trees:${t.biome}:${seed}:${deer}:${t.trail}`, (g) => {
        const all = [[-0.3, -0.3, 1.1], [0.08, -0.34, 0.95], [-0.34, 0.08, 0.98], [0.36, -0.28, 0.8], [-0.27, 0.36, 0.82], [-0.08, -0.06, 1.18]];
        for (const [i, [tx, tz, k]] of all.entries()) {
          if ((deer || t.trail) && i === 5) continue;
          M.spruce(g, tx + ((seed * (i + 2)) % 5) * 0.014, tz + ((seed * (i + 3)) % 4) * 0.014, k * (0.92 + ((seed + i) % 4) * 0.05), b.tree);
        }
      }), x, y, z);
    }
    if (t.building) {
      const o = ownerOf(s, t);
      const color = o ? TRIBES[o].color : '#999999';
      m.add(prefab(`b:${t.building}:${color}`, (g) => M.buildingModel(g, t.building!, color)), x, t.building === 'dock' ? 0 : y, z);
    }
    if (t.resource) {
      const r = t.resource;
      if (r === 'deer') m.add(prefab('res:deer', (g) => g.at(0.14, 0, 0.14, (h) => M.resourceModel(h, r))), x, y, z);
      else m.add(prefab(`res:${r}`, (g) => M.resourceModel(g, r)), x, r === 'crab' ? y : y, z);
    }
    if (t.cache) m.add(prefab(`cache:${t.terrain === 'flat'}`, (g) => M.cacheModel(g, t.terrain === 'flat')), x, y, z);
  }

  private trail(m: Merger, t: Tile, x: number, y: number, z: number): void {
    const s = this.state!;
    let any = false;
    for (const n of around(s, t.r, t.c)) {
      if (!(n.trail || (n.city !== null && s.cities[n.city].tribe))) continue;
      any = true;
      const dx = n.c - t.c, dz = n.r - t.r;
      m.add(prefab(`trail:${dx}:${dz}`, (g) => {
        const L = Math.hypot(dx, dz) / 2;
        g.box(0.17, 0.018, L + 0.08, dx / 4, 0, dz / 4, '#c79a62', 0, Math.atan2(dx, dz));
      }), x, y, z);
    }
    if (!any || t.trail) m.add(prefab('trail:dot', (g) => g.cyl(0.13, 0.13, 0.02, 0, 0, 0, '#c79a62', 8)), x, y, z);
  }

  private border(g: Geo, t: Tile): void {
    const s = this.state!;
    const o = ownerOf(s, t);
    if (!o) return;
    const y = t.terrain === 'field' || t.terrain === 'forest' || t.terrain === 'mountain' ? LAND_Y + 0.012 : HIGH_WATER + 0.02;
    for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const n = tileAt(s, t.r + dr, t.c + dc);
      if (n && ownerOf(s, n) === o) continue;
      for (let i = 0; i < 3; i++) {
        const a = -0.33 + i * 0.33;
        if (dr) g.box(0.21, 0.02, 0.055, t.c + a, y, t.r + dr * 0.455, TRIBES[o].color);
        else g.box(0.055, 0.02, 0.21, t.c + dc * 0.455, y, t.r + a, TRIBES[o].color);
      }
    }
  }

  /* --------------------------------------------------------------- units */

  private spot(u: { r: number; c: number }, boat: boolean, tribe: TribeId): [number, number, number] {
    const s = this.state!;
    const t = tileAt(s, u.r, u.c)!;
    const wet = t.terrain === 'shallow' || t.terrain === 'deep' || (t.terrain === 'flat' && s.tide === 'high');
    if (boat) return [t.c, 99, t.r];
    if (wet && t.terrain !== 'flat' && t.building !== 'dock') return [t.c, tribe === 'wild' ? 98 : 97, t.r];
    if (t.building === 'dock') return [t.c, 0.25, t.r];
    const busy = t.city !== null || t.building || t.resource || t.terrain === 'mountain' || t.terrain === 'forest';
    const o = t.city !== null ? 0.27 : t.terrain === 'mountain' ? 0.25 : busy ? 0.18 : 0;
    return [t.c + o, this.baseY(t) + (t.terrain === 'mountain' ? 0.06 : 0), t.r + o];
  }
  /** Codes above 90 mean "rides the water", so units rise and fall with the tide. */
  private height(code: number): number {
    return code === 99 ? this.level + 0.04 : code === 98 ? this.level - 0.12 : code === 97 ? this.level - 0.16 : code;
  }

  private piece(u: Unit): Piece {
    const s = this.state!;
    const big = u.boat && has(s, u.tribe, 'navigation');
    const key = `${u.tribe}:${u.role}:${u.boat ? (big ? 2 : 1) : 0}`;
    let p = this.pieces.get(u.id);
    if (p && p.key === key) return p;
    const body = new THREE.Mesh(prefab(`u:${u.tribe}:${u.role}`, (g) => M.unitModel(g, u.tribe, u.role)), this.mat);
    body.castShadow = true;
    const group = p?.group ?? new THREE.Group();
    group.clear();
    group.add(body);
    let boat: THREE.Mesh | null = null;
    if (u.boat) {
      boat = new THREE.Mesh(prefab(`boat:${u.tribe}:${big}`, (g) => M.boatModel(g, u.tribe, big)), this.mat);
      boat.castShadow = true;
      group.add(boat);
      body.scale.setScalar(u.role === 'hero' ? 0.5 : 0.62);
      body.position.set(0, big ? 0.16 : 0.09, big ? 0.06 : 0);
    }
    if (!p) {
      const [x, y, z] = this.spot(u, u.boat, u.tribe);
      p = { group, body, boat, key, x, y, z, phase: (u.id * 1.7) % 6 };
      group.rotation.y = 0.55;
      this.scene.add(group);
      this.pieces.set(u.id, p);
    } else Object.assign(p, { body, boat, key });
    return p;
  }

  syncUnits(): void {
    const s = this.state!;
    for (const [id, p] of this.pieces) {
      if (s.units[id]) continue;
      this.scene.remove(p.group);
      this.pieces.delete(id);
    }
    for (const u of Object.values(s.units)) {
      const p = this.piece(u);
      [p.x, p.y, p.z] = this.spot(u, u.boat, u.tribe);
      p.group.scale.setScalar(1);
      p.group.visible = this.seen(tileAt(s, u.r, u.c)!);
      const dim = u.tribe === this.viewer && !this.showAll && s.active === this.viewer && u.moved && u.attacked;
      p.body.material = dim ? this.spent : this.mat;
      if (p.boat) p.boat.material = p.body.material;
    }
  }

  /* ---------------------------------------------------------- animation */

  private animate(ms: number, fn: (k: number) => void): Promise<void> {
    return new Promise((done) => this.anims.push({ start: performance.now(), ms: ms / this.hurry, fn, done }));
  }
  wait(ms: number): Promise<void> { return this.animate(ms, () => undefined); }

  private visibleAt(r: number, c: number): boolean {
    const t = tileAt(this.state!, r, c);
    return !!t && this.seen(t);
  }

  /** Drawing speed multiplier; tapping during a rival's turn raises it. */
  hurry = 1;

  /** Whether the person watching would see anything of these events. */
  concerns(events: GameEvent[]): { r: number; c: number } | null {
    const s = this.state!;
    for (const e of events) {
      if (e.t === 'move') {
        const p = this.pieces.get(e.unit);
        const [r, c] = e.path[e.path.length - 1];
        if (this.visibleAt(r, c) || (p && this.visibleAt(Math.round(p.z), Math.round(p.x)))) return { r, c };
      } else if (e.t === 'attack' || e.t === 'hit' || e.t === 'die') {
        if (this.visibleAt(e.r, e.c)) return { r: e.r, c: e.c };
      } else if (e.t === 'capture') {
        const x = s.cities[e.city];
        if (this.visibleAt(x.r, x.c)) return { r: x.r, c: x.c };
      }
    }
    return null;
  }

  async play(events: GameEvent[], speed: number, sound: (name: string) => void): Promise<void> {
    const s = this.state!;
    for (const e of events) {
      if (e.t === 'move') {
        const p = this.pieces.get(e.unit);
        const u = s.units[e.unit];
        if (!p) continue;
        const hops = e.path.map(([r, c]) => [r, c, this.visibleAt(r, c)] as const);
        const from = this.visibleAt(Math.round(p.z), Math.round(p.x));
        if (!from && !hops.some((h) => h[2])) continue;
        p.group.visible = true;
        for (const [r, c] of hops) {
          const x0 = p.x, z0 = p.z, y0 = this.height(p.y);
          const [x1, code, z1] = u ? this.spot({ r, c }, u.boat && p.boat !== null, u.tribe) : [c, LAND_Y, r];
          const y1 = this.height(code);
          p.group.rotation.y = Math.atan2(x1 - x0, z1 - z0);
          sound('step');
          await this.animate(170 / speed, (k) => {
            const q = ease(k);
            p.x = x0 + (x1 - x0) * q;
            p.z = z0 + (z1 - z0) * q;
            p.y = y0 + (y1 - y0) * q + (p.boat ? 0 : Math.sin(k * Math.PI) * 0.17);
            this.shadowDirty = true;
          });
        }
        if (u) this.piece(u);
        this.refresh();
      } else if (e.t === 'attack') {
        const p = this.pieces.get(e.unit);
        if (!p || !(this.visibleAt(e.r, e.c) || p.group.visible)) continue;
        const dx = e.c - p.x, dz = e.r - p.z;
        p.group.rotation.y = Math.atan2(dx, dz);
        const x0 = p.x, z0 = p.z;
        if (e.ranged) {
          sound('shot');
          const ball = new THREE.Mesh(prefab('shot', (g) => g.ball(0.065, 0, 0, 0, '#fff2b0', 0)), this.basic);
          this.scene.add(ball);
          const y0 = this.height(p.y) + 0.35;
          await this.animate(210 / speed, (k) => {
            ball.position.set(x0 + dx * k, y0 + Math.sin(k * Math.PI) * 0.4, z0 + dz * k);
            const back = Math.sin(Math.min(1, k * 2.5) * Math.PI) * 0.08;
            p.x = x0 - dx * back * 0.4;
            p.z = z0 - dz * back * 0.4;
          });
          this.scene.remove(ball);
        } else {
          await this.animate(120 / speed, (k) => { p.x = x0 + dx * 0.5 * k * k; p.z = z0 + dz * 0.5 * k * k; });
          sound('hit');
          void this.animate(150 / speed, (k) => { p.x = x0 + dx * 0.5 * (1 - ease(k)); p.z = z0 + dz * 0.5 * (1 - ease(k)); });
        }
        p.x = e.ranged ? x0 : p.x;
        p.z = e.ranged ? z0 : p.z;
      } else if (e.t === 'hit') {
        if (!this.visibleAt(e.r, e.c)) continue;
        const p = this.pieces.get(e.unit);
        this.say(e.r, e.c, `-${e.dmg}`, '#ff5b4a', 21);
        this.burst(e.c, 0.55, e.r, ['#fff', '#ffd45e', '#ff7a5c'], 7);
        if (p) {
          const old = p.body.material;
          p.body.material = this.flash;
          await this.animate(90, () => undefined);
          p.body.material = old;
          await this.animate(150 / speed, (k) => { p.group.rotation.z = Math.sin(k * 12) * 0.16 * (1 - k); });
          p.group.rotation.z = 0;
        }
      } else if (e.t === 'die') {
        const p = this.pieces.get(e.unit);
        if (!p) continue;
        if (this.visibleAt(e.r, e.c)) {
          sound('die');
          this.burst(p.x, 0.4, p.z, ['#ffffff', '#dfe8ec', '#b9c6cd'], 12);
          await this.animate(200 / speed, (k) => p.group.scale.setScalar(1 - k));
        }
        this.scene.remove(p.group);
        this.pieces.delete(e.unit);
        this.shadowDirty = true;
      } else if (e.t === 'spawn') {
        const u = s.units[e.unit];
        if (!u) continue;
        const p = this.piece(u);
        [p.x, p.y, p.z] = this.spot(u, u.boat, u.tribe);
        this.refresh();
        if (!this.visibleAt(u.r, u.c)) continue;
        sound('pop');
        await this.animate(260 / speed, (k) => { p.group.scale.setScalar(Math.max(0.01, pop(k))); this.shadowDirty = true; });
      } else if (e.t === 'tile') {
        const t = tileAt(s, e.r, e.c)!;
        if (!this.seen(t)) continue;
        this.refresh(t);
        const m = new Merger();
        this.props(m, t, 0, 0, 0);
        const mesh = new THREE.Mesh(m.build(), this.mat);
        mesh.castShadow = mesh.receiveShadow = true;
        mesh.position.set(t.c, t.building === 'dock' ? 0 : this.baseY(t), t.r);
        this.scene.add(mesh);
        this.burst(t.c, 0.4, t.r, ['#fff4c2', '#ffd45e', '#8fd14f'], 6);
        await this.animate(240 / speed, (k) => { mesh.scale.set(1, Math.max(0.01, pop(k)), 1); this.shadowDirty = true; });
        this.scene.remove(mesh);
        mesh.geometry.dispose();
        this.refresh();
      } else if (e.t === 'float') {
        if (this.visibleAt(e.r, e.c)) {
          this.say(e.r, e.c, e.text, e.tone === 'bad' ? '#ff5b4a' : e.tone === 'star' ? '#ffd23f' : '#ffffff', 15);
          if (e.tone === 'star') sound('coin');
        }
      } else if (e.t === 'levelup' || e.t === 'capture') {
        const c = s.cities[e.city];
        if (!this.visibleAt(c.r, c.c)) continue;
        sound(e.t === 'capture' ? 'capture' : 'level');
        const tone = TRIBES[c.tribe!].color;
        this.burst(c.c, 0.8, c.r, [tone, '#fff', '#ffd23f'], 26, 1.5);
        this.refresh();
        if (e.t === 'levelup') this.say(c.r, c.c, `Level ${c.level}`, '#ffd23f', 18);
        await this.wait(260 / speed);
      } else if (e.t === 'tide') {
        const a = this.level, b = e.tide === 'low' ? LOW_WATER : HIGH_WATER;
        sound('tide');
        this.refresh();
        await this.animate(1100, (k) => { this.level = a + (b - a) * ease(k); this.shadowDirty = true; });
      }
    }
    this.refresh();
  }

  private say(r: number, c: number, text: string, color: string, size: number): void {
    const now = performance.now();
    const stacked = this.floats.filter((f) => Math.abs(f.x - c) < 0.5 && Math.abs(f.z - r) < 0.5 && now - f.born < 500).length;
    this.floats.push({ x: c, y: 0.95 + stacked * 0.33, z: r, text, color, size, born: now });
  }

  private burst(x: number, y: number, z: number, colors: string[], n: number, power = 1): void {
    if (this.calm) return;
    for (let i = 0; i < n; i++) {
      const color = colors[i % colors.length];
      const mesh = new THREE.Mesh(prefab(`bit:${color}`, (g) => g.box(0.06, 0.06, 0.06, 0, -0.03, 0, color)), this.basic);
      mesh.position.set(x, y, z);
      const a = Math.random() * 6.28;
      this.scene.add(mesh);
      this.bits.push({ mesh, v: new THREE.Vector3(Math.cos(a) * (0.6 + Math.random()), 1.6 + Math.random() * 1.8, Math.sin(a) * (0.6 + Math.random())).multiplyScalar(power), born: performance.now() });
    }
  }

  /* -------------------------------------------------------------- camera */

  clamp(): void {
    const n = this.size;
    this.target.x = Math.max(-0.5, Math.min(n - 0.5, this.target.x));
    this.target.z = Math.max(-0.5, Math.min(n - 0.5, this.target.z));
    this.ppu = Math.max(24, Math.min(130, this.ppu));
  }
  pan(dx: number, dy: number): void {
    // Undo the projection: screen x runs along (1,-1), screen y along (1,1).
    const sx = dx / this.ppu, sy = dy / this.ppu / DIR.y;
    this.target.x -= (sx + sy) * Math.SQRT1_2;
    this.target.z -= (-sx + sy) * Math.SQRT1_2;
    this.clamp();
  }
  zoom(k: number, px: number, py: number): void {
    const before = this.ground2(px, py);
    this.ppu *= k;
    this.clamp();
    this.aim();
    const after = this.ground2(px, py);
    this.target.x += before.x - after.x;
    this.target.z += before.z - after.z;
    this.clamp();
  }
  async glide(r: number, c: number, ms = 280): Promise<void> {
    const x = this.target.x, z = this.target.z;
    await this.animate(this.calm ? 1 : ms, (k) => {
      this.target.x = x + (c - x) * ease(k);
      this.target.z = z + (r - z) * ease(k);
    });
  }
  look(r: number, c: number): void { this.target.set(c, 0, r); }
  /** Zoom so the whole map fits. */
  fit(): void {
    const n = this.size;
    this.ppu = Math.min(this.w / (n * 1.5), this.h / (n * 1.3));
    this.look((n - 1) / 2, (n - 1) / 2);
  }
  /** True when a tile is comfortably on screen. */
  onScreen(r: number, c: number): boolean {
    const p = this.project(c, 0.2, r);
    return p.x > 50 && p.x < this.w - 50 && p.y > 90 && p.y < this.h - this.inset - 90;
  }

  private aim(): void {
    const c = this.camera, hw = this.w / 2 / this.ppu, hh = this.h / 2 / this.ppu;
    const lift = this.attract ? 0 : 30 / this.ppu;
    c.left = -hw;
    c.right = hw;
    c.top = hh - lift;
    c.bottom = -hh - lift;
    c.position.copy(this.target).addScaledVector(DIR, 60);
    c.up.set(0, 1, 0);
    c.lookAt(this.target);
    c.updateProjectionMatrix();
    c.updateMatrixWorld();
  }
  project(x: number, y: number, z: number): { x: number; y: number } {
    const v = new THREE.Vector3(x, y, z).project(this.camera);
    return { x: ((v.x + 1) / 2) * this.w, y: ((1 - v.y) / 2) * this.h };
  }
  private ground2(px: number, py: number, y = LAND_Y): THREE.Vector3 {
    const o = new THREE.Vector3((px / this.w) * 2 - 1, 1 - (py / this.h) * 2, -1).unproject(this.camera);
    return o.addScaledVector(DIR, -(o.y - y) / DIR.y);
  }
  /** Which tile did the finger land on? Marked tiles win close calls, then tall units. */
  pick(px: number, py: number): { r: number; c: number } | null {
    const s = this.state;
    if (!s) return null;
    const near = (r: number, c: number, y: number) => {
      const p = this.project(c, y, r);
      return Math.hypot(p.x - px, (p.y - py) * 1.2);
    };
    const g = this.ground2(px, py);
    const hit = { r: Math.round(g.z), c: Math.round(g.x) };
    const marked = [...this.marks.hits.map((m) => ({ ...m, y: 0.45 })), ...this.marks.moves.map((m) => ({ ...m, y: 0.24 }))];
    if (marked.some((m) => m.r === hit.r && m.c === hit.c)) return hit;
    for (const m of marked) if (near(m.r, m.c, m.y) < this.ppu * 0.34) return { r: m.r, c: m.c };
    if (!unitAt(s, hit.r, hit.c)) {
      for (const u of Object.values(s.units)) {
        const p = this.pieces.get(u.id);
        if (p?.group.visible && near(p.z, p.x, this.height(p.y) + 0.34) < this.ppu * 0.26) return { r: u.r, c: u.c };
      }
    }
    return tileAt(s, hit.r, hit.c) ? hit : null;
  }

  /* --------------------------------------------------------------- frame */

  private tick(now: number): void {
    requestAnimationFrame((t) => this.tick(t));
    now = performance.now();
    const dt = Math.min(0.05, (now - this.last) / 1000);
    // Idle boards run at 30 frames a second to go easy on batteries.
    if (!this.anims.length && !this.bits.length && now - this.last < 30) return;
    this.last = now;
    const s = this.state;
    if (!s) return;

    for (const a of [...this.anims]) {
      const k = Math.min(1, (now - a.start) / a.ms);
      a.fn(k);
      if (k >= 1) { this.anims.splice(this.anims.indexOf(a), 1); a.done(); }
    }
    for (const b of [...this.bits]) {
      const age = (now - b.born) / 1000;
      b.v.y -= 7 * dt;
      b.mesh.position.addScaledVector(b.v, dt);
      b.mesh.rotation.x += dt * 8;
      b.mesh.scale.setScalar(Math.max(0.01, 1 - age / 0.8));
      if (age > 0.8) { this.scene.remove(b.mesh); this.bits.splice(this.bits.indexOf(b), 1); }
    }

    const swell = this.calm ? 0 : Math.sin(now / 1100) * 0.008;
    const n = this.size, top = this.level + swell;
    this.water.scale.set(n + 0.02, top - FLOOR, n + 0.02);
    this.water.position.set((n - 1) / 2, (top + FLOOR) / 2, (n - 1) / 2);

    for (const [id, p] of this.pieces) {
      const u = s.units[id];
      const ready = u && u.tribe === this.viewer && s.active === this.viewer && !u.moved && !this.attract;
      const float = p.y > 90 ? Math.sin(now / 700 + p.phase) * 0.018 : 0;
      p.group.position.set(p.x, this.height(p.y) + float, p.z);
      if (!this.calm) {
        const breathe = Math.sin(now / (ready ? 260 : 520) + p.phase) * (ready ? 0.03 : 0.012);
        const base = p.boat ? (u?.role === 'hero' ? 0.5 : 0.62) : 1;
        p.body.scale.set(base * (1 - breathe * 0.5), base * (1 + breathe), base * (1 - breathe * 0.5));
      }
    }

    if (this.attract && !this.calm) {
      const m = (n - 1) / 2;
      this.target.set(m + Math.cos(now / 9000) * n * 0.16, 0, m + Math.sin(now / 9000) * n * 0.16);
    }
    this.aim();

    const sel = this.marks.sel;
    this.selFrame.visible = !!sel;
    if (sel) {
      const t = tileAt(s, sel.r, sel.c)!;
      this.selFrame.position.set(sel.c, Math.max(this.baseY(t), top) + 0.025, sel.r);
    }
    while (this.hitFrames.length < this.marks.hits.length) {
      const f = new THREE.Mesh(frame('#ff4635'), this.basic);
      this.hitFrames.push(f);
      this.scene.add(f);
    }
    this.hitFrames.forEach((f, i) => {
      const m = this.marks.hits[i];
      f.visible = !!m;
      if (!m) return;
      f.position.set(m.c, Math.max(this.baseY(tileAt(s, m.r, m.c)!), top) + 0.03, m.r);
      f.scale.setScalar(0.95 + Math.sin(now / 160) * 0.04);
    });

    this.sky.intensity = s.weather === 'sun' ? 1.75 : s.weather === 'cloud' ? 1.95 : 1.8;
    this.sun.intensity = s.weather === 'sun' ? 2.5 : s.weather === 'cloud' ? 1.8 : 1.5;
    if (this.shadowDirty) { this.renderer.shadowMap.needsUpdate = true; this.shadowDirty = false; }
    this.renderer.render(this.scene, this.camera);
    this.drawOverlay(now);
  }

  private drawOverlay(now: number): void {
    const s = this.state!, x = this.ctx;
    x.clearRect(0, 0, this.w, this.h);
    if (s.weather === 'rain' && !this.calm) {
      x.strokeStyle = 'rgba(255,255,255,.28)';
      x.lineWidth = 1.2;
      x.beginPath();
      for (let i = 0; i < 70; i++) {
        const px = ((i * 97.3 + now * 0.09) % (this.w + 60)) - 30, py = (i * 61.7 + now * 0.75 * (0.8 + (i % 5) * 0.1)) % (this.h + 40);
        x.moveTo(px, py - 20);
        x.lineTo(px + 2.5, py - 6);
      }
      x.stroke();
    }
    if (this.attract) return;
    const font = (px: number, w = 800) => `${w} ${px}px "National Park", system-ui, sans-serif`;
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.lineJoin = 'round';
    const outlined = (text: string, px: number, py: number, fill: string, wide = 4) => {
      x.lineWidth = wide;
      x.strokeStyle = 'rgba(16,38,48,.85)';
      x.strokeText(text, px, py);
      x.fillStyle = fill;
      x.fillText(text, px, py);
    };
    const z = Math.max(0.72, Math.min(1.25, this.ppu / 62));
    const off = (p: { x: number; y: number }) => p.x < -90 || p.x > this.w + 90 || p.y < -60 || p.y > this.h + 60;

    /* where the selected unit can go */
    for (const m of this.marks.moves) {
      const t = tileAt(s, m.r, m.c)!;
      const p = this.project(m.c, Math.max(this.baseY(t), this.level) + 0.03, m.r);
      if (off(p)) continue;
      const rad = this.ppu * 0.15;
      x.beginPath();
      x.ellipse(p.x, p.y, rad, rad * 0.68, 0, 0, 7);
      x.fillStyle = m.risky ? '#ff9f1c' : '#2f9bff';
      x.fill();
      x.lineWidth = 2.5;
      x.strokeStyle = '#fff';
      x.stroke();
    }

    /* town plates */
    for (const c of Object.values(s.cities)) {
      if (!c.tribe || !this.visibleAt(c.r, c.c)) continue;
      const p = this.project(c.c + 0.5, LAND_Y, c.r + 0.5);
      if (off(p)) continue;
      const tone = TRIBES[c.tribe];
      x.font = font(12 * z);
      const label = c.name, inc = c.tribe === this.viewer ? ` ${cityIncome(s, c)}★` : '';
      const wName = x.measureText(label).width, wInc = inc ? x.measureText(inc).width : 0;
      const crown = c.capitalOf ? 13 * z : 0;
      const w = wName + wInc + crown + 14 * z, h = 18 * z, y = p.y + 1;
      x.fillStyle = tone.dark;
      x.beginPath();
      x.roundRect(p.x - w / 2, y, w, h, 5 * z);
      x.fill();
      x.fillStyle = '#fff';
      x.textAlign = 'left';
      let tx = p.x - w / 2 + 7 * z;
      if (crown) { crownPath(x, tx + 4.5 * z, y + h / 2, 4.6 * z); x.fillStyle = '#ffd23f'; x.fill(); tx += crown; x.fillStyle = '#fff'; }
      x.fillText(label, tx, y + h / 2 + 0.5);
      if (inc) { x.fillStyle = '#ffd23f'; x.fillText(inc, tx + wName, y + h / 2 + 0.5); }
      x.textAlign = 'center';
      // Growth: one segment per point needed for the next level.
      const need = popNeeded(c), gw = Math.max(w * 0.86, need * 8 * z), sw = gw / need;
      for (let i = 0; i < need; i++) {
        x.fillStyle = i < c.pop ? '#4fc3ff' : 'rgba(255,255,255,.92)';
        x.beginPath();
        x.roundRect(p.x - gw / 2 + i * sw + 0.8, y + h + 1.5, sw - 1.6, 6 * z, 2);
        x.fill();
        x.lineWidth = 1;
        x.strokeStyle = 'rgba(16,38,48,.55)';
        x.stroke();
      }
    }

    /* health */
    for (const u of Object.values(s.units)) {
      const p = this.pieces.get(u.id);
      if (!p?.group.visible || p.group.scale.x < 0.5) continue;
      const tall = u.role === 'hero' ? 1.05 : u.boat ? 0.5 : 0.68;
      const q = this.project(p.x, this.height(p.y) + tall, p.z);
      if (off(q)) continue;
      const bx = q.x - this.ppu * 0.3, by = q.y + 6 * z, rr = 9.5 * z;
      x.beginPath();
      x.moveTo(bx - rr, by - rr);
      x.lineTo(bx + rr, by - rr);
      x.lineTo(bx + rr, by + rr * 0.35);
      x.quadraticCurveTo(bx + rr * 0.8, by + rr * 1.05, bx, by + rr * 1.35);
      x.quadraticCurveTo(bx - rr * 0.8, by + rr * 1.05, bx - rr, by + rr * 0.35);
      x.closePath();
      x.fillStyle = TRIBES[u.tribe].color;
      x.fill();
      x.lineWidth = 2;
      x.strokeStyle = u.veteran ? '#ffd23f' : '#fff';
      x.stroke();
      x.font = font(12.5 * z);
      outlined(String(u.hp), bx, by, u.hp <= u.maxHp * 0.35 ? '#ffd9d2' : '#fff', 2.5);
    }

    /* what an attack would do */
    for (const m of this.marks.hits) {
      const p = this.project(m.c, 0.95, m.r);
      x.font = font(17 * z);
      outlined(m.label, p.x + this.ppu * 0.12, p.y - 6, m.kills ? '#ffd23f' : '#ff7a68', 5);
    }

    this.floats = this.floats.filter((f) => now - f.born < 1500);
    for (const f of this.floats) {
      const age = (now - f.born) / 1500;
      const p = this.project(f.x, f.y + age * 0.5, f.z);
      x.globalAlpha = age > 0.7 ? (1 - age) / 0.3 : 1;
      x.font = font(f.size);
      outlined(f.text, p.x, p.y, f.color, 5);
      x.globalAlpha = 1;
    }
  }

}

function crownPath(x: CanvasRenderingContext2D, cx: number, cy: number, r: number): void {
  x.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5, k = i % 2 ? r * 0.45 : r;
    x.lineTo(cx + Math.cos(a) * k, cy + Math.sin(a) * k);
  }
  x.closePath();
}

function frame(color: string): THREE.BufferGeometry {
  const g = new Geo();
  for (const k of [-1, 1]) g.box(1, 0.02, 0.05, 0, 0, k * 0.475, color).box(0.05, 0.02, 0.9, k * 0.475, 0, 0, color);
  return g.build();
}

function cloudModel(g: Geo): void {
  g.box(1, 0.36, 1, 0, 0, 0, '#eaf5f9');
  g.blob(0.36, 0.12, 0.31, -0.12, 0.35, -0.13, '#f6fcff').blob(0.25, 0.1, 0.23, 0.24, 0.35, 0.22, '#f6fcff');
}

/* ------------------------------------------------------ pictures for the UI */

let studio: { r: THREE.WebGLRenderer; s: THREE.Scene; c: THREE.OrthographicCamera; m: THREE.Mesh } | null = null;
const shots = new Map<string, string>();
const PX = 160;

/** Photograph a model. The interface uses these instead of separate icon art. */
export function portrait(key: string, make: (g: Geo) => void, fit?: number): string {
  const done = shots.get(key);
  if (done) return done;
  if (!studio) {
    const r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    r.setPixelRatio(1);
    r.setSize(PX, PX, false);
    const s = new THREE.Scene();
    const sun = new THREE.DirectionalLight('#fff3dc', 2.5);
    sun.position.set(-4, 8, 5);
    const m = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshLambertMaterial({ vertexColors: true }));
    s.add(sun, new THREE.HemisphereLight('#e8f6ff', '#9aa88a', 1.9), m);
    studio = { r, s, c: new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 50), m };
  }
  const g = new Geo();
  make(g);
  const geo = g.build();
  geo.computeBoundingSphere();
  const b = geo.boundingSphere!;
  const { r, s, c, m } = studio;
  m.geometry = geo;
  const k = fit ?? b.radius * 0.98;
  c.left = c.bottom = -k;
  c.right = c.top = k;
  c.position.copy(b.center).addScaledVector(new THREE.Vector3(0.75, 0.75, 1).normalize(), 12);
  c.lookAt(b.center);
  c.updateProjectionMatrix();
  r.render(s, c);
  const url = r.domElement.toDataURL();
  geo.dispose();
  shots.set(key, url);
  return url;
}

export function terrainShot(kind: Terrain | 'trail', biome: TribeId): string {
  const b = BIOME[biome];
  return portrait(`t:${kind}:${biome}`, (g) => {
    if (kind === 'deep' || kind === 'shallow') g.box(1, 0.3, 1, 0, 0, 0, kind === 'deep' ? '#1b7aa6' : '#4cc6cf').box(0.4, 0.02, 0.05, -0.1, 0.3, -0.1, '#e9fbff', 0, 0.6).box(0.3, 0.02, 0.05, 0.2, 0.3, 0.2, '#e9fbff', 0, 0.6);
    else if (kind === 'flat') g.box(1, 0.2, 1, 0, 0, 0, '#d6b27c').cyl(0.2, 0.2, 0.01, 0.2, 0.2, -0.1, '#79c9cf', 9).cyl(0.12, 0.12, 0.01, -0.25, 0.2, 0.2, '#79c9cf', 9);
    else {
      g.box(1, 0.1, 1, 0, 0.12, 0, kind === 'field' || kind === 'trail' ? b.field : b.wood).box(1, 0.12, 1, 0, 0, 0, '#d9b981');
      if (kind === 'trail') g.box(0.24, 0.02, 1.2, 0, 0.22, 0, '#c79a62', 0, 0.8);
      if (kind === 'mountain') g.at(0, 0.22, 0, (h) => M.mountain(h, 2, b.rock));
      if (kind === 'forest') g.at(0, 0.22, 0, (h) => { for (const [x, z, k] of [[-0.25, -0.2, 1.1], [0.2, -0.25, 1], [0.05, 0.15, 1.15], [-0.28, 0.25, 0.8], [0.32, 0.2, 0.8]]) M.spruce(h, x, z, k, b.tree); });
    }
  });
}
