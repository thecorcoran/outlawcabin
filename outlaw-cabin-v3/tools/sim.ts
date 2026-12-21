/* Plays whole matches with nobody at the table. `npm run sim` */
import { aiTurn } from '../src/engine/ai';
import { TRIBE_IDS, TRIBES } from '../src/engine/data';
import { newGame } from '../src/engine/mapgen';
import { beginTurn, citiesOf, drain, endRound, score, tribeOf, unitsOf, tileAt, unitAt } from '../src/engine/rules';
import type { GameState, TribeId } from '../src/engine/types';

function check(s: GameState) {
  const at = new Set<string>();
  for (const u of Object.values(s.units)) {
    const t = tileAt(s, u.r, u.c);
    if (!t) throw new Error('unit off the map');
    const k = `${u.r},${u.c}`;
    if (at.has(k)) throw new Error('two units on one tile ' + k);
    at.add(k);
    if (u.hp <= 0 || u.hp > u.maxHp) throw new Error('bad hp');
    if (t.terrain === 'deep' && !u.boat) throw new Error('drowned');
    if (t.terrain === 'shallow' && !u.boat && u.tribe !== 'wild') throw new Error('walking on water');
    if (t.terrain !== 'shallow' && t.terrain !== 'deep' && t.terrain !== 'flat' && u.boat) throw new Error('boat ashore');
  }
  for (const id of s.order) if (tribeOf(s, id).stars < 0) throw new Error('negative supplies');
  void unitAt;
}

const N = Number(process.argv[2] ?? 60);
for (const mode of ['perfection', 'domination'] as const) {
  const wins: Record<string, number> = {}, sc: Record<string, number[]> = {}, turns: number[] = [];
  let towns = 0, camps = 0, lv = 0, army = 0, kills = 0, dead = 0, open = 0;
  const t0 = Date.now();
  for (let i = 0; i < N; i++) {
    const size = [11, 14, 16][i % 3];
    const s = newGame({ tribe: TRIBE_IDS[i % 4], rivals: size === 11 ? 1 + (i % 2) : 3, size, map: i % 2 ? 'strait' : 'mainland', mode, difficulty: 'normal', seed: i * 101 + 7 });
    for (const id of s.order) tribeOf(s, id).human = false;
    while (!s.winner && s.turn < 80) {
      for (const id of s.order) {
        if (!tribeOf(s, id).alive) continue;
        beginTurn(s, id);
        for (const _ of aiTurn(s, id)) check(s);
        if (s.winner) break;
      }
      if (!s.winner) endRound(s);
      check(s);
      drain();
    }
    if (!s.winner) open++;
    else wins[s.winner] = (wins[s.winner] ?? 0) + 1;
    turns.push(s.turn);
    for (const id of s.order) {
      (sc[id] ??= []).push(score(s, id));
      const cs = citiesOf(s, id as TribeId);
      towns += cs.length; lv += cs.reduce((n, c) => n + c.level, 0); army += unitsOf(s, id).length;
      kills += tribeOf(s, id).kills; if (!tribeOf(s, id).alive) dead++;
    }
    camps += Object.values(s.cities).filter((c) => !c.tribe).length;
  }
  const avg = (a: number[]) => Math.round(a.reduce((x, y) => x + y, 0) / a.length);
  console.log(`\n${mode}: ${N} games, ${((Date.now() - t0) / N).toFixed(0)} ms each, unfinished ${open}`);
  console.log(' turns avg', avg(turns), '| per game: towns', (towns / N).toFixed(1), 'unclaimed', (camps / N).toFixed(1), 'avg level', (lv / towns).toFixed(1), 'army', (army / N).toFixed(1), 'kills', (kills / N).toFixed(1), 'eliminated', (dead / N).toFixed(2));
  for (const id of TRIBE_IDS) console.log(' ', TRIBES[id].name.padEnd(14), 'played', String(sc[id]?.length ?? 0).padStart(3), 'won', String(wins[id] ?? 0).padStart(3), `${Math.round(((wins[id] ?? 0) / (sc[id]?.length || 1)) * 100)}%`.padStart(4), 'avg score', avg(sc[id] ?? [0]));
}

/* How much each difficulty tilts the table: a normal player in seat one against rivals at each level. */
console.log('');
for (const level of ['easy', 'normal', 'hard'] as const) {
  let won = 0, out = 0;
  for (let i = 0; i < N; i++) {
    const s = newGame({ tribe: TRIBE_IDS[i % 4], rivals: 2, size: 14, map: i % 2 ? 'strait' : 'mainland', mode: 'perfection', difficulty: level, seed: i * 57 + 3 });
    while (!s.winner) {
      for (const id of s.order) {
        if (!tribeOf(s, id).alive) continue;
        s.config.difficulty = level;
        beginTurn(s, id);
        if (tribeOf(s, id).human) s.config.difficulty = 'normal';
        for (const _ of aiTurn(s, id)) void _;
        if (s.winner) break;
      }
      s.config.difficulty = level;
      if (!s.winner) endRound(s);
      drain();
    }
    if (s.winner === s.config.tribe) won++;
    if (!tribeOf(s, s.config.tribe).alive) out++;
  }
  console.log(`${level.padEnd(7)} seat one wins ${Math.round((won / N) * 100)}%, knocked out ${Math.round((out / N) * 100)}%`);
}
