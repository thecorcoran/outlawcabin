export type TribeId = 'family' | 'wild' | 'feds' | 'tourists';
export type Terrain = 'deep' | 'shallow' | 'flat' | 'field' | 'forest' | 'mountain';
export type Resource = 'berries' | 'soil' | 'deer' | 'ore' | 'salmon' | 'crab';
export type Building = 'garden' | 'lumber' | 'mine' | 'dock' | 'sawmill' | 'smokehouse';
export type Role = 'grunt' | 'scout' | 'guard' | 'shooter' | 'heavy' | 'siege' | 'hero';
export type Mode = 'perfection' | 'domination';
export type MapKind = 'strait' | 'mainland';
export type Difficulty = 'easy' | 'normal' | 'hard';
export type Tide = 'low' | 'high';
export type TechId =
  | 'foraging' | 'gardening' | 'preserving' | 'stockades'
  | 'hunting' | 'marksmanship' | 'forestry' | 'carpentry'
  | 'fishing' | 'tidelore' | 'seamanship' | 'navigation'
  | 'climbing' | 'prospecting' | 'firepower'
  | 'scouting' | 'trails' | 'trade';
export type RewardId =
  | 'woodshed' | 'lookout' | 'stockade' | 'supplies' | 'barnraising' | 'claims' | 'landmark' | 'hero';

export interface Tile {
  r: number;
  c: number;
  terrain: Terrain;
  resource: Resource | null;
  building: Building | null;
  trail: boolean;
  /** Something washed up or stashed here; the first unit to arrive gets it. */
  cache: boolean;
  /** City whose borders contain this tile. */
  owner: number | null;
  /** City or unclaimed camp standing on this tile. */
  city: number | null;
  /** Which tribe's homeland this looks like. Cosmetic only. */
  biome: TribeId;
}

export interface City {
  id: number;
  name: string;
  r: number;
  c: number;
  tribe: TribeId | null;
  /** Set when this was someone's starting headquarters. */
  capitalOf: TribeId | null;
  level: number;
  pop: number;
  woodshed: boolean;
  stockade: boolean;
  landmarks: number;
  connected: boolean;
  /** Levels reached whose reward has not been chosen yet. */
  pending: number[];
}

export interface Unit {
  id: number;
  role: Role;
  tribe: TribeId;
  home: number | null;
  r: number;
  c: number;
  hp: number;
  maxHp: number;
  moved: boolean;
  attacked: boolean;
  kills: number;
  veteran: boolean;
  boat: boolean;
}

export interface Tribe {
  id: TribeId;
  human: boolean;
  alive: boolean;
  stars: number;
  techs: TechId[];
  seen: boolean[];
  explored: number;
  kills: number;
  lost: number;
}

export interface GameConfig {
  tribe: TribeId;
  rivals: number;
  size: number;
  map: MapKind;
  mode: Mode;
  difficulty: Difficulty;
  seed?: number;
}

export interface GameState {
  version: 3;
  config: GameConfig;
  rng: number;
  size: number;
  turn: number;
  maxTurns: number;
  order: TribeId[];
  active: TribeId;
  tide: Tide;
  tideLeft: number;
  weather: 'sun' | 'rain' | 'cloud';
  tiles: Tile[];
  cities: Record<number, City>;
  units: Record<number, Unit>;
  tribes: Partial<Record<TribeId, Tribe>>;
  winner: TribeId | null;
  winReason: string;
  nextId: number;
}

/** Everything the board needs in order to animate what the rules just did. */
export type GameEvent =
  | { t: 'move'; unit: number; path: [number, number][] }
  | { t: 'attack'; unit: number; r: number; c: number; ranged: boolean }
  | { t: 'hit'; unit: number; dmg: number; r: number; c: number }
  | { t: 'die'; unit: number; r: number; c: number }
  | { t: 'spawn'; unit: number }
  | { t: 'float'; r: number; c: number; text: string; tone: 'good' | 'bad' | 'star' }
  | { t: 'tile'; r: number; c: number }
  | { t: 'levelup'; city: number }
  | { t: 'capture'; city: number; tribe: TribeId; from: TribeId | null }
  | { t: 'news'; text: string; tribe: TribeId | null; loud?: boolean }
  | { t: 'tide'; tide: Tide }
  | { t: 'over' };
