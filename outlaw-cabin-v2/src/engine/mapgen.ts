import { MAP_PRESETS, TRIBE_ORDER, TRIBES, UNITS } from '../data/catalog';
import type {
  GameConfig,
  GameState,
  ResourceType,
  Site,
  TerrainType,
  Tile,
  TribeId,
  TribeState,
  Unit,
} from './types';

const COVE_NAMES = [
  'Kalinin Bay',
  'Shoals Point',
  'Iris Meadows',
  "Fred's Creek",
  'Krestof Narrows',
  'Cedar Cove',
  'Duncan Canal',
  'Totem Bay',
  'Bear Creek',
  'Otter Point',
  'Foggy Spit',
  'Spruce Point',
  'Salmon Bight',
  'Ash Ridge',
  'Tidepool Cove',
  'Stony Reach',
];

function seededRandom(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function makeEmptyRevealed(size: number): boolean[][] {
  return Array.from({ length: size }, () => Array(size).fill(false));
}

export function revealAround(
  state: GameState,
  tribe: TribeId,
  centerR: number,
  centerC: number,
  radius: number,
): void {
  const rev = state.tribes[tribe].revealed;
  for (let dr = -radius; dr <= radius; dr++) {
    for (let dc = -radius; dc <= radius; dc++) {
      const nr = centerR + dr;
      const nc = centerC + dc;
      if (nr >= 0 && nr < state.size && nc >= 0 && nc < state.size) {
        if (Math.max(Math.abs(dr), Math.abs(dc)) <= radius) {
          rev[nr][nc] = true;
        }
      }
    }
  }
}

export function claimTerritory(
  state: GameState,
  site: Site,
  owner: TribeId,
  radius = 1,
): void {
  for (let dr = -radius; dr <= radius; dr++) {
    for (let dc = -radius; dc <= radius; dc++) {
      const nr = site.r + dr;
      const nc = site.c + dc;
      if (nr >= 0 && nr < state.size && nc >= 0 && nc < state.size) {
        const tile = state.grid[nr][nc];
        if (!tile.owner || tile.siteId === site.id) {
          tile.owner = owner;
        }
      }
    }
  }
}

function createInitialUnit(
  state: GameState,
  tribe: TribeId,
  defId: string,
  r: number,
  c: number,
): Unit {
  const def = UNITS[defId];
  const id = `u_${state.nextId++}`;
  const unit: Unit = {
    id,
    defId,
    tribe,
    r,
    c,
    hp: def.maxHp,
    maxHp: def.maxHp,
    moved: false,
    attacked: false,
    kills: 0,
  };
  state.units[id] = unit;
  revealAround(state, tribe, r, c, def.vision);
  return unit;
}

export function createNewGame(config: GameConfig, seed?: number): GameState {
  const preset = MAP_PRESETS[config.mapPreset];
  const size = preset.size;
  const rng = seededRandom(
    seed ?? (config.mapPreset === 'kruzof_kupreanof' ? 90742 : Date.now() % 999999),
  );

  const grid: Tile[][] = [];
  const mid = Math.floor(size / 2);

  // Build Kruzof (west) and Kupreanof (east) separated by a Tidal Mud Flat strait!
  for (let r = 0; r < size; r++) {
    const row: Tile[] = [];
    // Slight organic meander to the strait
    const wave = Math.round(Math.sin((r / size) * Math.PI * 2) * 0.9);
    const straitCenter = mid + wave;

    for (let c = 0; c < size; c++) {
      let island: Tile['island'] = 'sound';
      let terrain: TerrainType = 'deep_water';
      let resource: ResourceType | null = null;

      const distFromEdge = Math.min(r, c, size - 1 - r, size - 1 - c);
      const distToStrait = c - straitCenter;

      if (distFromEdge === 0) {
        // Outer Sitka Sound deep water border
        island = 'sound';
        terrain = 'deep_water';
      } else if (Math.abs(distToStrait) <= 0) {
        // Core channel between Kruzof and Kupreanof
        island = 'strait';
        if (r >= 2 && r <= size - 3) {
          // Wide tidal mud flat crossing in the heart of the strait
          terrain = 'mudflat';
        } else {
          terrain = 'shallow_water';
        }
      } else if (Math.abs(distToStrait) === 1 && r >= 3 && r <= size - 4 && rng() < 0.55) {
        // Tidal mud flat shoals along the strait edge
        island = 'strait';
        terrain = 'mudflat';
      } else if (c < straitCenter) {
        // KRUZOF ISLAND (West)
        island = 'kruzof';
        const isCoast =
          r === 1 || r === size - 2 || c === 1 || Math.abs(distToStrait) === 1;
        if (isCoast) {
          terrain = rng() < 0.22 ? 'shallow_water' : 'shore';
        } else {
          // Mt. Edgecumbe volcanic ridge near western center of Kruzof
          const edgecumbeDist = Math.hypot(r - size * 0.48, c - size * 0.22);
          if (edgecumbeDist < size * 0.14) {
            terrain = 'ridge';
          } else if (rng() < 0.16) {
            terrain = 'creek';
          } else if (rng() < 0.24) {
            terrain = 'muskeg';
          } else {
            terrain = 'spruce';
          }
        }
      } else {
        // KUPREANOF ISLAND (East)
        island = 'kupreanof';
        const isCoast =
          r === 1 || r === size - 2 || c === size - 2 || Math.abs(distToStrait) === 1;
        if (isCoast) {
          terrain = rng() < 0.22 ? 'shallow_water' : 'shore';
        } else {
          const ridgeDist = Math.hypot(r - size * 0.55, c - size * 0.78);
          if (ridgeDist < size * 0.11) {
            terrain = 'ridge';
          } else if (rng() < 0.18) {
            terrain = 'creek';
          } else if (rng() < 0.26) {
            terrain = 'muskeg';
          } else {
            terrain = 'spruce';
          }
        }
      }

      // Populate natural Southeast Alaska resources
      if (terrain === 'creek' && rng() < 0.75) resource = 'salmon';
      else if (terrain === 'shallow_water' && rng() < 0.35) resource = 'salmon';
      else if (terrain === 'spruce' && rng() < 0.42) resource = 'timber';
      else if (terrain === 'muskeg' && rng() < 0.45) resource = 'berries';
      else if ((terrain === 'ridge' || terrain === 'shore') && rng() < 0.3) resource = 'vista';

      row.push({
        r,
        c,
        island,
        terrain,
        resource,
        harvested: false,
        owner: null,
        siteId: null,
      });
    }
    grid.push(row);
  }

  // Ensure a guaranteed continuous Low-Tide Mud Flat land bridge in the center rows
  const bridgeRow1 = Math.floor(size * 0.38);
  const bridgeRow2 = Math.floor(size * 0.62);
  for (const br of [bridgeRow1, bridgeRow2]) {
    const wave = Math.round(Math.sin((br / size) * Math.PI * 2) * 0.9);
    const sc = mid + wave;
    grid[br][sc].terrain = 'mudflat';
    grid[br][sc].island = 'strait';
    if (grid[br][sc - 1].terrain === 'shallow_water' || grid[br][sc - 1].terrain === 'deep_water') {
      grid[br][sc - 1].terrain = 'shore';
    }
    if (grid[br][sc + 1].terrain === 'shallow_water' || grid[br][sc + 1].terrain === 'deep_water') {
      grid[br][sc + 1].terrain = 'shore';
    }
  }

  const tribes = {} as Record<TribeId, TribeState>;
  for (const id of TRIBE_ORDER) {
    tribes[id] = {
      id,
      isHuman: id === config.humanTribe,
      alive: true,
      supplies: id === 'tourists' ? 10 : 7,
      techs: [TRIBES[id].startingTech],
      revealed: makeEmptyRevealed(size),
      bonusScore: 0,
      kills: 0,
    };
  }

  const state: GameState = {
    config,
    size,
    turn: 1,
    maxTurns: config.mode === 'perfection' ? 30 : 0,
    activeTribe: config.humanTribe,
    tide: 'low',
    turnsUntilTideShift: 2,
    weather: 'rain',
    grid,
    sites: {},
    units: {},
    tribes,
    selectedTile: null,
    winner: null,
    winReason: null,
    log: [
      'Low Tide exposes the mud flats between Kruzof and Kupreanof Islands.',
    ],
    floatingTexts: [],
    nextId: 1,
  };

  // Place the 4 Tribe Capitals (2 on Kruzof, 2 on Kupreanof)
  const capitalSpots: Record<TribeId, { r: number; c: number }> = {
    wild: { r: 2, c: 2 }, // NW Kruzof
    family: { r: size - 3, c: 2 }, // SW Kruzof
    feds: { r: 2, c: size - 3 }, // NE Kupreanof
    tourists: { r: size - 3, c: size - 3 }, // SE Kupreanof
  };

  for (const id of TRIBE_ORDER) {
    const pos = capitalSpots[id];
    const tile = state.grid[pos.r][pos.c];
    tile.terrain = id === 'tourists' ? 'shore' : 'spruce';
    tile.resource = null;

    const siteId = `site_${state.nextId++}`;
    const site: Site = {
      id: siteId,
      name: TRIBES[id].hqName,
      r: pos.r,
      c: pos.c,
      owner: id,
      isCapital: true,
      originalOwner: id,
      level: 1,
      pop: 0,
      popNeeded: 2,
    };
    state.sites[siteId] = site;
    tile.siteId = siteId;
    claimTerritory(state, site, id, 1);
    revealAround(state, id, pos.r, pos.c, 2);

    // Ensure at least one harvestable resource adjacent to each capital
    const adj = [
      [pos.r + 1, pos.c],
      [pos.r - 1, pos.c],
      [pos.r, pos.c + 1],
      [pos.r, pos.c - 1],
    ];
    for (const [ar, ac] of adj) {
      if (ar > 0 && ar < size - 1 && ac > 0 && ac < size - 1) {
        const at = state.grid[ar][ac];
        if (at.terrain !== 'deep_water' && at.terrain !== 'mudflat' && !at.siteId) {
          if (id === 'wild') {
            at.terrain = 'creek';
            at.resource = 'salmon';
          } else if (id === 'family') {
            at.terrain = 'spruce';
            at.resource = 'timber';
          } else if (id === 'tourists') {
            at.terrain = 'shore';
            at.resource = 'vista';
          } else {
            at.terrain = 'spruce';
            at.resource = 'timber';
          }
          break;
        }
      }
    }

    // Spawn starter unit at capital
    createInitialUnit(state, id, TRIBES[id].starterUnitId, pos.r, pos.c);
  }

  // Place Neutral Coves across Kruzof and Kupreanof
  const targetNeutralSites = Math.max(6, Math.floor((size * size) / 22));
  let nameIdx = 0;
  let attempts = 0;
  while (Object.keys(state.sites).length < 4 + targetNeutralSites && attempts < 400) {
    attempts++;
    const r = 1 + Math.floor(rng() * (size - 2));
    const c = 1 + Math.floor(rng() * (size - 2));
    const t = state.grid[r][c];
    if (
      t.terrain === 'deep_water' ||
      t.terrain === 'shallow_water' ||
      t.terrain === 'mudflat' ||
      t.terrain === 'ridge' ||
      t.siteId
    ) {
      continue;
    }
    // Keep minimum distance 3 from existing sites
    const tooClose = Object.values(state.sites).some(
      (s) => Math.max(Math.abs(s.r - r), Math.abs(s.c - c)) < 3,
    );
    if (tooClose) continue;

    const siteId = `site_${state.nextId++}`;
    const site: Site = {
      id: siteId,
      name: COVE_NAMES[nameIdx % COVE_NAMES.length],
      r,
      c,
      owner: null,
      isCapital: false,
      originalOwner: null,
      level: 1,
      pop: 0,
      popNeeded: 2,
    };
    nameIdx++;
    state.sites[siteId] = site;
    t.siteId = siteId;
    t.resource = null;
  }

  // Center initial selection on human capital
  const humanCap = Object.values(state.sites).find(
    (s) => s.owner === config.humanTribe && s.isCapital,
  );
  if (humanCap) {
    state.selectedTile = { r: humanCap.r, c: humanCap.c };
  }

  return state;
}
