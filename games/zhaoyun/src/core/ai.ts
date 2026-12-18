import { BENCH_SIZE, BOARD_COLS, BOARD_ROWS } from './constants';
import {
  discardItem,
  getCell,
  getRecruitCost,
  moveItem,
  previewDrop,
  recruit,
  type RngFn,
} from './engine';
import { getPath, type MapDef } from './maps';
import type { DragLocation, GameState, GridPos, Side } from './types';

function scoreCellNearRoad(c: number, r: number, path: GridPos[]): number {
  let score = 0;
  for (let i = 0; i < path.length; i++) {
    const d = Math.hypot(path[i].c - c, path[i].r - r);
    if (d <= 1.5) score += 3;
    else if (d <= 2.6) score += 1.2;
  }
  return score;
}

/** 公平 1v1 AI：与玩家共用同一套馒头、征兵费、营帐与操作接口 */
export function runAiStep(
  state: GameState,
  side: Side,
  map: MapDef,
  rng: RngFn = Math.random,
): void {
  const s = state.sides[side];
  const path = getPath(map, side);

  const locked: GridPos[] = [];
  const unlockedEmpty: GridPos[] = [];
  const boardOccupied: GridPos[] = [];

  for (let r = 0; r < BOARD_ROWS; r++) {
    for (let c = 0; c < BOARD_COLS; c++) {
      const cell = state.cells[r][c];
      if (cell.owner !== side) continue;
      if (cell.kind === 'locked') locked.push({ c, r });
      else if (cell.kind === 'unlocked') {
        if (!cell.occupant) unlockedEmpty.push({ c, r });
        else boardOccupied.push({ c, r });
      }
    }
  }

  // 1. 优先用铲子开离路径最近的暗格
  for (let i = 0; i < BENCH_SIZE; i++) {
    if (s.bench[i]?.type === 'shovel' && locked.length > 0) {
      locked.sort((a, b) => scoreCellNearRoad(b.c, b.r, path) - scoreCellNearRoad(a.c, a.r, path));
      moveItem(state, side, { zone: 'bench', index: i }, { zone: 'board', ...locked[0] });
      return;
    }
  }

  // 2. 若有反序的 2×1 杂牌将互换后能变金/紫，直接翻转
  for (const h of state.heroes.values()) {
    if (h.side !== side || h.rarity === 'gold') continue;
    const p = previewDrop(state, side, { zone: 'board', c: h.c, r: h.r }, { zone: 'board', c: h.c + 1, r: h.r });
    if (p.valid && (p.fuseRarity === 'gold' || (p.fuseRarity === 'purple' && h.rarity === 'blue'))) {
      moveItem(state, side, { zone: 'board', c: h.c, r: h.r }, { zone: 'board', c: h.c + 1, r: h.r });
      return;
    }
  }

  // 3. 备战席 -> 棋盘 合成或拼出金/紫名将
  for (let i = 0; i < BENCH_SIZE; i++) {
    const item = s.bench[i];
    if (!item || item.type === 'shovel') continue;
    const from: DragLocation = { zone: 'bench', index: i };

    // 拼出金/紫名将
    if (item.type === 'heroChar') {
      for (const pos of unlockedEmpty) {
        const p = previewDrop(state, side, from, { zone: 'board', ...pos });
        if (p.valid && (p.fuseRarity === 'gold' || p.fuseRarity === 'purple')) {
          moveItem(state, side, from, { zone: 'board', ...pos });
          return;
        }
      }
    }

    // 与棋盘已有单位合并升级
    for (const pos of boardOccupied) {
      const p = previewDrop(state, side, from, { zone: 'board', ...pos });
      if (p.valid && p.action === 'merge') {
        moveItem(state, side, from, { zone: 'board', ...pos });
        return;
      }
    }
  }

  // 4. 棋盘内部合并（保留更靠路的格）
  boardOccupied.sort(
    (a, b) => scoreCellNearRoad(a.c, a.r, path) - scoreCellNearRoad(b.c, b.r, path),
  );
  for (let i = 0; i < boardOccupied.length; i++) {
    const from: DragLocation = { zone: 'board', ...boardOccupied[i] };
    const fromCell = getCell(state, boardOccupied[i].c, boardOccupied[i].r);
    if (fromCell?.occupant?.type === 'heroRef') continue;
    for (let j = boardOccupied.length - 1; j > i; j--) {
      const to: DragLocation = { zone: 'board', ...boardOccupied[j] };
      const p = previewDrop(state, side, from, to);
      if (p.valid && p.action === 'merge') {
        moveItem(state, side, from, to);
        return;
      }
    }
  }

  // 5. 备战席内部合并
  for (let i = 0; i < BENCH_SIZE; i++) {
    if (!s.bench[i]) continue;
    for (let j = i + 1; j < BENCH_SIZE; j++) {
      if (!s.bench[j]) continue;
      const p = previewDrop(state, side, { zone: 'bench', index: j }, { zone: 'bench', index: i });
      if (p.valid && p.action === 'merge') {
        moveItem(state, side, { zone: 'bench', index: j }, { zone: 'bench', index: i });
        return;
      }
    }
  }

  // 6. 有空位则部署备战席单位（优先基础兵种，再武将单字）
  if (unlockedEmpty.length > 0) {
    unlockedEmpty.sort(
      (a, b) => scoreCellNearRoad(b.c, b.r, path) - scoreCellNearRoad(a.c, a.r, path),
    );
    const pickIdx =
      s.bench.findIndex((b) => b?.type === 'soldier') !== -1
        ? s.bench.findIndex((b) => b?.type === 'soldier')
        : s.bench.findIndex((b) => b?.type === 'heroChar');
    if (pickIdx !== -1) {
      moveItem(
        state,
        side,
        { zone: 'bench', index: pickIdx },
        { zone: 'board', ...unlockedEmpty[0] },
      );
      return;
    }
  }

  // 7. 馒头够且有空槽 → 征兵
  const hasBenchSpace = s.bench.some((b) => b === null);
  if (hasBenchSpace && s.buns >= getRecruitCost(s)) {
    recruit(state, side, rng);
    return;
  }

  // 8. 彻底卡满（无空位且无空槽）→ 遣散备战席最低级单字或 1 级兵腾位置
  if (!hasBenchSpace && unlockedEmpty.length === 0 && s.buns >= getRecruitCost(s) * 1.4) {
    let victim = s.bench.findIndex((b) => b?.type === 'heroChar' && b.level === 1);
    if (victim === -1) victim = s.bench.findIndex((b) => b?.type === 'soldier' && b.level === 1);
    if (victim !== -1) {
      discardItem(state, side, { zone: 'bench', index: victim });
    }
  }
}
