import type { Building, Resource, RewardId, Role, TechId, Terrain, TribeId } from './types';

export interface TribeDef {
  id: TribeId;
  name: string;
  short: string;
  color: string;
  dark: string;
  hq: string;
  town: string;
  tech: TechId;
  trait: string;
  traitDesc: string;
  blurb: string;
  units: Record<Role, string>;
  boats: [string, string];
}

export const TRIBE_IDS: TribeId[] = ['family', 'wild', 'feds', 'tourists'];

export const TRIBES: Record<TribeId, TribeDef> = {
  family: {
    id: 'family', name: 'The Family', short: 'Family', color: '#f08a24', dark: '#a8520c',
    hq: 'Homestead Cove', town: 'cabin', tech: 'hunting',
    trait: 'Living off the land', traitDesc: 'Hunting, fishing and foraging cost 1 less, and spruce gives +50% defence from the start.',
    blurb: 'Hidden cabins, a good rifle, and no intention of leaving.',
    units: { grunt: 'Homesteader', scout: 'Camp Dog', guard: 'Door Holder', shooter: 'Rifle Hand', heavy: 'Axe Uncle', siege: 'Spud Cannon', hero: 'Big Grandpa' },
    boats: ['Skiff', 'Troller'],
  },
  wild: {
    id: 'wild', name: 'The Wild', short: 'Wild', color: '#37a34a', dark: '#17602a',
    hq: 'Edgecumbe Den', town: 'den', tech: 'foraging',
    trait: 'Strong swimmers', traitDesc: 'Swim the shallows and the flats at any tide, and heal as fast in the wilderness as at home.',
    blurb: 'Bears, wolves and ravens who were here first.',
    units: { grunt: 'Black Bear', scout: 'Wolf', guard: 'Porcupine', shooter: 'Raven', heavy: 'Brown Bear', siege: 'Mountain Goat', hero: 'Old Groaner' },
    boats: ['Sea Lion', 'Orca'],
  },
  feds: {
    id: 'feds', name: 'The Feds', short: 'Feds', color: '#d8383f', dark: '#8c1a22',
    hq: 'Federal Outpost', town: 'station', tech: 'scouting',
    trait: 'Fully funded', traitDesc: 'The capital earns one extra supply every turn.',
    blurb: 'Clipboards first, tactical vests second.',
    units: { grunt: 'Ranger', scout: 'Quad Patrol', guard: 'Marshal', shooter: 'Dart Rifle', heavy: 'Tactical Team', siege: 'Paperwork Launcher', hero: 'The Superintendent' },
    boats: ['Patrol Boat', 'Cutter'],
  },
  tourists: {
    id: 'tourists', name: 'The Tourists', short: 'Tourists', color: '#1f9be0', dark: '#0b5c91',
    hq: 'Cruise Landing', town: 'lodge', tech: 'fishing',
    trait: 'Sightseers', traitDesc: 'See farther, and earn a supply for every 12 tiles discovered.',
    blurb: 'Eleven hundred of them, and the ship leaves at five.',
    units: { grunt: 'Day Hiker', scout: 'Trail Runner', guard: 'Umbrella Guide', shooter: 'Photographer', heavy: 'Armed Guide', siege: 'Flare Crew', hero: 'Inflatable Moose' },
    boats: ['Kayak', 'Tour Boat'],
  },
};

export interface RoleDef {
  cost: number; hp: number; atk: number; def: number; move: number; range: number;
  /** May attack after moving. */
  dash: boolean;
  /** May move after attacking. */
  escape: boolean;
  /** Gets the city defence bonus. */
  fortify: boolean;
  tech: TechId | null;
  desc: string;
}

export const ROLES: Record<Role, RoleDef> = {
  grunt: { cost: 2, hp: 10, atk: 2, def: 2, move: 1, range: 1, dash: true, escape: false, fortify: true, tech: null, desc: 'Cheap all-rounder. Moves, then hits.' },
  scout: { cost: 3, hp: 10, atk: 2, def: 1, move: 2, range: 1, dash: true, escape: true, fortify: false, tech: 'scouting', desc: 'Fast. Can strike and run.' },
  guard: { cost: 3, hp: 15, atk: 1, def: 3, move: 1, range: 1, dash: false, escape: false, fortify: true, tech: 'stockades', desc: 'Holds a town. Hits softly.' },
  shooter: { cost: 3, hp: 10, atk: 2, def: 1, move: 1, range: 2, dash: true, escape: false, fortify: true, tech: 'marksmanship', desc: 'Hits from two tiles away.' },
  heavy: { cost: 5, hp: 15, atk: 3, def: 3, move: 1, range: 1, dash: true, escape: false, fortify: true, tech: 'firepower', desc: 'Strong in attack and defence.' },
  siege: { cost: 8, hp: 10, atk: 4, def: 0, move: 1, range: 3, dash: false, escape: false, fortify: false, tech: 'carpentry', desc: 'Three-tile range. Helpless up close.' },
  hero: { cost: 10, hp: 40, atk: 5, def: 4, move: 1, range: 1, dash: false, escape: false, fortify: false, tech: null, desc: 'One of a kind. Earned at level 5.' },
};
export const TRAINABLE: Role[] = ['grunt', 'scout', 'guard', 'shooter', 'heavy', 'siege'];

