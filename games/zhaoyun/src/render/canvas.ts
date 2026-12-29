import { BOARD_COLS, BOARD_ROWS, MAX_HERO_LEVEL, MAX_SOLDIER_LEVEL } from '../core/constants';
import { getCell, previewDrop } from '../core/engine';
import { getPath, MAP_HULAOGUAN, samplePath, type MapDef } from '../core/maps';
import type {
  BenchItem,
  DragLocation,
  GameState,
  HeroUnit,
  Side,
} from '../core/types';
import {
  getHeroRecipe,
  getRecipesForChar,
  heroAspd,
  heroDamage,
  heroNextXp,
  resolveHeroPair,
  SOLDIER_STATS,
  soldierAspd,
  soldierDamage,
} from '../core/units';
import { cellToScreen, computeLayout, locationCenter, type BoardLayout } from './layout';
import {
  drawAdouGoal,
  drawBrokenHeart,
  drawBunIcon,
  drawHeroCharGlyph,
  drawHeroWeaponOverlay,
  drawLevelBadge,
  drawShovelDigging,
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
  private lastDragX: number | null = null;
  private dragTilt = 0;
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

    // 宣纸细微纤维与墨尘颗粒
    ctx.fillStyle = 'rgba(110, 95, 75, 0.042)';
    for (let i = 0; i < 480; i++) {
      const px = (((i * 197.3) % w) + w) % w;
      const py = (((i * 353.7) % h) + h) % h;
      ctx.fillRect(px, py, i % 5 === 0 ? 3.5 : 1.5, 1.3);
    }

    // 顶部水墨远山（双层淡墨重峦）
    const topY = this.layout.headerHeight;
    ctx.fillStyle = 'rgba(148, 138, 120, 0.09)';
    ctx.beginPath();
    ctx.moveTo(0, topY);
    ctx.lineTo(w * 0.12, topY - 26);
    ctx.lineTo(w * 0.28, topY - 52);
    ctx.lineTo(w * 0.46, topY - 22);
    ctx.lineTo(w * 0.68, topY - 58);
    ctx.lineTo(w * 0.86, topY - 28);
    ctx.lineTo(w, topY - 40);
    ctx.lineTo(w, topY);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = 'rgba(120, 110, 94, 0.12)';
    ctx.beginPath();
    ctx.moveTo(0, topY);
    ctx.lineTo(w * 0.16, topY - 36);
    ctx.lineTo(w * 0.34, topY - 12);
    ctx.lineTo(w * 0.56, topY - 46);
    ctx.lineTo(w * 0.78, topY - 18);
    ctx.lineTo(w * 0.94, topY - 34);
    ctx.lineTo(w, topY - 22);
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

    // 拖拽惯性微倾平滑更新
    if (drag) {
      if (this.lastDragX !== null) {
        const vx = Math.max(-24, Math.min(24, drag.x - this.lastDragX));
        this.dragTilt = this.dragTilt * 0.76 + (vx * 0.011) * 0.24;
      }
      this.lastDragX = drag.x;
    } else {
      this.lastDragX = null;
      this.dragTilt = 0;
    }

    ctx.save();
    if (state.screenShake > 0) {
      const mag = state.screenShake * 6.5;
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
    this.drawRangeIndicator(ctx, state, drag, selected, 'under');
    this.drawUnitsAndHeroes(ctx, state, drag, selected);
    this.drawShovelDigOverlays(ctx, state);
    this.drawAdouUnits(ctx, state, map);
    this.drawEnemies(ctx, state, map);
    this.drawProjectiles(ctx, state);
    this.drawEffects(ctx, state);
    this.drawRangeIndicator(ctx, state, drag, selected, 'outline');
    this.drawDragGuides(ctx, state, drag);
    this.drawFloatingTexts(ctx, state);
    this.drawGoalBubbles(ctx, state, map);
    this.drawBench(ctx, state, drag);

    if (drag) {
      this.drawDraggedItem(ctx, state, drag);
    }

    if (state.banner) {
      this.drawHeroBanner(ctx, state);
    }

    if (state.toast) {
      this.drawToast(ctx, state.toast.text, Math.min(1, state.toast.timer * 2));
    }

    ctx.restore();
  }

  /** 计算若在 (hoverC, hoverR) 落子合成名将时，相邻配对字所在格与 2×1 左侧列 */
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
    const pulse = 0.5 + 0.5 * Math.sin(state.time * 9.5);

    for (let r = 0; r < BOARD_ROWS; r++) {
      for (let c = 0; c < BOARD_COLS; c++) {
        const cell = state.cells[r][c];
        if (cell.kind === 'void') continue;
        const x = L.board.x + c * cs;
        const y = L.board.y + r * cs;

        if (cell.kind === 'road') {
          ctx.fillStyle = map.palette.road;
          ctx.fillRect(x, y, cs, cs);
          // 轻微石板纹理线
          ctx.strokeStyle = 'rgba(130, 120, 108, 0.24)';
          ctx.lineWidth = 1;
          ctx.strokeRect(x + 0.5, y + 0.5, cs - 1, cs - 1);

          if (cell.isSpawn) {
            this.drawSpawnGate(ctx, x + cs / 2, y + cs / 2, cs, cell.owner === 'top');
          }
        } else if (cell.kind === 'locked') {
          // 原版黑灰色未开发阵地（带微妙石面层次）
          ctx.fillStyle = map.palette.locked;
          ctx.fillRect(x, y, cs, cs);
          ctx.fillStyle = 'rgba(255,255,255,0.09)';
          ctx.fillRect(x + 2, y + 2, cs - 4, 2.5);
          ctx.fillStyle = 'rgba(0,0,0,0.14)';
          ctx.fillRect(x + 2, y + cs - 4.5, cs - 4, 2.5);
          // 极浅斜向凿痕纹理
          ctx.strokeStyle = 'rgba(255,255,255,0.045)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(x + cs * 0.22, y + cs * 0.72);
          ctx.lineTo(x + cs * 0.45, y + cs * 0.48);
          ctx.moveTo(x + cs * 0.56, y + cs * 0.52);
          ctx.lineTo(x + cs * 0.78, y + cs * 0.3);
          ctx.stroke();

          ctx.strokeStyle = 'rgba(34, 38, 40, 0.65)';
          ctx.lineWidth = 1;
          ctx.strokeRect(x + 0.5, y + 0.5, cs - 1, cs - 1);
        } else {
          // 已开发白色阵地（挖掘期间呈现暗灰土层裂开退散露出白砖）
          const digDur = cell.digDuration && cell.digDuration > 0 ? cell.digDuration : 0.45;
          const digFrac = cell.digTimer && cell.digTimer > 0 ? Math.min(1, cell.digTimer / digDur) : 0;
          const pop = cell.unlockPop;

          ctx.save();
          if (pop > 0 && digFrac === 0) {
            const s = 1 + Math.sin(pop * Math.PI) * 0.11;
            ctx.translate(x + cs / 2, y + cs / 2);
            ctx.scale(s, s);
            ctx.translate(-(x + cs / 2), -(y + cs / 2));
          }
          ctx.fillStyle = map.palette.unlocked;
          ctx.fillRect(x, y, cs, cs);

          // 铲地瞬间：残留暗灰裂土逐渐退向边缘
          const earthRemaining = digFrac > 0 ? digFrac : pop > 0.45 ? (pop - 0.45) / 0.55 : 0;
          if (earthRemaining > 0.02) {
            ctx.fillStyle = map.palette.locked;
            ctx.globalAlpha = Math.min(0.88, earthRemaining * 0.92);
            const inset = (1 - earthRemaining) * cs * 0.42;
            ctx.fillRect(x + inset, y + inset, cs - inset * 2, cs - inset * 2);
            // 裂纹线
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.75)';
            ctx.lineWidth = 1.4;
            ctx.beginPath();
            ctx.moveTo(x + cs * 0.25, y + cs * 0.3);
            ctx.lineTo(x + cs * 0.52, y + cs * 0.52);
            ctx.lineTo(x + cs * 0.75, y + cs * 0.34);
            ctx.moveTo(x + cs * 0.52, y + cs * 0.52);
            ctx.lineTo(x + cs * 0.42, y + cs * 0.78);
            ctx.stroke();
            ctx.globalAlpha = 1;
          }

          ctx.strokeStyle = 'rgba(65, 62, 58, 0.42)';
          ctx.lineWidth = 1;
          ctx.strokeRect(x + 0.5, y + 0.5, cs - 1, cs - 1);
          ctx.restore();
        }

        // 拖拽时的合法目标高亮与合体/升级呼吸脉冲
        if (drag && cell.owner === 'bottom') {
          const isHover =
            drag.hover?.zone === 'board' && drag.hover.c === c && drag.hover.r === r;
          const p = previewDrop(state, 'bottom', drag.from, { zone: 'board', c, r });
          if (isHover && p.valid) {
            if (p.fuseRarity) {
              const isGold = p.fuseRarity === 'gold';
              ctx.fillStyle = isGold
                ? `rgba(245, 184, 46, ${(0.28 + pulse * 0.16).toFixed(2)})`
                : `rgba(156, 91, 232, ${(0.24 + pulse * 0.16).toFixed(2)})`;
              ctx.fillRect(x + 1, y + 1, cs - 2, cs - 2);
            } else if (p.action === 'merge') {
              ctx.fillStyle = `rgba(72, 187, 120, ${(0.24 + pulse * 0.15).toFixed(2)})`;
              ctx.fillRect(x + 1, y + 1, cs - 2, cs - 2);
            } else if (p.action === 'unlock') {
              ctx.fillStyle = `rgba(245, 200, 72, ${(0.28 + pulse * 0.14).toFixed(2)})`;
              ctx.fillRect(x + 1, y + 1, cs - 2, cs - 2);
            } else {
              ctx.fillStyle = 'rgba(245, 210, 90, 0.28)';
              ctx.fillRect(x + 1, y + 1, cs - 2, cs - 2);
            }
          } else if (p.valid) {
            if (p.fuseRarity === 'gold' || p.fuseRarity === 'purple') {
              const isGold = p.fuseRarity === 'gold';
              ctx.fillStyle = isGold
                ? `rgba(245, 184, 46, ${(0.08 + pulse * 0.09).toFixed(2)})`
                : `rgba(156, 91, 232, ${(0.08 + pulse * 0.09).toFixed(2)})`;
              ctx.fillRect(x + 2, y + 2, cs - 4, cs - 4);
              ctx.strokeStyle = isGold
                ? `rgba(230, 161, 23, ${(0.72 + pulse * 0.25).toFixed(2)})`
                : `rgba(147, 51, 234, ${(0.7 + pulse * 0.25).toFixed(2)})`;
              ctx.lineWidth = 2.3;
              ctx.strokeRect(x + 2, y + 2, cs - 4, cs - 4);
            } else if (p.action === 'merge' || p.action === 'unlock') {
              ctx.strokeStyle =
                p.action === 'unlock'
                  ? `rgba(245, 196, 66, ${(0.62 + pulse * 0.28).toFixed(2)})`
                  : `rgba(56, 161, 105, ${(0.68 + pulse * 0.26).toFixed(2)})`;
              ctx.lineWidth = 2.1;
              ctx.strokeRect(x + 2, y + 2, cs - 4, cs - 4);
              // 升级提示小上箭头
              if (p.action === 'merge') {
                ctx.fillStyle = `rgba(34, 155, 86, ${(0.55 + pulse * 0.35).toFixed(2)})`;
                const ax = x + cs * 0.2;
                const ay = y + cs * 0.22 - pulse * 1.5;
                ctx.beginPath();
                ctx.moveTo(ax, ay - 3.5);
                ctx.lineTo(ax - 3.5, ay + 2);
                ctx.lineTo(ax + 3.5, ay + 2);
                ctx.closePath();
                ctx.fill();
              }
            } else if (p.action === 'move' && !cell.occupant && drag.from.zone === 'bench') {
              ctx.strokeStyle = 'rgba(224, 184, 78, 0.65)';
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

    // 若悬停目标触发 2×1 名将合体，给整组 2×1 配对格绘制金色/紫色连桥发光预览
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
          ctx.strokeStyle = isGold ? '#f5b82e' : '#9c5be8';
          ctx.lineWidth = 2.8 + pulse * 1.2;
          ctx.shadowColor = isGold ? 'rgba(245, 184, 46, 0.78)' : 'rgba(156, 91, 232, 0.72)';
          ctx.shadowBlur = 10 + pulse * 6;
          ctx.beginPath();
          ctx.roundRect(bx, by, cs * 2 - 3, cs - 3, 5);
          ctx.stroke();
          ctx.restore();
        }
      }
    }

    // 出怪口旁路径方向小箭头（带轻柔流动感）
    this.drawRoadChevrons(ctx, map, L, state.time);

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

  private drawRoadChevrons(
    ctx: CanvasRenderingContext2D,
    map: MapDef,
    L: BoardLayout,
    time: number,
  ): void {
    const cs = L.cellSize;
    ctx.save();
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
      const offsets = [-cs * 0.14, cs * 0.12];
      for (let i = 0; i < offsets.length; i++) {
        const ox = offsets[i];
        const glow = 0.55 + 0.35 * Math.sin(time * 4.5 - i * 1.4);
        ctx.strokeStyle = `rgba(218, 128, 42, ${glow.toFixed(2)})`;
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
    ctx.fillStyle = '#735843';
    for (let i = -2; i <= 2; i++) {
      const sx = i * cs * 0.14;
      ctx.beginPath();
      ctx.moveTo(sx - cs * 0.05, 0);
      ctx.lineTo(sx, dir * cs * 0.22);
      ctx.lineTo(sx + cs * 0.05, 0);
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

    // 石墙顶缘微亮
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    ctx.fillRect(L.board.x + 2, midY - 2.5, L.board.w - 4, 1.5);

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

        // 仁德/三尖刀气加速增益微光
        if (occ.type === 'soldier' && state.sides[cell.owner].hasteTimer > 0) {
          this.drawHasteShimmer(ctx, x, y, cs, cs, state.time, c + r);
        }

        if (isSelected) {
          this.drawCornerBrackets(ctx, x, y, cs, cs, state.time);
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
          );
          drawLevelBadge(ctx, x, y, cs, occ.level, '#1e1c1a', occ.level >= MAX_SOLDIER_LEVEL);
        } else if (occ.type === 'heroChar') {
          drawHeroCharGlyph(ctx, x + cs / 2, y + cs / 2, cs, occ.char, true, state.time);
          drawLevelBadge(ctx, x, y, cs, occ.level, '#8d5d10', occ.level >= MAX_HERO_LEVEL);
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
      this.drawHeroUnit(ctx, state, h, drag, isSelected);
    }
  }

  /** 刘备/关平疾攻增益时的柔和翡翠金气流 */
  private drawHasteShimmer(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    time: number,
    seed: number,
  ): void {
    const p = (time * 1.9 + seed * 0.27) % 1;
    ctx.save();
    ctx.fillStyle = 'rgba(52, 211, 153, 0.08)';
    ctx.fillRect(x + 2, y + 2, w - 4, h - 4);
    ctx.strokeStyle = `rgba(16, 185, 129, ${(0.55 * Math.sin(p * Math.PI)).toFixed(2)})`;
    ctx.lineWidth = 1.4;
    const cy = y + h * (0.8 - p * 0.62);
    const cx = x + w * 0.2;
    ctx.beginPath();
    ctx.moveTo(cx - 3, cy + 2.5);
    ctx.lineTo(cx, cy - 2);
    ctx.lineTo(cx + 3, cy + 2.5);
    ctx.stroke();
    ctx.restore();
  }

  /** 若格子正处于铲地状态且没有对应 shovelDig 特效，直接补绘铲地动画 */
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
        } else if (cell.unlockPop > 0.05) {
          progress = 1 - cell.unlockPop;
        }
        if (progress >= 0) {
          const sp = cellToScreen(L, c + 0.5, r + 0.5);
          drawShovelDigging(ctx, sp.x, sp.y, cs, progress);
        }
      }
    }
  }

  private drawHeroUnit(
    ctx: CanvasRenderingContext2D,
    state: GameState,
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
    const charge = Math.max(0, Math.min(1, h.skillCharge));
    const ultReady = charge >= 0.85;
    const readyPulse = ultReady ? 0.5 + 0.5 * Math.sin(state.time * 10) : 0;

    const draggingLeft =
      drag?.from.zone === 'board' && drag.from.c === h.c && drag.from.r === h.r;
    const draggingRight =
      drag?.from.zone === 'board' && drag.from.c === h.c + 1 && drag.from.r === h.r;

    ctx.save();
    ctx.fillStyle = pal.bg;
    ctx.shadowColor = pal.glow;
    ctx.shadowBlur = h.skillFlash > 0 ? 18 : ultReady ? 12 + readyPulse * 6 : 8;
    ctx.beginPath();
    ctx.roundRect(x, y, w, hPx, 4.5);
    ctx.fill();
    ctx.shadowBlur = 0;

    // 柔和斜向流光扫过牌面（大招即将就绪时加速并增亮）
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(x + 1, y + 1, w - 2, hPx - 2, 4);
    ctx.clip();

    if (state.sides[h.side].hasteTimer > 0) {
      this.drawHasteShimmer(ctx, x, y, w, hPx, state.time, h.id);
    }

    const shimmerSpeed = ultReady ? 0.85 : 0.38;
    const shimmerPhase = ((state.time * shimmerSpeed + (h.id % 5) * 0.23) % 1.45) - 0.22;
    if (shimmerPhase >= -0.2 && shimmerPhase <= 1.2) {
      const sx = x + shimmerPhase * w;
      const shimmerGrad = ctx.createLinearGradient(sx - cs * 0.45, y, sx + cs * 0.45, y + hPx);
      const shimmerCol = h.rarity === 'gold' ? '255, 232, 148' : '226, 198, 255';
      const peakA = ultReady ? 0.44 : 0.24;
      shimmerGrad.addColorStop(0, `rgba(${shimmerCol}, 0)`);
      shimmerGrad.addColorStop(0.5, `rgba(${shimmerCol}, ${peakA})`);
      shimmerGrad.addColorStop(1, `rgba(${shimmerCol}, 0)`);
      ctx.fillStyle = shimmerGrad;
      ctx.fillRect(x, y, w, hPx);
    }
    ctx.restore();

    // 外框（含大招就绪脉动高光）
    ctx.strokeStyle = pal.outer;
    ctx.lineWidth = h.rarity === 'gold' ? 3 : 2.6;
    ctx.beginPath();
    ctx.roundRect(x, y, w, hPx, 4.5);
    ctx.stroke();

    if (ultReady) {
      ctx.strokeStyle =
        h.rarity === 'gold'
          ? `rgba(255, 241, 168, ${(0.45 + readyPulse * 0.45).toFixed(2)})`
          : `rgba(233, 213, 255, ${(0.45 + readyPulse * 0.45).toFixed(2)})`;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.roundRect(x + 1.5, y + 1.5, w - 3, hPx - 3, 3.5);
      ctx.stroke();
    }

    // 顶部极细技能蓄力微条（不抢戏、清晰预告武将技进度）
    const topBarW = w - 10;
    ctx.fillStyle = 'rgba(0,0,0,0.06)';
    ctx.fillRect(x + 5, y + 2.5, topBarW, 1.8);
    ctx.fillStyle = ultReady
      ? h.rarity === 'gold'
        ? '#f59e0b'
        : '#a855f7'
      : h.rarity === 'gold'
        ? 'rgba(230, 161, 23, 0.55)'
        : 'rgba(139, 70, 224, 0.55)';
    ctx.fillRect(x + 5, y + 2.5, topBarW * charge, 1.8);

    // 底部精美经验条（满级显示金/紫满格亮条）
    const nextXp = heroNextXp(h.level);
    const xpRatio = nextXp === null ? 1 : Math.max(0, Math.min(1, h.xp / nextXp));
    const barX = x + 4.5;
    const barY = y + hPx - 5;
    const barW = w - 9;
    const barH = 3.2;
    ctx.fillStyle = 'rgba(24, 20, 16, 0.14)';
    ctx.beginPath();
    ctx.roundRect(barX, barY, barW, barH, 1.6);
    ctx.fill();

    if (xpRatio > 0.01) {
      const xpGrad = ctx.createLinearGradient(barX, barY, barX + barW, barY);
      if (h.rarity === 'gold') {
        xpGrad.addColorStop(0, '#d97706');
        xpGrad.addColorStop(1, '#fcd34d');
      } else {
        xpGrad.addColorStop(0, '#7c3aed');
        xpGrad.addColorStop(1, '#d8b4fe');
      }
      ctx.fillStyle = xpGrad;
      ctx.beginPath();
      ctx.roundRect(barX, barY, Math.max(3, barW * xpRatio), barH, 1.6);
      ctx.fill();
    }

    // 武将名双字（攻击/技能释放时微弹）
    const scale = 1 + h.morph * 0.085 + h.skillFlash * 0.095;
    ctx.font = `bold ${Math.round(cs * 0.65)}px ${CALLIGRAPHY}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = pal.text;

    ctx.save();
    ctx.translate(x + cs * 0.5 - 1.5, y + hPx * 0.5 + 0.5);
    ctx.scale(scale, scale);
    if (draggingLeft) ctx.globalAlpha = 0.25;
    ctx.fillText(h.leftChar, 0, 0);
    ctx.restore();

    ctx.save();
    ctx.translate(x + cs * 1.5 - 1.5, y + hPx * 0.5 + 0.5);
    ctx.scale(scale, scale);
    if (draggingRight) ctx.globalAlpha = 0.25;
    ctx.fillText(h.rightChar, 0, 0);
    ctx.restore();

    // 专属兵器与招式叠加层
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

    drawLevelBadge(
      ctx,
      x + cs - 1.5,
      y - 1.5,
      cs,
      h.level,
      pal.text,
      h.level >= MAX_HERO_LEVEL,
    );

    if (isSelected) {
      this.drawCornerBrackets(ctx, L.board.x + h.c * cs, L.board.y + h.r * cs, cs * 2, cs, state.time);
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
      const runningBob = s.adouArrived ? 0 : Math.abs(Math.sin(state.time * 16)) * 4.2;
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
      const sp = cellToScreen(L, p.x, p.y);
      const stunned = e.stunTimer > 0;
      const bob = stunned ? 0 : Math.abs(Math.sin(e.wobblePhase)) * (e.isBoss ? 3.2 : 2.5);
      const strideTilt = stunned ? 0 : Math.sin(e.wobblePhase) * (e.isBoss ? 0.055 : 0.09);

      // 受击后退回弹位移
      const recoilMag = e.recoil;
      const rx = Math.cos(e.hitAngle) * recoilMag * cs * 0.14;
      const ry = Math.sin(e.hitAngle) * recoilMag * cs * 0.14;
      const stunJitter = stunned ? Math.sin(state.time * 42 + e.id) * 1.8 : 0;

      ctx.save();
      ctx.translate(sp.x + rx + stunJitter, sp.y + ry);

      // 脚底淡墨接触影（Boss 依特性呈现独特威压影）
      let shadowFill = 'rgba(26, 22, 18, 0.17)';
      if (e.isBoss) {
        shadowFill =
          e.bossTrait === 'tanky'
            ? 'rgba(110, 62, 18, 0.28)'
            : e.bossTrait === 'brisk'
              ? 'rgba(180, 83, 9, 0.28)'
              : e.bossTrait === 'mystic'
                ? 'rgba(109, 40, 217, 0.26)'
                : 'rgba(140, 22, 18, 0.28)';
      } else if (e.isElite) {
        shadowFill = 'rgba(42, 24, 18, 0.24)';
      }
      ctx.fillStyle = shadowFill;
      ctx.beginPath();
      ctx.ellipse(
        0,
        cs * (e.isBoss ? 0.32 : 0.26),
        cs * (e.isBoss ? 0.36 : 0.24),
        cs * (e.isBoss ? 0.11 : 0.075),
        0,
        0,
        Math.PI * 2,
      );
      ctx.fill();

      // 主体上下步伐与微倾
      ctx.save();
      ctx.translate(0, -bob);
      ctx.rotate(strideTilt);
      if (e.hitFlash > 0.35) {
        ctx.scale(1.12, 0.9);
      }

      const fontSize = Math.round(
        cs * (e.isBoss ? 0.7 : e.isElite ? 0.66 : 0.61),
      );
      ctx.font = `bold ${fontSize}px ${CALLIGRAPHY}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      if (e.isBoss) {
        ctx.lineWidth = 4.2;
        ctx.strokeStyle = e.hitFlash > 0.2 ? '#fff' : '#2a0806';
        ctx.fillStyle = e.hitFlash > 0.2 ? '#ffdf8e' : e.slowTimer > 0 ? '#7c3aed' : '#d62828';
        ctx.strokeText(e.char, 0, 2);
        ctx.fillText(e.char, 0, 2);
      } else {
        ctx.lineWidth = e.isElite ? 3.2 : 2.4;
        ctx.strokeStyle = e.isElite ? 'rgba(180, 56, 36, 0.82)' : 'rgba(255,255,255,0.72)';
        ctx.strokeText(e.char, 0, 2);
        ctx.fillStyle =
          e.hitFlash > 0.2
            ? '#ffffff'
            : e.slowTimer > 0
              ? '#1d5fb0'
              : e.burnTimer > 0
                ? '#7c2d12'
                : '#181614';
        ctx.fillText(e.char, 0, 2);
      }
      ctx.restore();

      // 冰霜减速微粒（冰晶漂浮）
      if (e.slowTimer > 0) {
        ctx.save();
        ctx.fillStyle = 'rgba(147, 197, 253, 0.9)';
        ctx.strokeStyle = '#1e40af';
        ctx.lineWidth = 0.8;
        for (let i = 0; i < 3; i++) {
          const a = state.time * 3.4 + (i * Math.PI * 2) / 3 + e.id;
          const fx = Math.cos(a) * cs * 0.28;
          const fy = -bob + Math.sin(a) * cs * 0.16;
          ctx.beginPath();
          ctx.moveTo(fx, fy - 2.6);
          ctx.lineTo(fx + 2.2, fy);
          ctx.lineTo(fx, fy + 2.6);
          ctx.lineTo(fx - 2.2, fy);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }
        ctx.restore();
      }

      // 灼烧火星余烬（向上飘升）
      if (e.burnTimer > 0) {
        ctx.save();
        for (let i = 0; i < 3; i++) {
          const lp = (state.time * 2.8 + i * 0.33 + e.id * 0.17) % 1;
          const ex = Math.sin(lp * 7 + i * 2) * cs * 0.18;
          const ey = cs * 0.12 - lp * cs * 0.48;
          ctx.globalAlpha = Math.sin(lp * Math.PI);
          ctx.fillStyle = i % 2 === 0 ? '#fb923c' : '#fde047';
          ctx.beginPath();
          ctx.arc(ex, ey, Math.max(1.4, (1 - lp * 0.5) * 2.8), 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // 眩晕旋转金星
      if (stunned) {
        ctx.save();
        const starY = -cs * (e.isBoss ? 0.58 : 0.48);
        for (let i = 0; i < 3; i++) {
          const a = state.time * 6.5 + (i * Math.PI * 2) / 3;
          const sx = Math.cos(a) * cs * 0.24;
          const sy = starY + Math.sin(a) * cs * 0.06;
          ctx.fillStyle = '#facc15';
          ctx.strokeStyle = '#78350f';
          ctx.lineWidth = 0.9;
          ctx.beginPath();
          ctx.arc(sx, sy, 2.3, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
        ctx.restore();
      }

      // 细红血条（普通小兵不显示冗余数字，Boss 显示血量）
      const bw = cs * (e.isBoss ? 0.98 : e.isElite ? 0.74 : 0.66);
      const bh = e.isBoss ? 5.4 : 3.5;
      const by = -bob - cs * (e.isBoss ? 0.5 : 0.4);
      ctx.fillStyle = 'rgba(20, 16, 14, 0.76)';
      ctx.beginPath();
      ctx.roundRect(-bw / 2, by, bw, bh, 1.5);
      ctx.fill();
      ctx.fillStyle = e.burnTimer > 0 ? '#ff7b00' : e.slowTimer > 0 ? '#3b82f6' : '#e03526';
      ctx.beginPath();
      ctx.roundRect(
        -bw / 2 + 0.5,
        by + 0.5,
        Math.max(0, (bw - 1) * (e.hp / e.maxHp)),
        bh - 1,
        1,
      );
      ctx.fill();

      if (e.isBoss) {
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
        // 运动淡迹
        ctx.strokeStyle =
          pr.kind === 'fireArrow' ? 'rgba(251, 146, 60, 0.45)' : 'rgba(30, 28, 26, 0.18)';
        ctx.lineWidth = pr.kind === 'fireArrow' ? 3.5 : 1.8;
        ctx.beginPath();
        ctx.moveTo(-cs * 0.5, 0);
        ctx.lineTo(-cs * 0.2, 0);
        ctx.stroke();

        // 箭杆
        ctx.strokeStyle = pr.color;
        ctx.lineWidth = pr.kind === 'fireArrow' ? 2.8 : 2;
        ctx.beginPath();
        ctx.moveTo(-cs * 0.26, 0);
        ctx.lineTo(cs * 0.24, 0);
        ctx.stroke();

        // 锋利箭头
        ctx.fillStyle = pr.kind === 'fireArrow' ? '#fb923c' : pr.color;
        ctx.beginPath();
        ctx.moveTo(cs * 0.31, 0);
        ctx.lineTo(cs * 0.18, -3.2);
        ctx.lineTo(cs * 0.21, 0);
        ctx.lineTo(cs * 0.18, 3.2);
        ctx.closePath();
        ctx.fill();

        // 双排尾羽
        ctx.strokeStyle = pr.kind === 'fireArrow' ? '#fef08a' : '#4a433b';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(-cs * 0.24, 0);
        ctx.lineTo(-cs * 0.33, -3.5);
        ctx.moveTo(-cs * 0.24, 0);
        ctx.lineTo(-cs * 0.33, 3.5);
        ctx.stroke();

        if (pr.kind === 'fireArrow') {
          ctx.fillStyle = '#ff6b00';
          ctx.beginPath();
          ctx.arc(cs * 0.22, 0, 3.8, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#fef08a';
          ctx.beginPath();
          ctx.arc(cs * 0.24, 0, 1.8, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (pr.kind === 'spear') {
        // 穿刺风痕
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(-cs * 0.42, 0);
        ctx.lineTo(cs * 0.12, 0);
        ctx.stroke();

        ctx.strokeStyle = pr.color;
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(-cs * 0.32, 0);
        ctx.lineTo(cs * 0.32, 0);
        ctx.stroke();

        // 银色菱形枪头
        ctx.fillStyle = '#f1f5f9';
        ctx.strokeStyle = pr.color;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(cs * 0.42, 0);
        ctx.lineTo(cs * 0.26, -3.5);
        ctx.lineTo(cs * 0.23, 0);
        ctx.lineTo(cs * 0.26, 3.5);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // 红缨流苏
        ctx.fillStyle = '#e63946';
        ctx.beginPath();
        ctx.arc(cs * 0.2, 0, 2.8, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // 月牙刀气弹道
        ctx.strokeStyle = pr.color;
        ctx.lineWidth = 4.2;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(-4, 0, cs * 0.26, -Math.PI * 0.48, Math.PI * 0.48);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(255,255,255,0.82)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(-2, 0, cs * 0.23, -Math.PI * 0.36, Math.PI * 0.36);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  private drawEffects(ctx: CanvasRenderingContext2D, state: GameState): void {
    const L = this.layout;
    const cs = L.cellSize;

    for (const fx of state.effects) {
      const t = 1 - fx.life / Math.max(0.001, fx.maxLife);
      const alpha = Math.max(0, fx.life / Math.max(0.001, fx.maxLife));
      const sp = cellToScreen(L, fx.x, fx.y);
      ctx.save();
      ctx.globalAlpha = alpha;

      if (fx.kind === 'cavalrySweep') {
        // 骑：360° 柔和白色圆弧横扫 + 外圈尘环 + 多向带红缨长枪突刺
        const r = (fx.radius || 1.85) * cs;
        const curR = r * (0.68 + t * 0.32);

        const grad = ctx.createRadialGradient(sp.x, sp.y, curR * 0.2, sp.x, sp.y, curR);
        grad.addColorStop(0, 'rgba(255, 255, 255, 0.08)');
        grad.addColorStop(0.7, 'rgba(255, 255, 255, 0.34)');
        grad.addColorStop(1, 'rgba(255, 255, 255, 0.56)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, curR, 0, Math.PI * 2);
        ctx.fill();

        // 亮白外扫边
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
        ctx.lineWidth = 3.5 * alpha;
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, curR, 0, Math.PI * 2);
        ctx.stroke();

        // 外缘淡墨尘烟点
        ctx.fillStyle = 'rgba(130, 120, 108, 0.45)';
        for (let i = 0; i < 10; i++) {
          const da = (Math.PI * 2 * i) / 10 + t * 0.8;
          ctx.beginPath();
          ctx.arc(
            sp.x + Math.cos(da) * curR * 0.98,
            sp.y + Math.sin(da) * curR * 0.98,
            2.4 * alpha,
            0,
            Math.PI * 2,
          );
          ctx.fill();
        }

        // 8 向放射长枪突刺
        const baseAng = fx.angle || 0;
        for (let i = 0; i < 8; i++) {
          const a = (Math.PI * 2 * i) / 8 + baseAng + t * 0.35;
          const ca = Math.cos(a);
          const sa = Math.sin(a);
          const inner = cs * 0.3;
          const outer = curR * (i % 2 === 0 ? 0.92 : 0.78);
          ctx.strokeStyle = '#1e1c1a';
          ctx.lineWidth = 2.1;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(sp.x + ca * inner, sp.y + sa * inner);
          ctx.lineTo(sp.x + ca * outer, sp.y + sa * outer);
          ctx.stroke();

          ctx.fillStyle = '#c83e2b';
          ctx.beginPath();
          ctx.arc(
            sp.x + ca * (outer - cs * 0.11),
            sp.y + sa * (outer - cs * 0.11),
            2.2,
            0,
            Math.PI * 2,
          );
          ctx.fill();
        }
      } else if (fx.kind === 'slashArc') {
        // 书法收锋月牙刀弧（中厚两端尖）
        ctx.translate(sp.x, sp.y);
        ctx.rotate((fx.angle || 0) + (t - 0.5) * 0.35);
        const rad = (fx.radius || 0.7) * cs * (0.64 + t * 0.18);
        const thick = Math.max(3, (fx.radius || 0.8) * 6.5 * alpha);
        ctx.fillStyle = fx.color;
        ctx.beginPath();
        ctx.arc(-cs * 0.1, 0, rad + thick * 0.5, -Math.PI * 0.54, Math.PI * 0.54);
        ctx.arc(-cs * 0.1 - thick * 0.4, 0, Math.max(2, rad - thick * 0.45), Math.PI * 0.54, -Math.PI * 0.54, true);
        ctx.closePath();
        ctx.fill();

        // 刀光内缘高光
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
        ctx.lineWidth = Math.max(1.2, thick * 0.25);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(-cs * 0.08, 0, rad + thick * 0.12, -Math.PI * 0.4, Math.PI * 0.4);
        ctx.stroke();
      } else if (fx.kind === 'spearLunge') {
        // 穿刺银枪锋芒
        ctx.translate(sp.x, sp.y);
        ctx.rotate(fx.angle || 0);
        const len = (fx.radius || 1.2) * cs * (0.6 + t * 0.55);
        ctx.strokeStyle = fx.color;
        ctx.lineWidth = 3.2 * alpha;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-len * 0.25, 0);
        ctx.lineTo(len * 0.85, 0);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
        ctx.lineWidth = 1.4 * alpha;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(len * 0.92, 0);
        ctx.stroke();
        ctx.fillStyle = '#dc2626';
        ctx.beginPath();
        ctx.arc(len * 0.65, 0, 3 * alpha, 0, Math.PI * 2);
        ctx.fill();
      } else if (fx.kind === 'flameRain') {
        // 黄忠/黄盖 烈焰箭雨：自武将位置抛射斜落至目标敌军 (x2, y2) 并爆开烈焰火星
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
          ctx.lineWidth = 3;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(curX - Math.cos(trailAng) * cs * 0.45, curY - Math.sin(trailAng) * cs * 0.45);
          ctx.lineTo(curX, curY);
          ctx.stroke();
          ctx.fillStyle = '#fef08a';
          ctx.beginPath();
          ctx.arc(curX, curY, 3.2, 0, Math.PI * 2);
          ctx.fill();
        }
        if (t > 0.32) {
          const bt = (t - 0.32) / 0.68;
          const burstR = (fx.radius || 0.75) * cs * (0.24 + bt * 0.76);
          ctx.fillStyle = `rgba(251, 146, 60, ${(0.44 * (1 - bt)).toFixed(2)})`;
          ctx.beginPath();
          ctx.arc(tp.x, tp.y, burstR, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#ea580c';
          ctx.lineWidth = 2.6 * (1 - bt);
          ctx.beginPath();
          ctx.arc(tp.x, tp.y, burstR, 0, Math.PI * 2);
          ctx.stroke();
          // 飞溅火星
          ctx.fillStyle = '#fde047';
          for (let i = 0; i < 6; i++) {
            const a = (Math.PI * 2 * i) / 6 + fx.id * 0.5;
            ctx.beginPath();
            ctx.arc(
              tp.x + Math.cos(a) * burstR * 1.05,
              tp.y + Math.sin(a) * burstR * 0.85 - bt * 8,
              2.2 * (1 - bt * 0.6),
              0,
              Math.PI * 2,
            );
            ctx.fill();
          }
        }
      } else if (fx.kind === 'sonicWave') {
        // 张飞 当阳爆喝：多层水墨金环声波冲击
        const maxR = (fx.radius || 2.1) * cs;
        for (let ring = 0; ring < 3; ring++) {
          const rt = Math.max(0, Math.min(1, t * 1.25 - ring * 0.16));
          if (rt <= 0 || rt >= 1) continue;
          const rad = maxR * (0.18 + rt * 0.82);
          ctx.strokeStyle = ring === 1 ? '#1e1c1a' : fx.color;
          ctx.globalAlpha = alpha * (1 - rt * 0.55);
          ctx.lineWidth = (ring === 0 ? 4.5 : 2.6) * (1 - rt * 0.5);
          ctx.beginPath();
          ctx.arc(sp.x, sp.y, rad, 0, Math.PI * 2);
          ctx.stroke();
        }
      } else if (fx.kind === 'hitSpark') {
        // 凌厉十字星芒命中火花
        ctx.translate(sp.x, sp.y);
        ctx.rotate((fx.angle || 0) + t * 0.4);
        const r = (fx.radius || 0.36) * cs * (0.45 + t * 0.75);
        ctx.strokeStyle = fx.color || '#fffbeb';
        ctx.lineWidth = 2.4 * alpha;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-r, 0);
        ctx.lineTo(r, 0);
        ctx.moveTo(0, -r);
        ctx.lineTo(0, r);
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(0, 0, Math.max(1.5, 3.6 * alpha), 0, Math.PI * 2);
        ctx.fill();
      } else if (fx.kind === 'shovelDig') {
        ctx.globalAlpha = 1;
        drawShovelDigging(ctx, sp.x, sp.y, cs, t);
      } else if (fx.kind === 'heartBreak') {
        ctx.globalAlpha = 1;
        const hy = sp.y - cs * 0.18;
        drawBrokenHeart(ctx, sp.x, hy, cs * 0.24, t);
        // 细小碎心血珠溅射
        ctx.fillStyle = `rgba(224, 53, 38, ${(1 - t).toFixed(2)})`;
        for (let i = 0; i < 5; i++) {
          const a = -Math.PI * 0.85 + (i * Math.PI * 0.7) / 4;
          const d = cs * (0.14 + t * 0.42);
          ctx.beginPath();
          ctx.arc(
            sp.x + Math.cos(a) * d,
            hy + Math.sin(a) * d + t * t * cs * 0.25,
            Math.max(1.2, 2.4 * (1 - t * 0.6)),
            0,
            Math.PI * 2,
          );
          ctx.fill();
        }
      } else if (fx.kind === 'ring' || fx.kind === 'aura') {
        const rad = (fx.radius || 1.5) * cs * (0.25 + t * 0.75);
        ctx.strokeStyle = fx.color;
        ctx.lineWidth = (fx.kind === 'aura' ? 5 : 4) * alpha;
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, rad, 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = alpha * 0.22;
        ctx.fillStyle = fx.color;
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, rad, 0, Math.PI * 2);
        ctx.fill();
      } else if (fx.kind === 'lightning' || fx.kind === 'dashLine') {
        const sp2 = cellToScreen(L, fx.x2 ?? fx.x, fx.y2 ?? fx.y);
        if (fx.kind === 'lightning') {
          // 多段折线闪电（外光晕 + 白炽核心）
          const segs = 5;
          const pts: { x: number; y: number }[] = [{ x: sp.x, y: sp.y }];
          for (let i = 1; i < segs; i++) {
            const f = i / segs;
            const jitter = Math.sin(fx.id * 11 + i * 4.7 + t * 24) * 11;
            const dx = sp2.x - sp.x;
            const dy = sp2.y - sp.y;
            const len = Math.max(1, Math.hypot(dx, dy));
            const nx = -dy / len;
            const ny = dx / len;
            pts.push({
              x: sp.x + dx * f + nx * jitter,
              y: sp.y + dy * f + ny * jitter,
            });
          }
          pts.push({ x: sp2.x, y: sp2.y });

          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          ctx.strokeStyle = fx.color;
          ctx.lineWidth = 4.6 * alpha;
          ctx.beginPath();
          pts.forEach((pt, idx) => (idx === 0 ? ctx.moveTo(pt.x, pt.y) : ctx.lineTo(pt.x, pt.y)));
          ctx.stroke();

          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 1.8 * alpha;
          ctx.stroke();
        } else {
          // 赵云七进七出银白突刺残线 + 终点星闪
          const grad = ctx.createLinearGradient(sp.x, sp.y, sp2.x, sp2.y);
          grad.addColorStop(0, 'rgba(224, 242, 254, 0.12)');
          grad.addColorStop(0.65, fx.color);
          grad.addColorStop(1, '#ffffff');
          ctx.strokeStyle = grad;
          ctx.lineWidth = 5.2 * alpha;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(sp.x, sp.y);
          ctx.lineTo(sp2.x, sp2.y);
          ctx.stroke();

          // 终点交叉枪芒
          const sr = cs * 0.24 * alpha;
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 2 * alpha;
          ctx.beginPath();
          ctx.moveTo(sp2.x - sr, sp2.y - sr);
          ctx.lineTo(sp2.x + sr, sp2.y + sr);
          ctx.moveTo(sp2.x + sr, sp2.y - sr);
          ctx.lineTo(sp2.x - sr, sp2.y + sr);
          ctx.stroke();
        }
      } else if (fx.kind === 'inkSplatter') {
        // 小兵死亡水墨飞溅（多尺寸墨滴 + 受击方向偏斜甩墨）
        ctx.fillStyle = fx.color;
        ctx.strokeStyle = fx.color;
        const drops = 9;
        const biasX = fx.angle !== undefined ? Math.cos(fx.angle) * cs * 0.16 * t : 0;
        const biasY = fx.angle !== undefined ? Math.sin(fx.angle) * cs * 0.16 * t : 0;
        for (let i = 0; i < drops; i++) {
          const a = (Math.PI * 2 * i) / drops + ((fx.id * 13 + i * 7) % 10) * 0.08;
          const speed = 0.65 + ((i * 3) % 4) * 0.22;
          const dist = (fx.radius || 0.55) * cs * (0.16 + t * 0.95 * speed);
          const dotR = Math.max(1.1, (4.5 - (i % 3) * 1.1) * (1 - t * 0.6));
          const px = sp.x + biasX + Math.cos(a) * dist;
          const py = sp.y + biasY + Math.sin(a) * dist;
          ctx.beginPath();
          ctx.arc(px, py, dotR, 0, Math.PI * 2);
          ctx.fill();

          if (i % 2 === 0 && t < 0.6) {
            ctx.lineWidth = Math.max(1, dotR * 0.6);
            ctx.beginPath();
            ctx.moveTo(sp.x + Math.cos(a) * dist * 0.45, sp.y + Math.sin(a) * dist * 0.45);
            ctx.lineTo(px, py);
            ctx.stroke();
          }
        }
      } else if (fx.kind === 'dust' || fx.kind === 'mergeBurst') {
        const count = fx.kind === 'mergeBurst' ? 10 : 6;
        if (fx.kind === 'mergeBurst') {
          ctx.strokeStyle = fx.color;
          ctx.lineWidth = 3 * alpha;
          ctx.beginPath();
          ctx.arc(sp.x, sp.y, (fx.radius || 0.9) * cs * (0.25 + t * 0.78), 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.fillStyle = fx.color;
        for (let i = 0; i < count; i++) {
          const a = (Math.PI * 2 * i) / count + fx.id * 0.4;
          const dist = (fx.radius || 0.7) * cs * (0.15 + t * 0.9);
          const pr = Math.max(1.2, (fx.kind === 'mergeBurst' ? 4.8 : 4.2) - t * 3.1);
          ctx.beginPath();
          ctx.arc(sp.x + Math.cos(a) * dist, sp.y + Math.sin(a) * dist, pr, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      ctx.restore();
    }
  }

  /**
   * 原版半透明白色攻击范围圈 + 射程内道路格精确高亮
   * （例如凸出格放「刀」立即看清覆盖 5 格路线，放「关平」看清覆盖 9+ 格）
   */
  private drawRangeIndicator(
    ctx: CanvasRenderingContext2D,
    state: GameState,
    drag: DragVisualState | null,
    selected: SelectedBoardUnit | null,
    layer: 'under' | 'outline',
  ): void {
    const L = this.layout;
    const cs = L.cellSize;
    let centerCellX: number | null = null;
    let centerCellY: number | null = null;
    let radiusCells = 0;
    let ownerSide: Side = 'bottom';

    if (drag && drag.hover?.zone === 'board') {
      const p = previewDrop(state, 'bottom', drag.from, drag.hover);
      if (p.valid) {
        ownerSide = 'bottom';
        if (drag.item.type === 'soldier') {
          centerCellX = drag.hover.c + 0.5;
          centerCellY = drag.hover.r + 0.5;
          radiusCells = SOLDIER_STATS[drag.item.kind].range;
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
            centerCellX = partner ? partner.minC + 1 : drag.hover.c + 0.5;
            centerCellY = drag.hover.r + 0.5;
            radiusCells = recipe.range;
          }
        }
      }
    } else if (!drag && selected) {
      const cell = getCell(state, selected.c, selected.r);
      const occ = cell?.occupant;
      if (cell) ownerSide = cell.owner;
      if (occ?.type === 'soldier') {
        centerCellX = selected.c + 0.5;
        centerCellY = selected.r + 0.5;
        radiusCells = SOLDIER_STATS[occ.kind].range;
      } else if (occ?.type === 'heroRef') {
        const h = state.heroes.get(occ.heroId);
        const recipe = h ? getHeroRecipe(h.name) : undefined;
        if (h && recipe) {
          ownerSide = h.side;
          centerCellX = h.c + 1;
          centerCellY = h.r + 0.5;
          radiusCells = recipe.range;
        }
      }
    }

    if (centerCellX === null || centerCellY === null || radiusCells <= 0) return;

    const cx = L.board.x + centerCellX * cs;
    const cy = L.board.y + centerCellY * cs;
    const rPx = radiusCells * cs;

    ctx.save();
    if (layer === 'under') {
      // 1. 精确高亮覆盖到的敌军行军道路格（置于敌军与单位之下保持清晰可读）
      const r2 = (radiusCells + 0.001) * (radiusCells + 0.001);
      for (let r = 0; r < BOARD_ROWS; r++) {
        for (let c = 0; c < BOARD_COLS; c++) {
          const cell = state.cells[r][c];
          if (cell.kind !== 'road' || cell.owner !== ownerSide) continue;
          const dx = c + 0.5 - centerCellX;
          const dy = r + 0.5 - centerCellY;
          if (dx * dx + dy * dy <= r2) {
            const rx = L.board.x + c * cs;
            const ry = L.board.y + r * cs;
            ctx.fillStyle = 'rgba(255, 249, 226, 0.46)';
            ctx.fillRect(rx + 1.5, ry + 1.5, cs - 3, cs - 3);
            ctx.strokeStyle = 'rgba(214, 146, 38, 0.65)';
            ctx.lineWidth = 1.6;
            ctx.strokeRect(rx + 2, ry + 2, cs - 4, cs - 4);
          }
        }
      }

      // 2. 半透明白色圆域填充
      ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
      ctx.beginPath();
      ctx.arc(cx, cy, rPx, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // 3. 顶层清晰墨色范围圈边线（不被 2×1 武将牌遮断）
      ctx.strokeStyle = 'rgba(30, 28, 26, 0.72)';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(cx, cy, rPx, 0, Math.PI * 2);
      ctx.stroke();

      ctx.setLineDash([4, 5]);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.arc(cx, cy, Math.max(4, rPx - 3), 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.restore();
  }

  /** 原版拖拽引导线（流动白边黑虚线）+ 起点圆环 + 目标四角框 */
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
    ctx.lineWidth = 4.2;
    ctx.beginPath();
    ctx.arc(origin.x, origin.y, cs * 0.31, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = '#1e1c1a';
    ctx.lineWidth = 2.1;
    ctx.stroke();

    // 粗虚线连线（白底黑线，蚂蚁线轻柔流动）
    ctx.lineCap = 'round';
    ctx.setLineDash([7, 6]);
    ctx.lineDashOffset = -state.time * 26;
    ctx.strokeStyle = 'rgba(255,255,255,0.92)';
    ctx.lineWidth = 4.6;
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
            state.time,
          );
        } else {
          const r = L.benchSlots[drag.hover.index];
          this.drawCornerBrackets(ctx, r.x, r.y, r.w, r.h, state.time);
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
    time = 0,
  ): void {
    const squeeze = Math.sin(time * 8) * 1.1;
    const bx = x + squeeze;
    const by = y + squeeze;
    const bw = w - squeeze * 2;
    const bh = h - squeeze * 2;
    const len = Math.max(7, Math.min(bw, bh) * 0.25);

    ctx.save();
    ctx.lineCap = 'square';
    const trace = () => {
      ctx.beginPath();
      // 左上
      ctx.moveTo(bx + 1, by + len);
      ctx.lineTo(bx + 1, by + 1);
      ctx.lineTo(bx + len, by + 1);
      // 右上
      ctx.moveTo(bx + bw - len, by + 1);
      ctx.lineTo(bx + bw - 1, by + 1);
      ctx.lineTo(bx + bw - 1, by + len);
      // 左下
      ctx.moveTo(bx + 1, by + bh - len);
      ctx.lineTo(bx + 1, by + bh - 1);
      ctx.lineTo(bx + len, by + bh - 1);
      // 右下
      ctx.moveTo(bx + bw - len, by + bh - 1);
      ctx.lineTo(bx + bw - 1, by + bh - 1);
      ctx.lineTo(bx + bw - 1, by + bh - len);
    };
    // 白外晕确保在深灰暗格上也清晰锐利
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.lineWidth = 4.6;
    trace();
    ctx.stroke();
    ctx.strokeStyle = '#1e1c1a';
    ctx.lineWidth = 2.6;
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
      const alpha = Math.min(1, (ft.life / Math.max(0.001, ft.maxLife)) * 1.45);
      ctx.save();
      ctx.globalAlpha = alpha;

      // 弹跳 +1 包子掉落动效 vs 伤害文字弹入
      let bounceY = 0;
      let popScale = 1;
      if (ft.isBun) {
        const hop = Math.abs(Math.sin(Math.min(1, t * 2.2) * Math.PI)) * (1 - t * 0.55);
        bounceY = -hop * cs * 0.34;
        popScale = t < 0.18 ? 0.65 + (t / 0.18) * 0.5 : 1.15 - Math.min(0.15, (t - 0.18) * 0.4);
      } else if (t < 0.15) {
        popScale = 0.72 + (t / 0.15) * 0.38;
      }

      ctx.translate(sp.x, sp.y + bounceY);
      ctx.scale(popScale, popScale);

      const px = Math.max(11, Math.round(cs * 0.3 * ft.scale));
      ctx.font = `bold ${px}px ${CALLIGRAPHY}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      let tx = 0;
      if (ft.isBun) {
        drawBunIcon(ctx, -px * 0.76, 0, px * 0.44);
        tx += px * 0.25;
      }
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(20, 16, 12, 0.88)';
      ctx.strokeText(ft.text, tx, 0);
      ctx.fillStyle = ft.color;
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
    const pulse = 0.5 + 0.5 * Math.sin(state.time * 9.5);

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
          ctx.fillStyle =
            p.action === 'merge'
              ? `rgba(72, 187, 120, ${(0.24 + pulse * 0.14).toFixed(2)})`
              : 'rgba(30,28,26,0.12)';
          ctx.fillRect(r.x + 1, r.y + 1, r.w - 2, r.h - 2);
        } else if (p.valid && p.action === 'merge') {
          ctx.strokeStyle = `rgba(56, 161, 105, ${(0.65 + pulse * 0.3).toFixed(2)})`;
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
        time,
      );
      drawLevelBadge(ctx, x, y, size, item.level, '#1e1c1a', item.level >= MAX_SOLDIER_LEVEL);
    } else if (item.type === 'heroChar') {
      // 营帐内的金字不戴睡帽，放到棋盘上才睡觉
      drawHeroCharGlyph(ctx, x + size / 2, y + size / 2, size, item.char, false, time);
      drawLevelBadge(ctx, x, y, size, item.level, '#8d5d10', item.level >= MAX_HERO_LEVEL);
    } else {
      drawShovelIcon(ctx, x + size / 2, y + size / 2, size);
    }
  }

  private drawDraggedItem(
    ctx: CanvasRenderingContext2D,
    state: GameState,
    drag: DragVisualState,
  ): void {
    const size = this.layout.cellSize * 1.18;
    const hoverPreview = drag.hover ? previewDrop(state, 'bottom', drag.from, drag.hover) : null;
    const borderColor = hoverPreview?.fuseRarity
      ? hoverPreview.fuseRarity === 'gold'
        ? '#e6a117'
        : '#8b46e0'
      : hoverPreview?.action === 'merge'
        ? '#2f9e5b'
        : '#1e1c1a';

    ctx.save();
    ctx.translate(drag.x, drag.y - 5);
    ctx.rotate(this.dragTilt);

    const x = -size / 2;
    const y = -size / 2;
    ctx.fillStyle = 'rgba(255, 253, 248, 0.97)';
    ctx.shadowColor = 'rgba(20, 16, 12, 0.34)';
    ctx.shadowBlur = 15;
    ctx.shadowOffsetY = 8;
    ctx.beginPath();
    ctx.roundRect(x, y, size, size, 7);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
    ctx.strokeStyle = borderColor;
    ctx.lineWidth = hoverPreview?.fuseRarity || hoverPreview?.action === 'merge' ? 2.6 : 2;
    ctx.stroke();

    this.drawBenchItem(ctx, drag.item, x, y, size, state.time);
    ctx.restore();
  }

  private drawHeroBanner(ctx: CanvasRenderingContext2D, state: GameState): void {
    const b = state.banner;
    if (!b) return;
    const L = this.layout;
    const alpha = Math.min(1, b.timer * 3, (b.maxTimer - b.timer + 0.15) * 4);
    const cy = L.board.y + L.board.h * 0.5;
    const bw = Math.min(L.width * 0.72, 244);
    const bh = 48;

    ctx.save();
    ctx.globalAlpha = Math.max(0, alpha);
    ctx.fillStyle = 'rgba(26, 22, 18, 0.9)';
    ctx.strokeStyle = b.color;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.roundRect((L.width - bw) / 2, cy - bh / 2, bw, bh, 9);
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
