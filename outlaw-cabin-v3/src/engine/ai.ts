import { ROLES, TECHS, TECH_IDS, TRAINABLE } from './data';
import {
  around, attack, besieged, canCapture, canHeal, canLearn, canTrain, capture, citiesOf, defenseBonus, dist, garrison,
  has, heal, idx, learn, moveUnit, ownerOf, popNeeded, preview, random, reach, sees, stats, step, takeReward, targets,
  techCost, tileActions, tileAt, train, tribeOf, unitAt, unitsOf, work,
} from './rules';
import type { City, GameState, TechId, Tile, TribeId, Unit } from './types';

/**
 * Plays one tribe's turn, yielding after each visible action so the board can animate it.
 * It plays by the same rules as the human and only knows what its own tribe has seen.
 */
export function* aiTurn(s: GameState, id: TribeId): Generator<void> {
  if (!tribeOf(s, id).alive) return;
  rewards(s, id);

  for (const u of unitsOf(s, id)) {
    if (s.units[u.id] && canCapture(s, u)) {
      capture(s, u);
      yield;
      if (s.winner) return;
    }
  }

  const plan = makePlan(s, id);
  const order = unitsOf(s, id).sort((a, b) => rank(b) - rank(a));
  for (const u of order) {
    for (let i = 0; i < 3 && s.units[u.id] && !s.winner; i++) {
      if (!act(s, u, plan)) break;
      yield;
    }
    if (s.winner) return;
  }

  for (let i = 0; i < 24; i++) {
    if (!spend(s, id, plan)) break;
    rewards(s, id);
    yield;
  }
}

/** Soften targets from a distance before sending anyone in. */
const rank = (u: Unit) => (u.role === 'siege' ? 5 : u.role === 'shooter' ? 4 : u.role === 'scout' ? 3 : 2);

interface Goal { r: number; c: number; w: number; field: Float32Array; taken: number; kind: 'camp' | 'town' | 'cache' | 'fog' | 'hold'; }
interface Plan { goals: Goal[]; foes: Unit[]; threatened: Set<number>; }

function makePlan(s: GameState, id: TribeId): Plan {
  const me = tribeOf(s, id);
  const foes = Object.values(s.units).filter((u) => u.tribe !== id && me.seen[idx(s, u.r, u.c)]);
  const goals: Goal[] = [];
  const threatened = new Set<number>();
  const add = (r: number, c: number, w: number, kind: Goal['kind']) =>
    goals.push({ r, c, w, kind, taken: 0, field: distanceField(s, id, r, c) });

  for (const c of Object.values(s.cities)) {
    if (!me.seen[idx(s, c.r, c.c)]) continue;
    if (c.tribe === null) add(c.r, c.c, 120, 'camp');
    else if (c.tribe !== id) {
      const guarded = unitAt(s, c.r, c.c);
      const bold = Math.min(2.2, 1 + Math.max(0, s.turn - 8) * 0.05) * (s.config.difficulty === 'easy' ? 0.6 : 1);
      add(c.r, c.c, bold * (62 + (c.capitalOf ? 26 : 0) + c.level * 4) - (guarded ? guarded.hp * defenseBonus(s, guarded).mult * 0.4 : -30), 'town');
    } else {
      const near = foes.filter((f) => dist(f, c) <= 3);
      if (near.length) {
        threatened.add(c.id);
        add(c.r, c.c, 85 + near.length * 10 + (c.capitalOf ? 25 : 0), 'hold');
      }
    }
  }
  for (const t of s.tiles) if (t.cache && me.seen[idx(s, t.r, t.c)]) add(t.r, t.c, 70, 'cache');

  // A few edges of the known world, spread apart, while there is still something to find.
  const edge = s.tiles.filter((t) => me.seen[idx(s, t.r, t.c)] && step(s, id, false, t, 'low') !== 'no'
    && around(s, t.r, t.c).some((x) => !me.seen[idx(s, x.r, x.c)]));
  const picked: Tile[] = [];
  for (let i = 0; i < 5 && edge.length; i++) {
    const t = edge.splice(Math.floor(random(s) * edge.length), 1)[0];
    if (picked.some((p) => dist(p, t) < 4)) continue;
    picked.push(t);
    add(t.r, t.c, 38, 'fog');
  }
  return { goals, foes, threatened };
}

