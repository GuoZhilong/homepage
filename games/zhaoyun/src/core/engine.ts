import { waveBossHp, waveEnemyCount, waveMinionHp } from './balance';
import {
  AI_THINK_INTERVAL_SEC,
  BENCH_SIZE,
  BOARD_COLS,
  BOARD_ROWS,
  BOSS_KILL_BUNS,
  DISCARD_REFUND_BUNS,
  HEART_LOSS_BUN_BONUS,
  INITIAL_BUNS,
  INITIAL_HEARTS,
  MAX_UNIT_LEVEL,
  MINION_KILL_BUNS,
  PASSIVE_BUN_INTERVAL_SEC,
  RECRUIT_BASE_COST,
  RECRUIT_COST_STEP,
  RECRUIT_WEIGHTS,
  WAVE_CLEAR_DELAY_SEC,
  WAVE_DURATION_SEC,
} from './constants';
import { buildBoardCells, getPathLength, MAP_JULU, samplePath, type MapDef } from './maps';
import type {
  BenchItem,
  BoardCell,
  DragLocation,
  DragPreview,
  Enemy,
  GameState,
  GridPos,
  HeroCharItem,
  HeroRarity,
  HeroUnit,
  ShovelItem,
  Side,
  SideState,
  SoldierItem,
  SpawnEntry,
} from './types';
import {
  HERO_CHAR_POOL,
  heroCooldown,
  heroDamage,
  heroLevel,
  resolveHeroPair,
  singleCharDamage,
  SOLDIER_KINDS,
  SOLDIER_STATS,
  soldierCooldown,
  soldierDamage,
} from './units';

export type RngFn = () => number;

const BOSS_NAMES = ['张宝', '张梁', '张角', '董卓', '华雄', '吕布'];

function createSideState(side: Side): SideState {
  return {
    side,
    hearts: INITIAL_HEARTS,
    maxHearts: INITIAL_HEARTS,
    buns: INITIAL_BUNS,
    recruitCount: 0,
    bench: Array.from({ length: BENCH_SIZE }, () => null),
    hasteTimer: 0,
    hasteMult: 1,
    dangerPulse: 0,
    goalHitFlash: 0,
    speechBubble: null,
    passiveBunTimer: 0,
    aiTimer: AI_THINK_INTERVAL_SEC * 0.6,
  };
}

export function createGameState(map: MapDef = MAP_JULU): GameState {
  const state: GameState = {
    mapId: map.id,
    mapName: map.name,
    time: 0,
    wave: 0,
    waveTimer: 1.0,
    spawnQueue: [],
    spawnElapsed: 0,
    paused: false,
    winner: null,
    nextId: 1,
    cells: buildBoardCells(map),
    heroes: new Map(),
    enemies: [],
    projectiles: [],
    effects: [],
    texts: [],
    sides: {
      top: createSideState('top'),
      bottom: createSideState('bottom'),
    },
    toast: null,
    screenShake: 0,
  };
  return state;
}

export function allocId(state: GameState): number {
  return state.nextId++;
}

export function getRecruitCost(sideState: SideState): number {
  return RECRUIT_BASE_COST + sideState.recruitCount * RECRUIT_COST_STEP;
}

export function setToast(state: GameState, text: string, duration = 1.4): void {
  state.toast = { text, timer: duration };
}

export function inBounds(c: number, r: number): boolean {
  return c >= 0 && c < BOARD_COLS && r >= 0 && r < BOARD_ROWS;
}

export function getCell(state: GameState, c: number, r: number): BoardCell | null {
  return inBounds(c, r) ? state.cells[r][c] : null;
}

export function countLockedCells(state: GameState, side: Side): number {
  let n = 0;
  for (let r = 0; r < BOARD_ROWS; r++) {
    for (let c = 0; c < BOARD_COLS; c++) {
      const cell = state.cells[r][c];
      if (cell.owner === side && cell.kind === 'locked') n++;
    }
  }
  return n;
}

function makeSoldier(state: GameState, kind: SoldierItem['kind'], level = 1): SoldierItem {
  return {
    id: allocId(state),
    type: 'soldier',
    kind,
    level,
    atkTimer: 0,
    morph: 0,
    aimAngle: -Math.PI / 2,
  };
}

function makeHeroChar(state: GameState, char: string, level = 1): HeroCharItem {
  return {
    id: allocId(state),
    type: 'heroChar',
    char,
    level,
    atkTimer: 0,
    morph: 0,
    aimAngle: -Math.PI / 2,
  };
}

function makeShovel(state: GameState): ShovelItem {
  return { id: allocId(state), type: 'shovel' };
}

function pickWeightedHeroChar(rng: RngFn): string {
  const total = HERO_CHAR_POOL.reduce((s, e) => s + e.weight, 0);
  let roll = rng() * total;
  for (const e of HERO_CHAR_POOL) {
    roll -= e.weight;
    if (roll <= 0) return e.char;
  }
  return HERO_CHAR_POOL[HERO_CHAR_POOL.length - 1].char;
}

export function recruit(state: GameState, side: Side, rng: RngFn = Math.random): BenchItem[] {
  if (state.paused || state.winner) return [];
  const s = state.sides[side];
  const emptyIndices: number[] = [];
  let shovelsInBench = 0;
  for (let i = 0; i < BENCH_SIZE; i++) {
    const b = s.bench[i];
    if (b === null) emptyIndices.push(i);
    else if (b.type === 'shovel') shovelsInBench++;
  }
  if (emptyIndices.length === 0) {
    if (side === 'bottom') setToast(state, '营帐已满，请先部署或合并');
    return [];
  }
  const cost = getRecruitCost(s);
  if (s.buns < cost) {
    if (side === 'bottom') setToast(state, `馒头不足（需 ${cost}）`);
    return [];
  }

  s.buns -= cost;
  s.recruitCount += 1;

  const lockedCount = countLockedCells(state, side);
  const created: BenchItem[] = [];

  for (const idx of emptyIndices) {
    const needShovel = shovelsInBench < lockedCount;
    const wSoldier = RECRUIT_WEIGHTS.soldier;
    const wHero = RECRUIT_WEIGHTS.heroChar;
    const wShovel = needShovel ? RECRUIT_WEIGHTS.shovel : 0;
    const roll = rng() * (wSoldier + wHero + wShovel);

    let item: BenchItem;
    if (roll < wSoldier) {
      const kind = SOLDIER_KINDS[Math.floor(rng() * SOLDIER_KINDS.length) % SOLDIER_KINDS.length];
      item = makeSoldier(state, kind, 1);
    } else if (roll < wSoldier + wHero) {
      item = makeHeroChar(state, pickWeightedHeroChar(rng), 1);
    } else {
      item = makeShovel(state);
      shovelsInBench++;
    }

    s.bench[idx] = item;
    created.push(item);
  }

  return created;
}

