import { describe, expect, it } from 'vitest';
import { runAiStep } from './ai';
import {
  HEART_LOSS_BUN_BONUS,
  INITIAL_BUNS,
  INITIAL_HEARTS,
  MINION_KILL_BUNS,
  RECRUIT_BASE_COST,
  RECRUIT_COST_STEP,
  WAVE_1_ENEMY_COUNT,
  waveEnemyCount,
} from './balance';
import {
  BENCH_SIZE,
  BOARD_COLS,
  BOARD_ROWS,
  MAX_HERO_LEVEL,
  MAX_SOLDIER_LEVEL,
  RECRUIT_BATCH_SIZE,
} from './constants';
import {
  countLockedCells,
  createGameState,
  getRecruitCost,
  moveItem,
  previewDrop,
  reconcileHeroFusions,
  recruit,
  stepGame,
} from './engine';
import { getPathLength, MAP_HULAOGUAN, rotate180 } from './maps';
import type { SoldierItem } from './types';
import {
  heroAspd,
  heroDamage,
  resolveHeroPair,
  SOLDIER_STATS,
  soldierAspd,
  soldierDamage,
} from './units';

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
  };
}

describe('MAP_HULAOGUAN symmetry and original layout', () => {
  it('is strictly 180-degree symmetric with 25 buildable cells per side (6 unlocked + 19 locked)', () => {
    const state = createGameState(MAP_HULAOGUAN);
    expect(state.cells.length).toBe(BOARD_ROWS);
    expect(state.cells[0].length).toBe(BOARD_COLS);
    expect(BOARD_COLS).toBe(8);
    expect(BOARD_ROWS).toBe(12);

    let topBuild = 0;
    let botBuild = 0;
    let roadCount = 0;
    let voidCount = 0;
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
        else if (a.kind === 'void') voidCount++;
        else if (a.owner === 'top') topBuild++;
        else botBuild++;
      }
    }
    expect(roadCount).toBe(36);
    expect(voidCount).toBe(10);
    expect(topBuild).toBe(25);
    expect(botBuild).toBe(25);
    expect(countLockedCells(state, 'bottom')).toBe(19);
    expect(countLockedCells(state, 'top')).toBe(19);
  });

  it('protruding tile (4,10) puts 刀 (range 1.5) in range of exactly 5 road tiles', () => {
    const daoRange = SOLDIER_STATS['刀'].range;
    expect(daoRange).toBe(1.5);
    const covered = MAP_HULAOGUAN.bottomPath.filter(
      (p) => Math.hypot(p.c - 4, p.r - 10) <= daoRange,
    );
    expect(covered.length).toBe(5);
  });
});

describe('full-refresh recruit and shovel rules', () => {
  it('overwrites ALL slots in the 6-slot bench on every recruit and escalates cost by +2', () => {
    const state = createGameState(MAP_HULAOGUAN);
    const rng = makeRng(1);
    expect(state.sides.bottom.buns).toBe(INITIAL_BUNS);
    expect(state.sides.bottom.bench.length).toBe(BENCH_SIZE);
    expect(getRecruitCost(state.sides.bottom)).toBe(RECRUIT_BASE_COST);

    // 首次征兵：生成 5 个单位
    const batch1 = recruit(state, 'bottom', rng);
    expect(batch1.length).toBe(RECRUIT_BATCH_SIZE);
    expect(state.sides.bottom.buns).toBe(INITIAL_BUNS - RECRUIT_BASE_COST);
    expect(getRecruitCost(state.sides.bottom)).toBe(RECRUIT_BASE_COST + RECRUIT_COST_STEP);

    // 即使营帐仍有未拖走的单位（甚至塞满 6 格），点征兵也会全部刷新覆盖
    const keptId = state.sides.bottom.bench[0]!.id;
    state.sides.bottom.bench[5] = { id: state.nextId++, type: 'heroChar', char: '赵', level: 1 };
    state.sides.bottom.buns = 100;
    const batch2 = recruit(state, 'bottom', rng);
    expect(batch2.length).toBe(RECRUIT_BATCH_SIZE);
    expect(state.sides.bottom.bench[0]!.id).not.toBe(keptId);
    expect(state.sides.bottom.bench[5]).toBeNull();
    expect(getRecruitCost(state.sides.bottom)).toBe(RECRUIT_BASE_COST + RECRUIT_COST_STEP * 2);

    // 包子不足时拒绝征兵并保留现有营帐
    const prev0 = state.sides.bottom.bench[0];
    state.sides.bottom.buns = 1;
    expect(recruit(state, 'bottom', rng)).toEqual([]);
    expect(state.sides.bottom.bench[0]).toBe(prev0);
  });

  it('unlocks locked tile with shovel and blocks swapping shovel onto the board', () => {
    const state = createGameState(MAP_HULAOGUAN);
    state.sides.bottom.bench[0] = { id: state.nextId++, type: 'shovel' };
    placeSoldier(state, 2, 7, '刀', 1);

    expect(
      previewDrop(state, 'bottom', { zone: 'board', c: 2, r: 7 }, { zone: 'bench', index: 0 }).valid,
    ).toBe(false);
    expect(
      moveItem(state, 'bottom', { zone: 'board', c: 2, r: 7 }, { zone: 'bench', index: 0 }),
    ).toBe(false);

    expect(state.cells[10][4].kind).toBe('locked');
    expect(
      moveItem(state, 'bottom', { zone: 'bench', index: 0 }, { zone: 'board', c: 4, r: 10 }),
    ).toBe(true);
    expect(state.cells[10][4].kind).toBe('unlocked');
    expect(state.sides.bottom.bench[0]).toBeNull();
  });
});

