import { BOARD_COLS, BOARD_ROWS, MAX_HERO_LEVEL, MAX_SOLDIER_LEVEL } from '../core/constants';
import { getCell, previewDrop } from '../core/engine';
import { getPath, MAP_HULAOGUAN, samplePath, type MapDef } from '../core/maps';
import type { BenchItem, DragLocation, GameState, HeroUnit } from '../core/types';
import {
  getHeroRecipe,
  getRecipesForChar,
  heroAspd,
  heroDamage,
  heroNextXp,
  SOLDIER_STATS,
  soldierAspd,
  soldierDamage,
} from '../core/units';
import { cellToScreen, computeLayout, locationCenter, type BoardLayout } from './layout';
import {
  drawAdouGoal,
  drawBunIcon,
  drawHeroCharGlyph,
  drawLevelBadge,
  drawShovelIcon,
  drawSoldierGlyph,
  drawSpeechBubble,
  heroBorderColors,
} from './morph';

const CALLIGRAPHY = '"Kaiti SC", "STKaiti", "KaiTi", "DFKai-SB", "BiauKai", "Songti SC", serif';

export interface DragVisualState {
  from: DragLocation;
  item: BenchItem;
  x: number;
  y: number;
  hover: DragLocation | null;
}

export interface SelectedBoardUnit {
  c: number;
  r: number;
}

export interface UnitInspectInfo {
  title: string;
  badge: string;
  lines: string[];
  accent: string;
}

