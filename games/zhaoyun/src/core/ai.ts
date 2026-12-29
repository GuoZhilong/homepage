import { BENCH_SIZE, BOARD_COLS, BOARD_ROWS } from './constants';
import {
  getCell,
  getRecruitCost,
  moveItem,
  previewDrop,
  recruit,
  type RngFn,
} from './engine';
import { getPath, type MapDef } from './maps';
import type { DragLocation, GameState, GridPos, Side } from './types';
import { isGoldHeroChar, resolveHeroPair } from './units';

function scoreCellNearRoad(c: number, r: number, path: GridPos[]): number {
  let score = 0;
  for (let i = 0; i < path.length; i++) {
    const d = Math.hypot(path[i].c - c, path[i].r - r);
    if (d <= 1.55) score += 3.5;
    else if (d <= 2.6) score += 1.2;
  }
  return score;
}

/** 公平 1v1 AI：与玩家共用同一套包子、全刷新征兵、单字睡觉与合将规则 */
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
  const sleepingChars: GridPos[] = [];

  for (let r = 0; r < BOARD_ROWS; r++) {
    for (let c = 0; c < BOARD_COLS; c++) {
      const cell = state.cells[r][c];
      if (cell.owner !== side) continue;
      if (cell.kind === 'locked') locked.push({ c, r });
      else if (cell.kind === 'unlocked') {
        if (!cell.occupant) unlockedEmpty.push({ c, r });
        else {
          boardOccupied.push({ c, r });
          if (cell.occupant.type === 'heroChar') sleepingChars.push({ c, r });
        }
      }
    }
  }

  // 1. 优先用铲子开离路径最近的暗格（如凸出格）
  for (let i = 0; i < BENCH_SIZE; i++) {
    if (s.bench[i]?.type === 'shovel' && locked.length > 0) {
      locked.sort((a, b) => scoreCellNearRoad(b.c, b.r, path) - scoreCellNearRoad(a.c, a.r, path));
      moveItem(state, side, { zone: 'bench', index: i }, { zone: 'board', ...locked[0] });
      return;
    }
  }

  // 2. 棋盘上已有的两个睡觉单字若能互换/靠拢直接合成名将，立刻合成
  for (let i = 0; i < sleepingChars.length; i++) {
    const aPos = sleepingChars[i];
    const aOcc = getCell(state, aPos.c, aPos.r)?.occupant;
    if (!aOcc || aOcc.type !== 'heroChar') continue;
    for (let j = i + 1; j < sleepingChars.length; j++) {
      const bPos = sleepingChars[j];
      const bOcc = getCell(state, bPos.c, bPos.r)?.occupant;
      if (!bOcc || bOcc.type !== 'heroChar') continue;
      if (!resolveHeroPair(aOcc.char, bOcc.char) && !resolveHeroPair(bOcc.char, aOcc.char)) continue;

      // 已经相邻但反序 → 直接互换
      if (aPos.r === bPos.r && Math.abs(aPos.c - bPos.c) === 1) {
        moveItem(state, side, { zone: 'board', ...aPos }, { zone: 'board', ...bPos });
        return;
      }
      // 找 b 旁边空格把 a 移过去合体
      for (const dc of [-1, 1]) {
        const target = { c: bPos.c + dc, r: bPos.r };
        const p = previewDrop(state, side, { zone: 'board', ...aPos }, { zone: 'board', ...target });
        if (p.valid && p.fuseName) {
          moveItem(state, side, { zone: 'board', ...aPos }, { zone: 'board', ...target });
          return;
        }
      }
    }
  }

  // 3. 营帐 -> 棋盘：优先直接拼出名将，其次合并升级
  for (let i = 0; i < BENCH_SIZE; i++) {
    const item = s.bench[i];
    if (!item || item.type === 'shovel') continue;
    const from: DragLocation = { zone: 'bench', index: i };

    if (item.type === 'heroChar') {
      for (const pos of unlockedEmpty) {
        const p = previewDrop(state, side, from, { zone: 'board', ...pos });
        if (p.valid && p.fuseName) {
          moveItem(state, side, from, { zone: 'board', ...pos });
          return;
        }
      }
    }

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

  // 5. 营帐内部先合出高级兵种再上阵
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

  // 6. 有空位则部署营帐中的单位：优先士兵（战力），其次保留适量的金字（避免满屏睡觉暴毙）
  if (unlockedEmpty.length > 0) {
    unlockedEmpty.sort(
      (a, b) => scoreCellNearRoad(b.c, b.r, path) - scoreCellNearRoad(a.c, a.r, path),
    );
    const soldierIdx = s.bench.findIndex((b) => b?.type === 'soldier');
    if (soldierIdx !== -1) {
      moveItem(
        state,
        side,
        { zone: 'bench', index: soldierIdx },
        { zone: 'board', ...unlockedEmpty[0] },
      );
      return;
    }

    // 至少保留 2 个战力单位后再在后排存金字，最多同时睡 3 个单字
    const activeFighters = boardOccupied.length - sleepingChars.length;
    if (activeFighters >= 2 && sleepingChars.length < 3) {
      const goldIdx = s.bench.findIndex(
        (b) => b?.type === 'heroChar' && isGoldHeroChar(b.char),
      );
      const charIdx =
        goldIdx !== -1 ? goldIdx : s.bench.findIndex((b) => b?.type === 'heroChar');
      if (charIdx !== -1) {
        // 单字放离路稍远的位置，把黄金位留给士兵和合体武将
        const backSlot = unlockedEmpty[unlockedEmpty.length - 1];
        moveItem(
          state,
          side,
          { zone: 'bench', index: charIdx },
          { zone: 'board', ...backSlot },
        );
        return;
      }
    }
  }

  // 7. 征兵刷新整排营帐（全刷新机制：即便营帐还有未拿的杂物也可以刷）
  if (s.buns >= getRecruitCost(s)) {
    recruit(state, side, rng);
  }
}
