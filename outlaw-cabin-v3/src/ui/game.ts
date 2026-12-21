import { aiTurn } from '../engine/ai';
import {
  BOATS, BUILDINGS, RESOURCES, REWARDS, ROLES, TECHS, TECH_IDS, TECH_ROOTS, TERRAIN_NAMES, TRAINABLE, TRIBES, TRIBE_IDS, rewardsFor,
} from '../engine/data';
import { newGame } from '../engine/mapgen';
import {
  attack, beginTurn, besieged, canCapture, canHeal, canLearn, canTrain, capacity, capture, checkVictory, citiesOf, cityIncome,
  countNear, defenseBonus, disband, drain, endRound, garrison, has, heal, idx, income, isReady, learn, moveUnit, ownerOf, popNeeded,
  preview, reach, score, sees, stats, takeReward, targets, techCost, tileActions, tileAt, train, tribeOf, unitAt, unitName, unitsOf, work,
} from '../engine/rules';
import type { City, GameConfig, GameEvent, GameState, RewardId, TechId, Tile, TribeId, Unit } from '../engine/types';
import { Board } from '../view/board';
import { sound, soundOn, toggleSound, wake } from './audio';
import * as pics from './pics';

const SAVE = 'outlaw-cabin-v3';
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

function el(tag: string, cls = '', html = ''): HTMLElement {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html) e.innerHTML = html;
  return e;
}

const ICONS = {
  flag: '<svg viewBox="0 0 24 24"><path d="M6 21V4M6 4h12l-3 4 3 4H6"/></svg>',
  heal: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
  town: '<svg viewBox="0 0 24 24"><path d="M4 12l8-7 8 7M6 11v8h12v-8"/></svg>',
  leave: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  axe: '<svg viewBox="0 0 24 24"><path d="M5 20L15 7M12 5c3-2 6-1 7 2-2 0-3 1-4 3z"/></svg>',
};

type Selection = { kind: 'unit'; id: number } | { kind: 'tile'; r: number; c: number } | null;
interface Hint { text: string; warn?: boolean; at?: { r: number; c: number }; unit?: number; }

export class Game {
  private board = new Board($<HTMLCanvasElement>('board'), $<HTMLCanvasElement>('overlay'));
  private s: GameState | null = null;
  private me: TribeId = 'family';
  private sel: Selection = null;
  private busy = false;
  private met: TribeId[] = [];
  private lastReady = -1;
  private setup: GameConfig = { tribe: 'family', rivals: 2, size: 14, map: 'strait', mode: 'perfection', difficulty: 'normal' };

  constructor() {
    this.bindBoard();
    this.bindButtons();
    this.showTitle();
    // Handy for debugging and for automated playtests.
    Object.assign(window, { outlaw: this, outlawPics: pics });
  }

  /* --------------------------------------------------------------- title */

  private showTitle(): void {
    this.s = null;
    this.sel = null;
    $('hud').hidden = $('dock').hidden = true;
    $('sheet').hidden = true;
    $('title').hidden = false;
    const demo = newGame({ tribe: 'family', rivals: 3, size: 14, map: 'strait', mode: 'domination', difficulty: 'normal', seed: 2024 });
    for (const id of demo.order) tribeOf(demo, id).human = false;
    for (let i = 0; i < 13; i++) {
      for (const id of demo.order) { beginTurn(demo, id); for (const _ of aiTurn(demo, id)) void _; }
      endRound(demo);
    }
    drain();
    demo.weather = 'sun';
    this.board.attract = true;
    this.board.marks = { moves: [], hits: [], sel: null };
    this.board.load(demo, 'family', true);
    this.board.ppu = Math.max(46, Math.min(76, window.innerWidth / 9));
    this.renderTitle();
  }

  private renderTitle(): void {
    const t = $('title'), c = this.setup;
    t.innerHTML = '';
    t.append(el('header', 'sign', '<h1>Outlaw Cabin</h1><p>Four tribes, one tide, Sitka Sound</p>'));
    const saved = this.readSave();
    if (saved) {
      const row = el('div', 'setup sign');
      const b = el('button', 'btn', `Continue as ${TRIBES[saved.state.config.tribe].name}, turn ${saved.state.turn}`) as HTMLButtonElement;
      b.style.fontSize = '16px';
      b.onclick = () => { wake(); this.met = saved.met; this.enter(saved.state); };
      row.append(b);
      t.append(row);
    }
    const box = el('div', 'setup sign');
    const tribes = el('div', 'tribes');
    for (const id of TRIBE_IDS) {
      const d = TRIBES[id];
      const b = el('button', 'tribe', `<img src="${pics.unitPic(id, 'grunt')}" alt="">${d.short}`);
      b.style.setProperty('--c', d.color);
      b.setAttribute('aria-pressed', String(c.tribe === id));
      b.onclick = () => { wake(); sound('tap'); c.tribe = id; this.renderTitle(); };
      tribes.append(b);
    }
    const d = TRIBES[c.tribe];
    box.append(tribes, el('div', 'about', `${d.blurb}<br><b>${d.trait}.</b> ${d.traitDesc} Starts with ${TECHS[d.tech].name}.`));
    const seg = <K extends keyof GameConfig>(label: string, key: K, opts: [GameConfig[K], string][]) => {
      const row = el('div', 'row', `<span>${label}</span>`), g = el('div', 'seg');
      for (const [v, name] of opts) {
        const b = el('button', '', name);
        b.setAttribute('aria-pressed', String(c[key] === v));
        b.onclick = () => { sound('tap'); c[key] = v; this.renderTitle(); };
        g.append(b);
      }
      row.append(g);
      box.append(row);
    };
    seg('Goal', 'mode', [['perfection', 'Best score, 30 turns'], ['domination', 'Take every HQ']]);
    seg('Map', 'map', [['strait', 'Two islands'], ['mainland', 'One big island']]);
    seg('Size', 'size', [[11, 'Small'], [14, 'Medium'], [16, 'Large']]);
    seg('Rivals', 'rivals', [[1, '1'], [2, '2'], [3, '3']]);
    seg('Level', 'difficulty', [['easy', 'Easy'], ['normal', 'Normal'], ['hard', 'Hard']]);
    const go = el('button', 'btn', 'Start') as HTMLButtonElement;
    go.id = 'start';
    go.onclick = () => { wake(); this.met = []; this.enter(newGame({ ...c, seed: undefined })); };
    box.append(go);
    t.append(box);
  }

