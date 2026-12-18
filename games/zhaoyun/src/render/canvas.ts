import { BOARD_COLS, BOARD_ROWS } from '../core/constants';
import { getCell, previewDrop } from '../core/engine';
import { MAP_JULU, samplePath, type MapDef } from '../core/maps';
import type { BenchItem, DragLocation, GameState, HeroUnit } from '../core/types';
import { heroLevel } from '../core/units';
import { cellToScreen, computeLayout, type BoardLayout } from './layout';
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
      this.bgCache = this.buildBgCache(w, h, MAP_JULU);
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
      const px = ((i * 197.3) % w + w) % w;
      const py = ((i * 353.7) % h + h) % h;
      ctx.fillRect(px, py, 1.5, 1.5);
    }

    // 顶部水墨远山（巨鹿主题）
    const topY = this.layout.headerHeight;
    ctx.fillStyle = 'rgba(130, 120, 102, 0.14)';
    ctx.beginPath();
    ctx.moveTo(0, topY);
    ctx.lineTo(w * 0.16, topY - 46);
    ctx.lineTo(w * 0.34, topY - 14);
    ctx.lineTo(w * 0.56, topY - 58);
    ctx.lineTo(w * 0.78, topY - 22);
    ctx.lineTo(w * 0.94, topY - 44);
    ctx.lineTo(w, topY - 28);
    ctx.lineTo(w, topY);
    ctx.closePath();
    ctx.fill();

    // 远山飞鸟
    ctx.strokeStyle = 'rgba(90, 82, 70, 0.45)';
    ctx.lineWidth = 1.4;
    const drawBird = (bx: number, by: number, s: number) => {
      ctx.beginPath();
      ctx.moveTo(bx - s, by + s * 0.3);
      ctx.quadraticCurveTo(bx - s * 0.4, by - s * 0.4, bx, by);
      ctx.quadraticCurveTo(bx + s * 0.4, by - s * 0.4, bx + s, by + s * 0.3);
      ctx.stroke();
    };
    drawBird(w * 0.19, topY - 52, 8);
    drawBird(w * 0.25, topY - 38, 6);

    // 右上角极简「巨鹿」剪影
    ctx.save();
    ctx.translate(w - 28, topY - 12);
    ctx.fillStyle = 'rgba(115, 100, 84, 0.42)';
    ctx.beginPath();
    ctx.ellipse(0, -10, 10, 5.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(-8, -6, 2.2, 10);
    ctx.fillRect(5, -6, 2.2, 10);
    ctx.beginPath();
    ctx.moveTo(-6, -13);
    ctx.lineTo(-10, -24);
    ctx.lineTo(-14, -22);
    ctx.lineTo(-11, -18);
    ctx.lineTo(-3, -12);
    ctx.closePath();
    ctx.fill();
    // 鹿角
    ctx.strokeStyle = 'rgba(115, 100, 84, 0.5)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(-10, -24);
    ctx.lineTo(-13, -31);
    ctx.moveTo(-10, -24);
    ctx.lineTo(-6, -30);
    ctx.stroke();
    ctx.restore();

    return off;
  }

  public render(state: GameState, drag: DragVisualState | null, map: MapDef = MAP_JULU): void {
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
    this.drawUnitsAndHeroes(ctx, state, drag);
    this.drawEnemies(ctx, state, map);
    this.drawProjectiles(ctx, state);
    this.drawEffects(ctx, state);
    this.drawFloatingTexts(ctx, state);
    this.drawGoalBubbles(ctx, state);
    this.drawBench(ctx, state, drag);

    if (drag) {
      this.drawDraggedItem(ctx, drag);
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

    // 棋盘底框阴影
    ctx.fillStyle = 'rgba(40, 32, 24, 0.12)';
    ctx.fillRect(L.board.x + 2, L.board.y + 3, L.board.w, L.board.h);

    for (let r = 0; r < BOARD_ROWS; r++) {
      for (let c = 0; c < BOARD_COLS; c++) {
        const cell = state.cells[r][c];
        const x = L.board.x + c * cs;
        const y = L.board.y + r * cs;

        if (cell.kind === 'road') {
          ctx.fillStyle = map.palette.road;
          ctx.fillRect(x, y, cs, cs);
          // 轻微石砖缝
          ctx.strokeStyle = 'rgba(110, 92, 72, 0.25)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(x, y + cs * 0.5);
          ctx.lineTo(x + cs, y + cs * 0.5);
          ctx.moveTo(x + cs * 0.5, y);
          ctx.lineTo(x + cs * 0.5, y + cs * 0.5);
          ctx.stroke();

          if (cell.isSpawn) {
            this.drawSpawnRock(ctx, x + cs / 2, y + cs / 2, cs);
          }
        } else if (cell.kind === 'locked') {
          ctx.fillStyle = map.palette.locked;
          ctx.fillRect(x, y, cs, cs);
          ctx.fillStyle = 'rgba(255,255,255,0.08)';
          ctx.fillRect(x + 2, y + 2, cs - 4, 3);
          ctx.strokeStyle = 'rgba(42, 58, 46, 0.55)';
          ctx.lineWidth = 1;
          ctx.strokeRect(x + 0.5, y + 0.5, cs - 1, cs - 1);
          // 极简草丛纹理
          ctx.strokeStyle = 'rgba(54, 76, 58, 0.38)';
          ctx.lineWidth = 1.2;
          const gx = x + cs * 0.28 + ((c * 7 + r * 3) % 5);
          const gy = y + cs * 0.62;
          ctx.beginPath();
          ctx.moveTo(gx, gy);
          ctx.lineTo(gx - 3, gy - 6);
          ctx.moveTo(gx, gy);
          ctx.lineTo(gx + 1, gy - 7);
          ctx.moveTo(gx, gy);
          ctx.lineTo(gx + 4, gy - 5);
          ctx.stroke();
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
          ctx.strokeStyle = 'rgba(70, 62, 52, 0.45)';
          ctx.lineWidth = 1;
          ctx.strokeRect(x + 0.5, y + 0.5, cs - 1, cs - 1);
          ctx.restore();
        }

        // 拖拽目标高亮
        if (drag && cell.owner === 'bottom') {
          const isHover =
            drag.hover?.zone === 'board' && drag.hover.c === c && drag.hover.r === r;
          const p = previewDrop(state, 'bottom', drag.from, { zone: 'board', c, r });
          if (isHover && p.valid) {
            if (p.fuseRarity) {
              ctx.fillStyle =
                p.fuseRarity === 'gold'
                  ? 'rgba(245, 184, 46, 0.36)'
                  : p.fuseRarity === 'purple'
                    ? 'rgba(156, 91, 232, 0.32)'
                    : 'rgba(74, 143, 231, 0.28)';
            } else if (p.action === 'merge' || p.action === 'unlock') {
              ctx.fillStyle = 'rgba(72, 187, 120, 0.32)';
            } else {
              ctx.fillStyle = 'rgba(30, 28, 26, 0.12)';
            }
            ctx.fillRect(x + 1, y + 1, cs - 2, cs - 2);
          } else if (p.valid && (p.action === 'merge' || p.action === 'unlock' || p.fuseRarity === 'gold')) {
            ctx.strokeStyle =
              p.fuseRarity === 'gold'
                ? 'rgba(230, 161, 23, 0.85)'
                : p.action === 'unlock'
                  ? 'rgba(230, 184, 66, 0.7)'
                  : 'rgba(56, 161, 105, 0.8)';
            ctx.lineWidth = 2;
            ctx.strokeRect(x + 2, y + 2, cs - 4, cs - 4);
          }
        }
      }
    }

    // 路与地格之间的粗墨边
    ctx.strokeStyle = '#1e1c1a';
    ctx.lineWidth = 2;
    for (let r = 0; r < BOARD_ROWS; r++) {
      for (let c = 0; c < BOARD_COLS; c++) {
        const cur = state.cells[r][c];
        if (cur.kind === 'road') continue;
        const x = L.board.x + c * cs;
        const y = L.board.y + r * cs;
        if (r > 0 && state.cells[r - 1][c].kind === 'road') {
          ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + cs, y); ctx.stroke();
        }
        if (r < BOARD_ROWS - 1 && state.cells[r + 1][c].kind === 'road') {
          ctx.beginPath(); ctx.moveTo(x, y + cs); ctx.lineTo(x + cs, y + cs); ctx.stroke();
        }
        if (c > 0 && state.cells[r][c - 1].kind === 'road') {
          ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y + cs); ctx.stroke();
        }
        if (c < BOARD_COLS - 1 && state.cells[r][c + 1].kind === 'road') {
          ctx.beginPath(); ctx.moveTo(x + cs, y); ctx.lineTo(x + cs, y + cs); ctx.stroke();
        }
      }
    }

    // 棋盘外框
    ctx.strokeStyle = '#1e1c1a';
    ctx.lineWidth = 2.6;
    ctx.strokeRect(L.board.x, L.board.y, L.board.w, L.board.h);
  }

  private drawSpawnRock(ctx: CanvasRenderingContext2D, cx: number, cy: number, cs: number): void {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.fillStyle = '#3c3c3a';
    ctx.strokeStyle = '#141413';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-cs * 0.36, cs * 0.28);
    ctx.lineTo(-cs * 0.28, -cs * 0.16);
    ctx.lineTo(-cs * 0.08, -cs * 0.34);
    ctx.lineTo(cs * 0.14, -cs * 0.22);
    ctx.lineTo(cs * 0.36, -cs * 0.06);
    ctx.lineTo(cs * 0.34, cs * 0.28);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // 洞口阴影
    ctx.fillStyle = '#161616';
    ctx.beginPath();
    ctx.ellipse(0, cs * 0.12, cs * 0.15, cs * 0.12, 0, Math.PI, 0);
    ctx.fill();
    ctx.restore();
  }

  /** 沿 top/bottom 所有共享边自动绘制锯齿石块楚河汉界 */
  private drawCenterDivider(ctx: CanvasRenderingContext2D, state: GameState, L: BoardLayout): void {
    const cs = L.cellSize;
    ctx.save();
    ctx.strokeStyle = '#4f4a45';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    for (let r = 0; r < BOARD_ROWS; r++) {
      for (let c = 0; c < BOARD_COLS; c++) {
        const cur = state.cells[r][c];
        const x = L.board.x + c * cs;
        const y = L.board.y + r * cs;
        if (r < BOARD_ROWS - 1 && state.cells[r + 1][c].owner !== cur.owner) {
          ctx.beginPath();
          ctx.moveTo(x, y + cs);
          ctx.lineTo(x + cs, y + cs);
          ctx.stroke();
          // 小碎石点缀
          ctx.fillStyle = '#756f67';
          ctx.fillRect(x + cs * 0.15, y + cs - 3, cs * 0.24, 5);
          ctx.fillRect(x + cs * 0.58, y + cs - 2, cs * 0.22, 4);
        }
        if (c < BOARD_COLS - 1 && state.cells[r][c + 1].owner !== cur.owner) {
          ctx.beginPath();
          ctx.moveTo(x + cs, y);
          ctx.lineTo(x + cs, y + cs);
          ctx.stroke();
          ctx.fillStyle = '#756f67';
          ctx.fillRect(x + cs - 3, y + cs * 0.2, 5, cs * 0.24);
          ctx.fillRect(x + cs - 2, y + cs * 0.62, 4, cs * 0.22);
        }
      }
    }
    ctx.restore();
  }

  private drawUnitsAndHeroes(
    ctx: CanvasRenderingContext2D,
    state: GameState,
    drag: DragVisualState | null,
  ): void {
    const L = this.layout;
    const cs = L.cellSize;

    // 单格单位（兵种 / 单字武将）
    for (let r = 0; r < BOARD_ROWS; r++) {
      for (let c = 0; c < BOARD_COLS; c++) {
        const cell = state.cells[r][c];
        const x = L.board.x + c * cs;
        const y = L.board.y + r * cs;

        if (cell.isGoal) {
          const s = state.sides[cell.owner];
          drawAdouGoal(ctx, x + cs / 2, y + cs / 2, cs, s.hearts, s.maxHearts, s.goalHitFlash, s.dangerPulse, true);
          continue;
        }

        const occ = cell.occupant;
        if (!occ || occ.type === 'heroRef') continue;
        const isDraggedSrc =
          drag?.from.zone === 'board' && drag.from.c === c && drag.from.r === r;
        ctx.save();
        if (isDraggedSrc) ctx.globalAlpha = 0.28;
        if (occ.type === 'soldier') {
          drawSoldierGlyph(ctx, x + cs / 2, y + cs / 2, cs, occ.kind, occ.level, occ.morph, occ.aimAngle);
          drawLevelBadge(ctx, x, y, cs, occ.level);
        } else if (occ.type === 'heroChar') {
          drawHeroCharGlyph(ctx, x + cs / 2, y + cs / 2, cs, occ.char, occ.morph);
          drawLevelBadge(ctx, x, y, cs, occ.level);
        }
        ctx.restore();
      }
    }

    // 2×1 合体武将
    for (const h of state.heroes.values()) {
      this.drawHeroUnit(ctx, h, drag);
    }
  }

  private drawHeroUnit(
    ctx: CanvasRenderingContext2D,
    h: HeroUnit,
    drag: DragVisualState | null,
  ): void {
    const L = this.layout;
    const cs = L.cellSize;
    const x = L.board.x + h.c * cs + 2;
    const y = L.board.y + h.r * cs + 2;
    const w = cs * 2 - 4;
    const hPx = cs - 4;
    const pal = heroBorderColors(h.rarity);

    const draggingLeft =
      drag?.from.zone === 'board' && drag.from.c === h.c && drag.from.r === h.r;
    const draggingRight =
      drag?.from.zone === 'board' && drag.from.c === h.c + 1 && drag.from.r === h.r;

    ctx.save();
    ctx.fillStyle = pal.bg;
    ctx.shadowColor = pal.glow;
    ctx.shadowBlur = h.skillFlash > 0 ? 18 : 6;
    ctx.beginPath();
    ctx.roundRect(x, y, w, hPx, 4);
    ctx.fill();
    ctx.shadowBlur = 0;

    ctx.strokeStyle = pal.outer;
    ctx.lineWidth = h.rarity === 'gold' ? 3 : 2.4;
    ctx.stroke();

    // 技能充能细条（金/紫）
    if (h.skillId) {
      const ratio = Math.max(0, Math.min(1, 1 - h.skillTimer / h.skillCd));
      ctx.fillStyle = 'rgba(0,0,0,0.08)';
      ctx.fillRect(x + 4, y + hPx - 5, w - 8, 2.8);
      ctx.fillStyle = pal.outer;
      ctx.fillRect(x + 4, y + hPx - 5, (w - 8) * ratio, 2.8);
    }

    // 蓝框杂牌将：中间画一根小木棍体现喜剧感
    if (h.rarity === 'blue') {
      ctx.save();
      ctx.translate(x + w / 2, y + hPx / 2);
      ctx.rotate(-0.35 + h.morph * 0.6);
      ctx.strokeStyle = '#7c4d21';
      ctx.lineWidth = 3.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0, hPx * 0.34);
      ctx.lineTo(0, -hPx * 0.32);
      ctx.stroke();
      ctx.restore();
    }

    const scale = 1 + h.morph * 0.08 + h.skillFlash * 0.08;
    ctx.font = `bold ${Math.round(cs * 0.66)}px ${CALLIGRAPHY}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = pal.text;

    ctx.save();
    ctx.translate(x + cs * 0.5 - 2, y + hPx * 0.5 + 1);
    ctx.scale(scale, scale);
    if (draggingLeft) ctx.globalAlpha = 0.25;
    ctx.fillText(h.leftChar, 0, 0);
    ctx.restore();

    ctx.save();
    ctx.translate(x + cs * 1.5 - 2, y + hPx * 0.5 + 1);
    ctx.scale(scale, scale);
    if (draggingRight) ctx.globalAlpha = 0.25;
    ctx.fillText(h.rightChar, 0, 0);
    ctx.restore();

    drawLevelBadge(ctx, x + cs - 2, y - 2, cs, heroLevel(h.leftLevel, h.rightLevel));
    ctx.restore();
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
        ctx.lineWidth = 2.5;
        ctx.strokeStyle = 'rgba(255,255,255,0.6)';
        ctx.strokeText(e.char, 0, 2);
        ctx.fillStyle =
          e.hitFlash > 0.2 ? '#ffffff' : e.slowTimer > 0 ? '#2b6cb0' : '#181614';
        ctx.fillText(e.char, 0, 2);
      }

      // 血条
      const bw = cs * (e.isBoss ? 0.96 : 0.68);
      const bh = e.isBoss ? 5.5 : 3.8;
      const by = -cs * (e.isBoss ? 0.48 : 0.42);
      ctx.fillStyle = 'rgba(20, 16, 14, 0.72)';
      ctx.fillRect(-bw / 2, by, bw, bh);
      ctx.fillStyle = e.burnTimer > 0 ? '#ff7b00' : '#d93829';
      ctx.fillRect(-bw / 2 + 0.6, by + 0.6, Math.max(0, (bw - 1.2) * (e.hp / e.maxHp)), bh - 1.2);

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
        ctx.moveTo(-cs * 0.22, 0);
        ctx.lineTo(cs * 0.22, 0);
        ctx.stroke();
        if (pr.kind === 'fireArrow') {
          ctx.fillStyle = '#ff6b00';
          ctx.beginPath();
          ctx.arc(cs * 0.16, 0, 3.5, 0, Math.PI * 2);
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
      } else if (pr.kind === 'crescent') {
        ctx.strokeStyle = pr.color;
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.arc(-4, 0, cs * 0.24, -Math.PI * 0.45, Math.PI * 0.45);
        ctx.stroke();
      } else {
        // 小木棍
        ctx.strokeStyle = pr.color;
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(-cs * 0.14, 0);
        ctx.lineTo(cs * 0.14, 0);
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

      if (fx.kind === 'slashArc') {
        ctx.translate(sp.x, sp.y);
        ctx.rotate(fx.angle || 0);
        ctx.strokeStyle = fx.color;
        ctx.lineWidth = Math.max(2, (fx.radius || 1) * 3.5 * alpha);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(-cs * 0.15, 0, (fx.radius || 0.8) * cs * 0.72, -Math.PI * 0.55, Math.PI * 0.55);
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
      } else if (fx.kind === 'dust' || fx.kind === 'mergeBurst') {
        const count = fx.kind === 'mergeBurst' ? 8 : 5;
        ctx.fillStyle = fx.color;
        for (let i = 0; i < count; i++) {
          const a = (Math.PI * 2 * i) / count + fx.id * 0.4;
          const dist = (fx.radius || 0.7) * cs * t;
          ctx.beginPath();
          ctx.arc(sp.x + Math.cos(a) * dist, sp.y + Math.sin(a) * dist, (4.5 - t * 3), 0, Math.PI * 2);
          ctx.fill();
        }
      }

      ctx.restore();
    }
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

  private drawGoalBubbles(ctx: CanvasRenderingContext2D, state: GameState): void {
    const L = this.layout;
    const cs = L.cellSize;
    for (const side of ['top', 'bottom'] as const) {
      const bubble = state.sides[side].speechBubble;
      if (!bubble) continue;
      const c = side === 'top' ? 0 : BOARD_COLS - 1;
      const r = side === 'top' ? 0 : BOARD_ROWS - 1;
      const ax = L.board.x + c * cs + (side === 'top' ? cs * 0.85 : cs * 0.15);
      const ay = L.board.y + r * cs + cs * 0.35;
      drawSpeechBubble(ctx, ax, ay, bubble.text, side === 'bottom', bubble.timer * 2);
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
    ctx.lineWidth = 2.2;
    ctx.fillRect(hut.x + 4, hut.y + hut.h * 0.34, hut.w - 8, hut.h * 0.64);
    ctx.strokeRect(hut.x + 4, hut.y + hut.h * 0.34, hut.w - 8, hut.h * 0.64);
    // 屋顶
    ctx.fillStyle = '#7c4d2b';
    ctx.beginPath();
    ctx.moveTo(hut.x - 2, hut.y + hut.h * 0.38);
    ctx.lineTo(hut.x + hut.w / 2, hut.y - 4);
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

    // 5 个备战槽
    const bench = state.sides.bottom.bench;
    for (let i = 0; i < L.benchSlots.length; i++) {
      const r = L.benchSlots[i];
      ctx.fillStyle = '#f6f1e6';
      ctx.fillRect(r.x, r.y, r.w, r.h);
      ctx.strokeStyle = '#3b352e';
      ctx.lineWidth = 1.8;
      ctx.strokeRect(r.x, r.y, r.w, r.h);

      if (drag) {
        const p = previewDrop(state, 'bottom', drag.from, { zone: 'bench', index: i });
        if (drag.hover?.zone === 'bench' && drag.hover.index === i && p.valid) {
          ctx.fillStyle = p.action === 'merge' ? 'rgba(72,187,120,0.32)' : 'rgba(30,28,26,0.12)';
          ctx.fillRect(r.x + 1, r.y + 1, r.w - 2, r.h - 2);
        } else if (p.valid && p.action === 'merge') {
          ctx.strokeStyle = 'rgba(56,161,105,0.85)';
          ctx.lineWidth = 2.4;
          ctx.strokeRect(r.x + 2, r.y + 2, r.w - 4, r.h - 4);
        }
      }

      const item = bench[i];
      if (!item) continue;
      const isDragged = drag?.from.zone === 'bench' && drag.from.index === i;
      ctx.save();
      if (isDragged) ctx.globalAlpha = 0.25;
      this.drawBenchItem(ctx, item, r.x, r.y, r.w);
      ctx.restore();
    }
  }

  private drawBenchItem(
    ctx: CanvasRenderingContext2D,
    item: BenchItem,
    x: number,
    y: number,
    size: number,
  ): void {
    if (item.type === 'soldier') {
      drawSoldierGlyph(ctx, x + size / 2, y + size / 2, size, item.kind, item.level, 0, -Math.PI / 2);
      drawLevelBadge(ctx, x, y, size, item.level);
    } else if (item.type === 'heroChar') {
      drawHeroCharGlyph(ctx, x + size / 2, y + size / 2, size, item.char, 0);
      drawLevelBadge(ctx, x, y, size, item.level);
    } else {
      drawShovelIcon(ctx, x + size / 2, y + size / 2, size);
    }
  }

  private drawDraggedItem(ctx: CanvasRenderingContext2D, drag: DragVisualState): void {
    const size = this.layout.cellSize * 1.18;
    const x = drag.x - size / 2;
    const y = drag.y - size / 2;
    ctx.save();
    ctx.fillStyle = 'rgba(251, 248, 241, 0.96)';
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
    this.drawBenchItem(ctx, drag.item, x, y, size);
    ctx.restore();
  }

  private drawToast(ctx: CanvasRenderingContext2D, text: string, alpha: number): void {
    const L = this.layout;
    ctx.save();
    ctx.globalAlpha = Math.max(0, alpha);
    ctx.font = `bold 15px ${CALLIGRAPHY}`;
    const tw = ctx.measureText(text).width + 28;
    const th = 32;
    const x = (L.width - tw) / 2;
    const y = L.benchY - 40;
    ctx.fillStyle = 'rgba(30, 26, 22, 0.85)';
    ctx.beginPath();
    ctx.roundRect(x, y, tw, th, 16);
    ctx.fill();
    ctx.fillStyle = '#fdf8ee';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, L.width / 2, y + th / 2);
    ctx.restore();
  }
}

export function getHeroFuseHint(
  state: GameState,
  drag: DragVisualState | null,
): string | null {
  if (!drag || !drag.hover || drag.hover.zone !== 'board') return null;
  const p = previewDrop(state, 'bottom', drag.from, drag.hover);
  if (p.valid && p.fuseName && p.fuseRarity) {
    if (p.fuseRarity === 'gold') return `金将：${p.fuseName}`;
    if (p.fuseRarity === 'purple') return `紫将：${p.fuseName}`;
    return `杂牌：${p.fuseName}`;
  }
  const cell = getCell(state, drag.hover.c, drag.hover.r);
  if (cell && p.valid && p.action === 'merge') return '合成升级';
  return null;
}
