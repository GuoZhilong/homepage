import { BENCH_SIZE, BOARD_COLS, BOARD_ROWS, MAX_HERO_LEVEL, MAX_SOLDIER_LEVEL } from './constants';
import {
  applyBrushRewrite,
  applyDivineTalisman,
  canUseDivineTalisman,
  canUseTactical,
  getBrushOptions,
  getCell,
  getRecruitCost,
  moveItem,
  previewDrop,
  recruit,
  useTactical,
  type RngFn,
} from './engine';
import { getPath, type MapDef } from './maps';
import type { DragLocation, GameState, GridPos, Side, SoldierKind } from './types';
import { isGoldHeroChar, resolveHeroPair, SOLDIER_STATS } from './units';

/** 统计从 (c, r) 出发，在给定半径内覆盖的路格数量（带少量靠近阿斗方向的权重） */
function roadCoverageScore(c: number, r: number, range: number, path: GridPos[]): number {
  let score = 0;
  for (let i = 0; i < path.length; i++) {
    const d = Math.hypot(path[i].c - c, path[i].r - r);
    if (d <= range + 0.02) {
      // 稍偏好靠近中后段与转角拦截点
      score += 1 + (i / path.length) * 0.15;
    }
  }
  return score;
}

/** 正交紧邻路格数（凸出格被 U 形环道三面包围 = 3，普通拐角 = 2，直边 = 1） */
function orthogonalRoadNeighbors(c: number, r: number, path: GridPos[]): number {
  let count = 0;
  for (let i = 0; i < path.length; i++) {
    if (Math.abs(path[i].c - c) + Math.abs(path[i].r - r) === 1) count++;
  }
  return count;
}

/** 铲子开垦评分：优先开三面临路的凸出格（8×10 顶部 (3,1) / 底部 (4,8)，刀半径 1.5 覆 5 格）、外围角点及边角伏击位（顶部 (0,0),(1,0),(5,0),(6,0),(7,0)） */
function scoreLockedForShovel(c: number, r: number, path: GridPos[]): number {
  const close5 = roadCoverageScore(c, r, 1.5, path);
  const aoeCov = roadCoverageScore(c, r, 1.85, path);
  const ortho = orthogonalRoadNeighbors(c, r, path);
  return close5 * 5.0 + ortho * 6.0 + aoeCov * 1.4;
}

/** 按兵种角色给阵地打分：刀/骑抢凸出格与多路转角，枪找直线与高覆路格，弓安心坐中后排 */
function scoreCellForSoldier(kind: SoldierKind, c: number, r: number, path: GridPos[]): number {
  const range = SOLDIER_STATS[kind].range;
  const cov = roadCoverageScore(c, r, range, path);
  const closeCov = roadCoverageScore(c, r, 1.5, path);
  const ortho = orthogonalRoadNeighbors(c, r, path);

  if (kind === '刀') {
    // 刀（半径 1.5）最渴求三面临路的凸出格 (5 格覆盖 + 3 正交邻路) 与转角
    return closeCov * 10 + ortho * 12 + cov;
  }
  if (kind === '骑') {
    // 骑（360° AoE，半径 1.85）优先最大覆盖路格数的多面受敌位
    return cov * 6 + closeCov * 2 + ortho * 4;
  }
  if (kind === '枪') {
    // 枪（直线贯穿）偏爱与长直路同行/同列的高覆盖点
    let aligned = 0;
    for (const p of path) {
      if (p.c === c || p.r === r) aligned += 0.18;
    }
    return cov * 4 + aligned;
  }
  // 弓（大射程 3.5）：避免霸占 刀/骑 的凸出黄金位，优先内圈高覆盖格
  return cov * 2.4 - closeCov * 2.2 - ortho * 4;
}

