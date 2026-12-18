import { BOARD_COLS, BOARD_ROWS } from './constants';
import type { BoardCell, GridPos, Side, Vec2 } from './types';

export interface MapDef {
  id: string;
  name: string;
  topPath: GridPos[];
  bottomPath: GridPos[];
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

// 巨鹿：8×10 严格 180° 中心对称棋盘，对照官方实机截图还原
const JULU_TOP_PATH: GridPos[] = [
  { c: 7, r: 0 }, // 出怪口（暗石洞）
  { c: 7, r: 1 },
  { c: 7, r: 2 },
  { c: 7, r: 3 },
  { c: 6, r: 3 },
  { c: 5, r: 3 },
  { c: 4, r: 3 },
  { c: 3, r: 3 },
  { c: 3, r: 4 },
  { c: 3, r: 5 },
  { c: 2, r: 5 },
  { c: 1, r: 5 },
  { c: 0, r: 5 },
  { c: 0, r: 4 },
  { c: 0, r: 3 },
  { c: 0, r: 2 },
  { c: 0, r: 1 },
  { c: 0, r: 0 }, // 阿斗「斗」
];

const JULU_BOTTOM_PATH: GridPos[] = JULU_TOP_PATH.map(rotate180);

// 玩家初始解锁 6 格（紧贴中段横路 r=6，便于立即部署兵种与拼出 2×1 武将）
const JULU_BOTTOM_UNLOCKED: GridPos[] = [
  { c: 2, r: 7 },
  { c: 3, r: 7 },
  { c: 4, r: 7 },
  { c: 2, r: 8 },
  { c: 3, r: 8 },
  { c: 4, r: 8 },
];

export const MAP_JULU: MapDef = {
  id: 'julu',
  name: '巨鹿',
  topPath: JULU_TOP_PATH,
  bottomPath: JULU_BOTTOM_PATH,
  bottomInitialUnlocked: JULU_BOTTOM_UNLOCKED,
  topInitialUnlocked: JULU_BOTTOM_UNLOCKED.map(rotate180),
  palette: {
    bgTop: '#f3ede0',
    bgBottom: '#e5dcc9',
    road: '#c9b8a3',
    roadStroke: '#a9957d',
    locked: '#8fa495',
    unlocked: '#fbf8f1',
    ink: '#1e1c1a',
    accent: '#9f3326',
  },
};

const posKey = (c: number, r: number) => `${c},${r}`;

export function buildBoardCells(map: MapDef): BoardCell[][] {
  const topRoad = new Set(map.topPath.map((p) => posKey(p.c, p.r)));
  const botRoad = new Set(map.bottomPath.map((p) => posKey(p.c, p.r)));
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
      let owner: Side;
      let kind: BoardCell['kind'];
      if (topRoad.has(k)) {
        owner = 'top';
        kind = 'road';
      } else if (botRoad.has(k)) {
        owner = 'bottom';
        kind = 'road';
      } else if (r < BOARD_ROWS / 2) {
        owner = 'top';
        kind = topUnlocked.has(k) ? 'unlocked' : 'locked';
      } else {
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