  private enter(s: GameState): void {
    this.s = s;
    this.me = s.config.tribe;
    this.setup = { ...s.config, seed: undefined };
    this.sel = null;
    this.busy = false;
    this.lastReady = -1;
    drain();
    document.documentElement.style.setProperty('--tribe', TRIBES[this.me].color);
    $('title').hidden = true;
    $('hud').hidden = $('dock').hidden = false;
    this.board.attract = false;
    this.board.ppu = window.innerWidth < 600 ? 60 : 74;
    this.board.load(s, this.me);
    const home = citiesOf(s, this.me).find((c) => c.capitalOf === this.me) ?? citiesOf(s, this.me)[0];
    this.board.look(home.r, home.c);
    this.sync();
    sound('turn');
    if (s.turn === 1) this.toast(s.config.mode === 'perfection' ? 'Best score in 30 turns wins' : 'Hold every headquarters to win', this.me, true);
    void this.afterAction();
  }

  /* ---------------------------------------------------------- save files */

  private save(): void {
    try {
      if (!this.s || this.s.winner) localStorage.removeItem(SAVE);
      else localStorage.setItem(SAVE, JSON.stringify({ state: this.s, met: this.met }));
    } catch { /* private window or storage full: the game still plays */ }
  }
  private readSave(): { state: GameState; met: TribeId[] } | null {
    try {
      const x = JSON.parse(localStorage.getItem(SAVE) ?? 'null');
      return x?.state?.version === 3 ? x : null;
    } catch { return null; }
  }

  /* --------------------------------------------------------------- input */

