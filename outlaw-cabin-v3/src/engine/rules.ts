import {
  BOATS, BUILDINGS, RESOURCES, ROLES, TECHS, TRAIL_COST, TRIBES, rewardsFor,
} from './data';
import type {
  Building, City, GameEvent, GameState, RewardId, Role, TechId, Tile, Tribe, TribeId, Unit,
} from './types';

/* ------------------------------------------------------------------ events */

let buffer: GameEvent[] = [];
export function emit(e: GameEvent): void { buffer.push(e); }
export function drain(): GameEvent[] { const out = buffer; buffer = []; return out; }

/* ----------------------------------------------------------------- lookups */

export const idx = (s: GameState, r: number, c: number) => r * s.size + c;
export function tileAt(s: GameState, r: number, c: number): Tile | null {
  return r >= 0 && c >= 0 && r < s.size && c < s.size ? s.tiles[r * s.size + c] : null;
}
export function around(s: GameState, r: number, c: number, rad = 1): Tile[] {
  const out: Tile[] = [];
  for (let y = r - rad; y <= r + rad; y++) {
    for (let x = c - rad; x <= c + rad; x++) {
      if (y === r && x === c) continue;
      const t = tileAt(s, y, x);
      if (t) out.push(t);
    }
  }
  return out;
}
export const dist = (a: { r: number; c: number }, b: { r: number; c: number }) =>
  Math.max(Math.abs(a.r - b.r), Math.abs(a.c - b.c));
