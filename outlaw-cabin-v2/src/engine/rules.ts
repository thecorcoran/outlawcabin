import { TECHS, TERRAINS, TRIBE_ORDER, TRIBES, UNITS } from '../data/catalog';
import { claimTerritory, revealAround } from './mapgen';
import type {
  CombatPreview,
  GameState,
  ResourceType,
  Site,
  TechId,
  Tile,
  TribeId,
  Unit,
  WeatherId,
} from './types';

export function inBounds(state: GameState, r: number, c: number): boolean {
  return r >= 0 && r < state.size && c >= 0 && c < state.size;
}

export function getUnitAt(state: GameState, r: number, c: number): Unit | null {
  for (const u of Object.values(state.units)) {
    if (u.r === r && u.c === c) return u;
  }
  return null;
}

export function getSiteAt(state: GameState, r: number, c: number): Site | null {
  const tile = state.grid[r]?.[c];
  if (!tile || !tile.siteId) return null;
  return state.sites[tile.siteId] ?? null;
}

export function chebyshev(r1: number, c1: number, r2: number, c2: number): number {
  return Math.max(Math.abs(r1 - r2), Math.abs(c1 - c2));
}

export function pushFloatText(
  state: GameState,
  r: number,
  c: number,
  text: string,
  color = '#fde68a',
): void {
  state.floatingTexts.push({
    id: `ft_${state.nextId++}`,
    r,
    c,
    text,
    color,
    createdAt: Date.now(),
  });
  if (state.floatingTexts.length > 30) {
    state.floatingTexts.shift();
  }
}

export function canEnterTile(state: GameState, unit: Unit, tile: Tile): boolean {
  const def = UNITS[unit.defId];
  const tribe = state.tribes[unit.tribe];

  if (def.domain === 'air') return true;

  if (tile.terrain === 'mudflat') {
    if (state.tide === 'low') {
      // Exposed mud flat: land & amphibious can cross; boats/salmon cannot
      return def.domain === 'land' || def.domain === 'amphibious';
    }
    // High tide: flooded channel! Water & amphibious can cross; land units cannot
    return def.domain === 'water' || def.domain === 'amphibious';
  }

  if (tile.terrain === 'deep_water') {
    if (def.domain === 'water') {
      return tribe.techs.includes('navigation') || unit.tribe === 'wild';
    }
    return false;
  }

  if (tile.terrain === 'shallow_water') {
    return def.domain === 'water' || def.domain === 'amphibious';
  }

  if (tile.terrain === 'creek') {
    if (def.domain === 'water') return unit.tribe === 'wild';
    return true;
  }

  if (tile.terrain === 'ridge') {
    if (def.domain === 'water') return false;
    return tribe.techs.includes('forestry') || unit.tribe === 'wild';
  }

  // shore, muskeg, spruce
  return def.domain === 'land' || def.domain === 'amphibious';
}

export function getEffectiveMove(state: GameState, unit: Unit): number {
  const def = UNITS[unit.defId];
  let move = def.move;
  if (state.weather === 'gale' && (def.domain === 'water' || def.domain === 'air')) {
    move = Math.max(1, move - 1);
  }
  return move;
}

export function getReachableTiles(state: GameState, unit: Unit): { r: number; c: number }[] {
  if (unit.moved) return [];
  const maxMove = getEffectiveMove(state, unit);
  const visited = new Map<string, number>();
  const results: { r: number; c: number }[] = [];
  const queue: { r: number; c: number; dist: number }[] = [{ r: unit.r, c: unit.c, dist: 0 }];
  visited.set(`${unit.r},${unit.c}`, 0);

  while (queue.length > 0) {
    const cur = queue.shift()!;
    if (cur.dist >= maxMove) continue;

    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        if (dr === 0 && dc === 0) continue;
        const nr = cur.r + dr;
        const nc = cur.c + dc;
        if (!inBounds(state, nr, nc)) continue;
        const tile = state.grid[nr][nc];
        if (!canEnterTile(state, unit, tile)) continue;

        const occupant = getUnitAt(state, nr, nc);
        if (occupant) continue; // Cannot move onto occupied tile

        // Muskeg & ridges stop further movement for non-air/non-wild units
        const stepCost =
          (tile.terrain === 'muskeg' || tile.terrain === 'ridge') &&
          UNITS[unit.defId].domain === 'land' &&
          unit.tribe !== 'wild'
            ? maxMove
            : 1;
        const nextDist = cur.dist + stepCost;
        const key = `${nr},${nc}`;
        const prev = visited.get(key);
        if (prev === undefined || nextDist < prev) {
          visited.set(key, nextDist);
          results.push({ r: nr, c: nc });
          if (nextDist < maxMove) {
            queue.push({ r: nr, c: nc, dist: nextDist });
          }
        }
      }
    }
  }
  return results;
}

