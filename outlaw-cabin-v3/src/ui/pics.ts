import { TRIBES } from '../engine/data';
import type { Building, City, Resource, RewardId, Role, TechId, TribeId } from '../engine/types';
import { portrait, terrainShot } from '../view/board';
import * as M from '../view/models';

const town = (tribe: TribeId | null, level: number, over: Partial<City> = {}): City => ({
  id: 0, name: '', r: 0, c: 0, tribe, capitalOf: null, level, pop: 0, woodshed: false, stockade: false, landmarks: 0, connected: false, pending: [], ...over,
});

export const unitPic = (t: TribeId, r: Role) => portrait(`u:${t}:${r}`, (g) => M.unitModel(g, t, r));
export const boatPic = (t: TribeId, big: boolean) => portrait(`b:${t}:${big}`, (g) => {
  M.boatModel(g, t, big);
  g.at(0, big ? 0.16 : 0.09, big ? 0.06 : 0, (h) => M.unitModel(h, t, 'grunt'), 0, 0.62);
});
export const resourcePic = (r: Resource) => portrait(`r:${r}`, (g) => M.resourceModel(g, r));
export const buildingPic = (b: Building, t: TribeId) => portrait(`bl:${b}:${t}`, (g) => M.buildingModel(g, b, TRIBES[t].color));
export const townPic = (c: City) => portrait(`c:${c.tribe}:${Math.min(c.level, 7)}:${!!c.capitalOf}:${c.stockade}:${c.landmarks}`, (g) => M.cityModel(g, c));
export const terrainPic = terrainShot;
export const cachePic = () => portrait('cache', (g) => M.cacheModel(g, false));
export const wreckPic = () => portrait('wreck', (g) => M.cacheModel(g, true));

export function rewardPic(id: RewardId, t: TribeId): string {
  switch (id) {
    case 'woodshed': return buildingPic('lumber', t);
    case 'lookout': return terrainShot('mountain', t);
    case 'stockade': return townPic(town(t, 2, { stockade: true }));
    case 'supplies': return cachePic();
    case 'barnraising': return townPic(town(t, 5));
    case 'claims': return terrainShot('field', t);
    case 'landmark': return portrait('lighthouse', (g) => g.at(0, 0, 0, (h) => h.cyl(0.05, 0.075, 0.5, 0, 0, 0, '#fff', 8).cyl(0.061, 0.068, 0.12, 0, 0.16, 0, '#e94f3d', 8).cyl(0.045, 0.045, 0.08, 0, 0.5, 0, '#ffe28a', 8).cyl(0, 0.07, 0.08, 0, 0.58, 0, '#e94f3d', 8).blob(0.2, 0.06, 0.2, 0, 0, 0, '#8b949c')));
    case 'hero': return unitPic(t, 'hero');
  }
}

export function unlockPic(key: string, t: TribeId): string {
  if (key === 'boat0') return boatPic(t, false);
  if (key === 'boat1') return boatPic(t, true);
  if (key === 'flat' || key === 'mountain' || key === 'trail') return terrainShot(key, t);
  if (key === 'trade') return cachePic();
  if (['berries', 'soil', 'deer', 'ore', 'salmon', 'crab'].includes(key)) return resourcePic(key as Resource);
  if (['garden', 'lumber', 'mine', 'dock', 'sawmill', 'smokehouse'].includes(key)) return buildingPic(key as Building, t);
  return unitPic(t, key as Role);
}
export const techPic = (unlocks: string[], t: TribeId, id: TechId) => unlockPic(id === 'forestry' ? 'lumber' : unlocks[0], t);