/** Walking distance to a goal, allowing for docks and for flats that are only dry half the time. */
function distanceField(s: GameState, id: TribeId, r: number, c: number): Float32Array {
  const n = s.size;
  const out = new Float32Array(n * n).fill(99);
  const sail = has(s, id, 'seamanship');
  const deep = has(s, id, 'navigation');
  const climb = has(s, id, 'climbing');
  const wade = id === 'wild' || has(s, id, 'tidelore');
  const cost = (t: Tile) => {
    switch (t.terrain) {
      case 'mountain': return climb ? 1.3 : t.r === r && t.c === c ? 1 : 99;
      case 'deep': return deep ? 0.6 : 99;
      case 'shallow': return id === 'wild' ? 1.2 : sail ? 1.4 : 99;
      case 'flat': return wade ? 1.1 : s.tide === 'low' ? 1.1 : 2;
      case 'forest': return t.trail ? 0.6 : 1.15;
      default: return t.trail ? 0.6 : 1;
    }
  };
  const open = [r * n + c];
  out[r * n + c] = 0;
  while (open.length) {
    const k = open.shift()!;
    const t = s.tiles[k];
    const next = out[k] + cost(t);
    if (next >= 99) continue;
    for (const x of around(s, t.r, t.c)) {
      const j = x.r * n + x.c;
      if (next + 0.01 < out[j]) { out[j] = next; open.push(j); }
    }
  }
  return out;
}

function pull(u: Unit, plan: Plan, k: number): number {
  let best = 0;
  for (const g of plan.goals) {
    if (g.kind === 'hold' && u.role === 'siege') continue;
    let w = g.w;
    if (g.kind === 'fog' && u.role === 'scout') w *= 1.7;
    if (g.kind === 'fog' && u.role === 'siege') w = 0;
    if (u.role === 'guard' && g.kind !== 'hold' && g.kind !== 'camp') w *= 0.5;
    if (g.taken && g.kind !== 'town') w *= 0.35;
    const v = w / (1 + g.field[k] * 0.55);
    if (v > best) best = v;
  }
  return best;
}

