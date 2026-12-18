import { describe, expect, it } from 'vitest';
import { runAiStep } from './ai';
import {
  HEART_LOSS_BUN_BONUS,
  MINION_KILL_BUNS,
  RECRUIT_BASE_COST,
  RECRUIT_COST_STEP,
  WAVE_1_ENEMY_COUNT,
  waveBossHp,
  waveEnemyCount,
} from './balance';
import { BENCH_SIZE, BOARD_COLS, BOARD_ROWS, MAX_UNIT_LEVEL } from './constants';
import {
  countLockedCells,
  createGameState,
  discardItem,
  getRecruitCost,
  moveItem,
  previewDrop,
  reconcileHeroFusions,
  recruit,
  stepGame,
} from './engine';
import { MAP_JULU, rotate180 } from './maps';
import type { HeroCharItem, SoldierItem } from './types';

function makeRng(seed = 42): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0xffffffff;
  };
}

function placeSoldier(
  state: ReturnType<typeof createGameState>,
  c: number,
  r: number,
  kind: SoldierItem['kind'],
  level = 1,
): void {
  state.cells[r][c].kind = 'unlocked';
  state.cells[r][c].occupant = {
    id: state.nextId++,
    type: 'soldier',
    kind,
    level,
    atkTimer: 0,
    morph: 0,
    aimAngle: 0,
  };
}

function placeHeroChar(
  state: ReturnType<typeof createGameState>,
  c: number,
  r: number,
  char: string,
  level = 1,
): void {
  state.cells[r][c].kind = 'unlocked';
  state.cells[r][c].occupant = {
    id: state.nextId++,
    type: 'heroChar',
    char,
    level,
    atkTimer: 0,
    morph: 0,
    aimAngle: 0,
  };
}

describe('MAP_JULU symmetry and layout', () => {
  it('is strictly 180-degree symmetric with 22 buildable cells per side and no overlapping roads', () => {
    const state = createGameState(MAP_JULU);
    expect(state.cells.length).toBe(BOARD_ROWS);
    expect(state.cells[0].length).toBe(BOARD_COLS);

    let topBuild = 0;
    let botBuild = 0;
    let roadCount = 0;
    for (let r = 0; r < BOARD_ROWS; r++) {
      for (let c = 0; c < BOARD_COLS; c++) {
        const a = state.cells[r][c];
        const m = rotate180({ c, r });
        const b = state.cells[m.r][m.c];
        expect(a.kind).toBe(b.kind);
        expect(a.owner).not.toBe(b.owner);
        expect(a.isSpawn).toBe(b.isSpawn);
        expect(a.isGoal).toBe(b.isGoal);
        if (a.kind === 'road') roadCount++;
        else if (a.owner === 'top') topBuild++;
        else botBuild++;
      }
    }
    expect(roadCount).toBe(36);
    expect(topBuild).toBe(22);
    expect(botBuild).toBe(22);
    expect(countLockedCells(state, 'bottom')).toBe(16);
    expect(countLockedCells(state, 'top')).toBe(16);
  });
});

