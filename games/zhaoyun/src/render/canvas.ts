import {
  BOARD_COLS,
  BOARD_ROWS,
  MAX_HERO_LEVEL,
  MAX_PEASANT_LEVEL,
  MAX_SOLDIER_LEVEL,
  RECRUIT_ANIM_DURATION_SEC,
} from '../core/constants';
import {
  canUseDivineTalisman,
  ENEMY_SPAWN_DIST,
  getBrushOptions,
  getCell,
  getSellValue,
  previewDrop,
} from '../core/engine';
import { countRoadCoverage, getPath, MAP_HULAOGUAN, samplePath, type MapDef } from '../core/maps';
import type {
  BenchItem,
  BossTrait,
  DragLocation,
  GameState,
  HeroRarity,
  HeroUnit,
  Side,
} from '../core/types';
import {
  getHeroRecipe,
  getRecipesForChar,
  heroAspd,
  heroDamage,
  heroNextXp,
  peasantInterval,
  resolveHeroPair,
  SOLDIER_STATS,
  soldierAspd,
  soldierDamage,
} from '../core/units';
import { getWeaponAtk, getWeaponById, hasRelic, isWeaponPreferredFor } from '../meta/index';
import { cellToScreen, computeLayout, locationCenter, type BoardLayout } from './layout';
import {
  drawAdouGoal,
  drawBrokenHeart,
  drawBunIcon,
  drawHeroCharGlyph,
  drawHeroWeaponOverlay,
  drawHitStarburst,
  drawLevelBadge,
  drawPeasantGlyph,
  drawShovelDigging,
  drawShovelIcon,
  drawSoldierGlyph,
  drawSpeechBubble,
  heroBorderColors,
} from './morph';

const CALLIGRAPHY = '"Kaiti SC", "STKaiti", "KaiTi", "DFKai-SB", "BiauKai", "Songti SC", serif';

const BOSS_SEAL_LABEL: Record<BossTrait, string> = {
  mystic: '妖',
  tanky: '甲',
  brisk: '疾',
  warlord: '霸',
};

/** Exact sage-grey ink-wash palette sampled directly from the original Bilibili frames */
const INK_PALETTE = {
  headerTop: '#c4ccc0',
  headerBottom: '#b4bdb0',
  grassTop: '#b6beb2',
  grassBottom: '#9da69a',
  road: '#c7cec4',
  roadGrid: 'rgba(72, 78, 73, 0.34)',
  locked: '#737a75',
  lockedGrid: 'rgba(30, 34, 32, 0.56)',
  unlocked: '#f6f4eb',
  unlockedBevel: '#dedad0',
  slotFill: '#d4dbd1',
  slotStroke: '#2b2e2b',
  ink: '#1e1c1a',
};

export interface DragVisualState {
  from: DragLocation;
  item: BenchItem;
  x: number;
  y: number;
  hover: DragLocation | null;
}

export type SelectedUnit =
  | { zone: 'board'; c: number; r: number }
  | { zone: 'bench'; index: number };

export type SelectedBoardUnit = SelectedUnit;

export type ActiveToolMode = 'brush' | 'talisman' | 'drill' | 'haste' | null;

export interface ToolDragVisualState {
  tool: 'brush' | 'talisman';
  originX: number;
  originY: number;
  x: number;
  y: number;
  hover: DragLocation | null;
}

export interface UnitInspectInfo {
  kind: 'soldier' | 'heroChar' | 'hero' | 'peasant' | 'shovel';
  portraitText: string;
  portraitColor: string;
  title: string;
  maxLabel: string;
  statLine: string;
  subNote?: string;
  sellValue?: number;
  xp?: {
    current: number;
    max: number | null;
  };
  weapon?: {
    skillId: string;
    weaponId?: string;
    name: string;
    atk: number;
    atkLabel?: string;
    desc: string;
  };
  accent: string;
}