function sameLocation(a: DragLocation, b: DragLocation): boolean {
  if (a.zone !== b.zone) return false;
  if (a.zone === 'bench' && b.zone === 'bench') return a.index === b.index;
  if (a.zone === 'board' && b.zone === 'board') return a.c === b.c && a.r === b.r;
  return false;
}

/** 读取被拖起槽位的独立物品（若拖起的是 2×1 武将的某一半，返回对应单字副本） */
export function peekDraggedItem(
  state: GameState,
  side: Side,
  loc: DragLocation,
): BenchItem | null {
  if (loc.zone === 'bench') {
    if (loc.index < 0 || loc.index >= BENCH_SIZE) return null;
    return state.sides[side].bench[loc.index];
  }
  const cell = getCell(state, loc.c, loc.r);
  if (!cell || cell.owner !== side || !cell.occupant) return null;
  if (cell.occupant.type === 'heroRef') {
    const h = state.heroes.get(cell.occupant.heroId);
    if (!h) return null;
    const isLeft = cell.occupant.half === 'left';
    return {
      id: -1,
      type: 'heroChar',
      char: isLeft ? h.leftChar : h.rightChar,
      level: isLeft ? h.leftLevel : h.rightLevel,
      atkTimer: 0,
      morph: 0,
      aimAngle: h.aimAngle,
    };
  }
  return cell.occupant;
}

function rarityRank(r: HeroRarity): number {
  return r === 'gold' ? 3 : r === 'purple' ? 2 : 1;
}

function checkFusePreview(
  state: GameState,
  side: Side,
  c: number,
  r: number,
  char: string,
  ignorePos?: GridPos,
): { rarity: HeroRarity; name: string } | undefined {
  let best: { rarity: HeroRarity; name: string } | undefined;
  const check = (leftChar: string, rightChar: string) => {
    const res = resolveHeroPair(leftChar, rightChar);
    if (!best || rarityRank(res.rarity) > rarityRank(best.rarity)) {
      best = { rarity: res.rarity, name: res.name };
    }
  };
  const leftCell = getCell(state, c - 1, r);
  if (
    leftCell &&
    leftCell.owner === side &&
    leftCell.kind === 'unlocked' &&
    leftCell.occupant?.type === 'heroChar' &&
    (!ignorePos || ignorePos.c !== c - 1 || ignorePos.r !== r)
  ) {
    check(leftCell.occupant.char, char);
  }
  const rightCell = getCell(state, c + 1, r);
  if (
    rightCell &&
    rightCell.owner === side &&
    rightCell.kind === 'unlocked' &&
    rightCell.occupant?.type === 'heroChar' &&
    (!ignorePos || ignorePos.c !== c + 1 || ignorePos.r !== r)
  ) {
    check(char, rightCell.occupant.char);
  }
  return best;
}

export function previewDrop(
  state: GameState,
  side: Side,
  from: DragLocation,
  to: DragLocation,
): DragPreview {
  if (sameLocation(from, to)) return { valid: false, action: 'invalid' };
  const src = peekDraggedItem(state, side, from);
  if (!src) return { valid: false, action: 'invalid' };

  if (to.zone === 'bench') {
    if (to.index < 0 || to.index >= BENCH_SIZE) return { valid: false, action: 'invalid' };
    const dst = state.sides[side].bench[to.index];
    if (!dst) return { valid: true, action: 'move' };
    if (canMergeItems(src, dst)) return { valid: true, action: 'merge' };
    // 铲子不能被互换到棋盘格子上
    if (from.zone === 'board' && dst.type === 'shovel') return { valid: false, action: 'invalid' };
    return { valid: true, action: 'swap' };
  }

  const cell = getCell(state, to.c, to.r);
  if (!cell || cell.owner !== side) return { valid: false, action: 'invalid' };

  if (src.type === 'shovel') {
    return cell.kind === 'locked'
      ? { valid: true, action: 'unlock' }
      : { valid: false, action: 'invalid' };
  }

  if (cell.kind !== 'unlocked') return { valid: false, action: 'invalid' };

  const ignorePos = from.zone === 'board' ? { c: from.c, r: from.r } : undefined;

  if (!cell.occupant) {
    const fuse =
      src.type === 'heroChar' ? checkFusePreview(state, side, to.c, to.r, src.char, ignorePos) : undefined;
    return { valid: true, action: 'move', fuseRarity: fuse?.rarity, fuseName: fuse?.name };
  }

  if (cell.occupant.type === 'heroRef') {
    const h = state.heroes.get(cell.occupant.heroId);
    if (!h) return { valid: false, action: 'invalid' };
    // 拖到同一武将的另一半：互换左右顺序（如 云赵 → 赵云）
    if (from.zone === 'board') {
      const srcCell = getCell(state, from.c, from.r);
      if (srcCell?.occupant?.type === 'heroRef' && srcCell.occupant.heroId === h.id) {
        const swapped = resolveHeroPair(h.rightChar, h.leftChar);
        return { valid: true, action: 'swap', fuseRarity: swapped.rarity, fuseName: swapped.name };
      }
    }
    const isLeft = cell.occupant.half === 'left';
    const targetChar = isLeft ? h.leftChar : h.rightChar;
    const targetLv = isLeft ? h.leftLevel : h.rightLevel;
    if (src.type === 'heroChar' && src.char === targetChar && src.level === targetLv && targetLv < MAX_UNIT_LEVEL) {
      return { valid: true, action: 'merge' };
    }
    return { valid: true, action: 'swap' };
  }

  if (canMergeItems(src, cell.occupant)) {
    return { valid: true, action: 'merge' };
  }
  return { valid: true, action: 'swap' };
}

