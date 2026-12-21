import { PLACE_NAMES, TRIBES, TRIBE_IDS } from './data';
import { addUnit, around, claim, dist, drain, random, reveal, tileAt } from './rules';
import type { City, GameConfig, GameState, Resource, Terrain, Tile, Tribe, TribeId } from './types';

export function newGame(config: GameConfig): GameState {
  const base = config.seed ?? Math.floor(Math.random() * 1e9);
  for (let i = 0; ; i++) {
    const s = attempt(config, base + i * 7919);
    if (s || i > 200) {
      if (!s) throw new Error('Could not lay out a map');
      drain();
      return s;
    }
  }
}

function attempt(config: GameConfig, seed: number): GameState | null {
  const n = config.size;
  const rivals = TRIBE_IDS.filter((x) => x !== config.tribe);
  const s: GameState = {
    version: 3, config: { ...config, seed }, rng: seed | 0, size: n, turn: 0,
    maxTurns: config.mode === 'perfection' ? 30 : 0,
    order: [], active: config.tribe, tide: 'low', tideLeft: 3, weather: 'sun',
    tiles: [], cities: {}, units: {}, tribes: {}, winner: null, winReason: '', nextId: 1,
  };
  const rnd = () => random(s);
  for (let i = rivals.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [rivals[i], rivals[j]] = [rivals[j], rivals[i]];
  }
  s.order = [config.tribe, ...rivals.slice(0, config.rivals)];

  /* ---- land and sea: smooth noise, shaped into two islands or one ---- */
  const cells = Math.ceil(n / 3) + 2;
  const lattice = Array.from({ length: cells * cells }, rnd);
  const noise = (r: number, c: number) => {
    const y = r / 3, x = c / 3, y0 = Math.floor(y), x0 = Math.floor(x);
    const f = (v: number) => v * v * (3 - 2 * v);
    const a = (yy: number, xx: number) => lattice[yy * cells + xx];
    const ty = f(y - y0), tx = f(x - x0);
    return (a(y0, x0) * (1 - tx) + a(y0, x0 + 1) * tx) * (1 - ty) + (a(y0 + 1, x0) * (1 - tx) + a(y0 + 1, x0 + 1) * tx) * ty;
  };
  const phase = rnd() * 6.28;
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      const edge = Math.min(r, c, n - 1 - r, n - 1 - c);
      let h = noise(r, c) * 0.55 + rnd() * 0.12 + Math.min(edge, 2) * 0.2;
      let terrain: Terrain;
      if (config.map === 'strait') {
        const mid = (n - 1) / 2 + Math.sin((r / n) * 6.28 + phase) * n * 0.09;
        const off = Math.abs(c - mid);
        if (off < 1.05) h = -1;
        else if (off < 1.9) h -= 0.12;
      } else if (noise(c, r) < 0.2) h -= 0.35;
      if (h < 0) terrain = rnd() < 0.8 && edge > 0 ? 'flat' : 'shallow';
      else if (h < 0.3) terrain = edge === 0 && rnd() < 0.75 ? 'deep' : 'shallow';
      else if (h < 0.38) terrain = rnd() < 0.5 ? 'flat' : 'shallow';
      else {
        const roll = rnd();
        terrain = roll < 0.48 ? 'field' : roll < 0.83 ? 'forest' : 'mountain';
      }
      s.tiles.push({ r, c, terrain, resource: null, building: null, trail: false, cache: false, owner: null, city: null, biome: 'family' });
    }
  }
  const isLand = (t: Tile) => t.terrain === 'field' || t.terrain === 'forest' || t.terrain === 'mountain';
  // Open sea with no land near it reads as deep water.
  for (const t of s.tiles) if (t.terrain === 'shallow' && !around(s, t.r, t.c).some(isLand)) t.terrain = 'deep';

  /* ---- headquarters, spread as far apart as the land allows ---- */
  const m = n <= 11 ? 2 : 3;
  const corners = [[m, m], [n - 1 - m, n - 1 - m], [n - 1 - m, m], [m, n - 1 - m]];
  const turn = Math.floor(rnd() * 4);
  const flip = (p: number[]) => {
    let [r, c] = p;
    if (turn & 1) r = n - 1 - r;
    if (turn & 2) c = n - 1 - c;
    return [r, c];
  };
  const names = [...PLACE_NAMES];
  const addCity = (t: Tile, tribe: TribeId | null) => {
    t.terrain = 'field';
    t.resource = null;
    const c: City = {
      id: s.nextId++, r: t.r, c: t.c, tribe, capitalOf: tribe,
      name: tribe ? TRIBES[tribe].hq : names.splice(Math.floor(rnd() * names.length), 1)[0] ?? 'Unnamed Cove',
      level: 1, pop: 0, woodshed: false, stockade: false, landmarks: 0, connected: false, pending: [],
    };
    s.cities[c.id] = c;
    t.city = c.id;
    return c;
  };
  const caps: City[] = [];
  for (let i = 0; i < s.order.length; i++) {
    const [cr, cc] = flip(corners[i]);
    const spots = [tileAt(s, cr, cc)!, ...around(s, cr, cc, 1)].filter((t) => Math.min(t.r, t.c, n - 1 - t.r, n - 1 - t.c) >= 1);
    const best = spots
      .map((t) => ({ t, v: around(s, t.r, t.c).filter(isLand).length + rnd() }))
      .filter((x) => x.v >= 5)
      .sort((a, b) => b.v - a.v)[0];
    if (!best) return null;
    caps.push(addCity(best.t, s.order[i]));
  }
  for (const t of s.tiles) t.biome = caps.reduce((a, b) => (Math.hypot(b.r - t.r, b.c - t.c) < Math.hypot(a.r - t.r, a.c - t.c) ? b : a)).tribe!;

  /* ---- unclaimed camps wherever three tiles of elbow room remain ---- */
  const spots = s.tiles.filter((t) => isLand(t) && Math.min(t.r, t.c, n - 1 - t.r, n - 1 - t.c) >= 1);
  for (let i = spots.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [spots[i], spots[j]] = [spots[j], spots[i]];
  }
  for (const t of spots) {
    if (Object.values(s.cities).every((c) => dist(c, t) >= 3)) addCity(t, null);
  }
  if (Object.keys(s.cities).length < s.order.length * 2.5) return null;

  /* ---- something to live on near every town ---- */
  for (const t of s.tiles) {
    if (t.city !== null) continue;
    const d = Math.min(...Object.values(s.cities).map((c) => dist(c, t)));
    if (d > 2) continue;
    const k = d === 1 ? 1 : 0.4;
    const roll = rnd();
    let res: Resource | null = null;
    if (t.terrain === 'field') res = roll < 0.34 * k ? 'berries' : roll < 0.68 * k ? 'soil' : null;
    else if (t.terrain === 'forest') res = roll < 0.45 * k ? 'deer' : null;
    else if (t.terrain === 'mountain') res = roll < 0.6 * k ? 'ore' : null;
    else if (t.terrain === 'shallow') res = roll < 0.5 * k ? 'salmon' : null;
    else if (t.terrain === 'flat') res = roll < 0.55 * k ? 'crab' : null;
    t.resource = res;
  }
  // Each tribe can use what it already knows on turn 1.
  const starter: Record<TribeId, [Resource, Terrain]> = {
    family: ['deer', 'forest'], wild: ['berries', 'field'], feds: ['berries', 'field'], tourists: ['salmon', 'shallow'],
  };
  for (const cap of caps) {
    const [res, ter] = starter[cap.tribe!];
    const ring = around(s, cap.r, cap.c).filter((t) => t.city === null);
    let have = ring.filter((t) => t.resource === res).length;
    for (const t of ring.sort((a, b) => Number(b.terrain === ter) - Number(a.terrain === ter) || rnd() - 0.5)) {
      if (have >= 2) break;
      if (t.resource === res) continue;
      t.terrain = ter;
      t.resource = res;
      have++;
    }
  }

  /* ---- caches: old camps inland, wrecks out on the flats ---- */
  let left = Math.round((n * n) / 32);
  const wild = s.tiles.filter((t) => t.city === null && !t.resource && t.terrain !== 'deep' && t.terrain !== 'shallow')
    .map((t) => ({ t, k: rnd() + (t.terrain === 'flat' ? 0.25 : 0) })).sort((a, b) => b.k - a.k);
  for (const { t } of wild) {
    if (!left) break;
    if (Object.values(s.cities).some((c) => dist(c, t) < 2) || around(s, t.r, t.c, 2).some((x) => x.cache)) continue;
    t.cache = true;
    left--;
  }

  /* ---- everyone has to be reachable on foot at low tide, without climbing ---- */
  const seen = new Set<Tile>([tileAt(s, caps[0].r, caps[0].c)!]);
  const open = [...seen];
  while (open.length) {
    const t = open.pop()!;
    for (const x of around(s, t.r, t.c)) {
      if (seen.has(x) || !(x.terrain === 'field' || x.terrain === 'forest' || x.terrain === 'flat')) continue;
      seen.add(x);
      open.push(x);
    }
  }
  if (caps.some((c) => !seen.has(tileAt(s, c.r, c.c)!))) return null;
  for (const cap of caps) {
    if (!Object.values(s.cities).some((c) => !c.tribe && dist(c, cap) <= 5 && seen.has(tileAt(s, c.r, c.c)!))) return null;
  }

  /* ---- people ---- */
  for (const cap of caps) {
    const id = cap.tribe!;
    const me: Tribe = {
      id, human: id === config.tribe, alive: true, stars: id === 'wild' ? 7 : 5, techs: [TRIBES[id].tech],
      seen: Array(n * n).fill(false), explored: 0, kills: 0, lost: 0,
    };
    s.tribes[id] = me;
    claim(s, cap, 1);
    reveal(s, id, cap.r, cap.c, 2);
    addUnit(s, id, id === 'feds' ? 'scout' : 'grunt', cap.r, cap.c, cap.id, false);
  }
  s.turn = 1;
  return s;
}