export class GameRenderer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private bgCache: HTMLCanvasElement | null = null;
  private bgW = 0;
  private bgH = 0;
  private bgMapId = MAP_HULAOGUAN.id;
  private showTacticalBar = true;
  private bgShowTacticalBar = true;
  public layout: BoardLayout;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D unavailable');
    this.ctx = ctx;
    this.layout = computeLayout(360, 640, this.showTacticalBar);
    this.resize();
  }

  public setShowTacticalBar(show: boolean): BoardLayout {
    if (this.showTacticalBar === show) return this.layout;
    this.showTacticalBar = show;
    return this.resize();
  }

  public resize(): BoardLayout {
    const rect = this.canvas.getBoundingClientRect();
    const w = Math.max(240, Math.round(rect.width));
    const h = Math.max(400, Math.round(rect.height));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.layout = computeLayout(w, h, this.showTacticalBar);
    if (
      this.bgW !== w ||
      this.bgH !== h ||
      this.bgShowTacticalBar !== this.showTacticalBar
    ) {
      this.bgW = w;
      this.bgH = h;
      this.bgShowTacticalBar = this.showTacticalBar;
      this.bgCache = this.buildBgCache(w, h, this.bgMapId);
    }
    return this.layout;
  }

  private buildBgCache(w: number, h: number, mapId: string): HTMLCanvasElement {
    const off = document.createElement('canvas');
    off.width = w;
    off.height = h;
    const ctx = off.getContext('2d')!;
    const L = this.layout;
    const topY = L.board.y;
    const botY = L.board.y + L.board.h;

    // 1. Top sage-grey ink-wash header strip
    const headerGrad = ctx.createLinearGradient(0, 0, 0, topY);
    headerGrad.addColorStop(0, INK_PALETTE.headerTop);
    headerGrad.addColorStop(1, INK_PALETTE.headerBottom);
    ctx.fillStyle = headerGrad;
    ctx.fillRect(0, 0, w, topY);

    // Subtle hand-drawn battlefield header sketch matching current Three Kingdoms map
    if (mapId === 'changbanpo') {
      this.drawHeaderChangbanpoSketch(ctx, w, topY);
    } else if (mapId === 'chibi') {
      this.drawHeaderChibiSketch(ctx, w, topY);
    } else {
      this.drawHeaderGatehouseSketch(ctx, w, topY);
    }

    // 2. Board backing strip (sage-stone)
    ctx.fillStyle = INK_PALETTE.road;
    ctx.fillRect(0, topY, w, botY - topY);

    // 3. Bottom sage-grey grass strip (#b6beb2 -> #9da69a)
    const grassGrad = ctx.createLinearGradient(0, botY, 0, h);
    grassGrad.addColorStop(0, INK_PALETTE.grassTop);
    grassGrad.addColorStop(1, INK_PALETTE.grassBottom);
    ctx.fillStyle = grassGrad;
    ctx.fillRect(0, botY, w, h - botY);

    // Subtle ink-wash cloud blotches & grain in header/footer
    ctx.fillStyle = 'rgba(65, 74, 65, 0.045)';
    for (let i = 0; i < 240; i++) {
      const px = (((i * 197.3) % w) + w) % w;
      const py = (((i * 353.7) % h) + h) % h;
      if (py > topY && py < botY) continue;
      ctx.fillRect(px, py, i % 4 === 0 ? 3 : 1.5, 1.3);
    }

    // Hand-drawn ink grass strokes (/// and \\|/) on header base and bottom grass strip (frames 149, 241, 427)
    this.drawGrassStrokes(ctx, w, topY, botY, h);

    // Stone parapet border bars directly above & below the 8×10 board (frames 149, 27, 270)
    this.drawBoardParapetBar(ctx, 0, topY - 6, w, 6, true);
    this.drawBoardParapetBar(ctx, 0, botY, w, 6, false);

    return off;
  }

  private drawHeaderGatehouseSketch(ctx: CanvasRenderingContext2D, w: number, topY: number): void {
    ctx.save();
    ctx.strokeStyle = 'rgba(72, 78, 72, 0.24)';
    ctx.fillStyle = 'rgba(92, 99, 92, 0.1)';
    ctx.lineWidth = 1.3;
    ctx.lineJoin = 'round';

    const cx = w * 0.5;
    const baseY = topY - 7;
    const wallH = Math.min(26, topY * 0.42);
    const gateW = Math.min(118, w * 0.3);

    // Left & right city walls with rectangular merlons (crenellations)
    const drawWall = (x0: number, x1: number) => {
      const step = 12;
      ctx.beginPath();
      ctx.moveTo(x0, baseY);
      ctx.lineTo(x0, baseY - wallH);
      for (let x = x0; x < x1; x += step) {
        const nx = Math.min(x1, x + step * 0.55);
        const nx2 = Math.min(x1, x + step);
        ctx.lineTo(nx, baseY - wallH);
        ctx.lineTo(nx, baseY - wallH + 4.5);
        ctx.lineTo(nx2, baseY - wallH + 4.5);
        ctx.lineTo(nx2, baseY - wallH);
      }
      ctx.lineTo(x1, baseY);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    };
    drawWall(w * 0.08, cx - gateW * 0.5);
    drawWall(cx + gateW * 0.5, w * 0.92);

    // Central gatehouse base tower
    const towerY = baseY - wallH - 6;
    ctx.fillRect(cx - gateW * 0.44, towerY, gateW * 0.88, baseY - towerY);
    ctx.strokeRect(cx - gateW * 0.44, towerY, gateW * 0.88, baseY - towerY);

    // Curved Chinese pavilion roof (lower & upper eaves)
    const drawEave = (ey: number, halfW: number, ridgeH: number) => {
      ctx.beginPath();
      ctx.moveTo(cx - halfW - 6, ey);
      ctx.quadraticCurveTo(cx - halfW * 0.6, ey - ridgeH * 0.45, cx - halfW * 0.55, ey - ridgeH);
      ctx.lineTo(cx + halfW * 0.55, ey - ridgeH);
      ctx.quadraticCurveTo(cx + halfW * 0.6, ey - ridgeH * 0.45, cx + halfW + 6, ey);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    };
    drawEave(towerY, gateW * 0.5, 9);
    drawEave(towerY - 10, gateW * 0.36, 9);

    ctx.restore();
  }

  /** Hand-inked arched stone 长坂桥 bridge, river ripples & misty hills for 长坂坡 */
  private drawHeaderChangbanpoSketch(ctx: CanvasRenderingContext2D, w: number, topY: number): void {
    ctx.save();
    ctx.strokeStyle = 'rgba(72, 78, 72, 0.25)';
    ctx.fillStyle = 'rgba(92, 99, 92, 0.1)';
    ctx.lineWidth = 1.3;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    const cx = w * 0.5;
    const baseY = topY - 7;
    const hillH = Math.min(30, topY * 0.46);

    // Distant misty ink hills flanking left & right
    ctx.beginPath();
    ctx.moveTo(w * 0.04, baseY);
    ctx.quadraticCurveTo(w * 0.16, baseY - hillH * 1.15, w * 0.32, baseY - hillH * 0.38);
    ctx.quadraticCurveTo(w * 0.4, baseY - hillH * 0.2, w * 0.46, baseY);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(w * 0.54, baseY);
    ctx.quadraticCurveTo(w * 0.66, baseY - hillH * 0.35, w * 0.8, baseY - hillH * 1.05);
    ctx.quadraticCurveTo(w * 0.9, baseY - hillH * 0.6, w * 0.96, baseY);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Arched stone bridge (长坂桥) spanning center
    const bridgeHalf = Math.min(92, w * 0.24);
    const deckH = Math.min(20, topY * 0.32);
    const archR = Math.min(30, bridgeHalf * 0.42);

    ctx.beginPath();
    ctx.moveTo(cx - bridgeHalf, baseY);
    ctx.lineTo(cx - bridgeHalf, baseY - deckH * 0.62);
    ctx.quadraticCurveTo(cx, baseY - deckH * 1.35, cx + bridgeHalf, baseY - deckH * 0.62);
    ctx.lineTo(cx + bridgeHalf, baseY);
    ctx.lineTo(cx + archR, baseY);
    ctx.arc(cx, baseY, archR, 0, Math.PI, true);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Bridge parapet rail + stone balusters
    ctx.beginPath();
    ctx.moveTo(cx - bridgeHalf, baseY - deckH * 0.62 - 4);
    ctx.quadraticCurveTo(cx, baseY - deckH * 1.35 - 4, cx + bridgeHalf, baseY - deckH * 0.62 - 4);
    ctx.stroke();

    for (let i = -3; i <= 3; i++) {
      const f = i / 3.2;
      const px = cx + f * bridgeHalf;
      const archLift = (1 - f * f) * (deckH * 0.36);
      const py = baseY - deckH * 0.62 - archLift;
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(px, py - 4.5);
      ctx.stroke();
    }

    // River ripples beneath bridge arch
    ctx.strokeStyle = 'rgba(66, 76, 72, 0.3)';
    ctx.lineWidth = 1.1;
    for (const row of [
      { y: baseY - 2, x0: cx - archR * 0.72, x1: cx + archR * 0.72 },
      { y: baseY - 6, x0: cx - archR * 0.45, x1: cx + archR * 0.48 },
    ]) {
      ctx.beginPath();
      ctx.moveTo(row.x0, row.y);
      ctx.quadraticCurveTo((row.x0 + row.x1) * 0.5, row.y - 2, row.x1, row.y);
      ctx.stroke();
    }

    ctx.restore();
  }

  /** Hand-inked riverside sheer cliff & classic Chinese war-junk sails for 赤壁 */
  private drawHeaderChibiSketch(ctx: CanvasRenderingContext2D, w: number, topY: number): void {
    ctx.save();
    ctx.strokeStyle = 'rgba(72, 78, 72, 0.25)';
    ctx.fillStyle = 'rgba(92, 99, 92, 0.11)';
    ctx.lineWidth = 1.3;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    const baseY = topY - 7;
    const cliffH = Math.min(40, topY * 0.62);

    // Sheer jagged riverside cliff on the left (赤壁绝壁)
    ctx.beginPath();
    ctx.moveTo(w * 0.04, baseY);
    ctx.lineTo(w * 0.06, baseY - cliffH * 0.78);
    ctx.lineTo(w * 0.14, baseY - cliffH);
    ctx.lineTo(w * 0.23, baseY - cliffH * 0.88);
    ctx.lineTo(w * 0.27, baseY - cliffH * 0.42);
    ctx.lineTo(w * 0.31, baseY);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Faceted ink rock strata strokes on cliff face
    ctx.beginPath();
    ctx.moveTo(w * 0.14, baseY - cliffH);
    ctx.lineTo(w * 0.16, baseY - cliffH * 0.4);
    ctx.lineTo(w * 0.13, baseY - 2);
    ctx.moveTo(w * 0.22, baseY - cliffH * 0.82);
    ctx.lineTo(w * 0.2, baseY - cliffH * 0.3);
    ctx.stroke();

    // Classic Chinese war-junks (战船) with ribbed sails across center-right river
    const drawJunk = (jx: number, scale: number) => {
      const hullW = 34 * scale;
      const hullH = 6.5 * scale;
      const mastH = 26 * scale;
      // Curved wooden hull
      ctx.beginPath();
      ctx.moveTo(jx - hullW * 0.55, baseY - hullH);
      ctx.lineTo(jx + hullW * 0.55, baseY - hullH * 1.15);
      ctx.lineTo(jx + hullW * 0.36, baseY - 1);
      ctx.lineTo(jx - hullW * 0.38, baseY - 1);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Mast & ribbed bamboo-batten junk sail
      ctx.beginPath();
      ctx.moveTo(jx - 1, baseY - hullH);
      ctx.lineTo(jx - 1, baseY - hullH - mastH);
      ctx.stroke();

      const sailW = 18 * scale;
      const sailTop = baseY - hullH - mastH * 0.92;
      const sailBot = baseY - hullH - mastH * 0.18;
      ctx.beginPath();
      ctx.moveTo(jx - 1, sailTop);
      ctx.quadraticCurveTo(jx + sailW * 0.85, (sailTop + sailBot) * 0.45, jx + sailW * 0.65, sailBot);
      ctx.lineTo(jx - 1, sailBot);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Horizontal sail battens
      for (let b = 1; b <= 2; b++) {
        const by = sailTop + ((sailBot - sailTop) * b) / 3;
        ctx.beginPath();
        ctx.moveTo(jx - 1, by);
        ctx.lineTo(jx + sailW * 0.62, by);
        ctx.stroke();
      }
    };

    drawJunk(w * 0.56, 1.0);
    drawJunk(w * 0.77, 0.78);
    drawJunk(w * 0.89, 0.58);

    // River wave strokes along right shoreline
    ctx.strokeStyle = 'rgba(66, 76, 72, 0.28)';
    ctx.lineWidth = 1.1;
    for (let x = w * 0.36; x < w * 0.92; x += 38) {
      ctx.beginPath();
      ctx.moveTo(x, baseY - 2);
      ctx.quadraticCurveTo(x + 12, baseY - 4.5, x + 24, baseY - 2);
      ctx.stroke();
    }

    ctx.restore();
  }

  private drawGrassStrokes(
    ctx: CanvasRenderingContext2D,
    w: number,
    topY: number,
    botY: number,
    h: number,
  ): void {
    ctx.save();
    ctx.strokeStyle = 'rgba(66, 74, 62, 0.44)';
    ctx.lineWidth = 1.25;
    ctx.lineCap = 'round';

    const drawTuft = (x: number, y: number, count: number, heightPx: number) => {
      for (let i = 0; i < count; i++) {
        const dx = (i - (count - 1) / 2) * 4.5;
        const lean = ((i % 3) - 1) * 3.5 + (i % 2 === 0 ? 1.5 : -1.2);
        const bh = heightPx * (0.72 + ((i * 7) % 4) * 0.12);
        ctx.beginPath();
        ctx.moveTo(x + dx, y);
        ctx.quadraticCurveTo(x + dx + lean * 0.5, y - bh * 0.55, x + dx + lean, y - bh);
        ctx.stroke();
      }
    };

    // Tiny grass strokes along bottom of top header strip (frame 241)
    for (let x = 18; x < w - 16; x += 42) {
      drawTuft(x + ((x * 13) % 15), topY - 7, 3, 9);
    }

    // Grass tufts right beneath the bottom board parapet and along right edge of bench (frames 149, 427, 279)
    for (let x = 14; x < w - 12; x += 34) {
      drawTuft(x + ((x * 7) % 11), botY + 18 + ((x * 3) % 6), 3 + (x % 2), 11);
    }
    // Right-hand grass meadow tufts next to the 5th bench slot
    const rightStart = Math.max(w * 0.84, this.layout.benchSlots[this.layout.benchSlots.length - 1]?.x ?? w * 0.85);
    for (let y = botY + 34; y < Math.min(h - 24, botY + 125); y += 26) {
      drawTuft(rightStart + 18 + ((y * 5) % 24), y, 3, 12);
      if (rightStart + 42 < w - 6) {
        drawTuft(rightStart + 42, y + 10, 2, 10);
      }
    }
    // Lower sparse tufts near bottom corners
    drawTuft(24, h - 18, 3, 11);
    drawTuft(w - 28, h - 22, 3, 12);

    ctx.restore();
  }

  private drawBoardParapetBar(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    isTop: boolean,
  ): void {
    ctx.save();
    ctx.fillStyle = '#8b938a';
    ctx.fillRect(x, y, w, h);

    // Subtle stone block tick seams
    ctx.strokeStyle = 'rgba(30, 28, 26, 0.55)';
    ctx.lineWidth = 1.4;
    for (let sx = 18; sx < w; sx += 28) {
      ctx.beginPath();
      ctx.moveTo(sx, y);
      ctx.lineTo(sx, y + h);
      ctx.stroke();
    }

    // Thick ink top & bottom rules
    ctx.strokeStyle = INK_PALETTE.ink;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(x, isTop ? y + h : y);
    ctx.lineTo(x + w, isTop ? y + h : y);
    ctx.moveTo(x, isTop ? y : y + h);
    ctx.lineTo(x + w, isTop ? y : y + h);
    ctx.stroke();
    ctx.restore();
  }

  public render(
    state: GameState,
    drag: DragVisualState | null,
    selected: SelectedBoardUnit | null,
    map: MapDef = MAP_HULAOGUAN,
    activeTool: ActiveToolMode = null,
    toolDrag: ToolDragVisualState | null = null,
  ): void {
    const ctx = this.ctx;
    const L = this.layout;
    const effectiveTool: ActiveToolMode = toolDrag ? toolDrag.tool : activeTool;

    if (!this.bgCache || this.bgMapId !== map.id) {
      this.bgMapId = map.id;
      this.bgCache = this.buildBgCache(L.width, L.height, map.id);
    }

    ctx.save();
    if (state.screenShake > 0) {
      const mag = state.screenShake * 6.0;
      ctx.translate((Math.random() - 0.5) * mag, (Math.random() - 0.5) * mag);
    }

    if (this.bgCache) {
      ctx.drawImage(this.bgCache, 0, 0);
    } else {
      ctx.fillStyle = INK_PALETTE.grassTop;
      ctx.fillRect(0, 0, L.width, L.height);
    }

    const mergeSource =
      !drag && !effectiveTool ? this.getSelectedMergeSource(state, selected) : null;

    this.drawBoardCells(ctx, state, map, drag);
    this.drawRoadTraps(ctx, state, map);
    this.drawStuckArrows(ctx, state);
    this.drawIntimidateEdgeCue(ctx, state);
    this.drawCornerDangerGlyphs(ctx, state, map);
    this.drawCenterDivider(ctx, L);
    this.drawRangeIndicator(ctx, state, drag, selected, 'under', map);
    this.drawUnitsAndHeroes(ctx, state, drag, selected, mergeSource);
    this.drawSpiritSnakes(ctx, state);
    this.drawInkSpillOverlay(ctx, state);
    if (effectiveTool && !drag) {
      this.drawToolTargetHighlights(ctx, state, effectiveTool);
    }
    this.drawShovelDigOverlays(ctx, state);
    this.drawEnemies(ctx, state, map);
    this.drawAdouUnits(ctx, state, map);
    this.drawProjectiles(ctx, state);
    this.drawEffects(ctx, state);
    this.drawRangeIndicator(ctx, state, drag, selected, 'outline', map);
    this.drawBench(ctx, state, drag, effectiveTool, selected, mergeSource);
    this.drawRecruitArcs(ctx, state);
    this.drawDragGuides(ctx, state, drag, map);
    this.drawToolDragGuides(ctx, state, toolDrag);
    this.drawFloatingTexts(ctx, state);
    this.drawGoalBubbles(ctx, state, map);

    if (state.banner) {
      this.drawHeroBanner(ctx, state);
    }

    if (state.toast) {
      this.drawToast(ctx, state.toast.text, Math.min(1, state.toast.timer * 2));
    }

    ctx.restore();
  }

  /** Find adjacent heroChar partner when hovering a potential 2×1 hero fusion */
  private findFusePartner(
    state: GameState,
    side: Side,
    from: DragLocation,
    hoverC: number,
    hoverR: number,
    char: string,
  ): { partnerC: number; partnerR: number; minC: number } | null {
    const hoverCell = getCell(state, hoverC, hoverR);
    const swappedChar =
      hoverCell?.occupant?.type === 'heroChar' ? hoverCell.occupant.char : null;

    const getCharAt = (tc: number, tr: number): string | null => {
      if (from.zone === 'board' && from.c === tc && from.r === tr) {
        return swappedChar;
      }
      const cell = getCell(state, tc, tr);
      if (!cell || cell.owner !== side || cell.kind !== 'unlocked') return null;
      if (cell.occupant?.type === 'heroChar') return cell.occupant.char;
      return null;
    };

    let best: { partnerC: number; partnerR: number; minC: number; rank: number } | null = null;
    const leftC = getCharAt(hoverC - 1, hoverR);
    if (leftC) {
      const res = resolveHeroPair(leftC, char);
      if (res) {
        best = {
          partnerC: hoverC - 1,
          partnerR: hoverR,
          minC: hoverC - 1,
          rank: res.rarity === 'gold' ? 2 : 1,
        };
      }
    }
    const rightC = getCharAt(hoverC + 1, hoverR);
    if (rightC) {
      const res = resolveHeroPair(char, rightC);
      if (res) {
        const rank = res.rarity === 'gold' ? 2 : 1;
        if (!best || rank > best.rank) {
          best = { partnerC: hoverC + 1, partnerR: hoverR, minC: hoverC, rank };
        }
      }
    }
    return best ? { partnerC: best.partnerC, partnerR: best.partnerR, minC: best.minC } : null;
  }

  private drawBoardCells(
    ctx: CanvasRenderingContext2D,
    state: GameState,
    map: MapDef,
    drag: DragVisualState | null,
  ): void {
    const L = this.layout;
    const cs = L.cellSize;
    const pulse = 0.5 + 0.5 * Math.sin(state.time * 9.0);

    for (let r = 0; r < BOARD_ROWS; r++) {
      for (let c = 0; c < BOARD_COLS; c++) {
        const cell = state.cells[r][c];
        if (cell.kind === 'void') continue;
        const x = L.board.x + c * cs;
        const y = L.board.y + r * cs;

        if (cell.kind === 'road') {
          ctx.fillStyle = INK_PALETTE.road;
          ctx.fillRect(x, y, cs, cs);
          ctx.strokeStyle = INK_PALETTE.roadGrid;
          ctx.lineWidth = 1;
          ctx.strokeRect(x + 0.5, y + 0.5, cs - 1, cs - 1);

          if (cell.isSpawn) {
            this.drawSpawnGate(
              ctx,
              x,
              y,
              cs,
              cell.owner === 'top',
              state.sides[cell.owner].spawnGateOpen,
            );
          }
        } else if (cell.kind === 'locked') {
          // Cool slate-grey locked tile (#737a75) with subtle bevel, NO diagonal gloss streaks
          ctx.fillStyle = INK_PALETTE.locked;
          ctx.fillRect(x, y, cs, cs);
          ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
          ctx.fillRect(x + 1.5, y + 1.5, cs - 3, 2);
          ctx.fillStyle = 'rgba(0, 0, 0, 0.14)';
          ctx.fillRect(x + 1.5, y + cs - 3.5, cs - 3, 2);

          ctx.strokeStyle = INK_PALETTE.lockedGrid;
          ctx.lineWidth = 1;
          ctx.strokeRect(x + 0.5, y + 0.5, cs - 1, cs - 1);
        } else {
          // Warm ivory ceramic unlocked tile (#f6f4eb) with soft tactile inner-edge shading
          const digDur = cell.digDuration && cell.digDuration > 0 ? cell.digDuration : 0.45;
          const digFrac =
            cell.digTimer && cell.digTimer > 0 ? Math.min(1, cell.digTimer / digDur) : 0;
          const pop = cell.unlockPop;

          ctx.save();
          if (pop > 0 && digFrac === 0) {
            const s = 1 + Math.sin(pop * Math.PI) * 0.09;
            ctx.translate(x + cs / 2, y + cs / 2);
            ctx.scale(s, s);
            ctx.translate(-(x + cs / 2), -(y + cs / 2));
          }

          ctx.fillStyle = INK_PALETTE.unlocked;
          ctx.fillRect(x, y, cs, cs);

          // Tactile ceramic inner bevel shading (soft bottom-right shadow + crisp top-left highlight)
          ctx.fillStyle = INK_PALETTE.unlockedBevel;
          ctx.fillRect(x + 1, y + cs - 3.5, cs - 2, 2.5);
          ctx.fillRect(x + cs - 3.5, y + 1, 2.5, cs - 2);
          ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
          ctx.fillRect(x + 1.5, y + 1.5, cs - 4, 2);

          // Earth crack clearing during shovel dig (never on occupied merged tiles!)
          const earthRemaining =
            digFrac > 0 ? digFrac : !cell.occupant && pop > 0.45 ? (pop - 0.45) / 0.55 : 0;
          if (earthRemaining > 0.02) {
            ctx.fillStyle = INK_PALETTE.locked;
            ctx.globalAlpha = Math.min(0.86, earthRemaining * 0.9);
            const inset = (1 - earthRemaining) * cs * 0.44;
            ctx.fillRect(x + inset, y + inset, cs - inset * 2, cs - inset * 2);
            ctx.globalAlpha = 1;
          }

          ctx.strokeStyle = 'rgba(54, 52, 48, 0.46)';
          ctx.lineWidth = 1;
          ctx.strokeRect(x + 0.5, y + 0.5, cs - 1, cs - 1);
          ctx.restore();
        }

        // Authentic drag highlights (frame 451 & 235): yellow inner glow + `+` on valid empty unlocked cells
        if (drag && cell.owner === 'bottom') {
          const isHover =
            drag.hover?.zone === 'board' && drag.hover.c === c && drag.hover.r === r;
          const p = previewDrop(state, 'bottom', drag.from, { zone: 'board', c, r });

          if (p.valid) {
            if (p.fuseRarity) {
              const isGold = p.fuseRarity === 'gold';
              ctx.fillStyle = isGold
                ? `rgba(242, 184, 36, ${(isHover ? 0.3 : 0.14 + pulse * 0.08).toFixed(2)})`
                : `rgba(155, 81, 224, ${(isHover ? 0.28 : 0.13 + pulse * 0.08).toFixed(2)})`;
              ctx.fillRect(x + 2, y + 2, cs - 4, cs - 4);
              ctx.strokeStyle = isGold ? '#f2b824' : '#9b51e0';
              ctx.lineWidth = 2.4;
              ctx.strokeRect(x + 2, y + 2, cs - 4, cs - 4);
            } else if (p.action === 'unlock') {
              ctx.fillStyle = isHover
                ? 'rgba(245, 214, 96, 0.32)'
                : `rgba(245, 214, 96, ${(0.12 + pulse * 0.08).toFixed(2)})`;
              ctx.fillRect(x + 2, y + 2, cs - 4, cs - 4);
              ctx.strokeStyle = 'rgba(236, 200, 74, 0.82)';
              ctx.lineWidth = 2;
              ctx.strokeRect(x + 2, y + 2, cs - 4, cs - 4);
            } else if (p.action === 'merge') {
              ctx.strokeStyle = `rgba(64, 172, 108, ${(0.68 + pulse * 0.26).toFixed(2)})`;
              ctx.lineWidth = 2.2;
              ctx.strokeRect(x + 2, y + 2, cs - 4, cs - 4);
            } else if (p.action === 'move' && !cell.occupant) {
              // Authentic warm yellow inner glow + `+` matching frame 451
              ctx.fillStyle = isHover
                ? 'rgba(255, 248, 188, 0.52)'
                : 'rgba(252, 244, 172, 0.24)';
              ctx.fillRect(x + 2, y + 2, cs - 4, cs - 4);
              ctx.strokeStyle = 'rgba(224, 210, 104, 0.86)';
              ctx.lineWidth = 2;
              ctx.strokeRect(x + 2.5, y + 2.5, cs - 5, cs - 5);
              this.drawEmptyPlus(ctx, x + cs / 2, y + cs / 2, cs);
            }
          }
        }
      }
    }

    // 2×1 hero fusion bridge preview when hovering a valid fuse spot
    if (drag && drag.hover?.zone === 'board' && drag.item.type === 'heroChar') {
      const p = previewDrop(state, 'bottom', drag.from, drag.hover);
      if (p.valid && p.fuseRarity) {
        const partner = this.findFusePartner(
          state,
          'bottom',
          drag.from,
          drag.hover.c,
          drag.hover.r,
          drag.item.char,
        );
        if (partner) {
          const bx = L.board.x + partner.minC * cs + 1.5;
          const by = L.board.y + partner.partnerR * cs + 1.5;
          const isGold = p.fuseRarity === 'gold';
          ctx.save();
          ctx.strokeStyle = isGold ? '#f2b824' : '#9b51e0';
          ctx.lineWidth = 2.8 + pulse * 1.1;
          ctx.shadowColor = isGold ? 'rgba(242, 184, 36, 0.8)' : 'rgba(155, 81, 224, 0.74)';
          ctx.shadowBlur = 10 + pulse * 5;
          ctx.beginPath();
          ctx.roundRect(bx, by, cs * 2 - 3, cs - 3, 4);
          ctx.stroke();
          ctx.restore();
        }
      }
    }

    // Opening direction chevrons near the spawn/path entry (matching frame 149; gone in battle)
    if (state.phase === 'opening') {
      this.drawRoadChevrons(ctx, map, L, state.time, true);
    }

    // Thick crisp #1e1c1a ink outlines separating buildable islands from roads
    ctx.strokeStyle = INK_PALETTE.ink;
    ctx.lineWidth = 2.3;
    ctx.lineCap = 'square';
    for (let r = 0; r < BOARD_ROWS; r++) {
      for (let c = 0; c < BOARD_COLS; c++) {
        const cur = state.cells[r][c];
        if (cur.kind === 'void') continue;
        const x = L.board.x + c * cs;
        const y = L.board.y + r * cs;

        const isEdge = (nr: number, nc: number) => {
          if (nr < 0 || nr >= BOARD_ROWS || nc < 0 || nc >= BOARD_COLS) return false;
          const nb = state.cells[nr][nc];
          if (nb.kind === 'void') return true;
          return (cur.kind === 'road') !== (nb.kind === 'road');
        };

        if (isEdge(r - 1, c)) {
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(x + cs, y);
          ctx.stroke();
        }
        if (isEdge(r + 1, c)) {
          ctx.beginPath();
          ctx.moveTo(x, y + cs);
          ctx.lineTo(x + cs, y + cs);
          ctx.stroke();
        }
        if (isEdge(r, c - 1)) {
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(x, y + cs);
          ctx.stroke();
        }
        if (isEdge(r, c + 1)) {
          ctx.beginPath();
          ctx.moveTo(x + cs, y);
          ctx.lineTo(x + cs, y + cs);
          ctx.stroke();
        }
      }
    }
  }

  private drawEmptyPlus(ctx: CanvasRenderingContext2D, cx: number, cy: number, size: number): void {
    const arm = Math.max(4, size * 0.11);
    ctx.save();
    ctx.strokeStyle = '#9e9c7a';
    ctx.lineWidth = Math.max(2, size * 0.048);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - arm, cy);
    ctx.lineTo(cx + arm, cy);
    ctx.moveTo(cx, cy - arm);
    ctx.lineTo(cx, cy + arm);
    ctx.stroke();
    ctx.restore();
  }

  /** Hand-drawn dark jagged ink pitfall craters placed on the road via 陷阱 tactical */
  private drawRoadTraps(ctx: CanvasRenderingContext2D, state: GameState, map: MapDef): void {
    if (state.traps.length === 0) return;
    const L = this.layout;
    const cs = L.cellSize;

    for (const trap of state.traps) {
      const p = samplePath(map, trap.side, trap.pathDist);
      const sp = cellToScreen(L, p.x, p.y);
      const fade = Math.min(1, trap.life / 1.0);
      const rx = cs * 0.36;
      const ry = cs * 0.25;

      ctx.save();
      ctx.translate(sp.x, sp.y + cs * 0.04);
      ctx.globalAlpha = fade;

      // Outer ragged cracked earth rim
      const spikes = 12;
      ctx.fillStyle = '#3c3a37';
      ctx.strokeStyle = '#181614';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      for (let i = 0; i < spikes; i++) {
        const a = (Math.PI * 2 * i) / spikes;
        const j = i % 2 === 0 ? 1.12 : 0.88;
        const px = Math.cos(a) * rx * j;
        const py = Math.sin(a) * ry * j;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Concentric rim cracks radiating outward
      ctx.strokeStyle = 'rgba(24, 22, 20, 0.72)';
      ctx.lineWidth = 1.1;
      for (let i = 0; i < 6; i++) {
        const a = (Math.PI * 2 * i) / 6 + 0.3;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * rx * 0.92, Math.sin(a) * ry * 0.92);
        ctx.lineTo(Math.cos(a) * rx * 1.24, Math.sin(a) * ry * 1.24);
        ctx.stroke();
      }

      // Deep dark ink pitfall abyss interior
      ctx.fillStyle = '#141312';
      ctx.beginPath();
      ctx.ellipse(0, 0.5, rx * 0.76, ry * 0.72, 0, 0, Math.PI * 2);
      ctx.fill();

      // Subtle inner depth highlight arc
      ctx.strokeStyle = 'rgba(130, 134, 126, 0.36)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.ellipse(0, 1.5, rx * 0.52, ry * 0.48, 0, Math.PI * 0.15, Math.PI * 0.85);
      ctx.stroke();

      // Remaining trap charge pips (1..maxCharges) cleanly below rim
      const pipCount = Math.max(1, trap.maxCharges);
      const pipGap = 6.2;
      const pipY = ry + 5.2;
      for (let i = 0; i < pipCount; i++) {
        const px = (i - (pipCount - 1) / 2) * pipGap;
        ctx.fillStyle = i < trap.charges ? '#f3c85c' : 'rgba(28, 26, 24, 0.45)';
        ctx.strokeStyle = '#181614';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.arc(px, pipY, 2.3, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }

      ctx.restore();
    }
  }

  /** Feathered ink arrows briefly embedded in the road after bow shots (frames 451 & 326) */
  private drawStuckArrows(ctx: CanvasRenderingContext2D, state: GameState): void {
    const L = this.layout;
    const cs = L.cellSize;

    for (const fx of state.effects) {
      if (fx.kind !== 'stuckArrow') continue;
      const t = 1 - fx.life / Math.max(0.001, fx.maxLife);
      const alpha = t <= 0.7 ? 0.9 : 0.9 * Math.max(0, 1 - (t - 0.7) / 0.3);
      if (alpha <= 0.02) continue;

      const sp = cellToScreen(L, fx.x, fx.y);
      const isFire = fx.color === '#ea580c';
      const quiver = t < 0.12 ? Math.sin(t * 95) * (1 - t / 0.12) * 0.16 : 0;
      const shaftLen = cs * 0.27;

      ctx.save();
      ctx.translate(sp.x, sp.y);
      ctx.globalAlpha = alpha;

      // Subtle elliptical puncture / ground shadow dot at embedded tip
      ctx.fillStyle = 'rgba(24, 22, 20, 0.38)';
      ctx.beginPath();
      ctx.ellipse(0, 1.2, 2.8, 1.5, 0, 0, Math.PI * 2);
      ctx.fill();

      // Angled embedded shaft + crisp V fletching (tip anchored at 0,0)
      ctx.rotate((fx.angle || 0) + quiver);
      ctx.strokeStyle = isFire ? '#c2410c' : '#181614';
      ctx.lineWidth = 1.7;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-shaftLen, 0);
      ctx.lineTo(0, 0);
      ctx.stroke();

      // Crisp feathered V-fletching at tail
      ctx.strokeStyle = isFire ? '#f59e0b' : '#262422';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(-shaftLen + 3.2, 0);
      ctx.lineTo(-shaftLen - 2.6, -3.4);
      ctx.moveTo(-shaftLen + 3.2, 0);
      ctx.lineTo(-shaftLen - 2.6, 3.4);
      ctx.moveTo(-shaftLen + 6.2, 0);
      ctx.lineTo(-shaftLen + 1.0, -2.8);
      ctx.moveTo(-shaftLen + 6.2, 0);
      ctx.lineTo(-shaftLen + 1.0, 2.8);
      ctx.stroke();

      ctx.restore();
    }
  }

  /** Dramatic translucent black ink-wash splatters clinging to an ink-slowed half (砚台 5s debuff) */
  private drawInkSpillOverlay(ctx: CanvasRenderingContext2D, state: GameState): void {
    const L = this.layout;
    const cs = L.cellSize;

    for (const side of ['top', 'bottom'] as const) {
      const timer = state.sides[side].inkSlowTimer;
      if (timer <= 0) continue;

      const fadeOut = Math.min(1, timer / 0.8);
      const halfY = side === 'top' ? L.board.y : L.board.y + L.board.h * 0.5;
      const halfH = L.board.h * 0.5;

      ctx.save();
      // Clip cleanly to the afflicted half's buildable arena interior
      ctx.beginPath();
      ctx.rect(L.board.x + cs * 0.85, halfY + 2, L.board.w - cs * 1.7, halfH - 4);
      ctx.clip();

      // Subtle translucent dark ink wash tint over afflicted half
      ctx.fillStyle = `rgba(20, 22, 22, ${(0.14 * fadeOut).toFixed(3)})`;
      ctx.fillRect(L.board.x + cs * 0.85, halfY + 2, L.board.w - cs * 1.7, halfH - 4);

      // 5 dramatic multi-lobe organic black ink-wash blotches clinging to the tiles
      const blotches =
        side === 'top'
          ? [
              { gx: 2.3, gy: 1.7, r: 0.76, seed: 11 },
              { gx: 4.1, gy: 2.3, r: 0.92, seed: 23 },
              { gx: 5.5, gy: 1.8, r: 0.72, seed: 37 },
              { gx: 3.1, gy: 3.3, r: 0.84, seed: 53 },
              { gx: 5.2, gy: 3.5, r: 0.74, seed: 71 },
            ]
          : [
              { gx: 2.4, gy: 6.4, r: 0.82, seed: 19 },
              { gx: 4.0, gy: 7.2, r: 0.94, seed: 31 },
              { gx: 5.5, gy: 6.7, r: 0.76, seed: 47 },
              { gx: 2.8, gy: 8.1, r: 0.78, seed: 61 },
              { gx: 4.9, gy: 8.2, r: 0.8, seed: 83 },
            ];

      const dripShift = Math.min(cs * 0.16, (5.0 - Math.min(5.0, timer)) * cs * 0.032);
      ctx.fillStyle = `rgba(18, 20, 20, ${(0.44 * fadeOut).toFixed(3)})`;

      for (const b of blotches) {
        const sp = cellToScreen(L, b.gx, b.gy);
        const hash = (k: number) => {
          const v = Math.sin(b.seed * 13.7 + k * 19.19) * 43758.5453;
          return v - Math.floor(v);
        };
        const rad = cs * b.r;
        const lobes = 10;
        const pts: { x: number; y: number }[] = [];
        for (let i = 0; i < lobes; i++) {
          const a = (Math.PI * 2 * i) / lobes + (hash(i) - 0.5) * 0.25;
          const rr = rad * (0.68 + hash(i + 15) * 0.52);
          pts.push({ x: sp.x + Math.cos(a) * rr, y: sp.y + dripShift + Math.sin(a) * rr });
        }

        ctx.beginPath();
        for (let i = 0; i < lobes; i++) {
          const prev = pts[(i - 1 + lobes) % lobes];
          const cur = pts[i];
          const next = pts[(i + 1) % lobes];
          const mx1 = (prev.x + cur.x) * 0.5;
          const my1 = (prev.y + cur.y) * 0.5;
          const mx2 = (cur.x + next.x) * 0.5;
          const my2 = (cur.y + next.y) * 0.5;
          if (i === 0) ctx.moveTo(mx1, my1);
          ctx.quadraticCurveTo(cur.x, cur.y, mx2, my2);
        }
        ctx.closePath();
        ctx.fill();

        // Satellite ink splash droplets around each blotch
        for (let d = 0; d < 4; d++) {
          const da = (Math.PI * 2 * d) / 4 + hash(d + 40) * 1.1;
          const dd = rad * (1.05 + hash(d + 60) * 0.35);
          const dr = Math.max(2.2, cs * (0.045 + hash(d + 80) * 0.045));
          ctx.beginPath();
          ctx.arc(sp.x + Math.cos(da) * dd, sp.y + dripShift + Math.sin(da) * dd, dr, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      ctx.restore();
    }
  }

  /** Subtle dark-red ink shimmer on bottom-half board edges during Lv Bu's 无双 intimidation */
  private drawIntimidateEdgeCue(ctx: CanvasRenderingContext2D, state: GameState): void {
    const timer = state.sides.bottom.intimidateTimer;
    if (timer <= 0) return;
    const L = this.layout;
    const x = L.board.x;
    const y = L.board.y + L.board.h * 0.5;
    const w = L.board.w;
    const h = L.board.h * 0.5;
    const fade = Math.min(1, timer / 0.4);
    const pulse = 0.68 + 0.32 * Math.sin(state.time * 10.5);
    const edgeThick = Math.max(8, L.cellSize * 0.28);

    ctx.save();
    // Subtle dark-red ink rim along the 4 edges of the bottom battlefield
    const topGrad = ctx.createLinearGradient(0, y, 0, y + edgeThick);
    topGrad.addColorStop(0, `rgba(158, 26, 22, ${(0.28 * fade * pulse).toFixed(3)})`);
    topGrad.addColorStop(1, 'rgba(158, 26, 22, 0)');
    ctx.fillStyle = topGrad;
    ctx.fillRect(x, y, w, edgeThick);

    const botGrad = ctx.createLinearGradient(0, y + h, 0, y + h - edgeThick);
    botGrad.addColorStop(0, `rgba(158, 26, 22, ${(0.28 * fade * pulse).toFixed(3)})`);
    botGrad.addColorStop(1, 'rgba(158, 26, 22, 0)');
    ctx.fillStyle = botGrad;
    ctx.fillRect(x, y + h - edgeThick, w, edgeThick);

    const leftGrad = ctx.createLinearGradient(x, 0, x + edgeThick, 0);
    leftGrad.addColorStop(0, `rgba(158, 26, 22, ${(0.24 * fade * pulse).toFixed(3)})`);
    leftGrad.addColorStop(1, 'rgba(158, 26, 22, 0)');
    ctx.fillStyle = leftGrad;
    ctx.fillRect(x, y, edgeThick, h);

    const rightGrad = ctx.createLinearGradient(x + w, 0, x + w - edgeThick, 0);
    rightGrad.addColorStop(0, `rgba(158, 26, 22, ${(0.24 * fade * pulse).toFixed(3)})`);
    rightGrad.addColorStop(1, 'rgba(158, 26, 22, 0)');
    ctx.fillStyle = rightGrad;
    ctx.fillRect(x + w - edgeThick, y, edgeThick, h);

    ctx.strokeStyle = `rgba(168, 30, 24, ${(0.48 * fade * pulse).toFixed(3)})`;
    ctx.lineWidth = 2;
    ctx.strokeRect(x + 1, y + 1, w - 2, h - 2);
    ctx.restore();
  }

  /** Big translucent crimson brush `危` painted directly on a road bend near Adou on any map (frame 319) */
  private drawCornerDangerGlyphs(ctx: CanvasRenderingContext2D, state: GameState, map: MapDef): void {
    const L = this.layout;
    const cs = L.cellSize;

    for (const side of ['top', 'bottom'] as const) {
      const pulse = state.sides[side].dangerPulse;
      if (pulse <= 0) continue;
      const path = getPath(map, side);
      const bend = path[Math.max(1, path.length - 4)];
      const sp = cellToScreen(L, bend.c + 0.5, bend.r + 0.5);
      const wave = 0.72 + 0.28 * Math.sin(state.time * 8.5);
      ctx.save();
      ctx.translate(sp.x, sp.y);
      ctx.globalAlpha = Math.min(0.68, (0.32 + pulse * 0.36) * wave);
      ctx.font = `bold ${Math.round(cs * 0.86)}px ${CALLIGRAPHY}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#c43429';
      ctx.fillText('危', 0, cs * 0.04);
      ctx.restore();
    }
  }

  private drawRoadChevrons(
    ctx: CanvasRenderingContext2D,
    map: MapDef,
    L: BoardLayout,
    time: number,
    isOpening: boolean,
  ): void {
    const cs = L.cellSize;
    ctx.save();
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    for (const side of ['top', 'bottom'] as const) {
      const path = getPath(map, side);
      const a = path[1];
      const b = path[2];
      const ang = Math.atan2(b.r - a.r, b.c - a.c);
      const sp = cellToScreen(L, a.c + 0.5, a.r + 0.5);

      ctx.save();
      ctx.translate(sp.x, sp.y);
      ctx.rotate(ang);
      const offsets = [-cs * 0.16, cs * 0.14];
      for (let i = 0; i < offsets.length; i++) {
        const ox = offsets[i];
        const glow = (isOpening ? 0.78 : 0.42) + 0.22 * Math.sin(time * 4.8 - i * 1.3);
        ctx.globalAlpha = Math.min(1, glow);
        // Chunky dark-outlined terracotta chevron matching frame 149
        ctx.strokeStyle = '#1e1c1a';
        ctx.lineWidth = 4.6;
        ctx.beginPath();
        ctx.moveTo(ox - cs * 0.14, -cs * 0.22);
        ctx.lineTo(ox + cs * 0.1, 0);
        ctx.lineTo(ox - cs * 0.14, cs * 0.22);
        ctx.stroke();

        ctx.strokeStyle = i === 0 ? '#d8663a' : '#c44528';
        ctx.lineWidth = 2.4;
        ctx.stroke();
      }
      ctx.restore();
    }
    ctx.restore();
  }

  /**
   * Authentic brown riveted wooden spiked double-door gate (matching frames 149, 427, 400, 458, 348):
   * - Closed (openAmount = 0): riveted brown planks + interlocking white triangular spikes down center.
   * - Open (openAmount -> 1): planks smoothly part outward, spikes retract, revealing the dark-backed
   *   diagonal wooden criss-cross diamond lattice inside the doorway (frames 458 & 348).
   */
  private drawSpawnGate(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    cs: number,
    isTop: boolean,
    openAmount = 0,
  ): void {
    const open = Math.max(0, Math.min(1, openAmount));
    const eOpen = open * open * (3 - 2 * open);

    ctx.save();
    ctx.translate(x, y);

    const pad = 1.5;
    const innerW = cs - pad * 2;
    const h = cs - pad * 2;
    const basePlankW = cs * (0.34 - eOpen * 0.065);
    const leftPlankW = isTop ? basePlankW : basePlankW * 0.96;
    const rightPlankW = isTop ? basePlankW * 0.96 : basePlankW;

    // Clip interior doorway elements cleanly within the gate frame
    ctx.save();
    ctx.beginPath();
    ctx.rect(pad, pad, innerW, h);
    ctx.clip();

    // Dark recessed doorway backing
    ctx.fillStyle = eOpen > 0.25 ? '#48403b' : '#3a3430';
    ctx.fillRect(pad, pad, innerW, h);

    // 1. Open diagonal wooden criss-cross diamond lattice (frames 458 & 348)
    if (eOpen > 0.08) {
      const latticeAlpha = Math.min(1, (eOpen - 0.08) / 0.36);
      const gapL = pad + leftPlankW - 1.5;
      const gapR = cs - pad - rightPlankW + 1.5;
      const segs = 3;
      const segH = h / segs;

      ctx.save();
      ctx.globalAlpha = latticeAlpha;
      ctx.lineCap = 'butt';
      ctx.lineJoin = 'miter';

      const drawCrisscross = (strokeStyle: string, lineWidth: number) => {
        ctx.strokeStyle = strokeStyle;
        ctx.lineWidth = lineWidth;
        ctx.beginPath();
        for (let i = 0; i < segs; i++) {
          const sy = pad + i * segH;
          const ey = sy + segH;
          ctx.moveTo(gapL, sy);
          ctx.lineTo(gapR, ey);
          ctx.moveTo(gapR, sy);
          ctx.lineTo(gapL, ey);
        }
        ctx.stroke();
      };

      // Thick comic ink outline + warm cream-white wooden lattice slats
      drawCrisscross(INK_PALETTE.ink, Math.max(3.6, cs * 0.095));
      drawCrisscross('#eeebe3', Math.max(1.7, cs * 0.046));
      ctx.restore();
    }

    // 2. Closed interlocking white triangular spikes (retract cleanly behind planks when opening)
    if (eOpen < 0.58) {
      const retract = Math.min(1, eOpen / 0.58);
      const spikeAlpha = 1 - retract * retract;
      const shift = retract * cs * 0.22;
      const spikeCount = 3;
      const segH = h / spikeCount;

      ctx.save();
      ctx.globalAlpha = spikeAlpha;
      ctx.fillStyle = '#f2f0ea';
      ctx.strokeStyle = INK_PALETTE.ink;
      ctx.lineWidth = 1.4;
      for (let i = 0; i < spikeCount; i++) {
        const sy = pad + i * segH;
        // Left spikes pointing right
        ctx.beginPath();
        ctx.moveTo(pad + leftPlankW - 1 - shift, sy + 1);
        ctx.lineTo(cs * 0.54 - shift, sy + segH * 0.5);
        ctx.lineTo(pad + leftPlankW - 1 - shift, sy + segH - 1);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Right spikes pointing left
        ctx.beginPath();
        ctx.moveTo(cs - pad - rightPlankW + 1 + shift, sy + 1);
        ctx.lineTo(cs * 0.46 + shift, sy + segH * 0.5);
        ctx.lineTo(cs - pad - rightPlankW + 1 + shift, sy + segH - 1);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }

    // 3. Left & right brown riveted wooden gate planks
    const drawPlank = (px: number, pw: number) => {
      ctx.fillStyle = '#9c715c';
      ctx.strokeStyle = INK_PALETTE.ink;
      ctx.lineWidth = 1.8;
      ctx.fillRect(px, pad, pw, h);
      ctx.strokeRect(px, pad, pw, h);

      // Subtle vertical wood grain seam
      ctx.strokeStyle = 'rgba(46, 28, 20, 0.28)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(px + pw * 0.34, pad + 2);
      ctx.lineTo(px + pw * 0.34, pad + h - 2);
      ctx.stroke();

      const rivetR = Math.max(2.0, cs * 0.052);
      for (let i = 0; i < 3; i++) {
        const ry = pad + (i + 0.5) * (h / 3);
        ctx.fillStyle = '#c49880';
        ctx.strokeStyle = INK_PALETTE.ink;
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.arc(px + pw * 0.5, ry, rivetR, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    };

    drawPlank(pad, leftPlankW);
    drawPlank(cs - pad - rightPlankW, rightPlankW);

    ctx.restore(); // end clip

    // Crisp outer ink border around gate doorway
    ctx.strokeStyle = INK_PALETTE.ink;
    ctx.lineWidth = 1.8;
    ctx.strokeRect(pad, pad, innerW, h);

    ctx.restore();
  }

  /** Jagged dark stone crenellated center wall separating top & bottom halves (frames 149, 427, 319) */
  private drawCenterDivider(ctx: CanvasRenderingContext2D, L: BoardLayout): void {
    const cs = L.cellSize;
    const midY = L.board.y + (BOARD_ROWS / 2) * cs;
    const startX = L.board.x;
    const totalW = L.board.w;

    ctx.save();
    ctx.fillStyle = '#5d625e';
    ctx.strokeStyle = INK_PALETTE.ink;
    ctx.lineWidth = 1.8;

    // Jagged/crenellated low stone wall silhouette
    const step = Math.max(12, cs * 0.34);
    ctx.beginPath();
    ctx.moveTo(startX, midY + 3.5);
    ctx.lineTo(startX, midY - 3);
    for (let sx = startX; sx < startX + totalW; sx += step) {
      const x1 = Math.min(startX + totalW, sx + step * 0.18);
      const x2 = Math.min(startX + totalW, sx + step * 0.62);
      const x3 = Math.min(startX + totalW, sx + step * 0.78);
      const x4 = Math.min(startX + totalW, sx + step);
      ctx.lineTo(x1, midY - 3);
      ctx.lineTo(x1 + 1.5, midY - 6.2);
      ctx.lineTo(x2 - 1.5, midY - 6.2);
      ctx.lineTo(x2, midY - 3);
      ctx.lineTo(x3, midY - 3);
      ctx.lineTo(x4, midY - 3);
    }
    ctx.lineTo(startX + totalW, midY + 3.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  /** Check best hero-fusion rarity if two characters can fuse in either order */
  private bestPairRarity(a: string, b: string): HeroRarity | null {
    const r1 = resolveHeroPair(a, b);
    const r2 = resolveHeroPair(b, a);
    if (r1?.rarity === 'gold' || r2?.rarity === 'gold') return 'gold';
    if (r1 || r2) return 'purple';
    return null;
  }

  /** Check if a bench heroChar matches any sleeping heroChar already on the player's board */
  private findBoardMatchRarityForBenchChar(state: GameState, char: string): HeroRarity | null {
    let best: HeroRarity | null = null;
    for (let r = 0; r < BOARD_ROWS; r++) {
      for (let c = 0; c < BOARD_COLS; c++) {
        const cell = state.cells[r][c];
        if (cell.owner !== 'bottom' || cell.kind !== 'unlocked') continue;
        if (cell.occupant?.type !== 'heroChar') continue;
        const m = this.bestPairRarity(char, cell.occupant.char);
        if (m === 'gold') return 'gold';
        if (m === 'purple') best = 'purple';
      }
    }
    return best;
  }

  /** Return the heroChar currently being dragged or selected by the player (if any) */
  private getActiveHeroChar(
    state: GameState,
    drag: DragVisualState | null,
    selected: SelectedUnit | null,
  ): string | null {
    if (drag?.item.type === 'heroChar') return drag.item.char;
    if (!drag && selected) {
      if (selected.zone === 'board') {
        const cell = getCell(state, selected.c, selected.r);
        if (cell?.occupant?.type === 'heroChar') return cell.occupant.char;
      } else {
        const item = state.sides.bottom.bench[selected.index];
        if (item?.type === 'heroChar') return item.char;
      }
    }
    return null;
  }

  /** Subtle breathing partner-match rim + tiny top-left 合 badge */
  private drawPartnerMatchCue(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    rarity: HeroRarity,
    time: number,
    strongPulse: boolean,
    showBadge: boolean,
  ): void {
    const pulse = 0.5 + 0.5 * Math.sin(time * (strongPulse ? 8.5 : 5.5));
    const isGold = rarity === 'gold';
    const stroke = isGold ? '#f2b824' : '#9b51e0';
    const glow = isGold ? 'rgba(242, 184, 36, 0.78)' : 'rgba(155, 81, 224, 0.72)';

    ctx.save();
    ctx.strokeStyle = stroke;
    ctx.lineWidth = strongPulse ? 2.4 + pulse * 0.9 : 1.8 + pulse * 0.6;
    ctx.shadowColor = glow;
    ctx.shadowBlur = strongPulse ? 9 + pulse * 5 : 5 + pulse * 4;
    ctx.strokeRect(x + 2, y + 2, w - 4, h - 4);
    ctx.shadowBlur = 0;

    if (showBadge) {
      const bs = Math.max(12, Math.round(Math.min(w, h) * 0.27));
      const bx = x + 3;
      const by = y + 3;
      ctx.fillStyle = isGold ? '#e5a418' : '#8b46cc';
      ctx.strokeStyle = '#181614';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.roundRect(bx, by, bs, bs, 3);
      ctx.fill();
      ctx.stroke();

      ctx.font = `900 ${Math.max(8, Math.round(bs * 0.72))}px ${CALLIGRAPHY}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#fff9e6';
      ctx.fillText('合', bx + bs / 2, by + bs / 2 + 0.5);
    }
    ctx.restore();
  }

  /** Return selected bottom-side soldier/heroChar/peasant location for merge-twin 升 highlights */
  private getSelectedMergeSource(
    state: GameState,
    selected: SelectedUnit | null,
  ): DragLocation | null {
    if (!selected) return null;
    if (selected.zone === 'bench') {
      const item = state.sides.bottom.bench[selected.index];
      if (item && (item.type === 'soldier' || item.type === 'heroChar' || item.type === 'peasant')) {
        return { zone: 'bench', index: selected.index };
      }
      return null;
    }
    const cell = getCell(state, selected.c, selected.r);
    const occ = cell?.occupant;
    if (
      cell &&
      cell.owner === 'bottom' &&
      occ &&
      (occ.type === 'soldier' || occ.type === 'heroChar' || occ.type === 'peasant')
    ) {
      return { zone: 'board', c: selected.c, r: selected.r };
    }
    return null;
  }

  /** Crisp pulsing emerald-ink border + tiny top-left 升 badge on mergeable twin units */
  private drawMergeTwinCue(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    time: number,
  ): void {
    const pulse = 0.5 + 0.5 * Math.sin(time * 8.0);
    ctx.save();
    ctx.strokeStyle = '#2f9e5b';
    ctx.lineWidth = 2.2 + pulse * 0.75;
    ctx.shadowColor = 'rgba(47, 158, 91, 0.72)';
    ctx.shadowBlur = 7 + pulse * 4;
    ctx.strokeRect(x + 2, y + 2, w - 4, h - 4);
    ctx.shadowBlur = 0;

    const bs = Math.max(12, Math.round(Math.min(w, h) * 0.27));
    const bx = x + 3;
    const by = y + 3;
    ctx.fillStyle = '#25854b';
    ctx.strokeStyle = '#181614';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(bx, by, bs, bs, 3);
    ctx.fill();
    ctx.stroke();

    ctx.font = `900 ${Math.max(8, Math.round(bs * 0.72))}px ${CALLIGRAPHY}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#f0fff4';
    ctx.fillText('升', bx + bs / 2, by + bs / 2 + 0.5);
    ctx.restore();
  }

  private drawUnitsAndHeroes(
    ctx: CanvasRenderingContext2D,
    state: GameState,
    drag: DragVisualState | null,
    selected: SelectedUnit | null,
    mergeSource: DragLocation | null = null,
  ): void {
    const L = this.layout;
    const cs = L.cellSize;
    const activeHeroChar = this.getActiveHeroChar(state, drag, selected);

    // Single-tile units (soldiers / sleeping single golden hero chars)
    for (let r = 0; r < BOARD_ROWS; r++) {
      for (let c = 0; c < BOARD_COLS; c++) {
        const cell = state.cells[r][c];
        const occ = cell.occupant;
        if (!occ || occ.type === 'heroRef') continue;
        const x = L.board.x + c * cs;
        const y = L.board.y + r * cs;

        const isSelected = !drag && selected?.zone === 'board' && selected.c === c && selected.r === r;
        const isDragOrigin = drag?.from.zone === 'board' && drag.from.c === c && drag.from.r === r;

        ctx.save();
        if (isSelected) {
          this.drawCornerBrackets(ctx, x, y, cs, cs, state.time);
        }
        // Snappy spring-pop on merged board units
        if (cell.unlockPop > 0 && cell.digTimer <= 0) {
          const popScale = 1 + Math.sin(cell.unlockPop * Math.PI) * 0.14;
          ctx.translate(x + cs / 2, y + cs / 2);
          ctx.scale(popScale, popScale);
          ctx.translate(-(x + cs / 2), -(y + cs / 2));
        }
        if (occ.type === 'soldier') {
          drawSoldierGlyph(
            ctx,
            x + cs / 2,
            y + cs / 2,
            cs,
            occ.kind,
            occ.level,
            occ.morph,
            occ.aimAngle,
            state.time,
            Boolean(occ.hasTarget),
          );
          const sideState = state.sides[cell.owner];
          const unitHasteT = occ.unitHasteTimer ?? 0;
          if (unitHasteT > 0) {
            this.drawUnitHasteRing(ctx, x, y, cs, cs, state.time, unitHasteT);
          }
          if (sideState.hasteTimer > 0 || unitHasteT > 0) {
            this.drawHasteWindWisps(
              ctx,
              x,
              y,
              cs,
              cs,
              state.time,
              Math.max(sideState.hasteTimer, unitHasteT),
              Math.max(sideState.hasteMult, occ.unitHasteMult ?? 1),
              r * 11 + c * 3,
            );
          }
          drawLevelBadge(ctx, x, y, cs, occ.level, '#181614');
          if (mergeSource && cell.owner === 'bottom' && !isSelected) {
            const p = previewDrop(state, 'bottom', mergeSource, { zone: 'board', c, r });
            if (p.valid && p.action === 'merge') {
              this.drawMergeTwinCue(ctx, x, y, cs, cs, state.time);
            }
          }
        } else if (occ.type === 'peasant') {
          const interval = peasantInterval(occ.level);
          const prog =
            state.phase === 'battle'
              ? Math.max(0, Math.min(1, 1 - occ.prodTimer / Math.max(0.1, interval)))
              : 0;
          drawPeasantGlyph(
            ctx,
            x + cs / 2,
            y + cs / 2,
            cs,
            occ.harvestPop,
            prog,
            state.phase === 'battle',
            state.time,
          );
          const sideState = state.sides[cell.owner];
          const unitHasteT = occ.unitHasteTimer ?? 0;
          if (unitHasteT > 0) {
            this.drawUnitHasteRing(ctx, x, y, cs, cs, state.time, unitHasteT);
          }
          if (sideState.hasteTimer > 0 || unitHasteT > 0) {
            this.drawHasteWindWisps(
              ctx,
              x,
              y,
              cs,
              cs,
              state.time,
              Math.max(sideState.hasteTimer, unitHasteT),
              Math.max(sideState.hasteMult, occ.unitHasteMult ?? 1),
              r * 13 + c * 5,
            );
          }
          drawLevelBadge(ctx, x, y, cs, occ.level, '#181614');
          if (mergeSource && cell.owner === 'bottom' && !isSelected) {
            const p = previewDrop(state, 'bottom', mergeSource, { zone: 'board', c, r });
            if (p.valid && p.action === 'merge') {
              this.drawMergeTwinCue(ctx, x, y, cs, cs, state.time);
            }
          }
        } else if (occ.type === 'heroChar') {
          drawHeroCharGlyph(ctx, x + cs / 2, y + cs / 2, cs, occ.char, true, state.time);
          drawLevelBadge(ctx, x, y, cs, occ.level, '#181614');
          // Active drag/select partner pulse on compatible sleeping board heroChars
          if (activeHeroChar && cell.owner === 'bottom' && !isSelected && !isDragOrigin) {
            const matchRarity = this.bestPairRarity(activeHeroChar, occ.char);
            if (matchRarity) {
              this.drawPartnerMatchCue(ctx, x, y, cs, cs, matchRarity, state.time, true, true);
            } else if (mergeSource) {
              const p = previewDrop(state, 'bottom', mergeSource, { zone: 'board', c, r });
              if (p.valid && p.action === 'merge') {
                this.drawMergeTwinCue(ctx, x, y, cs, cs, state.time);
              }
            }
          }
        }
        ctx.restore();
      }
    }

    // 2×1 Fused Heroes
    for (const h of state.heroes.values()) {
      const isSelected =
        !drag &&
        selected !== null &&
        selected.zone === 'board' &&
        selected.r === h.r &&
        (selected.c === h.c || selected.c === h.c + 1);
      this.drawHeroUnit(ctx, state, h, isSelected);

      // Highlight matching half of an upgradable 2×1 fused hero when a matching heroChar is selected
      if (mergeSource && h.side === 'bottom') {
        const pLeft = previewDrop(state, 'bottom', mergeSource, { zone: 'board', c: h.c, r: h.r });
        if (pLeft.valid && pLeft.action === 'merge') {
          this.drawMergeTwinCue(ctx, L.board.x + h.c * cs, L.board.y + h.r * cs, cs, cs, state.time);
        }
        const pRight = previewDrop(state, 'bottom', mergeSource, {
          zone: 'board',
          c: h.c + 1,
          r: h.r,
        });
        if (pRight.valid && pRight.action === 'merge') {
          this.drawMergeTwinCue(
            ctx,
            L.board.x + (h.c + 1) * cs,
            L.board.y + h.r * cs,
            cs,
            cs,
            state.time,
          );
        }
      }
    }
  }

  /** Crisp warm golden target highlight/shimmer on eligible player board units while 笔 / 神兵 / 练兵 / 攻速 is armed */
  private drawToolTargetHighlights(
    ctx: CanvasRenderingContext2D,
    state: GameState,
    activeTool: Exclude<ActiveToolMode, null>,
  ): void {
    const L = this.layout;
    const cs = L.cellSize;
    const pulse = 0.5 + 0.5 * Math.sin(state.time * 8.5);
    const isHaste = activeTool === 'haste';

    const drawBox = (x: number, y: number, w: number, h: number) => {
      ctx.save();
      ctx.fillStyle = isHaste
        ? `rgba(250, 204, 21, ${(0.2 + pulse * 0.14).toFixed(3)})`
        : `rgba(255, 224, 102, ${(0.18 + pulse * 0.14).toFixed(3)})`;
      ctx.fillRect(x + 2, y + 2, w - 4, h - 4);
      ctx.strokeStyle = isHaste
        ? `rgba(245, 158, 11, ${(0.82 + pulse * 0.18).toFixed(3)})`
        : `rgba(245, 194, 54, ${(0.78 + pulse * 0.22).toFixed(3)})`;
      ctx.lineWidth = 2.5;
      ctx.shadowColor = isHaste ? 'rgba(251, 191, 36, 0.85)' : 'rgba(255, 214, 72, 0.78)';
      ctx.shadowBlur = 7 + pulse * 4;
      ctx.strokeRect(x + 2.5, y + 2.5, w - 5, h - 5);
      ctx.restore();
    };

    for (let r = 0; r < BOARD_ROWS; r++) {
      for (let c = 0; c < BOARD_COLS; c++) {
        const cell = state.cells[r][c];
        if (cell.owner !== 'bottom' || cell.kind !== 'unlocked' || !cell.occupant) continue;
        const occ = cell.occupant;
        if (occ.type === 'heroRef') continue;
        const loc: DragLocation = { zone: 'board', c, r };
        let eligible = false;
        if (activeTool === 'brush') {
          eligible = getBrushOptions(state, 'bottom', loc).length > 0;
        } else if (activeTool === 'talisman') {
          eligible = canUseDivineTalisman(state, 'bottom', loc);
        } else if (activeTool === 'drill') {
          eligible =
            (occ.type === 'soldier' && occ.level < MAX_SOLDIER_LEVEL) ||
            (occ.type === 'peasant' && occ.level < MAX_PEASANT_LEVEL) ||
            (occ.type === 'heroChar' && occ.level < MAX_HERO_LEVEL);
        } else if (activeTool === 'haste') {
          eligible = occ.type === 'soldier' || occ.type === 'peasant';
        }
        if (eligible) {
          drawBox(L.board.x + c * cs, L.board.y + r * cs, cs, cs);
        }
      }
    }

    if (activeTool === 'talisman' || activeTool === 'drill' || activeTool === 'haste') {
      for (const h of state.heroes.values()) {
        if (h.side !== 'bottom') continue;
        const eligible =
          activeTool === 'haste'
            ? true
            : activeTool === 'drill'
              ? h.level < MAX_HERO_LEVEL
              : canUseDivineTalisman(state, 'bottom', { zone: 'board', c: h.c, r: h.r });
        if (eligible) {
          drawBox(L.board.x + h.c * cs, L.board.y + h.r * cs, cs * 2, cs);
        }
      }
    }
  }

  /** Draw standing shovel digging overlay on cells currently unlocking */
  private drawShovelDigOverlays(ctx: CanvasRenderingContext2D, state: GameState): void {
    const L = this.layout;
    const cs = L.cellSize;

    for (let r = 0; r < BOARD_ROWS; r++) {
      for (let c = 0; c < BOARD_COLS; c++) {
        const cell = state.cells[r][c];
        const digTimer = cell.digTimer;
        const digDur = cell.digDuration > 0 ? cell.digDuration : 0.45;
        const hasFx = state.effects.some(
          (fx) =>
            fx.kind === 'shovelDig' &&
            Math.abs(fx.x - (c + 0.5)) < 0.35 &&
            Math.abs(fx.y - (r + 0.5)) < 0.35,
        );
        if (hasFx) continue;

        let progress = -1;
        if (digTimer > 0) {
          progress = 1 - Math.min(1, digTimer / digDur);
        } else if (!cell.occupant && cell.unlockPop > 0.05) {
          progress = 1 - cell.unlockPop;
        }
        if (progress >= 0) {
          const sp = cellToScreen(L, c + 0.5, r + 0.5);
          drawShovelDigging(ctx, sp.x, sp.y, cs, progress);
        }
      }
    }
  }

  /**
   * Authentic 2×1 Fused Hero tile (matching frames 279, 319, 270, 287):
   * - Clean bright ivory interior
   * - Glowing purple (#9b51e0) or glowing gold (#f2b824) neon border
   * - Bold colored calligraphy + single top-right superscript level
   * - ZERO cluttered top/bottom bars inside the tile!
   * - Crisp hand-drawn weapon swinging/thrusting cleanly over the tile
   */
  private drawHeroUnit(
    ctx: CanvasRenderingContext2D,
    state: GameState,
    h: HeroUnit,
    isSelected: boolean,
  ): void {
    const L = this.layout;
    const cs = L.cellSize;
    const x = L.board.x + h.c * cs + 2;
    const y = L.board.y + h.r * cs + 2;
    const w = cs * 2 - 4;
    const hPx = cs - 4;
    const pal = heroBorderColors(h.rarity);
    const chargeReady = h.skillCharge >= 0.85;
    const chargePulse = chargeReady ? 0.5 + 0.5 * Math.sin(state.time * 9.5) : 0;

    ctx.save();
    // Subtle breathing outer halo when hero skill burst is imminent (interior stays 100% spotless)
    if (chargeReady) {
      ctx.save();
      ctx.globalAlpha = 0.24 + chargePulse * 0.36;
      ctx.strokeStyle = pal.outer;
      ctx.lineWidth = 1.8 + chargePulse * 1.2;
      ctx.beginPath();
      ctx.roundRect(x - 2, y - 2, w + 4, hPx + 4, 5);
      ctx.stroke();
      ctx.restore();
    }

    // Bright ivory interior + neon outer glow
    ctx.fillStyle = pal.bg;
    ctx.shadowColor = pal.glow;
    ctx.shadowBlur = h.skillFlash > 0 ? 18 : chargeReady ? 14 + chargePulse * 8 : 11;
    ctx.beginPath();
    ctx.roundRect(x, y, w, hPx, 3.5);
    ctx.fill();
    ctx.shadowBlur = 0;

    // Outer neon border + crisp inner bright trim
    ctx.strokeStyle = pal.outer;
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.roundRect(x, y, w, hPx, 3.5);
    ctx.stroke();

    ctx.strokeStyle = pal.inner;
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.roundRect(x + 2, y + 2, w - 4, hPx - 4, 2.5);
    ctx.stroke();

    // Bold colored hero name calligraphy centered cleanly in left & right halves
    const scale = 1 + h.morph * 0.07 + h.skillFlash * 0.08;
    ctx.font = `bold ${Math.round(cs * 0.72)}px ${CALLIGRAPHY}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = pal.text;

    ctx.save();
    ctx.translate(x + cs * 0.5 - 2, y + hPx * 0.54);
    ctx.scale(scale, scale);
    ctx.fillText(h.leftChar, 0, 0);
    ctx.restore();

    ctx.save();
    ctx.translate(x + cs * 1.5 - 2, y + hPx * 0.54);
    ctx.scale(scale, scale);
    ctx.fillText(h.rightChar, 0, 0);
    ctx.restore();

    // Crisp hand-drawn signature weapon cleanly overlaid
    drawHeroWeaponOverlay(
      ctx,
      x + w / 2,
      y + hPx / 2,
      cs,
      h.skillId,
      h.rarity,
      h.morph,
      h.skillFlash,
      h.aimAngle,
      state.time,
    );

    // Single top-right superscript level digit
    drawLevelBadge(ctx, x + cs - 2, y - 1, cs, h.level, '#181614');

    const sideState = state.sides[h.side];
    const unitHasteT = h.unitHasteTimer ?? 0;
    if (unitHasteT > 0) {
      this.drawUnitHasteRing(
        ctx,
        L.board.x + h.c * cs,
        L.board.y + h.r * cs,
        cs * 2,
        cs,
        state.time,
        unitHasteT,
      );
    }
    if (sideState.hasteTimer > 0 || unitHasteT > 0) {
      this.drawHasteWindWisps(
        ctx,
        L.board.x + h.c * cs,
        L.board.y + h.r * cs,
        cs * 2,
        cs,
        state.time,
        Math.max(sideState.hasteTimer, unitHasteT),
        Math.max(sideState.hasteMult, h.unitHasteMult ?? 1),
        h.id * 7,
      );
    }

    if (isSelected) {
      this.drawCornerBrackets(ctx, L.board.x + h.c * cs, L.board.y + h.r * cs, cs * 2, cs, state.time);
    }
    ctx.restore();
  }

  /** Subtle golden speed ring hugging a single unit while 攻速符 (unitHasteTimer > 0) is active */
  private drawUnitHasteRing(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    time: number,
    timer: number,
  ): void {
    const fade = Math.min(1, timer / 0.55);
    const pulse = 0.5 + 0.5 * Math.sin(time * 11);
    const cx = x + w * 0.5;
    const cy = y + h * 0.5;
    const rx = w * 0.46;
    const ry = h * 0.44;
    ctx.save();
    ctx.globalAlpha = fade * (0.58 + pulse * 0.28);
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 2.0;
    ctx.shadowColor = 'rgba(250, 204, 21, 0.78)';
    ctx.shadowBlur = 7;
    ctx.setLineDash([7, 5]);
    ctx.lineDashOffset = -time * 34;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  /** 丈八蛇矛 ink-wash Spirit Snakes patrolling near Zhang Fei (amber/crimson enraged glow during Ult 2× speed) */
  private drawSpiritSnakes(ctx: CanvasRenderingContext2D, state: GameState): void {
    if (state.spiritSnakes.length === 0) return;
    const L = this.layout;
    const cs = L.cellSize;

    for (const sn of state.spiritSnakes) {
      const slitherRate = sn.enraged ? 14.5 : 6.8;
      const orbitPhase = state.time * (sn.enraged ? 3.2 : 1.45) + sn.id * 1.9;
      const orbitOx = Math.cos(orbitPhase) * cs * 0.08;
      const orbitOy = Math.sin(orbitPhase * 1.3) * cs * 0.06;
      const lungePx = sn.biteFlash * cs * 0.28;
      const baseSp = cellToScreen(L, sn.x, sn.y);
      const sx = baseSp.x + orbitOx + Math.cos(sn.aimAngle) * lungePx;
      const sy = baseSp.y + orbitOy + Math.sin(sn.aimAngle) * lungePx;

      ctx.save();
      ctx.translate(sx, sy);

      // Soft ink-wash ground aura (amber/crimson when enraged, dark ink-violet normally)
      const auraR = cs * (sn.enraged ? 0.34 : 0.26);
      const auraGrad = ctx.createRadialGradient(0, 0, auraR * 0.15, 0, 0, auraR);
      if (sn.enraged) {
        auraGrad.addColorStop(0, 'rgba(245, 158, 11, 0.45)');
        auraGrad.addColorStop(0.6, 'rgba(220, 38, 38, 0.26)');
        auraGrad.addColorStop(1, 'rgba(220, 38, 38, 0)');
      } else {
        auraGrad.addColorStop(0, 'rgba(88, 28, 135, 0.26)');
        auraGrad.addColorStop(1, 'rgba(24, 22, 20, 0)');
      }
      ctx.fillStyle = auraGrad;
      ctx.beginPath();
      ctx.arc(0, 0, auraR, 0, Math.PI * 2);
      ctx.fill();

      ctx.rotate(sn.aimAngle);

      // Undulating sinuous ink serpent body from tail (-x) to head (+x)
      const segs = 9;
      const bodyLen = cs * 0.48;
      const waveAmp = cs * (sn.enraged ? 0.095 : 0.072);
      const pts: { x: number; y: number }[] = [];
      for (let i = 0; i <= segs; i++) {
        const u = i / segs; // 0 = tail, 1 = head
        const px = -bodyLen * 0.62 + u * bodyLen;
        const taper = Math.sin(u * Math.PI);
        const py = Math.sin(state.time * slitherRate - u * 5.2 + sn.id * 1.7) * waveAmp * (0.3 + 0.7 * taper);
        pts.push({ x: px, y: py });
      }

      // Enraged outer amber-crimson flame glow along body
      if (sn.enraged) {
        ctx.save();
        ctx.strokeStyle = 'rgba(245, 158, 11, 0.78)';
        ctx.lineWidth = Math.max(4.5, cs * 0.14);
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.shadowColor = '#ef4444';
        ctx.shadowBlur = 9;
        ctx.beginPath();
        pts.forEach((p, idx) => (idx === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
        ctx.stroke();
        ctx.restore();
      }

      // Core ink-wash serpent body (tapered multi-pass)
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = sn.enraged ? '#45120d' : '#1b1924';
      ctx.lineWidth = Math.max(3.6, cs * 0.105);
      ctx.beginPath();
      pts.forEach((p, idx) => (idx === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
      ctx.stroke();

      // Inner spirit-ink highlight stripe
      ctx.strokeStyle = sn.enraged ? '#fbbf24' : '#a855f7';
      ctx.lineWidth = Math.max(1.3, cs * 0.036);
      ctx.beginPath();
      for (let i = 2; i <= segs; i++) {
        const p = pts[i];
        if (i === 2) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      }
      ctx.stroke();

      // Serpent head + forked tongue + glowing eyes
      const head = pts[segs];
      const headR = Math.max(3.4, cs * 0.092);

      // Forked tongue flick
      const tongueLen = cs * (sn.biteFlash > 0.1 ? 0.18 : 0.1 + 0.04 * Math.sin(state.time * slitherRate * 1.4));
      ctx.strokeStyle = sn.enraged ? '#fef08a' : '#dc2626';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(head.x + headR * 0.7, head.y);
      ctx.lineTo(head.x + headR * 0.7 + tongueLen * 0.65, head.y);
      ctx.moveTo(head.x + headR * 0.7 + tongueLen * 0.65, head.y);
      ctx.lineTo(head.x + headR * 0.7 + tongueLen, head.y - 2.2);
      ctx.moveTo(head.x + headR * 0.7 + tongueLen * 0.65, head.y);
      ctx.lineTo(head.x + headR * 0.7 + tongueLen, head.y + 2.2);
      ctx.stroke();

      // Diamond ink serpent head
      ctx.fillStyle = sn.biteFlash > 0.25 ? '#fff7d6' : sn.enraged ? '#7f1d1d' : '#18161e';
      ctx.strokeStyle = sn.enraged ? '#f59e0b' : '#e9d5ff';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(head.x + headR * 1.3, head.y);
      ctx.lineTo(head.x - headR * 0.2, head.y - headR * 0.9);
      ctx.lineTo(head.x - headR * 0.8, head.y);
      ctx.lineTo(head.x - headR * 0.2, head.y + headR * 0.9);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Eyes
      ctx.fillStyle = sn.enraged ? '#fde047' : '#d8b4fe';
      ctx.beginPath();
      ctx.arc(head.x + headR * 0.25, head.y - headR * 0.34, 1.3, 0, Math.PI * 2);
      ctx.arc(head.x + headR * 0.25, head.y + headR * 0.34, 1.3, 0, Math.PI * 2);
      ctx.fill();

      // Bite flash fangs + shock arc
      if (sn.biteFlash > 0.05) {
        const bf = sn.biteFlash;
        ctx.strokeStyle = sn.enraged
          ? `rgba(253, 224, 71, ${bf.toFixed(2)})`
          : `rgba(233, 213, 255, ${bf.toFixed(2)})`;
        ctx.lineWidth = 2.0;
        ctx.beginPath();
        ctx.arc(head.x + headR * 1.1, head.y, cs * (0.1 + (1 - bf) * 0.14), -0.95, 0.95);
        ctx.stroke();
      }

      ctx.restore();
    }
  }

  /** Tasteful hand-inked rising warm golden-jade speed wisps on haste-buffed combat units */
  private drawHasteWindWisps(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    time: number,
    hasteTimer: number,
    hasteMult: number,
    seed: number,
  ): void {
    const fade = Math.min(1, hasteTimer / 0.6);
    const boost = Math.min(1.35, Math.max(0.65, (hasteMult - 1) / 0.25));
    const streaks = w > h * 1.4 ? 4 : 3;

    ctx.save();
    ctx.lineCap = 'round';
    for (let i = 0; i < streaks; i++) {
      const p = (time * (1.75 + boost * 0.45) + i * (1 / streaks) + (seed % 9) * 0.11) % 1;
      const alpha = Math.sin(p * Math.PI) * 0.72 * fade;
      if (alpha <= 0.03) continue;

      // Tuck wisps along left/right tile margins so center calligraphy stays 100% crisp & legible
      const onLeft = i % 2 === 0;
      const sx = onLeft
        ? x + w * (0.09 + (i * 0.03))
        : x + w * (0.91 - ((i - 1) * 0.03));
      const sy = y + h * (0.86 - p * 0.68);
      const len = h * (0.17 + boost * 0.05);

      ctx.globalAlpha = alpha;
      ctx.strokeStyle = i % 2 === 0 ? '#eab308' : '#34a875';
      ctx.lineWidth = Math.max(1.4, h * 0.035);
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.quadraticCurveTo(sx + (onLeft ? -1.8 : 1.8), sy - len * 0.5, sx, sy - len);
      ctx.stroke();

      // Tiny warm speed glint fleck at tip
      ctx.fillStyle = '#fff4b8';
      ctx.beginPath();
      ctx.arc(sx, sy - len, 1.15, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawAdouUnits(ctx: CanvasRenderingContext2D, state: GameState, map: MapDef): void {
    const L = this.layout;
    const cs = L.cellSize;
    for (const side of ['top', 'bottom'] as const) {
      const s = state.sides[side];
      const p = samplePath(map, side, s.adouDist);
      const pNext = samplePath(map, side, s.adouDist + 0.2);
      const runAngle = Math.atan2(pNext.y - p.y, pNext.x - p.x);
      const sp = cellToScreen(L, p.x, p.y);
      const runningBob = s.adouArrived ? 0 : Math.abs(Math.sin(state.time * 16)) * 4.0;
      drawAdouGoal(
        ctx,
        sp.x,
        sp.y,
        cs,
        s.hearts,
        s.maxHearts,
        s.goalHitFlash,
        s.dangerPulse,
        runningBob,
        state.time,
        !s.adouArrived,
        runAngle,
      );
    }
  }

  private drawEnemies(ctx: CanvasRenderingContext2D, state: GameState, map: MapDef): void {
    const L = this.layout;
    const cs = L.cellSize;

    for (const e of state.enemies) {
      const p = samplePath(map, e.side, e.pathDist);
      const pNext = samplePath(map, e.side, e.pathDist + 0.15);
      const sp = cellToScreen(L, p.x, p.y);
      const tdx = pNext.x - p.x;
      const tdy = pNext.y - p.y;
      const tlen = Math.hypot(tdx, tdy);
      const lanePx = e.isBoss ? 0 : Math.max(-0.11, Math.min(0.11, e.laneOffset || 0)) * cs;
      const laneOffX = tlen > 1e-4 ? (-tdy / tlen) * lanePx : 0;
      const laneOffY = tlen > 1e-4 ? (tdx / tlen) * lanePx : 0;

      const stunned = e.stunTimer > 0;
      const trappedInPit =
        stunned &&
        state.traps.some(
          (tr) =>
            tr.side === e.side &&
            tr.caughtIds.includes(e.id) &&
            Math.abs(e.pathDist - tr.pathDist) <= 0.55,
        );
      const bob = stunned ? 0 : Math.abs(Math.sin(e.wobblePhase)) * (e.isBoss ? 2.8 : 2.2);
      const strideTilt = trappedInPit
        ? Math.sin(state.time * 28 + e.id) * 0.16
        : stunned
          ? 0
          : Math.sin(e.wobblePhase) * (e.isBoss ? 0.05 : 0.075);

      const recoilMag = e.recoil;
      const rx = Math.cos(e.hitAngle) * recoilMag * cs * 0.12;
      const ry = Math.sin(e.hitAngle) * recoilMag * cs * 0.12;
      const stunJitter = trappedInPit
        ? Math.sin(state.time * 34 + e.id) * 2.4
        : stunned
          ? Math.sin(state.time * 42 + e.id) * 1.6
          : 0;
      const pitSinkY = trappedInPit ? cs * 0.14 : 0;

      // Smooth emerge fade/scale stepping out of spawn gate over pathDist ENEMY_SPAWN_DIST..+0.30
      const emergeT = Math.max(0, Math.min(1, (e.pathDist - ENEMY_SPAWN_DIST) / 0.3));
      const emergeScale = 0.72 + 0.28 * emergeT;
      const emergeAlpha = 0.25 + 0.75 * emergeT;

      // Clamp wide Bosses comfortably inside board horizontal edges; keep staggered 兵 safely inside road tile
      const drawX = e.isBoss
        ? Math.max(L.board.x + cs * 0.68, Math.min(L.board.x + L.board.w - cs * 0.68, sp.x))
        : Math.max(
            L.board.x + cs * 0.34,
            Math.min(L.board.x + L.board.w - cs * 0.34, sp.x + laneOffX),
          );
      const drawY = e.isBoss ? sp.y : sp.y + laneOffY;

      ctx.save();
      ctx.translate(drawX + rx + stunJitter, drawY + ry + pitSinkY);
      ctx.globalAlpha = emergeAlpha;
      if (emergeScale < 0.999) {
        ctx.scale(emergeScale, emergeScale);
      }

      // Warlord ground aura ring beneath Bosses + surge pulse when boss ability surges
      if (e.isBoss) {
        const auraPulse = 1 + Math.sin(state.time * 4.5 + e.id) * 0.06;
        const surging = (e.surgeTimer ?? 0) > 0;
        const auraY = cs * 0.29;
        const auraRx = cs * 0.42 * auraPulse;
        const auraRy = cs * 0.16 * auraPulse;

        ctx.save();
        ctx.fillStyle = surging
          ? e.bossTrait === 'mystic'
            ? 'rgba(147, 51, 234, 0.26)'
            : 'rgba(217, 70, 28, 0.28)'
          : 'rgba(148, 24, 20, 0.18)';
        ctx.beginPath();
        ctx.ellipse(0, auraY, auraRx, auraRy, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = surging
          ? e.bossTrait === 'mystic'
            ? 'rgba(168, 85, 247, 0.82)'
            : 'rgba(234, 88, 12, 0.86)'
          : 'rgba(148, 28, 24, 0.62)';
        ctx.lineWidth = surging ? 2.0 : 1.4;
        ctx.setLineDash([4, 3]);
        ctx.lineDashOffset = -state.time * (surging ? 22 : 10);
        ctx.beginPath();
        ctx.ellipse(0, auraY, auraRx, auraRy, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);

        if (surging) {
          const ringP = (state.time * 2.4) % 1;
          ctx.strokeStyle =
            e.bossTrait === 'mystic'
              ? `rgba(192, 132, 252, ${(0.65 * (1 - ringP)).toFixed(2)})`
              : `rgba(251, 146, 60, ${(0.7 * (1 - ringP)).toFixed(2)})`;
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.arc(0, -bob, cs * (0.34 + ringP * 0.26), 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.restore();
      }

      // Subtle pale-jade/gold speed trail while Zhang Jiao's mystic minion haste is active
      if ((e.minionHasteTimer ?? 0) > 0 && tlen > 1e-4) {
        const ux = tdx / tlen;
        const uy = tdy / tlen;
        const px = -uy;
        const py = ux;
        const fade = Math.min(1, (e.minionHasteTimer ?? 0) / 0.5);
        ctx.save();
        ctx.lineCap = 'round';
        for (let i = -1; i <= 1; i++) {
          const phase = (state.time * 4.5 + e.id * 0.3 + i * 0.25) % 1;
          const off = i * cs * 0.12;
          const startD = cs * (0.16 + phase * 0.12);
          const endD = startD + cs * 0.22;
          ctx.globalAlpha = emergeAlpha * fade * (0.55 - phase * 0.35);
          ctx.strokeStyle = i === 0 ? '#fde68a' : '#86efac';
          ctx.lineWidth = i === 0 ? 1.8 : 1.3;
          ctx.beginPath();
          ctx.moveTo(-ux * startD + px * off, -uy * startD + py * off - bob * 0.4);
          ctx.lineTo(-ux * endD + px * off, -uy * endD + py * off - bob * 0.4);
          ctx.stroke();
        }
        ctx.restore();
      }

      // Subtle contact shadow
      ctx.fillStyle = e.isBoss ? 'rgba(120, 24, 20, 0.24)' : 'rgba(26, 26, 24, 0.14)';
      ctx.beginPath();
      ctx.ellipse(
        0,
        cs * (e.isBoss ? 0.32 : 0.25),
        cs * (e.isBoss ? 0.32 : 0.2),
        cs * (e.isBoss ? 0.095 : 0.065),
        0,
        0,
        Math.PI * 2,
      );
      ctx.fill();

      // Compact chunky black 兵 calligraphy
      ctx.save();
      ctx.translate(0, -bob);
      ctx.rotate(strideTilt);
      if (trappedInPit) {
        ctx.scale(1.06, 0.84);
      } else if (e.hitFlash > 0.35) {
        ctx.scale(1.1, 0.92);
      }

      const isMultiCharBoss = e.isBoss && e.char.length > 1;
      const fontSize = Math.round(
        cs * (e.isBoss ? (isMultiCharBoss ? 0.56 : 0.72) : e.isElite ? 0.64 : 0.6),
      );
      ctx.font = `bold ${fontSize}px ${CALLIGRAPHY}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      if (e.isBoss) {
        if (isMultiCharBoss) {
          ctx.scale(0.92, 1);
        }
        ctx.lineWidth = 3.6;
        ctx.strokeStyle = e.hitFlash > 0.2 ? '#fff' : '#2a0806';
        ctx.fillStyle = e.hitFlash > 0.2 ? '#ffe08a' : e.slowTimer > 0 ? '#7c3aed' : '#c92a2a';
        ctx.strokeText(e.char, 0, 2);
        ctx.fillText(e.char, 0, 2);
      } else {
        if (e.isElite) {
          ctx.lineWidth = 2.4;
          ctx.strokeStyle = 'rgba(180, 56, 36, 0.78)';
          ctx.strokeText(e.char, 0, 2);
        }
        ctx.fillStyle =
          e.hitFlash > 0.25
            ? '#524f4c'
            : e.slowTimer > 0
              ? '#1d5fb0'
              : e.burnTimer > 0
                ? '#7c2d12'
                : '#161514';
        ctx.fillText(e.char, 0, 2);
      }
      ctx.restore();

      // Wave 4+ Elite 兵 comic jagged ink zig-zag battle crackles (^^^, matching frame 319)
      if (e.isElite && !e.isBoss) {
        const twitch = Math.sin(state.time * 18 + e.id * 1.7) * 1.1;
        ctx.save();
        ctx.strokeStyle = '#181614';
        ctx.lineWidth = 1.35;
        ctx.lineJoin = 'miter';
        ctx.lineCap = 'round';
        // Upper-left jagged comic zig-zag (^^^)
        ctx.save();
        ctx.translate(-cs * 0.29, -bob - cs * 0.17 + twitch * 0.5);
        ctx.rotate(-0.42 + twitch * 0.04);
        ctx.beginPath();
        ctx.moveTo(-5.5, 2.2);
        ctx.lineTo(-2.6, -2.5);
        ctx.lineTo(0, 1.8);
        ctx.lineTo(2.8, -2.4);
        ctx.lineTo(5.5, 2.0);
        ctx.stroke();
        ctx.restore();
        // Subtle right-shoulder accent tick
        ctx.save();
        ctx.translate(cs * 0.27, -bob - cs * 0.12 - twitch * 0.4);
        ctx.rotate(0.45 - twitch * 0.04);
        ctx.strokeStyle = 'rgba(180, 48, 32, 0.85)';
        ctx.beginPath();
        ctx.moveTo(-3.2, 1.5);
        ctx.lineTo(0, -2.2);
        ctx.lineTo(3.2, 1.5);
        ctx.stroke();
        ctx.restore();
        ctx.restore();
      }

      // Status cues (frost / burn / stun / armor shred)
      if ((e.armorShredTimer ?? 0) > 0) {
        // Subtle cracked-armor ink shield badge (Ma Chao +20% damage taken)
        const shredFade = Math.min(1, (e.armorShredTimer ?? 0) / 0.45);
        const ax = cs * (e.isBoss ? 0.34 : 0.25);
        const ay = -bob - cs * (e.isBoss ? 0.2 : 0.16);
        const sz = Math.max(4.5, cs * (e.isBoss ? 0.14 : 0.11));
        ctx.save();
        ctx.globalAlpha = emergeAlpha * shredFade;
        ctx.translate(ax, ay);
        ctx.fillStyle = '#fef3c7';
        ctx.strokeStyle = '#991b1b';
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.moveTo(0, -sz);
        ctx.lineTo(sz * 0.85, -sz * 0.48);
        ctx.lineTo(sz * 0.68, sz * 0.42);
        ctx.lineTo(0, sz);
        ctx.lineTo(-sz * 0.68, sz * 0.42);
        ctx.lineTo(-sz * 0.85, -sz * 0.48);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        // Jagged crack down the shield
        ctx.strokeStyle = '#dc2626';
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.moveTo(sz * 0.15, -sz * 0.78);
        ctx.lineTo(-sz * 0.18, -sz * 0.1);
        ctx.lineTo(sz * 0.2, sz * 0.18);
        ctx.lineTo(-sz * 0.12, sz * 0.75);
        ctx.stroke();
        ctx.restore();
      }

      if (e.slowTimer > 0) {
        ctx.save();
        ctx.fillStyle = 'rgba(147, 197, 253, 0.9)';
        ctx.strokeStyle = '#1e40af';
        ctx.lineWidth = 0.8;
        for (let i = 0; i < 3; i++) {
          const a = state.time * 3.4 + (i * Math.PI * 2) / 3 + e.id;
          const fx = Math.cos(a) * cs * 0.26;
          const fy = -bob + Math.sin(a) * cs * 0.15;
          ctx.beginPath();
          ctx.moveTo(fx, fy - 2.4);
          ctx.lineTo(fx + 2, fy);
          ctx.lineTo(fx, fy + 2.4);
          ctx.lineTo(fx - 2, fy);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }
        ctx.restore();
      }

      if (e.burnTimer > 0) {
        ctx.save();
        for (let i = 0; i < 3; i++) {
          const lp = (state.time * 2.8 + i * 0.33 + e.id * 0.17) % 1;
          const ex = Math.sin(lp * 7 + i * 2) * cs * 0.15;
          const ey = cs * 0.08 - lp * cs * 0.4;
          ctx.globalAlpha = emergeAlpha * Math.sin(lp * Math.PI);
          ctx.fillStyle = i % 2 === 0 ? '#fb923c' : '#fde047';
          ctx.beginPath();
          ctx.arc(ex, ey, Math.max(1.3, (1 - lp * 0.5) * 2.4), 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      if (trappedInPit) {
        // Tiny animated dirt clod puffs kicking up from pitfall rim as trapped enemy scrambles
        ctx.save();
        for (let i = 0; i < 3; i++) {
          const lp = (state.time * 3.2 + i * 0.33 + e.id * 0.19) % 1;
          const dir = i === 1 ? 0 : i === 0 ? -1 : 1;
          const px = dir * cs * (0.14 + lp * 0.18) + Math.sin(lp * 9 + i) * 1.5;
          const py = cs * 0.1 - Math.sin(lp * Math.PI) * cs * 0.22;
          ctx.globalAlpha = emergeAlpha * (1 - lp) * 0.85;
          ctx.fillStyle = i % 2 === 0 ? '#4d4a46' : '#73706a';
          ctx.beginPath();
          ctx.arc(px, py, Math.max(1.2, (1 - lp * 0.45) * 2.5), 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      if (stunned) {
        ctx.save();
        const starY = -cs * (e.isBoss ? 0.54 : 0.44);
        for (let i = 0; i < 3; i++) {
          const a = state.time * 6.5 + (i * Math.PI * 2) / 3;
          ctx.fillStyle = '#facc15';
          ctx.strokeStyle = '#78350f';
          ctx.lineWidth = 0.9;
          ctx.beginPath();
          ctx.arc(Math.cos(a) * cs * 0.21, starY + Math.sin(a) * cs * 0.05, 2.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
        ctx.restore();
      }

      // Crisp black-outlined bright red HP bar directly above 兵 (compact so bars never fuse/clip)
      const bw = cs * (e.isBoss ? 0.88 : 0.62);
      const bh = e.isBoss ? 6.2 : 4.6;
      const by = -bob - cs * (e.isBoss ? 0.48 : 0.35);
      const outline = 1.2;
      ctx.fillStyle = '#181614';
      ctx.beginPath();
      ctx.roundRect(-bw / 2, by, bw, bh, 2);
      ctx.fill();

      const hpRatio = Math.max(0, Math.min(1, e.hp / Math.max(1, e.maxHp)));
      ctx.fillStyle = e.burnTimer > 0 ? '#ff7b00' : e.slowTimer > 0 ? '#3b82f6' : '#e6392e';
      if (hpRatio > 0) {
        ctx.beginPath();
        ctx.roundRect(
          -bw / 2 + outline,
          by + outline,
          Math.max(1.5, (bw - outline * 2) * hpRatio),
          bh - outline * 2,
          1,
        );
        ctx.fill();
      }

      if (e.isBoss) {
        // Traditional hand-inked crimson BossTrait seal badge (妖 / 甲 / 疾 / 霸) on inward side of HP bar
        if (e.bossTrait) {
          const sealChar = BOSS_SEAL_LABEL[e.bossTrait];
          const sealSize = Math.max(12, Math.round(cs * 0.26));
          const sealOnRight = drawX < L.board.x + cs * 1.15;
          const sx = sealOnRight ? bw / 2 + 2.5 : -bw / 2 - sealSize - 2.5;
          const sy = by + bh / 2 - sealSize / 2;
          ctx.save();
          ctx.fillStyle = '#b91c1c';
          ctx.strokeStyle = '#181614';
          ctx.lineWidth = 1.3;
          ctx.beginPath();
          ctx.roundRect(sx, sy, sealSize, sealSize, 2.5);
          ctx.fill();
          ctx.stroke();

          ctx.strokeStyle = 'rgba(255, 245, 224, 0.42)';
          ctx.lineWidth = 0.7;
          ctx.strokeRect(sx + 1.5, sy + 1.5, sealSize - 3, sealSize - 3);

          ctx.font = `900 ${Math.max(8, Math.round(sealSize * 0.72))}px ${CALLIGRAPHY}`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillStyle = '#fff6e0';
          ctx.fillText(sealChar, sx + sealSize / 2, sy + sealSize / 2 + 0.5);
          ctx.restore();
        }

        ctx.font = `bold ${Math.max(10, Math.round(cs * 0.24))}px sans-serif`;
        ctx.lineWidth = 2.6;
        ctx.strokeStyle = '#000';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.strokeText(`${Math.ceil(e.hp)}`, 0, by - 7);
        ctx.fillStyle = '#fff8e7';
        ctx.fillText(`${Math.ceil(e.hp)}`, 0, by - 7);
      }

      ctx.restore();
    }
  }

  private drawProjectiles(ctx: CanvasRenderingContext2D, state: GameState): void {
    const L = this.layout;
    const cs = L.cellSize;

    for (const pr of state.projectiles) {
      const sp = cellToScreen(L, pr.x, pr.y);
      ctx.save();
      ctx.translate(sp.x, sp.y);
      ctx.rotate(pr.angle);

      if (pr.kind === 'arrow' || pr.kind === 'fireArrow') {
        ctx.strokeStyle = pr.kind === 'fireArrow' ? '#ea580c' : '#181614';
        ctx.lineWidth = pr.kind === 'fireArrow' ? 2.6 : 1.9;
        ctx.beginPath();
        ctx.moveTo(-cs * 0.24, 0);
        ctx.lineTo(cs * 0.24, 0);
        ctx.stroke();

        ctx.fillStyle = pr.kind === 'fireArrow' ? '#fb923c' : '#181614';
        ctx.beginPath();
        ctx.moveTo(cs * 0.31, 0);
        ctx.lineTo(cs * 0.16, -3.2);
        ctx.lineTo(cs * 0.2, 0);
        ctx.lineTo(cs * 0.16, 3.2);
        ctx.closePath();
        ctx.fill();

        // Crisp fletching
        ctx.strokeStyle = pr.kind === 'fireArrow' ? '#fef08a' : '#2c2926';
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.moveTo(-cs * 0.22, 0);
        ctx.lineTo(-cs * 0.3, -3.2);
        ctx.moveTo(-cs * 0.22, 0);
        ctx.lineTo(-cs * 0.3, 3.2);
        ctx.stroke();
      } else if (pr.kind === 'spear') {
        ctx.strokeStyle = '#181614';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(-cs * 0.34, 0);
        ctx.lineTo(cs * 0.3, 0);
        ctx.stroke();

        ctx.fillStyle = '#181614';
        ctx.beginPath();
        ctx.moveTo(cs * 0.42, 0);
        ctx.lineTo(cs * 0.24, -3.6);
        ctx.lineTo(cs * 0.27, 0);
        ctx.lineTo(cs * 0.24, 3.6);
        ctx.closePath();
        ctx.fill();
      } else {
        // Crisp dark-outlined luminous crescent blade wave + trailing wisps (关平 10th-hit 三尖刀气 / 青龙斩)
        const rad = cs * 0.34;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';

        // Trailing translucent energy wisps behind crescent
        ctx.save();
        ctx.strokeStyle = pr.color;
        ctx.globalAlpha = 0.42;
        ctx.lineWidth = 2.4;
        for (const wy of [-rad * 0.48, 0, rad * 0.48]) {
          ctx.beginPath();
          ctx.moveTo(-cs * 0.42, wy * 0.85);
          ctx.quadraticCurveTo(-cs * 0.16, wy, cs * 0.06, wy);
          ctx.stroke();
        }
        ctx.restore();

        // Tapered crescent blade polygon with crisp dark ink outline + bold white-ink fill (matching 02:46 video feel)
        ctx.save();
        ctx.shadowColor = pr.color;
        ctx.shadowBlur = 9;
        ctx.beginPath();
        ctx.arc(-cs * 0.06, 0, rad * 1.12, -Math.PI * 0.5, Math.PI * 0.5);
        ctx.arc(-cs * 0.2, 0, rad * 0.92, Math.PI * 0.45, -Math.PI * 0.45, true);
        ctx.closePath();
        ctx.fillStyle = '#fcfbf7';
        ctx.fill();
        ctx.shadowBlur = 0;
        ctx.strokeStyle = '#181614';
        ctx.lineWidth = 2.0;
        ctx.stroke();

        // Subtle luminous accent rim inside crescent
        ctx.strokeStyle = pr.color;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(-cs * 0.1, 0, rad * 0.97, -Math.PI * 0.4, Math.PI * 0.4);
        ctx.stroke();
        ctx.restore();
      }
      ctx.restore();
    }
  }

  private drawEffects(ctx: CanvasRenderingContext2D, state: GameState): void {
    const L = this.layout;
    const cs = L.cellSize;

    for (const fx of state.effects) {
      if (fx.kind === 'stuckArrow') continue;
      const t = 1 - fx.life / Math.max(0.001, fx.maxLife);
      const alpha = Math.max(0, fx.life / Math.max(0.001, fx.maxLife));
      const sp = cellToScreen(L, fx.x, fx.y);
      ctx.save();
      ctx.globalAlpha = alpha;

      if (fx.kind === 'cavalrySweep') {
        // Subtle thin ink shock-ring (no cloudy white disc or generic spoke wheel)
        const r = (fx.radius || 1.85) * cs;
        const curR = r * (0.68 + t * 0.32);
        ctx.globalAlpha = 1;
        ctx.strokeStyle = `rgba(28, 28, 26, ${(0.16 * alpha).toFixed(3)})`;
        ctx.lineWidth = Math.max(1.0, 1.8 * alpha);
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, curR, 0, Math.PI * 2);
        ctx.stroke();
      } else if (fx.kind === 'hitSpark') {
        // Authentic comic jagged white-with-black-outline starburst (✸) on hit (frames 400, 279, 319, 458)
        ctx.globalAlpha = 1;
        const burstR = Math.max(cs * 0.34, (fx.radius || 0.38) * cs * 0.96);
        drawHitStarburst(ctx, sp.x, sp.y, burstR, t, fx.id);
      } else if (fx.kind === 'inkSplatter') {
        // Organic hand-drawn dark grey-ink road blotch + radiating drops (frame 253 (3,8))
        const bloom = Math.min(1, t / 0.14);
        const blotchScale = 0.62 + 0.38 * bloom;
        const blotchAlpha =
          t < 0.55 ? 0.72 : 0.72 * Math.max(0, 1 - (t - 0.55) / 0.45);
        const inkColor = fx.color === '#7f1d1d' ? '#7f1d1d' : '#383b39';

        ctx.save();
        ctx.translate(sp.x, sp.y);
        ctx.scale(blotchScale, blotchScale);
        ctx.globalAlpha = blotchAlpha;
        ctx.fillStyle = inkColor;

        const seed = fx.id * 17.31;
        const hash = (k: number) => {
          const v = Math.sin(seed + k * 12.9898) * 43758.5453;
          return v - Math.floor(v);
        };

        // Irregular multi-lobe center ink puddle
        const lobes = 10;
        const baseR = cs * 0.21;
        const pts: { x: number; y: number }[] = [];
        for (let i = 0; i < lobes; i++) {
          const a = (Math.PI * 2 * i) / lobes + (hash(i) - 0.5) * 0.22;
          const r = baseR * (0.76 + hash(i + 20) * 0.52);
          pts.push({ x: Math.cos(a) * r, y: Math.sin(a) * r });
        }
        ctx.beginPath();
        for (let i = 0; i < lobes; i++) {
          const prev = pts[(i - 1 + lobes) % lobes];
          const cur = pts[i];
          const next = pts[(i + 1) % lobes];
          const mx1 = (prev.x + cur.x) * 0.5;
          const my1 = (prev.y + cur.y) * 0.5;
          const mx2 = (cur.x + next.x) * 0.5;
          const my2 = (cur.y + next.y) * 0.5;
          if (i === 0) ctx.moveTo(mx1, my1);
          ctx.quadraticCurveTo(cur.x, cur.y, mx2, my2);
        }
        ctx.closePath();
        ctx.fill();

        // 8 radiating tapered ink splashes + detached ink droplets
        const rays = 8;
        for (let i = 0; i < rays; i++) {
          const a = (Math.PI * 2 * i) / rays + (hash(i + 40) - 0.5) * 0.48;
          const ca = Math.cos(a);
          const sa = Math.sin(a);
          const px = -sa;
          const py = ca;
          const reach = cs * (0.28 + hash(i + 60) * 0.22);
          const baseW = Math.max(1.4, cs * (0.045 + hash(i + 80) * 0.032));
          const tipR = Math.max(1.2, cs * (0.024 + hash(i + 100) * 0.024));

          // Tapered ink splash finger
          ctx.beginPath();
          ctx.moveTo(ca * baseR * 0.55 + px * baseW, sa * baseR * 0.55 + py * baseW);
          ctx.quadraticCurveTo(
            ca * reach * 0.65 + px * (tipR * 0.45),
            sa * reach * 0.65 + py * (tipR * 0.45),
            ca * reach + px * tipR,
            sa * reach + py * tipR,
          );
          ctx.arc(ca * reach, sa * reach, tipR, a + Math.PI * 0.5, a - Math.PI * 0.5, true);
          ctx.quadraticCurveTo(
            ca * reach * 0.65 - px * (tipR * 0.45),
            sa * reach * 0.65 - py * (tipR * 0.45),
            ca * baseR * 0.55 - px * baseW,
            sa * baseR * 0.55 - py * baseW,
          );
          ctx.closePath();
          ctx.fill();

          // Small detached ink droplet beyond alternating splashes
          if (i % 2 === 0 || hash(i + 120) > 0.45) {
            const dropDist = reach + cs * (0.06 + hash(i + 140) * 0.08);
            const dropR = Math.max(1.0, cs * (0.02 + hash(i + 160) * 0.022));
            ctx.beginPath();
            ctx.arc(ca * dropDist, sa * dropDist, dropR, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        ctx.restore();

        // Snappy initial hit starburst on the first 25% of kill life
        if (t < 0.25) {
          ctx.globalAlpha = 1;
          drawHitStarburst(ctx, sp.x, sp.y, cs * 0.38, t / 0.25, fx.id);
        }
      } else if (fx.kind === 'slashArc') {
        ctx.translate(sp.x, sp.y);
        ctx.rotate((fx.angle || 0) + (t - 0.5) * 0.35);
        const rad = (fx.radius || 0.7) * cs * (0.64 + t * 0.18);
        const thick = Math.max(2.6, (fx.radius || 0.8) * 5.8 * alpha);
        ctx.fillStyle = fx.color;
        ctx.beginPath();
        ctx.arc(-cs * 0.1, 0, rad + thick * 0.5, -Math.PI * 0.5, Math.PI * 0.5);
        ctx.arc(
          -cs * 0.1 - thick * 0.38,
          0,
          Math.max(2, rad - thick * 0.42),
          Math.PI * 0.5,
          -Math.PI * 0.5,
          true,
        );
        ctx.closePath();
        ctx.fill();

        ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
        ctx.lineWidth = Math.max(1.2, thick * 0.24);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(-cs * 0.08, 0, rad + thick * 0.1, -Math.PI * 0.38, Math.PI * 0.38);
        ctx.stroke();
      } else if (fx.kind === 'spearLunge') {
        if (fx.x2 !== undefined && fx.y2 !== undefined) {
          // Razor-sharp slender tapered black ink needle-lance stabbing directly into target (frames 270, 253, 319)
          const sp2 = cellToScreen(L, fx.x2, fx.y2);
          const dx = sp2.x - sp.x;
          const dy = sp2.y - sp.y;
          const dist = Math.hypot(dx, dy);
          if (dist > 4) {
            const ang = Math.atan2(dy, dx);
            const jab =
              t < 0.22
                ? 0.38 + (t / 0.22) * 0.62
                : 1 - Math.max(0, (t - 0.36) / 0.64) * 0.34;
            const startOff = Math.min(dist * 0.32, cs * 0.24);
            const tipDist = Math.max(startOff + 8, dist * jab);
            const lanceLen = tipDist - startOff;
            const headLen = Math.min(lanceLen * 0.44, cs * 0.32);
            const headBase = tipDist - headLen;
            const headPeak = tipDist - headLen * 0.62;
            const shaftHalf = Math.max(0.7, cs * 0.017) * (0.45 + 0.55 * alpha);
            const headHalf = Math.max(2.1, cs * 0.056) * (0.5 + 0.5 * alpha);

            ctx.translate(sp.x, sp.y);
            ctx.rotate(ang);
            ctx.globalAlpha = Math.min(1, alpha * 1.35);

            // Sleek tapered needle-lance silhouette
            ctx.fillStyle = fx.color || '#181614';
            ctx.beginPath();
            ctx.moveTo(startOff, -shaftHalf * 0.55);
            ctx.lineTo(headBase, -shaftHalf);
            ctx.lineTo(headPeak, -headHalf);
            ctx.lineTo(tipDist, 0);
            ctx.lineTo(headPeak, headHalf);
            ctx.lineTo(headBase, shaftHalf);
            ctx.lineTo(startOff, shaftHalf * 0.55);
            ctx.closePath();
            ctx.fill();

            // Fine crisp white highlight ridge along needle head
            ctx.strokeStyle = `rgba(255, 255, 255, ${(0.72 * alpha).toFixed(2)})`;
            ctx.lineWidth = 0.9;
            ctx.beginPath();
            ctx.moveTo(headBase + headLen * 0.14, 0);
            ctx.lineTo(tipDist - headLen * 0.22, 0);
            ctx.stroke();
          }
        } else {
          ctx.translate(sp.x, sp.y);
          ctx.rotate(fx.angle || 0);
          const len = (fx.radius || 1.2) * cs * (0.6 + t * 0.52);
          ctx.strokeStyle = fx.color || '#181614';
          ctx.lineWidth = 2.4 * alpha;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(cs * 0.12, 0);
          ctx.lineTo(len * 0.88, 0);
          ctx.stroke();
        }
      } else if (fx.kind === 'flameRain') {
        const tp =
          fx.x2 !== undefined && fx.y2 !== undefined ? cellToScreen(L, fx.x2, fx.y2) : sp;
        const fallT = Math.min(1, t * 2.1);
        const startX = fx.x2 !== undefined ? sp.x * 0.35 + tp.x * 0.65 : tp.x + cs * 0.85;
        const startY =
          fx.y2 !== undefined ? Math.min(sp.y, tp.y) - cs * 1.4 : tp.y - cs * 1.45;
        const curX = startX + (tp.x - startX) * fallT;
        const curY = startY + (tp.y - startY) * fallT;
        const trailAng = Math.atan2(tp.y - startY, tp.x - startX);

        if (fallT < 0.96) {
          ctx.strokeStyle = fx.color || '#f97316';
          ctx.lineWidth = 2.8;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(curX - Math.cos(trailAng) * cs * 0.42, curY - Math.sin(trailAng) * cs * 0.42);
          ctx.lineTo(curX, curY);
          ctx.stroke();
        }
        if (t > 0.32) {
          const bt = (t - 0.32) / 0.68;
          const burstR = (fx.radius || 0.75) * cs * (0.24 + bt * 0.76);
          ctx.fillStyle = `rgba(251, 146, 60, ${(0.42 * (1 - bt)).toFixed(2)})`;
          ctx.beginPath();
          ctx.arc(tp.x, tp.y, burstR, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#ea580c';
          ctx.lineWidth = 2.4 * (1 - bt);
          ctx.stroke();
        }
      } else if (fx.kind === 'sonicWave') {
        const maxR = (fx.radius || 2.1) * cs;
        for (let ring = 0; ring < 3; ring++) {
          const rt = Math.max(0, Math.min(1, t * 1.25 - ring * 0.16));
          if (rt <= 0 || rt >= 1) continue;
          const rad = maxR * (0.18 + rt * 0.82);
          ctx.strokeStyle = ring === 1 ? '#1e1c1a' : fx.color;
          ctx.globalAlpha = alpha * (1 - rt * 0.55);
          ctx.lineWidth = (ring === 0 ? 4 : 2.2) * (1 - rt * 0.5);
          ctx.beginPath();
          ctx.arc(sp.x, sp.y, rad, 0, Math.PI * 2);
          ctx.stroke();
        }
      } else if (fx.kind === 'shovelDig') {
        ctx.globalAlpha = 1;
        drawShovelDigging(ctx, sp.x, sp.y, cs, t, fx.color === '#f2b824');
      } else if (fx.kind === 'heartBreak') {
        ctx.globalAlpha = 1;
        drawBrokenHeart(ctx, sp.x, sp.y - cs * 0.18, cs * 0.24, t);
      } else if (fx.kind === 'ring' || fx.kind === 'aura') {
        const rad = (fx.radius || 1.5) * cs * (0.25 + t * 0.75);
        ctx.strokeStyle = fx.color;
        ctx.lineWidth = (fx.kind === 'aura' ? 4.2 : 3.4) * alpha;
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, rad, 0, Math.PI * 2);
        ctx.stroke();
      } else if (fx.kind === 'lightning' || fx.kind === 'dashLine') {
        const sp2 = cellToScreen(L, fx.x2 ?? fx.x, fx.y2 ?? fx.y);
        if (fx.kind === 'lightning') {
          const segs = 5;
          const pts: { x: number; y: number }[] = [{ x: sp.x, y: sp.y }];
          for (let i = 1; i < segs; i++) {
            const f = i / segs;
            const jitter = Math.sin(fx.id * 11 + i * 4.7 + t * 24) * 10;
            const dx = sp2.x - sp.x;
            const dy = sp2.y - sp.y;
            const len = Math.max(1, Math.hypot(dx, dy));
            pts.push({
              x: sp.x + dx * f + (-dy / len) * jitter,
              y: sp.y + dy * f + (dx / len) * jitter,
            });
          }
          pts.push({ x: sp2.x, y: sp2.y });

          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          ctx.strokeStyle = fx.color;
          ctx.lineWidth = 4.2 * alpha;
          ctx.beginPath();
          pts.forEach((pt, idx) => (idx === 0 ? ctx.moveTo(pt.x, pt.y) : ctx.lineTo(pt.x, pt.y)));
          ctx.stroke();
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 1.6 * alpha;
          ctx.stroke();
        } else {
          ctx.strokeStyle = fx.color;
          ctx.lineWidth = 4.2 * alpha;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(sp.x, sp.y);
          ctx.lineTo(sp2.x, sp2.y);
          ctx.stroke();
        }
      } else if (fx.kind === 'flying_spear') {
        // 龙胆亮银枪：银白飞枪自天斜贯敌阵 + 落点银芒冲击环
        const tp =
          fx.x2 !== undefined && fx.y2 !== undefined ? cellToScreen(L, fx.x2, fx.y2) : sp;
        const fallT = Math.min(1, t * 2.15);
        const startX = tp.x + cs * 0.72 * (fx.id % 2 === 0 ? 1 : -0.85);
        const startY = tp.y - cs * 1.95;
        const curX = startX + (tp.x - startX) * fallT;
        const curY = startY + (tp.y - startY) * fallT;
        const ang = Math.atan2(tp.y - startY, tp.x - startX);

        if (fallT < 0.98) {
          const tailLen = cs * 0.95;
          ctx.save();
          ctx.lineCap = 'round';
          // Outer silver-cyan ink trail
          ctx.strokeStyle = 'rgba(186, 230, 253, 0.85)';
          ctx.lineWidth = 4.2;
          ctx.beginPath();
          ctx.moveTo(curX - Math.cos(ang) * tailLen, curY - Math.sin(ang) * tailLen);
          ctx.lineTo(curX, curY);
          ctx.stroke();

          // Pure white core streak
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 2.0;
          ctx.beginPath();
          ctx.moveTo(curX - Math.cos(ang) * tailLen * 0.7, curY - Math.sin(ang) * tailLen * 0.7);
          ctx.lineTo(curX, curY);
          ctx.stroke();

          // Crisp ink-outlined silver spearhead
          ctx.translate(curX, curY);
          ctx.rotate(ang);
          ctx.fillStyle = '#f8fafc';
          ctx.strokeStyle = '#181614';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(cs * 0.24, 0);
          ctx.lineTo(-cs * 0.08, -cs * 0.075);
          ctx.lineTo(-cs * 0.02, 0);
          ctx.lineTo(-cs * 0.08, cs * 0.075);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }
        if (t > 0.34) {
          const bt = (t - 0.34) / 0.66;
          const impR = cs * (0.18 + bt * 0.52);
          ctx.save();
          ctx.globalAlpha = Math.max(0, 1 - bt);
          ctx.strokeStyle = '#e0f2fe';
          ctx.lineWidth = 2.8 * (1 - bt * 0.5);
          ctx.beginPath();
          ctx.arc(tp.x, tp.y, impR, 0, Math.PI * 2);
          ctx.stroke();
          drawHitStarburst(ctx, tp.x, tp.y, cs * 0.34, bt, fx.id);
          ctx.restore();
        }
      } else if (fx.kind === 'blade_cleave') {
        // 青龙偃月刀：斩杀触发翡翠碧玉宽幅青龙刀气环
        const maxR = (fx.radius || 1.8) * cs;
        const curR = maxR * (0.34 + t * 0.66);
        const startAng = (fx.angle || 0) - Math.PI * 0.85 + t * 1.4;
        ctx.save();
        ctx.translate(sp.x, sp.y);
        // Translucent jade-ink wash fill
        ctx.fillStyle = `rgba(16, 185, 129, ${(0.22 * alpha).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(0, 0, curR, 0, Math.PI * 2);
        ctx.fill();

        // Sweeping emerald-jade outer blade crescent
        ctx.strokeStyle = '#059669';
        ctx.lineWidth = Math.max(2.6, cs * 0.14 * alpha);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(0, 0, curR, startAng, startAng + Math.PI * 1.45);
        ctx.stroke();

        // Ink outline + bright white-jade inner cutting edge
        ctx.strokeStyle = '#181614';
        ctx.lineWidth = Math.max(1.2, 2.2 * alpha);
        ctx.beginPath();
        ctx.arc(0, 0, curR + 1.5, startAng + 0.1, startAng + Math.PI * 1.35);
        ctx.stroke();

        ctx.strokeStyle = `rgba(236, 253, 245, ${(0.9 * alpha).toFixed(2)})`;
        ctx.lineWidth = Math.max(1.2, cs * 0.055 * alpha);
        ctx.beginPath();
        ctx.arc(0, 0, curR - 1.5, startAng + 0.15, startAng + Math.PI * 1.3);
        ctx.stroke();
        ctx.restore();
      } else if (fx.kind === 'holy_sword_stun') {
        // 倚天剑：圣剑金光柱 + 扩张金色眩晕震波 + 四角金星
        const maxR = (fx.radius || 1.6) * cs;
        const curR = maxR * (0.22 + t * 0.78);
        ctx.save();
        ctx.translate(sp.x, sp.y);
        // Brief descending golden sword-light pillar
        if (t < 0.45) {
          const pt = 1 - t / 0.45;
          const pillarW = cs * 0.34 * pt;
          const grad = ctx.createLinearGradient(0, -cs * 1.45, 0, 0);
          grad.addColorStop(0, 'rgba(254, 240, 138, 0)');
          grad.addColorStop(0.5, `rgba(250, 204, 21, ${(0.62 * pt).toFixed(2)})`);
          grad.addColorStop(1, `rgba(255, 251, 235, ${(0.9 * pt).toFixed(2)})`);
          ctx.fillStyle = grad;
          ctx.fillRect(-pillarW / 2, -cs * 1.45, pillarW, cs * 1.5);
        }
        // Golden shockwave fill + double ring
        ctx.fillStyle = `rgba(250, 204, 21, ${(0.2 * alpha).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(0, 0, curR, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = '#eab308';
        ctx.lineWidth = Math.max(2, 3.6 * alpha);
        ctx.beginPath();
        ctx.arc(0, 0, curR, 0, Math.PI * 2);
        ctx.stroke();

        ctx.strokeStyle = '#fffbeb';
        ctx.lineWidth = Math.max(1.1, 1.8 * alpha);
        ctx.beginPath();
        ctx.arc(0, 0, curR * 0.74, 0, Math.PI * 2);
        ctx.stroke();

        // 4 crisp golden stun stars bursting outward
        for (let i = 0; i < 4; i++) {
          const a = (Math.PI * 0.5) * i + t * 2.2 + fx.id * 0.5;
          const sx = Math.cos(a) * curR * 0.88;
          const sy = Math.sin(a) * curR * 0.88;
          const sr = Math.max(2.6, cs * 0.1 * alpha);
          ctx.fillStyle = '#fef08a';
          ctx.strokeStyle = '#92400e';
          ctx.lineWidth = 1.0;
          ctx.beginPath();
          ctx.moveTo(sx, sy - sr);
          ctx.lineTo(sx + sr * 0.35, sy - sr * 0.35);
          ctx.lineTo(sx + sr, sy);
          ctx.lineTo(sx + sr * 0.35, sy + sr * 0.35);
          ctx.lineTo(sx, sy + sr);
          ctx.lineTo(sx - sr * 0.35, sy + sr * 0.35);
          ctx.lineTo(sx - sr, sy);
          ctx.lineTo(sx - sr * 0.35, sy - sr * 0.35);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }
        ctx.restore();
      } else if (fx.kind === 'crescent_wave') {
        // 三尖刀气：宽幅白墨月牙波横扫道路（对齐实机视频 02:46 手感）
        const ang = fx.angle || 0;
        const reach = (fx.radius || 1.35) * cs * (0.42 + t * 1.15);
        const arcR = (fx.radius || 1.35) * cs * (0.62 + t * 0.25);
        const thick = Math.max(4, cs * 0.24 * (0.55 + 0.45 * alpha));
        ctx.save();
        ctx.translate(sp.x + Math.cos(ang) * reach * 0.55, sp.y + Math.sin(ang) * reach * 0.55);
        ctx.rotate(ang);

        // Bold dark-charcoal ink-wash outer crescent
        ctx.beginPath();
        ctx.arc(-arcR * 0.35, 0, arcR, -Math.PI * 0.46, Math.PI * 0.46);
        ctx.arc(-arcR * 0.35 - thick, 0, arcR * 0.88, Math.PI * 0.42, -Math.PI * 0.42, true);
        ctx.closePath();
        ctx.fillStyle = '#fcfbf7';
        ctx.shadowColor = 'rgba(255, 255, 255, 0.9)';
        ctx.shadowBlur = 10;
        ctx.fill();
        ctx.shadowBlur = 0;
        ctx.strokeStyle = '#181614';
        ctx.lineWidth = 2.4 * Math.max(0.45, alpha);
        ctx.stroke();

        // Trailing ink-wash wind ribbons
        ctx.strokeStyle = `rgba(24, 22, 20, ${(0.34 * alpha).toFixed(2)})`;
        ctx.lineWidth = 1.6;
        ctx.lineCap = 'round';
        for (const wy of [-arcR * 0.45, 0, arcR * 0.45]) {
          ctx.beginPath();
          ctx.moveTo(-arcR * 0.12 - cs * 0.38, wy * 0.85);
          ctx.lineTo(arcR * 0.12, wy);
          ctx.stroke();
        }
        ctx.restore();
      } else if (fx.kind === 'sell_bun') {
        // 遣散返包子：柔和墨尘环 + 跃起白色肉包图标
        const riseY = sp.y - t * cs * 0.45;
        const ringR = (fx.radius || 0.95) * cs * (0.28 + t * 0.62);
        ctx.save();
        ctx.strokeStyle = `rgba(245, 184, 46, ${(0.72 * alpha).toFixed(2)})`;
        ctx.lineWidth = 2.2 * alpha;
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, ringR, 0, Math.PI * 2);
        ctx.stroke();

        const bunScale = 0.82 + Math.sin(Math.min(1, t * 2.2) * Math.PI) * 0.25;
        ctx.globalAlpha = Math.min(1, alpha * 1.35);
        drawBunIcon(ctx, sp.x, riseY, cs * 0.21 * bunScale);
        ctx.restore();
      } else if (fx.kind === 'drill_result') {
        // 练兵符印章特效：成功金色「升星!」印章 vs 失败素墨「未成」印章
        const isSuccess = fx.skillId === 'success';
        const stampT = Math.min(1, t / 0.24);
        const stampScale = 1.42 - 0.42 * stampT + (stampT >= 1 ? Math.sin((t - 0.24) * 14) * 0.04 : 0);
        const boxW = cs * 1.24;
        const boxH = cs * 0.56;
        const yOff = -cs * 0.18 - Math.max(0, t - 0.35) * cs * 0.36;

        ctx.save();
        ctx.translate(sp.x, sp.y + yOff);
        if (isSuccess) {
          // Golden burst ring on success
          ctx.strokeStyle = `rgba(245, 184, 46, ${(0.82 * alpha).toFixed(2)})`;
          ctx.lineWidth = 2.6 * alpha;
          ctx.beginPath();
          ctx.arc(0, 0, cs * (0.35 + t * 0.85), 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.scale(stampScale, stampScale);
        ctx.rotate(isSuccess ? -0.08 : 0.07);
        ctx.globalAlpha = Math.min(1, alpha * 1.45);

        ctx.fillStyle = isSuccess ? 'rgba(180, 46, 26, 0.94)' : 'rgba(66, 68, 70, 0.88)';
        ctx.strokeStyle = isSuccess ? '#ffd86b' : '#cbd5e1';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.roundRect(-boxW / 2, -boxH / 2, boxW, boxH, 4);
        ctx.fill();
        ctx.stroke();

        ctx.strokeStyle = '#181614';
        ctx.lineWidth = 1.0;
        ctx.strokeRect(-boxW / 2 - 1, -boxH / 2 - 1, boxW + 2, boxH + 2);

        ctx.font = `900 ${Math.max(11, Math.round(cs * 0.31))}px ${CALLIGRAPHY}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = isSuccess ? '#fff3c4' : '#e2e8f0';
        ctx.fillText(isSuccess ? '升星!' : '未成', 0, 1);
        ctx.restore();
      } else if (fx.kind === 'haste_aura') {
        // 攻速符：金色疾风旋涡 + 上升风纹
        const maxR = (fx.radius || 1.35) * cs;
        const curR = maxR * (0.28 + t * 0.72);
        ctx.save();
        ctx.translate(sp.x, sp.y);
        // Swirling golden speed arcs
        ctx.lineCap = 'round';
        for (let i = 0; i < 3; i++) {
          const baseA = (Math.PI * 2 * i) / 3 + t * 5.2;
          ctx.strokeStyle = i % 2 === 0 ? '#facc15' : '#fef08a';
          ctx.lineWidth = Math.max(1.8, 3.6 * alpha);
          ctx.beginPath();
          ctx.arc(0, 0, curR * (0.65 + i * 0.14), baseA, baseA + Math.PI * 0.65);
          ctx.stroke();
        }
        // Upward golden speed streaks
        for (let i = 0; i < 4; i++) {
          const ox = (i - 1.5) * cs * 0.28;
          const sy = cs * 0.25 - t * cs * 0.85 - (i % 2) * cs * 0.14;
          ctx.strokeStyle = '#fde047';
          ctx.lineWidth = 2.0 * alpha;
          ctx.beginPath();
          ctx.moveTo(ox, sy + cs * 0.24);
          ctx.lineTo(ox, sy);
          ctx.stroke();
        }
        ctx.restore();
      } else if (fx.kind === 'mystic_haste') {
        // 张角妖术加速波：诡异青金符箓双环 + 符文微粒
        const maxR = (fx.radius || 2.6) * cs;
        const curR = maxR * (0.18 + t * 0.82);
        ctx.save();
        ctx.translate(sp.x, sp.y);
        ctx.fillStyle = `rgba(134, 239, 172, ${(0.12 * alpha).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(0, 0, curR, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = '#86efac';
        ctx.lineWidth = Math.max(1.8, 3.4 * alpha);
        ctx.setLineDash([9, 6]);
        ctx.lineDashOffset = -t * 38;
        ctx.beginPath();
        ctx.arc(0, 0, curR, 0, Math.PI * 2);
        ctx.stroke();

        ctx.strokeStyle = '#fde68a';
        ctx.lineWidth = Math.max(1.3, 2.2 * alpha);
        ctx.setLineDash([5, 7]);
        ctx.lineDashOffset = t * 28;
        ctx.beginPath();
        ctx.arc(0, 0, curR * 0.72, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);

        // Floating occult jade-gold talisman sparks
        for (let i = 0; i < 6; i++) {
          const a = (Math.PI * 2 * i) / 6 + t * 1.9;
          const sx = Math.cos(a) * curR * 0.86;
          const sy = Math.sin(a) * curR * 0.86;
          ctx.fillStyle = i % 2 === 0 ? '#fde68a' : '#86efac';
          ctx.beginPath();
          ctx.arc(sx, sy, Math.max(1.5, 3.0 * alpha), 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      } else if (fx.kind === 'dust' || fx.kind === 'mergeBurst') {
        const count = fx.kind === 'mergeBurst' ? 8 : 6;
        if (fx.kind === 'mergeBurst') {
          ctx.strokeStyle = fx.color;
          ctx.lineWidth = 2.8 * alpha;
          ctx.beginPath();
          ctx.arc(sp.x, sp.y, (fx.radius || 0.9) * cs * (0.25 + t * 0.78), 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.fillStyle = fx.color;
        for (let i = 0; i < count; i++) {
          const a = (Math.PI * 2 * i) / count + fx.id * 0.4;
          const dist = (fx.radius || 0.7) * cs * (0.15 + t * 0.85);
          const pr = Math.max(1.2, 4.0 - t * 2.8);
          ctx.beginPath();
          ctx.arc(sp.x + Math.cos(a) * dist, sp.y + Math.sin(a) * dist, pr, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      ctx.restore();
    }
  }

  /**
   * Super clean translucent white range circle with thin dark border (frames 427, 451, 279).
   * ZERO orange/amber road-tile grid boxes!
   */
  private drawRangeIndicator(
    ctx: CanvasRenderingContext2D,
    state: GameState,
    drag: DragVisualState | null,
    selected: SelectedUnit | null,
    layer: 'under' | 'outline',
    map: MapDef = MAP_HULAOGUAN,
  ): void {
    const L = this.layout;
    const cs = L.cellSize;
    let centerCellX: number | null = null;
    let centerCellY: number | null = null;
    let radiusCells = 0;
    let dragHoverRow: number | null = null;

    const hasFarSight = hasRelic(state.sides.bottom.activeRelics, 'far_sight');

    if (drag && drag.hover?.zone === 'board') {
      const p = previewDrop(state, 'bottom', drag.from, drag.hover);
      if (p.valid) {
        if (drag.item.type === 'soldier') {
          centerCellX = drag.hover.c + 0.5;
          centerCellY = drag.hover.r + 0.5;
          const baseR = SOLDIER_STATS[drag.item.kind].range;
          radiusCells = drag.item.kind === '弓' && hasFarSight ? baseR * 1.5 : baseR;
          dragHoverRow = drag.hover.r;
        } else if (drag.item.type === 'heroChar' && p.fuseName) {
          const recipe = getHeroRecipe(p.fuseName);
          if (recipe) {
            const partner = this.findFusePartner(
              state,
              'bottom',
              drag.from,
              drag.hover.c,
              drag.hover.r,
              drag.item.char,
            );
            const eqSpec = state.sides.bottom.heroWeapons?.[recipe.name];
            const eqDef = eqSpec ? getWeaponById(eqSpec.weaponId) : undefined;
            const isRangedHero = recipe.skillId === 'huangzhong' || recipe.skillId === 'huangzu';
            centerCellX = partner ? partner.minC + 1 : drag.hover.c + 0.5;
            centerCellY = drag.hover.r + 0.5;
            radiusCells =
              (recipe.range + (eqDef?.rangeBonus ?? 0)) * (isRangedHero && hasFarSight ? 1.5 : 1);
            dragHoverRow = drag.hover.r;
          }
        }
      }
    } else if (!drag && selected && selected.zone === 'board') {
      const cell = getCell(state, selected.c, selected.r);
      const occ = cell?.occupant;
      if (occ?.type === 'soldier') {
        centerCellX = selected.c + 0.5;
        centerCellY = selected.r + 0.5;
        const baseR = SOLDIER_STATS[occ.kind].range;
        radiusCells =
          occ.kind === '弓' && cell?.owner === 'bottom' && hasFarSight ? baseR * 1.5 : baseR;
      } else if (occ?.type === 'heroRef') {
        const h = state.heroes.get(occ.heroId);
        const recipe = h ? getHeroRecipe(h.name) : undefined;
        if (h && recipe) {
          const eqSpec = h.side === 'bottom' ? state.sides.bottom.heroWeapons?.[h.name] : undefined;
          const eqDef = eqSpec ? getWeaponById(eqSpec.weaponId) : undefined;
          const isRangedHero = recipe.skillId === 'huangzhong' || recipe.skillId === 'huangzu';
          centerCellX = h.c + 1;
          centerCellY = h.r + 0.5;
          radiusCells =
            (recipe.range + (eqDef?.rangeBonus ?? 0)) *
            (isRangedHero && h.side === 'bottom' && hasFarSight ? 1.5 : 1);
        }
      }
    }

    if (centerCellX === null || centerCellY === null || radiusCells <= 0) return;

    const cx = L.board.x + centerCellX * cs;
    const cy = L.board.y + centerCellY * cs;
    const rPx = radiusCells * cs;

    ctx.save();
    if (layer === 'under') {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
      ctx.beginPath();
      ctx.arc(cx, cy, rPx, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.strokeStyle = 'rgba(42, 46, 44, 0.58)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(cx, cy, rPx, 0, Math.PI * 2);
      ctx.stroke();

      // Sleek compact road-coverage pill (覆N格, frame 451) above hovered cell while dragging a combat unit
      if (drag && dragHoverRow !== null) {
        const cov = countRoadCoverage(map, 'bottom', centerCellX, centerCellY, radiusCells);
        const label = `覆${cov}格`;
        const isHigh = cov >= 5;
        ctx.font = '800 11.5px "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif';
        const w = Math.max(46, ctx.measureText(label).width + 14);
        const h = 20;
        const px = Math.max(8, Math.min(L.width - w - 8, cx - w / 2));
        const py = Math.max(L.board.y + 4, L.board.y + dragHoverRow * cs - h - 5);

        ctx.fillStyle = 'rgba(26, 24, 22, 0.9)';
        ctx.strokeStyle = isHigh ? '#f2b824' : 'rgba(232, 224, 198, 0.55)';
        ctx.lineWidth = isHigh ? 1.5 : 1.1;
        ctx.beginPath();
        ctx.roundRect(px, py, w, h, 10);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = isHigh ? '#ffe27a' : '#f7f3e4';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, px + w / 2, py + h / 2 + 0.5);
      }
    }
    ctx.restore();
  }

  /**
   * Authentic drag guides (matching frames 451 & 235):
   * - Origin tile ringed by thick white-outlined black circle
   * - Bold black-with-white-outline dashed tether straight to target cell center (or pointer)
   * - 4 crisp black corner brackets on target cell
   * - NO huge opaque floating card covering the target cell!
   */
  private drawDragGuides(
    ctx: CanvasRenderingContext2D,
    state: GameState,
    drag: DragVisualState | null,
    map: MapDef = MAP_HULAOGUAN,
  ): void {
    if (!drag) return;
    const L = this.layout;
    const cs = L.cellSize;
    const origin = locationCenter(L, drag.from);

    let targetPt = { x: drag.x, y: drag.y };
    let validHover = false;
    let isShovelUnlock = false;
    if (drag.hover) {
      const p = previewDrop(state, 'bottom', drag.from, drag.hover);
      if (p.valid) {
        validHover = true;
        targetPt = locationCenter(L, drag.hover);
        isShovelUnlock = drag.item.type === 'shovel' && p.action === 'unlock';
      }
    }

    ctx.save();
    // 1. Origin tile thick white-outlined black circle (wrapping whole glyph cleanly like frames 451 & 235)
    const ringR = (drag.from.zone === 'bench' ? L.benchSlotSize : cs) * 0.48;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 6.2;
    ctx.beginPath();
    ctx.arc(origin.x, origin.y, ringR, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = '#181614';
    ctx.lineWidth = 3.0;
    ctx.stroke();

    // 2. Target cell 4 crisp black corner brackets
    if (validHover && drag.hover) {
      if (drag.hover.zone === 'board') {
        this.drawCornerBrackets(
          ctx,
          L.board.x + drag.hover.c * cs,
          L.board.y + drag.hover.r * cs,
          cs,
          cs,
          state.time,
        );
      } else {
        const r = L.benchSlots[drag.hover.index];
        this.drawCornerBrackets(ctx, r.x, r.y, r.w, r.h, state.time);
      }
    }

    // 3. Bold black-with-white-outline dashed tether line (frames 451 & 235)
    ctx.lineCap = 'round';
    ctx.setLineDash([8, 8]);
    ctx.lineDashOffset = -state.time * 22;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 6.0;
    ctx.beginPath();
    ctx.moveTo(origin.x, origin.y);
    ctx.lineTo(targetPt.x, targetPt.y);
    ctx.stroke();
    ctx.strokeStyle = '#181614';
    ctx.lineWidth = 3.1;
    ctx.stroke();
    ctx.setLineDash([]);

    // 4. Shovel excavation road-value preview pill (开垦 · 覆N格 / 开垦 · 后排)
    if (isShovelUnlock && drag.hover?.zone === 'board') {
      const cov = countRoadCoverage(map, 'bottom', drag.hover.c + 0.5, drag.hover.r + 0.5, 1.5);
      const label = cov > 0 ? `开垦 · 覆${cov}格` : '开垦 · 后排';
      const isHigh = cov >= 5;
      ctx.font = '800 11.5px "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif';
      const w = Math.max(72, ctx.measureText(label).width + 16);
      const h = 21;
      const px = Math.max(8, Math.min(L.width - w - 8, targetPt.x - w / 2));
      const py = Math.max(L.board.y + 4, L.board.y + drag.hover.r * cs - h - 6);

      ctx.fillStyle = 'rgba(26, 24, 22, 0.92)';
      ctx.strokeStyle = isHigh ? '#f2b824' : 'rgba(232, 224, 198, 0.6)';
      ctx.lineWidth = isHigh ? 1.6 : 1.15;
      ctx.beginPath();
      ctx.roundRect(px, py, w, h, 10.5);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = isHigh ? '#ffe27a' : '#f7f3e4';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, px + w / 2, py + h / 2 + 0.5);
    }

    ctx.restore();
  }

  /**
   * Direct drag tether, 4 crisp corner brackets (including 2×1 hero frames),
   * and live Lv.X → Lv.(X+1) preview pill when dragging from 笔 or 神兵 medallions.
   */
  private drawToolDragGuides(
    ctx: CanvasRenderingContext2D,
    state: GameState,
    toolDrag: ToolDragVisualState | null,
  ): void {
    if (!toolDrag) return;
    const L = this.layout;
    const cs = L.cellSize;

    let targetPt = { x: toolDrag.x, y: toolDrag.y };
    let bracketRect: { x: number; y: number; w: number; h: number } | null = null;
    let previewLevel: number | null = null;

    if (toolDrag.hover) {
      const hover = toolDrag.hover;
      const valid =
        toolDrag.tool === 'talisman'
          ? canUseDivineTalisman(state, 'bottom', hover)
          : getBrushOptions(state, 'bottom', hover).length > 0;

      if (valid) {
        if (hover.zone === 'board') {
          const cell = getCell(state, hover.c, hover.r);
          const occ = cell?.occupant;
          if (occ?.type === 'heroRef') {
            const h = state.heroes.get(occ.heroId);
            if (h) {
              targetPt = {
                x: L.board.x + (h.c + 1) * cs,
                y: L.board.y + (h.r + 0.5) * cs,
              };
              bracketRect = {
                x: L.board.x + h.c * cs,
                y: L.board.y + h.r * cs,
                w: cs * 2,
                h: cs,
              };
              previewLevel = h.level;
            }
          } else {
            targetPt = locationCenter(L, hover);
            bracketRect = {
              x: L.board.x + hover.c * cs,
              y: L.board.y + hover.r * cs,
              w: cs,
              h: cs,
            };
            if (occ?.type === 'soldier' || occ?.type === 'heroChar' || occ?.type === 'peasant') {
              previewLevel = occ.level;
            }
          }
        } else {
          const slot = L.benchSlots[hover.index];
          if (slot) {
            targetPt = { x: slot.x + slot.w / 2, y: slot.y + slot.h / 2 };
            bracketRect = { x: slot.x, y: slot.y, w: slot.w, h: slot.h };
            const item = state.sides.bottom.bench[hover.index];
            if (
              item &&
              (item.type === 'soldier' || item.type === 'heroChar' || item.type === 'peasant')
            ) {
              previewLevel = item.level;
            }
          }
        }
      }
    }

    ctx.save();
    // 1. Crisp 4 corner brackets on hovered eligible unit / 2×1 hero / bench slot
    if (bracketRect) {
      this.drawCornerBrackets(
        ctx,
        bracketRect.x,
        bracketRect.y,
        bracketRect.w,
        bracketRect.h,
        state.time,
      );
    }

    // 2. White-outlined black dashed tether from medallion center to hovered target (or pointer)
    ctx.lineCap = 'round';
    ctx.setLineDash([8, 8]);
    ctx.lineDashOffset = -state.time * 22;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 6.0;
    ctx.beginPath();
    ctx.moveTo(toolDrag.originX, toolDrag.originY);
    ctx.lineTo(targetPt.x, targetPt.y);
    ctx.stroke();
    ctx.strokeStyle = '#181614';
    ctx.lineWidth = 3.1;
    ctx.stroke();
    ctx.setLineDash([]);

    // 3. Sleek Lv.X → Lv.(X+1) floating preview pill directly above hovered talisman target
    if (toolDrag.tool === 'talisman' && bracketRect && previewLevel !== null) {
      const label = `Lv.${previewLevel} → Lv.${previewLevel + 1}`;
      ctx.font = '800 12.5px "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif';
      const padX = 10;
      const w = Math.max(82, ctx.measureText(label).width + padX * 2);
      const h = 23;
      const px = Math.max(8, Math.min(L.width - w - 8, targetPt.x - w / 2));
      const py = Math.max(L.board.y + 4, bracketRect.y - h - 7);

      ctx.fillStyle = 'rgba(26, 24, 22, 0.94)';
      ctx.strokeStyle = '#f5c242';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.roundRect(px, py, w, h, 11.5);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#ffe27a';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, px + w / 2, py + h / 2 + 0.5);
    }

    ctx.restore();
  }

  private drawCornerBrackets(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    time = 0,
  ): void {
    const squeeze = Math.sin(time * 7) * 0.9;
    const bx = x + squeeze;
    const by = y + squeeze;
    const bw = w - squeeze * 2;
    const bh = h - squeeze * 2;
    const len = Math.max(8, Math.min(bw, bh) * 0.27);

    ctx.save();
    ctx.lineCap = 'square';
    const trace = () => {
      ctx.beginPath();
      ctx.moveTo(bx + 1, by + len);
      ctx.lineTo(bx + 1, by + 1);
      ctx.lineTo(bx + len, by + 1);

      ctx.moveTo(bx + bw - len, by + 1);
      ctx.lineTo(bx + bw - 1, by + 1);
      ctx.lineTo(bx + bw - 1, by + len);

      ctx.moveTo(bx + 1, by + bh - len);
      ctx.lineTo(bx + 1, by + bh - 1);
      ctx.lineTo(bx + len, by + bh - 1);

      ctx.moveTo(bx + bw - len, by + bh - 1);
      ctx.lineTo(bx + bw - 1, by + bh - 1);
      ctx.lineTo(bx + bw - 1, by + bh - len);
    };
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
    ctx.lineWidth = 5.4;
    trace();
    ctx.stroke();
    ctx.strokeStyle = '#181614';
    ctx.lineWidth = 3.0;
    trace();
    ctx.stroke();
    ctx.restore();
  }

  private drawFloatingTexts(ctx: CanvasRenderingContext2D, state: GameState): void {
    const L = this.layout;
    const cs = L.cellSize;

    for (const ft of state.texts) {
      const sp = cellToScreen(L, ft.x, ft.y);
      const t = 1 - ft.life / Math.max(0.001, ft.maxLife);
      const alpha = Math.min(1, (ft.life / Math.max(0.001, ft.maxLife)) * 1.5);
      ctx.save();
      ctx.globalAlpha = alpha;

      let bounceY = 0;
      let popScale = 1;
      if (ft.isBun) {
        const hop = Math.abs(Math.sin(Math.min(1, t * 2.2) * Math.PI)) * (1 - t * 0.55);
        bounceY = -hop * cs * 0.3;
        popScale = t < 0.18 ? 0.65 + (t / 0.18) * 0.5 : 1.12 - Math.min(0.12, (t - 0.18) * 0.35);
      } else if (t < 0.15) {
        popScale = 0.72 + (t / 0.15) * 0.38;
      }

      ctx.translate(sp.x, sp.y + bounceY);
      ctx.scale(popScale, popScale);

      const px = Math.max(12, Math.round(cs * 0.32 * ft.scale));
      ctx.font = `800 ${px}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      let tx = 0;
      if (ft.isBun) {
        drawBunIcon(ctx, -px * 0.78, 0, px * 0.48);
        tx += px * 0.28;
      }
      ctx.lineWidth = 3.4;
      ctx.strokeStyle = '#181614';
      ctx.strokeText(ft.text, tx, 0);
      ctx.fillStyle = ft.isBun ? '#ffffff' : ft.color;
      ctx.fillText(ft.text, tx, 0);
      ctx.restore();
    }
  }

  private drawGoalBubbles(ctx: CanvasRenderingContext2D, state: GameState, map: MapDef): void {
    const L = this.layout;
    const cs = L.cellSize;
    for (const side of ['top', 'bottom'] as const) {
      const s = state.sides[side];
      const bubble = s.speechBubble;
      if (!bubble) continue;
      const p = samplePath(map, side, s.adouDist);
      const sp = cellToScreen(L, p.x, p.y);
      const alignRight = p.x > BOARD_COLS / 2;
      drawSpeechBubble(
        ctx,
        sp.x + (alignRight ? -cs * 0.2 : cs * 0.2),
        sp.y - cs * 0.2,
        bubble.text,
        alignRight,
        bubble.timer * 2,
      );
    }
  }

  private drawBench(
    ctx: CanvasRenderingContext2D,
    state: GameState,
    drag: DragVisualState | null,
    activeTool: ActiveToolMode = null,
    selected: SelectedUnit | null = null,
    mergeSource: DragLocation | null = null,
  ): void {
    const L = this.layout;
    const hut = L.hutRect;
    const pulse = 0.5 + 0.5 * Math.sin(state.time * 9.0);
    const activeHeroChar = this.getActiveHeroChar(state, drag, selected);
    const recruitAnim = state.sides.bottom.recruitAnimTimer;
    const recruitProgress =
      recruitAnim > 0
        ? Math.max(0, Math.min(1, 1 - recruitAnim / Math.max(0.001, RECRUIT_ANIM_DURATION_SEC)))
        : 1;

    // 1. Rustic left-side `营` hut (brown gabled roof + grey base + bold white-with-black-outline `营`, frames 149 & 458)
    ctx.save();
    const wallY = hut.y + hut.h * 0.34;
    const wallH = hut.h * 0.66;
    ctx.fillStyle = '#4e5250';
    ctx.strokeStyle = INK_PALETTE.ink;
    ctx.lineWidth = 2.2;
    ctx.fillRect(hut.x + 3, wallY, hut.w - 6, wallH);
    ctx.strokeRect(hut.x + 3, wallY, hut.w - 6, wallH);

    // Gabled brown roof
    ctx.fillStyle = '#8b5839';
    ctx.beginPath();
    ctx.moveTo(hut.x - 3, wallY + 4);
    ctx.lineTo(hut.x + hut.w * 0.5, hut.y - 4);
    ctx.lineTo(hut.x + hut.w + 3, wallY + 4);
    ctx.lineTo(hut.x + hut.w - 1, wallY + 9);
    ctx.lineTo(hut.x + hut.w * 0.5, hut.y + 4);
    ctx.lineTo(hut.x + 1, wallY + 9);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Subtle roof shingle ridges
    ctx.strokeStyle = 'rgba(30, 22, 16, 0.45)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(hut.x + hut.w * 0.5, hut.y - 2);
    ctx.lineTo(hut.x + hut.w * 0.25, wallY + 4);
    ctx.moveTo(hut.x + hut.w * 0.5, hut.y - 2);
    ctx.lineTo(hut.x + hut.w * 0.75, wallY + 4);
    ctx.stroke();

    // Crisp white `营` calligraphy with thick black outline
    ctx.font = `bold ${Math.round(hut.w * 0.54)}px ${CALLIGRAPHY}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 3.8;
    ctx.strokeStyle = '#181614';
    ctx.strokeText('营', hut.x + hut.w * 0.5, hut.y + hut.h * 0.69);
    ctx.fillStyle = '#ffffff';
    ctx.fillText('营', hut.x + hut.w * 0.5, hut.y + hut.h * 0.69);
    ctx.restore();

    // 2. 5 large square sage-ivory slots matching frames 149, 427, 279, 458
    const bench = state.sides.bottom.bench;
    for (let i = 0; i < L.benchSlots.length; i++) {
      const r = L.benchSlots[i];
      ctx.fillStyle = INK_PALETTE.slotFill;
      ctx.fillRect(r.x, r.y, r.w, r.h);

      // Subtle inner slot depth
      ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
      ctx.fillRect(r.x + 1, r.y + 1, r.w - 2, 2);
      ctx.strokeStyle = INK_PALETTE.slotStroke;
      ctx.lineWidth = 1.6;
      ctx.strokeRect(r.x + 0.5, r.y + 0.5, r.w - 1, r.h - 1);

      const item = bench[i];
      if (!drag && (activeTool === 'brush' || activeTool === 'talisman') && item) {
        const loc: DragLocation = { zone: 'bench', index: i };
        const eligible =
          activeTool === 'brush'
            ? getBrushOptions(state, 'bottom', loc).length > 0
            : canUseDivineTalisman(state, 'bottom', loc);
        if (eligible) {
          ctx.save();
          ctx.fillStyle = `rgba(255, 224, 102, ${(0.22 + pulse * 0.14).toFixed(3)})`;
          ctx.fillRect(r.x + 2, r.y + 2, r.w - 4, r.h - 4);
          ctx.strokeStyle = `rgba(245, 194, 54, ${(0.8 + pulse * 0.2).toFixed(3)})`;
          ctx.lineWidth = 2.4;
          ctx.shadowColor = 'rgba(255, 214, 72, 0.72)';
          ctx.shadowBlur = 6 + pulse * 4;
          ctx.strokeRect(r.x + 2.5, r.y + 2.5, r.w - 5, r.h - 5);
          ctx.restore();
        }
      }

      if (drag) {
        const p = previewDrop(state, 'bottom', drag.from, { zone: 'bench', index: i });
        if (drag.hover?.zone === 'bench' && drag.hover.index === i && p.valid) {
          ctx.fillStyle =
            p.action === 'merge'
              ? `rgba(72, 187, 120, ${(0.24 + pulse * 0.14).toFixed(2)})`
              : 'rgba(255, 248, 188, 0.42)';
          ctx.fillRect(r.x + 2, r.y + 2, r.w - 4, r.h - 4);
        } else if (p.valid && p.action === 'merge') {
          ctx.strokeStyle = `rgba(56, 161, 105, ${(0.65 + pulse * 0.28).toFixed(2)})`;
          ctx.lineWidth = 2.2;
          ctx.strokeRect(r.x + 2, r.y + 2, r.w - 4, r.h - 4);
        } else if (p.valid && !item) {
          // Empty bench slots also get soft yellow glow + `+` when dragging (frame 451)
          ctx.fillStyle = 'rgba(252, 244, 172, 0.22)';
          ctx.fillRect(r.x + 2, r.y + 2, r.w - 4, r.h - 4);
          ctx.strokeStyle = 'rgba(224, 210, 104, 0.84)';
          ctx.lineWidth = 2;
          ctx.strokeRect(r.x + 2.5, r.y + 2.5, r.w - 5, r.h - 5);
          this.drawEmptyPlus(ctx, r.x + r.w / 2, r.y + r.h / 2, r.w);
        }
      }

      if (!item) continue;
      ctx.save();
      // Subtle bounce-in as recruit white parabolic arcs land in each slot
      if (recruitAnim > 0) {
        const slotDelay = i * 0.08;
        const lp = Math.max(0, Math.min(1, (recruitProgress - slotDelay) / (1 - slotDelay)));
        const sc = lp < 0.7 ? lp / 0.7 : 1 + Math.sin(((lp - 0.7) / 0.3) * Math.PI) * 0.12;
        ctx.translate(r.x + r.w / 2, r.y + r.h / 2);
        ctx.scale(sc, sc);
        ctx.translate(-(r.x + r.w / 2), -(r.y + r.h / 2));
        ctx.globalAlpha = Math.min(1, lp * 1.4);
      }
      this.drawBenchItem(ctx, item, r.x, r.y, r.w, state.time);
      ctx.restore();

      const isBenchSelected = !drag && selected?.zone === 'bench' && selected.index === i;
      const isBenchDragOrigin = drag?.from.zone === 'bench' && drag.from.index === i;

      // Smart hero-partner cues on bench heroChars:
      // 1) Board partner-ready shimmer + top-left 合 badge (never refresh away a ready hero pair!)
      // 2) Active drag/select partner pulse when matching a selected/dragged heroChar
      let drewPartnerCue = false;
      if (item.type === 'heroChar') {
        const boardMatch = this.findBoardMatchRarityForBenchChar(state, item.char);
        const activeMatch =
          activeHeroChar && !isBenchSelected && !isBenchDragOrigin
            ? this.bestPairRarity(activeHeroChar, item.char)
            : null;
        const bestRarity: HeroRarity | null =
          boardMatch === 'gold' || activeMatch === 'gold'
            ? 'gold'
            : activeMatch ?? boardMatch;
        if (bestRarity) {
          drewPartnerCue = true;
          this.drawPartnerMatchCue(
            ctx,
            r.x,
            r.y,
            r.w,
            r.h,
            bestRarity,
            state.time,
            Boolean(activeMatch),
            Boolean(boardMatch || activeMatch),
          );
        }
      }

      // Selected merge-twin emerald 升 pulse on compatible bench twins
      if (mergeSource && !isBenchSelected && !drewPartnerCue) {
        const p = previewDrop(state, 'bottom', mergeSource, { zone: 'bench', index: i });
        if (p.valid && p.action === 'merge') {
          this.drawMergeTwinCue(ctx, r.x, r.y, r.w, r.h, state.time);
        }
      }

      if (isBenchSelected) {
        this.drawCornerBrackets(ctx, r.x, r.y, r.w, r.h, state.time);
      }
    }
  }

  /**
   * Iconic translucent white parabolic arcs launching from `营` into all 5 bench slots on recruit (frame 27)
   */
  private drawRecruitArcs(ctx: CanvasRenderingContext2D, state: GameState): void {
    const timer = state.sides.bottom.recruitAnimTimer;
    if (timer <= 0) return;

    const L = this.layout;
    const dur = Math.max(0.001, RECRUIT_ANIM_DURATION_SEC);
    const p = Math.max(0, Math.min(1, 1 - timer / dur));
    const startX = L.hutRect.x + L.hutRect.w * 0.52;
    const startY = L.hutRect.y + L.hutRect.h * 0.25;
    const apexLift = L.cellSize * 1.75;

    ctx.save();
    ctx.lineCap = 'round';

    for (let i = 0; i < L.benchSlots.length; i++) {
      const slot = L.benchSlots[i];
      const endX = slot.x + slot.w * 0.5;
      const endY = slot.y + slot.h * 0.42;
      const ctrlX = startX + (endX - startX) * 0.45;
      const ctrlY = Math.min(startY, endY) - apexLift * (0.78 + i * 0.08);

      // Sweeping ribbon segment along quadratic bezier
      const headT = Math.min(1, p * 1.45 - i * 0.05);
      const tailT = Math.max(0, p * 1.15 - 0.55 - i * 0.04);
      if (headT <= 0.01 || tailT >= 0.99) continue;

      const fade = (1 - p) * 0.85 + 0.15;
      const steps = 14;
      const pts: { x: number; y: number }[] = [];
      for (let s = 0; s <= steps; s++) {
        const u = tailT + ((headT - tailT) * s) / steps;
        const inv = 1 - u;
        pts.push({
          x: inv * inv * startX + 2 * inv * u * ctrlX + u * u * endX,
          y: inv * inv * startY + 2 * inv * u * ctrlY + u * u * endY,
        });
      }

      // Soft outer white motion ribbon
      ctx.strokeStyle = `rgba(255, 255, 255, ${(0.52 * fade).toFixed(2)})`;
      ctx.lineWidth = Math.max(6, L.cellSize * 0.17 * (1 - p * 0.35));
      ctx.beginPath();
      pts.forEach((pt, idx) => (idx === 0 ? ctx.moveTo(pt.x, pt.y) : ctx.lineTo(pt.x, pt.y)));
      ctx.stroke();

      // Brighter inner white core streak
      ctx.strokeStyle = `rgba(255, 255, 255, ${(0.78 * fade).toFixed(2)})`;
      ctx.lineWidth = Math.max(2.5, L.cellSize * 0.07 * (1 - p * 0.3));
      ctx.stroke();
    }

    ctx.restore();
  }

  private drawBenchItem(
    ctx: CanvasRenderingContext2D,
    item: BenchItem,
    x: number,
    y: number,
    size: number,
    time: number,
  ): void {
    if (item.type === 'soldier') {
      drawSoldierGlyph(
        ctx,
        x + size / 2,
        y + size / 2,
        size,
        item.kind,
        item.level,
        0,
        -Math.PI / 2,
        time,
        false,
      );
      drawLevelBadge(ctx, x, y, size, item.level, '#181614');
    } else if (item.type === 'heroChar') {
      drawHeroCharGlyph(ctx, x + size / 2, y + size / 2, size, item.char, false, time);
      drawLevelBadge(ctx, x, y, size, item.level, '#181614');
    } else if (item.type === 'peasant') {
      drawPeasantGlyph(ctx, x + size / 2, y + size / 2, size, 0, 0, false, time);
      drawLevelBadge(ctx, x, y, size, item.level, '#181614');
    } else {
      drawShovelIcon(ctx, x + size / 2, y + size / 2, size);
    }
  }

  /**
   * Glowing golden calligraphy "合成武将 / 攻击提升" floating directly above the fused hero tile (frames 270 & 287).
   */
  private drawHeroBanner(ctx: CanvasRenderingContext2D, state: GameState): void {
    const b = state.banner;
    if (!b) return;
    const L = this.layout;
    const cs = L.cellSize;
    const progress = 1 - b.timer / Math.max(0.001, b.maxTimer);
    const alpha = Math.min(1, b.timer * 3, (progress + 0.12) * 5);
    const rise = progress * cs * 0.24;

    let cx = L.width * 0.5;
    let cy = L.board.y + L.board.h * 0.45;
    if (b.gx !== undefined && b.gy !== undefined) {
      const sp = cellToScreen(L, b.gx, b.gy);
      cx = Math.max(76, Math.min(L.width - 76, sp.x));
      cy = Math.max(L.board.y + 34, sp.y - cs * 0.36);
    }

    const scale = progress < 0.15 ? 0.78 + (progress / 0.15) * 0.3 : 1.08 - Math.min(0.08, (progress - 0.15) * 0.3);

    const isCrimson = b.color === '#c83e2b';
    const isPurple = b.color === '#9c5be8';

    ctx.save();
    ctx.globalAlpha = Math.max(0, alpha);
    ctx.translate(cx, cy - rise);
    ctx.scale(scale, scale);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // Palette-matched aura behind calligraphy (crimson warlord / royal purple / radiant imperial gold)
    ctx.shadowColor = isCrimson
      ? 'rgba(220, 38, 38, 0.85)'
      : isPurple
        ? 'rgba(155, 81, 224, 0.88)'
        : 'rgba(255, 214, 72, 0.92)';
    ctx.shadowBlur = 14;

    // Big calligraphy title (Boss来袭 / 合成武将 / 斩将大捷)
    const titlePx = Math.max(20, Math.round(cs * 0.46));
    ctx.font = `900 ${titlePx}px ${CALLIGRAPHY}`;
    ctx.lineWidth = 4.4;
    ctx.strokeStyle = isCrimson ? '#2a0806' : isPurple ? '#38125c' : '#5a3606';
    ctx.strokeText(b.title, 0, -9);

    const titleGrad = ctx.createLinearGradient(0, -titlePx * 0.9, 0, 4);
    if (isCrimson) {
      titleGrad.addColorStop(0, '#ffe4d6');
      titleGrad.addColorStop(0.5, '#e6392e');
      titleGrad.addColorStop(1, '#991b1b');
    } else {
      titleGrad.addColorStop(0, '#fff7b8');
      titleGrad.addColorStop(0.55, '#ffd447');
      titleGrad.addColorStop(1, '#e89b14');
    }
    ctx.fillStyle = titleGrad;
    ctx.fillText(b.title, 0, -9);

    // Subtitle directly beneath
    ctx.shadowBlur = 6;
    const subPx = Math.max(13, Math.round(cs * 0.28));
    ctx.font = `800 ${subPx}px "PingFang SC", "Hiragino Sans GB", sans-serif`;
    ctx.lineWidth = 3.2;
    ctx.strokeStyle = isCrimson ? '#260705' : isPurple ? '#280d42' : '#2d1c06';
    ctx.strokeText(b.sub, 0, titlePx * 0.42);
    ctx.fillStyle = isCrimson ? '#ffe6dc' : isPurple ? '#f3e5ff' : '#fff5c8';
    ctx.fillText(b.sub, 0, titlePx * 0.42);

    ctx.restore();
  }

  private drawToast(ctx: CanvasRenderingContext2D, text: string, alpha: number): void {
    const L = this.layout;
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
    ctx.font = `bold 14px ${CALLIGRAPHY}`;
    const w = ctx.measureText(text).width + 26;
    const h = 32;
    const x = (L.width - w) / 2;
    const y = L.benchY - 42;
    ctx.fillStyle = 'rgba(30, 28, 26, 0.9)';
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 16);
    ctx.fill();
    ctx.fillStyle = '#fff8e7';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, L.width / 2, y + h / 2 + 1);
    ctx.restore();
  }
}

export function getHeroFuseHint(state: GameState, drag: DragVisualState | null): string | null {
  if (!drag || drag.hover?.zone !== 'board') return null;
  const p = previewDrop(state, 'bottom', drag.from, drag.hover);
  if (!p.valid || !p.fuseName) return null;
  const tag = p.fuseRarity === 'gold' ? '金将' : '紫将';
  return `可合成 ${tag}「${p.fuseName}」`;
}

export function getUnitInspectInfo(
  state: GameState,
  selected: SelectedUnit | null,
): UnitInspectInfo | null {
  if (!selected) return null;

  const bottomRelics = state.sides.bottom.activeRelics;
  const hasJade = hasRelic(bottomRelics, 'imperial_jade');
  const hasFarSight = hasRelic(bottomRelics, 'far_sight');
  const hasThrottle = hasRelic(bottomRelics, 'full_throttle');

  if (selected.zone === 'bench') {
    const item = state.sides.bottom.bench[selected.index];
    if (!item) return null;

    if (item.type === 'soldier') {
      const stat = SOLDIER_STATS[item.kind];
      const atk = (soldierDamage(item.kind, item.level) * (hasJade ? 1.15 : 1)).toFixed(2);
      const aspd = (soldierAspd(item.kind, item.level) * (hasThrottle ? 1.5 : 1)).toFixed(2);
      const range = (item.kind === '弓' && hasFarSight ? stat.range * 1.5 : stat.range).toFixed(1);
      return {
        kind: 'soldier',
        portraitText: item.kind,
        portraitColor: '#181614',
        title: `${item.kind}Lv.${item.level}(${stat.modeLabel})`,
        maxLabel: `满级${MAX_SOLDIER_LEVEL}级`,
        statLine: `攻 ${atk} · 速 ${aspd} · 程 ${range}`,
        accent: '#c2b396',
      };
    }

    if (item.type === 'heroChar') {
      const recipes = getRecipesForChar(item.char);
      const names = recipes.map((r) => r.name).join(' / ');
      return {
        kind: 'heroChar',
        portraitText: item.char,
        portraitColor: '#9e7b34',
        title: `${item.char}Lv.${item.level}(休眠)`,
        maxLabel: '无法攻击',
        statLine: '需横向拼出武将名激活',
        subNote: `可合成：${names}`,
        accent: '#f2b824',
      };
    }

    if (item.type === 'peasant') {
      const interval = peasantInterval(item.level).toFixed(1);
      return {
        kind: 'peasant',
        portraitText: '农',
        portraitColor: '#4b6b3a',
        title: `农Lv.${item.level}(产粮)`,
        maxLabel: `满级${MAX_PEASANT_LEVEL}级`,
        statLine: `产速: 每 ${interval}s +1包子`,
        subNote: '放置后排持续产包子，可用练兵/神兵升级',
        accent: '#4b6b3a',
      };
    }

    return {
      kind: 'shovel',
      portraitText: '',
      portraitColor: '#181614',
      title: '铁铲(工具)',
      maxLabel: '开垦暗格',
      statLine: '拖至深灰未开发阵地开启新格位',
      subNote: '开垦后可部署更多兵种与武将',
      accent: '#9aa1a6',
    };
  }

  const cell = getCell(state, selected.c, selected.r);
  const occ = cell?.occupant;
  if (!cell || !occ) return null;

  const isPlayerBoard = cell.owner === 'bottom';
  const sellValue = isPlayerBoard ? getSellValue(state, cell) : 0;
  const dmgMult = isPlayerBoard && hasJade ? 1.15 : 1;
  const throttleMult = isPlayerBoard && hasThrottle ? 1.5 : 1;

  if (occ.type === 'soldier') {
    const stat = SOLDIER_STATS[occ.kind];
    const unitHasteMult = (occ.unitHasteTimer ?? 0) > 0 ? (occ.unitHasteMult ?? 1.5) : 1;
    const atk = (soldierDamage(occ.kind, occ.level) * dmgMult).toFixed(2);
    const aspd = (soldierAspd(occ.kind, occ.level) * throttleMult * unitHasteMult).toFixed(2);
    const range = (
      occ.kind === '弓' && isPlayerBoard && hasFarSight ? stat.range * 1.5 : stat.range
    ).toFixed(1);
    return {
      kind: 'soldier',
      portraitText: occ.kind,
      portraitColor: '#181614',
      title: `${occ.kind}Lv.${occ.level}(${stat.modeLabel})`,
      maxLabel: `满级${MAX_SOLDIER_LEVEL}级`,
      statLine: `攻 ${atk} · 速 ${aspd} · 程 ${range}`,
      subNote:
        (occ.unitHasteTimer ?? 0) > 0
          ? `攻速符加持中 +50% (${(occ.unitHasteTimer ?? 0).toFixed(1)}s)`
          : undefined,
      sellValue,
      accent: '#c2b396',
    };
  }

  if (occ.type === 'heroChar') {
    const recipes = getRecipesForChar(occ.char);
    const names = recipes.map((r) => r.name).join(' / ');
    return {
      kind: 'heroChar',
      portraitText: occ.char,
      portraitColor: '#9e7b34',
      title: `${occ.char}Lv.${occ.level}(休眠)`,
      maxLabel: '无法攻击',
      statLine: '需横向拼出武将名激活',
      subNote: `可合成：${names}`,
      sellValue,
      accent: '#f2b824',
    };
  }

  if (occ.type === 'peasant') {
    const interval = peasantInterval(occ.level).toFixed(1);
    const unitHasteT = occ.unitHasteTimer ?? 0;
    return {
      kind: 'peasant',
      portraitText: '农',
      portraitColor: '#4b6b3a',
      title: `农Lv.${occ.level}(产粮)`,
      maxLabel: `满级${MAX_PEASANT_LEVEL}级`,
      statLine: `产速: 每 ${interval}s +1包子`,
      subNote:
        unitHasteT > 0
          ? `攻速符加持中 +50% (${unitHasteT.toFixed(1)}s)`
          : '放置后排持续产包子，成型后可遣散腾位',
      sellValue,
      accent: '#4b6b3a',
    };
  }

  if (occ.type === 'heroRef') {
    const h = state.heroes.get(occ.heroId);
    const recipe = h ? getHeroRecipe(h.name) : undefined;
    if (!h || !recipe) return null;
    const baseAtk = heroDamage(recipe.baseDamage, h.level);
    const baseAspd = heroAspd(recipe.baseAspd, h.level);
    const nextXp = heroNextXp(h.level);
    const isRangedHero = recipe.skillId === 'huangzhong' || recipe.skillId === 'huangzu';
    const farSightMult = isRangedHero && h.side === 'bottom' && hasFarSight ? 1.5 : 1;
    const unitHasteMult = (h.unitHasteTimer ?? 0) > 0 ? (h.unitHasteMult ?? 1.5) : 1;

    const equippedSpec = h.side === 'bottom' ? state.sides.bottom.heroWeapons?.[h.name] : undefined;
    const equippedDef = equippedSpec ? getWeaponById(equippedSpec.weaponId) : undefined;

    const subNotes: string[] = [];
    const stacks = h.killStacks ?? 0;
    if (equippedDef?.killStackBonus && stacks > 0) {
      const pct = Math.round(stacks * equippedDef.killStackBonus * 100);
      subNotes.push(`点钢叠层 ${stacks}/${equippedDef.killStackMax ?? 15} (+${pct}% 攻/速)`);
    }
    if ((h.unitHasteTimer ?? 0) > 0) {
      subNotes.push(`攻速符 +50% (${(h.unitHasteTimer ?? 0).toFixed(1)}s)`);
    }

    if (equippedSpec && equippedDef) {
      const bonusAtk = getWeaponAtk(equippedDef, equippedSpec.level, h.name);
      const preferred = isWeaponPreferredFor(equippedDef, h.name);
      const stackMult = equippedDef.killStackBonus ? 1 + stacks * equippedDef.killStackBonus : 1;
      const totalAtk = ((baseAtk + bonusAtk) * dmgMult * stackMult).toFixed(2);
      const effectiveAspd = (
        baseAspd *
        (equippedDef.aspdMult ?? 1) *
        stackMult *
        throttleMult *
        unitHasteMult
      ).toFixed(2);
      const effectiveRange = ((recipe.range + (equippedDef.rangeBonus ?? 0)) * farSightMult).toFixed(1);
      return {
        kind: 'hero',
        portraitText: `${h.leftChar} ${h.rightChar}`,
        portraitColor: h.rarity === 'gold' ? '#a97719' : '#967638',
        title: `${h.name}Lv.${h.level}(${recipe.modeLabel})`,
        maxLabel: `满级${MAX_HERO_LEVEL}级`,
        statLine: `攻 ${totalAtk} · 速 ${effectiveAspd} · 程 ${effectiveRange}`,
        subNote: subNotes.length > 0 ? subNotes.join(' · ') : undefined,
        sellValue,
        xp: {
          current: h.xp,
          max: nextXp,
        },
        weapon: {
          skillId: recipe.skillId,
          weaponId: equippedDef.id,
          name: `${equippedDef.name} Lv.${equippedSpec.level}${preferred ? ' · 契合' : ''}`,
          atk: Number(bonusAtk.toFixed(1)),
          atkLabel: `攻击加成: +${bonusAtk.toFixed(1)}${preferred ? ' (契合+15%)' : ''}`,
          desc: `${equippedDef.passiveSummary}｜绝技「${recipe.skillName}」：${recipe.weaponDesc}`,
        },
        accent: h.rarity === 'gold' ? '#f2b824' : '#9b51e0',
      };
    }

    const atk = (baseAtk * dmgMult).toFixed(2);
    const aspd = (baseAspd * throttleMult * unitHasteMult).toFixed(2);
    const range = (recipe.range * farSightMult).toFixed(1);
    return {
      kind: 'hero',
      portraitText: `${h.leftChar} ${h.rightChar}`,
      portraitColor: h.rarity === 'gold' ? '#a97719' : '#967638',
      title: `${h.name}Lv.${h.level}(${recipe.modeLabel})`,
      maxLabel: `满级${MAX_HERO_LEVEL}级`,
      statLine: `攻 ${atk} · 速 ${aspd} · 程 ${range}`,
      subNote: subNotes.length > 0 ? subNotes.join(' · ') : undefined,
      sellValue,
      xp: {
        current: h.xp,
        max: nextXp,
      },
      weapon: {
        skillId: recipe.skillId,
        name: recipe.weaponName,
        atk: recipe.weaponAtk,
        desc: `绝技「${recipe.skillName}」：${recipe.weaponDesc}`,
      },
      accent: h.rarity === 'gold' ? '#f2b824' : '#9b51e0',
    };
  }

  return null;
}