function canMergeItems(a: BenchItem, b: BenchItem): boolean {
  if (a.type === 'soldier' && b.type === 'soldier') {
    return a.kind === b.kind && a.level === b.level && a.level < MAX_UNIT_LEVEL;
  }
  if (a.type === 'heroChar' && b.type === 'heroChar') {
    return a.char === b.char && a.level === b.level && a.level < MAX_UNIT_LEVEL;
  }
  return false;
}

/** 拆散一个 2×1 武将，保留两半各自原始等级 */
function splitHero(state: GameState, heroId: number): void {
  const h = state.heroes.get(heroId);
  if (!h) return;
  const leftCell = getCell(state, h.c, h.r);
  const rightCell = getCell(state, h.c + 1, h.r);
  if (leftCell && leftCell.occupant?.type === 'heroRef' && leftCell.occupant.heroId === heroId) {
    leftCell.occupant = makeHeroChar(state, h.leftChar, h.leftLevel);
  }
  if (rightCell && rightCell.occupant?.type === 'heroRef' && rightCell.occupant.heroId === heroId) {
    rightCell.occupant = makeHeroChar(state, h.rightChar, h.rightLevel);
  }
  state.heroes.delete(heroId);
}

function takeFromLocation(state: GameState, side: Side, loc: DragLocation): BenchItem | null {
  if (loc.zone === 'bench') {
    const item = state.sides[side].bench[loc.index];
    state.sides[side].bench[loc.index] = null;
    return item;
  }
  const cell = getCell(state, loc.c, loc.r);
  if (!cell || !cell.occupant) return null;
  if (cell.occupant.type === 'heroRef') {
    splitHero(state, cell.occupant.heroId);
  }
  const occ = cell.occupant;
  if (!occ || occ.type === 'heroRef') return null;
  cell.occupant = null;
  return occ;
}

function putAtLocation(state: GameState, side: Side, loc: DragLocation, item: BenchItem): void {
  if (loc.zone === 'bench') {
    state.sides[side].bench[loc.index] = item;
    return;
  }
  const cell = getCell(state, loc.c, loc.r);
  if (!cell) return;
  if (item.type === 'shovel') return;
  cell.occupant = item;
}

export function reconcileHeroFusions(state: GameState, side: Side, priority?: GridPos): void {
  const candidates: { c: number; r: number; rank: number; nearPriority: number }[] = [];
  for (let r = 0; r < BOARD_ROWS; r++) {
    for (let c = 0; c < BOARD_COLS - 1; c++) {
      const a = state.cells[r][c];
      const b = state.cells[r][c + 1];
      if (
        a.owner === side &&
        b.owner === side &&
        a.kind === 'unlocked' &&
        b.kind === 'unlocked' &&
        a.occupant?.type === 'heroChar' &&
        b.occupant?.type === 'heroChar'
      ) {
        const res = resolveHeroPair(a.occupant.char, b.occupant.char);
        const nearPriority =
          priority && priority.r === r && (priority.c === c || priority.c === c + 1) ? 1 : 0;
        candidates.push({ c, r, rank: rarityRank(res.rarity), nearPriority });
      }
    }
  }

  // 优先合出金将 > 紫将 > 玩家刚放置的位置 > 靠左
  candidates.sort((x, y) => y.rank - x.rank || y.nearPriority - x.nearPriority || x.c - y.c);

  for (const cand of candidates) {
    const a = state.cells[cand.r][cand.c];
    const b = state.cells[cand.r][cand.c + 1];
    if (a.occupant?.type !== 'heroChar' || b.occupant?.type !== 'heroChar') continue;
    const res = resolveHeroPair(a.occupant.char, b.occupant.char);
    const id = allocId(state);
    const hero: HeroUnit = {
      id,
      type: 'hero',
      side,
      c: cand.c,
      r: cand.r,
      leftChar: a.occupant.char,
      rightChar: b.occupant.char,
      leftLevel: a.occupant.level,
      rightLevel: b.occupant.level,
      name: res.name,
      rarity: res.rarity,
      skillId: res.skillId,
      atkTimer: 0,
      skillTimer: res.skillId ? res.skillCd * 0.45 : 999,
      skillCd: res.skillCd,
      morph: 0,
      aimAngle: side === 'bottom' ? -Math.PI / 2 : Math.PI / 2,
      skillFlash: res.rarity === 'gold' ? 1 : res.rarity === 'purple' ? 0.6 : 0,
    };
    state.heroes.set(id, hero);
    a.occupant = { type: 'heroRef', heroId: id, half: 'left' };
    b.occupant = { type: 'heroRef', heroId: id, half: 'right' };

    const fxColor =
      res.rarity === 'gold' ? '#f5b82e' : res.rarity === 'purple' ? '#9c5be8' : '#4a8fe7';
    state.effects.push({
      id: allocId(state),
      kind: 'mergeBurst',
      x: cand.c + 1,
      y: cand.r + 0.5,
      radius: res.rarity === 'gold' ? 1.4 : 0.95,
      color: fxColor,
      life: 0.45,
      maxLife: 0.45,
    });
    if (res.rarity !== 'blue') {
      state.texts.push({
        id: allocId(state),
        x: cand.c + 1,
        y: cand.r + 0.1,
        vy: -0.9,
        text: `${res.name}!`,
        color: res.rarity === 'gold' ? '#ffd24c' : '#d2a6ff',
        scale: res.rarity === 'gold' ? 1.25 : 1.05,
        life: 0.9,
        maxLife: 0.9,
      });
    }
  }
}

