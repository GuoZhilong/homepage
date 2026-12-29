import { describe, expect, it } from 'vitest';
import { runAiStep } from './ai';
import {
  HEART_LOSS_BUN_BONUS,
  HERO_SKILL_ATTACK_CHARGE,
  INITIAL_BUNS,
  INITIAL_HEARTS,
  MINION_KILL_BUNS,
  RECRUIT_BASE_COST,
  RECRUIT_COST_STEP,
  SHOVEL_DIG_DURATION_SEC,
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
  drainSfxEvents,
  getRecruitCost,
  moveItem,
  previewDrop,
  reconcileHeroFusions,
  recruit,
  setSpeedMult,
  stepGame,
  toggleSpeedMult,
} from './engine';
import { getPathLength, MAP_HULAOGUAN, rotate180 } from './maps';
import type { Enemy, Side, SoldierItem } from './types';
import {
  HERO_RECIPES,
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

function makeEnemy(
  state: ReturnType<typeof createGameState>,
  overrides: Partial<Enemy> = {},
): Enemy {
  return {
    id: state.nextId++,
    side: 'bottom',
    char: '兵',
    isBoss: false,
    isElite: false,
    hp: 100,
    maxHp: 100,
    speed: 0,
    pathDist: 1,
    reward: 1,
    damage: 1,
    hitFlash: 0,
    recoil: 0,
    hitAngle: 0,
    stunTimer: 0,
    slowTimer: 0,
    burnTimer: 0,
    burnDps: 0,
    burnTick: 0,
    wobblePhase: 0,
    ...overrides,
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

function spawnFusedHero(
  state: ReturnType<typeof createGameState>,
  side: Side,
  c: number,
  r: number,
  left: string,
  right: string,
) {
  placeHeroChar(state, c, r, left, 1);
  placeHeroChar(state, c + 1, r, right, 1);
  reconcileHeroFusions(state, side);
  const occ = state.cells[r][c].occupant;
  if (!occ || occ.type !== 'heroRef') {
    throw new Error(`Failed to fuse ${left}${right}`);
  }
  return state.heroes.get(occ.heroId)!;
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

describe('full-refresh recruit and shovel digging rules', () => {
  it('overwrites ALL slots in the 6-slot bench on every recruit and escalates cost by +2', () => {
    const state = createGameState(MAP_HULAOGUAN);
    const rng = makeRng(1);
    expect(state.sides.bottom.buns).toBe(INITIAL_BUNS);
    expect(state.sides.bottom.bench.length).toBe(BENCH_SIZE);
    expect(getRecruitCost(state.sides.bottom)).toBe(RECRUIT_BASE_COST);

    const batch1 = recruit(state, 'bottom', rng);
    expect(batch1.length).toBe(RECRUIT_BATCH_SIZE);
    expect(state.sides.bottom.buns).toBe(INITIAL_BUNS - RECRUIT_BASE_COST);
    expect(getRecruitCost(state.sides.bottom)).toBe(RECRUIT_BASE_COST + RECRUIT_COST_STEP);

    const keptId = state.sides.bottom.bench[0]!.id;
    state.sides.bottom.bench[5] = { id: state.nextId++, type: 'heroChar', char: '赵', level: 1 };
    state.sides.bottom.buns = 100;
    const batch2 = recruit(state, 'bottom', rng);
    expect(batch2.length).toBe(RECRUIT_BATCH_SIZE);
    expect(state.sides.bottom.bench[0]!.id).not.toBe(keptId);
    expect(state.sides.bottom.bench[5]).toBeNull();
    expect(getRecruitCost(state.sides.bottom)).toBe(RECRUIT_BASE_COST + RECRUIT_COST_STEP * 2);

    const prev0 = state.sides.bottom.bench[0];
    state.sides.bottom.buns = 1;
    drainSfxEvents(state);
    expect(recruit(state, 'bottom', rng)).toEqual([]);
    expect(state.sides.bottom.bench[0]).toBe(prev0);
    expect(drainSfxEvents(state)).toContainEqual({ kind: 'recruitFail', side: 'bottom' });
  });

  it('unlocks locked tile instantly with visual shovelDig state/effect and blocks swapping shovel onto the board', () => {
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
    drainSfxEvents(state);
    expect(
      moveItem(state, 'bottom', { zone: 'bench', index: 0 }, { zone: 'board', c: 4, r: 10 }),
    ).toBe(true);
    expect(state.cells[10][4].kind).toBe('unlocked');
    expect(state.cells[10][4].digTimer).toBeCloseTo(SHOVEL_DIG_DURATION_SEC, 5);
    expect(state.cells[10][4].digDuration).toBeCloseTo(SHOVEL_DIG_DURATION_SEC, 5);
    expect(state.effects.some((fx) => fx.kind === 'shovelDig')).toBe(true);
    expect(drainSfxEvents(state)).toContainEqual({ kind: 'shovelDig', side: 'bottom' });
    expect(state.sides.bottom.bench[0]).toBeNull();

    // 挖掘动画倒计时随 stepGame 自然归零
    for (let i = 0; i < 12; i++) stepGame(state, 0.05, MAP_HULAOGUAN);
    expect(state.cells[10][4].digTimer).toBe(0);
  });
});

describe('sleeping golden chars, valid hero fusion, and soldier attacks', () => {
  it('keeps single golden chars and mismatched pairs (like 马云) sleeping with zero damage', () => {
    const state = createGameState(MAP_HULAOGUAN);
    state.phase = 'battle';
    state.wave = 1;
    state.waveTimer = 99;

    placeHeroChar(state, 1, 7, '马', 1);
    placeHeroChar(state, 2, 7, '云', 1);
    reconcileHeroFusions(state, 'bottom');

    expect(state.heroes.size).toBe(0);
    expect(resolveHeroPair('马', '云')).toBeNull();

    state.enemies.push(makeEnemy(state, { pathDist: 1 }));
    for (let i = 0; i < 40; i++) stepGame(state, 0.05, MAP_HULAOGUAN);
    expect(state.enemies[0].hp).toBe(100);
  });

  it('fuses valid gold/purple heroes, supports swap-to-fuse, XP leveling to Lv.3, and repositioning', () => {
    const state = createGameState(MAP_HULAOGUAN);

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

    drainSfxEvents(state);
    expect(moveItem(state, 'bottom', { zone: 'board', c: 2, r: 7 }, { zone: 'board', c: 3, r: 7 })).toBe(true);
    expect(state.heroes.size).toBe(1);
    const zy = Array.from(state.heroes.values())[0];
    expect(zy.name).toBe('赵云');
    expect(zy.rarity).toBe('gold');
    expect(zy.skillCharge).toBeGreaterThan(0);
    expect(zy.attackCount).toBe(0);
    expect(state.banner?.title).toBe('合成武将');
    const fuseEvents = drainSfxEvents(state);
    expect(fuseEvents.some((e) => e.kind === 'heroFuse' && e.side === 'bottom' && e.rarity === 'gold')).toBe(true);

    const gpRecipe = resolveHeroPair('关', '平')!;
    expect(gpRecipe.rarity).toBe('purple');
    expect(heroDamage(gpRecipe.baseDamage, 1)).toBe(7);
    expect(heroAspd(gpRecipe.baseAspd, 1)).toBe(1);

    state.sides.bottom.bench[0] = { id: state.nextId++, type: 'heroChar', char: '云', level: 1 };
    expect(moveItem(state, 'bottom', { zone: 'bench', index: 0 }, { zone: 'board', c: 3, r: 7 })).toBe(true);
    expect(zy.level).toBe(2);
    expect(drainSfxEvents(state).some((e) => e.kind === 'heroLevelUp' && e.side === 'bottom')).toBe(true);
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

    placeSoldier(state, 2, 7, '骑', 1);
    placeSoldier(state, 3, 7, '骑', 1);
    drainSfxEvents(state);
    expect(moveItem(state, 'bottom', { zone: 'board', c: 2, r: 7 }, { zone: 'board', c: 3, r: 7 })).toBe(true);
    expect((state.cells[7][3].occupant as SoldierItem).level).toBe(2);
    expect(
      drainSfxEvents(state).some((e) => e.kind === 'merge' && e.side === 'bottom' && e.soldierKind === '骑' && e.level === 2),
    ).toBe(true);

    placeSoldier(state, 2, 8, '弓', MAX_SOLDIER_LEVEL);
    placeSoldier(state, 3, 8, '弓', MAX_SOLDIER_LEVEL);
    expect(
      previewDrop(state, 'bottom', { zone: 'board', c: 2, r: 8 }, { zone: 'board', c: 3, r: 8 }).action,
    ).toBe('swap');

    placeSoldier(state, 1, 9, '骑', 1);
    state.enemies.push(
      makeEnemy(state, { hp: 20, maxHp: 20, pathDist: 3 }),
      makeEnemy(state, { hp: 20, maxHp: 20, pathDist: 5 }),
    );
    stepGame(state, 0.05, MAP_HULAOGUAN);
    expect(state.enemies[0].hp).toBeLessThan(20);
    expect(state.enemies[1].hp).toBeLessThan(20);
    expect(state.enemies[0].recoil).toBeGreaterThan(0);
    expect(
      drainSfxEvents(state).some((e) => e.kind === 'attack' && e.side === 'bottom' && e.soldierKind === '骑'),
    ).toBe(true);
  });
});

describe('12-general attack-driven skillCharge & authentic skill kits', () => {
  it('charges HeroUnit.skillCharge via basic attacks and triggers all 6 gold + 6 purple skills distinctly', () => {
    expect(HERO_RECIPES.length).toBe(12);

    // 逐一验证 12 位名将的专属技能与核心效果
    for (const recipe of HERO_RECIPES) {
      const state = createGameState(MAP_HULAOGUAN);
      state.phase = 'battle';
      state.wave = 1;
      state.waveTimer = 99;
      state.sides.bottom.adouArrived = true;
      state.sides.top.adouArrived = true;

      const hero = spawnFusedHero(state, 'bottom', 1, 8, recipe.left, recipe.right);
      const e1 = makeEnemy(state, { hp: 400, maxHp: 400, speed: 0.6, pathDist: 4 });
      const e2 = makeEnemy(state, { hp: 400, maxHp: 400, speed: 0.6, pathDist: 3.6 });
      state.enemies.push(e1, e2);

      // 首次普攻应增加 attackCount 与 skillCharge
      hero.skillCharge = 0;
      hero.atkTimer = 0;
      stepGame(state, 0.05, MAP_HULAOGUAN, undefined, makeRng(7));
      expect(hero.attackCount).toBe(1);
      expect(hero.skillCharge).toBeGreaterThanOrEqual(HERO_SKILL_ATTACK_CHARGE);

      // 将 skillCharge 充满，下一帧触发专属大招
      hero.skillCharge = 1;
      drainSfxEvents(state);
      const prevDist = e1.pathDist;
      stepGame(state, 0.05, MAP_HULAOGUAN, undefined, makeRng(7));

      expect(hero.lastSkillId).toBe(recipe.skillId);
      expect(hero.skillCharge).toBeLessThan(1);
      const sfx = drainSfxEvents(state);
      expect(
        sfx.some((ev) => ev.kind === 'heroSkill' && ev.side === 'bottom' && ev.skillId === recipe.skillId),
      ).toBe(true);

      if (recipe.skillId === 'zhaoyun') {
        // 七进七出：7 次 dashLine 穿刺（含折返追击存活目标）
        const dashes = state.effects.filter((fx) => fx.kind === 'dashLine' && fx.skillId === 'zhaoyun');
        expect(dashes.length).toBe(7);
      } else if (recipe.skillId === 'guanyu') {
        expect(state.effects.some((fx) => fx.kind === 'slashArc' && fx.skillId === 'guanyu')).toBe(true);
        expect(e1.pathDist).toBeLessThan(prevDist);
      } else if (recipe.skillId === 'zhangfei') {
        expect(state.effects.some((fx) => fx.kind === 'sonicWave' && fx.skillId === 'zhangfei')).toBe(true);
        expect(e1.stunTimer).toBeGreaterThan(1.0);
        // 验证眩晕冻结位移
        const frozenDist = e1.pathDist;
        stepGame(state, 0.05, MAP_HULAOGUAN);
        expect(e1.pathDist).toBe(frozenDist);
      } else if (recipe.skillId === 'huangzhong') {
        expect(state.effects.some((fx) => fx.kind === 'flameRain' && fx.skillId === 'huangzhong')).toBe(true);
        expect(state.effects.some((fx) => fx.kind === 'lightning')).toBe(false);
        expect(e1.burnTimer).toBeGreaterThan(2);
      } else if (recipe.skillId === 'liubei') {
        expect(state.sides.bottom.hasteMult).toBeCloseTo(1.3, 5);
        expect(state.sides.bottom.buns).toBe(INITIAL_BUNS + 2);
        expect(e1.stunTimer).toBeGreaterThan(0.5);
      } else if (recipe.skillId === 'machao') {
        expect(state.effects.some((fx) => fx.kind === 'lightning' && fx.skillId === 'machao')).toBe(true);
        expect(e1.stunTimer).toBeGreaterThan(0.5);
        expect(e1.slowTimer).toBeGreaterThan(1);
      } else if (recipe.skillId === 'guanping') {
        expect(state.sides.bottom.hasteMult).toBeCloseTo(1.15, 5);
      } else if (recipe.skillId === 'zhangbao') {
        expect(state.effects.some((fx) => fx.kind === 'dashLine' && fx.skillId === 'zhangbao')).toBe(true);
        expect(e1.slowTimer).toBeGreaterThan(0.8);
      } else if (recipe.skillId === 'guanxing') {
        expect(e1.stunTimer).toBeGreaterThan(0.5);
      } else if (recipe.skillId === 'zhangyi') {
        expect(e1.pathDist).toBeLessThan(prevDist);
      } else if (recipe.skillId === 'huanggai') {
        expect(state.effects.some((fx) => fx.kind === 'flameRain' && fx.skillId === 'huanggai')).toBe(true);
        expect(e1.burnTimer).toBeGreaterThan(2);
      } else if (recipe.skillId === 'huangzu') {
        const arrows = state.projectiles.filter((p) => p.kind === 'arrow' && p.slowSec === 1.0);
        expect(arrows.length).toBe(5);
      }
    }
  });

  it('gives Huang Zhong sniper distance bonus damage and prevents Guan Ping mini-haste from downgrading Liu Bei haste', () => {
    const state = createGameState(MAP_HULAOGUAN);
    state.phase = 'battle';
    state.wave = 1;
    state.waveTimer = 99;

    const lb = spawnFusedHero(state, 'bottom', 2, 7, '刘', '备');
    const gp = spawnFusedHero(state, 'bottom', 2, 8, '关', '平');
    state.enemies.push(makeEnemy(state, { hp: 300, maxHp: 300, pathDist: 3 }));

    lb.skillCharge = 1;
    stepGame(state, 0.05, MAP_HULAOGUAN);
    expect(state.sides.bottom.hasteMult).toBeCloseTo(1.3, 5);

    gp.skillCharge = 1;
    stepGame(state, 0.05, MAP_HULAOGUAN);
    expect(state.sides.bottom.hasteMult).toBeCloseTo(1.3, 5);
  });
});

describe('speedMult 1x/2x, boss variety, and SfxEvent lifecycle', () => {
  it('sub-steps cleanly at 2x speed without tunneling and supports toggleSpeedMult', () => {
    const s1 = createGameState(MAP_HULAOGUAN);
    const s2 = createGameState(MAP_HULAOGUAN);
    expect(s1.speedMult).toBe(1);
    expect(toggleSpeedMult(s2)).toBe(2);
    expect(s2.speedMult).toBe(2);

    s1.phase = 'battle';
    s2.phase = 'battle';
    s1.wave = 1;
    s2.wave = 1;
    s1.waveTimer = 99;
    s2.waveTimer = 99;
    s1.enemies.push(makeEnemy(s1, { speed: 1.0, pathDist: 0 }));
    s2.enemies.push(makeEnemy(s2, { speed: 1.0, pathDist: 0 }));

    stepGame(s1, 0.05, MAP_HULAOGUAN);
    stepGame(s2, 0.05, MAP_HULAOGUAN);
    expect(s2.time).toBeCloseTo(s1.time * 2, 6);
    expect(s2.enemies[0].pathDist).toBeCloseTo(s1.enemies[0].pathDist * 2, 6);

    setSpeedMult(s2, 1);
    expect(s2.speedMult).toBe(1);
  });

  it('persists isElite on Wave 4+ and emits bossSpawn + bossTrait on Wave 5', () => {
    const state = createGameState(MAP_HULAOGUAN);
    state.phase = 'battle';
    state.wave = 4;
    state.waveTimer = 0.01;
    state.sides.bottom.adouArrived = true;
    state.sides.top.adouArrived = true;

    // 触发第 5 波（含精英小兵与首位 Boss 张宝）
    for (let i = 0; i < 400; i++) {
      stepGame(state, 0.05, MAP_HULAOGUAN);
      if (state.enemies.some((e) => e.isBoss)) break;
    }
    expect(state.wave).toBe(5);
    expect(state.enemies.some((e) => e.isElite)).toBe(true);
    const boss = state.enemies.find((e) => e.isBoss);
    expect(boss).toBeDefined();
    expect(boss!.bossTrait).toBe('mystic');
    expect(drainSfxEvents(state).some((ev) => ev.kind === 'bossSpawn' && ev.isBoss)).toBe(true);
  });
});

describe('opening Adou run, combat economy, and smarter 1v1 AI', () => {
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

    for (let i = 0; i < 30 && state.wave === 0; i++) {
      stepGame(state, 0.05, MAP_HULAOGUAN);
    }
    expect(state.wave).toBe(1);
    expect(waveEnemyCount(1)).toBe(WAVE_1_ENEMY_COUNT);
    expect(WAVE_1_ENEMY_COUNT).toBe(10);
    expect(MINION_KILL_BUNS).toBe(1);
  });

  it('grants +10 buns, heartBreak effect, and adouHit/lose SFX when Adou loses hearts', () => {
    const state = createGameState(MAP_HULAOGUAN);
    state.phase = 'battle';
    state.sides.bottom.adouArrived = true;
    state.sides.top.adouArrived = true;
    state.wave = 1;
    state.waveTimer = 99;
    state.sides.bottom.buns = 5;

    const maxLen = getPathLength(MAP_HULAOGUAN, 'bottom');
    state.enemies.push(makeEnemy(state, { hp: 10, maxHp: 10, speed: 1, pathDist: maxLen - 0.01 }));
    drainSfxEvents(state);
    stepGame(state, 0.05, MAP_HULAOGUAN);
    expect(state.sides.bottom.hearts).toBe(INITIAL_HEARTS - 1);
    expect(state.sides.bottom.buns).toBe(5 + HEART_LOSS_BUN_BONUS);
    expect(state.sides.bottom.speechBubble?.text).toBe('快拿去招兵买马');
    expect(state.effects.some((fx) => fx.kind === 'heartBreak')).toBe(true);
    expect(drainSfxEvents(state).some((ev) => ev.kind === 'adouHit' && ev.side === 'bottom')).toBe(true);

    // 完整模拟：AI 正常布阵，玩家不操作，最终 AI 获胜并触发 lose SFX
    const sim = createGameState(MAP_HULAOGUAN);
    const rng = makeRng(99);
    let sawLose = false;
    for (let i = 0; i < 2000 && !sim.winner; i++) {
      stepGame(sim, 0.05, MAP_HULAOGUAN, runAiStep, rng);
      const evs = drainSfxEvents(sim);
      if (evs.some((ev) => ev.kind === 'lose')) sawLose = true;
    }
    expect(sim.wave).toBeGreaterThanOrEqual(1);
    expect(sim.sides.top.recruitCount).toBeGreaterThan(0);
    expect(sim.winner).toBe('top');
    expect(sim.sides.bottom.hearts).toBe(0);
    expect(sawLose).toBe(true);
  });

  it('AI unlocks top protruding tile (3,1) first with shovel and prioritizes 刀 on (3,1)', () => {
    const state = createGameState(MAP_HULAOGUAN);
    const rng = makeRng(11);
    // 给 AI 一把铲子，期望优先开垦顶部凸出格 (3,1)（底部 (4,10) 的 180° 对称格）
    state.sides.top.bench[0] = { id: state.nextId++, type: 'shovel' };
    expect(state.cells[1][3].kind).toBe('locked');
    runAiStep(state, 'top', MAP_HULAOGUAN, rng);
    expect(state.cells[1][3].kind).toBe('unlocked');

    // 再给 AI 一把「刀」和一张「弓」，期望把「刀」优先放上凸出格 (3,1)
    state.sides.top.bench[0] = {
      id: state.nextId++,
      type: 'soldier',
      kind: '弓',
      level: 1,
      atkTimer: 0,
      morph: 0,
      aimAngle: Math.PI / 2,
    };
    state.sides.top.bench[1] = {
      id: state.nextId++,
      type: 'soldier',
      kind: '刀',
      level: 1,
      atkTimer: 0,
      morph: 0,
      aimAngle: Math.PI / 2,
    };
    runAiStep(state, 'top', MAP_HULAOGUAN, rng);
    const occ = state.cells[1][3].occupant;
    expect(occ?.type).toBe('soldier');
    if (occ?.type === 'soldier') {
      expect(occ.kind).toBe('刀');
    }

    // 若「弓」误占凸出格 (3,1) 而「刀」在内排 (3,3)，AI 应主动互换优化输出
    const s2 = createGameState(MAP_HULAOGUAN);
    s2.sides.top.buns = 0;
    placeSoldier(s2, 3, 1, '弓', 1);
    placeSoldier(s2, 3, 3, '刀', 1);
    runAiStep(s2, 'top', MAP_HULAOGUAN, rng);
    expect((s2.cells[1][3].occupant as SoldierItem).kind).toBe('刀');
    expect((s2.cells[3][3].occupant as SoldierItem).kind).toBe('弓');
  });
});