export function getAttackableEnemies(state: GameState, unit: Unit): Unit[] {
  if (unit.attacked) return [];
  const def = UNITS[unit.defId];
  const targets: Unit[] = [];
  for (const other of Object.values(state.units)) {
    if (other.tribe === unit.tribe) continue;
    const dist = chebyshev(unit.r, unit.c, other.r, other.c);
    if (dist <= def.range) {
      // Must be visible to attacker's tribe
      if (state.tribes[unit.tribe].revealed[other.r][other.c]) {
        targets.push(other);
      }
    }
  }
  return targets;
}

export function previewCombat(
  state: GameState,
  attacker: Unit,
  defender: Unit,
): CombatPreview {
  const aDef = UNITS[attacker.defId];
  const dDef = UNITS[defender.defId];
  const defTile = state.grid[defender.r][defender.c];
  const terrainDef = TERRAINS[defTile.terrain];

  let defenseBonus = terrainDef.defenseBonus;
  // Stealth/ambush cover bonus in spruce (stronger in Sitka Rain!)
  if (dDef.stealthInSpruce && defTile.terrain === 'spruce') {
    defenseBonus += state.weather === 'rain' ? 0.35 : 0.2;
  }
  // Fortified inside own cove/cabin
  const site = getSiteAt(state, defender.r, defender.c);
  if (site && site.owner === defender.tribe) {
    defenseBonus += 0.25;
  }

  let effectiveAttack = aDef.attack;
  if (aDef.antiStructure && site) {
    effectiveAttack *= 1.35;
  }

  const defMultiplier = Math.max(0.5, 1 + defenseBonus);
  const attackForce = effectiveAttack * (attacker.hp / attacker.maxHp);
  const defenseForce = dDef.defense * (defender.hp / defender.maxHp) * defMultiplier;
  const totalForce = attackForce + defenseForce || 1;

  // Polytopia-style decisive combat formula scaled for realistic lethality
  const attackerDamage = Math.max(
    1,
    Math.round((attackForce / totalForce) * effectiveAttack * 3.1),
  );
  const defenderWillDie = defender.hp - attackerDamage <= 0;

  let defenderDamage = 0;
  const dist = chebyshev(attacker.r, attacker.c, defender.r, defender.c);
  if (!defenderWillDie && dist <= dDef.range) {
    const remainingRatio = (defender.hp - attackerDamage) / defender.maxHp;
    const retDefForce = dDef.defense * remainingRatio * defMultiplier;
    defenderDamage = Math.max(
      1,
      Math.round((retDefForce / totalForce) * dDef.defense * 2.5),
    );
  }

  return {
    attackerDamage,
    defenderDamage,
    defenderWillDie,
    attackerWillDie: attacker.hp - defenderDamage <= 0,
    defenseBonusPct: Math.round(defenseBonus * 100),
  };
}

export function moveUnit(state: GameState, unitId: string, toR: number, toC: number): boolean {
  const unit = state.units[unitId];
  if (!unit || unit.moved) return false;
  const reachable = getReachableTiles(state, unit);
  if (!reachable.some((p) => p.r === toR && p.c === toC)) return false;

  unit.r = toR;
  unit.c = toC;
  unit.moved = true;

  const def = UNITS[unit.defId];
  let vision = def.vision;
  if (state.weather === 'rain' && def.domain === 'air') {
    vision = Math.max(1, vision - 1);
  }
  revealAround(state, unit.tribe, toR, toC, vision);

  return true;
}

