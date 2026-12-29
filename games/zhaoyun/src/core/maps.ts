import { BOARD_COLS, BOARD_ROWS } from './constants';
import type { BoardCell, GridPos, Side, Vec2 } from './types';

export interface MapDef {
  id: string;
  name: string;
  topPath: GridPos[];
  bottomPath: GridPos[];
  bottomBuildable: GridPos[];
  topBuildable: GridPos[];
  bottomInitialUnlocked: GridPos[];
  topInitialUnlocked: GridPos[];
  palette: {
    bgTop: string;
    bgBottom: string;
    road: string;
    roadStroke: string;
    locked: string;
    unlocked: string;
    ink: string;
    accent: string;
  };
}

export function rotate180(p: GridPos): GridPos {
  return { c: BOARD_COLS - 1 - p.c, r: BOARD_ROWS - 1 - p.r };
}

/**
 * 虎牢关：8×12 严格 180° 中心对称棋盘（每半场 6 行 × 8 列），对照原版实机视频还原：
 * - 外圈 U 形环道 + 底部 1 格凸出暗格 (4, 10)（放置半径 1.5 的「刀」恰好覆盖 5 格路线）
 * - 每半场 25 块可开发阵地：6×4 主岛 (c=1..6, r=6..9) + 1 块凸出阵地 (4, 10)
 * - 初始解锁 6 块白色阵地：3×2 (c=2..4, r=7..8)，其余 19 块为黑灰色未开发阵地
 */
const HULAO_BOTTOM_PATH: GridPos[] = [
  { c: 0, r: 6 }, // 左侧木栅出怪口
  { c: 0, r: 7 },
  { c: 0, r: 8 },
  { c: 0, r: 9 },
  { c: 0, r: 10 },
  { c: 1, r: 10 },
  { c: 2, r: 10 },
  { c: 3, r: 10 },
  { c: 3, r: 11 }, // 绕过凸出格 (4, 10)
  { c: 4, r: 11 },
  { c: 5, r: 11 },
  { c: 5, r: 10 },
  { c: 6, r: 10 },
  { c: 7, r: 10 },
  { c: 7, r: 9 },
  { c: 7, r: 8 },
  { c: 7, r: 7 },
  { c: 7, r: 6 }, // 阿斗「斗」终点安全位
];

const HULAO_TOP_PATH: GridPos[] = HULAO_BOTTOM_PATH.map(rotate180);

const HULAO_BOTTOM_BUILDABLE: GridPos[] = (() => {
  const list: GridPos[] = [];
  for (let r = 6; r <= 9; r++) {
    for (let c = 1; c <= 6; c++) {
      list.push({ c, r });
    }
  }
  list.push({ c: 4, r: 10 }); // 凸出阵地（可覆盖 5 格路线）
  return list;
})();

const HULAO_TOP_BUILDABLE: GridPos[] = HULAO_BOTTOM_BUILDABLE.map(rotate180);

// 初始 6 格白色可用阵地（3×2）
const HULAO_BOTTOM_UNLOCKED: GridPos[] = [
  { c: 2, r: 7 },
  { c: 3, r: 7 },
  { c: 4, r: 7 },
  { c: 2, r: 8 },
  { c: 3, r: 8 },
  { c: 4, r: 8 },
];

export const MAP_HULAOGUAN: MapDef = {
  id: 'hulaoguan',
  name: '虎牢关',
  topPath: HULAO_TOP_PATH,
  bottomPath: HULAO_BOTTOM_PATH,
  bottomBuildable: HULAO_BOTTOM_BUILDABLE,
  topBuildable: HULAO_TOP_BUILDABLE,
  bottomInitialUnlocked: HULAO_BOTTOM_UNLOCKED,
  topInitialUnlocked: HULAO_BOTTOM_UNLOCKED.map(rotate180),
  palette: {
    bgTop: '#f4f0e6',
    bgBottom: '#e7e0d0',
    road: '#d9d4c9',
    roadStroke: '#b3aba0',
    locked: '#5a5e60',
    unlocked: '#ffffff',
    ink: '#1e1c1a',
    accent: '#c83e2b',
  },
};

/** 兼容旧导出名 */
export const MAP_JULU = MAP_HULAOGUAN;

const posKey = (c: number, r: number) => `${c},${r}`;

export function buildBoardCells(map: MapDef): BoardCell[][] {
  const topRoad = new Set(map.topPath.map((p) => posKey(p.c, p.r)));
  const botRoad = new Set(map.bottomPath.map((p) => posKey(p.c, p.r)));
  const topBuild = new Set(map.topBuildable.map((p) => posKey(p.c, p.r)));
  const botBuild = new Set(map.bottomBuildable.map((p) => posKey(p.c, p.r)));
  const topUnlocked = new Set(map.topInitialUnlocked.map((p) => posKey(p.c, p.r)));
  const botUnlocked = new Set(map.bottomInitialUnlocked.map((p) => posKey(p.c, p.r)));

  const topSpawn = map.topPath[0];
  const topGoal = map.topPath[map.topPath.length - 1];
  const botSpawn = map.bottomPath[0];
  const botGoal = map.bottomPath[map.bottomPath.length - 1];

  const cells: BoardCell[][] = [];
  for (let r = 0; r < BOARD_ROWS; r++) {
    const row: BoardCell[] = [];
    for (let c = 0; c < BOARD_COLS; c++) {
      const k = posKey(c, r);
      const halfOwner: Side = r < BOARD_ROWS / 2 ? 'top' : 'bottom';
      let owner: Side = halfOwner;
      let kind: BoardCell['kind'] = 'void';

      if (topRoad.has(k)) {
        owner = 'top';
        kind = 'road';
      } else if (botRoad.has(k)) {
        owner = 'bottom';
        kind = 'road';
      } else if (topBuild.has(k)) {
        owner = 'top';
        kind = topUnlocked.has(k) ? 'unlocked' : 'locked';
      } else if (botBuild.has(k)) {
        owner = 'bottom';
        kind = botUnlocked.has(k) ? 'unlocked' : 'locked';
      }

      const isSpawn =
        (c === topSpawn.c && r === topSpawn.r) || (c === botSpawn.c && r === botSpawn.r);
      const isGoal =
        (c === topGoal.c && r === topGoal.r) || (c === botGoal.c && r === botGoal.r);

      row.push({
        c,
        r,
        owner,
        kind,
        isSpawn,
        isGoal,
        occupant: null,
        unlockPop: 0,
        digTimer: 0,
        digDuration: 0,
      });
    }
    cells.push(row);
  }
  return cells;
}

export function getPath(map: MapDef, side: Side): GridPos[] {
  return side === 'top' ? map.topPath : map.bottomPath;
}

export function getPathLength(map: MapDef, side: Side): number {
  return getPath(map, side).length - 1;
}

/** 将路径进度（格数）转换为棋盘逻辑坐标（格中心在 c+0.5, r+0.5） */
export function samplePath(map: MapDef, side: Side, dist: number): Vec2 {
  const path = getPath(map, side);
  const max = path.length - 1;
  const clamped = Math.max(0, Math.min(max, dist));
  const idx = Math.floor(clamped);
  const frac = clamped - idx;
  const a = path[idx];
  const b = path[Math.min(max, idx + 1)];
  return {
    x: a.c + (b.c - a.c) * frac + 0.5,
    y: a.r + (b.r - a.r) * frac + 0.5,
  };
}