export function moveItem(
  state: GameState,
  side: Side,
  from: DragLocation,
  to: DragLocation,
): boolean {
  if (state.paused || state.winner) return false;
  const check = previewDrop(state, side, from, to);
  if (!check.valid) return false;

  // 铲子挖开暗格
  if (check.action === 'unlock' && to.zone === 'board') {
    takeFromLocation(state, side, from);
    const cell = getCell(state, to.c, to.r)!;
    cell.kind = 'unlocked';
    cell.unlockPop = 1;
    state.effects.push({
      id: allocId(state),
      kind: 'dust',
      x: to.c + 0.5,
      y: to.r + 0.5,
      radius: 0.85,
      color: '#d8c9b0',
      life: 0.4,
      maxLife: 0.4,
    });
    return true;
  }

  // 同一个 2×1 武将左右互换（如 云赵 → 赵云）
  if (from.zone === 'board' && to.zone === 'board') {
    const a = getCell(state, from.c, from.r);
    const b = getCell(state, to.c, to.r);
    if (
      a?.occupant?.type === 'heroRef' &&
      b?.occupant?.type === 'heroRef' &&
      a.occupant.heroId === b.occupant.heroId
    ) {
      const h = state.heroes.get(a.occupant.heroId)!;
      const [lc, ll, rc, rl] = [h.leftChar, h.leftLevel, h.rightChar, h.rightLevel];
      splitHero(state, h.id);
      const leftCell = getCell(state, h.c, h.r)!;
      const rightCell = getCell(state, h.c + 1, h.r)!;
      leftCell.occupant = makeHeroChar(state, rc, rl);
      rightCell.occupant = makeHeroChar(state, lc, ll);
      reconcileHeroFusions(state, side, { c: h.c, r: h.r });
      return true;
    }
  }

  // 拖同字同级到已合体武将对应半边 → 就地升级
  if (check.action === 'merge' && to.zone === 'board') {
    const dstCell = getCell(state, to.c, to.r);
    if (dstCell?.occupant?.type === 'heroRef') {
      const h = state.heroes.get(dstCell.occupant.heroId);
      if (h) {
        const isLeft = dstCell.occupant.half === 'left';
        takeFromLocation(state, side, from);
        if (isLeft) h.leftLevel = Math.min(MAX_UNIT_LEVEL, h.leftLevel + 1);
        else h.rightLevel = Math.min(MAX_UNIT_LEVEL, h.rightLevel + 1);
        h.skillFlash = 0.7;
        state.effects.push({
          id: allocId(state),
          kind: 'mergeBurst',
          x: to.c + 0.5,
          y: to.r + 0.5,
          radius: 0.9,
          color: '#ffd24c',
          life: 0.35,
          maxLife: 0.35,
        });
        reconcileHeroFusions(state, side, from.zone === 'board' ? { c: from.c, r: from.r } : undefined);
        return true;
      }
    }
  }

  // 普通合并（二合一升级）
  if (check.action === 'merge') {
    const src = takeFromLocation(state, side, from)!;
    const dst = takeFromLocation(state, side, to)!;
    let merged: BenchItem;
    if (src.type === 'soldier' && dst.type === 'soldier') {
      merged = makeSoldier(state, dst.kind, Math.min(MAX_UNIT_LEVEL, dst.level + 1));
    } else if (src.type === 'heroChar' && dst.type === 'heroChar') {
      merged = makeHeroChar(state, dst.char, Math.min(MAX_UNIT_LEVEL, dst.level + 1));
    } else {
      merged = dst;
    }
    putAtLocation(state, side, to, merged);
    if (to.zone === 'board') {
      state.effects.push({
        id: allocId(state),
        kind: 'mergeBurst',
        x: to.c + 0.5,
        y: to.r + 0.5,
        radius: 0.85,
        color: '#f5b82e',
        life: 0.32,
        maxLife: 0.32,
      });
    }
    reconcileHeroFusions(state, side, to.zone === 'board' ? { c: to.c, r: to.r } : undefined);
    return true;
  }

  // 移动或交换（若涉及已合体武将，takeFromLocation 会自动拆散）
  const src = takeFromLocation(state, side, from)!;
  const dst = takeFromLocation(state, side, to);
  putAtLocation(state, side, to, src);
  if (dst) {
    putAtLocation(state, side, from, dst);
  }
  const prio = to.zone === 'board' ? { c: to.c, r: to.r } : from.zone === 'board' ? { c: from.c, r: from.r } : undefined;
  reconcileHeroFusions(state, side, prio);
  return true;
}

export function discardItem(state: GameState, side: Side, from: DragLocation): boolean {
  if (state.paused || state.winner) return false;
  const src = peekDraggedItem(state, side, from);
  if (!src) return false;
  takeFromLocation(state, side, from);
  state.sides[side].buns += DISCARD_REFUND_BUNS;
  if (from.zone === 'board') {
    reconcileHeroFusions(state, side);
    state.texts.push({
      id: allocId(state),
      x: from.c + 0.5,
      y: from.r + 0.4,
      vy: -0.9,
      text: `+${DISCARD_REFUND_BUNS}`,
      color: '#fff',
      scale: 0.9,
      isBun: true,
      life: 0.7,
      maxLife: 0.7,
    });
  }
  return true;
}

/* ---------- 波次与刷怪 ---------- */

function buildWaveEntries(wave: number): SpawnEntry[] {
  const entries: SpawnEntry[] = [];
  const isBossWave = wave % 5 === 0;
  const count = waveEnemyCount(wave);
  const baseHp = waveMinionHp(wave);
  const baseSpeed = Math.min(1.5, 0.76 + (wave - 1) * 0.032);
  const interval = Math.max(0.32, 0.96 - (wave - 1) * 0.03);

  for (let i = 0; i < count; i++) {
    const isE = wave >= 3 && i % 3 === 1;
    entries.push({
      delay: i * interval,
      char: isE ? '峨' : '贼',
      isBoss: false,
      hp: Math.round(baseHp * (isE ? 1.25 : 1)),
      speed: baseSpeed * (isE ? 1.08 : 1),
      reward: MINION_KILL_BUNS,
      damage: 1,
    });
  }

  if (isBossWave) {
    const bossIdx = (Math.floor(wave / 5) - 1) % BOSS_NAMES.length;
    const bossName = BOSS_NAMES[bossIdx];
    entries.push({
      delay: count * interval + 0.5,
      char: bossName,
      isBoss: true,
      hp: waveBossHp(wave),
      speed: Math.max(0.4, baseSpeed * 0.5),
      reward: BOSS_KILL_BUNS,
      damage: 2,
    });
  }
  return entries;
}

function startNextWave(state: GameState): void {
  state.wave += 1;
  state.spawnQueue = buildWaveEntries(state.wave);
  state.spawnElapsed = 0;
  state.waveTimer = WAVE_DURATION_SEC + (state.wave % 5 === 0 ? 5 : 0);
}

function spawnEnemyForSide(state: GameState, side: Side, entry: SpawnEntry): void {
  state.enemies.push({
    id: allocId(state),
    side,
    char: entry.char,
    isBoss: entry.isBoss,
    hp: entry.hp,
    maxHp: entry.hp,
    speed: entry.speed,
    pathDist: 0,
    reward: entry.reward,
    damage: entry.damage,
    hitFlash: 0,
    slowTimer: 0,
    burnTimer: 0,
    burnDps: 0,
    burnTick: 0,
    wobblePhase: (state.nextId * 1.7) % (Math.PI * 2),
  });
}

