import { runAiTurn } from '../ai/ai';
import {
  getTribeUnits,
  MAP_PRESETS,
  TECHS,
  TERRAINS,
  TRIBE_ORDER,
  TRIBES,
  UNITS,
  WEATHERS,
} from '../data/catalog';
import { createNewGame } from '../engine/mapgen';
import {
  advanceRound,
  attackUnit,
  buyTech,
  canCaptureSite,
  canHarvestTile,
  canTrainUnit,
  captureSite,
  getAttackableEnemies,
  getReachableTiles,
  getSiteAt,
  getTribeIncome,
  getTribeScore,
  getUnitAt,
  harvestTile,
  healUnit,
  moveUnit,
  previewCombat,
  startTribeTurn,
  trainUnit,
} from '../engine/rules';
import type {
  GameConfig,
  GameMode,
  GameState,
  MapPresetId,
  TechId,
  Unit,
} from '../engine/types';
import { IsoRenderer } from '../render/renderer';
import { getUnitPortraitUrl } from '../render/sprites';

function byId<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing DOM element #${id}`);
  return el as T;
}

export class GameController {
  private state: GameState | null = null;
  private renderer: IsoRenderer;
  private toastTimer: number | null = null;
  private readyUnitCycleIdx = 0;

  private draftConfig: GameConfig = {
    humanTribe: 'family',
    mapPreset: 'kruzof_kupreanof',
    mode: 'domination',
  };

  // Multi-pointer pan & pinch-to-zoom state
  private activePointers = new Map<number, { x: number; y: number }>();
  private isDragging = false;
  private dragMoved = false;
  private dragStartX = 0;
  private dragStartY = 0;
  private camStartX = 0;
  private camStartY = 0;
  private lastPinchDist = 0;

  private canvas: HTMLCanvasElement;

  constructor() {
    this.canvas = byId<HTMLCanvasElement>('game-canvas');
    this.renderer = new IsoRenderer(this.canvas);
    this.bindUI();
    this.renderSetupModal();
    this.startLoop();
  }