export function attackUnit(
  state: GameState,
  attackerId: string,
  defenderId: string,
): boolean {
  const attacker = state.units[attackerId];
  const defender = state.units[defenderId];
  if (!attacker || !defender || attacker.attacked) return false;
  if (attacker.tribe === defender.tribe) return false;

  const aDef = UNITS[attacker.defId];
  if (chebyshev(attacker.r, attacker.c, defender.r, defender.c) > aDef.range) return false;

  const preview = previewCombat(state, attacker, defender);
  defender.hp -= preview.attackerDamage;
  attacker.attacked = true;
  attacker.moved = true;

  pushFloatText(state, defender.r, defender.c, `-${preview.attackerDamage} HP`, '#f87171');

  if (defender.hp <= 0) {
    const targetR = defender.r;
    const targetC = defender.c;
    delete state.units[defender.id];
    attacker.kills += 1;
    state.tribes[attacker.tribe].kills += 1;
    state.tribes[attacker.tribe].bonusScore += 60;

    state.log.unshift(
      `${TRIBES[attacker.tribe].icon} ${aDef.name} killed ${TRIBES[defender.tribe].shortName}'s ${UNITS[defender.defId].name}!`,
    );

    // Melee killer advances into the tile if passable
    if (aDef.range === 1 && canEnterTile(state, attacker, state.grid[targetR][targetC])) {
      attacker.r = targetR;
      attacker.c = targetC;
      revealAround(state, attacker.tribe, targetR, targetC, aDef.vision);
    }
  } else if (preview.defenderDamage > 0) {
    attacker.hp -= preview.defenderDamage;
    pushFloatText(state, attacker.r, attacker.c, `-${preview.defenderDamage} HP`, '#fbbf24');
    if (attacker.hp <= 0) {
      delete state.units[attacker.id];
      state.tribes[defender.tribe].kills += 1;
      state.tribes[defender.tribe].bonusScore += 60;
      state.log.unshift(
        `${TRIBES[defender.tribe].icon} ${UNITS[defender.defId].name} killed ${TRIBES[attacker.tribe].shortName}'s ${aDef.name} in retaliation!`,
      );
    }
  }

  // Tourists Photographer scores bonus supplies on spotting/contact
  if (attacker.defId === 'tourists_photo' && state.units[attacker.id]) {
    state.tribes.tourists.supplies += 2;
    pushFloatText(state, attacker.r, attacker.c, '+2 ★ Photo', '#7dd3fc');
  }

  checkEliminationsAndVictory(state);
  return true;
}

export function canCaptureSite(state: GameState, unit: Unit): Site | null {
  if (unit.attacked) return null;
  const def = UNITS[unit.defId];
  if (!def.canCapture) return null;
  const site = getSiteAt(state, unit.r, unit.c);
  if (!site || site.owner === unit.tribe) return null;
  return site;
}

export function captureSite(state: GameState, unitId: string): boolean {
  const unit = state.units[unitId];
  if (!unit) return false;
  const site = canCaptureSite(state, unit);
  if (!site) return false;

  const prevOwner = site.owner;
  site.owner = unit.tribe;
  claimTerritory(state, site, unit.tribe, 1);
  unit.moved = true;
  unit.attacked = true;

  state.tribes[unit.tribe].bonusScore += site.isCapital ? 250 : 120;
  pushFloatText(state, site.r, site.c, `Claimed ${site.name}!`, TRIBES[unit.tribe].accent);
  state.log.unshift(
    `${TRIBES[unit.tribe].icon} ${TRIBES[unit.tribe].shortName} claimed ${site.name}${prevOwner ? ` from ${TRIBES[prevOwner].shortName}` : ''}!`,
  );

  checkEliminationsAndVictory(state);
  return true;
}

export function healUnit(state: GameState, unitId: string): boolean {
  const unit = state.units[unitId];
  if (!unit || unit.moved || unit.attacked || unit.hp >= unit.maxHp) return false;
  const tile = state.grid[unit.r][unit.c];
  const inFriendly = tile.owner === unit.tribe;
  const hasBushcraft = state.tribes[unit.tribe].techs.includes('bushcraft');
  const amount = (inFriendly ? 4 : 2) + (inFriendly && hasBushcraft ? 2 : 0);
  unit.hp = Math.min(unit.maxHp, unit.hp + amount);
  unit.moved = true;
  unit.attacked = true;
  pushFloatText(state, unit.r, unit.c, `+${amount} HP`, '#6ee7b7');
  return true;
}