/* ---------- 战斗与技能 ---------- */

function enemyPos(map: MapDef, e: Enemy) {
  return samplePath(map, e.side, e.pathDist);
}

function findFurthestEnemyInRange(
  state: GameState,
  map: MapDef,
  side: Side,
  x: number,
  y: number,
  range: number,
): Enemy | null {
  const r2 = range * range;
  let best: Enemy | null = null;
  for (const e of state.enemies) {
    if (e.side !== side || e.hp <= 0) continue;
    const p = enemyPos(map, e);
    const dx = p.x - x;
    const dy = p.y - y;
    if (dx * dx + dy * dy <= r2) {
      if (!best || e.pathDist > best.pathDist) best = e;
    }
  }
  return best;
}

function damageEnemy(
  state: GameState,
  map: MapDef,
  e: Enemy,
  dmg: number,
  isBurn = false,
): void {
  if (e.hp <= 0) return;
  const dealt = Math.max(1, Math.round(dmg));
  e.hp -= dealt;
  e.hitFlash = isBurn ? Math.max(e.hitFlash, 0.35) : 1;
  const p = enemyPos(map, e);
  if (state.texts.length < 90) {
    state.texts.push({
      id: allocId(state),
      x: p.x + ((e.id % 5) - 2) * 0.08,
      y: p.y - 0.35,
      vy: -0.95,
      text: isBurn ? `${dealt}` : `${dealt}`,
      color: isBurn ? '#ff9d2e' : dealt >= 50 ? '#ffe066' : '#ffffff',
      scale: dealt >= 80 ? 1.15 : 0.85,
      life: 0.55,
      maxLife: 0.55,
    });
  }
  if (e.hp <= 0) {
    state.sides[e.side].buns += e.reward;
    state.texts.push({
      id: allocId(state),
      x: p.x,
      y: p.y - 0.1,
      vy: -0.75,
      text: `+${e.reward}`,
      color: '#fff8e7',
      scale: 0.9,
      isBun: true,
      life: 0.7,
      maxLife: 0.7,
    });
    state.effects.push({
      id: allocId(state),
      kind: 'dust',
      x: p.x,
      y: p.y,
      radius: e.isBoss ? 1.1 : 0.45,
      color: e.isBoss ? '#c93b2b' : '#2c2926',
      life: 0.3,
      maxLife: 0.3,
    });
    if (e.isBoss) state.screenShake = Math.max(state.screenShake, 0.35);
  }
}

