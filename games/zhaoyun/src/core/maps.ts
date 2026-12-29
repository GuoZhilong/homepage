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
 * 虎牢关：8×10 严格 180° 中心对称满矩形棋盘（每半场 5 行 × 8 列 = 40 格，零 void 空洞），
 * 逐格对照原版实机视频 BV1fuTu6kEeB 还原：
 * - 底部半场 (r=5..9)：
 *   - 道路 16 格：(0,5)[木栅出怪口] → (0,8) → (3,8) → (3,9) → (5,9) → (5,8) → (7,8) → (7,5)[阿斗终点]
 *   - 可开发阵地 24 格（6 初始白格 + 18 未开发暗格）：
 *     - r=5: c=1..6（6 格暗格）
 *     - r=6: c=1 暗格，c=2..4 初始白格，c=5..6 暗格
 *     - r=7: c=1 暗格，c=2..4 初始白格，c=5..6 暗格
 *     - r=8: c=4 凸出暗格（三面临路，放置半径 1.5 的「刀」恰好覆盖 5 格路线）
 *     - r=9: c=0,1,2 与 c=6,7（5 格底边可开垦暗格）
 * - 顶部半场 (r=0..4)：由 rotate180(c, r) = (7 - c, 9 - r) 精确旋转生成
 */
const HULAO_BOTTOM_PATH: GridPos[] = [
  { c: 0, r: 5 }, // 左侧木栅出怪口
  { c: 0, r: 6 },
  { c: 0, r: 7 },
  { c: 0, r: 8 },
  { c: 1, r: 8 },
  { c: 2, r: 8 },
  { c: 3, r: 8 },
  { c: 3, r: 9 }, // 绕过凸出格 (4, 8)
  { c: 4, r: 9 },
  { c: 5, r: 9 },
  { c: 5, r: 8 },
  { c: 6, r: 8 },
  { c: 7, r: 8 },
  { c: 7, r: 7 },
  { c: 7, r: 6 },
  { c: 7, r: 5 }, // 阿斗「斗」终点安全位
];

const HULAO_TOP_PATH: GridPos[] = HULAO_BOTTOM_PATH.map(rotate180);

const HULAO_BOTTOM_BUILDABLE: GridPos[] = (() => {
  const list: GridPos[] = [];
  // r=5..7, c=1..6（18 格主岛）
  for (let r = 5; r <= 7; r++) {
    for (let c = 1; c <= 6; c++) {
      list.push({ c, r });
    }
  }
  // r=8, c=4（1 格凸出阵地，三面临路，可覆盖 5 格路线）
  list.push({ c: 4, r: 8 });
  // r=9, c=0,1,2 & c=6,7（5 格底边可开垦暗格）
  for (const c of [0, 1, 2, 6, 7]) {
    list.push({ c, r: 9 });
  }
  return list;
})();

const HULAO_TOP_BUILDABLE: GridPos[] = HULAO_BOTTOM_BUILDABLE.map(rotate180);

// 初始 6 格白色可用阵地（3×2: c=2..4, r=6..7）
const HULAO_BOTTOM_UNLOCKED: GridPos[] = [
  { c: 2, r: 6 },
  { c: 3, r: 6 },
  { c: 4, r: 6 },
  { c: 2, r: 7 },
  { c: 3, r: 7 },
  { c: 4, r: 7 },
];

const BASE_INK_PALETTE: MapDef['palette'] = {
  bgTop: '#f4f0e6',
  bgBottom: '#e7e0d0',
  road: '#d9d4c9',
  roadStroke: '#b3aba0',
  locked: '#5a5e60',
  unlocked: '#ffffff',
  ink: '#1e1c1a',
  accent: '#c83e2b',
};

function buildBottomComplement(path: GridPos[]): GridPos[] {
  const roadSet = new Set(path.map((p) => `${p.c},${p.r}`));
  const list: GridPos[] = [];
  for (let r = BOARD_ROWS / 2; r < BOARD_ROWS; r++) {
    for (let c = 0; c < BOARD_COLS; c++) {
      if (!roadSet.has(`${c},${r}`)) {
        list.push({ c, r });
      }
    }
  }
  return list;
}

export const MAP_HULAOGUAN: MapDef = {
  id: 'hulaoguan',
  name: '虎牢关',
  topPath: HULAO_TOP_PATH,
  bottomPath: HULAO_BOTTOM_PATH,
  bottomBuildable: HULAO_BOTTOM_BUILDABLE,
  topBuildable: HULAO_TOP_BUILDABLE,
  bottomInitialUnlocked: HULAO_BOTTOM_UNLOCKED,
  topInitialUnlocked: HULAO_BOTTOM_UNLOCKED.map(rotate180),
  palette: { ...BASE_INK_PALETTE },
};