export const BOATS = [
  { atk: 1, def: 1, move: 2, range: 1, desc: 'Shallow water only. Step ashore to land.' },
  { atk: 2, def: 2, move: 3, range: 2, desc: 'Crosses the open Sound and shoots two tiles.' },
];

export interface TechDef {
  id: TechId; name: string; tier: 1 | 2 | 3; parent: TechId | null; desc: string; unlocks: string[];
}

export const TECHS: Record<TechId, TechDef> = {
  foraging: { id: 'foraging', name: 'Foraging', tier: 1, parent: null, desc: 'Pick berries.', unlocks: ['berries'] },
  gardening: { id: 'gardening', name: 'Gardening', tier: 2, parent: 'foraging', desc: 'Plant gardens on good soil.', unlocks: ['garden'] },
  preserving: { id: 'preserving', name: 'Preserving', tier: 3, parent: 'gardening', desc: 'Smokehouses grow with every garden and dock beside them.', unlocks: ['smokehouse'] },
  stockades: { id: 'stockades', name: 'Holding Ground', tier: 2, parent: 'foraging', desc: 'Train tough defenders.', unlocks: ['guard'] },
  hunting: { id: 'hunting', name: 'Hunting', tier: 1, parent: null, desc: 'Hunt deer in the spruce.', unlocks: ['deer'] },
  marksmanship: { id: 'marksmanship', name: 'Marksmanship', tier: 2, parent: 'hunting', desc: 'Train ranged units, and defend at +50% in spruce.', unlocks: ['shooter'] },
  forestry: { id: 'forestry', name: 'Forestry', tier: 2, parent: 'hunting', desc: 'Build lumber camps, or clear spruce for supplies.', unlocks: ['lumber'] },
  carpentry: { id: 'carpentry', name: 'Carpentry', tier: 3, parent: 'forestry', desc: 'Sawmills grow with every lumber camp beside them. Also builds siege units.', unlocks: ['sawmill', 'siege'] },
  fishing: { id: 'fishing', name: 'Fishing', tier: 1, parent: null, desc: 'Net salmon, and dig crab when the tide is out.', unlocks: ['salmon', 'crab'] },
  tidelore: { id: 'tidelore', name: 'Tide Lore', tier: 2, parent: 'fishing', desc: 'Cross the flats at any tide, and never be caught out on them.', unlocks: ['flat'] },
  seamanship: { id: 'seamanship', name: 'Seamanship', tier: 2, parent: 'fishing', desc: 'Build docks. Units that step onto one take to the water.', unlocks: ['dock', 'boat0'] },
  navigation: { id: 'navigation', name: 'Navigation', tier: 3, parent: 'seamanship', desc: 'Bigger, armed boats that cross the open Sound.', unlocks: ['boat1'] },
  climbing: { id: 'climbing', name: 'Climbing', tier: 1, parent: null, desc: 'Cross mountains, and defend at +50% on them.', unlocks: ['mountain'] },
  prospecting: { id: 'prospecting', name: 'Prospecting', tier: 2, parent: 'climbing', desc: 'Dig mines where there is gold ore.', unlocks: ['mine'] },
  firepower: { id: 'firepower', name: 'Heavy Hands', tier: 3, parent: 'prospecting', desc: 'Train your strongest regular unit.', unlocks: ['heavy'] },
  scouting: { id: 'scouting', name: 'Scouting', tier: 1, parent: null, desc: 'Train fast units that hit and run.', unlocks: ['scout'] },
  trails: { id: 'trails', name: 'Trails', tier: 2, parent: 'scouting', desc: 'Cut trails. Units move twice as far, and towns linked to your capital grow.', unlocks: ['trail'] },
  trade: { id: 'trade', name: 'Trade', tier: 3, parent: 'trails', desc: 'Every linked town earns 2 more supplies a turn.', unlocks: ['trade'] },
};
export const TECH_IDS = Object.keys(TECHS) as TechId[];
/** Rows of the tech screen, one per branch. */
export const TECH_ROOTS: TechId[] = ['foraging', 'hunting', 'fishing', 'climbing', 'scouting'];