export class GameRenderer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private bgCache: HTMLCanvasElement | null = null;
  private bgW = 0;
  private bgH = 0;
  public layout: BoardLayout;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D unavailable');
    this.ctx = ctx;
    this.layout = computeLayout(360, 640);
    this.resize();
  }

  public resize(): BoardLayout {
    const rect = this.canvas.getBoundingClientRect();
    const w = Math.max(240, Math.round(rect.width));
    const h = Math.max(400, Math.round(rect.height));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.layout = computeLayout(w, h);
    if (this.bgW !== w || this.bgH !== h) {
      this.bgW = w;
      this.bgH = h;
      this.bgCache = this.buildBgCache(w, h, MAP_HULAOGUAN);
    }
    return this.layout;
  }

  private buildBgCache(w: number, h: number, map: MapDef): HTMLCanvasElement {
    const off = document.createElement('canvas');
    off.width = w;
    off.height = h;
    const ctx = off.getContext('2d')!;

    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, map.palette.bgTop);
    grad.addColorStop(1, map.palette.bgBottom);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // 宣纸细微颗粒
    ctx.fillStyle = 'rgba(110, 95, 75, 0.04)';
    for (let i = 0; i < 420; i++) {
      const px = (((i * 197.3) % w) + w) % w;
      const py = (((i * 353.7) % h) + h) % h;
      ctx.fillRect(px, py, 1.5, 1.5);
    }

    // 顶部水墨远山
    const topY = this.layout.headerHeight;
    ctx.fillStyle = 'rgba(130, 120, 102, 0.13)';
    ctx.beginPath();
    ctx.moveTo(0, topY);
    ctx.lineTo(w * 0.16, topY - 40);
    ctx.lineTo(w * 0.34, topY - 14);
    ctx.lineTo(w * 0.56, topY - 50);
    ctx.lineTo(w * 0.78, topY - 20);
    ctx.lineTo(w * 0.94, topY - 38);
    ctx.lineTo(w, topY - 24);
    ctx.lineTo(w, topY);
    ctx.closePath();
    ctx.fill();

    return off;
  }

  public render(
    state: GameState,
    drag: DragVisualState | null,
    selected: SelectedBoardUnit | null,
    map: MapDef = MAP_HULAOGUAN,
  ): void {
    const ctx = this.ctx;
    const L = this.layout;

    ctx.save();
    if (state.screenShake > 0) {
      const mag = state.screenShake * 6;
      ctx.translate((Math.random() - 0.5) * mag, (Math.random() - 0.5) * mag);
    }

    if (this.bgCache) {
      ctx.drawImage(this.bgCache, 0, 0);
    } else {
      ctx.fillStyle = map.palette.bgTop;
      ctx.fillRect(0, 0, L.width, L.height);
    }

    this.drawBoardCells(ctx, state, map, drag);
    this.drawCenterDivider(ctx, state, L);
    this.drawUnitsAndHeroes(ctx, state, drag, selected);
    this.drawAdouUnits(ctx, state, map);
    this.drawEnemies(ctx, state, map);
    this.drawProjectiles(ctx, state);
    this.drawEffects(ctx, state);
    this.drawRangeIndicator(ctx, state, drag, selected);
    this.drawDragGuides(ctx, state, drag);
    this.drawFloatingTexts(ctx, state);
    this.drawGoalBubbles(ctx, state, map);
    this.drawBench(ctx, state, drag);

    if (drag) {
      this.drawDraggedItem(ctx, drag, state.time);
    }

    if (state.banner) {
      this.drawHeroBanner(ctx, state);
    }

    if (state.toast) {
      this.drawToast(ctx, state.toast.text, Math.min(1, state.toast.timer * 2));
    }

    ctx.restore();
  }

  private drawBoardCells(
    ctx: CanvasRenderingContext2D,
    state: GameState,
    map: MapDef,
    drag: DragVisualState | null,
  ): void {
    const L = this.layout;
    const cs = L.cellSize;

    for (let r = 0; r < BOARD_ROWS; r++) {
      for (let c = 0; c < BOARD_COLS; c++) {
        const cell = state.cells[r][c];
        if (cell.kind === 'void') continue;
        const x = L.board.x + c * cs;
        const y = L.board.y + r * cs;

        if (cell.kind === 'road') {
          ctx.fillStyle = map.palette.road;
          ctx.fillRect(x, y, cs, cs);
          ctx.strokeStyle = 'rgba(130, 120, 108, 0.24)';
          ctx.lineWidth = 1;
          ctx.strokeRect(x + 0.5, y + 0.5, cs - 1, cs - 1);

          if (cell.isSpawn) {
            this.drawSpawnGate(ctx, x + cs / 2, y + cs / 2, cs, cell.owner === 'top');
          }
        } else if (cell.kind === 'locked') {
          // 原版黑灰色未开发阵地
          ctx.fillStyle = map.palette.locked;
          ctx.fillRect(x, y, cs, cs);
          ctx.fillStyle = 'rgba(255,255,255,0.08)';
          ctx.fillRect(x + 2, y + 2, cs - 4, 2.5);
          ctx.fillStyle = 'rgba(0,0,0,0.12)';
          ctx.fillRect(x + 2, y + cs - 4, cs - 4, 2.5);
          ctx.strokeStyle = 'rgba(34, 38, 40, 0.65)';
          ctx.lineWidth = 1;
          ctx.strokeRect(x + 0.5, y + 0.5, cs - 1, cs - 1);
        } else {
          const pop = cell.unlockPop;
          ctx.save();
          if (pop > 0) {
            const s = 1 + Math.sin(pop * Math.PI) * 0.12;
            ctx.translate(x + cs / 2, y + cs / 2);
            ctx.scale(s, s);
            ctx.translate(-(x + cs / 2), -(y + cs / 2));
          }
          ctx.fillStyle = map.palette.unlocked;
          ctx.fillRect(x, y, cs, cs);
          ctx.strokeStyle = 'rgba(65, 62, 58, 0.42)';
          ctx.lineWidth = 1;
          ctx.strokeRect(x + 0.5, y + 0.5, cs - 1, cs - 1);
          ctx.restore();
        }

        // 拖拽时的合法目标高亮（对齐视频：空位淡黄框 + 「+」，合体/升级高亮）
        if (drag && cell.owner === 'bottom') {
          const isHover =
            drag.hover?.zone === 'board' && drag.hover.c === c && drag.hover.r === r;
          const p = previewDrop(state, 'bottom', drag.from, { zone: 'board', c, r });
          if (isHover && p.valid) {
            if (p.fuseRarity) {
              ctx.fillStyle =
                p.fuseRarity === 'gold'
                  ? 'rgba(245, 184, 46, 0.34)'
                  : 'rgba(156, 91, 232, 0.3)';
            } else if (p.action === 'merge' || p.action === 'unlock') {
              ctx.fillStyle = 'rgba(72, 187, 120, 0.3)';
            } else {
              ctx.fillStyle = 'rgba(245, 210, 90, 0.24)';
            }
            ctx.fillRect(x + 1, y + 1, cs - 2, cs - 2);
          } else if (p.valid) {
            if (p.fuseRarity === 'gold' || p.fuseRarity === 'purple') {
              ctx.strokeStyle =
                p.fuseRarity === 'gold'
                  ? 'rgba(230, 161, 23, 0.9)'
                  : 'rgba(147, 51, 234, 0.85)';
              ctx.lineWidth = 2.2;
              ctx.strokeRect(x + 2, y + 2, cs - 4, cs - 4);
            } else if (p.action === 'merge' || p.action === 'unlock') {
              ctx.strokeStyle =
                p.action === 'unlock'
                  ? 'rgba(245, 196, 66, 0.78)'
                  : 'rgba(56, 161, 105, 0.85)';
              ctx.lineWidth = 2;
              ctx.strokeRect(x + 2, y + 2, cs - 4, cs - 4);
            } else if (p.action === 'move' && !cell.occupant && drag.from.zone === 'bench') {
              ctx.strokeStyle = 'rgba(230, 192, 86, 0.65)';
              ctx.lineWidth = 1.6;
              ctx.strokeRect(x + 2, y + 2, cs - 4, cs - 4);
              ctx.strokeStyle = 'rgba(180, 150, 70, 0.55)';
              ctx.lineWidth = 1.4;
              const cx = x + cs / 2;
              const cy = y + cs / 2;
              ctx.beginPath();
              ctx.moveTo(cx - 4, cy);
              ctx.lineTo(cx + 4, cy);
              ctx.moveTo(cx, cy - 4);
              ctx.lineTo(cx, cy + 4);
              ctx.stroke();
            }
          }
        }
      }
    }

    // 出怪口旁路径方向小箭头（对齐原版橙色前进方向标识）
    this.drawRoadChevrons(ctx, map, L);

    // 阵地与道路、以及非 void 外轮廓的粗墨边
    ctx.strokeStyle = '#1e1c1a';
    ctx.lineWidth = 2;
    for (let r = 0; r < BOARD_ROWS; r++) {
      for (let c = 0; c < BOARD_COLS; c++) {
        const cur = state.cells[r][c];
        if (cur.kind === 'void') continue;
        const x = L.board.x + c * cs;
        const y = L.board.y + r * cs;

        const isEdge = (nr: number, nc: number) => {
          if (nr < 0 || nr >= BOARD_ROWS || nc < 0 || nc >= BOARD_COLS) return true;
          const nb = state.cells[nr][nc];
          if (nb.kind === 'void') return true;
          return (cur.kind === 'road') !== (nb.kind === 'road');
        };

        if (isEdge(r - 1, c)) {
          ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + cs, y); ctx.stroke();
        }
        if (isEdge(r + 1, c)) {
          ctx.beginPath(); ctx.moveTo(x, y + cs); ctx.lineTo(x + cs, y + cs); ctx.stroke();
        }
        if (isEdge(r, c - 1)) {
          ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y + cs); ctx.stroke();
        }
        if (isEdge(r, c + 1)) {
          ctx.beginPath(); ctx.moveTo(x + cs, y); ctx.lineTo(x + cs, y + cs); ctx.stroke();
        }
      }
    }
  }

  private drawRoadChevrons(ctx: CanvasRenderingContext2D, map: MapDef, L: BoardLayout): void {
    const cs = L.cellSize;
    ctx.save();
    ctx.strokeStyle = 'rgba(218, 128, 42, 0.72)';
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    for (const side of ['top', 'bottom'] as const) {
      const path = getPath(map, side);
      const a = path[1];
      const b = path[2];
      const ang = Math.atan2(b.r - a.r, b.c - a.c);
      const sp = cellToScreen(L, a.c + 0.5, a.r + 0.5);
      ctx.save();
      ctx.translate(sp.x, sp.y);
      ctx.rotate(ang);
      for (const ox of [-cs * 0.12, cs * 0.12]) {
        ctx.beginPath();
        ctx.moveTo(ox - cs * 0.1, -cs * 0.14);
        ctx.lineTo(ox + cs * 0.08, 0);
        ctx.lineTo(ox - cs * 0.1, cs * 0.14);
        ctx.stroke();
      }
      ctx.restore();
    }
    ctx.restore();
  }

  private drawSpawnGate(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    cs: number,
    isTop: boolean,
  ): void {
    ctx.save();
    ctx.translate(cx, cy);
    // 尖刺木栅/石门出怪口
    ctx.fillStyle = '#4a3d33';
    ctx.strokeStyle = '#181512';
    ctx.lineWidth = 1.8;
    const h = cs * 0.28;
    const w = cs * 0.76;
    ctx.fillRect(-w / 2, isTop ? 0 : -h, w, h);
    ctx.strokeRect(-w / 2, isTop ? 0 : -h, w, h);

    // 木栅尖刺
    const dir = isTop ? -1 : 1;
    const baseY = isTop ? 0 : 0;
    ctx.fillStyle = '#735843';
    for (let i = -2; i <= 2; i++) {
      const sx = i * cs * 0.14;
      ctx.beginPath();
      ctx.moveTo(sx - cs * 0.05, baseY);
      ctx.lineTo(sx, baseY + dir * cs * 0.22);
      ctx.lineTo(sx + cs * 0.05, baseY);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  /** 双方半场之间的尖刺石墙分界线 */
  private drawCenterDivider(ctx: CanvasRenderingContext2D, state: GameState, L: BoardLayout): void {
    const cs = L.cellSize;
    const midY = L.board.y + (BOARD_ROWS / 2) * cs;
    ctx.save();
    ctx.fillStyle = '#4f4c48';
    ctx.strokeStyle = '#1e1c1a';
    ctx.lineWidth = 2;
    ctx.fillRect(L.board.x, midY - 3.5, L.board.w, 7);
    ctx.strokeRect(L.board.x, midY - 3.5, L.board.w, 7);

    // 墙面锯齿石块
    ctx.fillStyle = '#74706a';
    for (let i = 0; i < BOARD_COLS * 2; i++) {
      const sx = L.board.x + i * (cs * 0.5) + 4;
      ctx.beginPath();
      ctx.moveTo(sx, midY - 3.5);
      ctx.lineTo(sx + cs * 0.18, midY - 7);
      ctx.lineTo(sx + cs * 0.36, midY - 3.5);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
    void state;
  }

  private drawUnitsAndHeroes(
    ctx: CanvasRenderingContext2D,
    state: GameState,
    drag: DragVisualState | null,
    selected: SelectedBoardUnit | null,
  ): void {
    const L = this.layout;
    const cs = L.cellSize;

    // 单格单位（兵种 / 睡觉的单字金将）
    for (let r = 0; r < BOARD_ROWS; r++) {
      for (let c = 0; c < BOARD_COLS; c++) {
        const cell = state.cells[r][c];
        const occ = cell.occupant;
        if (!occ || occ.type === 'heroRef') continue;
        const x = L.board.x + c * cs;
        const y = L.board.y + r * cs;

        const isDraggedSrc =
          drag?.from.zone === 'board' && drag.from.c === c && drag.from.r === r;
        const isSelected = !drag && selected?.c === c && selected?.r === r;

        ctx.save();
        if (isDraggedSrc) ctx.globalAlpha = 0.28;
        if (isSelected) {
          this.drawCornerBrackets(ctx, x, y, cs, cs);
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
          );
          drawLevelBadge(ctx, x, y, cs, occ.level);
        } else if (occ.type === 'heroChar') {
          drawHeroCharGlyph(ctx, x + cs / 2, y + cs / 2, cs, occ.char, true, state.time);
          drawLevelBadge(ctx, x, y, cs, occ.level, '#8d5d10');
        }
        ctx.restore();
      }
    }

    // 2×1 合体武将
    for (const h of state.heroes.values()) {
      const isSelected =
        !drag &&
        selected !== null &&
        selected.r === h.r &&
        (selected.c === h.c || selected.c === h.c + 1);
      this.drawHeroUnit(ctx, h, drag, isSelected);
    }
  }

  private drawHeroUnit(
    ctx: CanvasRenderingContext2D,
    h: HeroUnit,
    drag: DragVisualState | null,
    isSelected: boolean,
  ): void {
    const L = this.layout;
    const cs = L.cellSize;
    const x = L.board.x + h.c * cs + 1.5;
    const y = L.board.y + h.r * cs + 1.5;
    const w = cs * 2 - 3;
    const hPx = cs - 3;
    const pal = heroBorderColors(h.rarity);

    const draggingLeft =
      drag?.from.zone === 'board' && drag.from.c === h.c && drag.from.r === h.r;
    const draggingRight =
      drag?.from.zone === 'board' && drag.from.c === h.c + 1 && drag.from.r === h.r;

    ctx.save();
    ctx.fillStyle = pal.bg;
    ctx.shadowColor = pal.glow;
    ctx.shadowBlur = h.skillFlash > 0 ? 18 : 9;
    ctx.beginPath();
    ctx.roundRect(x, y, w, hPx, 4);
    ctx.fill();
    ctx.shadowBlur = 0;

    ctx.strokeStyle = pal.outer;
    ctx.lineWidth = h.rarity === 'gold' ? 3 : 2.6;
    ctx.stroke();

    // 底部经验条（满级显示满格亮条）
    const nextXp = heroNextXp(h.level);
    const xpRatio = nextXp === null ? 1 : Math.max(0, Math.min(1, h.xp / nextXp));
    ctx.fillStyle = 'rgba(0,0,0,0.08)';
    ctx.fillRect(x + 4, y + hPx - 4.5, w - 8, 2.5);
    ctx.fillStyle = pal.outer;
    ctx.fillRect(x + 4, y + hPx - 4.5, (w - 8) * xpRatio, 2.5);

    const scale = 1 + h.morph * 0.08 + h.skillFlash * 0.08;
    ctx.font = `bold ${Math.round(cs * 0.66)}px ${CALLIGRAPHY}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = pal.text;

    ctx.save();
    ctx.translate(x + cs * 0.5 - 1.5, y + hPx * 0.5 + 1);
    ctx.scale(scale, scale);
    if (draggingLeft) ctx.globalAlpha = 0.25;
    ctx.fillText(h.leftChar, 0, 0);
    ctx.restore();

    ctx.save();
    ctx.translate(x + cs * 1.5 - 1.5, y + hPx * 0.5 + 1);
    ctx.scale(scale, scale);
    if (draggingRight) ctx.globalAlpha = 0.25;
    ctx.fillText(h.rightChar, 0, 0);
    ctx.restore();

    drawLevelBadge(ctx, x + cs - 1.5, y - 1.5, cs, h.level, pal.text);

    if (isSelected) {
      this.drawCornerBrackets(ctx, L.board.x + h.c * cs, L.board.y + h.r * cs, cs * 2, cs);
    }
    ctx.restore();
  }

  private drawAdouUnits(ctx: CanvasRenderingContext2D, state: GameState, map: MapDef): void {
    const L = this.layout;
    const cs = L.cellSize;
    for (const side of ['top', 'bottom'] as const) {
      const s = state.sides[side];
      const p = samplePath(map, side, s.adouDist);
      const sp = cellToScreen(L, p.x, p.y);
      const runningBob = s.adouArrived ? 0 : Math.abs(Math.sin(state.time * 16)) * 4;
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
      );
    }
  }

  private drawEnemies(ctx: CanvasRenderingContext2D, state: GameState, map: MapDef): void {
    const L = this.layout;
    const cs = L.cellSize;

    for (const e of state.enemies) {
      const p = samplePath(map, e.side, e.pathDist);
      const sp = cellToScreen(L, p.x, p.y);
      const bob = Math.abs(Math.sin(e.wobblePhase)) * (e.isBoss ? 3 : 2.2);

      ctx.save();
      ctx.translate(sp.x, sp.y - bob);

      const fontSize = Math.round(cs * (e.isBoss ? 0.68 : 0.62));
      ctx.font = `bold ${fontSize}px ${CALLIGRAPHY}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      if (e.isBoss) {
        ctx.lineWidth = 4;
        ctx.strokeStyle = e.hitFlash > 0.2 ? '#fff' : '#2a0806';
        ctx.fillStyle = e.hitFlash > 0.2 ? '#ffdf8e' : '#d62828';
        ctx.strokeText(e.char, 0, 2);
        ctx.fillText(e.char, 0, 2);
      } else {
        ctx.lineWidth = 2.4;
        ctx.strokeStyle = 'rgba(255,255,255,0.65)';
        ctx.strokeText(e.char, 0, 2);
        ctx.fillStyle =
          e.hitFlash > 0.2 ? '#ffffff' : e.slowTimer > 0 ? '#2b6cb0' : '#181614';
        ctx.fillText(e.char, 0, 2);
      }

      // 细红血条（普通小兵不显示冗余数字，Boss 显示血量）
      const bw = cs * (e.isBoss ? 0.96 : 0.66);
      const bh = e.isBoss ? 5.2 : 3.4;
      const by = -cs * (e.isBoss ? 0.48 : 0.4);
      ctx.fillStyle = 'rgba(20, 16, 14, 0.72)';
      ctx.fillRect(-bw / 2, by, bw, bh);
      ctx.fillStyle = e.burnTimer > 0 ? '#ff7b00' : '#e03526';
      ctx.fillRect(
        -bw / 2 + 0.5,
        by + 0.5,
        Math.max(0, (bw - 1) * (e.hp / e.maxHp)),
        bh - 1,
      );

      if (e.isBoss) {
        ctx.font = `bold ${Math.max(10, Math.round(cs * 0.24))}px sans-serif`;
        ctx.lineWidth = 2.5;
        ctx.strokeStyle = '#000';
        ctx.strokeText(`${Math.ceil(e.hp)}`, 0, by - 6);
        ctx.fillStyle = '#fff';
        ctx.fillText(`${Math.ceil(e.hp)}`, 0, by - 6);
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
        ctx.strokeStyle = pr.color;
        ctx.lineWidth = pr.kind === 'fireArrow' ? 3 : 2;
        ctx.beginPath();
        ctx.moveTo(-cs * 0.24, 0);
        ctx.lineTo(cs * 0.24, 0);
        ctx.stroke();
        // 尾羽
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(-cs * 0.24, 0);
        ctx.lineTo(-cs * 0.32, -3);
        ctx.moveTo(-cs * 0.24, 0);
        ctx.lineTo(-cs * 0.32, 3);
        ctx.stroke();
        if (pr.kind === 'fireArrow') {
          ctx.fillStyle = '#ff6b00';
          ctx.beginPath();
          ctx.arc(cs * 0.18, 0, 3.5, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (pr.kind === 'spear') {
        ctx.strokeStyle = pr.color;
        ctx.lineWidth = 2.8;
        ctx.beginPath();
        ctx.moveTo(-cs * 0.3, 0);
        ctx.lineTo(cs * 0.34, 0);
        ctx.stroke();
        ctx.fillStyle = '#e63946';
        ctx.beginPath();
        ctx.arc(cs * 0.18, 0, 2.5, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.strokeStyle = pr.color;
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.arc(-4, 0, cs * 0.24, -Math.PI * 0.45, Math.PI * 0.45);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  private drawEffects(ctx: CanvasRenderingContext2D, state: GameState): void {
    const L = this.layout;
    const cs = L.cellSize;

    for (const fx of state.effects) {
      const t = 1 - fx.life / fx.maxLife;
      const alpha = Math.max(0, fx.life / fx.maxLife);
      const sp = cellToScreen(L, fx.x, fx.y);
      ctx.save();
      ctx.globalAlpha = alpha;

      if (fx.kind === 'cavalrySweep') {
        // 骑：半透明白色环形横扫 + 多向长枪突刺
        const r = (fx.radius || 1.85) * cs;
        ctx.fillStyle = 'rgba(255, 255, 255, 0.34)';
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, r * (0.72 + t * 0.28), 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
        ctx.lineWidth = 3 * alpha;
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, r * (0.78 + t * 0.22), 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = '#1e1c1a';
        ctx.lineWidth = 2;
        for (let i = 0; i < 6; i++) {
          const a = (Math.PI * 2 * i) / 6 + (fx.angle || 0);
          ctx.beginPath();
          ctx.moveTo(sp.x + Math.cos(a) * cs * 0.28, sp.y + Math.sin(a) * cs * 0.28);
          ctx.lineTo(sp.x + Math.cos(a) * r * 0.85, sp.y + Math.sin(a) * r * 0.85);
          ctx.stroke();
        }
      } else if (fx.kind === 'slashArc') {
        ctx.translate(sp.x, sp.y);
        ctx.rotate(fx.angle || 0);
        ctx.strokeStyle = fx.color;
        ctx.lineWidth = Math.max(2, (fx.radius || 1) * 3.5 * alpha);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(-cs * 0.12, 0, (fx.radius || 0.7) * cs * 0.72, -Math.PI * 0.55, Math.PI * 0.55);
        ctx.stroke();
      } else if (fx.kind === 'ring' || fx.kind === 'aura') {
        ctx.strokeStyle = fx.color;
        ctx.lineWidth = fx.kind === 'aura' ? 5 * alpha : 4 * alpha;
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, (fx.radius || 1.5) * cs * (0.25 + t * 0.75), 0, Math.PI * 2);
        ctx.stroke();
      } else if (fx.kind === 'lightning' || fx.kind === 'dashLine') {
        const sp2 = cellToScreen(L, fx.x2 ?? fx.x, fx.y2 ?? fx.y);
        ctx.strokeStyle = fx.color;
        ctx.lineWidth = fx.kind === 'dashLine' ? 4.5 * alpha : 3.2 * alpha;
        ctx.beginPath();
        ctx.moveTo(sp.x, sp.y);
        if (fx.kind === 'lightning') {
          const mx = (sp.x + sp2.x) / 2 + Math.sin(fx.id * 9 + t * 20) * 14;
          const my = (sp.y + sp2.y) / 2 + Math.cos(fx.id * 7 + t * 20) * 14;
          ctx.lineTo(mx, my);
        }
        ctx.lineTo(sp2.x, sp2.y);
        ctx.stroke();
      } else if (fx.kind === 'inkSplatter') {
        // 小兵死亡黑色墨点飞溅
        ctx.fillStyle = fx.color;
        for (let i = 0; i < 7; i++) {
          const a = (Math.PI * 2 * i) / 7 + (fx.id % 5) * 0.35;
          const dist = (fx.radius || 0.5) * cs * (0.2 + t * 0.9);
          const dotR = Math.max(1.2, (4.2 - (i % 3) * 1.0) * (1 - t * 0.65));
          ctx.beginPath();
          ctx.arc(sp.x + Math.cos(a) * dist, sp.y + Math.sin(a) * dist, dotR, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (fx.kind === 'dust' || fx.kind === 'mergeBurst') {
        const count = fx.kind === 'mergeBurst' ? 8 : 5;
        ctx.fillStyle = fx.color;
        for (let i = 0; i < count; i++) {
          const a = (Math.PI * 2 * i) / count + fx.id * 0.4;
          const dist = (fx.radius || 0.7) * cs * t;
          ctx.beginPath();
          ctx.arc(
            sp.x + Math.cos(a) * dist,
            sp.y + Math.sin(a) * dist,
            4.5 - t * 3,
            0,
            Math.PI * 2,
          );
          ctx.fill();
        }
      }

      ctx.restore();
    }
  }

  /** 原版半透明白色攻击范围圈（选中单位或拖拽悬停棋盘格时显示） */
  private drawRangeIndicator(
    ctx: CanvasRenderingContext2D,
    state: GameState,
    drag: DragVisualState | null,
    selected: SelectedBoardUnit | null,
  ): void {
    const L = this.layout;
    const cs = L.cellSize;
    let cx: number | null = null;
    let cy: number | null = null;
    let radiusCells = 0;

    if (drag && drag.hover?.zone === 'board') {
      const p = previewDrop(state, 'bottom', drag.from, drag.hover);
      if (p.valid) {
        if (drag.item.type === 'soldier') {
          cx = L.board.x + (drag.hover.c + 0.5) * cs;
          cy = L.board.y + (drag.hover.r + 0.5) * cs;
          radiusCells = SOLDIER_STATS[drag.item.kind].range;
        } else if (drag.item.type === 'heroChar' && p.fuseName) {
          const recipe = getHeroRecipe(p.fuseName);
          if (recipe) {
            cx = L.board.x + (drag.hover.c + 0.5) * cs;
            cy = L.board.y + (drag.hover.r + 0.5) * cs;
            radiusCells = recipe.range;
          }
        }
      }
    } else if (!drag && selected) {
      const cell = getCell(state, selected.c, selected.r);
      const occ = cell?.occupant;
      if (occ?.type === 'soldier') {
        cx = L.board.x + (selected.c + 0.5) * cs;
        cy = L.board.y + (selected.r + 0.5) * cs;
        radiusCells = SOLDIER_STATS[occ.kind].range;
      } else if (occ?.type === 'heroRef') {
        const h = state.heroes.get(occ.heroId);
        const recipe = h ? getHeroRecipe(h.name) : undefined;
        if (h && recipe) {
          cx = L.board.x + (h.c + 1) * cs;
          cy = L.board.y + (h.r + 0.5) * cs;
          radiusCells = recipe.range;
        }
      }
    }

    if (cx === null || cy === null || radiusCells <= 0) return;

    const rPx = radiusCells * cs;
    ctx.save();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.36)';
    ctx.strokeStyle = 'rgba(35, 32, 28, 0.62)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(cx, cy, rPx, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  /** 原版拖拽引导线（白边黑虚线）+ 起点圆环 + 目标四角框 */
  private drawDragGuides(
    ctx: CanvasRenderingContext2D,
    state: GameState,
    drag: DragVisualState | null,
  ): void {
    if (!drag) return;
    const L = this.layout;
    const cs = L.cellSize;
    const origin = locationCenter(L, drag.from);

    ctx.save();
    // 起点圆环
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(origin.x, origin.y, cs * 0.32, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = '#1e1c1a';
    ctx.lineWidth = 2;
    ctx.stroke();

    // 粗虚线连线（白底黑线）
    ctx.lineCap = 'round';
    ctx.setLineDash([7, 6]);
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 4.4;
    ctx.beginPath();
    ctx.moveTo(origin.x, origin.y);
    ctx.lineTo(drag.x, drag.y);
    ctx.stroke();
    ctx.strokeStyle = '#1e1c1a';
    ctx.lineWidth = 2.2;
    ctx.stroke();
    ctx.setLineDash([]);

    // 目标格黑色四角括号
    if (drag.hover) {
      const p = previewDrop(state, 'bottom', drag.from, drag.hover);
      if (p.valid) {
        if (drag.hover.zone === 'board') {
          this.drawCornerBrackets(
            ctx,
            L.board.x + drag.hover.c * cs,
            L.board.y + drag.hover.r * cs,
            cs,
            cs,
          );
        } else {
          const r = L.benchSlots[drag.hover.index];
          this.drawCornerBrackets(ctx, r.x, r.y, r.w, r.h);
        }
      }
    }
    ctx.restore();
  }

  private drawCornerBrackets(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
  ): void {
    const len = Math.max(7, Math.min(w, h) * 0.24);
    ctx.save();
    ctx.strokeStyle = '#1e1c1a';
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'square';
    // 左上
    ctx.beginPath();
    ctx.moveTo(x + 1, y + len);
    ctx.lineTo(x + 1, y + 1);
    ctx.lineTo(x + len, y + 1);
    // 右上
    ctx.moveTo(x + w - len, y + 1);
    ctx.lineTo(x + w - 1, y + 1);
    ctx.lineTo(x + w - 1, y + len);
    // 左下
    ctx.moveTo(x + 1, y + h - len);
    ctx.lineTo(x + 1, y + h - 1);
    ctx.lineTo(x + len, y + h - 1);
    // 右下
    ctx.moveTo(x + w - len, y + h - 1);
    ctx.lineTo(x + w - 1, y + h - 1);
    ctx.lineTo(x + w - 1, y + h - len);
    ctx.stroke();
    ctx.restore();
  }

  private drawFloatingTexts(ctx: CanvasRenderingContext2D, state: GameState): void {
    const L = this.layout;
    const cs = L.cellSize;

    for (const ft of state.texts) {
      const sp = cellToScreen(L, ft.x, ft.y);
      const alpha = Math.min(1, (ft.life / ft.maxLife) * 1.4);
      ctx.save();
      ctx.globalAlpha = alpha;
      const px = Math.max(11, Math.round(cs * 0.3 * ft.scale));
      ctx.font = `bold ${px}px ${CALLIGRAPHY}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      let tx = sp.x;
      if (ft.isBun) {
        drawBunIcon(ctx, sp.x - px * 0.75, sp.y, px * 0.42);
        tx += px * 0.25;
      }
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(20, 16, 12, 0.88)';
      ctx.strokeText(ft.text, tx, sp.y);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, tx, sp.y);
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
        sp.x + (alignRight ? -cs * 0.25 : cs * 0.25),
        sp.y - cs * 0.15,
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
  ): void {
    const L = this.layout;
    const hut = L.hutRect;

    // 左侧「营」草屋
    ctx.save();
    ctx.fillStyle = '#d4c3a3';
    ctx.strokeStyle = '#1e1c1a';
    ctx.lineWidth = 2.1;
    ctx.fillRect(hut.x + 3, hut.y + hut.h * 0.34, hut.w - 6, hut.h * 0.64);
    ctx.strokeRect(hut.x + 3, hut.y + hut.h * 0.34, hut.w - 6, hut.h * 0.64);
    ctx.fillStyle = '#7c4d2b';
    ctx.beginPath();
    ctx.moveTo(hut.x - 2, hut.y + hut.h * 0.38);
    ctx.lineTo(hut.x + hut.w / 2, hut.y - 3);
    ctx.lineTo(hut.x + hut.w + 2, hut.y + hut.h * 0.38);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.font = `bold ${Math.round(hut.w * 0.48)}px ${CALLIGRAPHY}`;
    ctx.fillStyle = '#1e1c1a';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('营', hut.x + hut.w / 2, hut.y + hut.h * 0.68);
    ctx.restore();

    // 6 个征兵格（点征兵会整排刷新覆盖）
    const bench = state.sides.bottom.bench;
    for (let i = 0; i < L.benchSlots.length; i++) {
      const r = L.benchSlots[i];
      ctx.fillStyle = '#f8f4ea';
      ctx.fillRect(r.x, r.y, r.w, r.h);
      ctx.strokeStyle = '#3b352e';
      ctx.lineWidth = 1.6;
      ctx.strokeRect(r.x, r.y, r.w, r.h);

      if (drag) {
        const p = previewDrop(state, 'bottom', drag.from, { zone: 'bench', index: i });
        if (drag.hover?.zone === 'bench' && drag.hover.index === i && p.valid) {
          ctx.fillStyle = p.action === 'merge' ? 'rgba(72,187,120,0.3)' : 'rgba(30,28,26,0.12)';
          ctx.fillRect(r.x + 1, r.y + 1, r.w - 2, r.h - 2);
        } else if (p.valid && p.action === 'merge') {
          ctx.strokeStyle = 'rgba(56,161,105,0.85)';
          ctx.lineWidth = 2.2;
          ctx.strokeRect(r.x + 2, r.y + 2, r.w - 4, r.h - 4);
        }
      }

      const item = bench[i];
      if (!item) continue;
      const isDragged = drag?.from.zone === 'bench' && drag.from.index === i;
      ctx.save();
      if (isDragged) ctx.globalAlpha = 0.25;
      this.drawBenchItem(ctx, item, r.x, r.y, r.w, state.time);
      ctx.restore();
    }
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
      );
      drawLevelBadge(ctx, x, y, size, item.level);
    } else if (item.type === 'heroChar') {
      // 营帐内的金字不戴睡帽，放到棋盘上才睡觉
      drawHeroCharGlyph(ctx, x + size / 2, y + size / 2, size, item.char, false, time);
      drawLevelBadge(ctx, x, y, size, item.level, '#8d5d10');
    } else {
      drawShovelIcon(ctx, x + size / 2, y + size / 2, size);
    }
  }

  private drawDraggedItem(
    ctx: CanvasRenderingContext2D,
    drag: DragVisualState,
    time: number,
  ): void {
    const size = this.layout.cellSize * 1.15;
    const x = drag.x - size / 2;
    const y = drag.y - size / 2;
    ctx.save();
    ctx.fillStyle = 'rgba(255, 253, 248, 0.96)';
    ctx.shadowColor = 'rgba(0,0,0,0.32)';
    ctx.shadowBlur = 12;
    ctx.shadowOffsetY = 6;
    ctx.beginPath();
    ctx.roundRect(x, y, size, size, 6);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
    ctx.strokeStyle = '#1e1c1a';
    ctx.lineWidth = 2;
    ctx.stroke();
    this.drawBenchItem(ctx, drag.item, x, y, size, time);
    ctx.restore();
  }

  private drawHeroBanner(ctx: CanvasRenderingContext2D, state: GameState): void {
    const b = state.banner;
    if (!b) return;
    const L = this.layout;
    const alpha = Math.min(1, b.timer * 3, (b.maxTimer - b.timer + 0.15) * 4);
    const cy = L.board.y + L.board.h * 0.5;
    const bw = Math.min(L.width * 0.72, 240);
    const bh = 46;

    ctx.save();
    ctx.globalAlpha = Math.max(0, alpha);
    ctx.fillStyle = 'rgba(26, 22, 18, 0.88)';
    ctx.strokeStyle = b.color;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.roundRect((L.width - bw) / 2, cy - bh / 2, bw, bh, 8);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = b.color;
    ctx.font = `bold 16px ${CALLIGRAPHY}`;
    ctx.fillText(b.title, L.width / 2, cy - 8);
    ctx.fillStyle = '#fff8eb';
    ctx.font = `bold 12px ${CALLIGRAPHY}`;
    ctx.fillText(b.sub, L.width / 2, cy + 10);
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
    const y = L.benchY - 44;
    ctx.fillStyle = 'rgba(24, 20, 16, 0.88)';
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
  selected: SelectedBoardUnit | null,
): UnitInspectInfo | null {
  if (!selected) return null;
  const cell = getCell(state, selected.c, selected.r);
  const occ = cell?.occupant;
  if (!occ) return null;

  if (occ.type === 'soldier') {
    const stat = SOLDIER_STATS[occ.kind];
    const atk = soldierDamage(occ.kind, occ.level).toFixed(2);
    const aspd = soldierAspd(occ.kind, occ.level).toFixed(2);
    return {
      title: `${occ.kind} Lv.${occ.level} (${stat.modeLabel})`,
      badge: `满级${MAX_SOLDIER_LEVEL}级`,
      lines: [`攻击力: ${atk}　攻速: ${aspd}　射程: ${stat.range.toFixed(1)}格`],
      accent: '#d8c9b0',
    };
  }

  if (occ.type === 'heroChar') {
    const recipes = getRecipesForChar(occ.char);
    const names = recipes.map((r) => r.name).join(' / ');
    return {
      title: `${occ.char} Lv.${occ.level} (休眠中)`,
      badge: '无法攻击',
      lines: [`需横向拼出武将名激活：${names}`],
      accent: '#f5b82e',
    };
  }

  if (occ.type === 'heroRef') {
    const h = state.heroes.get(occ.heroId);
    const recipe = h ? getHeroRecipe(h.name) : undefined;
    if (!h || !recipe) return null;
    const atk = heroDamage(recipe.baseDamage, h.level).toFixed(2);
    const aspd = heroAspd(recipe.baseAspd, h.level).toFixed(2);
    const nextXp = heroNextXp(h.level);
    const xpStr =
      nextXp === null ? '已满级' : `经验: ${h.xp.toFixed(1)}/${nextXp}`;
    return {
      title: `${h.name} Lv.${h.level} (${recipe.modeLabel})`,
      badge: `满级${MAX_HERO_LEVEL}级`,
      lines: [
        `攻击力: ${atk}　攻速: ${aspd}　${xpStr}`,
        `武将技「${recipe.skillName}」 · 射程 ${recipe.range.toFixed(1)}格`,
      ],
      accent: h.rarity === 'gold' ? '#f5b82e' : '#b77dff',
    };
  }

  return null;
}
