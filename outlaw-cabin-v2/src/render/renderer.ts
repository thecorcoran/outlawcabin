import { TERRAINS, TRIBES, UNITS } from '../data/catalog';
import { getAttackableEnemies, getReachableTiles, getUnitAt } from '../engine/rules';
import type { GameState, TerrainType, Tile } from '../engine/types';

export interface Camera {
  zoom: number;
  panX: number;
  panY: number;
}

const TILE_W = 68;
const TILE_H = 34;

export class IsoRenderer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  public camera: Camera = { zoom: 1.0, panX: 0, panY: 0 };
  private width = 600;
  private height = 400;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Could not initialize 2D canvas context');
    this.ctx = context;
    this.resize();
  }

  public resize(): void {
    const parent = this.canvas.parentElement;
    if (!parent) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = parent.clientWidth;
    this.height = parent.clientHeight;
    this.canvas.width = Math.floor(this.width * dpr);
    this.canvas.height = Math.floor(this.height * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  public centerOnTile(state: GameState, r: number, c: number): void {
    const pos = this.gridToWorld(r, c, 0);
    this.camera.panX = -pos.x * this.camera.zoom;
    this.camera.panY = -pos.y * this.camera.zoom;
    // Slight vertical offset so map feels centered
    const mid = this.gridToWorld(state.size / 2, state.size / 2, 0);
    if (!Number.isFinite(this.camera.panX)) {
      this.camera.panX = -mid.x;
      this.camera.panY = -mid.y;
    }
  }

  public gridToWorld(r: number, c: number, elev = 0): { x: number; y: number } {
    const x = (c - r) * (TILE_W / 2);
    const y = (c + r) * (TILE_H / 2) - elev * 16;
    return { x, y };
  }

  public worldToScreen(wx: number, wy: number): { sx: number; sy: number } {
    return {
      sx: this.width / 2 + this.camera.panX + wx * this.camera.zoom,
      sy: this.height / 2 + this.camera.panY + wy * this.camera.zoom,
    };
  }

  public screenToGrid(state: GameState, sx: number, sy: number): { r: number; c: number } | null {
    // Inverse transform from screen to world (approximate flat plane, then refine)
    const wx = (sx - this.width / 2 - this.camera.panX) / this.camera.zoom;
    const wy = (sy - this.height / 2 - this.camera.panY) / this.camera.zoom;

    let best: { r: number; c: number } | null = null;
    let bestDist = Infinity;

    for (let r = 0; r < state.size; r++) {
      for (let c = 0; c < state.size; c++) {
        const tile = state.grid[r][c];
        const elev = this.getTileElevation(state, tile);
        const center = this.gridToWorld(r, c, elev);
        const dx = Math.abs(wx - center.x) / (TILE_W / 2);
        const dy = Math.abs(wy - center.y) / (TILE_H / 2);
        if (dx + dy <= 1.08) {
          const d = dx + dy;
          // Prefer front-most tiles (higher r+c) if overlapping due to elevation
          const score = d - (r + c) * 0.002;
          if (score < bestDist) {
            bestDist = score;
            best = { r, c };
          }
        }
      }
    }
    return best;
  }

  private getTileElevation(state: GameState, tile: Tile): number {
    if (tile.terrain === 'mudflat') {
      return state.tide === 'low' ? 0.28 : 0.06;
    }
    return TERRAINS[tile.terrain].elevation;
  }

  private getTileColors(
    state: GameState,
    tile: Tile,
  ): { top: string; left: string; right: string } {
    const t: TerrainType = tile.terrain;
    if (t === 'mudflat') {
      if (state.tide === 'low') {
        return { top: '#6d5d4b', left: '#4f4235', right: '#3d3328' };
      }
      return { top: '#1e6e8c', left: '#155068', right: '#0e3c4e' };
    }
    switch (t) {
      case 'deep_water':
        return { top: '#0c3b54', left: '#082a3d', right: '#061f2e' };
      case 'shallow_water':
        return { top: '#175e78', left: '#10465b', right: '#0b3545' };
      case 'shore':
        return tile.island === 'kruzof'
          ? { top: '#57534e', left: '#44403c', right: '#292524' } // Volcanic black sand on Kruzof
          : { top: '#948974', left: '#756b59', right: '#595143' }; // Gravel shore on Kupreanof
      case 'creek':
        return { top: '#2b7a78', left: '#1e5b59', right: '#154442' };
      case 'muskeg':
        return { top: '#5f6f3b', left: '#46532a', right: '#343e1f' };
      case 'spruce':
        return { top: '#23533a', left: '#183c29', right: '#112b1d' };
      case 'ridge':
        return { top: '#525b63', left: '#3c434a', right: '#2a3036' };
    }
  }

  public render(state: GameState, nowMs: number): void {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.width, this.height);

    const human = state.config.humanTribe;
    const revealed = state.tribes[human].revealed;

    // Precompute highlights for selected human unit
    const selectedUnit =
      state.selectedTile
        ? getUnitAt(state, state.selectedTile.r, state.selectedTile.c)
        : null;
    const reachableSet = new Set<string>();
    const attackSet = new Set<string>();

    if (selectedUnit && selectedUnit.tribe === human && state.activeTribe === human) {
      for (const p of getReachableTiles(state, selectedUnit)) {
        reachableSet.add(`${p.r},${p.c}`);
      }
      for (const e of getAttackableEnemies(state, selectedUnit)) {
        attackSet.add(`${e.r},${e.c}`);
      }
    }

    ctx.save();
    ctx.translate(this.width / 2 + this.camera.panX, this.height / 2 + this.camera.panY);
    ctx.scale(this.camera.zoom, this.camera.zoom);

    // Draw isometric tiles back-to-front
    for (let sum = 0; sum <= (state.size - 1) * 2; sum++) {
      for (let r = 0; r < state.size; r++) {
        const c = sum - r;
        if (c < 0 || c >= state.size) continue;

        const tile = state.grid[r][c];
        const isRev = revealed[r][c];

        if (!isRev) {
          this.drawFogTile(r, c, nowMs);
          continue;
        }

        const elev = this.getTileElevation(state, tile);
        const pos = this.gridToWorld(r, c, elev);
        const colors = this.getTileColors(state, tile);
        const depth = 6 + elev * 14;

        this.drawIsoPrism(pos.x, pos.y, depth, colors.top, colors.left, colors.right);

        // Mudflat visual details (tide ripples vs glistening silt)
        if (tile.terrain === 'mudflat') {
          this.drawMudflatDetail(pos.x, pos.y, state.tide === 'low', nowMs, r + c);
        }

        // Territory border tint
        if (tile.owner) {
          this.drawTileOutline(pos.x, pos.y, TRIBES[tile.owner].color, 1.8, 0.75);
        }

        // Terrain props (trees, peaks, resources)
        if (!tile.siteId) {
          this.drawTerrainProps(tile, pos.x, pos.y);
        }

        // Site (Cove / Cabin / Den / Station / Lodge)
        if (tile.siteId) {
          this.drawSite(state, tile.siteId, pos.x, pos.y);
        }

        // Reachable move highlight
        const key = `${r},${c}`;
        if (reachableSet.has(key)) {
          ctx.fillStyle = 'rgba(56, 189, 248, 0.34)';
          this.fillDiamond(pos.x, pos.y);
          ctx.beginPath();
          ctx.arc(pos.x, pos.y, 4.5, 0, Math.PI * 2);
          ctx.fillStyle = '#bae6fd';
          ctx.fill();
        }

        // Attackable enemy highlight
        if (attackSet.has(key)) {
          const pulse = 0.55 + 0.35 * Math.sin(nowMs / 180);
          this.drawTileOutline(pos.x, pos.y, '#ef4444', 3, pulse);
        }

        // Selected tile highlight
        if (state.selectedTile && state.selectedTile.r === r && state.selectedTile.c === c) {
          this.drawTileOutline(pos.x, pos.y, '#fde68a', 2.6, 0.95);
        }

        // Unit on tile
        const unit = getUnitAt(state, r, c);
        if (unit) {
          this.drawUnit(state, unit.id, pos.x, pos.y, nowMs);
        }
      }
    }

    // Floating island geography banners
    this.drawIslandLabel(state, Math.floor(state.size * 0.5), Math.floor(state.size * 0.16), 'KRUZOF ISLAND');
    this.drawIslandLabel(state, Math.floor(state.size * 0.5), Math.floor(state.size * 0.84), 'KUPREANOF ISLAND');
    this.drawIslandLabel(
      state,
      Math.floor(state.size * 0.5),
      Math.floor(state.size * 0.5),
      state.tide === 'low' ? 'MUD FLATS (LOW TIDE)' : 'STRAIT (HIGH TIDE)',
    );

    // Floating damage / reward texts
    const activeFloats = state.floatingTexts.filter((f) => nowMs - f.createdAt < 1400);
    for (const ft of activeFloats) {
      const age = (nowMs - ft.createdAt) / 1400;
      const tile = state.grid[ft.r]?.[ft.c];
      const elev = tile ? this.getTileElevation(state, tile) : 0.4;
      const pos = this.gridToWorld(ft.r, ft.c, elev);
      ctx.save();
      ctx.globalAlpha = 1 - age;
      ctx.font = '800 11px Inter, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#061218';
      ctx.fillText(ft.text, pos.x + 1, pos.y - 24 - age * 22 + 1);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, pos.x, pos.y - 24 - age * 22);
      ctx.restore();
    }

    ctx.restore();
  }

  private drawIsoPrism(
    x: number,
    y: number,
    depth: number,
    top: string,
    left: string,
    right: string,
  ): void {
    const ctx = this.ctx;
    const hw = TILE_W / 2;
    const hh = TILE_H / 2;

    // Top diamond
    ctx.beginPath();
    ctx.moveTo(x, y - hh);
    ctx.lineTo(x + hw, y);
    ctx.lineTo(x, y + hh);
    ctx.lineTo(x - hw, y);
    ctx.closePath();
    ctx.fillStyle = top;
    ctx.fill();
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.2)';
    ctx.lineWidth = 0.8;
    ctx.stroke();

    // Left face
    ctx.beginPath();
    ctx.moveTo(x - hw, y);
    ctx.lineTo(x, y + hh);
    ctx.lineTo(x, y + hh + depth);
    ctx.lineTo(x - hw, y + depth);
    ctx.closePath();
    ctx.fillStyle = left;
    ctx.fill();

    // Right face
    ctx.beginPath();
    ctx.moveTo(x + hw, y);
    ctx.lineTo(x, y + hh);
    ctx.lineTo(x, y + hh + depth);
    ctx.lineTo(x + hw, y + depth);
    ctx.closePath();
    ctx.fillStyle = right;
    ctx.fill();
  }

  private fillDiamond(x: number, y: number): void {
    const ctx = this.ctx;
    const hw = TILE_W / 2 - 2;
    const hh = TILE_H / 2 - 1;
    ctx.beginPath();
    ctx.moveTo(x, y - hh);
    ctx.lineTo(x + hw, y);
    ctx.lineTo(x, y + hh);
    ctx.lineTo(x - hw, y);
    ctx.closePath();
    ctx.fill();
  }

  private drawTileOutline(
    x: number,
    y: number,
    color: string,
    lineWidth: number,
    alpha: number,
  ): void {
    const ctx = this.ctx;
    const hw = TILE_W / 2 - 1.5;
    const hh = TILE_H / 2 - 0.8;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.beginPath();
    ctx.moveTo(x, y - hh);
    ctx.lineTo(x + hw, y);
    ctx.lineTo(x, y + hh);
    ctx.lineTo(x - hw, y);
    ctx.closePath();
    ctx.strokeStyle = color;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
    ctx.restore();
  }

  private drawFogTile(r: number, c: number, nowMs: number): void {
    const pos = this.gridToWorld(r, c, 0.35);
    const drift = Math.sin(nowMs / 1600 + r * 0.7 + c * 0.5) * 1.5;
    this.drawIsoPrism(pos.x, pos.y + drift, 8, '#17303c', '#10242e', '#0c1c24');
    // Subtle mist puff
    const ctx = this.ctx;
    ctx.fillStyle = 'rgba(186, 220, 232, 0.08)';
    ctx.beginPath();
    ctx.ellipse(pos.x, pos.y + drift, 16, 7, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  private drawMudflatDetail(
    x: number,
    y: number,
    isLow: boolean,
    nowMs: number,
    seed: number,
  ): void {
    const ctx = this.ctx;
    if (isLow) {
      // Exposed silt ripples & tidepool glints
      ctx.fillStyle = 'rgba(214, 195, 165, 0.28)';
      ctx.beginPath();
      ctx.ellipse(x - 6, y - 2, 7, 2.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(56, 189, 248, 0.35)';
      ctx.beginPath();
      ctx.ellipse(x + 7, y + 3, 5, 2, 0, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // Flooded high tide wave glint
      const wave = Math.sin(nowMs / 550 + seed) * 3;
      ctx.strokeStyle = 'rgba(186, 230, 253, 0.45)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(x - 10 + wave, y);
      ctx.lineTo(x + 6 + wave, y);
      ctx.stroke();
    }
  }

  private drawTerrainProps(tile: Tile, x: number, y: number): void {
    const ctx = this.ctx;

    if (tile.terrain === 'spruce') {
      // Stylized twin Sitka spruce silhouettes
      for (const [ox, oy, s] of [
        [-7, -2, 0.85],
        [6, 1, 1.0],
      ]) {
        ctx.fillStyle = '#0f2e1e';
        ctx.beginPath();
        ctx.moveTo(x + ox, y + oy - 16 * s);
        ctx.lineTo(x + ox + 7 * s, y + oy);
        ctx.lineTo(x + ox - 7 * s, y + oy);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#1b4d33';
        ctx.beginPath();
        ctx.moveTo(x + ox, y + oy - 16 * s);
        ctx.lineTo(x + ox + 4 * s, y + oy - 4 * s);
        ctx.lineTo(x + ox - 5 * s, y + oy - 4 * s);
        ctx.closePath();
        ctx.fill();
      }
    } else if (tile.terrain === 'ridge') {
      // Volcanic Mt. Edgecumbe cone peak
      ctx.fillStyle = '#475569';
      ctx.beginPath();
      ctx.moveTo(x, y - 22);
      ctx.lineTo(x + 16, y + 4);
      ctx.lineTo(x - 16, y + 4);
      ctx.closePath();
      ctx.fill();
      // Snow cap
      ctx.fillStyle = '#e2e8f0';
      ctx.beginPath();
      ctx.moveTo(x, y - 22);
      ctx.lineTo(x + 6, y - 12);
      ctx.lineTo(x - 6, y - 12);
      ctx.closePath();
      ctx.fill();
    }

    // Harvestable Resource Icon
    if (tile.resource && !tile.harvested) {
      const iconMap = {
        salmon: '🐟',
        timber: '🪵',
        berries: '🫐',
        vista: '🔭',
      };
      ctx.font = '12px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(iconMap[tile.resource], x, y - 4);
    }
  }

  private drawSite(state: GameState, siteId: string, x: number, y: number): void {
    const site = state.sites[siteId];
    if (!site) return;
    const ctx = this.ctx;
    const ownerColor = site.owner ? TRIBES[site.owner].color : '#64748b';
    const icon = site.owner ? TRIBES[site.owner].icon : '⛺';

    // Base pad
    ctx.fillStyle = ownerColor;
    ctx.beginPath();
    ctx.ellipse(x, y, 14, 7, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#fef3c7';
    ctx.lineWidth = site.isCapital ? 2 : 1;
    ctx.stroke();

    // Icon
    ctx.font = '15px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(icon, x, y - 8);

    // Nameplate
    ctx.font = '700 8.5px Inter, sans-serif';
    const label = `${site.isCapital ? '★ ' : ''}${site.name} Lv${site.level}`;
    const w = ctx.measureText(label).width + 8;
    ctx.fillStyle = 'rgba(7, 20, 28, 0.85)';
    ctx.fillRect(x - w / 2, y + 6, w, 12);
    ctx.fillStyle = site.owner ? TRIBES[site.owner].accent : '#cbd5e1';
    ctx.fillText(label, x, y + 12);
  }

  private drawUnit(
    state: GameState,
    unitId: string,
    x: number,
    y: number,
    nowMs: number,
  ): void {
    const unit = state.units[unitId];
    if (!unit) return;
    const def = UNITS[unit.defId];
    const tribe = TRIBES[unit.tribe];
    const ctx = this.ctx;

    const isReady = unit.tribe === state.config.humanTribe && (!unit.moved || !unit.attacked);
    const bob = isReady ? Math.sin(nowMs / 260) * 1.6 : 0;
    const uy = y - 14 + bob;

    // Shadow
    ctx.fillStyle = 'rgba(0,0,0,0.4)';
    ctx.beginPath();
    ctx.ellipse(x, y - 2, 11, 5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Token body
    ctx.beginPath();
    ctx.arc(x, uy, 12, 0, Math.PI * 2);
    ctx.fillStyle = tribe.color;
    ctx.fill();
    ctx.lineWidth = isReady ? 2.4 : 1.3;
    ctx.strokeStyle = isReady ? '#fef08a' : 'rgba(255,255,255,0.45)';
    ctx.stroke();

    // Dim slightly if exhausted
    if (unit.tribe === state.config.humanTribe && unit.moved && unit.attacked) {
      ctx.fillStyle = 'rgba(0,0,0,0.32)';
      ctx.fill();
    }

    // Glyph
    ctx.font = '13px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(def.icon, x, uy + 0.5);

    // HP Bar
    const barW = 24;
    const barH = 4;
    const ratio = Math.max(0, unit.hp / unit.maxHp);
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(x - barW / 2, uy - 17, barW, barH);
    ctx.fillStyle = ratio > 0.5 ? '#22c55e' : ratio > 0.25 ? '#f59e0b' : '#ef4444';
    ctx.fillRect(x - barW / 2, uy - 17, barW * ratio, barH);

    // Numeric HP pill
    ctx.font = '800 8px Inter, sans-serif';
    ctx.fillStyle = '#ffffff';
    ctx.fillText(`${unit.hp}`, x + barW / 2 + 6, uy - 15);
  }

  private drawIslandLabel(state: GameState, r: number, c: number, text: string): void {
    if (r < 0 || r >= state.size || c < 0 || c >= state.size) return;
    const pos = this.gridToWorld(r, c, 0.9);
    const ctx = this.ctx;
    ctx.save();
    ctx.font = '900 10px Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(254, 243, 199, 0.42)';
    ctx.fillText(text, pos.x, pos.y - 24);
    ctx.restore();
  }
}