describe('recruit and shovel rules', () => {
  it('fills all empty bench slots in one recruit, escalates cost once, and blocks when full or low buns', () => {
    const state = createGameState(MAP_JULU);
    const rng = makeRng(1);
    expect(getRecruitCost(state.sides.bottom)).toBe(RECRUIT_BASE_COST);

    // 首次征兵：一次性填满 5 个空位，只扣 1 次费
    const batch1 = recruit(state, 'bottom', rng);
    expect(batch1.length).toBe(BENCH_SIZE);
    expect(state.sides.bottom.bench.every((b) => b !== null)).toBe(true);
    expect(getRecruitCost(state.sides.bottom)).toBe(RECRUIT_BASE_COST + RECRUIT_COST_STEP);

    // 营帐已满时不能征兵，不扣费也不涨价
    state.sides.bottom.buns = 999;
    const costBeforeFull = getRecruitCost(state.sides.bottom);
    expect(recruit(state, 'bottom', rng)).toEqual([]);
    expect(state.sides.bottom.buns).toBe(999);
    expect(getRecruitCost(state.sides.bottom)).toBe(costBeforeFull);

    // 腾出 3 个空位：只补这 3 个空位，保留其余 2 个原单位
    const kept0 = state.sides.bottom.bench[0];
    const kept3 = state.sides.bottom.bench[3];
    state.sides.bottom.bench[1] = null;
    state.sides.bottom.bench[2] = null;
    state.sides.bottom.bench[4] = null;
    const batch2 = recruit(state, 'bottom', rng);
    expect(batch2.length).toBe(3);
    expect(state.sides.bottom.bench[0]).toBe(kept0);
    expect(state.sides.bottom.bench[3]).toBe(kept3);
    expect(getRecruitCost(state.sides.bottom)).toBe(costBeforeFull + RECRUIT_COST_STEP);

    // 馒头不足时拒绝征兵
    state.sides.bottom.bench[0] = null;
    state.sides.bottom.buns = 1;
    expect(recruit(state, 'bottom', rng)).toEqual([]);
    expect(state.sides.bottom.bench[0]).toBeNull();
  });

  it('unlocks locked tile with shovel and blocks swapping shovel onto the board', () => {
    const state = createGameState(MAP_JULU);
    state.sides.bottom.bench[0] = { id: state.nextId++, type: 'shovel' };
    placeSoldier(state, 2, 7, '刀', 1);

    // 不可把棋盘士兵和备战席铲子互换
    expect(
      previewDrop(state, 'bottom', { zone: 'board', c: 2, r: 7 }, { zone: 'bench', index: 0 }).valid,
    ).toBe(false);
    expect(
      moveItem(state, 'bottom', { zone: 'board', c: 2, r: 7 }, { zone: 'bench', index: 0 }),
    ).toBe(false);
    expect(state.sides.bottom.bench[0]?.type).toBe('shovel');

    // 挖开暗格 (1, 7)
    expect(state.cells[7][1].kind).toBe('locked');
    expect(
      moveItem(state, 'bottom', { zone: 'bench', index: 0 }, { zone: 'board', c: 1, r: 7 }),
    ).toBe(true);
    expect(state.cells[7][1].kind).toBe('unlocked');
    expect(state.sides.bottom.bench[0]).toBeNull();
  });
});

describe('soldier merge and hero fusion', () => {
  it('merges same-kind same-level soldiers up to MAX_UNIT_LEVEL', () => {
    const state = createGameState(MAP_JULU);
    placeSoldier(state, 2, 7, '弓', 1);
    placeSoldier(state, 3, 7, '弓', 1);
    expect(moveItem(state, 'bottom', { zone: 'board', c: 2, r: 7 }, { zone: 'board', c: 3, r: 7 })).toBe(true);
    expect(state.cells[7][2].occupant).toBeNull();
    const merged = state.cells[7][3].occupant as SoldierItem;
    expect(merged.type).toBe('soldier');
    expect(merged.level).toBe(2);

    placeSoldier(state, 2, 7, '弓', MAX_UNIT_LEVEL);
    placeSoldier(state, 3, 7, '弓', MAX_UNIT_LEVEL);
    expect(
      previewDrop(state, 'bottom', { zone: 'board', c: 2, r: 7 }, { zone: 'board', c: 3, r: 7 }).action,
    ).toBe('swap');
  });

  it('fuses gold, purple, and blue mismatched heroes; supports flip, split without level exploit, and priority', () => {
    const state = createGameState(MAP_JULU);

    // 蓝框杂牌将：刘云
    placeHeroChar(state, 2, 7, '刘', 2);
    placeHeroChar(state, 3, 7, '云', 1);
    reconcileHeroFusions(state, 'bottom');
    expect(state.heroes.size).toBe(1);
    const blueHero = Array.from(state.heroes.values())[0];
    expect(blueHero.name).toBe('刘云');
    expect(blueHero.rarity).toBe('blue');

    // 拖走右半边「云」到备战席，拆散并保留各自等级 (2 和 1)
    expect(moveItem(state, 'bottom', { zone: 'board', c: 3, r: 7 }, { zone: 'bench', index: 0 })).toBe(true);
    expect(state.heroes.size).toBe(0);
    expect((state.cells[7][2].occupant as HeroCharItem).level).toBe(2);
    expect((state.sides.bottom.bench[0] as HeroCharItem).level).toBe(1);

    // 放反序「云」「赵」→ 杂牌「云赵」，互换左右 → 金将「赵云」
    placeHeroChar(state, 2, 8, '云', 1);
    placeHeroChar(state, 3, 8, '赵', 3);
    reconcileHeroFusions(state, 'bottom');
    const rev = Array.from(state.heroes.values())[0];
    expect(rev.name).toBe('云赵');
    expect(rev.rarity).toBe('blue');

    expect(moveItem(state, 'bottom', { zone: 'board', c: 2, r: 8 }, { zone: 'board', c: 3, r: 8 })).toBe(true);
    const zhaoyun = Array.from(state.heroes.values())[0];
    expect(zhaoyun.name).toBe('赵云');
    expect(zhaoyun.rarity).toBe('gold');
    expect(zhaoyun.leftLevel).toBe(3);
    expect(zhaoyun.rightLevel).toBe(1);

    // 拖同字同级「云」Lv.1 到赵云右半边 → 就地升到 Lv.2
    expect(moveItem(state, 'bottom', { zone: 'bench', index: 0 }, { zone: 'board', c: 3, r: 8 })).toBe(true);
    expect(zhaoyun.rightLevel).toBe(2);

    // 遣散右半边返还 +1 馒头并保留左半边「赵」Lv.3
    const bunsBefore = state.sides.bottom.buns;
    expect(discardItem(state, 'bottom', { zone: 'board', c: 3, r: 8 })).toBe(true);
    expect(state.sides.bottom.buns).toBe(bunsBefore + 1);
    expect(state.heroes.size).toBe(0);
    expect((state.cells[8][2].occupant as HeroCharItem).char).toBe('赵');
    expect((state.cells[8][2].occupant as HeroCharItem).level).toBe(3);
  });

  it('prefers forming gold hero over blue when placing middle character in 3-in-a-row', () => {
    const state = createGameState(MAP_JULU);
    placeHeroChar(state, 2, 7, '刘', 1);
    placeHeroChar(state, 4, 7, '云', 1);
    state.sides.bottom.bench[0] = {
      id: state.nextId++,
      type: 'heroChar',
      char: '赵',
      level: 1,
      atkTimer: 0,
      morph: 0,
      aimAngle: 0,
    };
    moveItem(state, 'bottom', { zone: 'bench', index: 0 }, { zone: 'board', c: 3, r: 7 });
    const heroes = Array.from(state.heroes.values());
    expect(heroes.length).toBe(1);
    expect(heroes[0].name).toBe('赵云');
    expect(heroes[0].rarity).toBe('gold');
  });
});