  private startLoop(): void {
    const tick = (now: number) => {
      if (this.state) {
        this.renderer.render(this.state, now);
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  private isAnyModalOpen(): boolean {
    const modals = ['modal-setup', 'modal-tech', 'modal-scores', 'modal-help', 'modal-gameover'];
    return modals.some((id) => !byId(id).classList.contains('hidden'));
  }

  private closeNonFatalModals(): boolean {
    let closed = false;
    for (const id of ['modal-tech', 'modal-scores', 'modal-help']) {
      const el = byId(id);
      if (!el.classList.contains('hidden')) {
        el.classList.add('hidden');
        closed = true;
      }
    }
    if (!closed && this.state) {
      const setup = byId('modal-setup');
      if (!setup.classList.contains('hidden')) {
        setup.classList.add('hidden');
        closed = true;
      }
    }
    return closed;
  }

  private bindUI(): void {
    window.addEventListener('resize', () => this.renderer.resize());

    // Canvas pointer controls (drag-to-pan, tap-to-act, pinch-to-zoom, hover preview)
    this.canvas.addEventListener('pointerdown', (e) => {
      this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      this.canvas.setPointerCapture(e.pointerId);

      if (this.activePointers.size === 1) {
        this.isDragging = true;
        this.dragMoved = false;
        this.dragStartX = e.clientX;
        this.dragStartY = e.clientY;
        this.camStartX = this.renderer.camera.panX;
        this.camStartY = this.renderer.camera.panY;
      } else if (this.activePointers.size === 2) {
        this.dragMoved = true;
        this.lastPinchDist = this.getPinchDistance();
      }
    });

    this.canvas.addEventListener('pointermove', (e) => {
      if (this.activePointers.has(e.pointerId)) {
        this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      }

      if (this.activePointers.size === 2) {
        const dist = this.getPinchDistance();
        if (this.lastPinchDist > 0 && dist > 0) {
          const factor = dist / this.lastPinchDist;
          const pts = [...this.activePointers.values()];
          const rect = this.canvas.getBoundingClientRect();
          const midX = (pts[0].x + pts[1].x) / 2 - rect.left;
          const midY = (pts[0].y + pts[1].y) / 2 - rect.top;
          this.renderer.zoomAt(factor, midX, midY);
        }
        this.lastPinchDist = dist;
        return;
      }

      if (this.isDragging) {
        const dx = e.clientX - this.dragStartX;
        const dy = e.clientY - this.dragStartY;
        if (Math.hypot(dx, dy) > 6) {
          this.dragMoved = true;
        }
        this.renderer.camera.panX = this.camStartX + dx;
        this.renderer.camera.panY = this.camStartY + dy;
        return;
      }

      // Hover tile highlight on desktop pointer move
      if (this.state && e.pointerType === 'mouse') {
        const rect = this.canvas.getBoundingClientRect();
        const hit = this.renderer.screenToGrid(
          this.state,
          e.clientX - rect.left,
          e.clientY - rect.top,
        );
        const human = this.state.config.humanTribe;
        this.renderer.hoveredTile =
          hit && this.state.tribes[human].revealed[hit.r][hit.c] ? hit : null;
      }
    });

    const endPointer = (e: PointerEvent) => {
      const wasSingle = this.activePointers.size === 1;
      this.activePointers.delete(e.pointerId);
      if (this.activePointers.size < 2) {
        this.lastPinchDist = 0;
      }
      if (!this.isDragging) return;
      if (this.activePointers.size === 0) {
        this.isDragging = false;
        if (wasSingle && !this.dragMoved) {
          const rect = this.canvas.getBoundingClientRect();
          this.handleCanvasTap(e.clientX - rect.left, e.clientY - rect.top);
        }
      }
    };

    this.canvas.addEventListener('pointerup', endPointer);
    this.canvas.addEventListener('pointercancel', endPointer);
    this.canvas.addEventListener('pointerleave', () => {
      this.renderer.hoveredTile = null;
    });

    this.canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        const rect = this.canvas.getBoundingClientRect();
        const factor = e.deltaY < 0 ? 1.12 : 0.89;
        this.renderer.zoomAt(factor, e.clientX - rect.left, e.clientY - rect.top);
      },
      { passive: false },
    );

    // Camera rail buttons
    byId('btn-zoom-in').addEventListener('click', () => this.renderer.zoomAt(1.18));
    byId('btn-zoom-out').addEventListener('click', () => this.renderer.zoomAt(0.84));
    byId('btn-zoom-center').addEventListener('click', () => this.centerOnHumanCapital());

    // HUD & Dock buttons
    byId('btn-next-unit').addEventListener('click', () => this.selectNextReadyUnit());
    byId('btn-end-turn').addEventListener('click', () => this.handleEndTurn());
    byId('btn-tech').addEventListener('click', () => this.openTechModal());
    byId('btn-close-tech').addEventListener('click', () =>
      byId('modal-tech').classList.add('hidden'),
    );
    byId('btn-scores').addEventListener('click', () => this.openScoresModal());
    byId('btn-close-scores').addEventListener('click', () =>
      byId('modal-scores').classList.add('hidden'),
    );
    byId('btn-help').addEventListener('click', () =>
      byId('modal-help').classList.remove('hidden'),
    );
    byId('btn-close-help').addEventListener('click', () =>
      byId('modal-help').classList.add('hidden'),
    );
    byId('btn-new').addEventListener('click', () => {
      byId('modal-setup').classList.remove('hidden');
    });
    byId('btn-play-again').addEventListener('click', () => {
      byId('modal-gameover').classList.add('hidden');
      byId('modal-setup').classList.remove('hidden');
    });
    byId('btn-start-match').addEventListener('click', () => this.startNewMatch());

    // Interactive Tide & Weather pills
    byId('hud-tide').addEventListener('click', () => {
      if (!this.state) return;
      this.showToast(
        this.state.tide === 'low'
          ? `🦀 Low Tide (${this.state.turnsUntilTideShift}t left): Land units & Bears cross Mud Flats.`
          : `🌊 High Tide (${this.state.turnsUntilTideShift}t left): Mud Flats flooded — Boats & Salmon cross.`,
      );
    });

    byId('hud-weather').addEventListener('click', () => {
      if (!this.state) return;
      const w = WEATHERS[this.state.weather];
      this.showToast(`${w.icon} ${w.name}: ${w.desc}`);
    });

    // Click backdrop to close info modals
    for (const id of ['modal-tech', 'modal-scores', 'modal-help']) {
      const backdrop = byId(id);
      backdrop.addEventListener('click', (e) => {
        if (e.target === backdrop) backdrop.classList.add('hidden');
      });
    }

    // Intuitive keyboard shortcuts
    window.addEventListener('keydown', (e) => this.handleKeyDown(e));
  }

  private getPinchDistance(): number {
    const pts = [...this.activePointers.values()];
    if (pts.length < 2) return 0;
    return Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
  }

  private handleKeyDown(e: KeyboardEvent): void {
    if (e.key === 'Escape') {
      if (!this.closeNonFatalModals() && this.state) {
        this.state.selectedTile = null;
        this.syncUI();
      }
      return;
    }

    if (!this.state) return;

    if (this.isAnyModalOpen()) {
      if (e.key.toLowerCase() === 't' && !byId('modal-tech').classList.contains('hidden')) {
        byId('modal-tech').classList.add('hidden');
      } else if (
        e.key.toLowerCase() === 's' &&
        !byId('modal-scores').classList.contains('hidden')
      ) {
        byId('modal-scores').classList.add('hidden');
      } else if (e.key === '?' && !byId('modal-help').classList.contains('hidden')) {
        byId('modal-help').classList.add('hidden');
      }
      return;
    }

    const panStep = 52;
    switch (e.key) {
      case 'Tab':
      case 'n':
      case 'N':
        e.preventDefault();
        this.selectNextReadyUnit();
        break;
      case ' ':
      case 'Enter':
        e.preventDefault();
        this.handleEndTurn();
        break;
      case 't':
      case 'T':
        this.openTechModal();
        break;
      case 's':
      case 'S':
        this.openScoresModal();
        break;
      case 'h':
      case 'H':
        this.centerOnHumanCapital();
        break;
      case '?':
        byId('modal-help').classList.remove('hidden');
        break;
      case '+':
      case '=':
        this.renderer.zoomAt(1.15);
        break;
      case '-':
      case '_':
        this.renderer.zoomAt(0.86);
        break;
      case 'ArrowUp':
      case 'w':
      case 'W':
        this.renderer.camera.panY += panStep;
        break;
      case 'ArrowDown':
        this.renderer.camera.panY -= panStep;
        break;
      case 'ArrowLeft':
      case 'a':
      case 'A':
        this.renderer.camera.panX += panStep;
        break;
      case 'ArrowRight':
      case 'd':
      case 'D':
        this.renderer.camera.panX -= panStep;
        break;
    }
  }

  private getReadyHumanUnits(): Unit[] {
    if (!this.state) return [];
    const human = this.state.config.humanTribe;
    return Object.values(this.state.units).filter((u) => {
      if (u.tribe !== human) return false;
      const canMove = !u.moved && getReachableTiles(this.state!, u).length > 0;
      const canAtk = !u.attacked && getAttackableEnemies(this.state!, u).length > 0;
      const canCap = canCaptureSite(this.state!, u) !== null;
      return canMove || canAtk || canCap;
    });
  }

  private selectNextReadyUnit(): void {
    const state = this.state;
    if (!state || state.winner) return;
    const ready = this.getReadyHumanUnits();
    if (ready.length === 0) {
      this.showToast('All units have acted — press Space or End → to finish turn.');
      return;
    }
    this.readyUnitCycleIdx = this.readyUnitCycleIdx % ready.length;
    const unit = ready[this.readyUnitCycleIdx];
    this.readyUnitCycleIdx = (this.readyUnitCycleIdx + 1) % ready.length;
    state.selectedTile = { r: unit.r, c: unit.c };
    this.renderer.centerOnTile(state, unit.r, unit.c);
    this.syncUI();
  }

  private renderSetupModal(): void {
    const tribesWrap = byId('setup-tribes');
    tribesWrap.innerHTML = '';
    for (const id of TRIBE_ORDER) {
      const t = TRIBES[id];
      const portraitUrl = getUnitPortraitUrl(t.starterUnitId, id);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `tribe-card ${this.draftConfig.humanTribe === id ? 'selected' : ''}`;
      btn.innerHTML = `
        <img class="tribe-portrait" src="${portraitUrl}" alt="${t.name}" />
        <div class="tribe-card-body">
          <div class="tribe-card-head">
            <span>${t.name}</span>
            <span style="color:${t.accent};font-size:11px;">${t.siteName}</span>
          </div>
          <div class="tribe-card-desc">
            <strong style="color:#86efac;">+</strong> ${t.strengths}<br/>
            <strong style="color:#fca5a5;">−</strong> ${t.weaknesses}
          </div>
        </div>
      `;
      btn.addEventListener('click', () => {
        this.draftConfig.humanTribe = id;
        this.renderSetupModal();
      });
      tribesWrap.appendChild(btn);
    }

    const mapsWrap = byId('setup-maps');
    mapsWrap.innerHTML = '';
    for (const id of Object.keys(MAP_PRESETS) as MapPresetId[]) {
      const m = MAP_PRESETS[id];
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `choice-btn ${this.draftConfig.mapPreset === id ? 'selected' : ''}`;
      btn.innerHTML = `<strong>${m.name}</strong><span>${m.desc}</span>`;
      btn.addEventListener('click', () => {
        this.draftConfig.mapPreset = id;
        this.renderSetupModal();
      });
      mapsWrap.appendChild(btn);
    }

    const modesWrap = byId('setup-modes');
    modesWrap.innerHTML = '';
    const modes: { id: GameMode; name: string; desc: string }[] = [
      {
        id: 'domination',
        name: 'Domination',
        desc: 'Capture all 4 Headquarters across Kruzof & Kupreanof.',
      },
      {
        id: 'perfection',
        name: 'Perfection (30 Turns)',
        desc: 'Build territory, tech, and coves for the highest score on Turn 30.',
      },
    ];
    for (const mode of modes) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `choice-btn ${this.draftConfig.mode === mode.id ? 'selected' : ''}`;
      btn.innerHTML = `<strong>${mode.name}</strong><span>${mode.desc}</span>`;
      btn.addEventListener('click', () => {
        this.draftConfig.mode = mode.id;
        this.renderSetupModal();
      });
      modesWrap.appendChild(btn);
    }
  }