export function requiredTechForResource(res: ResourceType): TechId {
  switch (res) {
    case 'timber':
      return 'forestry';
    case 'salmon':
      return 'tides';
    case 'berries':
      return 'bushcraft';
    case 'vista':
      return 'skies';
  }
}

export function findNearestFriendlySite(
  state: GameState,
  tribe: TribeId,
  r: number,
  c: number,
): Site | null {
  let best: Site | null = null;
  let bestDist = Infinity;
  for (const s of Object.values(state.sites)) {
    if (s.owner !== tribe) continue;
    const d = chebyshev(r, c, s.r, s.c);
    if (d < bestDist) {
      bestDist = d;
      best = s;
    }
  }
  return best;
}

export function canHarvestTile(
  state: GameState,
  tribe: TribeId,
  r: number,
  c: number,
): { ok: boolean; reason?: string; cost: number; tech: TechId | null } {
  const tile = state.grid[r]?.[c];
  if (!tile || !tile.resource || tile.harvested) {
    return { ok: false, reason: 'No harvestable resource', cost: 2, tech: null };
  }
  if (tile.owner !== tribe) {
    return { ok: false, reason: 'Outside your territory', cost: 2, tech: null };
  }
  const tech = requiredTechForResource(tile.resource);
  if (!state.tribes[tribe].techs.includes(tech)) {
    return { ok: false, reason: `Needs ${TECHS[tech].name}`, cost: 2, tech };
  }
  const cost = 2;
  if (state.tribes[tribe].supplies < cost) {
    return { ok: false, reason: `Needs ${cost} ★`, cost, tech };
  }
  return { ok: true, cost, tech };
}

export function harvestTile(state: GameState, tribe: TribeId, r: number, c: number): boolean {
  const check = canHarvestTile(state, tribe, r, c);
  if (!check.ok) return false;
  const tile = state.grid[r][c];
  const site = findNearestFriendlySite(state, tribe, r, c);
  if (!site) return false;

  state.tribes[tribe].supplies -= check.cost;
  tile.harvested = true;
  site.pop += 2;
  state.tribes[tribe].bonusScore += 40;
  pushFloatText(state, r, c, '+2 Pop', '#86efac');

  // Level up site if pop threshold reached
  if (site.pop >= site.popNeeded) {
    site.pop -= site.popNeeded;
    site.level += 1;
    site.popNeeded = site.level + 1;
    state.tribes[tribe].supplies += 3;
    state.tribes[tribe].bonusScore += 100;
    claimTerritory(state, site, tribe, site.level >= 3 ? 2 : 1);
    pushFloatText(state, site.r, site.c, `${site.name} Lv ${site.level}! (+3 ★)`, '#fde68a');
    state.log.unshift(
      `${TRIBES[tribe].icon} ${site.name} grew to Level ${site.level}!`,
    );
  }
  return true;
}

export function canTrainUnit(
  state: GameState,
  tribe: TribeId,
  siteId: string,
  unitDefId: string,
): { ok: boolean; reason?: string } {
  const site = state.sites[siteId];
  const def = UNITS[unitDefId];
  if (!site || !def || site.owner !== tribe || def.tribe !== tribe) {
    return { ok: false, reason: 'Invalid site or unit' };
  }
  if (getUnitAt(state, site.r, site.c)) {
    return { ok: false, reason: 'Site tile occupied' };
  }
  if (def.requiresTech && !state.tribes[tribe].techs.includes(def.requiresTech)) {
    return { ok: false, reason: `Needs ${TECHS[def.requiresTech].name}` };
  }
  if (state.tribes[tribe].supplies < def.cost) {
    return { ok: false, reason: `Needs ${def.cost} ★` };
  }
  // Water units need adjacent water/mudflat
  if (def.domain === 'water') {
    const spawnTile = findAdjacentWaterTile(state, site.r, site.c);
    if (!spawnTile) {
      return { ok: false, reason: 'No open adjacent water' };
    }
  }
  return { ok: true };
}