describe('simulation loop and AI', () => {
  it('spawns waves, runs AI without errors, and resolves win/loss', () => {
    const state = createGameState(MAP_JULU);
    const rng = makeRng(99);
    // 玩家不部署，让 AI 正常运作，模拟至分出胜负
    for (let i = 0; i < 1500 && !state.winner; i++) {
      stepGame(state, 0.05, MAP_JULU, runAiStep, rng);
    }
    expect(state.wave).toBeGreaterThanOrEqual(1);
    expect(state.sides.top.recruitCount).toBeGreaterThan(0);
    expect(state.winner).toBe('top');
    expect(state.sides.bottom.hearts).toBe(0);
  });

  it('matches verified balance landmarks and grants +10 buns when Adou loses a heart', () => {
    expect(MINION_KILL_BUNS).toBe(1);
    expect(waveEnemyCount(1)).toBe(WAVE_1_ENEMY_COUNT);
    expect(WAVE_1_ENEMY_COUNT).toBe(10);
    expect(waveBossHp(10)).toBeGreaterThanOrEqual(3500);
    expect(waveBossHp(10)).toBeLessThanOrEqual(4500);

    const state = createGameState(MAP_JULU);
    state.wave = 1;
    state.waveTimer = 99;
    state.sides.bottom.buns = 5;
    state.enemies.push({
      id: state.nextId++,
      side: 'bottom',
      char: '贼',
      isBoss: false,
      hp: 10,
      maxHp: 10,
      speed: 1,
      pathDist: 16.99,
      reward: 1,
      damage: 1,
      hitFlash: 0,
      slowTimer: 0,
      burnTimer: 0,
      burnDps: 0,
      burnTick: 0,
      wobblePhase: 0,
    });
    stepGame(state, 0.05, MAP_JULU);
    expect(state.sides.bottom.hearts).toBe(2);
    expect(state.sides.bottom.buns).toBe(5 + HEART_LOSS_BUN_BONUS);
    expect(state.sides.bottom.speechBubble?.text).toBe('快拿去招兵买马');
  });
});