  private startNewMatch(): void {
    this.state = createNewGame({ ...this.draftConfig });
    this.readyUnitCycleIdx = 0;
    byId('modal-setup').classList.add('hidden');
    byId('modal-gameover').classList.add('hidden');
    this.renderer.resize();
    this.renderer.camera.zoom = this.state.size >= 18 ? 0.85 : 1.08;
    this.centerOnHumanCapital();
    this.syncUI();
    this.showToast(
      `Started as ${TRIBES[this.state.config.humanTribe].name}! Tap your unit or press Tab to begin.`,
    );
  }

  private centerOnHumanCapital(): void {
    if (!this.state) return;
    const cap = Object.values(this.state.sites).find(
      (s) => s.owner === this.state!.config.humanTribe && s.isCapital,
    );
    if (cap) {
      this.renderer.centerOnTile(this.state, cap.r, cap.c);
    } else {
      const mid = Math.floor(this.state.size / 2);
      this.renderer.centerOnTile(this.state, mid, mid);
    }
  }

  private handleCanvasTap(sx: number, sy: number): void {
    const state = this.state;
    if (!state || state.winner) return;
    const hit = this.renderer.screenToGrid(state, sx, sy);
    if (!hit) {
      state.selectedTile = null;
      this.syncUI();
      return;
    }

    const human = state.config.humanTribe;
    if (!state.tribes[human].revealed[hit.r][hit.c]) {
      this.showToast('Unexplored Sitka mist — move a unit closer to reveal.');
      return;
    }

    // Check if we currently have a friendly unit selected and tapped a reachable/attackable tile
    const prevSel = state.selectedTile;
    const prevUnit = prevSel ? getUnitAt(state, prevSel.r, prevSel.c) : null;

    if (prevUnit && prevUnit.tribe === human && state.activeTribe === human) {
      const targetUnit = getUnitAt(state, hit.r, hit.c);
      if (targetUnit && targetUnit.tribe !== human) {
        const attackable = getAttackableEnemies(state, prevUnit);
        if (attackable.some((e) => e.id === targetUnit.id)) {
          attackUnit(state, prevUnit.id, targetUnit.id);
          state.selectedTile = state.units[prevUnit.id]
            ? { r: state.units[prevUnit.id].r, c: state.units[prevUnit.id].c }
            : { r: hit.r, c: hit.c };
          this.syncUI();
          this.checkGameOverUI();
          return;
        }
      }

      const reachable = getReachableTiles(state, prevUnit);
      if (reachable.some((p) => p.r === hit.r && p.c === hit.c)) {
        moveUnit(state, prevUnit.id, hit.r, hit.c);
        state.selectedTile = { r: hit.r, c: hit.c };
        this.syncUI();
        return;
      }
    }

    state.selectedTile = { r: hit.r, c: hit.c };
    this.syncUI();
  }