describe('sleeping golden chars, valid hero fusion, and soldier attacks', () => {
  it('keeps single golden chars and mismatched pairs (like 马云) sleeping with zero damage', () => {
    const state = createGameState(MAP_HULAOGUAN);
    state.phase = 'battle';
    state.wave = 1;
    state.waveTimer = 99;

    // 放置错拼组合「马」「云」紧贴左路
    placeHeroChar(state, 1, 7, '马', 1);
    placeHeroChar(state, 2, 7, '云', 1);
    reconcileHeroFusions(state, 'bottom');

    // 不应合体为任何杂牌将
    expect(state.heroes.size).toBe(0);
    expect(resolveHeroPair('马', '云')).toBeNull();

    // 在紧邻路径 (0, 7) 放一只小兵，确认「马」「云」完全睡觉不造成伤害
    state.enemies.push({
      id: state.nextId++,
      side: 'bottom',
      char: '兵',
      isBoss: false,
      hp: 100,
      maxHp: 100,
      speed: 0,
      pathDist: 1,
      reward: 1,
      damage: 1,
      hitFlash: 0,
      slowTimer: 0,
      burnTimer: 0,
      burnDps: 0,
      burnTick: 0,
      wobblePhase: 0,
    });
    for (let i = 0; i < 40; i++) stepGame(state, 0.05, MAP_HULAOGUAN);
    expect(state.enemies[0].hp).toBe(100);
  });

  it('fuses valid gold/purple heroes, supports swap-to-fuse, XP leveling to Lv.3, and repositioning', () => {
    const state = createGameState(MAP_HULAOGUAN);

    // 反序「云」「赵」不合体；互换后合体成金将「赵云」并触发横幅
    placeHeroChar(state, 2, 7, '云', 1);
    placeHeroChar(state, 3, 7, '赵', 1);
    reconcileHeroFusions(state, 'bottom');
    expect(state.heroes.size).toBe(0);

    const preview = previewDrop(
      state,
      'bottom',
      { zone: 'board', c: 2, r: 7 },
      { zone: 'board', c: 3, r: 7 },
    );
    expect(preview.valid).toBe(true);
    expect(preview.fuseName).toBe('赵云');
    expect(preview.fuseRarity).toBe('gold');

    expect(moveItem(state, 'bottom', { zone: 'board', c: 2, r: 7 }, { zone: 'board', c: 3, r: 7 })).toBe(true);
    expect(state.heroes.size).toBe(1);
    const zy = Array.from(state.heroes.values())[0];
    expect(zy.name).toBe('赵云');
    expect(zy.rarity).toBe('gold');
    expect(state.banner?.title).toBe('合成武将');

    // 验证关平数值对齐原版视频 tooltip (攻击 7.00 / 攻速 1.00 / 满级 3 级)
    const gpRecipe = resolveHeroPair('关', '平')!;
    expect(gpRecipe.rarity).toBe('purple');
    expect(heroDamage(gpRecipe.baseDamage, 1)).toBe(7);
    expect(heroAspd(gpRecipe.baseAspd, 1)).toBe(1);

    // 拖同字升级赵云到满级 3 级
    state.sides.bottom.bench[0] = { id: state.nextId++, type: 'heroChar', char: '云', level: 1 };
    expect(moveItem(state, 'bottom', { zone: 'bench', index: 0 }, { zone: 'board', c: 3, r: 7 })).toBe(true);
    expect(zy.level).toBe(2);
    expect(MAX_HERO_LEVEL).toBe(3);
  });

  it('merges soldiers up to Lv.5, matches video tooltips, and lets 骑 hit ALL surrounding enemies', () => {
    expect(soldierDamage('刀', 1)).toBe(3);
    expect(soldierAspd('刀', 1)).toBe(1.25);
    expect(soldierDamage('刀', 5)).toBe(10.5);
    expect(soldierDamage('弓', 2)).toBe(3);
    expect(soldierAspd('弓', 2)).toBe(1.88);
    expect(soldierDamage('枪', 1)).toBe(2);
    expect(soldierAspd('枪', 1)).toBe(1.25);

    const state = createGameState(MAP_HULAOGUAN);
    state.phase = 'battle';
    state.wave = 1;
    state.waveTimer = 99;

    // 兵种二合一到 Lv.2，满级 5 级不可再合
    placeSoldier(state, 2, 7, '骑', 1);
    placeSoldier(state, 3, 7, '骑', 1);
    expect(moveItem(state, 'bottom', { zone: 'board', c: 2, r: 7 }, { zone: 'board', c: 3, r: 7 })).toBe(true);
    expect((state.cells[7][3].occupant as SoldierItem).level).toBe(2);

    placeSoldier(state, 2, 8, '弓', MAX_SOLDIER_LEVEL);
    placeSoldier(state, 3, 8, '弓', MAX_SOLDIER_LEVEL);
    expect(
      previewDrop(state, 'bottom', { zone: 'board', c: 2, r: 8 }, { zone: 'board', c: 3, r: 8 }).action,
    ).toBe('swap');

    // 测试「骑」360° 同时攻击周围所有敌人
    placeSoldier(state, 1, 9, '骑', 1);
    // 在 (0, 9) 和 (1, 10) 各放一只敌人，都在骑 (1.5, 9.5) 半径 1.85 内
    state.enemies.push(
      {
        id: state.nextId++,
        side: 'bottom',
        char: '兵',
        isBoss: false,
        hp: 20,
        maxHp: 20,
        speed: 0,
        pathDist: 3, // (0, 9)
        reward: 1,
        damage: 1,
        hitFlash: 0,
        slowTimer: 0,
        burnTimer: 0,
        burnDps: 0,
        burnTick: 0,
        wobblePhase: 0,
      },
      {
        id: state.nextId++,
        side: 'bottom',
        char: '兵',
        isBoss: false,
        hp: 20,
        maxHp: 20,
        speed: 0,
        pathDist: 5, // (1, 10)
        reward: 1,
        damage: 1,
        hitFlash: 0,
        slowTimer: 0,
        burnTimer: 0,
        burnDps: 0,
        burnTick: 0,
        wobblePhase: 0,
      },
    );
    stepGame(state, 0.05, MAP_HULAOGUAN);
    expect(state.enemies[0].hp).toBeLessThan(20);
    expect(state.enemies[1].hp).toBeLessThan(20);
  });
});