export function findAdjacentWaterTile(
  state: GameState,
  r: number,
  c: number,
): { r: number; c: number } | null {
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      if (dr === 0 && dc === 0) continue;
      const nr = r + dr;
      const nc = c + dc;
      if (!inBounds(state, nr, nc)) continue;
      const t = state.grid[nr][nc];
      const isWaterNow =
        t.terrain === 'shallow_water' ||
        t.terrain === 'deep_water' ||
        (t.terrain === 'mudflat' && state.tide === 'high');
      if (isWaterNow && !getUnitAt(state, nr, nc)) {
        return { r: nr, c: nc };
      }
    }
  }
  return null;
}

export function trainUnit(
  state: GameState,
  tribe: TribeId,
  siteId: string,
  unitDefId: string,
): Unit | null {
  const check = canTrainUnit(state, tribe, siteId, unitDefId);
  if (!check.ok) return null;
  const site = state.sites[siteId];
  const def = UNITS[unitDefId];

  let spawnR = site.r;
  let spawnC = site.c;
  if (def.domain === 'water') {
    const waterPos = findAdjacentWaterTile(state, site.r, site.c);
    if (!waterPos) return null;
    spawnR = waterPos.r;
    spawnC = waterPos.c;
  }

  state.tribes[tribe].supplies -= def.cost;
  const id = `u_${state.nextId++}`;
  const unit: Unit = {
    id,
    defId: unitDefId,
    tribe,
    r: spawnR,
    c: spawnC,
    hp: def.maxHp,
    maxHp: def.maxHp,
    moved: true,
    attacked: true,
    kills: 0,
  };
  state.units[id] = unit;
  revealAround(state, tribe, spawnR, spawnC, def.vision);
  pushFloatText(state, spawnR, spawnC, `${def.icon} ${def.name}`, TRIBES[tribe].accent);
  return unit;
}

export function buyTech(state: GameState, tribe: TribeId, techId: TechId): boolean {
  const tState = state.tribes[tribe];
  if (tState.techs.includes(techId)) return false;
  const tech = TECHS[techId];
  if (tState.supplies < tech.cost) return false;
  tState.supplies -= tech.cost;
  tState.techs.push(techId);
  tState.bonusScore += 100;
  state.log.unshift(`${TRIBES[tribe].icon} ${TRIBES[tribe].shortName} unlocked ${tech.name}!`);
  return true;
}

export function getTribeIncome(state: GameState, tribe: TribeId): number {
  let income = 2; // Base subsistence
  for (const s of Object.values(state.sites)) {
    if (s.owner === tribe) {
      income += s.level + (s.isCapital ? 1 : 0);
    }
  }
  if (tribe === 'tourists' && state.weather === 'sun') {
    income += 2;
  }
  return income;
}

export function getTribeScore(state: GameState, tribe: TribeId): number {
  const tState = state.tribes[tribe];
  let score = tState.bonusScore;
  for (const s of Object.values(state.sites)) {
    if (s.owner === tribe) {
      score += 100 + s.level * 50;
    }
  }
  for (const u of Object.values(state.units)) {
    if (u.tribe === tribe) {
      score += UNITS[u.defId].cost * 10;
    }
  }
  score += tState.techs.length * 80;
  for (let r = 0; r < state.size; r++) {
    for (let c = 0; c < state.size; c++) {
      if (state.grid[r][c].owner === tribe) score += 15;
    }
  }
  return score;
}

export function startTribeTurn(state: GameState, tribe: TribeId): void {
  state.activeTribe = tribe;
  const tState = state.tribes[tribe];
  if (!tState.alive) return;

  tState.supplies += getTribeIncome(state, tribe);

  for (const u of Object.values(state.units)) {
    if (u.tribe === tribe) {
      u.moved = false;
      u.attacked = false;
    }
  }
}