  private handleEndTurn(): void {
    const state = this.state;
    if (!state || state.winner) return;
    const human = state.config.humanTribe;

    for (const tribe of TRIBE_ORDER) {
      if (tribe === human) continue;
      if (!state.tribes[tribe].alive) continue;
      startTribeTurn(state, tribe);
      runAiTurn(state, tribe);
      if (state.winner) break;
    }

    if (!state.winner) {
      const prevTide = state.tide;
      advanceRound(state);
      if (!state.winner) {
        startTribeTurn(state, human);
        this.readyUnitCycleIdx = 0;
        if (state.tide !== prevTide) {
          this.showToast(
            state.tide === 'low'
              ? '🦀 LOW TIDE! Mud flats exposed for foot & bear crossings!'
              : '🌊 HIGH TIDE! Mud flats flooded — boats & salmon cross freely!',
          );
        } else if (state.log[0]) {
          this.showToast(state.log[0]);
        }
      }
    }

    this.syncUI();
    this.checkGameOverUI();
  }

  private syncUI(): void {
    const state = this.state;
    if (!state) return;
    const human = state.config.humanTribe;
    const tState = state.tribes[human];
    const tDef = TRIBES[human];
    const weather = WEATHERS[state.weather];

    byId('hud-turn').textContent =
      state.maxTurns > 0 ? `T${state.turn}/${state.maxTurns}` : `T${state.turn}`;

    const tideEl = byId('hud-tide');
    tideEl.textContent =
      state.tide === 'low'
        ? `🦀 Low ${state.turnsUntilTideShift}t`
        : `🌊 High ${state.turnsUntilTideShift}t`;
    tideEl.className = `pill pill-tide ${state.tide}`;

    const weatherEl = byId('hud-weather');
    weatherEl.textContent = weather.icon;
    weatherEl.title = `${weather.name}: ${weather.desc}`;

    byId('hud-tribe').textContent = `${tDef.icon} ${tDef.shortName}`;
    byId('hud-stars').innerHTML = `★ ${tState.supplies} <small>+${getTribeIncome(state, human)}</small>`;

    const ownedSites = Object.values(state.sites).filter((s) => s.owner === human).length;
    const ownedCaps = Object.values(state.sites).filter(
      (s) => s.owner === human && s.isCapital,
    ).length;
    byId('hud-sites').textContent = `${ownedSites} • ${ownedCaps}/4 HQ`;
    byId('hud-score').textContent = `${getTribeScore(state, human)} pts`;

    // Tech affordability indicator dot
    const canBuyAnyTech = (Object.keys(TECHS) as TechId[]).some(
      (tid) => !tState.techs.includes(tid) && tState.supplies >= TECHS[tid].cost,
    );
    byId('tech-dot').classList.toggle('hidden', !canBuyAnyTech);

    // Ready unit count & smart End Turn pulse
    const readyUnits = this.getReadyHumanUnits();
    const nextBtn = byId<HTMLButtonElement>('btn-next-unit');
    byId('ready-count').textContent = `${readyUnits.length}`;
    nextBtn.disabled = readyUnits.length === 0;
    byId('btn-end-turn').classList.toggle('ready-pulse', readyUnits.length === 0);

    this.renderDock();
  }

