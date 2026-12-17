import { getTribeUnits, UNITS } from '../data/catalog';
import {
  attackUnit,
  buyTech,
  canCaptureSite,
  canHarvestTile,
  canTrainUnit,
  captureSite,
  chebyshev,
  getAttackableEnemies,
  getReachableTiles,
  harvestTile,
  healUnit,
  moveUnit,
  previewCombat,
  trainUnit,
} from '../engine/rules';
import type { GameState, TechId, TribeId } from '../engine/types';

const TRIBE_TECH_PRIORITY: Record<TribeId, TechId[]> = {
  wild: ['skies', 'firepower', 'bushcraft', 'forestry', 'navigation'],
  family: ['firepower', 'bushcraft', 'navigation', 'tides', 'skies'],
  feds: ['navigation', 'skies', 'forestry', 'tides', 'bushcraft'],
  tourists: ['skies', 'firepower', 'tides', 'bushcraft', 'forestry'],
};

export function runAiTurn(state: GameState, tribe: TribeId): void {
  const tState = state.tribes[tribe];
  if (!tState.alive || state.winner) return;

  // 1. Harvest resources inside owned territory to grow sites
  for (let r = 0; r < state.size; r++) {
    for (let c = 0; c < state.size; c++) {
      if (canHarvestTile(state, tribe, r, c).ok) {
        harvestTile(state, tribe, r, c);
      }
    }
  }

  // 2. Unlock next preferred tech if affordable and we have at least 1 unit
  const myUnitsCount = Object.values(state.units).filter((u) => u.tribe === tribe).length;
  if (myUnitsCount >= 2 || tState.supplies >= 10) {
    for (const techId of TRIBE_TECH_PRIORITY[tribe]) {
      if (!tState.techs.includes(techId)) {
        buyTech(state, tribe, techId);
        break;
      }
    }
  }

  // 3. Act with existing units
  const unitIds = Object.values(state.units)
    .filter((u) => u.tribe === tribe)
    .map((u) => u.id);

  for (const unitId of unitIds) {
    const unit = state.units[unitId];
    if (!unit || state.winner) continue;

    // 3a. Capture immediately if standing on neutral/enemy site
    if (canCaptureSite(state, unit)) {
      captureSite(state, unit.id);
      continue;
    }

    // 3b. Attack if enemy already in range
    const immediateTargets = getAttackableEnemies(state, unit);
    if (immediateTargets.length > 0) {
      const best = pickBestTarget(state, unit.id, immediateTargets.map((e) => e.id));
      if (best) {
        attackUnit(state, unit.id, best);
        continue;
      }
    }

    // 3c. Heal if heavily wounded and safe
    if (unit.hp <= Math.ceil(unit.maxHp * 0.45)) {
      healUnit(state, unit.id);
      continue;
    }

    // 3d. Move toward best objective (uncaptured site or enemy)
    const reachable = getReachableTiles(state, unit);
    if (reachable.length > 0) {
      const targetPos = findBestObjective(state, tribe, unit.r, unit.c);
      if (targetPos) {
        let bestTile = reachable[0];
        let bestScore = -Infinity;
        const def = UNITS[unit.defId];
        const tideAboutToFlood =
          state.tide === 'low' && state.turnsUntilTideShift === 1 && def.domain === 'land';

        for (const pos of reachable) {
          const dist = chebyshev(pos.r, pos.c, targetPos.r, targetPos.c);
          let score = -dist * 10;

          const tile = state.grid[pos.r][pos.c];
          if (tile.siteId && state.sites[tile.siteId].owner !== tribe && def.canCapture) {
            score += 80;
          }
          if (tile.terrain === 'spruce' && def.stealthInSpruce) {
            score += 8;
          }
          if (tideAboutToFlood && tile.terrain === 'mudflat') {
            score -= 50; // Avoid getting caught by incoming High Tide
          }

          if (score > bestScore) {
            bestScore = score;
            bestTile = pos;
          }
        }

        moveUnit(state, unit.id, bestTile.r, bestTile.c);
      }
    }

    // 3e. After moving, capture or attack if possible
    const movedUnit = state.units[unitId];
    if (!movedUnit || state.winner) continue;

    if (canCaptureSite(state, movedUnit)) {
      captureSite(state, movedUnit.id);
      continue;
    }

    const postTargets = getAttackableEnemies(state, movedUnit);
    if (postTargets.length > 0) {
      const best = pickBestTarget(state, movedUnit.id, postTargets.map((e) => e.id));
      if (best) {
        attackUnit(state, movedUnit.id, best);
      }
    }
  }

  // 4. Train units at open friendly sites (prefer stronger unlocked units)
  const mySites = Object.values(state.sites).filter((s) => s.owner === tribe);
  const tribeUnits = [...getTribeUnits(tribe)].sort((a, b) => b.cost - a.cost);
  for (const site of mySites) {
    for (const uDef of tribeUnits) {
      if (canTrainUnit(state, tribe, site.id, uDef.id).ok) {
        trainUnit(state, tribe, site.id, uDef.id);
        break;
      }
    }
  }
}

function pickBestTarget(
  state: GameState,
  attackerId: string,
  targetIds: string[],
): string | null {
  const attacker = state.units[attackerId];
  if (!attacker) return null;

  let bestId: string | null = null;
  let bestVal = -Infinity;

  for (const tid of targetIds) {
    const defender = state.units[tid];
    if (!defender) continue;
    const prev = previewCombat(state, attacker, defender);
    let val = prev.attackerDamage * 2 - prev.defenderDamage * 1.5;
    if (prev.defenderWillDie) val += 40;
    if (prev.attackerWillDie) val -= 35;
    if (val > bestVal) {
      bestVal = val;
      bestId = tid;
    }
  }
  return bestId;
}

function findBestObjective(
  state: GameState,
  tribe: TribeId,
  fromR: number,
  fromC: number,
): { r: number; c: number } | null {
  let best: { r: number; c: number } | null = null;
  let bestScore = -Infinity;

  // Neutral & enemy sites
  for (const s of Object.values(state.sites)) {
    if (s.owner === tribe) continue;
    const dist = chebyshev(fromR, fromC, s.r, s.c);
    const weight = s.owner === null ? 30 : s.isCapital ? 45 : 35;
    const score = weight - dist * 4;
    if (score > bestScore) {
      bestScore = score;
      best = { r: s.r, c: s.c };
    }
  }

  // Nearby enemy units
  for (const u of Object.values(state.units)) {
    if (u.tribe === tribe) continue;
    if (!state.tribes[tribe].revealed[u.r][u.c]) continue;
    const dist = chebyshev(fromR, fromC, u.r, u.c);
    const score = 26 - dist * 4;
    if (score > bestScore) {
      bestScore = score;
      best = { r: u.r, c: u.c };
    }
  }

  return best;
}