/** 单字睡觉/候补位：尽量靠近其它空格便于合体，同时避开前排凸出位 */
function scoreCellForSleepingChar(
  state: GameState,
  side: Side,
  c: number,
  r: number,
  path: GridPos[],
): number {
  let score = -roadCoverageScore(c, r, 1.5, path) * 2.5;
  for (const dc of [-1, 1]) {
    const nb = getCell(state, c + dc, r);
    if (nb && nb.owner === side && nb.kind === 'unlocked') {
      if (!nb.occupant) score += 2.2;
      else if (nb.occupant.type === 'heroChar') score += 0.6;
    }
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
  const peasants: GridPos[] = [];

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
          else if (cell.occupant.type === 'peasant') peasants.push({ c, r });
        }
      }
    }
  }

  // 0.5 金铲战术就绪且场上仍有未开垦暗格时，优先以金铲开垦最高价值暗格
  if (canUseTactical(state, side, 'goldShovel')) {
    useTactical(state, side, 'goldShovel', map);
    return;
  }

  // 1. 优先用铲子开离路径最近、覆盖路格最多的暗格（8×10 顶部优先开凸出格 (3,1)，其次拐角与顶边 (1,0)/(5,0) 等）
  for (let i = 0; i < BENCH_SIZE; i++) {
    if (s.bench[i]?.type === 'shovel' && locked.length > 0) {
      locked.sort((a, b) => scoreLockedForShovel(b.c, b.r, path) - scoreLockedForShovel(a.c, a.r, path));
      moveItem(state, side, { zone: 'bench', index: i }, { zone: 'board', ...locked[0] });
      return;
    }
  }

  // 2. 棋盘上已有的两个睡觉单字若能互换/靠拢直接合成名将，立刻合成（优先金将）
  let bestBoardFuse: { from: GridPos; to: GridPos; rank: number } | null = null;
  for (let i = 0; i < sleepingChars.length; i++) {
    const aPos = sleepingChars[i];
    const aOcc = getCell(state, aPos.c, aPos.r)?.occupant;
    if (!aOcc || aOcc.type !== 'heroChar') continue;
    for (let j = i + 1; j < sleepingChars.length; j++) {
      const bPos = sleepingChars[j];
      const bOcc = getCell(state, bPos.c, bPos.r)?.occupant;
      if (!bOcc || bOcc.type !== 'heroChar') continue;
      const fwd = resolveHeroPair(aOcc.char, bOcc.char);
      const rev = resolveHeroPair(bOcc.char, aOcc.char);
      const recipe = fwd ?? rev;
      if (!recipe) continue;
      const rank = recipe.rarity === 'gold' ? 2 : 1;

      if (aPos.r === bPos.r && Math.abs(aPos.c - bPos.c) === 1) {
        if (!bestBoardFuse || rank > bestBoardFuse.rank) {
          bestBoardFuse = { from: aPos, to: bPos, rank };
        }
        continue;
      }
      for (const dc of [-1, 1]) {
        const target = { c: bPos.c + dc, r: bPos.r };
        const p = previewDrop(state, side, { zone: 'board', ...aPos }, { zone: 'board', ...target });
        if (p.valid && p.fuseName) {
          const rScore = p.fuseRarity === 'gold' ? 2 : 1;
          if (!bestBoardFuse || rScore > bestBoardFuse.rank) {
            bestBoardFuse = { from: aPos, to: target, rank: rScore };
          }
        }
      }
    }
  }
  if (bestBoardFuse) {
    moveItem(
      state,
      side,
      { zone: 'board', ...bestBoardFuse.from },
      { zone: 'board', ...bestBoardFuse.to },
    );
    return;
  }

  // 2.5 主动道具：神兵符（优先升级未满级合体武将，其次最高级兵种）与改字笔（相邻睡觉单字无法合将时改写凑对）
  if (state.features.talisman && s.talismanCharge >= 1) {
    let bestHeroLoc: { c: number; r: number; score: number } | null = null;
    for (const h of state.heroes.values()) {
      if (h.side !== side || h.level >= MAX_HERO_LEVEL) continue;
      const loc: DragLocation = { zone: 'board', c: h.c, r: h.r };
      if (!canUseDivineTalisman(state, side, loc)) continue;
      const score = (h.rarity === 'gold' ? 100 : 50) + h.level * 10 + roadCoverageScore(h.c, h.r, 2.5, path);
      if (!bestHeroLoc || score > bestHeroLoc.score) {
        bestHeroLoc = { c: h.c, r: h.r, score };
      }
    }
    if (bestHeroLoc) {
      applyDivineTalisman(state, side, { zone: 'board', c: bestHeroLoc.c, r: bestHeroLoc.r });
      return;
    }

    let bestSoldierLoc: { c: number; r: number; score: number } | null = null;
    for (const pos of boardOccupied) {
      const occ = getCell(state, pos.c, pos.r)?.occupant;
      if (!occ || occ.type !== 'soldier' || occ.level >= MAX_SOLDIER_LEVEL) continue;
      const loc: DragLocation = { zone: 'board', c: pos.c, r: pos.r };
      if (!canUseDivineTalisman(state, side, loc)) continue;
      const score = occ.level * 100 + scoreCellForSoldier(occ.kind, pos.c, pos.r, path);
      if (!bestSoldierLoc || score > bestSoldierLoc.score) {
        bestSoldierLoc = { c: pos.c, r: pos.r, score };
      }
    }
    if (bestSoldierLoc) {
      applyDivineTalisman(state, side, { zone: 'board', c: bestSoldierLoc.c, r: bestSoldierLoc.r });
      return;
    }
  }

  if (state.features.brush && s.brushCharge >= 1 && sleepingChars.length >= 2) {
    let bestRewrite: { pos: GridPos; value: string; score: number } | null = null;
    for (const pos of sleepingChars) {
      const leftNb = getCell(state, pos.c - 1, pos.r);
      const rightNb = getCell(state, pos.c + 1, pos.r);
      const leftChar =
        leftNb && leftNb.owner === side && leftNb.occupant?.type === 'heroChar'
          ? leftNb.occupant.char
          : null;
      const rightChar =
        rightNb && rightNb.owner === side && rightNb.occupant?.type === 'heroChar'
          ? rightNb.occupant.char
          : null;
      if (!leftChar && !rightChar) continue;

      const options = getBrushOptions(state, side, { zone: 'board', ...pos });
      for (const opt of options) {
        const fuseLeft = leftChar ? resolveHeroPair(leftChar, opt.value) : null;
        const fuseRight = rightChar ? resolveHeroPair(opt.value, rightChar) : null;
        const fuse = fuseLeft ?? fuseRight;
        if (!fuse) continue;
        const score = fuse.rarity === 'gold' ? 200 : 100;
        if (!bestRewrite || score > bestRewrite.score) {
          bestRewrite = { pos, value: opt.value, score };
        }
      }
    }
    if (bestRewrite) {
      applyBrushRewrite(state, side, { zone: 'board', ...bestRewrite.pos }, bestRewrite.value);
      return;
    }
  }

  // 2.6 局内 PvP 战术（与玩家共享同一冷却：陷阱 / 练兵符 / 攻速符 / 砚台）
  if (state.phase === 'battle') {
    const ownEnemies = state.enemies.filter((e) => e.side === side && e.hp > 0);
    if (
      canUseTactical(state, side, 'trap') &&
      !state.traps.some((t) => t.side === side) &&
      ownEnemies.some((e) => e.pathDist >= 5)
    ) {
      useTactical(state, side, 'trap', map, undefined, rng);
      return;
    }
    if (canUseTactical(state, side, 'drill')) {
      useTactical(state, side, 'drill', map, undefined, rng);
      return;
    }
    if (canUseTactical(state, side, 'haste') && ownEnemies.length >= 3) {
      useTactical(state, side, 'haste', map, undefined, rng);
      return;
    }
    if (canUseTactical(state, side, 'inkSpill')) {
      const oppSide: Side = side === 'top' ? 'bottom' : 'top';
      let oppFighters = 0;
      for (const h of state.heroes.values()) {
        if (h.side === oppSide) oppFighters++;
      }
      for (let r = 0; r < BOARD_ROWS; r++) {
        for (let c = 0; c < BOARD_COLS; c++) {
          const cell = state.cells[r][c];
          if (cell.owner === oppSide && cell.occupant?.type === 'soldier') oppFighters++;
        }
      }
      if (oppFighters >= 3) {
        useTactical(state, side, 'inkSpill', map, undefined, rng);
        return;
      }
    }
  }

  // 3. 营帐 -> 棋盘：优先直接拼出名将（金将 > 紫将），其次合并升级
  let bestBenchFuse: { fromIdx: number; to: GridPos; score: number } | null = null;
  for (let i = 0; i < BENCH_SIZE; i++) {
    const item = s.bench[i];
    if (!item || item.type !== 'heroChar') continue;
    const from: DragLocation = { zone: 'bench', index: i };
    for (const pos of unlockedEmpty) {
      const p = previewDrop(state, side, from, { zone: 'board', ...pos });
      if (p.valid && p.fuseName) {
        const score = (p.fuseRarity === 'gold' ? 100 : 50) + roadCoverageScore(pos.c, pos.r, 2.4, path);
        if (!bestBenchFuse || score > bestBenchFuse.score) {
          bestBenchFuse = { fromIdx: i, to: pos, score };
        }
      }
    }
  }
  if (bestBenchFuse) {
    moveItem(
      state,
      side,
      { zone: 'bench', index: bestBenchFuse.fromIdx },
      { zone: 'board', ...bestBenchFuse.to },
    );
    return;
  }

  for (let i = 0; i < BENCH_SIZE; i++) {
    const item = s.bench[i];
    if (!item || item.type === 'shovel') continue;
    const from: DragLocation = { zone: 'bench', index: i };
    for (const pos of boardOccupied) {
      const p = previewDrop(state, side, from, { zone: 'board', ...pos });
      if (p.valid && p.action === 'merge') {
        moveItem(state, side, from, { zone: 'board', ...pos });
        return;
      }
    }
  }

  // 4. 棋盘内部合并（保留更适合该兵种的站位）
  for (let i = 0; i < boardOccupied.length; i++) {
    const aPos = boardOccupied[i];
    const aOcc = getCell(state, aPos.c, aPos.r)?.occupant;
    if (!aOcc || aOcc.type === 'heroRef') continue;
    for (let j = i + 1; j < boardOccupied.length; j++) {
      const bPos = boardOccupied[j];
      const bOcc = getCell(state, bPos.c, bPos.r)?.occupant;
      if (!bOcc || bOcc.type === 'heroRef') continue;
      const p = previewDrop(state, side, { zone: 'board', ...aPos }, { zone: 'board', ...bPos });
      if (!p.valid || p.action !== 'merge') continue;

      const scoreA =
        aOcc.type === 'soldier'
          ? scoreCellForSoldier(aOcc.kind, aPos.c, aPos.r, path)
          : scoreCellForSleepingChar(state, side, aPos.c, aPos.r, path);
      const scoreB =
        bOcc.type === 'soldier'
          ? scoreCellForSoldier(bOcc.kind, bPos.c, bPos.r, path)
          : scoreCellForSleepingChar(state, side, bPos.c, bPos.r, path);

      if (scoreA > scoreB) {
        moveItem(state, side, { zone: 'board', ...bPos }, { zone: 'board', ...aPos });
      } else {
        moveItem(state, side, { zone: 'board', ...aPos }, { zone: 'board', ...bPos });
      }
      return;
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

  // 6. 有空位则按兵种定位部署营帐中的单位：刀/骑放凸出与多路角，弓放安全内格
  if (unlockedEmpty.length > 0) {
    // 优先部署近战核心（刀/骑）抢占凸出格与角点，其次枪/弓
    const soldierIndices: number[] = [];
    for (let i = 0; i < BENCH_SIZE; i++) {
      if (s.bench[i]?.type === 'soldier') soldierIndices.push(i);
    }
    if (soldierIndices.length > 0) {
      let bestPick: { idx: number; pos: GridPos; score: number } | null = null;
      for (const idx of soldierIndices) {
        const sol = s.bench[idx];
        if (!sol || sol.type !== 'soldier') continue;
        for (const pos of unlockedEmpty) {
          const score = scoreCellForSoldier(sol.kind, pos.c, pos.r, path) + sol.level * 1.5;
          if (!bestPick || score > bestPick.score) {
            bestPick = { idx, pos, score };
          }
        }
      }
      if (bestPick) {
        moveItem(
          state,
          side,
          { zone: 'bench', index: bestPick.idx },
          { zone: 'board', ...bestPick.pos },
        );
        return;
      }
    }

    // 至少保留 2 个战力单位后再在后排部署「农」（最多 2 个）或存金字（最多 3 个）
    const activeFighters = boardOccupied.length - sleepingChars.length - peasants.length;
    if (activeFighters >= 2 && peasants.length < 2) {
      const peasantIdx = s.bench.findIndex((b) => b?.type === 'peasant');
      if (peasantIdx !== -1) {
        unlockedEmpty.sort(
          (a, b) =>
            roadCoverageScore(a.c, a.r, 1.5, path) - roadCoverageScore(b.c, b.r, 1.5, path),
        );
        moveItem(
          state,
          side,
          { zone: 'bench', index: peasantIdx },
          { zone: 'board', ...unlockedEmpty[0] },
        );
        return;
      }
    }

    if (activeFighters >= 2 && sleepingChars.length < 3) {
      const goldIdx = s.bench.findIndex(
        (b) => b?.type === 'heroChar' && isGoldHeroChar(b.char),
      );
      const charIdx =
        goldIdx !== -1 ? goldIdx : s.bench.findIndex((b) => b?.type === 'heroChar');
      if (charIdx !== -1) {
        unlockedEmpty.sort(
          (a, b) =>
            scoreCellForSleepingChar(state, side, b.c, b.r, path) -
            scoreCellForSleepingChar(state, side, a.c, a.r, path),
        );
        moveItem(
          state,
          side,
          { zone: 'bench', index: charIdx },
          { zone: 'board', ...unlockedEmpty[0] },
        );
        return;
      }
    }
  }

  // 7. 智能换位：若凸出格或高覆盖位被「弓」/睡觉单字占据，而内圈有「刀」/「骑」，则互换优化输出
  let bestSwap: { from: GridPos; to: GridPos; gain: number } | null = null;
  for (let i = 0; i < boardOccupied.length; i++) {
    const aPos = boardOccupied[i];
    const aOcc = getCell(state, aPos.c, aPos.r)?.occupant;
    if (!aOcc || aOcc.type !== 'soldier') continue;
    if (aOcc.kind !== '刀' && aOcc.kind !== '骑') continue;
    const aCur = scoreCellForSoldier(aOcc.kind, aPos.c, aPos.r, path);

    for (let j = 0; j < boardOccupied.length; j++) {
      if (i === j) continue;
      const bPos = boardOccupied[j];
      const bOcc = getCell(state, bPos.c, bPos.r)?.occupant;
      if (!bOcc || bOcc.type === 'heroRef') continue;
      if (bOcc.type === 'soldier' && (bOcc.kind === '刀' || bOcc.kind === '骑')) continue;

      const aNew = scoreCellForSoldier(aOcc.kind, bPos.c, bPos.r, path);
      const bCur =
        bOcc.type === 'soldier'
          ? scoreCellForSoldier(bOcc.kind, bPos.c, bPos.r, path)
          : scoreCellForSleepingChar(state, side, bPos.c, bPos.r, path);
      const bNew =
        bOcc.type === 'soldier'
          ? scoreCellForSoldier(bOcc.kind, aPos.c, aPos.r, path)
          : scoreCellForSleepingChar(state, side, aPos.c, aPos.r, path);
      const gain = aNew + bNew - (aCur + bCur);
      if (gain > 8 && (!bestSwap || gain > bestSwap.gain)) {
        bestSwap = { from: aPos, to: bPos, gain };
      }
    }
  }
  if (bestSwap) {
    moveItem(state, side, { zone: 'board', ...bestSwap.from }, { zone: 'board', ...bestSwap.to });
    return;
  }

  // 8. 征兵刷新整排营帐（全刷新机制：即便营帐还有未拿的杂物也可以刷）
  if (s.buns >= getRecruitCost(s)) {
    recruit(state, side, rng);
  }
}