function act(s: GameState, u: Unit, plan: Plan): boolean {
  const st = stats(s, u);
  const here = idx(s, u.r, u.c);
  const spots: { k: number; r: number; c: number; stay: boolean }[] = [{ k: here, r: u.r, c: u.c, stay: true }];
  for (const [k, path] of reach(s, u)) {
    const [r, c] = path[path.length - 1];
    spots.push({ k, r, c, stay: false });
  }
  const foes = plan.foes.filter((f) => s.units[f.id]);
  const friends = Object.values(s.units).filter((f) => f.tribe === u.tribe && f !== u);
  const home = s.tiles[here].city !== null && s.cities[s.tiles[here].city!].tribe === u.tribe ? s.cities[s.tiles[here].city!] : null;

  let best: { v: number; spot: (typeof spots)[0]; hit: Unit | null } | null = null;
  for (const p of spots) {
    const t = s.tiles[p.k];
    let v = pull(u, plan, p.k);
    const town = t.city !== null ? s.cities[t.city] : null;
    if (town && town.tribe !== u.tribe) v += town.tribe ? 130 : 95;
    if (town && town.tribe === u.tribe) {
      if (plan.threatened.has(town.id)) v += 45 * (ROLES[u.role].fortify ? 1 : 0.4);
      else v -= 6; // keep the door clear for new recruits
    }
    if (t.cache) v += 60;
    if (t.terrain === 'flat' && s.tide === 'low' && s.tideLeft === 1 && u.tribe !== 'wild' && !has(s, u.tribe, 'tidelore')) v -= 160;

    // What could hit back at us here next turn?
    const ghost = { ...u, r: p.r, c: p.c };
    let danger = 0;
    for (const f of foes) {
      const fs = stats(s, f);
      if (dist(f, p) <= fs.move + fs.range) danger += preview(s, f, ghost).deal;
    }
    const fear = u.role === 'siege' || u.role === 'shooter' ? 2.2 : u.hp < u.maxHp * 0.5 ? 1.8 : 0.9;
    const backup = friends.filter((f) => dist(f, p) <= 2).length;
    v -= Math.min(danger, u.hp) * (fear / (1 + backup * 0.4)) * (danger >= u.hp ? 1.4 : 1);

    let hit: Unit | null = null;
    let gain = 0;
    const turnsBoat = !p.stay && u.boat !== willFloat(s, u, t);
    if (!u.attacked && !turnsBoat && (p.stay || st.dash)) {
      for (const f of foes) {
        if (dist(p, f) > st.range) continue;
        const pv = preview(s, ghost, f);
        const worth = ROLES[f.role].cost;
        let g = pv.deal * 3.2 + (pv.kills ? 22 + worth * 5 : 0) - pv.take * 2.6 - (pv.dies ? 45 : 0);
        const ft = tileAt(s, f.r, f.c)!;
        if (ft.city !== null && s.cities[ft.city].tribe === u.tribe) g += 40;
        else if (ft.city !== null) g += 14;
        if (g > gain) { gain = g; hit = f; }
      }
    }
    v += gain;
    if (p.stay && u.hp < u.maxHp * 0.6 && canHeal(u) && !hit) v += 26;
    if (!best || v > best.v + 0.001) best = { v, spot: p, hit };
  }
  if (!best) return false;

  // Never walk off a town that someone is about to take.
  if (home && plan.threatened.has(home.id) && !best.spot.stay && ROLES[u.role].fortify) {
    const block = foes.some((f) => dist(f, home) <= stats(s, f).move + 1);
    if (block) best = { v: 0, spot: spots[0], hit: targets(s, u).sort((a, b) => preview(s, u, b).deal - preview(s, u, a).deal)[0] ?? null };
  }

  if (!best.spot.stay) {
    if (!moveUnit(s, u, best.spot.r, best.spot.c)) return false;
    for (const g of plan.goals) if (dist(g, u) <= 1 || g.field[best.spot.k] < g.field[here] - 0.4) g.taken++;
    if (!best.hit || u.attacked) return !!best.hit;
  }
  if (best.hit && s.units[best.hit.id] && s.units[u.id] && targets(s, u).includes(best.hit)) return attack(s, u, best.hit);
  if (best.spot.stay && canHeal(u)) return heal(s, u);
  return false;
}

function willFloat(s: GameState, u: Unit, t: Tile): boolean {
  if (t.building === 'dock') return true;
  return u.boat && (t.terrain === 'deep' || t.terrain === 'shallow' || (t.terrain === 'flat' && s.tide === 'high'));
}

/* ----------------------------------------------------------------- economy */

function rewards(s: GameState, id: TribeId): void {
  for (const c of citiesOf(s, id)) {
    while (c.pending.length) {
      const lv = c.pending[0];
      const near = Object.values(s.units).some((u) => u.tribe !== id && sees(s, id, u.r, u.c) && dist(u, c) <= 4);
      takeReward(s, c, lv === 2 ? 'woodshed' : lv === 3 ? (near ? 'stockade' : 'supplies') : lv === 4 ? 'claims' : 'hero');
    }
  }
}

