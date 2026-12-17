export type TribeId = 'wild' | 'family' | 'feds' | 'tourists';

export type GameMode = 'domination' | 'perfection';

export type MapPresetId =
  | 'kruzof_kupreanof'
  | 'proc_tiny'
  | 'proc_normal'
  | 'proc_large';

export type TerrainType =
  | 'deep_water'
  | 'shallow_water'
  | 'mudflat'
  | 'shore'
  | 'creek'
  | 'muskeg'
  | 'spruce'
  | 'ridge';

export type ResourceType = 'salmon' | 'timber' | 'berries' | 'vista';

export type TidePhase = 'low' | 'high';

export type WeatherId = 'rain' | 'mist' | 'sun' | 'gale';

export type MovementDomain = 'land' | 'water' | 'amphibious' | 'air';

export type TechId =
  | 'forestry'
  | 'tides'
  | 'skies'
  | 'firepower'
  | 'bushcraft'
  | 'navigation';

export interface TerrainDef {
  id: TerrainType;
  name: string;
  icon: string;
  defenseBonus: number; // e.g., 0.4 = +40% defense
  elevation: number;
  desc: string;
}

export interface UnitDef {
  id: string;
  tribe: TribeId;
  name: string;
  icon: string;
  cost: number;
  maxHp: number;
  attack: number;
  defense: number;
  move: number;
  range: number;
  vision: number;
  domain: MovementDomain;
  canCapture: boolean;
  requiresTech?: TechId;
  /** Bonus defense in spruce/muskeg */
  stealthInSpruce?: boolean;
  /** Extra damage against units standing in sites/cabins */
  antiStructure?: boolean;
  desc: string;
}

export interface TribeDef {
  id: TribeId;
  name: string;
  shortName: string;
  icon: string;
  color: string;
  accent: string;
  siteName: string;
  hqName: string;
  startingTech: TechId;
  starterUnitId: string;
  strengths: string;
  weaknesses: string;
  tagline: string;
}

export interface TechDef {
  id: TechId;
  name: string;
  icon: string;
  cost: number;
  desc: string;
}

export interface WeatherDef {
  id: WeatherId;
  name: string;
  icon: string;
  desc: string;
}

export interface MapPresetDef {
  id: MapPresetId;
  name: string;
  size: number;
  desc: string;
}

export interface Site {
  id: string;
  name: string;
  r: number;
  c: number;
  owner: TribeId | null;
  isCapital: boolean;
  originalOwner: TribeId | null;
  level: number;
  pop: number;
  popNeeded: number;
}

export interface Unit {
  id: string;
  defId: string;
  tribe: TribeId;
  r: number;
  c: number;
  hp: number;
  maxHp: number;
  moved: boolean;
  attacked: boolean;
  kills: number;
}

export interface Tile {
  r: number;
  c: number;
  island: 'kruzof' | 'kupreanof' | 'strait' | 'sound';
  terrain: TerrainType;
  resource: ResourceType | null;
  harvested: boolean;
  owner: TribeId | null;
  siteId: string | null;
}

export interface TribeState {
  id: TribeId;
  isHuman: boolean;
  alive: boolean;
  supplies: number;
  techs: TechId[];
  revealed: boolean[][];
  bonusScore: number;
  kills: number;
}

export interface FloatingText {
  id: string;
  r: number;
  c: number;
  text: string;
  color: string;
  createdAt: number;
}

export interface CombatPreview {
  attackerDamage: number;
  defenderDamage: number;
  defenderWillDie: boolean;
  attackerWillDie: boolean;
  defenseBonusPct: number;
}

export interface GameConfig {
  humanTribe: TribeId;
  mapPreset: MapPresetId;
  mode: GameMode;
}

export interface GameState {
  config: GameConfig;
  size: number;
  turn: number;
  maxTurns: number; // 30 for perfection, 0 for unlimited domination
  activeTribe: TribeId;
  tide: TidePhase;
  turnsUntilTideShift: number;
  weather: WeatherId;
  grid: Tile[][];
  sites: Record<string, Site>;
  units: Record<string, Unit>;
  tribes: Record<TribeId, TribeState>;
  selectedTile: { r: number; c: number } | null;
  winner: TribeId | null;
  winReason: string | null;
  log: string[];
  floatingTexts: FloatingText[];
  nextId: number;
}