function triggerHeroSkill(state: GameState, map: MapDef, h: HeroUnit): boolean {
  const sideEnemies = state.enemies.filter((e) => e.side === h.side && e.hp > 0);
  if (sideEnemies.length === 0 && h.skillId !== 'liubei') return false;

  const lv = heroLevel(h.leftLevel, h.rightLevel);
  const res = resolveHeroPair(h.leftChar, h.rightChar);
  const base = heroDamage(res.baseDamage, lv);
  const hx = h.c + 1;
  const hy = h.r + 0.5;

  h.skillFlash = 1;
  h.morph = 1;

  switch (h.skillId) {
    case 'zhaoyun': {
      // 七进七出：向最前排与最多 5 名敌人贯穿银枪
      const sorted = [...sideEnemies].sort((a, b) => b.pathDist - a.pathDist).slice(0, 6);
      let prevX = hx;
      let prevY = hy;
      for (const e of sorted) {
        const p = enemyPos(map, e);
        state.effects.push({
          id: allocId(state),
          kind: 'dashLine',
          x: prevX,
          y: prevY,
          x2: p.x,
          y2: p.y,
          color: '#e8f6ff',
          life: 0.38,
          maxLife: 0.38,
        });
        damageEnemy(state, map, e, base * 2.4);
        prevX = p.x;
        prevY = p.y;
      }
      return true;
    }
    case 'guanyu': {
      // 青龙斩：对血量最高敌人劈出大范围青色月牙刀气
      const target = [...sideEnemies].sort((a, b) => b.hp - a.hp)[0];
      const tp = enemyPos(map, target);
      const ang = Math.atan2(tp.y - hy, tp.x - hx);
      state.effects.push({
        id: allocId(state),
        kind: 'slashArc',
        x: tp.x,
        y: tp.y,
        angle: ang,
        radius: 1.9,
        color: '#2dd4bf',
        life: 0.42,
        maxLife: 0.42,
      });
      for (const e of sideEnemies) {
        const p = enemyPos(map, e);
        if (Math.hypot(p.x - tp.x, p.y - tp.y) <= 1.9) {
          damageEnemy(state, map, e, base * 2.8);
        }
      }
      state.screenShake = Math.max(state.screenShake, 0.2);
      return true;
    }
    case 'zhangfei': {
      // 当阳爆喝：范围音波伤害 + 击退 + 减速
      const target = [...sideEnemies].sort((a, b) => b.pathDist - a.pathDist)[0];
      const tp = enemyPos(map, target);
      state.effects.push({
        id: allocId(state),
        kind: 'ring',
        x: tp.x,
        y: tp.y,
        radius: 2.3,
        color: '#f5b82e',
        life: 0.45,
        maxLife: 0.45,
      });
      for (const e of sideEnemies) {
        const p = enemyPos(map, e);
        if (Math.hypot(p.x - tp.x, p.y - tp.y) <= 2.3) {
          damageEnemy(state, map, e, base * 1.9);
          e.pathDist = Math.max(0, e.pathDist - (e.isBoss ? 0.35 : 0.95));
          e.slowTimer = Math.max(e.slowTimer, 2.2);
        }
      }
      state.texts.push({
        id: allocId(state),
        x: hx,
        y: hy - 0.5,
        vy: -0.7,
        text: '喝!',
        color: '#ffd24c',
        scale: 1.4,
        life: 0.65,
        maxLife: 0.65,
      });
      return true;
    }
    case 'huangzhong': {
      // 烈焰神箭：全屏最多 10 个目标齐射金色火箭 + 灼烧
      const targets = [...sideEnemies].sort((a, b) => b.pathDist - a.pathDist).slice(0, 10);
      for (const e of targets) {
        const p = enemyPos(map, e);
        state.effects.push({
          id: allocId(state),
          kind: 'lightning',
          x: hx,
          y: hy,
          x2: p.x,
          y2: p.y,
          color: '#ffb703',
          life: 0.42,
          maxLife: 0.42,
        });
        damageEnemy(state, map, e, base * 1.85);
        e.burnTimer = Math.max(e.burnTimer, 3.0);
        e.burnDps = Math.max(e.burnDps, base * 0.55);
      }
      state.texts.push({
        id: allocId(state),
        x: hx,
        y: hy - 0.5,
        vy: -0.7,
        text: '烈焰!',
        color: '#ff9d2e',
        scale: 1.25,
        life: 0.75,
        maxLife: 0.75,
      });
      state.screenShake = Math.max(state.screenShake, 0.22);
      return true;
    }
    case 'liubei': {
      // 仁德号令：全体攻速 +35%（3.5s）+ 赠送 2 馒头
      const s = state.sides[h.side];
      s.hasteTimer = Math.max(s.hasteTimer, 3.5);
      s.hasteMult = 1.35;
      s.buns += 2;
      state.effects.push({
        id: allocId(state),
        kind: 'aura',
        x: hx,
        y: hy,
        radius: 3.2,
        color: '#6ee7b7',
        life: 0.6,
        maxLife: 0.6,
      });
      state.texts.push({
        id: allocId(state),
        x: hx,
        y: hy - 0.5,
        vy: -0.8,
        text: '疾攻!',
        color: '#6ee7b7',
        scale: 1.15,
        life: 0.8,
        maxLife: 0.8,
      });
      return true;
    }
    case 'machao': {
      // 锦骑突袭：雷电连击范围内最多 6 名敌人 + 减速
      const inRange = sideEnemies
        .filter((e) => Math.hypot(enemyPos(map, e).x - hx, enemyPos(map, e).y - hy) <= 4.0)
        .slice(0, 6);
      if (inRange.length === 0) return false;
      for (const e of inRange) {
        const p = enemyPos(map, e);
        state.effects.push({
          id: allocId(state),
          kind: 'lightning',
          x: hx,
          y: hy,
          x2: p.x,
          y2: p.y,
          color: '#60d5ff',
          life: 0.34,
          maxLife: 0.34,
        });
        damageEnemy(state, map, e, base * 2.0);
        e.slowTimer = Math.max(e.slowTimer, 1.8);
      }
      return true;
    }
    default: {
      // 6 位紫将轻量技能
      const target = [...sideEnemies].sort((a, b) => b.pathDist - a.pathDist)[0];
      const tp = enemyPos(map, target);
      if (h.skillId === 'huanggai') {
        state.effects.push({ id: allocId(state), kind: 'ring', x: tp.x, y: tp.y, radius: 1.5, color: '#ff6b35', life: 0.35, maxLife: 0.35 });
        for (const e of sideEnemies) {
          if (Math.hypot(enemyPos(map, e).x - tp.x, enemyPos(map, e).y - tp.y) <= 1.5) {
            damageEnemy(state, map, e, base * 1.4);
            e.burnTimer = Math.max(e.burnTimer, 2.5);
            e.burnDps = Math.max(e.burnDps, base * 0.45);
          }
        }
      } else if (h.skillId === 'huangzu') {
        for (const e of sideEnemies.slice(0, 4)) {
          const p = enemyPos(map, e);
          const ang = Math.atan2(p.y - hy, p.x - hx);
          state.projectiles.push({
            id: allocId(state),
            side: h.side,
            kind: 'arrow',
            x: hx,
            y: hy,
            vx: Math.cos(ang) * 12,
            vy: Math.sin(ang) * 12,
            angle: ang,
            targetId: e.id,
            damage: base * 1.25,
            life: 0.9,
            maxLife: 0.9,
            pierce: 1,
            hitIds: [],
            color: '#9c5be8',
          });
        }
      } else {
        const ang = Math.atan2(tp.y - hy, tp.x - hx);
        state.effects.push({
          id: allocId(state),
          kind: h.skillId === 'zhangbao' ? 'ring' : 'slashArc',
          x: tp.x,
          y: tp.y,
          angle: ang,
          radius: 1.4,
          color: '#b47cff',
          life: 0.35,
          maxLife: 0.35,
        });
        for (const e of sideEnemies) {
          if (Math.hypot(enemyPos(map, e).x - tp.x, enemyPos(map, e).y - tp.y) <= 1.4) {
            damageEnemy(state, map, e, base * 1.65);
            if (h.skillId === 'zhangbao') e.slowTimer = Math.max(e.slowTimer, 1.6);
          }
        }
      }
      return true;
    }
  }
}