  private setSelectionAvatar(portraitUrl: string | null, fallbackIcon: string): void {
    const avatarEl = byId('sel-avatar');
    if (portraitUrl) {
      avatarEl.innerHTML = `<img src="${portraitUrl}" alt="" />`;
    } else {
      avatarEl.innerHTML = `<span class="sel-icon">${fallbackIcon}</span>`;
    }
  }

  private renderDock(): void {
    const state = this.state;
    if (!state) return;
    const human = state.config.humanTribe;
    const actionsEl = byId('dock-actions');
    actionsEl.innerHTML = '';

    if (!state.selectedTile) {
      this.setSelectionAvatar(null, '🧭');
      byId('sel-title').textContent = 'Sitka Sound';
      byId('sel-tag').textContent = state.tide === 'low' ? 'Low Tide' : 'High Tide';
      byId('sel-sub').textContent = 'Tap a unit or cove • Tab for next unit • ? for shortcuts';
      actionsEl.classList.add('hidden');
      return;
    }

    const { r, c } = state.selectedTile;
    const tile = state.grid[r][c];
    const terrain = TERRAINS[tile.terrain];
    const unit = getUnitAt(state, r, c);
    const site = getSiteAt(state, r, c);

    const islandLabel =
      tile.island === 'kruzof'
        ? 'Kruzof'
        : tile.island === 'kupreanof'
          ? 'Kupreanof'
          : tile.island === 'strait'
            ? 'Mud Flats'
            : 'Sound';

    if (unit) {
      const def = UNITS[unit.defId];
      const uTribe = TRIBES[unit.tribe];
      this.setSelectionAvatar(getUnitPortraitUrl(def.id, unit.tribe), def.icon);
      byId('sel-title').textContent = `${uTribe.shortName} ${def.name}`;
      byId('sel-tag').textContent = `HP ${unit.hp}/${unit.maxHp} • ATK ${def.attack} • MOV ${def.move}`;
      byId('sel-sub').textContent = `${islandLabel} • ${terrain.name} — ${def.desc}`;

      if (unit.tribe === human) {
        const capSite = canCaptureSite(state, unit);
        if (capSite) {
          actionsEl.appendChild(
            this.makeActionBtn(`⛺ Claim ${capSite.name}`, 'primary', false, () => {
              captureSite(state, unit.id);
              this.syncUI();
              this.checkGameOverUI();
            }),
          );
        }

        if (unit.hp < unit.maxHp && !unit.moved && !unit.attacked) {
          actionsEl.appendChild(
            this.makeActionBtn('🩹 Heal', 'primary', false, () => {
              healUnit(state, unit.id);
              this.syncUI();
            }),
          );
        }

        const enemies = getAttackableEnemies(state, unit);
        for (const enemy of enemies) {
          const prev = previewCombat(state, unit, enemy);
          const eDef = UNITS[enemy.defId];
          const label = `⚔ ${eDef.name} (-${prev.attackerDamage}${prev.defenderWillDie ? ' KILL' : prev.defenderDamage > 0 ? ` / -${prev.defenderDamage}` : ''})`;
          actionsEl.appendChild(
            this.makeActionBtn(
              label,
              'danger',
              false,
              () => {
                attackUnit(state, unit.id, enemy.id);
                this.syncUI();
                this.checkGameOverUI();
              },
              getUnitPortraitUrl(eDef.id, enemy.tribe),
            ),
          );
        }
      }
    } else if (site) {
      const ownerName = site.owner ? TRIBES[site.owner].shortName : 'Neutral';
      this.setSelectionAvatar(null, site.owner ? TRIBES[site.owner].icon : '⛺');
      byId('sel-title').textContent = `${site.name} Lv${site.level}`;
      byId('sel-tag').textContent = `${ownerName} • Pop ${site.pop}/${site.popNeeded}`;
      byId('sel-sub').textContent = `${islandLabel} • +${site.level + (site.isCapital ? 1 : 0)} ★/turn`;

      if (site.owner === human) {
        for (const uDef of getTribeUnits(human)) {
          const check = canTrainUnit(state, human, site.id, uDef.id);
          const shortReason = !check.ok && check.reason ? ` (${check.reason})` : '';
          const label = `${uDef.name} ${uDef.cost}★${shortReason}`;
          actionsEl.appendChild(
            this.makeActionBtn(
              label,
              check.ok ? 'primary' : '',
              !check.ok,
              () => {
                trainUnit(state, human, site.id, uDef.id);
                this.syncUI();
              },
              getUnitPortraitUrl(uDef.id, human),
            ),
          );
        }
      }
    } else {
      this.setSelectionAvatar(null, terrain.icon);
      byId('sel-title').textContent = terrain.name;
      const defPct = Math.round(terrain.defenseBonus * 100);
      byId('sel-tag').textContent = defPct >= 0 ? `DEF +${defPct}%` : `EXPOSED ${defPct}%`;
      byId('sel-sub').textContent = `${islandLabel} • ${terrain.desc}`;
    }

    // Harvest resource button if tile has unharvested resource
    if (tile.resource && !tile.harvested) {
      const check = canHarvestTile(state, human, r, c);
      const resLabel = tile.resource.charAt(0).toUpperCase() + tile.resource.slice(1);
      const label = check.ok
        ? `✨ Harvest ${resLabel} (${check.cost}★ → +2 Pop)`
        : `🔒 ${resLabel} (${check.reason})`;
      actionsEl.appendChild(
        this.makeActionBtn(label, check.ok ? 'primary' : '', !check.ok, () => {
          harvestTile(state, human, r, c);
          this.syncUI();
        }),
      );
    }

    actionsEl.classList.toggle('hidden', actionsEl.children.length === 0);
  }