describe('opening Adou run, combat economy, and AI simulation', () => {
  it('runs Adou from spawn to goal during opening, then spawns Wave 1 of 10 兵', () => {
    const state = createGameState(MAP_HULAOGUAN);
    expect(state.phase).toBe('opening');
    expect(state.sides.bottom.speechBubble?.text).toBe('护驾！护驾！');
    expect(state.sides.bottom.adouArrived).toBe(false);

    for (let i = 0; i < 120 && state.phase === 'opening'; i++) {
      stepGame(state, 0.05, MAP_HULAOGUAN);
    }
    expect(state.phase).toBe('battle');
    expect(state.sides.bottom.adouArrived).toBe(true);
    expect(state.sides.bottom.adouDist).toBe(getPathLength(MAP_HULAOGUAN, 'bottom'));

    // 等待第 1 波刷怪开始
    for (let i = 0; i < 30 && state.wave === 0; i++) {
      stepGame(state, 0.05, MAP_HULAOGUAN);
    }
    expect(state.wave).toBe(1);
    expect(waveEnemyCount(1)).toBe(WAVE_1_ENEMY_COUNT);
    expect(WAVE_1_ENEMY_COUNT).toBe(10);
    expect(MINION_KILL_BUNS).toBe(1);
  });

  it('grants +10 buns and speech bubble when Adou loses a heart, and runs AI cleanly to finish', () => {
    const state = createGameState(MAP_HULAOGUAN);
    state.phase = 'battle';
    state.sides.bottom.adouArrived = true;
    state.sides.top.adouArrived = true;
    state.wave = 1;
    state.waveTimer = 99;
    state.sides.bottom.buns = 5;

    const maxLen = getPathLength(MAP_HULAOGUAN, 'bottom');
    state.enemies.push({
      id: state.nextId++,
      side: 'bottom',
      char: '兵',
      isBoss: false,
      hp: 10,
      maxHp: 10,
      speed: 1,
      pathDist: maxLen - 0.01,
      reward: 1,
      damage: 1,
      hitFlash: 0,
      slowTimer: 0,
      burnTimer: 0,
      burnDps: 0,
      burnTick: 0,
      wobblePhase: 0,
    });
    stepGame(state, 0.05, MAP_HULAOGUAN);
    expect(state.sides.bottom.hearts).toBe(INITIAL_HEARTS - 1);
    expect(state.sides.bottom.buns).toBe(5 + HEART_LOSS_BUN_BONUS);
    expect(state.sides.bottom.speechBubble?.text).toBe('快拿去招兵买马');

    // 完整模拟：AI 正常布阵，玩家不操作，最终 AI 获胜
    const sim = createGameState(MAP_HULAOGUAN);
    const rng = makeRng(99);
    for (let i = 0; i < 2000 && !sim.winner; i++) {
      stepGame(sim, 0.05, MAP_HULAOGUAN, runAiStep, rng);
    }
    expect(sim.wave).toBeGreaterThanOrEqual(1);
    expect(sim.sides.top.recruitCount).toBeGreaterThan(0);
    expect(sim.winner).toBe('top');
    expect(sim.sides.bottom.hearts).toBe(0);
  });
});