/**
 * 长坂坡：8×10 严格 180° 中心对称（零 void）
 * 深 U 形长坂桥谷三面环抱中央 2×2 桥头孤岛 (3..4, 7..8)，桥头 3×2 阵地 (3..4, 6..8) 初始开放
 */
const CHANGBANPO_BOTTOM_PATH: GridPos[] = [
  { c: 0, r: 5 },
  { c: 0, r: 6 },
  { c: 0, r: 7 },
  { c: 1, r: 7 },
  { c: 2, r: 7 },
  { c: 2, r: 8 },
  { c: 2, r: 9 },
  { c: 3, r: 9 },
  { c: 4, r: 9 },
  { c: 5, r: 9 },
  { c: 5, r: 8 },
  { c: 5, r: 7 },
  { c: 6, r: 7 },
  { c: 7, r: 7 },
  { c: 7, r: 6 },
  { c: 7, r: 5 },
];

const CHANGBANPO_BOTTOM_BUILDABLE = buildBottomComplement(CHANGBANPO_BOTTOM_PATH);

const CHANGBANPO_BOTTOM_UNLOCKED: GridPos[] = [
  { c: 3, r: 6 },
  { c: 4, r: 6 },
  { c: 3, r: 7 },
  { c: 4, r: 7 },
  { c: 3, r: 8 },
  { c: 4, r: 8 },
];

export const MAP_CHANGBANPO: MapDef = {
  id: 'changbanpo',
  name: '长坂坡',
  topPath: CHANGBANPO_BOTTOM_PATH.map(rotate180),
  bottomPath: CHANGBANPO_BOTTOM_PATH,
  bottomBuildable: CHANGBANPO_BOTTOM_BUILDABLE,
  topBuildable: CHANGBANPO_BOTTOM_BUILDABLE.map(rotate180),
  bottomInitialUnlocked: CHANGBANPO_BOTTOM_UNLOCKED,
  topInitialUnlocked: CHANGBANPO_BOTTOM_UNLOCKED.map(rotate180),
  palette: { ...BASE_INK_PALETTE },
};

/**
 * 赤壁：8×10 严格 180° 中心对称（零 void）
 * 18 格江岸弯道勾勒出左右两处三面环路伏击半岛 (1,8) 与 (6,8)
 */
const CHIBI_BOTTOM_PATH: GridPos[] = [
  { c: 0, r: 5 },
  { c: 0, r: 6 },
  { c: 0, r: 7 },
  { c: 0, r: 8 },
  { c: 0, r: 9 },
  { c: 1, r: 9 },
  { c: 2, r: 9 },
  { c: 2, r: 8 },
  { c: 3, r: 8 },
  { c: 4, r: 8 },
  { c: 5, r: 8 },
  { c: 5, r: 9 },
  { c: 6, r: 9 },
  { c: 7, r: 9 },
  { c: 7, r: 8 },
  { c: 7, r: 7 },
  { c: 7, r: 6 },
  { c: 7, r: 5 },
];

const CHIBI_BOTTOM_BUILDABLE = buildBottomComplement(CHIBI_BOTTOM_PATH);

const CHIBI_BOTTOM_UNLOCKED: GridPos[] = [
  { c: 2, r: 6 },
  { c: 3, r: 6 },
  { c: 4, r: 6 },
  { c: 2, r: 7 },
  { c: 3, r: 7 },
  { c: 4, r: 7 },
];

export const MAP_CHIBI: MapDef = {
  id: 'chibi',
  name: '赤壁',
  topPath: CHIBI_BOTTOM_PATH.map(rotate180),
  bottomPath: CHIBI_BOTTOM_PATH,
  bottomBuildable: CHIBI_BOTTOM_BUILDABLE,
  topBuildable: CHIBI_BOTTOM_BUILDABLE.map(rotate180),
  bottomInitialUnlocked: CHIBI_BOTTOM_UNLOCKED,
  topInitialUnlocked: CHIBI_BOTTOM_UNLOCKED.map(rotate180),
  palette: { ...BASE_INK_PALETTE },
};

export const ALL_MAPS: readonly MapDef[] = [MAP_HULAOGUAN, MAP_CHANGBANPO, MAP_CHIBI];

export function getMapById(id: string): MapDef {
  return ALL_MAPS.find((m) => m.id === id) ?? MAP_HULAOGUAN;
}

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

/** 统计以逻辑坐标 (cx, cy) 为圆心、range 为半径覆盖指定半场路径的格数 */
export function countRoadCoverage(
  map: MapDef,
  side: Side,
  cx: number,
  cy: number,
  range: number,
): number {
  const path = getPath(map, side);
  let count = 0;
  for (const p of path) {
    if (Math.hypot(p.c + 0.5 - cx, p.r + 0.5 - cy) <= range + 0.02) {
      count++;
    }
  }
  return count;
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