function handleTideShift(state: GameState): void {
  state.turnsUntilTideShift -= 1;
  if (state.turnsUntilTideShift > 0) return;

  state.turnsUntilTideShift = 2;
  state.tide = state.tide === 'low' ? 'high' : 'low';

  if (state.tide === 'high') {
    state.log.unshift('🌊 HIGH TIDE! The mud flats flooded—boats cross freely, land units pushed back!');
    // Any land-only unit caught on a mudflat takes tide damage and is pushed to nearest shore if possible
    for (const u of Object.values(state.units)) {
      const tile = state.grid[u.r][u.c];
      if (tile.terrain === 'mudflat' && UNITS[u.defId].domain === 'land') {
        u.hp -= 3;
        pushFloatText(state, u.r, u.c, '🌊 Tide -3 HP!', '#38bdf8');
        if (u.hp <= 0) {
          delete state.units[u.id];
          state.log.unshift(`🌊 ${TRIBES[u.tribe].shortName}'s ${UNITS[u.defId].name} was swept away by the rising tide!`);
          continue;
        }
        // Push to adjacent non-water tile if free
        for (let dr = -1; dr <= 1; dr++) {
          for (let dc = -1; dc <= 1; dc++) {
            const nr = u.r + dr;
            const nc = u.c + dc;
            if (!inBounds(state, nr, nc)) continue;
            const nt = state.grid[nr][nc];
            if (
              nt.terrain !== 'mudflat' &&
              nt.terrain !== 'shallow_water' &&
              nt.terrain !== 'deep_water' &&
              !getUnitAt(state, nr, nc)
            ) {
              u.r = nr;
              u.c = nc;
              break;
            }
          }
        }
      }
    }
  } else {
    state.log.unshift('🦀 LOW TIDE! The mud flats are exposed—foot troops and bears can cross between Kruzof and Kupreanof!');
    // Water-only units caught on mudflat get nudged into adjacent shallow/deep water
    for (const u of Object.values(state.units)) {
      const tile = state.grid[u.r][u.c];
      if (tile.terrain === 'mudflat' && UNITS[u.defId].domain === 'water') {
        for (let dr = -1; dr <= 1; dr++) {
          for (let dc = -1; dc <= 1; dc++) {
            const nr = u.r + dr;
            const nc = u.c + dc;
            if (!inBounds(state, nr, nc)) continue;
            const nt = state.grid[nr][nc];
            if (
              (nt.terrain === 'shallow_water' || nt.terrain === 'deep_water') &&
              !getUnitAt(state, nr, nc)
            ) {
              u.r = nr;
              u.c = nc;
              pushFloatText(state, nr, nc, 'Anchored', '#bae6fd');
              break;
            }
          }
        }
      }
    }
  }
}

export function advanceRound(state: GameState): void {
  state.turn += 1;

  // Shift Sitka weather every 3 turns
  if (state.turn % 3 === 1) {
    const weathers: WeatherId[] = ['rain', 'mist', 'sun', 'gale'];
    state.weather = weathers[(state.turn + 1) % weathers.length];
  }

  handleTideShift(state);
  checkEliminationsAndVictory(state);
}

export function checkEliminationsAndVictory(state: GameState): void {
  if (state.winner) return;

  // Check tribe eliminations (0 sites and 0 units)
  for (const id of TRIBE_ORDER) {
    const hasSite = Object.values(state.sites).some((s) => s.owner === id);
    const hasUnit = Object.values(state.units).some((u) => u.tribe === id);
    if (!hasSite && !hasUnit) {
      state.tribes[id].alive = false;
    }
  }

  // Domination check: one tribe holds all 4 capitals OR is the last alive
  const capitals = Object.values(state.sites).filter((s) => s.isCapital);
  for (const id of TRIBE_ORDER) {
    if (capitals.every((cap) => cap.owner === id)) {
      state.winner = id;
      state.winReason = `${TRIBES[id].name} captured all 4 Headquarters across Kruzof & Kupreanof!`;
      return;
    }
  }

  const aliveTribes = TRIBE_ORDER.filter((id) => state.tribes[id].alive);
  if (aliveTribes.length === 1) {
    state.winner = aliveTribes[0];
    state.winReason = `${TRIBES[aliveTribes[0]].name} stands alone across Sitka Sound!`;
    return;
  }

  // Perfection check: maxTurns reached
  if (state.config.mode === 'perfection' && state.turn > state.maxTurns) {
    let bestTribe: TribeId = TRIBE_ORDER[0];
    let bestScore = -1;
    for (const id of TRIBE_ORDER) {
      const sc = getTribeScore(state, id);
      if (sc > bestScore) {
        bestScore = sc;
        bestTribe = id;
      }
    }
    state.winner = bestTribe;
    state.winReason = `Turn ${state.maxTurns} reached! ${TRIBES[bestTribe].name} wins Perfection with ${bestScore} points.`;
  }
}