export function unitAt(s: GameState, r: number, c: number): Unit | null {
  for (const id in s.units) {
    const u = s.units[id];
    if (u.r === r && u.c === c) return u;
  }
  return null;
}
export const cityAt = (s: GameState, r: number, c: number): City | null => {
  const t = tileAt(s, r, c);
  return t && t.city !== null ? s.cities[t.city] : null;
};
export const tribeOf = (s: GameState, id: TribeId): Tribe => s.tribes[id]!;
export const has = (s: GameState, id: TribeId, tech: TechId) => tribeOf(s, id).techs.includes(tech);
export const citiesOf = (s: GameState, id: TribeId) => Object.values(s.cities).filter((x) => x.tribe === id);
export const unitsOf = (s: GameState, id: TribeId) => Object.values(s.units).filter((x) => x.tribe === id);
export const sees = (s: GameState, id: TribeId, r: number, c: number) => tribeOf(s, id).seen[idx(s, r, c)];
export function ownerOf(s: GameState, t: Tile): TribeId | null {
  return t.owner === null ? null : s.cities[t.owner].tribe;
}
export function random(s: GameState): number {
  s.rng = (s.rng + 0x6d2b79f5) | 0;
  let t = Math.imul(s.rng ^ (s.rng >>> 15), 1 | s.rng);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
export function unitName(u: Unit, s: GameState): string {
  const t = TRIBES[u.tribe];
  return u.boat ? t.boats[has(s, u.tribe, 'navigation') ? 1 : 0] : t.units[u.role];
}

/* -------------------------------------------------------------- unit stats */

export interface Stats { atk: number; def: number; move: number; range: number; dash: boolean; escape: boolean; }
export function stats(s: GameState, u: Unit): Stats {
  const d = ROLES[u.role];
  if (!u.boat) return d;
  return { ...BOATS[has(s, u.tribe, 'navigation') ? 1 : 0], dash: true, escape: false };
}

export function defenseBonus(s: GameState, u: Unit): { mult: number; why: string } {
  const t = tileAt(s, u.r, u.c)!;
  if (u.boat) return { mult: 1, why: '' };
  if (t.city !== null && s.cities[t.city].tribe === u.tribe && ROLES[u.role].fortify) {
    return s.cities[t.city].stockade ? { mult: 4, why: 'Stockade' } : { mult: 1.5, why: 'In town' };
  }
  if (t.terrain === 'forest' && (u.tribe === 'family' || has(s, u.tribe, 'marksmanship'))) return { mult: 1.5, why: 'Spruce cover' };
  if (t.terrain === 'mountain' && has(s, u.tribe, 'climbing')) return { mult: 1.5, why: 'High ground' };
  if (t.terrain === 'flat' && u.tribe !== 'wild' && !has(s, u.tribe, 'tidelore')) return { mult: 0.7, why: 'Caught in the open' };
  return { mult: 1, why: '' };
}

export function preview(s: GameState, a: Unit, d: Unit): { deal: number; take: number; kills: boolean; dies: boolean } {
  const as = stats(s, a), ds = stats(s, d);
  const af = as.atk * (a.hp / a.maxHp);
  const df = ds.def * (d.hp / d.maxHp) * defenseBonus(s, d).mult;
  const total = af + df || 1;
  const deal = Math.max(1, Math.round((af / total) * as.atk * 4.5));
  const kills = deal >= d.hp;
  const take = kills || dist(a, d) > ds.range || ds.def === 0 ? 0 : Math.round((df / total) * ds.def * 4.5);
  return { deal: Math.min(deal, d.hp), take: Math.min(take, a.hp), kills, dies: take >= a.hp };
}

/* ---------------------------------------------------------------- movement */

const LAND = new Set(['field', 'forest', 'mountain']);
export const isWaterNow = (s: GameState, t: Tile) =>
  t.terrain === 'deep' || t.terrain === 'shallow' || (t.terrain === 'flat' && s.tide === 'high');

/**
 * Whether a unit of `tribe` may step onto a tile, and whether doing so ends its move.
 * `boat` is the unit's state before the step.
 */
export function step(s: GameState, tribe: TribeId, boat: boolean, to: Tile, tide = s.tide): 'no' | 'go' | 'stop' {
  if (boat) {
    if (to.terrain === 'shallow') return 'go';
    if (to.terrain === 'deep') return has(s, tribe, 'navigation') ? 'go' : 'no';
    if (to.terrain === 'flat') return tide === 'high' ? 'go' : 'stop';
    if (to.terrain === 'mountain') return has(s, tribe, 'climbing') ? 'stop' : 'no';
    return 'stop';
  }
  switch (to.terrain) {
    case 'deep': return 'no';
    case 'shallow':
      if (to.building === 'dock' && ownerOf(s, to) === tribe) return 'stop';
      return tribe === 'wild' ? 'stop' : 'no';
    case 'flat':
      if (tide === 'low') return 'go';
      return tribe === 'wild' || has(s, tribe, 'tidelore') ? 'stop' : 'no';
    case 'forest': return to.trail ? 'go' : 'stop';
    case 'mountain': return has(s, tribe, 'climbing') ? 'stop' : 'no';
    default: return 'go';
  }
}

const enemyNear = (tribe: TribeId, t: Tile, foes: Unit[]) =>
  foes.some((f) => dist(f, t) === 1 && f.tribe !== tribe);

/** Every tile the unit can end a move on, with the route there. */
export function reach(s: GameState, u: Unit): Map<number, [number, number][]> {
  const out = new Map<number, [number, number][]>();
  const st = stats(s, u);
  if (u.moved && !(u.attacked && st.escape && !u.boat)) return out;
  if (u.attacked && !st.escape) return out;
  const me = tribeOf(s, u.tribe);
  const foes = Object.values(s.units).filter((x) => x.tribe !== u.tribe && me.seen[idx(s, x.r, x.c)]);
  const occupied = new Map<number, Unit>();
  for (const x of Object.values(s.units)) occupied.set(idx(s, x.r, x.c), x);
  const best = new Map<number, number>([[idx(s, u.r, u.c), 0]]);
  const open: { t: Tile; cost: number; path: [number, number][] }[] = [{ t: tileAt(s, u.r, u.c)!, cost: 0, path: [] }];
  while (open.length) {
    open.sort((a, b) => a.cost - b.cost);
    const cur = open.shift()!;
    if (cur.cost >= st.move) continue;
    for (const n of around(s, cur.t.r, cur.t.c)) {
      const k = idx(s, n.r, n.c);
      if (!me.seen[k]) continue;
      const other = occupied.get(k);
      if (other && other.tribe !== u.tribe) continue;
      const kind = step(s, u.tribe, u.boat, n);
      if (kind === 'no') continue;
      const onTrail = (t: Tile) => !u.boat && (t.trail || (t.city !== null && s.cities[t.city].tribe === u.tribe));
      let cost = cur.cost + (onTrail(cur.t) && onTrail(n) ? 0.5 : 1);
      if (kind === 'stop' || enemyNear(u.tribe, n, foes)) cost = Math.max(cost, st.move);
      if (cost > st.move && cur.cost + 0.5 > st.move) continue;
      if ((best.get(k) ?? Infinity) <= cost) continue;
      best.set(k, cost);
      const path = [...cur.path, [n.r, n.c] as [number, number]];
      if (!other) out.set(k, path);
      open.push({ t: n, cost, path });
    }
  }
  return out;
}

export function targets(s: GameState, u: Unit, from: { r: number; c: number } = u): Unit[] {
  if (u.attacked) return [];
  const st = stats(s, u);
  if (u.moved && !st.dash) return [];
  if (st.atk <= 0) return [];
  return Object.values(s.units).filter(
    (x) => x.tribe !== u.tribe && dist(from, x) <= st.range && sees(s, u.tribe, x.r, x.c),
  );
}

export function reveal(s: GameState, tribe: TribeId, r: number, c: number, rad: number): number {
  const me = tribeOf(s, tribe);
  let fresh = 0;
  for (let y = r - rad; y <= r + rad; y++) {
    for (let x = c - rad; x <= c + rad; x++) {
      if (!tileAt(s, y, x)) continue;
      const k = idx(s, y, x);
      if (me.seen[k]) continue;
      me.seen[k] = true;
      fresh++;
    }
  }
  const before = me.explored;
  me.explored += fresh;
  if (tribe === 'tourists' && s.turn > 0) {
    const earned = Math.floor(me.explored / 12) - Math.floor(before / 12);
    if (earned > 0) {
      me.stars += earned;
      emit({ t: 'float', r, c, text: `+${earned}★ sights`, tone: 'star' });
    }
  }
  return fresh;
}

function vision(u: Unit, t: Tile): number {
  return (t.terrain === 'mountain' ? 2 : 1) + (u.tribe === 'tourists' ? 1 : 0);
}

function land(s: GameState, u: Unit): void {
  const t = tileAt(s, u.r, u.c)!;
  if (u.boat) {
    if (LAND.has(t.terrain) || (t.terrain === 'flat' && s.tide === 'low')) u.boat = false;
  } else if (t.building === 'dock') u.boat = true;
  reveal(s, u.tribe, u.r, u.c, vision(u, t));
  if (t.cache) openCache(s, u, t);
}

export function moveUnit(s: GameState, u: Unit, r: number, c: number): boolean {
  const path = reach(s, u).get(idx(s, r, c));
  if (!path) return false;
  const wasBoat = u.boat;
  u.r = r;
  u.c = c;
  u.moved = true;
  emit({ t: 'move', unit: u.id, path });
  land(s, u);
  // Changing between boat and boots takes the rest of the turn.
  if (wasBoat !== u.boat) u.attacked = true;
  return true;
}

function openCache(s: GameState, u: Unit, t: Tile): void {
  t.cache = false;
  emit({ t: 'tile', r: t.r, c: t.c });
  const me = tribeOf(s, u.tribe);
  const cap = citiesOf(s, u.tribe).find((x) => x.capitalOf === u.tribe) ?? citiesOf(s, u.tribe)[0];
  const roll = random(s);
  const say = (text: string) => {
    emit({ t: 'float', r: t.r, c: t.c, text, tone: 'star' });
    if (me.human) emit({ t: 'news', text: `Your ${unitName(u, s)} opened a cache: ${text}`, tribe: u.tribe });
  };
  if (roll < 0.4 || !cap) {
    me.stars += 8;
    say('8★ of supplies');
  } else if (roll < 0.65) {
    const options = (Object.keys(TECHS) as TechId[]).filter((x) => canLearn(s, u.tribe, x));
    if (options.length) {
      const pick = options[Math.floor(random(s) * options.length)];
      me.techs.push(pick);
      say(`learned ${TECHS[pick].name}`);
    } else { me.stars += 8; say('8★ of supplies'); }
  } else if (roll < 0.85) {
    say(`3 settlers for ${cap.name}`);
    grow(cap, 3);
  } else {
    promote(u);
    say('veteran gear');
  }
}

/* ------------------------------------------------------------------ combat */

function promote(u: Unit): void {
  if (u.veteran) { u.hp = u.maxHp; return; }
  u.veteran = true;
  u.maxHp += 5;
  u.hp = u.maxHp;
  emit({ t: 'float', r: u.r, c: u.c, text: 'Veteran', tone: 'good' });
}

function kill(s: GameState, u: Unit): void {
  emit({ t: 'die', unit: u.id, r: u.r, c: u.c });
  tribeOf(s, u.tribe).lost++;
  delete s.units[u.id];
}

export function attack(s: GameState, a: Unit, d: Unit): boolean {
  if (!targets(s, a).includes(d)) return false;
  const p = preview(s, a, d);
  const ranged = dist(a, d) > 1 || stats(s, a).range > 1;
  a.attacked = true;
  a.moved = true;
  emit({ t: 'attack', unit: a.id, r: d.r, c: d.c, ranged });
  d.hp -= p.deal;
  emit({ t: 'hit', unit: d.id, dmg: p.deal, r: d.r, c: d.c });
  // Whoever gets shot at learns where it came from.
  reveal(s, d.tribe, a.r, a.c, 0);
  if (d.hp <= 0) {
    const { r, c } = d;
    kill(s, d);
    a.kills++;
    tribeOf(s, a.tribe).kills++;
    if (a.kills === 3) promote(a);
    const t = tileAt(s, r, c)!;
    if (!ranged && step(s, a.tribe, a.boat, t) !== 'no') {
      a.r = r;
      a.c = c;
      emit({ t: 'move', unit: a.id, path: [[r, c]] });
      land(s, a);
    }
  } else if (p.take > 0) {
    a.hp -= p.take;
    emit({ t: 'attack', unit: d.id, r: a.r, c: a.c, ranged: dist(a, d) > 1 });
    emit({ t: 'hit', unit: a.id, dmg: p.take, r: a.r, c: a.c });
    if (a.hp <= 0) {
      kill(s, a);
      d.kills++;
      tribeOf(s, d.tribe).kills++;
      if (d.kills === 3) promote(d);
    }
  }
  return true;
}

export const canHeal = (u: Unit) => !u.moved && !u.attacked && u.hp < u.maxHp;
export function heal(s: GameState, u: Unit): boolean {
  if (!canHeal(u)) return false;
  const amt = Math.min(u.maxHp - u.hp, u.tribe === 'wild' || ownerOf(s, tileAt(s, u.r, u.c)!) === u.tribe ? 4 : 2);
  u.hp += amt;
  u.moved = u.attacked = true;
  emit({ t: 'float', r: u.r, c: u.c, text: `+${amt}`, tone: 'good' });
  return true;
}

export function disband(s: GameState, u: Unit): void {
  tribeOf(s, u.tribe).stars += Math.floor(ROLES[u.role].cost / 2);
  emit({ t: 'die', unit: u.id, r: u.r, c: u.c });
  delete s.units[u.id];
}

/* ------------------------------------------------------------------ cities */

export function claim(s: GameState, city: City, rad: number): void {
  for (const t of [tileAt(s, city.r, city.c)!, ...around(s, city.r, city.c, rad)]) {
    if (t.owner === null) t.owner = city.id;
  }
  if (city.tribe) reveal(s, city.tribe, city.r, city.c, rad + 1);
}

/** Capturing takes a full turn: the unit has to start its turn standing there. */
export function canCapture(s: GameState, u: Unit): City | null {
  if (u.moved || u.attacked || u.boat) return null;
  const x = cityAt(s, u.r, u.c);
  return x && x.tribe !== u.tribe ? x : null;
}

export function capture(s: GameState, u: Unit): boolean {
  const city = canCapture(s, u);
  if (!city) return false;
  const from = city.tribe;
  city.tribe = u.tribe;
  city.pending = [];
  city.connected = false;
  u.moved = u.attacked = true;
  for (const x of Object.values(s.units)) if (x.home === city.id) x.home = null;
  u.home = city.id;
  claim(s, city, 1);
  emit({ t: 'capture', city: city.id, tribe: u.tribe, from });
  if (from) {
    emit({ t: 'news', text: `${TRIBES[u.tribe].name} took ${city.name} from ${TRIBES[from].name}`, tribe: u.tribe, loud: true });
    if (!citiesOf(s, from).length) eliminate(s, from);
  }
  link(s, u.tribe);
  checkVictory(s);
  return true;
}

function eliminate(s: GameState, id: TribeId): void {
  tribeOf(s, id).alive = false;
  for (const u of unitsOf(s, id)) {
    emit({ t: 'die', unit: u.id, r: u.r, c: u.c });
    delete s.units[u.id];
  }
  emit({ t: 'news', text: `${TRIBES[id].name} have left the Sound`, tribe: id, loud: true });
}

export const popNeeded = (c: City) => c.level + 1;
export const capacity = (c: City) => c.level + 1;
export const garrison = (s: GameState, c: City) => Object.values(s.units).filter((u) => u.home === c.id).length;
export function besieged(s: GameState, c: City): boolean {
  const u = unitAt(s, c.r, c.c);
  return !!u && u.tribe !== c.tribe;
}

export function grow(c: City, n: number): void {
  c.pop += n;
  while (c.pop >= popNeeded(c)) {
    c.pop -= popNeeded(c);
    c.level++;
    c.pending.push(c.level);
    emit({ t: 'levelup', city: c.id });
  }
}

export function takeReward(s: GameState, c: City, pick: RewardId): boolean {
  const level = c.pending[0];
  if (level === undefined || !rewardsFor(level).includes(pick) || !c.tribe) return false;
  c.pending.shift();
  const me = tribeOf(s, c.tribe);
  switch (pick) {
    case 'woodshed': c.woodshed = true; break;
    case 'lookout': reveal(s, c.tribe, c.r, c.c, 4); break;
    case 'stockade': c.stockade = true; break;
    case 'supplies':
      me.stars += 5;
      emit({ t: 'float', r: c.r, c: c.c, text: '+5★', tone: 'star' });
      break;
    case 'barnraising': grow(c, 3); break;
    case 'claims': claim(s, c, 2); break;
    case 'landmark': c.landmarks++; break;
    case 'hero': spawnHero(s, c); break;
  }
  emit({ t: 'tile', r: c.r, c: c.c });
  return true;
}

function spawnHero(s: GameState, c: City): void {
  const here = unitAt(s, c.r, c.c);
  if (here) {
    const spot = around(s, c.r, c.c).find((t) => !unitAt(s, t.r, t.c) && step(s, here.tribe, false, t) !== 'no' && t.building !== 'dock');
    if (!spot) { tribeOf(s, c.tribe!).stars += 10; return; }
    here.r = spot.r;
    here.c = spot.c;
    emit({ t: 'move', unit: here.id, path: [[spot.r, spot.c]] });
    land(s, here);
  }
  addUnit(s, c.tribe!, 'hero', c.r, c.c, c.id, true);
}

export function addUnit(s: GameState, tribe: TribeId, role: Role, r: number, c: number, home: number | null, spent: boolean): Unit {
  const hp = ROLES[role].hp;
  const u: Unit = {
    id: s.nextId++, role, tribe, home, r, c, hp, maxHp: hp,
    moved: spent, attacked: spent, kills: 0, veteran: false, boat: false,
  };
  s.units[u.id] = u;
  emit({ t: 'spawn', unit: u.id });
  reveal(s, tribe, r, c, vision(u, tileAt(s, r, c)!));
  return u;
}

export type Check = { ok: boolean; cost: number; why?: string; tech?: TechId; pop?: number };

export function canTrain(s: GameState, c: City, role: Role): Check {
  const d = ROLES[role];
  const me = tribeOf(s, c.tribe!);
  if (d.tech && !me.techs.includes(d.tech)) return { ok: false, cost: d.cost, why: `Needs ${TECHS[d.tech].name}`, tech: d.tech };
  if (unitAt(s, c.r, c.c)) return { ok: false, cost: d.cost, why: 'Town is occupied. Move that unit first.' };
  if (garrison(s, c) >= capacity(c)) return { ok: false, cost: d.cost, why: 'Town is supporting all the units it can. Grow it first.' };
  if (me.stars < d.cost) return { ok: false, cost: d.cost, why: 'Not enough supplies' };
  return { ok: true, cost: d.cost };
}
export function train(s: GameState, c: City, role: Role): Unit | null {
  const chk = canTrain(s, c, role);
  if (!chk.ok) return null;
  tribeOf(s, c.tribe!).stars -= chk.cost;
  return addUnit(s, c.tribe!, role, c.r, c.c, c.id, true);
}

/* ---------------------------------------------------------- working the land */

export type TileAction = 'harvest' | Building | 'trail' | 'clear';

/** Actions that make sense for this tile, including ones still locked behind a tech. */
export function tileActions(s: GameState, tribe: TribeId, t: Tile): { act: TileAction; chk: Check }[] {
  const out: { act: TileAction; chk: Check }[] = [];
  if (t.city !== null) return out;
  const mine = ownerOf(s, t) === tribe;
  const me = tribeOf(s, tribe);
  const foe = unitAt(s, t.r, t.c);
  const add = (act: TileAction, tech: TechId, cost: number, pop: number, extra?: string) => {
    let why: string | undefined;
    if (!me.techs.includes(tech)) why = `Needs ${TECHS[tech].name}`;
    else if (foe && foe.tribe !== tribe) why = 'A rival is standing here';
    else if (extra) why = extra;
    else if (me.stars < cost) why = 'Not enough supplies';
    out.push({ act, chk: { ok: !why, cost, why, pop, tech: me.techs.includes(tech) ? undefined : tech } });
  };
  if (mine && !t.building) {
    if (t.resource === 'soil') add('garden', 'gardening', 5, 2);
    else if (t.resource === 'ore') add('mine', 'prospecting', 5, 2);
    else if (t.resource) {
      const d = RESOURCES[t.resource];
      add('harvest', d.tech, d.cost - (tribe === 'family' ? 1 : 0), d.pop, t.resource === 'crab' && s.tide === 'high' ? 'Wait for low tide' : undefined);
    }
    if (t.terrain === 'forest') {
      add('lumber', 'forestry', BUILDINGS.lumber.cost, 1);
      if (has(s, tribe, 'forestry')) add('clear', 'forestry', 0, 0);
    }
    if (t.terrain === 'shallow') add('dock', 'seamanship', BUILDINGS.dock.cost, 1);
    if (t.terrain === 'field') {
      for (const b of ['sawmill', 'smokehouse'] as const) {
        const near = countNear(s, tribe, t, b);
        if (near > 0 && !s.tiles.some((x) => x.owner === t.owner && x.building === b)) {
          add(b, BUILDINGS[b].tech, BUILDINGS[b].cost, near);
        }
      }
    }
  }
  if (!t.trail && (t.terrain === 'field' || t.terrain === 'forest') && has(s, tribe, 'trails') && (mine || t.owner === null) && sees(s, tribe, t.r, t.c)) {
    add('trail', 'trails', TRAIL_COST, 0);
  }
  return out;
}

export function countNear(s: GameState, tribe: TribeId, t: Tile, b: Building): number {
  const near = BUILDINGS[b].near ?? [];
  return around(s, t.r, t.c).filter((x) => x.building && near.includes(x.building) && ownerOf(s, x) === tribe).length;
}

export function work(s: GameState, tribe: TribeId, t: Tile, act: TileAction): boolean {
  const found = tileActions(s, tribe, t).find((x) => x.act === act);
  if (!found?.chk.ok) return false;
  const me = tribeOf(s, tribe);
  me.stars -= found.chk.cost;
  const city = t.owner === null ? null : s.cities[t.owner];
  const pop = found.chk.pop ?? 0;
  if (act === 'harvest') t.resource = null;
  else if (act === 'trail') t.trail = true;
  else if (act === 'clear') {
    t.terrain = 'field';
    t.resource = null;
    me.stars += 2;
    emit({ t: 'float', r: t.r, c: t.c, text: '+2★', tone: 'star' });
  } else {
    t.building = act;
    t.resource = null;
  }
  emit({ t: 'tile', r: t.r, c: t.c });
  if (pop && city) {
    emit({ t: 'float', r: t.r, c: t.c, text: `+${pop} growth`, tone: 'good' });
    grow(city, pop);
  }
  if (act === 'lumber' || act === 'garden' || act === 'dock') {
    for (const x of around(s, t.r, t.c)) {
      if (!x.building || ownerOf(s, x) !== tribe || !BUILDINGS[x.building].near?.includes(act)) continue;
      emit({ t: 'float', r: x.r, c: x.c, text: '+1 growth', tone: 'good' });
      grow(s.cities[x.owner!], 1);
    }
  }
  if (act === 'trail') link(s, tribe);
  return true;
}

/** Works out which towns are joined to the capital by trail. A town grows the first time. */
function link(s: GameState, tribe: TribeId): void {
  const cap = citiesOf(s, tribe).find((x) => x.capitalOf === tribe);
  const joined = new Set<number>();
  if (cap) {
    const seen = new Set([idx(s, cap.r, cap.c)]);
    const open = [tileAt(s, cap.r, cap.c)!];
    while (open.length) {
      const t = open.pop()!;
      for (const n of around(s, t.r, t.c)) {
        const k = idx(s, n.r, n.c);
        const town = n.city !== null && s.cities[n.city].tribe === tribe;
        if (seen.has(k) || !(n.trail || town)) continue;
        const o = ownerOf(s, n);
        if (o && o !== tribe) continue;
        seen.add(k);
        if (town) joined.add(n.city!);
        open.push(n);
      }
    }
  }
  for (const c of citiesOf(s, tribe)) {
    if (c === cap) continue;
    if (joined.has(c.id) && !c.connected) {
      c.connected = true;
      emit({ t: 'float', r: c.r, c: c.c, text: 'Linked! +1 growth', tone: 'good' });
      grow(c, 1);
      grow(cap!, 1);
    }
  }
}

/* -------------------------------------------------------------------- tech */

export function techCost(s: GameState, tribe: TribeId, id: TechId): number {
  return TECHS[id].tier * Math.max(1, citiesOf(s, tribe).length) + 4;
}
export function canLearn(s: GameState, tribe: TribeId, id: TechId): boolean {
  const me = tribeOf(s, tribe);
  const p = TECHS[id].parent;
  return !me.techs.includes(id) && (!p || me.techs.includes(p));
}
export function learn(s: GameState, tribe: TribeId, id: TechId): boolean {
  const cost = techCost(s, tribe, id);
  const me = tribeOf(s, tribe);
  if (!canLearn(s, tribe, id) || me.stars < cost) return false;
  me.stars -= cost;
  me.techs.push(id);
  return true;
}

/* --------------------------------------------------------- economy and score */

export function cityIncome(s: GameState, c: City): number {
  if (!c.tribe || besieged(s, c)) return 0;
  return c.level + (c.woodshed ? 1 : 0) + (c.capitalOf === c.tribe ? 1 + (c.tribe === 'feds' ? 1 : 0) : 0)
    + (c.connected && has(s, c.tribe, 'trade') ? 2 : 0);
}
export const income = (s: GameState, tribe: TribeId) => citiesOf(s, tribe).reduce((n, c) => n + cityIncome(s, c), 0);

export function score(s: GameState, tribe: TribeId): number {
  const me = tribeOf(s, tribe);
  let n = me.explored * 5;
  for (const t of me.techs) n += TECHS[t].tier * 100;
  if (!me.alive) return n;
  for (const c of citiesOf(s, tribe)) n += 100 + (c.level - 1) * 50 + c.pop * 5 + c.landmarks * 300;
  for (const t of s.tiles) if (ownerOf(s, t) === tribe) n += 20;
  for (const u of unitsOf(s, tribe)) n += ROLES[u.role].cost * 5;
  return n;
}

/* ------------------------------------------------------------------- turns */

export const TIDE_LENGTH = 3;

export function beginTurn(s: GameState, tribe: TribeId): void {
  s.active = tribe;
  const me = tribeOf(s, tribe);
  const easy = !me.human && s.config.difficulty === 'easy';
  const hard = !me.human && s.config.difficulty === 'hard';
  // Everyone starts turn 1 with a fixed purse instead of income.
  if (s.turn > 1) {
    const got = income(s, tribe);
    me.stars += easy ? Math.ceil(got * 0.7) : hard ? got + 1 + Math.floor(got / 4) : got;
  }
  for (const u of unitsOf(s, tribe)) u.moved = u.attacked = false;
}

/** Called once everyone has played: turn counter, weather, tide. */
export function endRound(s: GameState): void {
  s.turn++;
  if (s.maxTurns && s.turn > s.maxTurns) {
    s.turn = s.maxTurns;
    const alive = s.order.filter((x) => tribeOf(s, x).alive);
    const best = alive.reduce((a, b) => (score(s, b) > score(s, a) ? b : a));
    finish(s, best, `Highest score after ${s.maxTurns} turns`);
    return;
  }
  if (s.turn % 4 === 0) {
    const roll = random(s);
    s.weather = roll < 0.45 ? 'rain' : roll < 0.7 ? 'cloud' : 'sun';
  }
  if (--s.tideLeft > 0) return;
  s.tideLeft = TIDE_LENGTH;
  s.tide = s.tide === 'low' ? 'high' : 'low';
  emit({ t: 'tide', tide: s.tide });
  for (const u of Object.values(s.units)) {
    const t = tileAt(s, u.r, u.c)!;
    if (t.terrain !== 'flat') continue;
    if (s.tide === 'low') { u.boat = false; continue; }
    if (u.boat || u.tribe === 'wild' || has(s, u.tribe, 'tidelore')) continue;
    u.hp -= 4;
    emit({ t: 'hit', unit: u.id, dmg: 4, r: u.r, c: u.c });
    const spot = [...around(s, u.r, u.c, 1), ...around(s, u.r, u.c, 2)].find(
      (x) => (x.terrain === 'field' || x.terrain === 'forest') && x.city === null && !unitAt(s, x.r, x.c),
    );
    if (u.hp <= 0 || !spot) { kill(s, u); continue; }
    u.r = spot.r;
    u.c = spot.c;
    emit({ t: 'move', unit: u.id, path: [[spot.r, spot.c]] });
    land(s, u);
  }
}

function finish(s: GameState, who: TribeId, reason: string): void {
  if (s.winner) return;
  s.winner = who;
  s.winReason = reason;
  emit({ t: 'over' });
}

export function checkVictory(s: GameState): void {
  if (s.winner) return;
  const alive = s.order.filter((x) => tribeOf(s, x).alive);
  if (alive.length === 1) return finish(s, alive[0], 'The last ones left on the Sound');
  const human = s.order.find((x) => tribeOf(s, x).human);
  if (human && !tribeOf(s, human).alive) {
    return finish(s, alive.reduce((a, b) => (score(s, b) > score(s, a) ? b : a)), 'Your last town has fallen');
  }
  if (s.config.mode === 'domination') {
    const caps = Object.values(s.cities).filter((c) => c.capitalOf);
    const first = caps[0].tribe;
    if (first && caps.every((c) => c.tribe === first)) finish(s, first, 'Holds every headquarters on the Sound');
  }
}

/** A unit that still has something useful it could do this turn. */
export function isReady(s: GameState, u: Unit): boolean {
  if (canCapture(s, u)) return true;
  if (targets(s, u).length) return true;
  return !u.moved && reach(s, u).size > 0;
}
