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
} from '../engine/types';
import { IsoRenderer } from '../render/renderer';

function byId<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing DOM element #${id}`);
  return el as T;
}

export class GameController {
  private state: GameState | null = null;
  private renderer: IsoRenderer;
  private toastTimer: number | null = null;

  private draftConfig: GameConfig = {
    humanTribe: 'family',
    mapPreset: 'kruzof_kupreanof',
    mode: 'domination',
  };

  // Pointer pan state
  private isDragging = false;
  private dragMoved = false;
  private dragStartX = 0;
  private dragStartY = 0;
  private camStartX = 0;
  private camStartY = 0;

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

  private bindUI(): void {
    window.addEventListener('resize', () => this.renderer.resize());

    // Canvas pointer controls
    this.canvas.addEventListener('pointerdown', (e) => {
      this.isDragging = true;
      this.dragMoved = false;
      this.dragStartX = e.clientX;
      this.dragStartY = e.clientY;
      this.camStartX = this.renderer.camera.panX;
      this.camStartY = this.renderer.camera.panY;
      this.canvas.setPointerCapture(e.pointerId);
    });

    this.canvas.addEventListener('pointermove', (e) => {
      if (!this.isDragging) return;
      const dx = e.clientX - this.dragStartX;
      const dy = e.clientY - this.dragStartY;
      if (Math.hypot(dx, dy) > 6) {
        this.dragMoved = true;
      }
      this.renderer.camera.panX = this.camStartX + dx;
      this.renderer.camera.panY = this.camStartY + dy;
    });

    this.canvas.addEventListener('pointerup', (e) => {
      if (!this.isDragging) return;
      this.isDragging = false;
      if (!this.dragMoved) {
        const rect = this.canvas.getBoundingClientRect();
        this.handleCanvasTap(e.clientX - rect.left, e.clientY - rect.top);
      }
    });

    this.canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        const factor = e.deltaY < 0 ? 1.12 : 0.9;
        this.renderer.camera.zoom = Math.max(
          0.55,
          Math.min(2.2, this.renderer.camera.zoom * factor),
        );
      },
      { passive: false },
    );

    // Zoom buttons
    byId('btn-zoom-in').addEventListener('click', () => {
      this.renderer.camera.zoom = Math.min(2.2, this.renderer.camera.zoom * 1.18);
    });
    byId('btn-zoom-out').addEventListener('click', () => {
      this.renderer.camera.zoom = Math.max(0.55, this.renderer.camera.zoom * 0.85);
    });
    byId('btn-zoom-center').addEventListener('click', () => {
      this.centerOnHumanCapital();
    });

    // HUD buttons
    byId('btn-end-turn').addEventListener('click', () => this.handleEndTurn());
    byId('btn-tech').addEventListener('click', () => this.openTechModal());
    byId('btn-close-tech').addEventListener('click', () =>
      byId('modal-tech').classList.add('hidden'),
    );
    byId('btn-scores').addEventListener('click', () => this.openScoresModal());
    byId('btn-close-scores').addEventListener('click', () =>
      byId('modal-scores').classList.add('hidden'),
    );
    byId('btn-new').addEventListener('click', () => {
      byId('modal-setup').classList.remove('hidden');
    });
    byId('btn-play-again').addEventListener('click', () => {
      byId('modal-gameover').classList.add('hidden');
      byId('modal-setup').classList.remove('hidden');
    });
    byId('btn-start-match').addEventListener('click', () => this.startNewMatch());
  }

  private renderSetupModal(): void {
    const tribesWrap = byId('setup-tribes');
    tribesWrap.innerHTML = '';
    for (const id of TRIBE_ORDER) {
      const t = TRIBES[id];
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `tribe-card ${this.draftConfig.humanTribe === id ? 'selected' : ''}`;
      btn.innerHTML = `
        <div class="tribe-card-head">
          <span>${t.icon} ${t.name}</span>
          <span style="color:${t.accent};font-size:11px;">${t.siteName}</span>
        </div>
        <div class="tribe-card-desc">
          <strong style="color:#86efac;">+</strong> ${t.strengths}<br/>
          <strong style="color:#fca5a5;">−</strong> ${t.weaknesses}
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
    byId('modal-setup').classList.add('hidden');
    byId('modal-gameover').classList.add('hidden');
    this.renderer.resize();
    this.renderer.camera.zoom = this.state.size >= 18 ? 0.85 : 1.05;
    this.centerOnHumanCapital();
    this.syncUI();
    this.showToast(
      `Match started as ${TRIBES[this.state.config.humanTribe].name}! Low Tide exposes the Mud Flats.`,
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
    if (!hit) return;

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

    // Run AI tribes in order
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
        if (state.tide !== prevTide) {
          this.showToast(
            state.tide === 'low'
              ? '🦀 LOW TIDE! The mud flats are exposed for foot & bear crossings!'
              : '🌊 HIGH TIDE! The mud flats flooded—boats and salmon cross freely!',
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
      state.maxTurns > 0 ? `Turn ${state.turn}/${state.maxTurns}` : `Turn ${state.turn}`;

    const tideEl = byId('hud-tide');
    tideEl.textContent =
      state.tide === 'low'
        ? `🦀 Low Tide (${state.turnsUntilTideShift}t)`
        : `🌊 High Tide (${state.turnsUntilTideShift}t)`;
    tideEl.className = `pill pill-tide ${state.tide}`;

    byId('hud-weather').textContent = `${weather.icon} ${weather.name}`;
    byId('hud-tribe').textContent = `${tDef.icon} ${tDef.shortName}`;
    byId('hud-stars').innerHTML = `★ ${tState.supplies} <small>(+${getTribeIncome(state, human)})</small>`;

    const ownedSites = Object.values(state.sites).filter((s) => s.owner === human).length;
    const ownedCaps = Object.values(state.sites).filter(
      (s) => s.owner === human && s.isCapital,
    ).length;
    byId('hud-sites').textContent = `${ownedSites} Coves • ${ownedCaps}/4 HQ`;
    byId('hud-score').textContent = `${getTribeScore(state, human)}`;

    byId('tide-hint').textContent =
      state.tide === 'low'
        ? '🦀 Low Tide: Land units & Bears can cross the Mud Flats'
        : '🌊 High Tide: Mud Flats flooded — Boats & Salmon cross, Land blocked';

    this.renderDock();
  }

  private renderDock(): void {
    const state = this.state;
    if (!state) return;
    const human = state.config.humanTribe;
    const actionsEl = byId('dock-actions');
    actionsEl.innerHTML = '';

    if (!state.selectedTile) return;
    const { r, c } = state.selectedTile;
    const tile = state.grid[r][c];
    const terrain = TERRAINS[tile.terrain];
    const unit = getUnitAt(state, r, c);
    const site = getSiteAt(state, r, c);

    const islandLabel =
      tile.island === 'kruzof'
        ? 'Kruzof Island'
        : tile.island === 'kupreanof'
          ? 'Kupreanof Island'
          : tile.island === 'strait'
            ? 'Tidal Mud Flats'
            : 'Sitka Sound';

    if (unit) {
      const def = UNITS[unit.defId];
      const uTribe = TRIBES[unit.tribe];
      byId('sel-icon').textContent = def.icon;
      byId('sel-title').textContent = `${uTribe.shortName} ${def.name}`;
      byId('sel-tag').textContent = `HP ${unit.hp}/${unit.maxHp} • ATK ${def.attack} • RNG ${def.range}`;
      byId('sel-sub').textContent = `${islandLabel} • ${terrain.name} • ${def.desc}`;

      if (unit.tribe === human) {
        // Capture site action
        const capSite = canCaptureSite(state, unit);
        if (capSite) {
          const btn = this.makeActionBtn(
            `⛺ Claim ${capSite.name}`,
            'primary',
            false,
            () => {
              captureSite(state, unit.id);
              this.syncUI();
              this.checkGameOverUI();
            },
          );
          actionsEl.appendChild(btn);
        }

        // Heal action
        if (unit.hp < unit.maxHp && !unit.moved && !unit.attacked) {
          const btn = this.makeActionBtn('🩹 Rest & Heal', 'primary', false, () => {
            healUnit(state, unit.id);
            this.syncUI();
          });
          actionsEl.appendChild(btn);
        }

        // Attack buttons with realistic combat preview
        const enemies = getAttackableEnemies(state, unit);
        for (const enemy of enemies) {
          const prev = previewCombat(state, unit, enemy);
          const eDef = UNITS[enemy.defId];
          const label = `⚔️ ${eDef.icon} ${eDef.name}: Deal ${prev.attackerDamage}${prev.defenderWillDie ? ' (KILL)' : ''} / Take ${prev.defenderDamage}`;
          const btn = this.makeActionBtn(label, 'danger', false, () => {
            attackUnit(state, unit.id, enemy.id);
            this.syncUI();
            this.checkGameOverUI();
          });
          actionsEl.appendChild(btn);
        }
      }
    } else if (site) {
      const ownerName = site.owner ? TRIBES[site.owner].name : 'Neutral Cove';
      byId('sel-icon').textContent = site.owner ? TRIBES[site.owner].icon : '⛺';
      byId('sel-title').textContent = `${site.name} (Lv ${site.level})`;
      byId('sel-tag').textContent = `${ownerName} • Pop ${site.pop}/${site.popNeeded}`;
      byId('sel-sub').textContent = `${islandLabel} • Generates +${site.level + (site.isCapital ? 1 : 0)} ★/turn`;

      if (site.owner === human) {
        for (const uDef of getTribeUnits(human)) {
          const check = canTrainUnit(state, human, site.id, uDef.id);
          const label = `${uDef.icon} ${uDef.name} (${uDef.cost}★)${!check.ok && check.reason ? ` — ${check.reason}` : ''}`;
          const btn = this.makeActionBtn(label, '', !check.ok, () => {
            trainUnit(state, human, site.id, uDef.id);
            this.syncUI();
          });
          actionsEl.appendChild(btn);
        }
      }
    } else {
      byId('sel-icon').textContent = terrain.icon;
      byId('sel-title').textContent = terrain.name;
      const defPct = Math.round(terrain.defenseBonus * 100);
      byId('sel-tag').textContent =
        defPct >= 0 ? `DEF +${defPct}%` : `EXPOSED ${defPct}%`;
      byId('sel-sub').textContent = `${islandLabel} • ${terrain.desc}`;
    }

    // Harvest resource button if tile has unharvested resource
    if (tile.resource && !tile.harvested) {
      const check = canHarvestTile(state, human, r, c);
      const resLabel = tile.resource.charAt(0).toUpperCase() + tile.resource.slice(1);
      const label = check.ok
        ? `✨ Harvest ${resLabel} (${check.cost}★ → +2 Pop)`
        : `🔒 Harvest ${resLabel} (${check.reason})`;
      const btn = this.makeActionBtn(label, check.ok ? 'primary' : '', !check.ok, () => {
        harvestTile(state, human, r, c);
        this.syncUI();
      });
      actionsEl.appendChild(btn);
    }
  }

  private makeActionBtn(
    text: string,
    variant: '' | 'primary' | 'danger',
    disabled: boolean,
    onClick: () => void,
  ): HTMLButtonElement {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `action-btn ${variant}`.trim();
    btn.disabled = disabled;
    btn.textContent = text;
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