function spend(s: GameState, id: TribeId, plan: Plan): boolean {
  const me = tribeOf(s, id);
  const towns = citiesOf(s, id);
  const army = unitsOf(s, id).length;
  const lazy = s.config.difficulty === 'easy';
  let best: { v: number; cost: number; run: () => boolean } | null = null;
  const offer = (v: number, cost: number, run: () => boolean) => {
    if (lazy) v *= 0.6 + random(s) * 0.8;
    if (v > 0 && (!best || v > best.v)) best = { v, cost, run };
  };

  for (const t of s.tiles) {
    if (ownerOf(s, t) !== id) continue;
    const city = s.cities[t.owner!];
    for (const { act, chk } of tileActions(s, id, t)) {
      if (chk.tech || act === 'trail' || act === 'clear' || !chk.pop) continue;
      if (chk.why && chk.why !== 'Not enough supplies') continue;
      const done = city.pop + chk.pop >= popNeeded(city);
      offer((chk.pop / chk.cost) * 30 + (done ? 12 : 0) - city.level * 1.5, chk.cost, () => work(s, id, t, act));
    }
  }

  const want = Math.max(2, towns.length * 1.4 + (plan.foes.length ? 1.5 : 0)) * (1 + Math.min(1, s.turn / 40));
  for (const c of towns) {
    if (besieged(s, c) || unitAt(s, c.r, c.c) || garrison(s, c) > c.level) continue;
    const scared = plan.threatened.has(c.id);
    for (const role of TRAINABLE) {
      const chk = canTrain(s, c, role);
      if (chk.tech) continue;
      let v = 9 + (want - army) * 5 - chk.cost * 0.4;
      if (scared) v += role === 'guard' ? 26 : 20;
      if (role === 'guard' && !scared) v -= 8;
      if (role === 'scout' && s.turn < 8) v += 4;
      if (role === 'heavy') v += 5;
      if (role === 'shooter' && plan.foes.length) v += 3;
      if (role === 'siege') v += plan.goals.some((g) => g.kind === 'town') ? 4 : -9;
      if (chk.ok || me.stars < chk.cost) offer(v, chk.cost, () => !!train(s, c, role));
    }
  }

  for (const t of TECH_IDS) {
    if (canLearn(s, id, t)) offer(techValue(s, id, t, towns, plan), techCost(s, id, t), () => learn(s, id, t));
  }

  if (!best) return false;
  const b = best as { v: number; cost: number; run: () => boolean };
  if (me.stars < b.cost) return false; // save up for it
  return b.run();
}

function techValue(s: GameState, id: TribeId, t: TechId, towns: City[], plan: Plan): number {
  const land = s.tiles.filter((x) => ownerOf(s, x) === id && x.city === null);
  const count = (f: (x: Tile) => boolean) => land.filter(f).length;
  const known = s.tiles.filter((x) => tribeOf(s, id).seen[idx(s, x.r, x.c)]);
  const fight = plan.foes.length > 0 ? 1 : 0;
  let v = 0;
  switch (t) {
    case 'foraging': v = count((x) => x.resource === 'berries') * 4 + count((x) => x.resource === 'soil') * 2.5; break;
    case 'hunting': v = count((x) => x.resource === 'deer') * 4 + count((x) => x.terrain === 'forest') * 1.2; break;
    case 'fishing': v = count((x) => x.resource === 'salmon' || x.resource === 'crab') * 4; break;
    case 'gardening': v = count((x) => x.resource === 'soil') * 5.5; break;
    case 'forestry': v = count((x) => x.terrain === 'forest' && !x.building) * 2.6; break;
    case 'climbing': v = count((x) => x.resource === 'ore') * 4 + known.filter((x) => x.terrain === 'mountain').length * 0.5; break;
    case 'prospecting': v = count((x) => x.resource === 'ore') * 6; break;
    case 'carpentry': v = count((x) => x.building === 'lumber') * 3.5 + fight * 4; break;
    case 'preserving': v = count((x) => x.building === 'garden' || x.building === 'dock') * 3.5; break;
    case 'seamanship': v = count((x) => x.terrain === 'shallow') * 1.5 + (s.turn > 10 ? 6 : 0); break;
    case 'navigation': v = 5 + (s.turn > 14 ? 6 : 0); break;
    case 'tidelore': v = id === 'wild' ? 0 : known.filter((x) => x.terrain === 'flat').length * 0.6; break;
    case 'scouting': v = s.turn < 10 ? 11 : 5; break;
    case 'trails': v = towns.length * 2; break;
    case 'trade': v = towns.filter((c) => c.connected).length * 6; break;
    case 'stockades': v = plan.threatened.size * 10 + 4; break;
    case 'marksmanship': v = 7 + fight * 8; break;
    case 'firepower': v = 10 + fight * 10; break;
  }
  return v - techCost(s, id, t) * 0.55 - (TECHS[t].tier - 1);
}