  private bindBoard(): void {
    const cv = $('board');
    const fingers = new Map<number, { x: number; y: number }>();
    let start = { x: 0, y: 0 }, moved = false, pinch = 0;
    cv.addEventListener('pointerdown', (e) => {
      wake();
      cv.setPointerCapture(e.pointerId);
      fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (fingers.size === 1) { start = { x: e.clientX, y: e.clientY }; moved = false; }
      else moved = true;
      pinch = 0;
    });
    cv.addEventListener('pointermove', (e) => {
      const f = fingers.get(e.pointerId);
      if (!f || !this.s) return;
      const dx = e.clientX - f.x, dy = e.clientY - f.y;
      if (fingers.size === 1) {
        if (!moved && Math.hypot(e.clientX - start.x, e.clientY - start.y) < 9) return;
        moved = true;
        this.board.pan(dx, dy);
      }
      f.x = e.clientX;
      f.y = e.clientY;
      if (fingers.size === 2) {
        this.board.pan(dx / 2, dy / 2);
        const [a, b] = [...fingers.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (pinch) this.board.zoom(d / pinch, (a.x + b.x) / 2, (a.y + b.y) / 2);
        pinch = d;
      }
    });
    const up = (e: PointerEvent) => {
      const single = fingers.size === 1;
      fingers.delete(e.pointerId);
      pinch = 0;
      if (single && !moved && e.type === 'pointerup') {
        const hit = this.board.pick(e.clientX, e.clientY);
        if (hit) void this.tap(hit.r, hit.c);
        else this.select(null);
      }
    };
    cv.addEventListener('pointerup', up);
    cv.addEventListener('pointercancel', up);
    cv.addEventListener('wheel', (e) => {
      e.preventDefault();
      if (this.s) this.board.zoom(Math.exp(-e.deltaY * 0.0016), e.clientX, e.clientY);
    }, { passive: false });
  }

  private bindButtons(): void {
    $('b-menu').onclick = () => { wake(); sound('tap'); this.menu(); };
    $('b-tech').onclick = () => { wake(); sound('tap'); this.tech(); };
    $('b-next').onclick = () => { wake(); sound('tap'); this.nextUnit(); };
    $('b-end').onclick = () => { wake(); void this.endTurn(); };
    $('hint').onclick = () => this.followHint();
    $('h-tide').onclick = () => {
      const s = this.s!;
      sound('tap');
      this.toast(s.tide === 'low'
        ? `The flats are dry. Walk across and dig crab. Water returns in ${rounds(s.tideLeft)}.`
        : `The flats are underwater. Boats can cross them. They dry out in ${rounds(s.tideLeft)}.`);
    };
    $('sheet').addEventListener('click', (e) => { if (e.target === $('sheet') && !$('sheet').dataset.must) this.closeSheet(); });
    window.addEventListener('keydown', (e) => {
      if (!this.s) return;
      if (!$('sheet').hidden) { if (e.key === 'Escape' && !$('sheet').dataset.must) this.closeSheet(); return; }
      const pan: Record<string, [number, number]> = { ArrowUp: [0, 60], ArrowDown: [0, -60], ArrowLeft: [60, 0], ArrowRight: [-60, 0] };
      if (pan[e.key]) this.board.pan(...pan[e.key]);
      else if (e.key === 'Tab' || e.key === 'n') { e.preventDefault(); this.nextUnit(); }
      else if (e.key === 'Escape') this.select(null);
      else if (e.key === 't') this.tech();
      else if (e.key === 'e') void this.endTurn();
      else if (e.key === '+' || e.key === '=') this.board.zoom(1.15, innerWidth / 2, innerHeight / 2);
      else if (e.key === '-') this.board.zoom(0.87, innerWidth / 2, innerHeight / 2);
    });
  }

  async tap(r: number, c: number): Promise<void> {
    const s = this.s;
    if (!s) return;
    if (this.busy) { this.rush = true; return; }
    if (!sees(s, this.me, r, c)) { this.select(null); return; }
    const picked = this.sel?.kind === 'unit' ? s.units[this.sel.id] : null;
    const there = unitAt(s, r, c);
    if (picked && picked.tribe === this.me) {
      if (there && targets(s, picked).includes(there)) return this.run(() => attack(s, picked, there));
      if (!there && reach(s, picked).has(idx(s, r, c))) return this.run(() => moveUnit(s, picked, r, c));
    }
    sound('tap');
    // First tap picks the unit, the second what it is standing on, the third lets go.
    if (there && !(this.sel?.kind === 'unit' && this.sel.id === there.id) && !(this.sel?.kind === 'tile' && this.sel.r === r && this.sel.c === c)) {
      this.select({ kind: 'unit', id: there.id });
    } else if (this.sel?.kind === 'tile' && this.sel.r === r && this.sel.c === c) this.select(null);
    else this.select({ kind: 'tile', r, c });
  }

  private select(x: Selection): void {
    this.sel = x;
    this.sync();
  }

  private nextUnit(): void {
    const s = this.s;
    if (!s || this.busy) return;
    const ready = unitsOf(s, this.me).filter((u) => isReady(s, u)).sort((a, b) => a.id - b.id);
    if (!ready.length) return this.toast('Every unit has moved');
    const u = ready.find((x) => x.id > this.lastReady) ?? ready[0];
    this.lastReady = u.id;
    this.select({ kind: 'unit', id: u.id });
    void this.board.glide(u.r, u.c);
  }

  /** Apply one player action, then let the board catch up before anything else happens. */
  private async run(action: () => unknown): Promise<void> {
    if (this.busy || !this.s) return;
    this.busy = true;
    const worked = action();
    if (worked === false || worked === null) { sound('no'); this.busy = false; return this.sync(); }
    this.board.marks = { moves: [], hits: [], sel: null };
    await this.show(drain(), 1);
    this.busy = false;
    await this.afterAction();
  }

  private async show(events: GameEvent[], speed: number): Promise<void> {
    for (const e of events) if (e.t === 'news') this.toast(e.text, e.tribe, e.loud);
    await this.board.play(events, speed, sound);
  }

  private async afterAction(): Promise<void> {
    const s = this.s;
    if (!s) return;
    if (this.sel?.kind === 'unit') {
      const u = s.units[this.sel.id];
      if (!u || (u.tribe === this.me && !isReady(s, u))) this.sel = null;
    }
    this.greet();
    this.sync();
    this.save();
    if (s.winner) { await pause(500); return this.gameOver(); }
    const town = citiesOf(s, this.me).find((c) => c.pending.length);
    if (town) this.reward(town);
  }

  private greet(): void {
    const s = this.s!;
    for (const id of s.order) {
      if (id === this.me || this.met.includes(id)) continue;
      const seen = (x: { r: number; c: number }) => sees(s, this.me, x.r, x.c);
      if (unitsOf(s, id).some(seen) || citiesOf(s, id).some(seen)) {
        this.met.push(id);
        this.toast(`You have met ${TRIBES[id].name}. ${TRIBES[id].blurb}`, id);
      }
    }
  }

  /* ----------------------------------------------------------- the round */

  private rush = false;
  private touchesMe(events: GameEvent[], mine: Set<number>): boolean {
    return events.some((e) => (e.t === 'hit' && mine.has(e.unit)) || (e.t === 'die' && mine.has(e.unit)) || (e.t === 'capture' && e.from === this.me));
  }

  async endTurn(): Promise<void> {
    const s = this.s;
    if (!s || this.busy || s.winner || !$('sheet').hidden) return;
    this.busy = true;
    this.sel = null;
    this.sync();
    sound('turn');
    const home = { ...this.board.target };
    let wandered = false, shown = 0;
    this.rush = false;
    const mineBefore = new Set(unitsOf(s, this.me).map((u) => u.id));
    for (const id of s.order) {
      if (id === this.me || !tribeOf(s, id).alive || s.winner) continue;
      this.setHint({ text: `${TRIBES[id].name} are moving. Tap to speed up.` });
      beginTurn(s, id);
      let slice = performance.now();
      for (const _ of aiTurn(s, id)) {
        void _;
        const events = drain();
        const at = this.board.concerns(events);
        // The camera only leaves where you are looking when something happens to you.
        const far = at && !this.board.onScreen(at.r, at.c);
        if (at && (!far || this.touchesMe(events, mineBefore))) {
          if (far) { wandered = true; await this.board.glide(at.r, at.c, 220); }
          this.board.hurry = this.rush ? 5 : shown > 8 ? 2 : 1;
          shown++;
          await this.show(events, 1.5);
        } else {
          for (const e of events) if (e.t === 'news' && e.loud) this.toast(e.text, e.tribe, true);
          this.board.syncUnits();
          if (performance.now() - slice > 24) { await pause(0); slice = performance.now(); }
        }
        if (s.winner) break;
      }
      await this.show(drain(), 1.5);
    }
    this.board.hurry = 1;
    if (!s.winner) {
      const turn = s.turn;
      endRound(s);
      const events = drain();
      const flip = events.find((e) => e.t === 'tide');
      if (flip) this.toast(s.tide === 'high' ? 'High tide. The flats are underwater.' : 'Low tide. The flats are dry.', null, true);
      await this.show(events, 1);
      checkVictory(s);
      if (!s.winner) {
        beginTurn(s, this.me);
        if (s.turn !== turn && !flip) this.toast(s.maxTurns && s.turn === s.maxTurns ? 'Last turn' : `Turn ${s.turn}`, this.me, true);
        sound('turn');
      }
    }
    if (wandered && !s.winner) void this.board.glide(home.z, home.x);
    this.board.refresh();
    this.busy = false;
    await this.afterAction();
  }

  /* ----------------------------------------------------------------- hud */

  private sync(): void {
    const s = this.s;
    if (!s) return;
    const me = tribeOf(s, this.me);
    $('h-score').textContent = score(s, this.me).toLocaleString();
    $('h-stars').textContent = String(me.stars);
    $('h-income').textContent = `+${income(s, this.me)}`;
    $('h-turn').textContent = s.maxTurns ? `${s.turn}/${s.maxTurns}` : String(s.turn);
    const tide = $('h-tide');
    tide.className = `tide ${s.tide}${s.tideLeft === 1 ? ' soon' : ''}`;
    tide.innerHTML = `<b>${s.tide === 'low' ? 'Low tide' : 'High tide'}</b><span>${[1, 2, 3].map((i) => `<i class="${i <= s.tideLeft ? 'on' : ''}"></i>`).join('')}</span>`;
    tide.setAttribute('aria-label', `${s.tide} tide, turns in ${rounds(s.tideLeft)}`);

    const ready = this.busy ? 0 : unitsOf(s, this.me).filter((u) => isReady(s, u)).length;
    $('next-count').hidden = !ready;
    $('next-count').textContent = String(ready);
    const can = TECH_IDS.some((t) => canLearn(s, this.me, t) && me.stars >= techCost(s, this.me, t));
    $('tech-dot').hidden = !can;
    $('tech-dot').textContent = '!';
    for (const b of ['b-next', 'b-end', 'b-tech', 'b-menu']) $<HTMLButtonElement>(b).disabled = this.busy;
    const hint = this.busy ? null : this.hint();
    $('b-end').classList.toggle('done', !this.busy && !hint?.at);
    this.setHint(this.sel || !hint ? null : hint);
    this.panel();
  }

  private current: Hint | null = null;
  private setHint(h: Hint | null): void {
    this.current = h;
    const e = $('hint');
    e.textContent = h?.text ?? '';
    e.classList.toggle('warn', !!h?.warn);
  }
  private followHint(): void {
    const h = this.current;
    if (this.busy) this.rush = true;
    if (!h?.at || this.busy) return;
    this.select(h.unit !== undefined ? { kind: 'unit', id: h.unit } : { kind: 'tile', ...h.at });
    void this.board.glide(h.at.r, h.at.c);
  }

  /** The single most useful thing left to do. Tapping it goes there. */
  private hint(): Hint {
    const s = this.s!;
    const me = tribeOf(s, this.me);
    const mine = unitsOf(s, this.me);
    const pos = (x: { r: number; c: number }) => ({ r: x.r, c: x.c });
    const claim = mine.find((u) => canCapture(s, u));
    if (claim) return { text: `${unitName(claim, s)} can claim ${canCapture(s, claim)!.name}`, at: pos(claim), unit: claim.id };
    if (s.tide === 'low' && s.tideLeft === 1 && this.me !== 'wild' && !me.techs.includes('tidelore')) {
      const wet = mine.filter((u) => tileAt(s, u.r, u.c)!.terrain === 'flat');
      const go = wet.find((u) => isReady(s, u));
      if (go) return { text: `The tide comes in after this turn. Get your ${unitName(go, s)} off the flats.`, warn: true, at: pos(go), unit: go.id };
    }
    const waiting = mine.find((u) => { const x = tileAt(s, u.r, u.c)!; return x.city !== null && s.cities[x.city].tribe !== this.me && (u.moved || u.attacked); });
    const food = s.tiles.find((t) => ownerOf(s, t) === this.me && tileActions(s, this.me, t).some((a) => a.chk.ok && a.chk.pop));
    const ready = mine.find((u) => isReady(s, u) && !u.moved);
    if (ready && s.turn <= 4) return { text: s.turn === 1 ? `Tap your ${unitName(ready, s)}, then a blue dot` : `Move your ${unitName(ready, s)}. Camps are waiting to be claimed.`, at: pos(ready), unit: ready.id };
    if (food) {
      const a = tileActions(s, this.me, food).find((x) => x.chk.ok && x.chk.pop)!;
      const what = a.act === 'harvest' ? RESOURCES[food.resource!].verb : `Build a ${BUILDINGS[a.act as 'mine'].name.toLowerCase()}`;
      return { text: `${what} to grow ${s.cities[food.owner!].name}`, at: pos(food) };
    }
    if (ready) return { text: `Your ${unitName(ready, s)} can still move`, at: pos(ready), unit: ready.id };
    const town = citiesOf(s, this.me).find((c) => TRAINABLE.some((r) => canTrain(s, c, r).ok));
    if (town) return { text: `${town.name} has room for another unit`, at: pos(town) };
    if (waiting) return { text: 'Hold there until next turn to claim it. End your turn.' };
    return { text: 'All done. End your turn.' };
  }

  /* --------------------------------------------------------------- panel */

  private panel(): void {
    const s = this.s!, p = $('panel'), m = this.board.marks;
    m.moves = [];
    m.hits = [];
    m.sel = null;
    p.hidden = !this.sel || this.busy;
    this.board.inset = p.hidden ? 130 : 230;
    if (p.hidden) return;
    p.innerHTML = '';
    const acts = el('div', 'acts');
    if (this.sel!.kind === 'unit') {
      const u = s.units[this.sel!.id];
      if (!u) { p.hidden = true; return; }
      m.sel = { r: u.r, c: u.c };
      this.unitPanel(p, acts, u);
    } else if (this.sel!.kind === 'tile') {
      const t = tileAt(s, this.sel!.r, this.sel!.c)!;
      m.sel = { r: t.r, c: t.c };
      if (t.city !== null) this.townPanel(p, acts, s.cities[t.city]);
      else this.tilePanel(p, acts, t);
    }
    if (acts.childElementCount) p.append(acts);
  }

  private head(p: HTMLElement, img: string, title: string, lines: string): void {
    const h = el('div', 'p-head', `<img src="${img}" alt=""><div><h2>${title}</h2>${lines}</div>`);
    const x = el('button', 'x', '×');
    x.setAttribute('aria-label', 'Close');
    x.onclick = () => this.select(null);
    h.append(x);
    p.append(h);
  }

  private action(acts: HTMLElement, o: { img?: string; icon?: string; label: string; cost?: number; why?: string; tech?: TechId; main?: boolean; run: () => void }): void {
    const b = el('button', `act${o.why ? ' off' : ''}${o.tech ? ' locked' : ''}${o.main ? ' main' : ''}`,
      `<span class="pic">${o.img ? `<img src="${o.img}" alt="">` : o.icon}</span><span>${o.label}</span>${o.cost ? `<span class="cost"><i class="star"></i>${o.cost}</span>` : ''}`);
    b.onclick = () => {
      if (o.tech) return this.tech(o.tech);
      if (o.why) { sound('no'); return this.toast(o.why); }
      o.run();
    };
    acts.append(b);
  }

  private unitPanel(p: HTMLElement, acts: HTMLElement, u: Unit): void {
    const s = this.s!, m = this.board.marks, st = stats(s, u), bonus = defenseBonus(s, u), mine = u.tribe === this.me;
    const img = u.boat ? pics.boatPic(u.tribe, has(s, u.tribe, 'navigation')) : pics.unitPic(u.tribe, u.role);
    const nums = `<div class="nums"><span>Health <b>${u.hp}/${u.maxHp}</b></span><span>Attack <b>${st.atk}</b></span><span>Defence <b>${st.def}${bonus.mult !== 1 ? ` ×${bonus.mult}` : ''}</b></span><span>Moves <b>${st.move}</b></span>${st.range > 1 ? `<span>Range <b>${st.range}</b></span>` : ''}</div>`;
    const note = bonus.why || (u.boat ? BOATS[has(s, u.tribe, 'navigation') ? 1 : 0].desc : ROLES[u.role].desc);
    this.head(p, img, `${unitName(u, s)}${mine ? '' : `, ${TRIBES[u.tribe].short}`}`, `${nums}<p>${note}${u.veteran ? ' Veteran.' : ''}</p>`);
    if (!mine) return;
    const flood = s.tide === 'low' && s.tideLeft === 1 && u.tribe !== 'wild' && !has(s, u.tribe, 'tidelore');
    for (const k of reach(s, u).keys()) {
      const t = s.tiles[k];
      m.moves.push({ r: t.r, c: t.c, risky: flood && t.terrain === 'flat' });
    }
    for (const x of targets(s, u)) {
      const v = preview(s, u, x);
      m.hits.push({ r: x.r, c: x.c, kills: v.kills, label: v.kills ? 'KO' : v.take ? `-${v.deal} / you -${v.take}` : `-${v.deal}` });
    }
    const city = canCapture(s, u);
    if (city) this.action(acts, { icon: ICONS.flag, label: `Claim ${city.name}`, main: true, run: () => void this.run(() => capture(s, u)) });
    if (canHeal(u)) this.action(acts, { icon: ICONS.heal, label: 'Rest and heal', run: () => void this.run(() => heal(s, u)) });
    const t = tileAt(s, u.r, u.c)!;
    if (t.city !== null && s.cities[t.city].tribe === this.me) this.action(acts, { icon: ICONS.town, label: 'Town', run: () => this.select({ kind: 'tile', r: u.r, c: u.c }) });
    else for (const a of tileActions(s, this.me, t)) if (a.chk.ok && ownerOf(s, t) === this.me) { this.action(acts, { icon: ICONS.town, label: 'Work this land', run: () => this.select({ kind: 'tile', r: u.r, c: u.c }) }); break; }
    if (!u.moved && !u.attacked && u.role !== 'hero') {
      this.action(acts, { icon: ICONS.leave, label: 'Send home', run: () => this.confirm(`Send this ${unitName(u, s)} home?`, `You get ${Math.floor(ROLES[u.role].cost / 2)} supplies back.`, 'Send home', () => void this.run(() => disband(s, u))) });
    }
  }

  private townPanel(p: HTMLElement, acts: HTMLElement, c: City): void {
    const s = this.s!;
    if (!c.tribe) {
      return this.head(p, pics.townPic(c), c.name, '<p>Unclaimed camp. Move a unit here, then claim it on your next turn.</p>');
    }
    const mine = c.tribe === this.me;
    const facts = [`Level <b>${c.level}</b>`, `Growth <b>${c.pop}/${popNeeded(c)}</b>`];
    if (mine) facts.push(`Income <b>${cityIncome(s, c)}</b>`, `Units <b>${garrison(s, c)}/${capacity(c)}</b>`);
    const extra = [c.woodshed && 'Woodshed', c.stockade && 'Stockade', c.connected && 'Trail to HQ', c.landmarks && 'Landmark'].filter(Boolean).join(', ');
    this.head(p, pics.townPic(c), c.name, `<div class="nums">${facts.map((f) => `<span>${f}</span>`).join('')}</div><p>${besieged(s, c) ? 'A rival is in town. No income until they leave.' : mine ? extra : `Held by ${TRIBES[c.tribe].name}. ${c.stockade ? 'Stockade: four times the defence.' : ''}`}</p>`);
    if (!mine) return;
    for (const role of TRAINABLE) {
      const chk = canTrain(s, c, role);
      this.action(acts, { img: pics.unitPic(this.me, role), label: TRIBES[this.me].units[role], cost: chk.cost, why: chk.why, tech: chk.tech, run: () => void this.run(() => train(s, c, role)) });
    }
  }

  private tilePanel(p: HTMLElement, acts: HTMLElement, t: Tile): void {
    const s = this.s!, biome = t.biome;
    const [name, note] = TERRAIN_NAMES[t.terrain];
    let title = name, text = note, img = pics.terrainPic(t.terrain, biome);
    if (t.building) {
      title = BUILDINGS[t.building].name;
      const near = BUILDINGS[t.building].near;
      text = near ? `Grows the town by 1 for each ${near.map((b) => BUILDINGS[b].name.toLowerCase()).join(' or ')} next to it.` : t.building === 'dock' ? 'Move a unit here to put it on the water.' : 'Built and working.';
      img = pics.buildingPic(t.building, ownerOf(s, t) ?? this.me);
    } else if (t.resource) {
      title = RESOURCES[t.resource].name;
      img = pics.resourcePic(t.resource);
      const o = ownerOf(s, t);
      text = o === this.me ? `In ${s.cities[t.owner!].name}.` : o ? `Belongs to ${TRIBES[o].name}.` : 'Outside your borders. Claim a town nearby to use it.';
    } else if (t.cache) {
      title = t.terrain === 'flat' ? 'Wreck on the flats' : 'Abandoned camp';
      text = 'First unit here gets whatever is inside.';
      img = t.terrain === 'flat' ? pics.wreckPic() : pics.cachePic();
    }
    this.head(p, img, title, `<p>${text}</p>`);
    for (const { act, chk } of tileActions(s, this.me, t)) {
      const o = { cost: chk.cost, why: chk.why, tech: chk.tech, run: () => void this.run(() => work(s, this.me, t, act)) };
      if (act === 'harvest') this.action(acts, { ...o, img: pics.resourcePic(t.resource!), label: `${RESOURCES[t.resource!].verb}, +${chk.pop}` });
      else if (act === 'trail') this.action(acts, { ...o, img: pics.terrainPic('trail', biome), label: 'Cut a trail' });
      else if (act === 'clear') this.action(acts, { ...o, icon: ICONS.axe, label: 'Clear for 2 supplies' });
      else this.action(acts, { ...o, img: pics.buildingPic(act, this.me), label: `${BUILDINGS[act].name}, +${BUILDINGS[act].near ? countNear(s, this.me, t, act) : chk.pop}` });
    }
  }

  /* -------------------------------------------------------------- sheets */

  private toast(text: string, tribe: TribeId | null = null, big = false): void {
    const box = $('toasts');
    if ([...box.children].some((x) => x.textContent === text)) return;
    while (box.childElementCount > 1) box.firstElementChild!.remove();
    const t = el('div', `toast${big ? ' big' : ''}`);
    t.textContent = text;
    if (tribe) t.style.setProperty('--c', TRIBES[tribe].color);
    box.append(t);
    setTimeout(() => t.remove(), big && text.length < 24 ? 1500 : 1600 + text.length * 40);
  }

  private open(title: string, must = false): HTMLElement {
    const sh = $('sheet');
    sh.innerHTML = '';
    if (must) sh.dataset.must = '1';
    else delete sh.dataset.must;
    const box = el('div', 'sign');
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-label', title);
    if (title) {
      const h = el('div', 's-head', `<h2>${title}</h2>`);
      if (!must) {
        const x = el('button', 'x', '×');
        x.setAttribute('aria-label', 'Close');
        x.onclick = () => this.closeSheet();
        h.append(x);
      }
      box.append(h);
    }
    sh.append(box);
    sh.hidden = false;
    return box;
  }
  private closeSheet(): void { $('sheet').hidden = true; this.sync(); }

  private confirm(title: string, text: string, yes: string, run: () => void): void {
    const b = this.open(title), row = el('div', 'btns');
    b.append(el('p', '', text));
    const no = el('button', 'btn alt', 'Keep'), ok = el('button', 'btn', yes);
    no.onclick = () => this.closeSheet();
    ok.onclick = () => { this.closeSheet(); run(); };
    row.append(no, ok);
    b.append(row);
  }

  private tech(focus?: TechId): void {
    const s = this.s!;
    if (this.busy) return;
    const me = tribeOf(s, this.me);
    const box = this.open('Skills');
    box.querySelector('h2')!.after(el('span', 'purse', `<i class="star"></i>${me.stars}`));
    const detail = el('div', 'detail');
    const nodes = new Map<TechId, HTMLElement>();
    const show = (id: TechId) => {
      for (const [k, n] of nodes) n.setAttribute('aria-pressed', String(k === id));
      const t = TECHS[id], cost = techCost(s, this.me, id), got = me.techs.includes(id), open = canLearn(s, this.me, id);
      detail.innerHTML = `<div class="line"><img src="${pics.techPic(t.unlocks, this.me, id)}" alt=""><div><h3>${t.name}</h3><p>${t.desc}</p></div></div>`;
      const b = el('button', 'btn') as HTMLButtonElement;
      b.disabled = got || !open || me.stars < cost;
      b.innerHTML = got ? 'Known' : !open ? `Learn ${TECHS[t.parent!].name} first` : me.stars < cost ? `Costs ${cost}, you have ${me.stars}` : `Learn for <i class="star"></i>${cost}`;
      b.onclick = () => {
        if (!learn(s, this.me, id)) return;
        sound('tech');
        this.save();
        this.board.refresh();
        this.tech(id);
      };
      detail.append(b);
    };
    for (const root of TECH_ROOTS) {
      const br = el('div', 'branch');
      const put = (id: TechId, col: number, row: number) => {
        const t = TECHS[id], got = me.techs.includes(id), open = canLearn(s, this.me, id), cost = techCost(s, this.me, id);
        const n = el('button', `node t${t.tier}${col === 2 && row > 1 ? ' second' : ''}${got ? ' have' : open ? ' open' : ''}${open && me.stars >= cost ? ' buy' : ''}`,
          `<img src="${pics.techPic(t.unlocks, this.me, id)}" alt=""><span>${t.name}</span>${got ? '' : `<small><i class="star"></i>${cost}</small>`}`);
        n.style.gridArea = `${row} / ${col}`;
        n.onclick = () => { sound('tap'); show(id); };
        nodes.set(id, n);
        br.append(n);
      };
      put(root, 1, 1);
      const kids = TECH_IDS.filter((x) => TECHS[x].parent === root)
        .sort((a, b) => Number(TECH_IDS.some((x) => TECHS[x].parent === b)) - Number(TECH_IDS.some((x) => TECHS[x].parent === a)));
      kids.forEach((k, i) => {
        put(k, 2, i + 1);
        const next = TECH_IDS.find((x) => TECHS[x].parent === k);
        if (next) put(next, 3, i + 1);
      });
      box.append(br);
    }
    box.append(detail);
    const best = focus ?? TECH_IDS.filter((x) => canLearn(s, this.me, x)).sort((a, b) => techCost(s, this.me, a) - techCost(s, this.me, b))[0] ?? 'foraging';
    show(best);
    if (focus) nodes.get(focus)!.scrollIntoView({ block: 'center' });
  }

  private reward(c: City): void {
    const s = this.s!, level = c.pending[0];
    const box = this.open('', true);
    box.append(el('div', 'end', `<h2>${c.name}</h2><p>Reached level ${level}. Choose one.</p>`));
    const row = el('div', 'picks');
    for (const id of rewardsFor(level)) {
      const d = REWARDS[id as RewardId];
      const name = id === 'hero' ? TRIBES[this.me].units.hero : d.name;
      const b = el('button', 'pick', `<img src="${pics.rewardPic(id, this.me)}" alt=""><b>${name}</b><span>${d.desc}</span>`);
      b.onclick = () => { $('sheet').hidden = true; void this.run(() => takeReward(s, c, id)); };
      row.append(b);
    }
    box.append(row);
    sound('level');
    if (!this.board.onScreen(c.r, c.c)) void this.board.glide(c.r, c.c);
  }

  private ranking(): HTMLElement {
    const s = this.s!, list = el('div', 'rank');
    for (const id of [...s.order].sort((a, b) => score(s, b) - score(s, a))) {
      const t = tribeOf(s, id), known = id === this.me || this.met.includes(id) || !!s.winner, n = citiesOf(s, id).length;
      const row = el('div', t.alive ? '' : 'out', `<img src="${pics.unitPic(id, known ? 'grunt' : 'grunt')}" alt="" ${known ? '' : 'style="filter:brightness(0) opacity(.5)"'}><span>${known ? TRIBES[id].name : 'Not met yet'}${id === this.me ? ' (you)' : ''}<small>${t.alive ? `${n} town${n === 1 ? '' : 's'}, ${t.kills} won in fights` : 'Gone from the Sound'}</small></span><b>${score(s, id).toLocaleString()}</b>`);
      row.style.setProperty('--c', known ? TRIBES[id].color : '#777777');
      list.append(row);
    }
    return list;
  }

  private menu(): void {
    if (this.busy) return;
    const s = this.s!, box = this.open(s.config.mode === 'perfection' ? 'Best score wins' : 'Hold every HQ');
    box.append(this.ranking());
    const how = el('button', 'btn alt', 'How to play'), snd = el('button', 'btn alt', soundOn() ? 'Sound is on' : 'Sound is off'), quit = el('button', 'btn alt', 'Leave to title');
    how.onclick = () => this.how();
    snd.onclick = () => { snd.textContent = toggleSound() ? 'Sound is on' : 'Sound is off'; wake(); sound('tap'); };
    quit.onclick = () => { this.save(); this.showTitle(); };
    const row = el('div', 'btns');
    row.append(snd, how);
    box.append(row, quit);
  }

  private how(): void {
    const t = this.me, box = this.open('How to play'), h = el('div', 'how');
    const line = (img: string, text: string) => h.append(el('div', '', `<img src="${img}" alt=""><span>${text}</span>`));
    line(pics.unitPic(t, 'grunt'), '<b>Move.</b> Tap a unit, then a blue dot. Red squares are fights, with the result shown before you commit.');
    line(pics.townPic({ id: 0, name: '', r: 0, c: 0, tribe: null, capitalOf: null, level: 1, pop: 0, woodshed: false, stockade: false, landmarks: 0, connected: false, pending: [] }), '<b>Claim.</b> Start a turn standing on a camp or rival town and you can take it.');
    line(pics.resourcePic('deer'), '<b>Grow.</b> Work the land inside your borders. Bigger towns earn more, support more units, and give you a choice of reward.');
    line(pics.terrainPic('flat', t), '<b>Watch the tide.</b> It turns every three rounds. Low tide is a bridge with crab and wrecks on it. High tide sweeps off anyone who stayed.');
    line(pics.unitPic(t, 'shooter'), '<b>Learn.</b> Skills open new food, new units and new ground. Each one costs more as you gain towns.');
    line(pics.terrainPic('forest', t), '<b>Use the ground.</b> Spruce and mountains stop a move, and with the right skill they shelter you. So do towns.');
    box.append(h);
  }

  private gameOver(): void {
    const s = this.s!, won = s.winner === this.me, box = this.open('', true);
    sound(won ? 'win' : 'lose');
    box.append(el('div', 'end', `<img src="${pics.unitPic(s.winner!, 'hero')}" alt=""><h2>${won ? 'The Sound is yours' : `${TRIBES[s.winner!].name} win`}</h2><p>${s.winReason}.</p>`), this.ranking());
    const again = el('button', 'btn', 'Play again'), title = el('button', 'btn alt', 'Change setup');
    again.onclick = () => { $('sheet').hidden = true; this.met = []; this.enter(newGame({ ...s.config, seed: undefined })); };
    title.onclick = () => this.showTitle();
    box.append(again, title);
    this.save();
  }
}

const rounds = (n: number) => (n === 1 ? '1 round' : `${n} rounds`);