export function stepGame(
  state: GameState,
  rawDt: number,
  map: MapDef = MAP_JULU,
  onAiThink?: (state: GameState, side: Side, map: MapDef, rng: RngFn) => void,
  rng: RngFn = Math.random,
): void {
  if (state.paused || state.winner) return;
  const dt = Math.min(0.05, Math.max(0, rawDt));
  state.time += dt;
  state.screenShake = Math.max(0, state.screenShake - dt * 1.8);
  if (state.toast) {
    state.toast.timer -= dt;
    if (state.toast.timer <= 0) state.toast = null;
  }

  for (const side of ['top', 'bottom'] as Side[]) {
    const s = state.sides[side];
    if (s.hasteTimer > 0) {
      s.hasteTimer = Math.max(0, s.hasteTimer - dt);
      if (s.hasteTimer === 0) s.hasteMult = 1;
    }
    s.goalHitFlash = Math.max(0, s.goalHitFlash - dt * 2.5);
    if (s.speechBubble) {
      s.speechBubble.timer -= dt;
      if (s.speechBubble.timer <= 0) s.speechBubble = null;
    }
    if (PASSIVE_BUN_INTERVAL_SEC > 0 && state.wave > 0) {
      s.passiveBunTimer += dt;
      while (s.passiveBunTimer >= PASSIVE_BUN_INTERVAL_SEC) {
        s.passiveBunTimer -= PASSIVE_BUN_INTERVAL_SEC;
        s.buns += 1;
      }
    }
  }

  // 波次推进
  if (state.spawnQueue.length > 0) {
    state.spawnElapsed += dt;
    while (state.spawnQueue.length > 0 && state.spawnQueue[0].delay <= state.spawnElapsed) {
      const entry = state.spawnQueue.shift()!;
      spawnEnemyForSide(state, 'top', entry);
      spawnEnemyForSide(state, 'bottom', entry);
    }
  } else {
    if (state.wave > 0 && state.enemies.length === 0 && state.waveTimer > WAVE_CLEAR_DELAY_SEC) {
      state.waveTimer = WAVE_CLEAR_DELAY_SEC;
    }
    state.waveTimer -= dt;
    if (state.waveTimer <= 0) {
      startNextWave(state);
    }
  }

  // 更新格动画
  for (let r = 0; r < BOARD_ROWS; r++) {
    for (let c = 0; c < BOARD_COLS; c++) {
      const cell = state.cells[r][c];
      if (cell.unlockPop > 0) cell.unlockPop = Math.max(0, cell.unlockPop - dt * 3.5);
    }
  }

  // 敌军移动与灼烧
  const topLen = getPathLength(map, 'top');
  const botLen = getPathLength(map, 'bottom');
  let topDanger = false;
  let botDanger = false;

  for (const e of state.enemies) {
    if (e.hp <= 0) continue;
    e.hitFlash = Math.max(0, e.hitFlash - dt * 5);
    e.wobblePhase += dt * (e.isBoss ? 5 : 9);
    if (e.slowTimer > 0) e.slowTimer = Math.max(0, e.slowTimer - dt);
    if (e.burnTimer > 0) {
      e.burnTimer = Math.max(0, e.burnTimer - dt);
      e.burnTick += dt;
      if (e.burnTick >= 0.5) {
        e.burnTick -= 0.5;
        damageEnemy(state, map, e, e.burnDps * 0.5, true);
        if (e.hp <= 0) continue;
      }
    }
    const spd = e.speed * (e.slowTimer > 0 ? 0.55 : 1);
    e.pathDist += spd * dt;
    const maxLen = e.side === 'top' ? topLen : botLen;
    if (maxLen - e.pathDist <= 3.0) {
      if (e.side === 'top') topDanger = true;
      else botDanger = true;
    }
    if (e.pathDist >= maxLen) {
      const s = state.sides[e.side];
      const lost = Math.min(s.hearts, e.damage);
      s.hearts = Math.max(0, s.hearts - e.damage);
      s.goalHitFlash = 1;
      if (lost > 0 && HEART_LOSS_BUN_BONUS > 0) {
        const bonus = lost * HEART_LOSS_BUN_BONUS;
        s.buns += bonus;
        s.speechBubble = { text: '快拿去招兵买马', timer: 1.8 };
        const gp = samplePath(map, e.side, maxLen);
        state.texts.push({
          id: allocId(state),
          x: gp.x,
          y: gp.y - 0.5,
          vy: -0.7,
          text: `+${bonus}`,
          color: '#ffe066',
          scale: 1.15,
          isBun: true,
          life: 1.1,
          maxLife: 1.1,
        });
      }
      state.screenShake = Math.max(state.screenShake, 0.35);
      e.hp = 0;
    }
  }

  state.sides.top.dangerPulse = topDanger ? (state.sides.top.dangerPulse + dt * 5) % (Math.PI * 2) : 0;
  state.sides.bottom.dangerPulse = botDanger
    ? (state.sides.bottom.dangerPulse + dt * 5) % (Math.PI * 2)
    : 0;
  state.enemies = state.enemies.filter((e) => e.hp > 0);

  // 胜负判定
  if (state.sides.top.hearts <= 0 && state.sides.bottom.hearts <= 0) {
    state.winner = 'bottom'; // 同帧归零判玩家险胜
    return;
  }
  if (state.sides.top.hearts <= 0) {
    state.winner = 'bottom';
    return;
  }
  if (state.sides.bottom.hearts <= 0) {
    state.winner = 'top';
    return;
  }

  // 基础兵种与单字英雄攻击
  for (let r = 0; r < BOARD_ROWS; r++) {
    for (let c = 0; c < BOARD_COLS; c++) {
      const cell = state.cells[r][c];
      const occ = cell.occupant;
      if (!occ || occ.type === 'heroRef') continue;
      occ.morph = Math.max(0, occ.morph - dt * 4.5);
      const haste = state.sides[cell.owner].hasteMult;
      occ.atkTimer -= dt * haste;
      if (occ.atkTimer > 0) continue;

      const ux = c + 0.5;
      const uy = r + 0.5;

      if (occ.type === 'soldier') {
        const stat = SOLDIER_STATS[occ.kind];
        const target = findFurthestEnemyInRange(state, map, cell.owner, ux, uy, stat.range);
        if (!target) continue;
        const tp = enemyPos(map, target);
        const ang = Math.atan2(tp.y - uy, tp.x - ux);
        occ.aimAngle = ang;
        occ.morph = 1;
        occ.atkTimer = soldierCooldown(occ.kind, occ.level);
        const dmg = soldierDamage(occ.kind, occ.level);

        if (stat.projSpeed > 0) {
          state.projectiles.push({
            id: allocId(state),
            side: cell.owner,
            kind: occ.kind === '弓' ? 'arrow' : 'spear',
            x: ux + Math.cos(ang) * 0.25,
            y: uy + Math.sin(ang) * 0.25,
            vx: Math.cos(ang) * stat.projSpeed,
            vy: Math.sin(ang) * stat.projSpeed,
            angle: ang,
            targetId: occ.kind === '弓' ? target.id : null,
            damage: dmg,
            life: (stat.range + 0.8) / stat.projSpeed,
            maxLife: (stat.range + 0.8) / stat.projSpeed,
            pierce: stat.pierce,
            hitIds: [],
            color: '#1e1c1a',
          });
        } else {
          // 近战：刀 / 骑
          state.effects.push({
            id: allocId(state),
            kind: 'slashArc',
            x: tp.x,
            y: tp.y,
            angle: ang,
            radius: stat.cleaveRadius,
            color: occ.kind === '刀' ? '#2c2926' : '#6b5b47',
            life: 0.2,
            maxLife: 0.2,
          });
          for (const e of state.enemies) {
            if (e.side !== cell.owner || e.hp <= 0) continue;
            const ep = enemyPos(map, e);
            if (Math.hypot(ep.x - tp.x, ep.y - tp.y) <= stat.cleaveRadius) {
              damageEnemy(state, map, e, dmg);
            }
          }
        }
      } else if (occ.type === 'heroChar') {
        const target = findFurthestEnemyInRange(state, map, cell.owner, ux, uy, 1.8);
        if (!target) continue;
        const tp = enemyPos(map, target);
        const ang = Math.atan2(tp.y - uy, tp.x - ux);
        occ.aimAngle = ang;
        occ.morph = 0.8;
        occ.atkTimer = 1.05;
        state.projectiles.push({
          id: allocId(state),
          side: cell.owner,
          kind: 'stick',
          x: ux,
          y: uy,
          vx: Math.cos(ang) * 9,
          vy: Math.sin(ang) * 9,
          angle: ang,
          targetId: target.id,
          damage: singleCharDamage(occ.level),
          life: 0.35,
          maxLife: 0.35,
          pierce: 1,
          hitIds: [],
          color: '#7c5329',
        });
      }
    }
  }

  // 2×1 武将普攻与技能
  for (const h of state.heroes.values()) {
    h.morph = Math.max(0, h.morph - dt * 4);
    h.skillFlash = Math.max(0, h.skillFlash - dt * 1.8);
    const haste = state.sides[h.side].hasteMult;
    h.atkTimer -= dt * haste;
    if (h.skillId) {
      h.skillTimer -= dt;
      if (h.skillTimer <= 0) {
        if (triggerHeroSkill(state, map, h)) {
          h.skillTimer = h.skillCd;
        } else {
          h.skillTimer = 0.4;
        }
      }
    }

    if (h.atkTimer > 0) continue;
    const res = resolveHeroPair(h.leftChar, h.rightChar);
    const hx = h.c + 1;
    const hy = h.r + 0.5;
    const target = findFurthestEnemyInRange(state, map, h.side, hx, hy, res.range);
    if (!target) continue;
    const tp = enemyPos(map, target);
    const ang = Math.atan2(tp.y - hy, tp.x - hx);
    h.aimAngle = ang;
    h.morph = 0.9;
    const lv = heroLevel(h.leftLevel, h.rightLevel);
    h.atkTimer = heroCooldown(res.cooldown, lv);
    const dmg = heroDamage(res.baseDamage, lv);

    if (h.rarity === 'blue') {
      // 杂牌将：挥小木棍
      state.projectiles.push({
        id: allocId(state),
        side: h.side,
        kind: 'stick',
        x: hx,
        y: hy,
        vx: Math.cos(ang) * 9.5,
        vy: Math.sin(ang) * 9.5,
        angle: ang,
        targetId: target.id,
        damage: dmg,
        life: 0.4,
        maxLife: 0.4,
        pierce: 1,
        hitIds: [],
        color: '#6e4520',
      });
    } else if (res.name === '黄忠' || res.name === '黄祖') {
      state.projectiles.push({
        id: allocId(state),
        side: h.side,
        kind: res.name === '黄忠' ? 'fireArrow' : 'arrow',
        x: hx,
        y: hy,
        vx: Math.cos(ang) * 12.5,
        vy: Math.sin(ang) * 12.5,
        angle: ang,
        targetId: target.id,
        damage: dmg,
        life: 0.85,
        maxLife: 0.85,
        pierce: 1,
        hitIds: [],
        burnDps: res.name === '黄忠' ? dmg * 0.25 : 0,
        burnSec: res.name === '黄忠' ? 1.8 : 0,
        color: res.rarity === 'gold' ? '#f59e0b' : '#9c5be8',
      });
    } else {
      state.projectiles.push({
        id: allocId(state),
        side: h.side,
        kind: res.name === '关羽' || res.name === '关平' ? 'crescent' : 'spear',
        x: hx,
        y: hy,
        vx: Math.cos(ang) * 11,
        vy: Math.sin(ang) * 11,
        angle: ang,
        targetId: null,
        damage: dmg,
        life: (res.range + 0.5) / 11,
        maxLife: (res.range + 0.5) / 11,
        pierce: res.rarity === 'gold' ? 3 : 2,
        hitIds: [],
        color: res.rarity === 'gold' ? '#d97706' : '#7c3aed',
      });
    }
  }

  // 弹道更新与碰撞
  for (const pr of state.projectiles) {
    pr.life -= dt;
    if (pr.targetId !== null) {
      const target = state.enemies.find((e) => e.id === pr.targetId && e.hp > 0);
      if (target) {
        const tp = enemyPos(map, target);
        const speed = Math.hypot(pr.vx, pr.vy);
        const ang = Math.atan2(tp.y - pr.y, tp.x - pr.x);
        pr.vx = Math.cos(ang) * speed;
        pr.vy = Math.sin(ang) * speed;
        pr.angle = ang;
      }
    }
    pr.x += pr.vx * dt;
    pr.y += pr.vy * dt;

    for (const e of state.enemies) {
      if (e.side !== pr.side || e.hp <= 0 || pr.hitIds.includes(e.id)) continue;
      const ep = enemyPos(map, e);
      const hitR = e.isBoss ? 0.58 : 0.4;
      if (Math.hypot(ep.x - pr.x, ep.y - pr.y) <= hitR) {
        pr.hitIds.push(e.id);
        damageEnemy(state, map, e, pr.damage);
        if (pr.burnDps && pr.burnSec) {
          e.burnTimer = Math.max(e.burnTimer, pr.burnSec);
          e.burnDps = Math.max(e.burnDps, pr.burnDps);
        }
        pr.pierce -= 1;
        if (pr.pierce <= 0) {
          pr.life = 0;
          break;
        }
      }
    }
  }
  state.projectiles = state.projectiles.filter((p) => p.life > 0);
  state.enemies = state.enemies.filter((e) => e.hp > 0);

  // 特效与飘字
  for (const fx of state.effects) fx.life -= dt;
  state.effects = state.effects.filter((fx) => fx.life > 0);
  for (const t of state.texts) {
    t.life -= dt;
    t.y += t.vy * dt;
  }
  state.texts = state.texts.filter((t) => t.life > 0);

  // AI 定时决策
  if (onAiThink) {
    const top = state.sides.top;
    top.aiTimer -= dt;
    if (top.aiTimer <= 0) {
      top.aiTimer = AI_THINK_INTERVAL_SEC * (0.85 + rng() * 0.4);
      onAiThink(state, 'top', map, rng);
    }
  }
}