export const TERRAIN_NAMES: Record<Terrain, [string, string]> = {
  deep: ['Open Sound', 'Only big boats go here.'],
  shallow: ['Shallows', 'Boats only, unless you can swim.'],
  flat: ['Tide flat', 'Dry at low tide, underwater at high.'],
  field: ['Muskeg', 'Open ground.'],
  forest: ['Sitka spruce', 'Entering ends a move.'],
  mountain: ['Mountain', 'Needs Climbing. Good view from the top.'],
};

export const RESOURCES: Record<Resource, { name: string; verb: string; tech: TechId; cost: number; pop: number; on: Terrain }> = {
  berries: { name: 'Berries', verb: 'Pick berries', tech: 'foraging', cost: 2, pop: 1, on: 'field' },
  soil: { name: 'Good soil', verb: 'Garden', tech: 'gardening', cost: 5, pop: 2, on: 'field' },
  deer: { name: 'Deer', verb: 'Hunt deer', tech: 'hunting', cost: 2, pop: 1, on: 'forest' },
  ore: { name: 'Gold ore', verb: 'Mine', tech: 'prospecting', cost: 5, pop: 2, on: 'mountain' },
  salmon: { name: 'Salmon', verb: 'Net salmon', tech: 'fishing', cost: 2, pop: 1, on: 'shallow' },
  crab: { name: 'Crab', verb: 'Dig crab', tech: 'fishing', cost: 2, pop: 1, on: 'flat' },
};

export const BUILDINGS: Record<Building, { name: string; tech: TechId; cost: number; pop: number; near?: Building[] }> = {
  garden: { name: 'Garden', tech: 'gardening', cost: 5, pop: 2 },
  lumber: { name: 'Lumber camp', tech: 'forestry', cost: 3, pop: 1 },
  mine: { name: 'Mine', tech: 'prospecting', cost: 5, pop: 2 },
  dock: { name: 'Dock', tech: 'seamanship', cost: 6, pop: 1 },
  sawmill: { name: 'Sawmill', tech: 'carpentry', cost: 5, pop: 0, near: ['lumber'] },
  smokehouse: { name: 'Smokehouse', tech: 'preserving', cost: 5, pop: 0, near: ['garden', 'dock'] },
};
export const TRAIL_COST = 2;

export const REWARDS: Record<RewardId, { name: string; desc: string }> = {
  woodshed: { name: 'Woodshed', desc: '+1 supply every turn' },
  lookout: { name: 'Lookout', desc: 'Reveals the land around you' },
  stockade: { name: 'Stockade', desc: 'Four times the defence in town' },
  supplies: { name: 'Supply drop', desc: '5 supplies right now' },
  barnraising: { name: 'Barn raising', desc: '3 growth right now' },
  claims: { name: 'Stake claims', desc: 'Borders grow by one tile' },
  landmark: { name: 'Landmark', desc: '+300 points' },
  hero: { name: 'Hero', desc: 'A giant joins you' },
};

export function rewardsFor(level: number): [RewardId, RewardId] {
  if (level === 2) return ['woodshed', 'lookout'];
  if (level === 3) return ['stockade', 'supplies'];
  if (level === 4) return ['barnraising', 'claims'];
  return ['landmark', 'hero'];
}

/** Real places around Sitka, Kruzof and Kupreanof. */
export const PLACE_NAMES = [
  'Kalinin Bay', 'Shoals Point', 'Iris Meadows', "Fred's Creek", 'Krestof', 'Cedar Cove', 'Duncan Canal',
  'Totem Bay', 'Mud Bay', 'Shelikof', 'Sealion Cove', 'Goddard', 'Salisbury', 'Nakwasina', 'Katlian Bay',
  'Port Krestof', 'Fish Bay', 'Point Amelia', 'Kamenoi', 'Rocky Pass', 'Hamilton Bay', 'Big John Bay',
  'Portage Bay', 'Petrof', 'Redoubt', 'Silver Bay', 'Halibut Point', 'Starrigavan', 'Neva Strait',
  'Whale Bay', 'Biorka', 'Olga Strait', 'Hayward', 'Gilmer Bay', 'Cuvacan Cove', 'Mount Edgecumbe',
];