  private makeActionBtn(
    text: string,
    variant: '' | 'primary' | 'danger',
    disabled: boolean,
    onClick: () => void,
    portraitUrl?: string,
  ): HTMLButtonElement {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `action-btn ${variant}`.trim();
    btn.disabled = disabled;
    if (portraitUrl) {
      const img = document.createElement('img');
      img.src = portraitUrl;
      img.alt = '';
      btn.appendChild(img);
    }
    const span = document.createElement('span');
    span.textContent = text;
    btn.appendChild(span);
    btn.addEventListener('click', onClick);
    return btn;
  }

  private openTechModal(): void {
    const state = this.state;
    if (!state) return;
    const human = state.config.humanTribe;
    const tState = state.tribes[human];

    byId('tech-subtitle').textContent = `Available Supplies: ★ ${tState.supplies}. Unlock terrain, harvesting, and elite tribe units.`;
    const grid = byId('tech-grid');
    grid.innerHTML = '';

    for (const techId of Object.keys(TECHS) as TechId[]) {
      const tech = TECHS[techId];
      const unlocked = tState.techs.includes(techId);
      const canAfford = tState.supplies >= tech.cost;

      const card = document.createElement('div');
      card.className = `tech-card ${unlocked ? 'unlocked' : ''}`;
      card.innerHTML = `
        <div class="tech-head">
          <span>${tech.icon} ${tech.name}</span>
          <span>${unlocked ? '✅ Unlocked' : `★ ${tech.cost}`}</span>
        </div>
        <div class="tech-desc">${tech.desc}</div>
      `;

      if (!unlocked) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'tech-buy-btn';
        btn.disabled = !canAfford;
        btn.textContent = canAfford ? `Unlock for ★ ${tech.cost}` : `Need ★ ${tech.cost}`;
        btn.addEventListener('click', () => {
          if (buyTech(state, human, techId)) {
            this.syncUI();
            this.openTechModal();
          }
        });
        card.appendChild(btn);
      }

      grid.appendChild(card);
    }

    byId('modal-tech').classList.remove('hidden');
  }

  private openScoresModal(): void {
    const state = this.state;
    if (!state) return;
    this.renderScoresList(byId('scores-list'));
    byId('modal-scores').classList.remove('hidden');
  }

  private renderScoresList(container: HTMLElement): void {
    const state = this.state;
    if (!state) return;
    container.innerHTML = '';

    const ranked = [...TRIBE_ORDER]
      .map((id) => ({
        id,
        score: getTribeScore(state, id),
        sites: Object.values(state.sites).filter((s) => s.owner === id).length,
        kills: state.tribes[id].kills,
        alive: state.tribes[id].alive,
      }))
      .sort((a, b) => b.score - a.score);

    for (const row of ranked) {
      const def = TRIBES[row.id];
      const div = document.createElement('div');
      div.className = `score-row ${row.alive ? '' : 'eliminated'}`;
      div.innerHTML = `
        <div>
          <strong>${def.icon} ${def.name}${row.id === state.config.humanTribe ? ' (You)' : ''}</strong>
          <div style="font-size:11px;color:#9bc0b8;">${row.sites} Coves • ${row.kills} Kills ${row.alive ? '' : '• Eliminated'}</div>
        </div>
        <div style="font-weight:900;color:${def.accent};">${row.score} pts</div>
      `;
      container.appendChild(div);
    }
  }

  private checkGameOverUI(): void {
    const state = this.state;
    if (!state || !state.winner) return;
    const won = state.winner === state.config.humanTribe;
    byId('gameover-icon').textContent = won ? '🏆' : '💀';
    byId('gameover-title').textContent = won
      ? `${TRIBES[state.winner].name} Victory!`
      : `${TRIBES[state.winner].name} Won`;
    byId('gameover-desc').textContent = state.winReason ?? '';
    this.renderScoresList(byId('gameover-scores'));
    byId('modal-gameover').classList.remove('hidden');
  }

  private showToast(msg: string): void {
    const toast = byId('toast');
    toast.textContent = msg;
    toast.classList.remove('hidden');
    if (this.toastTimer) window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => {
      toast.classList.add('hidden');
    }, 3400);
  }
}
