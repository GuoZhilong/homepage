import { describe, expect, it } from 'vitest';
import { getStageDef, stageToMatchConfig } from '../meta/stages';
import { getWeaponAtk, getWeaponById } from '../meta/weapons';
import { runAiStep } from './ai';
import {
  BRUSH_CHARGE_KILLS,
  DRILL_SUCCESS_CHANCE,
  HASTE_UNIT_DURATION_SEC,
  HASTE_UNIT_MULT,
  HEART_LOSS_BUN_BONUS,
  HERO_ATTACK_XP,
  HERO_CHAR_SELL_BUNS,
  HERO_FUSED_SELL_BUNS,
  HERO_KILL_XP,
  HERO_SKILL_ATTACK_CHARGE,
  INITIAL_BUNS,
  INITIAL_HEARTS,
  INK_SLOW_DURATION_SEC,
  INK_SLOW_MULT,
  LUOYANG_SHOVEL_INTERVAL_SEC,
  MAX_PEASANT_LEVEL,
  MINION_KILL_BUNS,
  PEASANT_INTERVAL_BY_LEVEL,
  RECRUIT_ANIM_DURATION_SEC,
  RECRUIT_BASE_COST,
  RECRUIT_COST_STEP,
  SHOVEL_DIG_DURATION_SEC,
  SOLDIER_SELL_BUNS,
  TACTICAL_COOLDOWNS,
  TACTICAL_INITIAL_CD,
  TALISMAN_CHARGE_KILLS,
  TRAP_BOSS_STUN_SEC,
  TRAP_CHARGES,
  TRAP_STUN_SEC,
  WAVE_1_ENEMY_COUNT,
  WAVE_CLEAR_TOOL_CHARGE,
  waveEnemyCount,
  waveMinionHp,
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
  applyBrushRewrite,
  applyDivineTalisman,
  canUseDivineTalisman,
  canUseTactical,
  castTactical,
  countLockedCells,
  createGameState,
  drainSfxEvents,
  ENEMY_SPAWN_DIST,
  getBrushOptions,
  getEligibleHeroChars,
  getRecruitCost,
  getSellValue,
  getWaveProgress,
  moveItem,
  previewDrop,
  reconcileHeroFusions,
  recruit,
  sellCell,
  setSpeedMult,
  stepGame,
  toggleSpeedMult,
  useTactical,
} from './engine';
import {
  ALL_MAPS,
  countRoadCoverage,
  getMapById,
  getPathLength,
  MAP_CHANGBANPO,
  MAP_CHIBI,
  MAP_HULAOGUAN,
  rotate180,
  samplePath,
} from './maps';
import type { Enemy, PeasantItem, Side, SoldierItem } from './types';
import {
  HERO_RECIPES,
  heroAspd,
  heroDamage,
  peasantInterval,
  resolveHeroPair,
  SOLDIER_KINDS,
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
    laneOffset: 0,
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
  it('is strictly 180-degree symmetric 8x10 full rectangle with 0 void, 16 road, and 24 buildable (6 unlocked + 18 locked) per side', () => {
    const state = createGameState(MAP_HULAOGUAN);
    expect(state.cells.length).toBe(BOARD_ROWS);
    expect(state.cells[0].length).toBe(BOARD_COLS);
    expect(BOARD_COLS).toBe(8);
    expect(BOARD_ROWS).toBe(10);

    let topBuild = 0;
    let botBuild = 0;
    let topRoad = 0;
    let botRoad = 0;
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
        if (a.kind === 'road') {
          if (a.owner === 'top') topRoad++;
          else botRoad++;
        } else if (a.kind === 'void') {
          voidCount++;
        } else if (a.owner === 'top') {
          topBuild++;
        } else {
          botBuild++;
        }
      }
    }
    expect(voidCount).toBe(0);
    expect(topRoad).toBe(16);
    expect(botRoad).toBe(16);
    expect(topBuild).toBe(24);
    expect(botBuild).toBe(24);
    expect(countLockedCells(state, 'bottom')).toBe(18);
    expect(countLockedCells(state, 'top')).toBe(18);

    // 校验关键边界坐标：出怪口、阿斗终点、凸出阵地与底/顶边可开垦暗格
    expect(state.cells[5][0].isSpawn).toBe(true);
    expect(state.cells[5][7].isGoal).toBe(true);
    expect(state.cells[4][7].isSpawn).toBe(true);
    expect(state.cells[4][0].isGoal).toBe(true);
    expect(state.cells[8][4].kind).toBe('locked');
    expect(state.cells[1][3].kind).toBe('locked');
    for (const c of [0, 1, 2, 6, 7]) {
      expect(state.cells[9][c].kind).toBe('locked');
      expect(state.cells[9][c].owner).toBe('bottom');
    }
    for (const c of [0, 1, 5, 6, 7]) {
      expect(state.cells[0][c].kind).toBe('locked');
      expect(state.cells[0][c].owner).toBe('top');
    }
    for (let r = 6; r <= 7; r++) {
      for (let c = 2; c <= 4; c++) {
        expect(state.cells[r][c].kind).toBe('unlocked');
      }
    }
    for (let r = 2; r <= 3; r++) {
      for (let c = 3; c <= 5; c++) {
        expect(state.cells[r][c].kind).toBe('unlocked');
      }
    }
  });

  it('protruding tile (4,8) puts 刀 (range 1.5) in range of exactly 5 road tiles', () => {
    const daoRange = SOLDIER_STATS['刀'].range;
    expect(daoRange).toBe(1.5);
    const covered = MAP_HULAOGUAN.bottomPath.filter(
      (p) => Math.hypot(p.c - 4, p.r - 8) <= daoRange,
    );
    expect(covered.length).toBe(5);
    expect(covered).toEqual([
      { c: 3, r: 8 },
      { c: 3, r: 9 },
      { c: 4, r: 9 },
      { c: 5, r: 9 },
      { c: 5, r: 8 },
    ]);
    expect(countRoadCoverage(MAP_HULAOGUAN, 'bottom', 4.5, 8.5, 1.5)).toBe(5);
    expect(countRoadCoverage(MAP_CHIBI, 'bottom', 1.5, 8.5, 1.5)).toBe(6);
  });

  it('validates all Three Kingdoms maps (虎牢关, 长坂坡, 赤壁) for 180-deg symmetry, 0 void, contiguous paths, valid unlocked subsets, and AI shovel playability', () => {
    expect(ALL_MAPS.map((m) => m.id)).toEqual(['hulaoguan', 'changbanpo', 'chibi']);
    expect(getMapById('hulaoguan')).toBe(MAP_HULAOGUAN);
    expect(getMapById('changbanpo')).toBe(MAP_CHANGBANPO);
    expect(getMapById('chibi')).toBe(MAP_CHIBI);
    expect(getMapById('unknown')).toBe(MAP_HULAOGUAN);

    expect(MAP_CHANGBANPO.bottomPath.length).toBe(16);
    expect(MAP_CHANGBANPO.bottomBuildable.length).toBe(24);
    expect(MAP_CHIBI.bottomPath.length).toBe(18);
    expect(MAP_CHIBI.bottomBuildable.length).toBe(22);

    for (const map of ALL_MAPS) {
      const state = createGameState(map);
      expect(state.mapId).toBe(map.id);
      expect(state.mapName).toBe(map.name);

      // 1. 严格 180° 对称且零 void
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
          if (a.kind === 'void') voidCount++;
        }
      }
      expect(voidCount).toBe(0);

      // 2. 双向路径均正交步长=1、无重复格
      for (const path of [map.bottomPath, map.topPath]) {
        const seen = new Set<string>();
        for (let i = 0; i < path.length; i++) {
          const p = path[i];
          expect(p.c).toBeGreaterThanOrEqual(0);
          expect(p.c).toBeLessThan(BOARD_COLS);
          expect(p.r).toBeGreaterThanOrEqual(0);
          expect(p.r).toBeLessThan(BOARD_ROWS);
          const key = `${p.c},${p.r}`;
          expect(seen.has(key)).toBe(false);
          seen.add(key);
          if (i > 0) {
            const prev = path[i - 1];
            expect(Math.abs(p.c - prev.c) + Math.abs(p.r - prev.r)).toBe(1);
          }
        }
      }

      // 3. initialUnlocked 必须是 buildable 的子集且均为 6 格
      expect(map.bottomInitialUnlocked.length).toBe(6);
      expect(map.topInitialUnlocked.length).toBe(6);
      const botBuildSet = new Set(map.bottomBuildable.map((p) => `${p.c},${p.r}`));
      const topBuildSet = new Set(map.topBuildable.map((p) => `${p.c},${p.r}`));
      for (const u of map.bottomInitialUnlocked) {
        expect(botBuildSet.has(`${u.c},${u.r}`)).toBe(true);
      }
      for (const u of map.topInitialUnlocked) {
        expect(topBuildSet.has(`${u.c},${u.r}`)).toBe(true);
      }
    }

    // 4. 验证 AI 在「长坂坡」与「赤壁」上均能用铲子优先开垦高价值三面临路暗格
    const rng = makeRng(77);
    const cbpState = createGameState(MAP_CHANGBANPO);
    const lockedBeforeCbp = countLockedCells(cbpState, 'top');
    cbpState.sides.top.bench[0] = { id: cbpState.nextId++, type: 'shovel' };
    runAiStep(cbpState, 'top', MAP_CHANGBANPO, rng);
    expect(countLockedCells(cbpState, 'top')).toBe(lockedBeforeCbp - 1);

    const cbState = createGameState(MAP_CHIBI);
    const lockedBeforeCb = countLockedCells(cbState, 'top');
    cbState.sides.top.bench[0] = { id: cbState.nextId++, type: 'shovel' };
    runAiStep(cbState, 'top', MAP_CHIBI, rng);
    expect(countLockedCells(cbState, 'top')).toBe(lockedBeforeCb - 1);
    // 赤壁顶部三面临路半岛为 (1,1) 或 (6,1)（底部 (6,8)/(1,8) 的 180° 对称格）
    expect(cbState.cells[1][1].kind === 'unlocked' || cbState.cells[1][6].kind === 'unlocked').toBe(true);
  });
});

describe('full-refresh recruit and shovel digging rules', () => {
  it('overwrites ALL slots in the 5-slot bench on every recruit, sets recruitAnimTimer=0.38, and escalates cost by +2', () => {
    const state = createGameState(MAP_HULAOGUAN);
    const rng = makeRng(1);
    expect(BENCH_SIZE).toBe(5);
    expect(RECRUIT_BATCH_SIZE).toBe(5);
    expect(state.sides.bottom.buns).toBe(INITIAL_BUNS);
    expect(state.sides.bottom.bench.length).toBe(5);
    expect(state.sides.bottom.recruitAnimTimer).toBe(0);
    expect(getRecruitCost(state.sides.bottom)).toBe(RECRUIT_BASE_COST);

    const batch1 = recruit(state, 'bottom', rng);
    expect(batch1.length).toBe(5);
    expect(state.sides.bottom.buns).toBe(INITIAL_BUNS - RECRUIT_BASE_COST);
    expect(state.sides.bottom.recruitAnimTimer).toBeCloseTo(RECRUIT_ANIM_DURATION_SEC, 5);
    expect(RECRUIT_ANIM_DURATION_SEC).toBeCloseTo(0.38, 5);
    expect(getRecruitCost(state.sides.bottom)).toBe(RECRUIT_BASE_COST + RECRUIT_COST_STEP);

    // 抛物线征兵动画计时随 stepGame 自然归零
    for (let i = 0; i < 10; i++) stepGame(state, 0.05, MAP_HULAOGUAN);
    expect(state.sides.bottom.recruitAnimTimer).toBe(0);

    const keptId0 = state.sides.bottom.bench[0]!.id;
    const keptId4 = state.sides.bottom.bench[4]!.id;
    state.sides.bottom.buns = 100;
    const batch2 = recruit(state, 'bottom', rng);
    expect(batch2.length).toBe(5);
    expect(state.sides.bottom.bench[0]!.id).not.toBe(keptId0);
    expect(state.sides.bottom.bench[4]!.id).not.toBe(keptId4);
    expect(state.sides.bottom.recruitAnimTimer).toBeCloseTo(RECRUIT_ANIM_DURATION_SEC, 5);
    expect(getRecruitCost(state.sides.bottom)).toBe(RECRUIT_BASE_COST + RECRUIT_COST_STEP * 2);

    const prev0 = state.sides.bottom.bench[0];
    state.sides.bottom.recruitAnimTimer = 0;
    state.sides.bottom.buns = 1;
    drainSfxEvents(state);
    expect(recruit(state, 'bottom', rng)).toEqual([]);
    expect(state.sides.bottom.bench[0]).toBe(prev0);
    expect(state.sides.bottom.recruitAnimTimer).toBe(0);
    expect(drainSfxEvents(state)).toContainEqual({ kind: 'recruitFail', side: 'bottom' });
  });

  it('unlocks locked protruding (4,8) and bottom-edge (2,9) tiles with shovelDig effect and blocks swapping shovel onto the board', () => {
    const state = createGameState(MAP_HULAOGUAN);
    state.sides.bottom.bench[0] = { id: state.nextId++, type: 'shovel' };
    state.sides.bottom.bench[1] = { id: state.nextId++, type: 'shovel' };
    placeSoldier(state, 2, 6, '刀', 1);

    expect(
      previewDrop(state, 'bottom', { zone: 'board', c: 2, r: 6 }, { zone: 'bench', index: 0 }).valid,
    ).toBe(false);
    expect(
      moveItem(state, 'bottom', { zone: 'board', c: 2, r: 6 }, { zone: 'bench', index: 0 }),
    ).toBe(false);

    expect(state.cells[8][4].kind).toBe('locked');
    drainSfxEvents(state);
    expect(
      moveItem(state, 'bottom', { zone: 'bench', index: 0 }, { zone: 'board', c: 4, r: 8 }),
    ).toBe(true);
    expect(state.cells[8][4].kind).toBe('unlocked');
    expect(state.cells[8][4].digTimer).toBeCloseTo(SHOVEL_DIG_DURATION_SEC, 5);
    expect(state.cells[8][4].digDuration).toBeCloseTo(SHOVEL_DIG_DURATION_SEC, 5);
    expect(state.effects.some((fx) => fx.kind === 'shovelDig')).toBe(true);
    expect(drainSfxEvents(state)).toContainEqual({ kind: 'shovelDig', side: 'bottom' });
    expect(state.sides.bottom.bench[0]).toBeNull();

    // 底边暗格 (2,9) 同样可被铲子开垦
    expect(state.cells[9][2].kind).toBe('locked');
    expect(
      moveItem(state, 'bottom', { zone: 'bench', index: 1 }, { zone: 'board', c: 2, r: 9 }),
    ).toBe(true);
    expect(state.cells[9][2].kind).toBe('unlocked');

    // 挖掘动画倒计时随 stepGame 自然归零
    for (let i = 0; i < 12; i++) stepGame(state, 0.05, MAP_HULAOGUAN);
    expect(state.cells[8][4].digTimer).toBe(0);
  });

  it('deduplicates hero chars within a recruit batch, excludes sleeping board chars and fully-fused hero chars, and keeps shared surnames eligible while unfused recipes remain', () => {
    // 1. 连续 150 次征兵：单次 5 槽批次内绝不出现重复武将单字
    const rng = makeRng(2026);
    const batchState = createGameState(MAP_HULAOGUAN);
    for (let i = 0; i < 150; i++) {
      batchState.sides.bottom.buns = 10000;
      const batch = recruit(batchState, 'bottom', rng);
      expect(batch.length).toBe(BENCH_SIZE);
      const seenChars = new Set<string>();
      for (const item of batch) {
        if (item.type === 'heroChar') {
          expect(seenChars.has(item.char)).toBe(false);
          seenChars.add(item.char);
        }
      }
    }

    // 2. 棋盘上已有休眠「备」时，征兵绝不再刷出第二个「备」
    const sleepState = createGameState(MAP_HULAOGUAN);
    placeHeroChar(sleepState, 2, 6, '备', 1);
    expect(getEligibleHeroChars(sleepState, 'bottom').some((e) => e.char === '备')).toBe(false);
    for (let i = 0; i < 120; i++) {
      sleepState.sides.bottom.buns = 10000;
      const batch = recruit(sleepState, 'bottom', rng);
      expect(batch.some((b) => b.type === 'heroChar' && b.char === '备')).toBe(false);
    }

    // 3. 棋盘已合体「刘备」后，征兵与改字笔均不再给出「刘」或「备」
    const lbState = createGameState(MAP_HULAOGUAN);
    spawnFusedHero(lbState, 'bottom', 2, 6, '刘', '备');
    const lbEligible = getEligibleHeroChars(lbState, 'bottom').map((e) => e.char);
    expect(lbEligible).not.toContain('刘');
    expect(lbEligible).not.toContain('备');
    for (let i = 0; i < 120; i++) {
      lbState.sides.bottom.buns = 10000;
      const batch = recruit(lbState, 'bottom', rng);
      expect(
        batch.some((b) => b.type === 'heroChar' && (b.char === '刘' || b.char === '备')),
      ).toBe(false);
    }
    placeHeroChar(lbState, 2, 7, '马', 1);
    placeHeroChar(lbState, 3, 7, '张', 1);
    const lbBrush = getBrushOptions(lbState, 'bottom', { zone: 'board', c: 2, r: 7 }).map(
      (o) => o.value,
    );
    expect(lbBrush).not.toContain('刘');
    expect(lbBrush).not.toContain('备');
    expect(lbBrush).not.toContain('张'); // 不重复建议棋盘已有休眠字「张」

    // 4. 棋盘已合体「关平」且无休眠「关」时，「关」仍可出（用于关羽/关兴），但「平」不再出现
    const gpState = createGameState(MAP_HULAOGUAN);
    spawnFusedHero(gpState, 'bottom', 2, 6, '关', '平');
    const gpEligible = getEligibleHeroChars(gpState, 'bottom').map((e) => e.char);
    expect(gpEligible).toContain('关');
    expect(gpEligible).not.toContain('平');
    for (let i = 0; i < 120; i++) {
      gpState.sides.bottom.buns = 10000;
      const batch = recruit(gpState, 'bottom', rng);
      expect(batch.some((b) => b.type === 'heroChar' && b.char === '平')).toBe(false);
    }

    // 5. 全部 12 位名将均已合体时，征兵优雅降级为 0 武将单字（仅出兵种/农/铲子）且不崩溃
    const allFused = createGameState(MAP_HULAOGUAN);
    for (let i = 0; i < HERO_RECIPES.length; i++) {
      const r = HERO_RECIPES[i];
      const row = 5 + Math.floor(i / 4);
      const col = (i % 4) * 2;
      allFused.heroes.set(allFused.nextId++, {
        id: allFused.nextId,
        type: 'hero',
        side: 'bottom',
        c: col,
        r: row,
        leftChar: r.left,
        rightChar: r.right,
        leftLevel: 1,
        rightLevel: 1,
        level: 1,
        xp: 0,
        name: r.name,
        rarity: r.rarity,
        skillId: r.skillId,
        atkTimer: 0,
        skillTimer: r.skillCd,
        skillCd: r.skillCd,
        attackCount: 0,
        skillCharge: 0,
        morph: 0,
        aimAngle: -Math.PI / 2,
        skillFlash: 0,
      });
    }
    expect(getEligibleHeroChars(allFused, 'bottom')).toEqual([]);
    for (let i = 0; i < 30; i++) {
      allFused.sides.bottom.buns = 10000;
      const batch = recruit(allFused, 'bottom', rng);
      expect(batch.length).toBe(BENCH_SIZE);
      expect(batch.some((b) => b.type === 'heroChar')).toBe(false);
    }
  });
});

describe('sleeping golden chars, valid hero fusion, hero weapons, and soldier attacks', () => {
  it('keeps single golden chars and mismatched pairs (like 马云) sleeping with zero damage', () => {
    const state = createGameState(MAP_HULAOGUAN);
    state.phase = 'battle';
    state.wave = 1;
    state.waveTimer = 99;

    placeHeroChar(state, 1, 6, '马', 1);
    placeHeroChar(state, 2, 6, '云', 1);
    reconcileHeroFusions(state, 'bottom');

    expect(state.heroes.size).toBe(0);
    expect(resolveHeroPair('马', '云')).toBeNull();

    state.enemies.push(makeEnemy(state, { pathDist: 1 }));
    for (let i = 0; i < 40; i++) stepGame(state, 0.05, MAP_HULAOGUAN);
    expect(state.enemies[0].hp).toBe(100);
  });

  it('fuses valid gold/purple heroes with banner (gx, gy) anchor, exposes authentic weapon metadata, and levels to Lv.3', () => {
    const state = createGameState(MAP_HULAOGUAN);

    placeHeroChar(state, 2, 6, '云', 1);
    placeHeroChar(state, 3, 6, '赵', 1);
    reconcileHeroFusions(state, 'bottom');
    expect(state.heroes.size).toBe(0);

    const preview = previewDrop(
      state,
      'bottom',
      { zone: 'board', c: 2, r: 6 },
      { zone: 'board', c: 3, r: 6 },
    );
    expect(preview.valid).toBe(true);
    expect(preview.fuseName).toBe('赵云');
    expect(preview.fuseRarity).toBe('gold');

    drainSfxEvents(state);
    expect(moveItem(state, 'bottom', { zone: 'board', c: 2, r: 6 }, { zone: 'board', c: 3, r: 6 })).toBe(true);
    expect(state.heroes.size).toBe(1);
    const zy = Array.from(state.heroes.values())[0];
    expect(zy.name).toBe('赵云');
    expect(zy.rarity).toBe('gold');
    expect(zy.skillCharge).toBeGreaterThan(0);
    expect(zy.attackCount).toBe(0);
    expect(state.banner?.title).toBe('合成武将');
    expect(state.banner?.gx).toBe(zy.c + 1);
    expect(state.banner?.gy).toBe(zy.r);
    const fuseEvents = drainSfxEvents(state);
    expect(fuseEvents.some((e) => e.kind === 'heroFuse' && e.side === 'bottom' && e.rarity === 'gold')).toBe(true);

    // 校验 12 位名将兵器元数据（重点对齐关平「三尖刀」）
    const gpRecipe = resolveHeroPair('关', '平')!;
    expect(gpRecipe.rarity).toBe('purple');
    expect(heroDamage(gpRecipe.baseDamage, 1)).toBe(7);
    expect(heroAspd(gpRecipe.baseAspd, 1)).toBe(1);
    expect(gpRecipe.weaponName).toBe('三尖刀');
    expect(gpRecipe.weaponAtk).toBe(4);
    expect(gpRecipe.weaponDesc).toBe('每攻击10次释放刀气');

    const expectedWeapons: Record<string, string> = {
      赵云: '龙胆亮银枪',
      关羽: '青龙偃月刀',
      张飞: '丈八蛇矛',
      黄忠: '落日弓',
      刘备: '倚天剑',
      马超: '虎头湛金枪',
      关平: '三尖刀',
      关兴: '冷艳锯',
      张苞: '丈八点钢矛',
      张翼: '斩马刀',
      黄盖: '铁鞭',
      黄祖: '雕翎弓',
    };
    for (const r of HERO_RECIPES) {
      expect(r.weaponName).toBe(expectedWeapons[r.name]);
      expect(r.weaponAtk).toBeGreaterThan(0);
      expect(r.weaponDesc.length).toBeGreaterThan(0);
    }

    state.sides.bottom.bench[0] = { id: state.nextId++, type: 'heroChar', char: '云', level: 1 };
    expect(moveItem(state, 'bottom', { zone: 'bench', index: 0 }, { zone: 'board', c: 3, r: 6 })).toBe(true);
    expect(zy.level).toBe(2);
    expect(drainSfxEvents(state).some((e) => e.kind === 'heroLevelUp' && e.side === 'bottom')).toBe(true);
    expect(MAX_HERO_LEVEL).toBe(3);
  });

  it('merges soldiers up to Lv.5 with strict dps(lv+1) > 2*dps(lv), matches exact video stats, emits hitSpark without damage text spam, and lets 骑 hit ALL surrounding enemies', () => {
    expect(soldierDamage('刀', 1)).toBe(3);
    expect(soldierAspd('刀', 1)).toBe(1.25);
    expect(SOLDIER_STATS['刀'].range).toBe(1.5);
    expect(soldierDamage('刀', 5)).toBe(17.4);
    expect(soldierDamage('弓', 1)).toBe(2);
    expect(soldierAspd('弓', 1)).toBe(1.25);
    expect(SOLDIER_STATS['弓'].range).toBe(3.5);
    expect(soldierDamage('弓', 2)).toBe(3);
    expect(soldierAspd('弓', 2)).toBe(1.88);
    expect(soldierDamage('枪', 1)).toBe(2);
    expect(soldierAspd('枪', 1)).toBe(1.25);
    expect(SOLDIER_STATS['枪'].range).toBe(2.5);
    expect(soldierDamage('骑', 1)).toBe(2.2);
    expect(soldierAspd('骑', 1)).toBe(1.25);
    expect(SOLDIER_STATS['骑'].range).toBe(1.85);

    // 严格校验所有 4 兵种在每一级合并 (1->2, 2->3, 3->4, 4->5) 均为净 DPS 提升：dps(lv+1) > 2 * dps(lv)
    for (const kind of SOLDIER_KINDS) {
      for (let lv = 1; lv < MAX_SOLDIER_LEVEL; lv++) {
        const dpsCur = soldierDamage(kind, lv) * soldierAspd(kind, lv);
        const dpsNext = soldierDamage(kind, lv + 1) * soldierAspd(kind, lv + 1);
        expect(dpsNext).toBeGreaterThan(2 * dpsCur);
      }
    }

    const state = createGameState(MAP_HULAOGUAN);
    state.phase = 'battle';
    state.wave = 1;
    state.waveTimer = 99;

    placeSoldier(state, 2, 6, '骑', 1);
    placeSoldier(state, 3, 6, '骑', 1);
    drainSfxEvents(state);
    expect(moveItem(state, 'bottom', { zone: 'board', c: 2, r: 6 }, { zone: 'board', c: 3, r: 6 })).toBe(true);
    expect((state.cells[6][3].occupant as SoldierItem).level).toBe(2);
    expect(state.cells[6][3].unlockPop).toBeCloseTo(0.65, 5);
    const lvText = state.texts.find((t) => t.text === 'Lv.2!');
    expect(lvText).toBeDefined();
    expect(lvText!.color).toBe('#ffe680');
    expect(lvText!.scale).toBeCloseTo(0.95, 5);
    expect(lvText!.maxLife).toBeCloseTo(0.62, 5);
    expect(
      drainSfxEvents(state).some((e) => e.kind === 'merge' && e.side === 'bottom' && e.soldierKind === '骑' && e.level === 2),
    ).toBe(true);

    placeSoldier(state, 2, 7, '弓', MAX_SOLDIER_LEVEL);
    placeSoldier(state, 3, 7, '弓', MAX_SOLDIER_LEVEL);
    expect(
      previewDrop(state, 'bottom', { zone: 'board', c: 2, r: 7 }, { zone: 'board', c: 3, r: 7 }).action,
    ).toBe('swap');

    // 在 (1,7) 放置「骑」，(0,7) [pathDist=2] 与 (1,8) [pathDist=4] 均在 1.85 射程内
    placeSoldier(state, 1, 7, '骑', 1);
    const qi = state.cells[7][1].occupant as SoldierItem;
    state.enemies.push(
      makeEnemy(state, { hp: 20, maxHp: 20, pathDist: 2 }),
      makeEnemy(state, { hp: 20, maxHp: 20, pathDist: 4 }),
    );
    state.texts.length = 0;
    state.effects.length = 0;
    stepGame(state, 0.05, MAP_HULAOGUAN);
    expect(state.enemies[0].hp).toBeLessThan(20);
    expect(state.enemies[1].hp).toBeLessThan(20);
    expect(state.enemies[0].recoil).toBeGreaterThan(0);
    expect(qi.hasTarget).toBe(true);
    // 命中时产生 hitSpark 特效，且不刷出杂乱的伤害数字飘字
    expect(state.effects.some((fx) => fx.kind === 'hitSpark')).toBe(true);
    expect(state.texts.length).toBe(0);
    expect(
      drainSfxEvents(state).some((e) => e.kind === 'attack' && e.side === 'bottom' && e.soldierKind === '骑'),
    ).toBe(true);

    // 击杀小兵时仍保留 +1 包子飘字，并生成 0.55s 深灰墨迹 inkSplatter
    const killState = createGameState(MAP_HULAOGUAN);
    killState.phase = 'battle';
    killState.wave = 1;
    killState.waveTimer = 99;
    placeSoldier(killState, 1, 7, '刀', 1);
    killState.enemies.push(makeEnemy(killState, { hp: 2, maxHp: 2, pathDist: 2, reward: 1 }));
    stepGame(killState, 0.05, MAP_HULAOGUAN);
    expect(killState.texts.some((t) => t.isBun && t.text === '+1')).toBe(true);
    const minionSplatter = killState.effects.find((fx) => fx.kind === 'inkSplatter');
    expect(minionSplatter).toBeDefined();
    expect(minionSplatter!.maxLife).toBeCloseTo(0.55, 5);
    expect(minionSplatter!.color).toBe('#2c2f2d');

    // 击杀 Boss 时生成 0.55s 深红墨迹 inkSplatter
    const bossKillState = createGameState(MAP_HULAOGUAN);
    bossKillState.phase = 'battle';
    bossKillState.wave = 5;
    bossKillState.waveTimer = 99;
    placeSoldier(bossKillState, 1, 7, '刀', 1);
    bossKillState.enemies.push(
      makeEnemy(bossKillState, { hp: 2, maxHp: 2, pathDist: 2, isBoss: true, char: '张宝', reward: 10 }),
    );
    stepGame(bossKillState, 0.05, MAP_HULAOGUAN);
    const bossSplatter = bossKillState.effects.find((fx) => fx.kind === 'inkSplatter');
    expect(bossSplatter).toBeDefined();
    expect(bossSplatter!.maxLife).toBeCloseTo(0.55, 5);
    expect(bossSplatter!.color).toBe('#7f1d1d');
    const bossRing = bossKillState.effects.find(
      (fx) => fx.kind === 'ring' && fx.color === '#f2b824',
    );
    expect(bossRing).toBeDefined();
    expect(bossRing!.radius).toBeCloseTo(1.9, 5);
    expect(bossRing!.maxLife).toBeCloseTo(0.55, 5);
    expect(bossKillState.banner?.title).toBe('斩将大捷');
    expect(bossKillState.banner?.sub).toBe('击溃「张宝」+10包子');
    expect(bossKillState.banner?.color).toBe('#f2b824');

    // 校验「骑」发射指向真实受击目标的 spearLunge（含 x2/y2），人群超过 6 只时仅对最前排 6 只发射枪影但仍伤害全部目标
    const cavState = createGameState(MAP_HULAOGUAN);
    cavState.phase = 'battle';
    cavState.wave = 1;
    cavState.waveTimer = 99;
    placeSoldier(cavState, 1, 7, '骑', 1);
    const dists = [2.0, 2.3, 2.6, 2.9, 3.2, 3.5, 3.8, 4.1]; // 均在 (1.5, 7.5) 半径 1.85 内
    for (const d of dists) {
      cavState.enemies.push(makeEnemy(cavState, { hp: 50, maxHp: 50, speed: 0, pathDist: d }));
    }
    stepGame(cavState, 0.05, MAP_HULAOGUAN);
    expect(cavState.enemies.every((e) => e.hp < 50)).toBe(true);
    expect(cavState.effects.some((fx) => fx.kind === 'cavalrySweep')).toBe(true);
    const lances = cavState.effects.filter((fx) => fx.kind === 'spearLunge');
    expect(lances.length).toBe(6);
    const top6Positions = dists
      .slice(-6)
      .reverse()
      .map((d) => samplePath(MAP_HULAOGUAN, 'bottom', d));
    for (let i = 0; i < 6; i++) {
      expect(lances[i].x).toBeCloseTo(1.5, 5);
      expect(lances[i].y).toBeCloseTo(7.5, 5);
      expect(lances[i].x2).toBeCloseTo(top6Positions[i].x, 5);
      expect(lances[i].y2).toBeCloseTo(top6Positions[i].y, 5);
      expect(lances[i].color).toBe('#181614');
      expect(lances[i].maxLife).toBeCloseTo(0.22, 5);
    }

    // 冷却期间依然保持 hasTarget=true 并平滑追踪目标角度
    const aimState = createGameState(MAP_HULAOGUAN);
    aimState.phase = 'battle';
    aimState.wave = 1;
    aimState.waveTimer = 99;
    placeSoldier(aimState, 2, 6, '弓', 1);
    const bow = aimState.cells[6][2].occupant as SoldierItem;
    bow.atkTimer = 5;
    bow.aimAngle = 0;
    aimState.enemies.push(makeEnemy(aimState, { hp: 50, maxHp: 50, pathDist: 2 })); // (0.5, 7.5)
    stepGame(aimState, 0.05, MAP_HULAOGUAN);
    expect(bow.hasTarget).toBe(true);
    expect(bow.aimAngle).not.toBe(0);
    aimState.enemies.length = 0;
    stepGame(aimState, 0.05, MAP_HULAOGUAN);
    expect(bow.hasTarget).toBe(false);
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

      const hero = spawnFusedHero(state, 'bottom', 1, 7, recipe.left, recipe.right);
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
        expect(state.sides.bottom.hasteMult).toBeCloseTo(1.25, 5);
        expect(state.sides.bottom.buns).toBe(INITIAL_BUNS + 2);
        expect(e1.stunTimer).toBeGreaterThan(1.2);
      } else if (recipe.skillId === 'machao') {
        expect(state.effects.filter((fx) => fx.kind === 'lightning' && fx.skillId === 'machao').length).toBe(3);
        expect(e1.armorShredTimer).toBeGreaterThan(3);
        expect(e1.slowTimer).toBeGreaterThan(0.8);
      } else if (recipe.skillId === 'guanping') {
        expect(state.effects.some((fx) => fx.kind === 'crescent_wave' && fx.skillId === 'guanping')).toBe(true);
        expect(e1.stunTimer).toBeGreaterThan(0.6);
        expect(e1.pathDist).toBeLessThan(prevDist);
        expect(state.sides.bottom.hasteMult).toBe(1);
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

  it('gives Huang Zhong sniper distance bonus damage and preserves Liu Bei 1.25x haste when Guan Ping ults', () => {
    const state = createGameState(MAP_HULAOGUAN);
    state.phase = 'battle';
    state.wave = 1;
    state.waveTimer = 99;

    const lb = spawnFusedHero(state, 'bottom', 2, 6, '刘', '备');
    const gp = spawnFusedHero(state, 'bottom', 2, 7, '关', '平');
    state.enemies.push(makeEnemy(state, { hp: 300, maxHp: 300, pathDist: 3 }));

    lb.skillCharge = 1;
    stepGame(state, 0.05, MAP_HULAOGUAN);
    expect(state.sides.bottom.hasteMult).toBeCloseTo(1.25, 5);

    gp.skillCharge = 1;
    stepGame(state, 0.05, MAP_HULAOGUAN);
    expect(state.sides.bottom.hasteMult).toBeCloseTo(1.25, 5);
  });

  it('preserves HeroUnit.xp across split and re-fusion, fires Guan Ping 10th-hit piercing crescent blade wave, and adds weaponAtk * level to hero skills', () => {
    // 1. 拆散并换位重组武将时保留已积累的 xp
    const state = createGameState(MAP_HULAOGUAN);
    const gp = spawnFusedHero(state, 'bottom', 2, 7, '关', '平');
    gp.xp = 3.6;

    // 把「关」(2,7) 移到 (2,6)（拆散），再把「平」(3,7) 移到 (3,6)（重新合体）
    expect(moveItem(state, 'bottom', { zone: 'board', c: 2, r: 7 }, { zone: 'board', c: 2, r: 6 })).toBe(true);
    expect(state.heroes.size).toBe(0);
    expect(moveItem(state, 'bottom', { zone: 'board', c: 3, r: 7 }, { zone: 'board', c: 3, r: 6 })).toBe(true);
    expect(state.heroes.size).toBe(1);
    const movedGp = Array.from(state.heroes.values())[0];
    expect(movedGp.name).toBe('关平');
    expect(movedGp.xp).toBeCloseTo(3.6, 5);

    // 2. 关平每第 10 次普攻发射贯穿刀气 (crescent, pierce=4, damage = heroDamage + weaponAtk)
    const gpState = createGameState(MAP_HULAOGUAN);
    gpState.phase = 'battle';
    gpState.wave = 1;
    gpState.waveTimer = 99;
    const gp2 = spawnFusedHero(gpState, 'bottom', 1, 7, '关', '平');
    gp2.attackCount = 9;
    gp2.skillCharge = 0;
    gp2.atkTimer = 0;
    gpState.enemies.push(makeEnemy(gpState, { hp: 500, maxHp: 500, speed: 0, pathDist: 2.5 }));
    drainSfxEvents(gpState);
    stepGame(gpState, 0.05, MAP_HULAOGUAN);

    expect(gp2.attackCount).toBe(10);
    const crescent = gpState.projectiles.find((p) => p.kind === 'crescent' && p.sourceHeroId === gp2.id);
    expect(crescent).toBeDefined();
    const gpRecipe = resolveHeroPair('关', '平')!;
    expect(crescent!.pierce).toBe(4);
    expect(crescent!.color).toBe('#b47cff');
    expect(crescent!.damage).toBeCloseTo(heroDamage(gpRecipe.baseDamage, gp2.level) + gpRecipe.weaponAtk, 5);
    expect(
      drainSfxEvents(gpState).some((ev) => ev.kind === 'heroSkill' && ev.skillId === 'guanping'),
    ).toBe(true);

    // 3. 校验武将大招伤害纳入 weaponAtk * level（以关羽 Lv.2 为例：base*2.5 + weaponAtk*2）
    const gyState = createGameState(MAP_HULAOGUAN);
    gyState.phase = 'battle';
    gyState.wave = 1;
    gyState.waveTimer = 99;
    const gy = spawnFusedHero(gyState, 'bottom', 1, 7, '关', '羽');
    gy.level = 2;
    gy.atkTimer = 99; // 隔离大招伤害
    gy.skillCharge = 1;
    const target = makeEnemy(gyState, { hp: 500, maxHp: 500, speed: 0, pathDist: 2.5 });
    gyState.enemies.push(target);
    stepGame(gyState, 0.05, MAP_HULAOGUAN);
    const gyRecipe = resolveHeroPair('关', '羽')!;
    const expectedDmg = heroDamage(gyRecipe.baseDamage, 2) * 2.5 + gyRecipe.weaponAtk * 2;
    expect(500 - target.hp).toBeCloseTo(expectedDmg, 5);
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
    const elites = state.enemies.filter((e) => e.isElite);
    expect(elites.length).toBeGreaterThan(0);
    // 实机对齐：所有非 Boss 小兵（含精英）击杀均严格掉落 +1 包子
    expect(elites.every((e) => e.reward === MINION_KILL_BUNS)).toBe(true);
    const regularMinions = state.enemies.filter((e) => !e.isBoss && !e.isElite);
    expect(regularMinions.every((e) => e.reward === MINION_KILL_BUNS)).toBe(true);
    for (const m of state.enemies.filter((e) => !e.isBoss)) {
      expect(m.laneOffset).toBeGreaterThanOrEqual(-0.11 - 1e-6);
      expect(m.laneOffset).toBeLessThanOrEqual(0.11 + 1e-6);
    }
    const boss = state.enemies.find((e) => e.isBoss);
    expect(boss).toBeDefined();
    expect(boss!.laneOffset).toBe(0);
    expect(boss!.bossTrait).toBe('mystic');
    expect(state.stats.encounteredBossNames).toEqual(['张宝']);
    expect(drainSfxEvents(state).some((ev) => ev.kind === 'bossSpawn' && ev.isBoss)).toBe(true);
  });

  it('emits stuckArrow effects on arrow/fireArrow hit or expiry and caps active stuckArrows at 10', () => {
    const state = createGameState(MAP_HULAOGUAN);
    state.phase = 'battle';
    state.wave = 1;
    state.waveTimer = 99;

    // 注入 12 支即将到期的普通箭与火箭，验证落箭特效颜色、时长及最多保留 10 支上限
    for (let i = 0; i < 12; i++) {
      state.projectiles.push({
        id: state.nextId++,
        side: 'bottom',
        kind: i === 11 ? 'fireArrow' : 'arrow',
        x: 1 + i * 0.2,
        y: 8.5,
        vx: 1,
        vy: 0,
        angle: 0.4,
        targetId: null,
        damage: 2,
        life: 0.01,
        maxLife: 0.5,
        pierce: 1,
        hitIds: [],
        color: '#1e1c1a',
      });
    }
    stepGame(state, 0.05, MAP_HULAOGUAN);
    const stuck = state.effects.filter((fx) => fx.kind === 'stuckArrow');
    expect(stuck.length).toBe(10);
    expect(stuck[0].maxLife).toBeCloseTo(1.4, 5);
    expect(stuck[0].color).toBe('#181614');
    expect(stuck[stuck.length - 1].color).toBe('#ea580c');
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

  it('spawns enemies at pathDist >= ENEMY_SPAWN_DIST (0.65), clamps knockback, spaces columns ~0.92 cells apart, and drives spawnGateOpen lifecycle', () => {
    const state = createGameState(MAP_HULAOGUAN);
    expect(ENEMY_SPAWN_DIST).toBe(0.65);
    expect(state.sides.top.spawnGateOpen).toBe(0);
    expect(state.sides.bottom.spawnGateOpen).toBe(0);

    // 进入正式战斗并触发第 1 波
    state.phase = 'battle';
    state.sides.top.adouArrived = true;
    state.sides.bottom.adouArrived = true;
    state.waveTimer = 0.01;
    drainSfxEvents(state);
    stepGame(state, 0.05, MAP_HULAOGUAN);
    expect(state.wave).toBe(1);
    expect(drainSfxEvents(state)).toContainEqual({ kind: 'waveStart', level: 1 });
    expect(state.spawnQueue.length).toBe(WAVE_1_ENEMY_COUNT);

    // 校验刷怪间隔：0.92 / baseSpeed(0.8) = 1.15s，使相邻小兵间距保持 ~0.92 格
    const interval = state.spawnQueue[1].delay - state.spawnQueue[0].delay;
    expect(interval).toBeCloseTo(0.92 / 0.8, 5);
    expect(interval * state.spawnQueue[0].speed).toBeCloseTo(0.92, 5);
    expect(state.sides.bottom.spawnGateOpen).toBeGreaterThanOrEqual(0.55);

    // 下一帧刷出第 1 只敌人：pathDist >= 0.65 且门全开 (1)
    stepGame(state, 0.05, MAP_HULAOGUAN);
    const botEnemiesAfterFirst = state.enemies.filter((e) => e.side === 'bottom');
    expect(botEnemiesAfterFirst.length).toBe(1);
    expect(botEnemiesAfterFirst[0].pathDist).toBeGreaterThanOrEqual(ENEMY_SPAWN_DIST);
    expect(state.sides.bottom.spawnGateOpen).toBe(1);
    expect(state.sides.top.spawnGateOpen).toBe(1);

    // 队列未空期间，木门保持 >= 0.55 敞开，直到刷出第 2 只时校验两只兵的实际路径间距 ~0.92 格
    let secondSpawned = false;
    for (let i = 0; i < 40; i++) {
      stepGame(state, 0.05, MAP_HULAOGUAN);
      const bots = state.enemies.filter((e) => e.side === 'bottom');
      if (state.spawnQueue.length > 0) {
        expect(state.sides.bottom.spawnGateOpen).toBeGreaterThanOrEqual(0.55);
      }
      if (bots.length >= 2) {
        const spacing = bots[0].pathDist - bots[1].pathDist;
        expect(spacing).toBeGreaterThanOrEqual(0.88);
        expect(spacing).toBeLessThanOrEqual(0.98);
        secondSpawned = true;
        break;
      }
    }
    expect(secondSpawned).toBe(true);

    // 等队列全部刷完后，spawnGateOpen 应以 dt * 1.8 平滑衰减至 0
    for (let i = 0; i < 300 && state.spawnQueue.length > 0; i++) {
      stepGame(state, 0.05, MAP_HULAOGUAN);
    }
    expect(state.spawnQueue.length).toBe(0);
    expect(state.sides.bottom.spawnGateOpen).toBe(1);

    stepGame(state, 0.05, MAP_HULAOGUAN);
    expect(state.sides.bottom.spawnGateOpen).toBeCloseTo(1 - 0.05 * 1.8, 5);
    for (let i = 0; i < 20; i++) {
      stepGame(state, 0.05, MAP_HULAOGUAN);
    }
    expect(state.sides.bottom.spawnGateOpen).toBe(0);
    expect(state.sides.top.spawnGateOpen).toBe(0);

    // 验证击退不会将敌人推回木门内（下限钳位为 ENEMY_SPAWN_DIST = 0.65）
    const kbState = createGameState(MAP_HULAOGUAN);
    kbState.phase = 'battle';
    kbState.wave = 1;
    kbState.waveTimer = 99;
    const gy = spawnFusedHero(kbState, 'bottom', 1, 6, '关', '羽');
    const target = makeEnemy(kbState, { hp: 500, maxHp: 500, speed: 0, pathDist: 0.7 });
    kbState.enemies.push(target);
    gy.skillCharge = 1;
    stepGame(kbState, 0.05, MAP_HULAOGUAN);
    expect(target.pathDist).toBe(ENEMY_SPAWN_DIST);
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
    const bang = state.texts.find((t) => t.text === '砰!');
    expect(bang).toBeDefined();
    expect(bang!.color).toBe('#fff8e7');
    expect(bang!.scale).toBeCloseTo(1.32, 5);
    expect(bang!.maxLife).toBeCloseTo(0.55, 5);
    expect(drainSfxEvents(state).some((ev) => ev.kind === 'adouHit' && ev.side === 'bottom')).toBe(true);

    // 3 伤 Boss 突破阿斗时同时碎裂 3 颗横向扇开红心特效
    const bossBreach = createGameState(MAP_HULAOGUAN);
    bossBreach.phase = 'battle';
    bossBreach.sides.bottom.adouArrived = true;
    bossBreach.sides.top.adouArrived = true;
    bossBreach.wave = 5;
    bossBreach.waveTimer = 99;
    bossBreach.enemies.push(
      makeEnemy(bossBreach, {
        hp: 200,
        maxHp: 200,
        speed: 1,
        pathDist: maxLen - 0.01,
        isBoss: true,
        char: '吕布',
        damage: 3,
      }),
    );
    stepGame(bossBreach, 0.05, MAP_HULAOGUAN);
    expect(bossBreach.sides.bottom.hearts).toBe(INITIAL_HEARTS - 3);
    const breaks = bossBreach.effects.filter((fx) => fx.kind === 'heartBreak');
    expect(breaks.length).toBe(3);
    expect(breaks[0].x).toBeLessThan(breaks[1].x);
    expect(breaks[1].x).toBeLessThan(breaks[2].x);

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
    // 给 AI 一把铲子，期望优先开垦顶部凸出格 (3,1)（底部 (4,8) 的 180° 对称格）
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

    // 若「弓」误占凸出格 (3,1) 而「刀」在内排 (3,2)，AI 应主动互换优化输出
    const s2 = createGameState(MAP_HULAOGUAN);
    s2.sides.top.buns = 0;
    placeSoldier(s2, 3, 1, '弓', 1);
    placeSoldier(s2, 3, 2, '刀', 1);
    runAiStep(s2, 'top', MAP_HULAOGUAN, rng);
    expect((s2.cells[1][3].occupant as SoldierItem).kind).toBe('刀');
    expect((s2.cells[2][3].occupant as SoldierItem).kind).toBe('弓');
  });
});

describe('active tools: 改字笔 (brush) & 神兵符 (divine talisman) + opponentNotice', () => {
  it('charges brush (9 kills) faster than talisman (15 kills) via kills and wave clear bonuses', () => {
    expect(BRUSH_CHARGE_KILLS).toBe(9);
    expect(TALISMAN_CHARGE_KILLS).toBe(15);
    expect(BRUSH_CHARGE_KILLS).toBeLessThan(TALISMAN_CHARGE_KILLS);

    const state = createGameState(MAP_HULAOGUAN);
    expect(state.sides.bottom.brushCharge).toBe(0);
    expect(state.sides.bottom.talismanCharge).toBe(0);
    expect(state.opponentNotice).toBeNull();

    state.phase = 'battle';
    state.sides.top.adouArrived = true;
    state.sides.bottom.adouArrived = true;
    state.wave = 1;
    state.waveTimer = 99;

    // 放一个骑兵瞬间击杀 9 只残血兵 → 改字笔先满充能 (9/9=1)，神兵符仍在充能 (9/15<1)
    placeSoldier(state, 1, 7, '骑', 5);
    for (let i = 0; i < BRUSH_CHARGE_KILLS; i++) {
      state.enemies.push(makeEnemy(state, { hp: 1, maxHp: 1, speed: 0, pathDist: 2 + i * 0.1 }));
    }
    stepGame(state, 0.05, MAP_HULAOGUAN);
    expect(state.sides.bottom.brushCharge).toBe(1);
    expect(state.sides.bottom.talismanCharge).toBeCloseTo(BRUSH_CHARGE_KILLS / TALISMAN_CHARGE_KILLS, 5);
    expect(state.sides.bottom.talismanCharge).toBeLessThan(1);

    // 推进到第 2 波时双方均获得 +WAVE_CLEAR_TOOL_CHARGE (+0.25)
    state.waveTimer = 0.01;
    stepGame(state, 0.05, MAP_HULAOGUAN);
    expect(state.wave).toBe(2);
    expect(state.sides.bottom.talismanCharge).toBeCloseTo(
      BRUSH_CHARGE_KILLS / TALISMAN_CHARGE_KILLS + WAVE_CLEAR_TOOL_CHARGE,
      5,
    );
    expect(state.sides.top.talismanCharge).toBeCloseTo(WAVE_CLEAR_TOOL_CHARGE, 5);
    expect(state.sides.top.brushCharge).toBeCloseTo(WAVE_CLEAR_TOOL_CHARGE, 5);
  });

  it('provides smart brush options (prioritizing hero partners) and immediately fuses upon rewrite', () => {
    const state = createGameState(MAP_HULAOGUAN);
    placeHeroChar(state, 2, 6, '马', 2);
    placeHeroChar(state, 3, 6, '云', 1);
    placeSoldier(state, 2, 7, '弓', 2);
    state.sides.bottom.bench[0] = { id: state.nextId++, type: 'shovel' };

    // 铲子与空格无改写项
    expect(getBrushOptions(state, 'bottom', { zone: 'bench', index: 0 })).toEqual([]);
    expect(getBrushOptions(state, 'bottom', { zone: 'board', c: 4, r: 6 })).toEqual([]);

    // 兵种返回其余 3 个兵种 + 「农」（共 4 项，支持毛笔改农）
    const soldierOpts = getBrushOptions(state, 'bottom', { zone: 'board', c: 2, r: 7 });
    expect(soldierOpts.map((o) => o.value)).toEqual(['刀', '枪', '骑', '农']);

    // 「马」紧邻右侧「云」，首选「赵」（合体赵云，gold）
    const charOpts = getBrushOptions(state, 'bottom', { zone: 'board', c: 2, r: 6 });
    expect(charOpts.length).toBe(4);
    expect(charOpts[0]).toEqual({ value: '赵', fuseName: '赵云', fuseRarity: 'gold' });
    expect(charOpts.every((o) => o.value !== '马')).toBe(true);

    // 未满充能时无法改写
    expect(applyBrushRewrite(state, 'bottom', { zone: 'board', c: 2, r: 6 }, '赵')).toBe(false);

    // 满充能改写「马」→「赵」后保留等级并立刻合体成 Lv.2 赵云，清零充能并发出 brushUse SFX
    state.sides.bottom.brushCharge = 1;
    drainSfxEvents(state);
    expect(applyBrushRewrite(state, 'bottom', { zone: 'board', c: 2, r: 6 }, '赵')).toBe(true);
    expect(state.sides.bottom.brushCharge).toBe(0);
    expect(state.heroes.size).toBe(1);
    const zy = Array.from(state.heroes.values())[0];
    expect(zy.name).toBe('赵云');
    expect(zy.level).toBe(2);
    expect(drainSfxEvents(state).some((e) => e.kind === 'brushUse' && e.side === 'bottom')).toBe(true);
    // 已合体武将不再允许改字笔改写
    expect(getBrushOptions(state, 'bottom', { zone: 'board', c: 2, r: 6 })).toEqual([]);
  });

  it('upgrades soldiers and fused heroes via applyDivineTalisman and rejects max-level targets', () => {
    const state = createGameState(MAP_HULAOGUAN);
    placeSoldier(state, 2, 6, '刀', 2);
    placeSoldier(state, 3, 6, '弓', MAX_SOLDIER_LEVEL);
    const zy = spawnFusedHero(state, 'bottom', 2, 7, '赵', '云');
    state.sides.bottom.bench[0] = { id: state.nextId++, type: 'shovel' };

    expect(canUseDivineTalisman(state, 'bottom', { zone: 'board', c: 2, r: 6 })).toBe(true);
    expect(canUseDivineTalisman(state, 'bottom', { zone: 'board', c: 3, r: 6 })).toBe(false);
    expect(canUseDivineTalisman(state, 'bottom', { zone: 'board', c: 2, r: 7 })).toBe(true);
    expect(canUseDivineTalisman(state, 'bottom', { zone: 'bench', index: 0 })).toBe(false);

    // 升级兵种
    state.sides.bottom.talismanCharge = 1;
    drainSfxEvents(state);
    expect(applyDivineTalisman(state, 'bottom', { zone: 'board', c: 2, r: 6 })).toBe(true);
    expect((state.cells[6][2].occupant as SoldierItem).level).toBe(3);
    expect(state.sides.bottom.talismanCharge).toBe(0);
    expect(state.texts.some((t) => t.text === '+1级!')).toBe(true);
    expect(drainSfxEvents(state).some((e) => e.kind === 'talismanUse' && e.side === 'bottom')).toBe(true);

    // 升级合体武将（同步更新 leftLevel/rightLevel 与 skillFlash）
    state.sides.bottom.talismanCharge = 1;
    expect(applyDivineTalisman(state, 'bottom', { zone: 'board', c: 2, r: 7 })).toBe(true);
    expect(zy.level).toBe(2);
    expect(zy.leftLevel).toBe(2);
    expect(zy.rightLevel).toBe(2);
    expect(zy.skillFlash).toBe(1);

    // 升到满级 Lv.3 后不能再使用
    state.sides.bottom.talismanCharge = 1;
    expect(applyDivineTalisman(state, 'bottom', { zone: 'board', c: 2, r: 7 })).toBe(true);
    expect(zy.level).toBe(MAX_HERO_LEVEL);
    expect(canUseDivineTalisman(state, 'bottom', { zone: 'board', c: 2, r: 7 })).toBe(false);
  });

  it('lets top AI use talisman and brush fairly and emits decaying opponentNotice', () => {
    const rng = makeRng(21);

    // 1. 顶部 AI 使用神兵符（优先升级合体武将）并弹出「敌方使用了神兵符」
    const s1 = createGameState(MAP_HULAOGUAN);
    const topHero = spawnFusedHero(s1, 'top', 3, 2, '关', '羽');
    placeSoldier(s1, 3, 3, '刀', 2);
    s1.sides.top.talismanCharge = 1;
    runAiStep(s1, 'top', MAP_HULAOGUAN, rng);
    expect(topHero.level).toBe(2);
    expect(s1.sides.top.talismanCharge).toBe(0);
    expect(s1.opponentNotice?.text).toBe('敌方使用了神兵符');
    expect(s1.opponentNotice?.maxTimer).toBeCloseTo(2.2, 5);

    // opponentNotice 随 stepGame 自然衰减清空
    for (let i = 0; i < 50; i++) stepGame(s1, 0.05, MAP_HULAOGUAN);
    expect(s1.opponentNotice).toBeNull();

    // 2. 顶部 AI 遇到相邻错拼单字「马」「云」时使用改字笔凑成「赵云」并弹出「敌方使用了改字笔」
    const s2 = createGameState(MAP_HULAOGUAN);
    placeHeroChar(s2, 3, 2, '马', 1);
    placeHeroChar(s2, 4, 2, '云', 1);
    s2.sides.top.brushCharge = 1;
    runAiStep(s2, 'top', MAP_HULAOGUAN, rng);
    expect(s2.sides.top.brushCharge).toBe(0);
    expect(s2.heroes.size).toBe(1);
    expect(Array.from(s2.heroes.values())[0].name).toBe('赵云');
    expect(s2.opponentNotice?.text).toBe('敌方使用了改字笔');
  });
});

describe('BossTrait mechanics, match stats, and getWaveProgress', () => {
  it('applies tanky 18% reduction, mystic heal+surge, brisk sprint, and warlord intimidate (blocked by haste)', () => {
    // 1. tanky（董卓/张梁）：非灼烧伤害减免 18%（×0.82）
    const tankState = createGameState(MAP_HULAOGUAN);
    tankState.phase = 'battle';
    tankState.wave = 5;
    tankState.waveTimer = 99;
    placeSoldier(tankState, 1, 7, '刀', 1); // 攻击力 3.0
    const tankBoss = makeEnemy(tankState, {
      hp: 500,
      maxHp: 500,
      speed: 0,
      pathDist: 2,
      isBoss: true,
      char: '董卓',
      bossTrait: 'tanky',
    });
    tankState.enemies.push(tankBoss);
    stepGame(tankState, 0.05, MAP_HULAOGUAN);
    expect(500 - tankBoss.hp).toBeCloseTo(3.0 * 0.82, 5);

    // 2. mystic（张宝/张角）：每 4.5s 回复 6% maxHp + surgeTimer=1.4 (1.22× 移速) + ring + bossSkill + 妖术!
    const mysticState = createGameState(MAP_HULAOGUAN);
    mysticState.phase = 'battle';
    mysticState.wave = 5;
    mysticState.waveTimer = 99;
    const mysticBoss = makeEnemy(mysticState, {
      hp: 400,
      maxHp: 500,
      speed: 1.0,
      pathDist: 2,
      isBoss: true,
      char: '张宝',
      bossTrait: 'mystic',
      traitTimer: 0.01,
    });
    mysticState.enemies.push(mysticBoss);
    drainSfxEvents(mysticState);
    stepGame(mysticState, 0.05, MAP_HULAOGUAN);
    expect(mysticBoss.hp).toBeCloseTo(430, 5);
    expect(mysticBoss.surgeTimer).toBeCloseTo(1.4, 5);
    expect(mysticBoss.pathDist).toBeCloseTo(2 + 1.0 * 1.22 * 0.05, 5);
    expect(mysticState.effects.some((fx) => fx.kind === 'ring')).toBe(true);
    expect(mysticState.texts.some((t) => t.text === '妖术!')).toBe(true);
    expect(drainSfxEvents(mysticState).some((ev) => ev.kind === 'bossSkill' && ev.isBoss)).toBe(true);

    // 3. brisk（华雄）：每 3.8s 激活 surgeTimer=1.25 (1.45× 移速) + dust + bossSkill + 疾驰!
    const briskState = createGameState(MAP_HULAOGUAN);
    briskState.phase = 'battle';
    briskState.wave = 5;
    briskState.waveTimer = 99;
    const briskBoss = makeEnemy(briskState, {
      hp: 500,
      maxHp: 500,
      speed: 1.0,
      pathDist: 2,
      isBoss: true,
      char: '华雄',
      bossTrait: 'brisk',
      traitTimer: 0.01,
    });
    briskState.enemies.push(briskBoss);
    drainSfxEvents(briskState);
    stepGame(briskState, 0.05, MAP_HULAOGUAN);
    expect(briskBoss.surgeTimer).toBeCloseTo(1.25, 5);
    expect(briskBoss.pathDist).toBeCloseTo(2 + 1.0 * 1.45 * 0.05, 5);
    expect(briskState.effects.some((fx) => fx.kind === 'dust')).toBe(true);
    expect(briskState.texts.some((t) => t.text === '疾驰!')).toBe(true);
    expect(drainSfxEvents(briskState).some((ev) => ev.kind === 'bossSkill' && ev.isBoss)).toBe(true);

    // 4. warlord（吕布）：每 4.2s 释放 sonicWave + 无双! + 威慑 1.8s (攻速 ×0.78，受刘备加速保护)
    const warlordState = createGameState(MAP_HULAOGUAN);
    warlordState.phase = 'battle';
    warlordState.wave = 5;
    warlordState.waveTimer = 99;
    placeSoldier(warlordState, 2, 6, '弓', 1);
    const bow = warlordState.cells[6][2].occupant as SoldierItem;
    bow.atkTimer = 2.0;
    const lubu = makeEnemy(warlordState, {
      hp: 800,
      maxHp: 800,
      speed: 0.5,
      pathDist: 2,
      isBoss: true,
      char: '吕布',
      bossTrait: 'warlord',
      traitTimer: 0.01,
    });
    warlordState.enemies.push(lubu);
    drainSfxEvents(warlordState);
    stepGame(warlordState, 0.05, MAP_HULAOGUAN);
    expect(warlordState.sides.bottom.intimidateTimer).toBeCloseTo(1.8, 5);
    expect(warlordState.effects.some((fx) => fx.kind === 'sonicWave')).toBe(true);
    expect(warlordState.texts.some((t) => t.text === '无双!')).toBe(true);
    expect(drainSfxEvents(warlordState).some((ev) => ev.kind === 'bossSkill' && ev.isBoss)).toBe(true);
    // 威慑期间塔攻速衰减为 0.78×
    expect(bow.atkTimer).toBeCloseTo(2.0 - 0.05 * 0.78, 5);

    // 刘备加速 (hasteTimer > 0) 抵御吕布威慑
    warlordState.sides.bottom.hasteTimer = 2.0;
    warlordState.sides.bottom.hasteMult = 1.3;
    const prevTimer = bow.atkTimer;
    stepGame(warlordState, 0.05, MAP_HULAOGUAN);
    expect(bow.atkTimer).toBeCloseTo(prevTimer - 0.05 * 1.3, 5);
  });

  it('tracks kills, heroesFused, bossesSlain stats and computes smooth getWaveProgress', () => {
    const state = createGameState(MAP_HULAOGUAN);
    expect(getWaveProgress(state)).toBe(0);
    expect(state.stats).toEqual({
      kills: { top: 0, bottom: 0 },
      heroesFused: { top: 0, bottom: 0 },
      bossesSlain: { top: 0, bottom: 0 },
      fusedHeroNames: [],
      encounteredBossNames: [],
    });

    // 合将计数与图鉴名将收录去重记录
    spawnFusedHero(state, 'bottom', 2, 6, '赵', '云');
    spawnFusedHero(state, 'top', 3, 2, '关', '羽'); // 敌方合将不计入玩家图鉴
    expect(state.stats.heroesFused.bottom).toBe(1);
    expect(state.stats.heroesFused.top).toBe(1);
    expect(state.stats.fusedHeroNames).toEqual(['赵云']);

    // 击杀普通兵与 Boss 计数
    state.phase = 'battle';
    state.sides.top.adouArrived = true;
    state.sides.bottom.adouArrived = true;
    state.waveTimer = 0.01;
    stepGame(state, 0.05, MAP_HULAOGUAN);
    expect(state.wave).toBe(1);
    expect(state.waveTotalCount).toBe(WAVE_1_ENEMY_COUNT);
    const pStart = getWaveProgress(state);
    expect(pStart).toBeGreaterThanOrEqual(0);
    expect(pStart).toBeLessThan(0.5);

    // 推进半波出怪，进度平滑上升
    for (let i = 0; i < 100; i++) stepGame(state, 0.05, MAP_HULAOGUAN);
    const pMid = getWaveProgress(state);
    expect(pMid).toBeGreaterThan(pStart);
    expect(pMid).toBeLessThanOrEqual(1);

    // 击杀 1 只普通兵与 1 只 Boss，校验统计
    const statState = createGameState(MAP_HULAOGUAN);
    statState.phase = 'battle';
    statState.wave = 5;
    statState.waveTimer = 99;
    placeSoldier(statState, 1, 7, '骑', 5);
    statState.enemies.push(
      makeEnemy(statState, { hp: 1, maxHp: 1, speed: 0, pathDist: 2, isBoss: false }),
      makeEnemy(statState, {
        hp: 1,
        maxHp: 1,
        speed: 0,
        pathDist: 2.2,
        isBoss: true,
        char: '张宝',
        bossTrait: 'mystic',
      }),
    );
    stepGame(statState, 0.05, MAP_HULAOGUAN);
    expect(statState.stats.kills.bottom).toBe(2);
    expect(statState.stats.bossesSlain.bottom).toBe(1);

    // 队列清空且敌军全灭时进度平滑趋近 1
    statState.spawnQueue = [];
    statState.waveTotalCount = 10;
    statState.waveTimer = 0.4;
    const pClear = getWaveProgress(statState);
    expect(pClear).toBeGreaterThan(0.85);
    expect(pClear).toBeLessThanOrEqual(1);
  });
});

describe('PvP tactical tray: 练兵符 (drill), 攻速符 (haste), 陷阱 (trap), 砚台 (inkSpill)', () => {
  it('ticks tactical cooldowns ONLY during battle and applies drill probabilistic level-up, haste +50% ASPD 6s, trap snares, and 0.75x inkSpill slow', () => {
    const state = createGameState(MAP_HULAOGUAN);
    expect(state.phase).toBe('opening');
    expect(state.sides.bottom.tacticals).toEqual(TACTICAL_INITIAL_CD);

    // 开局阶段不扣战术冷却，也不可释放
    stepGame(state, 0.05, MAP_HULAOGUAN);
    expect(state.sides.bottom.tacticals.drill).toBe(TACTICAL_INITIAL_CD.drill);
    expect(canUseTactical(state, 'bottom', 'drill')).toBe(false);

    // 进入正式战斗后冷却开始递减
    state.phase = 'battle';
    state.sides.top.adouArrived = true;
    state.sides.bottom.adouArrived = true;
    state.wave = 1;
    state.waveTimer = 99;
    stepGame(state, 0.05, MAP_HULAOGUAN);
    expect(state.sides.bottom.tacticals.drill).toBeCloseTo(TACTICAL_INITIAL_CD.drill - 0.05, 5);

    // 1a. 练兵符 (drill)：75% 概率目标单位升 +1 级，发出 drill_result VFX，重置冷却 22s
    placeSoldier(state, 2, 6, '刀', 1);
    state.sides.bottom.tacticals.drill = 0;
    drainSfxEvents(state);
    expect(DRILL_SUCCESS_CHANCE).toBe(0.75);
    expect(canUseTactical(state, 'bottom', 'drill')).toBe(true);
    expect(castTactical(state, 'drill', { c: 2, r: 6 }, 'bottom', MAP_HULAOGUAN, () => 0.2)).toBe(true);
    expect((state.cells[6][2].occupant as SoldierItem).level).toBe(2);
    expect(state.effects.some((fx) => fx.kind === 'drill_result' && fx.skillId === 'success')).toBe(true);
    expect(state.sides.bottom.tacticals.drill).toBe(TACTICAL_COOLDOWNS.drill);
    expect(
      drainSfxEvents(state).some(
        (ev) => ev.kind === 'tacticalUse' && ev.side === 'bottom' && ev.tacticalId === 'drill',
      ),
    ).toBe(true);

    // 1b. 练兵符未中 (25%)：不降级且发出 drill_result(miss)
    state.sides.bottom.tacticals.drill = 0;
    expect(castTactical(state, 'drill', { c: 2, r: 6 }, 'bottom', MAP_HULAOGUAN, () => 0.9)).toBe(true);
    expect((state.cells[6][2].occupant as SoldierItem).level).toBe(2);
    expect(state.effects.some((fx) => fx.kind === 'drill_result' && fx.skillId === 'miss')).toBe(true);

    // 1c. 攻速符 (haste)：单体 +50% 攻速持续 6s，发出 haste_aura VFX，CD 18s（支持省略 targetPos 自动选中最高 DPS 武将）
    const hasteHero = spawnFusedHero(state, 'bottom', 3, 7, '赵', '云');
    hasteHero.atkTimer = 2.0;
    state.sides.bottom.tacticals.haste = 0;
    expect(castTactical(state, 'haste', undefined, 'bottom', MAP_HULAOGUAN)).toBe(true);
    expect(hasteHero.unitHasteMult).toBeCloseTo(HASTE_UNIT_MULT, 5);
    expect(hasteHero.unitHasteTimer).toBeCloseTo(HASTE_UNIT_DURATION_SEC, 5);
    expect(state.sides.bottom.tacticals.haste).toBe(TACTICAL_COOLDOWNS.haste);
    expect(state.effects.some((fx) => fx.kind === 'haste_aura')).toBe(true);
    stepGame(state, 0.05, MAP_HULAOGUAN);
    expect(hasteHero.atkTimer).toBeCloseTo(2.0 - 0.05 * HASTE_UNIT_MULT, 5);

    // 2. 陷阱 (trap)：布放在前排敌军前方，捕获经过的小兵 (2.4s) 与 Boss (1.0s)，耗尽 3 次充能后移除
    const trapState = createGameState(MAP_HULAOGUAN);
    trapState.phase = 'battle';
    trapState.wave = 5;
    trapState.waveTimer = 99;
    trapState.sides.bottom.tacticals.trap = 0;
    const eLead = makeEnemy(trapState, { hp: 200, maxHp: 200, speed: 0, pathDist: 5.0 });
    trapState.enemies.push(eLead);
    expect(useTactical(trapState, 'bottom', 'trap', MAP_HULAOGUAN)).toBe(true);
    expect(trapState.traps.length).toBe(1);
    const trap = trapState.traps[0];
    expect(trap.pathDist).toBeCloseTo(6.1, 5);
    expect(trap.charges).toBe(TRAP_CHARGES);

    const e1 = makeEnemy(trapState, { hp: 200, maxHp: 200, speed: 0, pathDist: 6.0 });
    const e2 = makeEnemy(trapState, { hp: 200, maxHp: 200, speed: 0, pathDist: 6.2 });
    const boss = makeEnemy(trapState, {
      hp: 500,
      maxHp: 500,
      speed: 0,
      pathDist: 6.1,
      isBoss: true,
      char: '华雄',
      bossTrait: 'brisk',
    });
    trapState.enemies.push(e1, e2, boss);
    stepGame(trapState, 0.05, MAP_HULAOGUAN);
    expect(e1.stunTimer).toBeCloseTo(TRAP_STUN_SEC, 5);
    expect(e2.stunTimer).toBeCloseTo(TRAP_STUN_SEC, 5);
    expect(boss.stunTimer).toBeCloseTo(TRAP_BOSS_STUN_SEC, 5);
    // 3 次充能耗尽后自动清除陷阱
    expect(trapState.traps.length).toBe(0);
    expect(trapState.texts.some((t) => t.text === '陷落!')).toBe(true);

    // 3. 砚台 (inkSpill)：对敌半场泼墨减速 5s，使敌方兵种与武将攻速 ×0.75
    const inkState = createGameState(MAP_HULAOGUAN);
    inkState.phase = 'battle';
    inkState.wave = 1;
    inkState.waveTimer = 99;
    inkState.sides.bottom.tacticals.inkSpill = 0;
    placeSoldier(inkState, 3, 2, '弓', 1);
    const topBow = inkState.cells[2][3].occupant as SoldierItem;
    topBow.atkTimer = 2.0;
    const topHero = spawnFusedHero(inkState, 'top', 4, 2, '赵', '云');
    topHero.atkTimer = 2.0;

    expect(useTactical(inkState, 'bottom', 'inkSpill', MAP_HULAOGUAN)).toBe(true);
    expect(inkState.sides.top.inkSlowTimer).toBeCloseTo(INK_SLOW_DURATION_SEC, 5);
    expect(inkState.sides.bottom.tacticals.inkSpill).toBe(TACTICAL_COOLDOWNS.inkSpill);

    stepGame(inkState, 0.05, MAP_HULAOGUAN);
    expect(topBow.atkTimer).toBeCloseTo(2.0 - 0.05 * INK_SLOW_MULT, 5);
    expect(topHero.atkTimer).toBeCloseTo(2.0 - 0.05 * INK_SLOW_MULT, 5);
    expect(inkState.sides.top.inkSlowTimer).toBeCloseTo(INK_SLOW_DURATION_SEC - 0.05, 5);
  });

  it('lets top AI fairly activate drill, haste, trap, and inkSpill (砚台) with authentic opponentNotice banners', () => {
    const rng = makeRng(33);

    // 1. 顶部 AI 使用练兵符（有未满级单位）→ 「敌方使用了练兵符」
    const sDrill = createGameState(MAP_HULAOGUAN);
    sDrill.phase = 'battle';
    sDrill.wave = 1;
    sDrill.sides.top.tacticals.drill = 0;
    placeSoldier(sDrill, 3, 2, '刀', 1);
    runAiStep(sDrill, 'top', MAP_HULAOGUAN, () => 0.2);
    expect((sDrill.cells[2][3].occupant as SoldierItem).level).toBe(2);
    expect(sDrill.opponentNotice?.text).toBe('敌方使用了练兵符');

    // 1b. 顶部 AI 使用攻速符（己方路上 >=3 只敌军）→ 「敌方使用了攻速符」
    const sHaste = createGameState(MAP_HULAOGUAN);
    sHaste.phase = 'battle';
    sHaste.wave = 1;
    sHaste.sides.top.tacticals.haste = 0;
    placeSoldier(sHaste, 3, 2, '刀', 5);
    sHaste.enemies.push(
      makeEnemy(sHaste, { side: 'top', pathDist: 2 }),
      makeEnemy(sHaste, { side: 'top', pathDist: 3 }),
      makeEnemy(sHaste, { side: 'top', pathDist: 4 }),
    );
    runAiStep(sHaste, 'top', MAP_HULAOGUAN, rng);
    expect((sHaste.cells[2][3].occupant as SoldierItem).unitHasteTimer).toBeCloseTo(
      HASTE_UNIT_DURATION_SEC,
      5,
    );
    expect(sHaste.opponentNotice?.text).toBe('敌方使用了攻速符');

    // 2. 顶部 AI 使用陷阱（敌军推进 >=5 且无陷阱）→ 「敌方使用了陷阱」
    const sTrap = createGameState(MAP_HULAOGUAN);
    sTrap.phase = 'battle';
    sTrap.wave = 1;
    sTrap.sides.top.tacticals.trap = 0;
    sTrap.enemies.push(makeEnemy(sTrap, { side: 'top', pathDist: 6.2 }));
    runAiStep(sTrap, 'top', MAP_HULAOGUAN, rng);
    expect(sTrap.traps.some((t) => t.side === 'top')).toBe(true);
    expect(sTrap.opponentNotice?.text).toBe('敌方使用了陷阱');

    // 3. 顶部 AI 使用砚台（底部玩家有 >=3 个战力单位）→ 「敌方使用了砚台」并给底部挂上 5s 泼墨减速
    const sInk = createGameState(MAP_HULAOGUAN);
    sInk.phase = 'battle';
    sInk.wave = 1;
    sInk.sides.top.tacticals.inkSpill = 0;
    placeSoldier(sInk, 2, 6, '刀', 1);
    placeSoldier(sInk, 3, 6, '弓', 1);
    spawnFusedHero(sInk, 'bottom', 2, 7, '赵', '云');
    runAiStep(sInk, 'top', MAP_HULAOGUAN, rng);
    expect(sInk.sides.bottom.inkSlowTimer).toBeCloseTo(INK_SLOW_DURATION_SEC, 5);
    expect(sInk.opponentNotice?.text).toBe('敌方使用了砚台');
  });

  it('activates goldShovel to excavate protruding (4,8)/(3,1) first with golden shovelDig VFX, rejects when 0 locked cells remain, and lets top AI trigger 敌方使用了金铲', () => {
    const state = createGameState(MAP_HULAOGUAN);
    expect(state.sides.bottom.tacticals.goldShovel).toBe(16);
    expect(TACTICAL_COOLDOWNS.goldShovel).toBe(26);

    state.phase = 'battle';
    state.wave = 1;
    state.sides.bottom.tacticals.goldShovel = 0;
    expect(state.cells[8][4].kind).toBe('locked');
    expect(canUseTactical(state, 'bottom', 'goldShovel')).toBe(true);

    drainSfxEvents(state);
    expect(useTactical(state, 'bottom', 'goldShovel', MAP_HULAOGUAN)).toBe(true);
    // 虎牢关底部凸出格 (4,8) 优先被金铲挖开
    expect(state.cells[8][4].kind).toBe('unlocked');
    expect(state.cells[8][4].digTimer).toBeCloseTo(SHOVEL_DIG_DURATION_SEC, 5);
    expect(state.sides.bottom.tacticals.goldShovel).toBe(26);
    expect(
      state.effects.some((fx) => fx.kind === 'shovelDig' && fx.color === '#f2b824'),
    ).toBe(true);
    expect(state.texts.some((t) => t.text === '金铲!')).toBe(true);
    expect(
      drainSfxEvents(state).some(
        (ev) => ev.kind === 'tacticalUse' && ev.side === 'bottom' && ev.tacticalId === 'goldShovel',
      ),
    ).toBe(true);

    // 所有暗格挖空后，金铲不可再释放
    for (let r = 0; r < BOARD_ROWS; r++) {
      for (let c = 0; c < BOARD_COLS; c++) {
        if (state.cells[r][c].owner === 'bottom' && state.cells[r][c].kind === 'locked') {
          state.cells[r][c].kind = 'unlocked';
        }
      }
    }
    state.sides.bottom.tacticals.goldShovel = 0;
    expect(countLockedCells(state, 'bottom')).toBe(0);
    expect(canUseTactical(state, 'bottom', 'goldShovel')).toBe(false);
    expect(useTactical(state, 'bottom', 'goldShovel', MAP_HULAOGUAN)).toBe(false);

    // 顶部 AI 公平使用金铲优先开垦 (3,1) 并弹出「敌方使用了金铲」
    const aiState = createGameState(MAP_HULAOGUAN);
    aiState.phase = 'battle';
    aiState.wave = 1;
    aiState.sides.top.tacticals.goldShovel = 0;
    expect(aiState.cells[1][3].kind).toBe('locked');
    runAiStep(aiState, 'top', MAP_HULAOGUAN, makeRng(55));
    expect(aiState.cells[1][3].kind).toBe('unlocked');
    expect(aiState.sides.top.tacticals.goldShovel).toBe(26);
    expect(aiState.opponentNotice?.text).toBe('敌方使用了金铲');
  });
});

describe('「农」 Peasant economy unit (Lv.1-5), merging, talisman/brush synergy & AI placement', () => {
  function placePeasant(
    state: ReturnType<typeof createGameState>,
    c: number,
    r: number,
    level = 1,
    prodTimer = peasantInterval(level),
  ): PeasantItem {
    state.cells[r][c].kind = 'unlocked';
    const p: PeasantItem = {
      id: state.nextId++,
      type: 'peasant',
      level,
      prodTimer,
      harvestPop: 0,
    };
    state.cells[r][c].occupant = p;
    return p;
  }

  it('produces +1 bun only during battle scaled by level & haste/inkSlow, and emits bunHarvest SFX', () => {
    expect(PEASANT_INTERVAL_BY_LEVEL).toEqual([8.5, 6.2, 4.2, 2.8, 1.6]);
    expect(peasantInterval(1)).toBe(8.5);
    expect(peasantInterval(5)).toBe(1.6);

    const state = createGameState(MAP_HULAOGUAN);
    const p = placePeasant(state, 3, 6, 5, 0.04);
    state.sides.bottom.buns = 10;

    // 开局阶段不产出包子
    expect(state.phase).toBe('opening');
    stepGame(state, 0.05, MAP_HULAOGUAN);
    expect(state.sides.bottom.buns).toBe(10);
    expect(p.prodTimer).toBeCloseTo(0.04, 5);

    // 战斗阶段正常产出 +1 包子，重置为 Lv.5 间隔 1.6s，触发 harvestPop 与 bunHarvest SFX
    state.phase = 'battle';
    state.sides.top.adouArrived = true;
    state.sides.bottom.adouArrived = true;
    state.wave = 1;
    state.waveTimer = 99;
    drainSfxEvents(state);
    stepGame(state, 0.05, MAP_HULAOGUAN);
    expect(state.sides.bottom.buns).toBe(11);
    expect(p.prodTimer).toBeCloseTo(1.6, 5);
    expect(p.harvestPop).toBe(1);
    expect(state.texts.some((t) => t.isBun && t.text === '+1')).toBe(true);
    expect(
      drainSfxEvents(state).some((ev) => ev.kind === 'bunHarvest' && ev.side === 'bottom' && ev.level === 5),
    ).toBe(true);

    // 加速 (hasteMult=1.3) 与泼墨 (inkSlowTimer>0, ×0.75) 均作用于产包子速度
    state.sides.bottom.hasteTimer = 3.0;
    state.sides.bottom.hasteMult = 1.3;
    const beforeHaste = p.prodTimer;
    stepGame(state, 0.05, MAP_HULAOGUAN);
    expect(p.prodTimer).toBeCloseTo(beforeHaste - 0.05 * 1.3, 5);

    state.sides.bottom.hasteTimer = 0;
    state.sides.bottom.hasteMult = 1;
    state.sides.bottom.inkSlowTimer = 3.0;
    const beforeInk = p.prodTimer;
    stepGame(state, 0.05, MAP_HULAOGUAN);
    expect(p.prodTimer).toBeCloseTo(beforeInk - 0.05 * INK_SLOW_MULT, 5);
  });

  it('merges peasants up to Lv.5, supports applyDivineTalisman, converts to same-level soldier via brush, and lets AI tuck peasants in backline', () => {
    const state = createGameState(MAP_HULAOGUAN);
    placePeasant(state, 2, 6, 1);
    placePeasant(state, 3, 6, 1);

    // 同级「农」二合一升 Lv.2
    expect(
      previewDrop(state, 'bottom', { zone: 'board', c: 2, r: 6 }, { zone: 'board', c: 3, r: 6 }).action,
    ).toBe('merge');
    expect(moveItem(state, 'bottom', { zone: 'board', c: 2, r: 6 }, { zone: 'board', c: 3, r: 6 })).toBe(true);
    const merged = state.cells[6][3].occupant as PeasantItem;
    expect(merged.type).toBe('peasant');
    expect(merged.level).toBe(2);

    // 神兵符可直接升级「农」并收敛 prodTimer，满级 Lv.5 拒绝再次使用
    expect(canUseDivineTalisman(state, 'bottom', { zone: 'board', c: 3, r: 6 })).toBe(true);
    state.sides.bottom.talismanCharge = 1;
    expect(applyDivineTalisman(state, 'bottom', { zone: 'board', c: 3, r: 6 })).toBe(true);
    expect(merged.level).toBe(3);
    expect(merged.prodTimer).toBeLessThanOrEqual(peasantInterval(3));

    merged.level = MAX_PEASANT_LEVEL;
    expect(canUseDivineTalisman(state, 'bottom', { zone: 'board', c: 3, r: 6 })).toBe(false);
    placePeasant(state, 2, 6, MAX_PEASANT_LEVEL);
    expect(
      previewDrop(state, 'bottom', { zone: 'board', c: 2, r: 6 }, { zone: 'board', c: 3, r: 6 }).action,
    ).toBe('swap');

    // 改字笔可将高等级「农」转为同级 4 兵种之一（保留 Lv.5！）
    const opts = getBrushOptions(state, 'bottom', { zone: 'board', c: 3, r: 6 });
    expect(opts.map((o) => o.value)).toEqual(['刀', '弓', '枪', '骑']);
    state.sides.bottom.brushCharge = 1;
    expect(applyBrushRewrite(state, 'bottom', { zone: 'board', c: 3, r: 6 }, '骑')).toBe(true);
    const converted = state.cells[6][3].occupant as SoldierItem;
    expect(converted.type).toBe('soldier');
    expect(converted.kind).toBe('骑');
    expect(converted.level).toBe(MAX_PEASANT_LEVEL);

    // 「毛笔改农」：改字笔也可将兵种直接转为同级「农」
    placeSoldier(state, 4, 6, '刀', 3);
    const daoOpts = getBrushOptions(state, 'bottom', { zone: 'board', c: 4, r: 6 });
    expect(daoOpts.map((o) => o.value)).toEqual(['弓', '枪', '骑', '农']);
    state.sides.bottom.brushCharge = 1;
    drainSfxEvents(state);
    expect(applyBrushRewrite(state, 'bottom', { zone: 'board', c: 4, r: 6 }, '农')).toBe(true);
    const pivoted = state.cells[6][4].occupant as PeasantItem;
    expect(pivoted.type).toBe('peasant');
    expect(pivoted.level).toBe(3);
    expect(pivoted.prodTimer).toBeCloseTo(peasantInterval(3), 5);
    expect(state.sides.bottom.brushCharge).toBe(0);
    expect(drainSfxEvents(state).some((ev) => ev.kind === 'brushUse' && ev.side === 'bottom')).toBe(true);

    // 顶部 AI 在至少有 2 个战力单位后，将营帐中的「农」部署至安全内排格
    const aiState = createGameState(MAP_HULAOGUAN);
    placeSoldier(aiState, 3, 2, '刀', 1);
    placeSoldier(aiState, 4, 2, '弓', 1);
    aiState.sides.top.bench[0] = {
      id: aiState.nextId++,
      type: 'peasant',
      level: 1,
      prodTimer: 7.5,
      harvestPop: 0,
    };
    runAiStep(aiState, 'top', MAP_HULAOGUAN, makeRng(19));
    expect(aiState.sides.top.bench[0]).toBeNull();
    let placedOnBoard = false;
    for (let r = 0; r < 5; r++) {
      for (let c = 0; c < BOARD_COLS; c++) {
        if (aiState.cells[r][c].occupant?.type === 'peasant') placedOnBoard = true;
      }
    }
    expect(placedOnBoard).toBe(true);
  });
});

describe('In-match passive relics (createGameState playerRelics) — all 8 relics', () => {
  it('applies luoyang_shovel (starter + 60s timer), big_bun, and xuming_dan (+3 hearts) on match start and first heart loss', () => {
    // 1. 洛阳铲：开局赠 1 把铁铲入 bench[0] 并每 60s 自动生成 1 铲（营帐满时自动开垦 1 格最优暗格）
    const s1 = createGameState(MAP_HULAOGUAN, { playerRelics: ['luoyang_shovel'] });
    expect(s1.sides.bottom.bench[0]?.type).toBe('shovel');
    expect(s1.sides.bottom.luoyangShovelTimer).toBe(LUOYANG_SHOVEL_INTERVAL_SEC);
    expect(countLockedCells(s1, 'bottom')).toBe(18);
    expect(s1.sides.top.bench[0]).toBeNull();

    // 战斗中推进 60s 后在空位生成第 2 把铲子
    s1.phase = 'battle';
    s1.wave = 1;
    s1.waveTimer = 999;
    s1.sides.bottom.luoyangShovelTimer = 0.04;
    stepGame(s1, 0.05, MAP_HULAOGUAN);
    expect(s1.sides.bottom.bench[1]?.type).toBe('shovel');
    expect(s1.sides.bottom.luoyangShovelTimer).toBeCloseTo(LUOYANG_SHOVEL_INTERVAL_SEC, 5);

    // 营帐全满时触发 60s 计时，自动开垦最优暗格 (4,8)
    for (let i = 0; i < BENCH_SIZE; i++) {
      s1.sides.bottom.bench[i] = { id: s1.nextId++, type: 'shovel' };
    }
    s1.sides.bottom.luoyangShovelTimer = 0.04;
    stepGame(s1, 0.05, MAP_HULAOGUAN);
    expect(s1.cells[8][4].kind).toBe('unlocked');

    // 2. 大补丸：开局 +15 包子（20 + 15 = 35）
    const s2 = createGameState(MAP_HULAOGUAN, { playerRelics: ['big_bun'] });
    expect(s2.sides.bottom.buns).toBe(INITIAL_BUNS + 15);
    expect(s2.sides.top.buns).toBe(INITIAL_BUNS);

    // 3. 续命丹：红心上限与初始红心 +3（6 -> 9），且首次失心额外返还 +6 包子
    const s3 = createGameState(MAP_HULAOGUAN, { playerRelics: ['xuming_dan'] });
    expect(s3.sides.bottom.maxHearts).toBe(INITIAL_HEARTS + 3);
    expect(s3.sides.bottom.hearts).toBe(INITIAL_HEARTS + 3);
    s3.phase = 'battle';
    s3.wave = 1;
    s3.waveTimer = 99;
    s3.sides.bottom.buns = 5;
    const maxLen = getPathLength(MAP_HULAOGUAN, 'bottom');
    s3.enemies.push(makeEnemy(s3, { hp: 10, maxHp: 10, speed: 1, pathDist: maxLen - 0.01 }));
    stepGame(s3, 0.05, MAP_HULAOGUAN);
    expect(s3.sides.bottom.buns).toBe(5 + HEART_LOSS_BUN_BONUS + 6);
    expect(s3.texts.some((t) => t.text === '续命丹 +6')).toBe(true);

    // 第二次失心不再重复触发续命丹 +6
    s3.sides.bottom.buns = 5;
    s3.enemies.push(makeEnemy(s3, { hp: 10, maxHp: 10, speed: 1, pathDist: maxLen - 0.01 }));
    stepGame(s3, 0.05, MAP_HULAOGUAN);
    expect(s3.sides.bottom.buns).toBe(5 + HEART_LOSS_BUN_BONUS);
  });

  it('applies mojin_captain, mire_mud, hero_banner, meteor_stone, and imperial_jade cleanly in battle', () => {
    // 4. 摸金校尉：斩敌 30% 概率额外掉 +1 包子
    const mojin = createGameState(MAP_HULAOGUAN, { playerRelics: ['mojin_captain'] });
    mojin.phase = 'battle';
    mojin.wave = 1;
    mojin.waveTimer = 99;
    mojin.sides.bottom.buns = 0;
    placeSoldier(mojin, 1, 7, '刀', 1);
    mojin.enemies.push(makeEnemy(mojin, { hp: 1, maxHp: 1, speed: 0, pathDist: 2, reward: 1 }));
    stepGame(mojin, 0.05, MAP_HULAOGUAN, undefined, () => 0.1); // 0.1 < 0.3 必触发
    expect(mojin.sides.bottom.buns).toBe(2);
    expect(mojin.texts.some((t) => t.text === '摸金 +1')).toBe(true);

    // 5. 淤泥：我方战区敌兵移速 ×0.88 且陷阱困敌时长 +0.8s
    const mud = createGameState(MAP_HULAOGUAN, { playerRelics: ['mire_mud'] });
    mud.phase = 'battle';
    mud.wave = 1;
    mud.waveTimer = 99;
    const eBot = makeEnemy(mud, { side: 'bottom', hp: 100, maxHp: 100, speed: 1.0, pathDist: 2 });
    const eTop = makeEnemy(mud, { side: 'top', hp: 100, maxHp: 100, speed: 1.0, pathDist: 2 });
    mud.enemies.push(eBot, eTop);
    stepGame(mud, 0.05, MAP_HULAOGUAN);
    expect(eBot.pathDist).toBeCloseTo(2 + 1.0 * 0.88 * 0.05, 5);
    expect(eTop.pathDist).toBeCloseTo(2 + 1.0 * 0.05, 5);

    mud.sides.bottom.tacticals.trap = 0;
    eBot.pathDist = 5.0;
    eBot.speed = 0;
    useTactical(mud, 'bottom', 'trap', MAP_HULAOGUAN);
    const snared = makeEnemy(mud, { side: 'bottom', hp: 100, maxHp: 100, speed: 0, pathDist: 6.1 });
    mud.enemies.push(snared);
    stepGame(mud, 0.05, MAP_HULAOGUAN);
    expect(snared.stunTimer).toBeCloseTo(TRAP_STUN_SEC + 0.8, 5);

    // 6. 聚将旗：显著提高征兵抽中武将单字比例
    let baseHeroCount = 0;
    let bannerHeroCount = 0;
    const rngA = makeRng(303);
    const rngB = makeRng(303);
    const baseRecruitState = createGameState(MAP_HULAOGUAN);
    const bannerRecruitState = createGameState(MAP_HULAOGUAN, { playerRelics: ['hero_banner'] });
    for (let i = 0; i < 200; i++) {
      baseRecruitState.sides.bottom.buns = 10000;
      bannerRecruitState.sides.bottom.buns = 10000;
      baseHeroCount += recruit(baseRecruitState, 'bottom', rngA).filter((x) => x.type === 'heroChar').length;
      bannerHeroCount += recruit(bannerRecruitState, 'bottom', rngB).filter((x) => x.type === 'heroChar').length;
    }
    expect(bannerHeroCount).toBeGreaterThan(baseHeroCount);

    // 7. 陨石：每波开战 3 秒后天降陨石重创我方前排最多 3 名敌军（22% maxHp + 0.9s 眩晕）
    const meteor = createGameState(MAP_HULAOGUAN, { playerRelics: ['meteor_stone'] });
    meteor.phase = 'battle';
    meteor.wave = 1;
    meteor.waveTimer = 99;
    meteor.spawnElapsed = 2.98;
    meteor.spawnQueue = [
      { delay: 99, char: '兵', isBoss: false, hp: 10, speed: 0.8, reward: 1, damage: 1 },
    ];
    const mEnemies = [1.5, 2.5, 3.5, 4.5].map((d) =>
      makeEnemy(meteor, { side: 'bottom', hp: 100, maxHp: 100, speed: 0, pathDist: d }),
    );
    meteor.enemies.push(...mEnemies);
    stepGame(meteor, 0.05, MAP_HULAOGUAN);
    // 后排第 4 名 (pathDist=1.5) 不受陨石波及，前排 3 名各扣 22 血且眩晕 0.9s
    expect(mEnemies[0].hp).toBe(100);
    expect(mEnemies[1].hp).toBe(78);
    expect(mEnemies[2].hp).toBe(78);
    expect(mEnemies[3].hp).toBe(78);
    expect(mEnemies[3].stunTimer).toBeCloseTo(0.9, 5);
    expect(meteor.texts.some((t) => t.text === '陨石天降!')).toBe(true);
    expect(meteor.sides.bottom.meteorWaveFired).toBe(1);

    // 8. 传国玉玺：全军伤害 +15%，笔/神兵符击杀充能 +25%
    const jade = createGameState(MAP_HULAOGUAN, { playerRelics: ['imperial_jade'] });
    jade.phase = 'battle';
    jade.wave = 1;
    jade.waveTimer = 99;
    placeSoldier(jade, 1, 7, '刀', 1); // 基础伤害 3.0 -> 3.0 * 1.15 = 3.45
    const tankTarget = makeEnemy(jade, { side: 'bottom', hp: 100, maxHp: 100, speed: 0, pathDist: 2 });
    jade.enemies.push(tankTarget);
    stepGame(jade, 0.05, MAP_HULAOGUAN);
    expect(100 - tankTarget.hp).toBeCloseTo(3.0 * 1.15, 5);

    // 击杀充能 ×1.25
    tankTarget.hp = 1;
    (jade.cells[7][1].occupant as SoldierItem).atkTimer = 0;
    stepGame(jade, 0.05, MAP_HULAOGUAN);
    expect(jade.sides.bottom.talismanCharge).toBeCloseTo((1 / TALISMAN_CHARGE_KILLS) * 1.25, 5);
    expect(jade.sides.bottom.brushCharge).toBeCloseTo((1 / BRUSH_CHARGE_KILLS) * 1.25, 5);
  });

  it('applies all 8 signature mechanical heroWeapons in battle', () => {
    // 1. 龙胆亮银枪：+ATK/+8%攻速 + 10% 概率召唤 4 道全屏飞枪 (flying_spear VFX, 1.2x)
    const wpnSpear = getWeaponById('liangyin_spear')!;
    const s1 = createGameState(MAP_HULAOGUAN, {
      heroWeapons: { 赵云: { weaponId: 'liangyin_spear', level: 3 } },
    });
    s1.phase = 'battle';
    s1.wave = 1;
    s1.waveTimer = 99;
    const zy = spawnFusedHero(s1, 'bottom', 1, 7, '赵', '云');
    zy.skillCharge = 0;
    zy.atkTimer = 0;
    const zyTarget = makeEnemy(s1, { hp: 500, maxHp: 500, speed: 0, pathDist: 2.5 });
    s1.enemies.push(zyTarget);
    stepGame(s1, 0.05, MAP_HULAOGUAN, undefined, () => 0.05); // < 0.10 必触发 4 道飞枪
    const zyRecipe = resolveHeroPair('赵', '云')!;
    expect(zy.atkTimer).toBeCloseTo(1 / heroAspd(zyRecipe.baseAspd, 1) / 1.08, 5);
    const spearProj = s1.projectiles.find((p) => p.sourceHeroId === zy.id);
    expect(spearProj).toBeDefined();
    expect(spearProj!.damage).toBeCloseTo(
      heroDamage(zyRecipe.baseDamage, 1) + getWeaponAtk(wpnSpear, 3, '赵云'),
      5,
    );
    const flyingSpears = s1.effects.filter((fx) => fx.kind === 'flying_spear');
    expect(flyingSpears.length).toBe(4);
    expect(zyTarget.hp).toBeLessThan(500);

    // 2. 落日弓 (baodiao_bow)：+1.2 射程 + 距离增伤最高 +50%
    const s2 = createGameState(MAP_HULAOGUAN, {
      heroWeapons: { 黄忠: { weaponId: 'baodiao_bow', level: 1 } },
    });
    s2.phase = 'battle';
    s2.wave = 1;
    s2.waveTimer = 99;
    const hz = spawnFusedHero(s2, 'bottom', 2, 6, '黄', '忠');
    hz.skillCharge = 0;
    hz.atkTimer = 0;
    // (3, 6.5) 到 pathDist=14 ((7.5, 6.5) 距离 = 4.5，远超 4.1 基础射程但在 4.1+1.2=5.3 射程内)
    s2.enemies.push(makeEnemy(s2, { hp: 200, maxHp: 200, speed: 0, pathDist: 14 }));
    stepGame(s2, 0.05, MAP_HULAOGUAN);
    expect(hz.attackCount).toBe(1);
    const arrowProj = s2.projectiles.find((p) => p.sourceHeroId === hz.id)!;
    const hzRecipe = resolveHeroPair('黄', '忠')!;
    const baseHzDmg = heroDamage(hzRecipe.baseDamage, 1) + getWeaponAtk(getWeaponById('baodiao_bow')!, 1, '黄忠');
    expect(arrowProj.damage).toBeGreaterThan(baseHzDmg * 1.35);

    // 3. 青龙偃月刀：击杀触发 1.8 格 75% ATK 青龙溅射 (blade_cleave VFX) + 斩杀 <18% 血非 Boss 小兵
    const s3b = createGameState(MAP_HULAOGUAN, {
      heroWeapons: { 关羽: { weaponId: 'qinglong_blade', level: 1 } },
    });
    s3b.phase = 'battle';
    s3b.wave = 1;
    s3b.waveTimer = 99;
    const gy2 = spawnFusedHero(s3b, 'bottom', 2, 6, '关', '羽');
    gy2.skillCharge = 0;
    gy2.atkTimer = 0;
    // dyingTarget 在 pathDist=4.5 (1.5, 8.5)，距 (3, 6.5) 恰好 2.5 格；血量 20/100，受击 15+ 后 <18% 直接斩杀！
    const execEnemy = makeEnemy(s3b, { hp: 25, maxHp: 100, speed: 0, pathDist: 4.5 });
    // bystander 在 pathDist=3.0 (0.5, 8.5)，距关羽 3.2 (>2.5 不吃普攻) 但距 execEnemy 仅 1.0 (<=1.8 必吃青龙溅射!)
    const bystander = makeEnemy(s3b, { hp: 200, maxHp: 200, speed: 0, pathDist: 3.0 });
    s3b.enemies.push(execEnemy, bystander);
    stepGame(s3b, 0.05, MAP_HULAOGUAN);
    expect(execEnemy.hp).toBeLessThanOrEqual(0);
    expect(s3b.effects.some((fx) => fx.kind === 'blade_cleave')).toBe(true);
    expect(bystander.hp).toBeLessThan(200);

    // 4. 丈八蛇矛：随张飞等级生成 1/2/3 条灵蛇 (spiritSnakes)，咬击眩晕 0.5s，开大 4s 狂暴 (enraged=true, 2x 攻速)
    const s4 = createGameState(MAP_HULAOGUAN, {
      heroWeapons: { 张飞: { weaponId: 'zhangba_spear', level: 1 } },
    });
    s4.phase = 'battle';
    s4.wave = 1;
    s4.waveTimer = 99;
    const zf = spawnFusedHero(s4, 'bottom', 1, 7, '张', '飞');
    expect(s4.spiritSnakes.filter((sn) => sn.heroId === zf.id).length).toBe(1);
    zf.level = 3;
    zf.atkTimer = 99;
    zf.skillCharge = 1;
    const zfTarget = makeEnemy(s4, { hp: 500, maxHp: 500, speed: 0, pathDist: 2.5 });
    s4.enemies.push(zfTarget);
    stepGame(s4, 0.05, MAP_HULAOGUAN);
    const zfSnakes = s4.spiritSnakes.filter((sn) => sn.heroId === zf.id);
    expect(zfSnakes.length).toBe(3);
    expect(zfSnakes.every((sn) => sn.enraged && sn.enrageTimer > 3.5)).toBe(true);
    expect(zfTarget.stunTimer).toBeCloseTo(2.0 * 1.25, 5);
    // 狂暴灵蛇 atkTimer 以 2x 速率递减，咬击附带 0.5s 眩晕
    zfSnakes[0].atkTimer = 0.08;
    const beforeSnakeHp = zfTarget.hp;
    stepGame(s4, 0.05, MAP_HULAOGUAN); // 0.05 * 2 = 0.10 >= 0.08 -> 触发噬咬！
    expect(zfTarget.hp).toBeLessThan(beforeSnakeHp);

    // 5. 倚天剑 (shuanggu_sword)：22% 概率触发 1.6 格黄金圣剑震波 (holy_sword_stun VFX) 眩晕 0.65s
    const s5 = createGameState(MAP_HULAOGUAN, {
      heroWeapons: { 刘备: { weaponId: 'shuanggu_sword', level: 1 } },
    });
    s5.phase = 'battle';
    s5.wave = 1;
    s5.waveTimer = 99;
    const lb = spawnFusedHero(s5, 'bottom', 1, 7, '刘', '备');
    lb.skillCharge = 0;
    lb.atkTimer = 0;
    const lbTarget = makeEnemy(s5, { hp: 200, maxHp: 200, speed: 0, pathDist: 2.5 });
    s5.enemies.push(lbTarget);
    stepGame(s5, 0.05, MAP_HULAOGUAN, undefined, () => 0.1); // 0.1 < 0.22 必触发圣剑震波
    expect(s5.effects.some((fx) => fx.kind === 'holy_sword_stun')).toBe(true);
    expect(lbTarget.stunTimer).toBeCloseTo(0.65, 5);

    // 6. 三尖刀 (sanjian_blade)：赋予任意持有者第 10 击三尖刀气 (crescent_wave VFX)，关平持有时额外强化穿透与伤害
    const s6 = createGameState(MAP_HULAOGUAN, {
      heroWeapons: { 关羽: { weaponId: 'sanjian_blade', level: 1 } },
    });
    s6.phase = 'battle';
    s6.wave = 1;
    s6.waveTimer = 99;
    const gySj = spawnFusedHero(s6, 'bottom', 1, 7, '关', '羽');
    gySj.skillCharge = 0;
    gySj.atkTimer = 0;
    gySj.attackCount = 9;
    s6.enemies.push(makeEnemy(s6, { hp: 500, maxHp: 500, speed: 0, pathDist: 2.5 }));
    stepGame(s6, 0.05, MAP_HULAOGUAN);
    expect(s6.effects.some((fx) => fx.kind === 'crescent_wave')).toBe(true);
    expect(s6.projectiles.some((p) => p.kind === 'crescent' && p.sourceHeroId === gySj.id)).toBe(true);

    // 7. 古锭刀 (guding_blade)：攻击产 +1 包子，内置 8 秒冷却
    const s7 = createGameState(MAP_HULAOGUAN, {
      heroWeapons: { 赵云: { weaponId: 'guding_blade', level: 1 } },
    });
    s7.phase = 'battle';
    s7.wave = 1;
    s7.waveTimer = 99;
    s7.sides.bottom.buns = 10;
    const zyGd = spawnFusedHero(s7, 'bottom', 1, 7, '赵', '云');
    zyGd.skillCharge = 0;
    zyGd.atkTimer = 0;
    s7.enemies.push(makeEnemy(s7, { hp: 500, maxHp: 500, speed: 0, pathDist: 2.5 }));
    stepGame(s7, 0.05, MAP_HULAOGUAN);
    expect(s7.sides.bottom.buns).toBe(11);
    expect(s7.sides.bottom.gudingBunCd).toBeCloseTo(8.0, 5);
    // 冷却期间再次攻击不产包子
    zyGd.atkTimer = 0;
    stepGame(s7, 0.05, MAP_HULAOGUAN);
    expect(s7.sides.bottom.buns).toBe(11);

    // 8. 点钢枪 (diangang_spear)：每次击杀叠加 +3% 攻与 +3% 攻速（上限 15 层）
    const s8 = createGameState(MAP_HULAOGUAN, {
      heroWeapons: { 关羽: { weaponId: 'diangang_spear', level: 1 } },
    });
    s8.phase = 'battle';
    s8.wave = 1;
    s8.waveTimer = 99;
    const gyDg = spawnFusedHero(s8, 'bottom', 1, 7, '关', '羽');
    gyDg.skillCharge = 0;
    gyDg.atkTimer = 0;
    for (let i = 0; i < 3; i++) {
      s8.enemies.push(makeEnemy(s8, { hp: 1, maxHp: 1, speed: 0, pathDist: 2.4 + i * 0.1 }));
    }
    stepGame(s8, 0.05, MAP_HULAOGUAN);
    expect(gyDg.killStacks).toBe(3);
    // 叠层生效：下次攻速提升 1 + 3*0.03 = 1.09×
    gyDg.atkTimer = 0;
    s8.enemies.push(makeEnemy(s8, { hp: 500, maxHp: 500, speed: 0, pathDist: 2.5 }));
    stepGame(s8, 0.05, MAP_HULAOGUAN);
    const gyRecipe = resolveHeroPair('关', '羽')!;
    expect(gyDg.atkTimer).toBeCloseTo(1 / heroAspd(gyRecipe.baseAspd, 1) / 1.09, 5);
  });

  it('Stage 1 feature gates strictly block peasant rolls, brush, talisman, and tacticals for both player and AI', () => {
    const stage1 = getStageDef(1);
    const state = createGameState(MAP_HULAOGUAN, {
      enabledFeatures: stage1.features,
      stageConfig: stageToMatchConfig(stage1),
    });

    expect(state.stageNumber).toBe(1);
    expect(state.rivalName).toBe('黄巾先锋');
    expect(state.aiThinkInterval).toBe(2.4);
    expect(state.sides.top.hearts).toBe(4);
    expect(state.sides.top.maxHearts).toBe(4);
    expect(state.sides.top.buns).toBe(14);
    expect(state.sides.bottom.hearts).toBe(INITIAL_HEARTS);

    // 1. 征兵禁用「农」：高值 RNG (0.95..0.999) 下反复征兵也绝不刷出 peasant
    state.sides.bottom.buns = 5000;
    for (let i = 0; i < 30; i++) {
      const batch = recruit(state, 'bottom', () => 0.99);
      expect(batch.length).toBeGreaterThan(0);
      expect(batch.some((item) => item.type === 'peasant')).toBe(false);
    }

    // 2. 击杀敌人与波次推进不会给笔/神兵充能
    state.phase = 'battle';
    state.wave = 1;
    state.waveTimer = 99;
    state.cells[7][2].occupant = {
      id: state.nextId++,
      type: 'soldier',
      kind: '刀',
      level: 5,
      atkTimer: 0,
      morph: 0,
      aimAngle: 0,
    };
    const weakEnemy = makeEnemy(state, { hp: 1, maxHp: 1, speed: 0, pathDist: 4 });
    state.enemies.push(weakEnemy);
    stepGame(state, 0.05, MAP_HULAOGUAN);
    expect(state.sides.bottom.talismanCharge).toBe(0);
    expect(state.sides.bottom.brushCharge).toBe(0);

    // 过波（wave 1 -> 2）也保持 0 充能
    state.enemies = [];
    state.spawnQueue = [];
    state.waveTimer = 0.01;
    stepGame(state, 0.05, MAP_HULAOGUAN);
    expect(state.wave).toBe(2);
    expect(state.sides.bottom.talismanCharge).toBe(0);
    expect(state.sides.bottom.brushCharge).toBe(0);
    expect(state.sides.top.talismanCharge).toBe(0);
    expect(state.sides.top.brushCharge).toBe(0);

    // 3. 即使强制把充能拉满、战术冷却归零，所有被锁定机制均被严格拒绝
    state.sides.bottom.talismanCharge = 1;
    state.sides.bottom.brushCharge = 1;
    expect(canUseDivineTalisman(state, 'bottom', { zone: 'board', c: 2, r: 7 })).toBe(false);
    expect(applyDivineTalisman(state, 'bottom', { zone: 'board', c: 2, r: 7 })).toBe(false);
    expect(getBrushOptions(state, 'bottom', { zone: 'board', c: 2, r: 7 })).toEqual([]);
    expect(applyBrushRewrite(state, 'bottom', { zone: 'board', c: 2, r: 7 }, '弓')).toBe(false);

    // 4. 战术冷却不倒计时，且强制归零也无法释放
    const initialCdSnapshot = { ...state.sides.bottom.tacticals };
    for (let i = 0; i < 40; i++) stepGame(state, 0.05, MAP_HULAOGUAN);
    expect(state.sides.bottom.tacticals).toEqual(initialCdSnapshot);
    state.sides.bottom.tacticals = { drill: 0, goldShovel: 0, trap: 0, inkSpill: 0, haste: 0 };
    expect(canUseTactical(state, 'bottom', 'drill')).toBe(false);
    expect(useTactical(state, 'bottom', 'drill', MAP_HULAOGUAN)).toBe(false);
    expect(canUseTactical(state, 'bottom', 'haste')).toBe(false);
    expect(canUseTactical(state, 'bottom', 'goldShovel')).toBe(false);
    expect(canUseTactical(state, 'bottom', 'trap')).toBe(false);
    expect(canUseTactical(state, 'bottom', 'inkSpill')).toBe(false);

    // 5. AI 同样受门控限制，不会触发被锁定的战术或道具
    state.sides.top.tacticals = { drill: 0, goldShovel: 0, trap: 0, inkSpill: 0, haste: 0 };
    state.sides.top.talismanCharge = 1;
    state.sides.top.brushCharge = 1;
    state.cells[2][3].occupant = {
      id: state.nextId++,
      type: 'soldier',
      kind: '刀',
      level: 1,
      atkTimer: 0,
      morph: 0,
      aimAngle: 0,
    };
    const topLockedBefore = countLockedCells(state, 'top');
    runAiStep(state, 'top', MAP_HULAOGUAN, () => 0.5);
    expect(countLockedCells(state, 'top')).toBe(topLockedBefore);
    expect(state.sides.top.talismanCharge).toBe(1); // 未被消耗
    expect(state.sides.top.brushCharge).toBe(1); // 未被消耗
  });

  it('partial feature gating (Stage 2 talisman-only, Stage 3 brush/peasant, Stage 4 drill+goldShovel) and AI think scaling work accurately', () => {
    // Stage 2: 仅解锁神兵符（笔/农/战术仍锁定）
    const stage2 = getStageDef(2);
    const s2 = createGameState(MAP_HULAOGUAN, {
      enabledFeatures: stage2.features,
      stageConfig: stageToMatchConfig(stage2),
    });
    s2.phase = 'battle';
    s2.wave = 1;
    s2.waveTimer = 0.01;
    s2.spawnQueue = [];
    stepGame(s2, 0.05, MAP_HULAOGUAN); // 推进至第 2 波
    expect(s2.sides.bottom.talismanCharge).toBeCloseTo(WAVE_CLEAR_TOOL_CHARGE, 5);
    expect(s2.sides.bottom.brushCharge).toBe(0);

    // 改字笔开启但「农」禁用时，士兵改字候选不包含「农」；开启「农」后包含「农」
    const brushNoPeasant = createGameState(MAP_HULAOGUAN, {
      enabledFeatures: { talisman: true, brush: true, peasant: false, tacticals: [] },
    });
    brushNoPeasant.cells[7][2].occupant = {
      id: brushNoPeasant.nextId++,
      type: 'soldier',
      kind: '刀',
      level: 1,
      atkTimer: 0,
      morph: 0,
      aimAngle: 0,
    };
    expect(
      getBrushOptions(brushNoPeasant, 'bottom', { zone: 'board', c: 2, r: 7 }).some(
        (o) => o.value === '农',
      ),
    ).toBe(false);

    const brushWithPeasant = createGameState(MAP_HULAOGUAN, {
      enabledFeatures: { talisman: true, brush: true, peasant: true, tacticals: [] },
    });
    brushWithPeasant.cells[7][2].occupant = {
      id: brushWithPeasant.nextId++,
      type: 'soldier',
      kind: '刀',
      level: 1,
      atkTimer: 0,
      morph: 0,
      aimAngle: 0,
    };
    expect(
      getBrushOptions(brushWithPeasant, 'bottom', { zone: 'board', c: 2, r: 7 }).some(
        (o) => o.value === '农',
      ),
    ).toBe(true);

    // Stage 4: 仅 drill & goldShovel 冷却倒计时并可释放；trap & inkSpill 冻结并拒绝
    const stage4 = getStageDef(4);
    const s4 = createGameState(MAP_HULAOGUAN, {
      enabledFeatures: stage4.features,
      stageConfig: stageToMatchConfig(stage4),
    });
    s4.phase = 'battle';
    s4.wave = 1;
    s4.waveTimer = 99;
    const trapCd0 = s4.sides.bottom.tacticals.trap;
    const inkCd0 = s4.sides.bottom.tacticals.inkSpill;
    for (let i = 0; i < 40; i++) stepGame(s4, 0.05, MAP_HULAOGUAN); // 2.0s
    expect(s4.sides.bottom.tacticals.drill).toBeLessThan(TACTICAL_INITIAL_CD.drill);
    expect(s4.sides.bottom.tacticals.goldShovel).toBeLessThan(TACTICAL_INITIAL_CD.goldShovel);
    expect(s4.sides.bottom.tacticals.trap).toBe(trapCd0);
    expect(s4.sides.bottom.tacticals.inkSpill).toBe(inkCd0);

    s4.sides.bottom.tacticals = { drill: 0, goldShovel: 0, trap: 0, inkSpill: 0, haste: 0 };
    placeSoldier(s4, 2, 6, '刀', 1);
    expect(canUseTactical(s4, 'bottom', 'drill')).toBe(true);
    expect(canUseTactical(s4, 'bottom', 'haste')).toBe(true);
    expect(canUseTactical(s4, 'bottom', 'goldShovel')).toBe(true);
    expect(canUseTactical(s4, 'bottom', 'trap')).toBe(false);
    expect(canUseTactical(s4, 'bottom', 'inkSpill')).toBe(false);
    expect(useTactical(s4, 'bottom', 'drill', MAP_HULAOGUAN, { c: 2, r: 6 }, () => 0.1)).toBe(true);

    // AI 思考节奏随关卡显著缩放：Stage 1 (2.4s) 在 10s 内决策次数显著少于 Stage 5 (0.9s)
    const stage1 = getStageDef(1);
    const stage5 = getStageDef(5);
    const slowState = createGameState(MAP_HULAOGUAN, { stageConfig: stageToMatchConfig(stage1) });
    const fastState = createGameState(MAP_HULAOGUAN, { stageConfig: stageToMatchConfig(stage5) });
    let slowTicks = 0;
    let fastTicks = 0;
    for (let i = 0; i < 200; i++) {
      stepGame(slowState, 0.05, MAP_HULAOGUAN, () => { slowTicks++; }, () => 0.5);
      stepGame(fastState, 0.05, MAP_HULAOGUAN, () => { fastTicks++; }, () => 0.5);
    }
    expect(slowTicks).toBeGreaterThanOrEqual(3);
    expect(slowTicks).toBeLessThanOrEqual(5);
    expect(fastTicks).toBeGreaterThanOrEqual(9);
    expect(fastTicks).toBeGreaterThan(slowTicks * 2);
  });
});

describe('Parity P0-1..P0-5: sellCell, 0/s passive buns, wave HP curve, full-range AoE, relics & Zhang Jiao', () => {
  it('supports getSellValue and sellCell for soldiers, peasants, heroChars, and fused heroes (Lv.1-3) with sell_bun VFX', () => {
    const state = createGameState(MAP_HULAOGUAN);
    state.sides.bottom.buns = 10;

    // 校验 1-5 级兵种返还表 [0, 2, 4, 7, 12, 18]
    for (let lv = 1; lv <= 5; lv++) {
      placeSoldier(state, 2, 6, '刀', lv);
      expect(getSellValue(state, state.cells[6][2])).toBe(SOLDIER_SELL_BUNS[lv]);
    }
    const resSol = sellCell(state, 6, 2);
    expect(resSol).toEqual({ ok: true, refunded: 18 });
    expect(state.cells[6][2].occupant).toBeNull();
    expect(state.sides.bottom.buns).toBe(28);
    expect(state.effects.some((fx) => fx.kind === 'sell_bun')).toBe(true);

    // 单字返还 3 包子
    placeHeroChar(state, 3, 6, '赵', 1);
    expect(getSellValue(state, state.cells[6][3])).toBe(HERO_CHAR_SELL_BUNS);
    expect(sellCell(state, 6, 3)).toEqual({ ok: true, refunded: 3 });
    expect(state.cells[6][3].occupant).toBeNull();

    // 合体武将 Lv.1/2/3 返还 6/12/20 包子，并清空两格及灵蛇
    const sHero = createGameState(MAP_HULAOGUAN, {
      heroWeapons: { 张飞: { weaponId: 'zhangba_spear', level: 1 } },
    });
    const zf = spawnFusedHero(sHero, 'bottom', 2, 6, '张', '飞');
    expect(getSellValue(sHero, sHero.cells[6][2])).toBe(HERO_FUSED_SELL_BUNS[1]);
    zf.level = 2;
    expect(getSellValue(sHero, sHero.cells[6][3])).toBe(HERO_FUSED_SELL_BUNS[2]);
    zf.level = 3;
    expect(getSellValue(sHero, sHero.cells[6][2])).toBe(HERO_FUSED_SELL_BUNS[3]);
    expect(sellCell(sHero, 6, 2)).toEqual({ ok: true, refunded: 20 });
    expect(sHero.cells[6][2].occupant).toBeNull();
    expect(sHero.cells[6][3].occupant).toBeNull();
    expect(sHero.heroes.size).toBe(0);
    expect(sHero.spiritSnakes.length).toBe(0);

    // 空格或敌方半场格子拒绝出售
    expect(sellCell(sHero, 6, 2)).toEqual({ ok: false, refunded: 0 });
    placeSoldier(sHero, 3, 2, '刀', 1);
    expect(sellCell(sHero, 2, 3, 'bottom')).toEqual({ ok: false, refunded: 0 });
  });

  it('enforces 0/s passive Baozi gain during combat with 0 kills and matches calibrated wave HP curve + Stage 1 0.85x scale', () => {
    // 6 秒战斗 0 击杀 = 0 被动包子
    const state = createGameState(MAP_HULAOGUAN);
    state.phase = 'battle';
    state.wave = 1;
    state.waveTimer = 99;
    state.sides.bottom.buns = 11;
    state.enemies.push(makeEnemy(state, { hp: 500, maxHp: 500, speed: 0, pathDist: 2 }));
    for (let i = 0; i < 120; i++) stepGame(state, 0.05, MAP_HULAOGUAN);
    expect(state.sides.bottom.buns).toBe(11);

    // 波次血量曲线对齐 BV1fuTu6kEeB（W1~8, W2~12, W6~50, W7~74-80, W8 后 ×1.30 放缓）
    expect(waveMinionHp(1)).toBe(8);
    expect(waveMinionHp(2)).toBe(12);
    expect(waveMinionHp(6)).toBeGreaterThanOrEqual(48);
    expect(waveMinionHp(6)).toBeLessThanOrEqual(55);
    expect(waveMinionHp(7)).toBeGreaterThanOrEqual(72);
    expect(waveMinionHp(7)).toBeLessThanOrEqual(82);
    expect(waveMinionHp(15)).toBeGreaterThan(500);
    expect(waveMinionHp(15)).toBeLessThan(900);
    expect(waveEnemyCount(6)).toBe(20);
    expect(waveEnemyCount(7)).toBe(22);

    // Stage 1 minionHpScale=0.85 vs Stage 2 minionHpScale=1.0
    const s1 = createGameState(MAP_HULAOGUAN, { stageConfig: stageToMatchConfig(getStageDef(1)) });
    const s2 = createGameState(MAP_HULAOGUAN, { stageConfig: stageToMatchConfig(getStageDef(2)) });
    s1.phase = 'battle';
    s2.phase = 'battle';
    s1.wave = 5;
    s2.wave = 5;
    s1.waveTimer = 0.01;
    s2.waveTimer = 0.01;
    stepGame(s1, 0.05, MAP_HULAOGUAN);
    stepGame(s2, 0.05, MAP_HULAOGUAN);
    expect(s1.spawnQueue[0].hp).toBe(Math.round(waveMinionHp(6) * 0.85));
    expect(s2.spawnQueue[0].hp).toBe(waveMinionHp(6));
  });

  it('aligns Hero XP rate (0.1/0.1), full-range 范围 basic AoE, Huang Zhong 20-target Ult, Guan Yu execute, Ma Chao shred, and Huang Zu range 3.5 scaling', () => {
    expect(HERO_ATTACK_XP).toBe(0.1);
    expect(HERO_KILL_XP).toBe(0.1);

    // 1. 关平「范围」普攻命中自身完整 range (2.4) 半径内所有敌人（即便两敌间距 > 2.4）
    const state = createGameState(MAP_HULAOGUAN);
    state.phase = 'battle';
    state.wave = 1;
    state.waveTimer = 99;
    // 关平放 (1,7)，中心 (2.0, 7.5)，range = 2.4
    // eLeft at pathDist=1 -> (0.5, 6.5) 距中心 1.80 <= 2.4
    // eRight at pathDist=5.5 -> (2.5, 8.5) 距中心 1.12 <= 2.4；两敌间距 = hypot(2.0, 2.0) = 2.83 > 1.2!
    const gp = spawnFusedHero(state, 'bottom', 1, 7, '关', '平');
    gp.skillCharge = 0;
    gp.atkTimer = 0;
    const eLeft = makeEnemy(state, { hp: 100, maxHp: 100, speed: 0, pathDist: 1 });
    const eRight = makeEnemy(state, { hp: 100, maxHp: 100, speed: 0, pathDist: 5.5 });
    state.enemies.push(eLeft, eRight);
    stepGame(state, 0.05, MAP_HULAOGUAN);
    expect(eLeft.hp).toBeLessThan(100);
    expect(eRight.hp).toBeLessThan(100);
    expect(gp.xp).toBeCloseTo(0.1, 5);

    // 2. 黄忠大招「万箭齐发」可覆盖最多 20 名敌人
    const hzState = createGameState(MAP_HULAOGUAN);
    hzState.phase = 'battle';
    hzState.wave = 1;
    hzState.waveTimer = 99;
    const hz = spawnFusedHero(hzState, 'bottom', 2, 6, '黄', '忠');
    hz.atkTimer = 99;
    hz.skillCharge = 1;
    for (let i = 0; i < 22; i++) {
      hzState.enemies.push(makeEnemy(hzState, { hp: 500, maxHp: 500, speed: 0, pathDist: 1 + i * 0.4 }));
    }
    stepGame(hzState, 0.05, MAP_HULAOGUAN);
    const hitCount = hzState.enemies.filter((e) => e.hp < 500).length;
    expect(hitCount).toBe(20);

    // 3. 关羽大招对 <25% HP 目标触发 +40% 斩杀增伤
    const gyState = createGameState(MAP_HULAOGUAN);
    gyState.phase = 'battle';
    gyState.wave = 1;
    gyState.waveTimer = 99;
    const gy = spawnFusedHero(gyState, 'bottom', 1, 7, '关', '羽');
    gy.atkTimer = 99;
    gy.skillCharge = 1;
    const fullEnemy = makeEnemy(gyState, { hp: 1000, maxHp: 1000, speed: 0, pathDist: 2.5 });
    const lowEnemy = makeEnemy(gyState, { hp: 200, maxHp: 1000, speed: 0, pathDist: 2.6 });
    gyState.enemies.push(fullEnemy, lowEnemy);
    stepGame(gyState, 0.05, MAP_HULAOGUAN);
    const fullDmg = 1000 - fullEnemy.hp;
    const lowDmg = 200 - lowEnemy.hp;
    expect(lowDmg).toBeCloseTo(fullDmg * 1.4, 4);

    // 4. 黄祖射程 3.5 + 远距增伤最高 +20%
    const hzuRecipe = resolveHeroPair('黄', '祖')!;
    expect(hzuRecipe.range).toBe(3.5);
    const hzuState = createGameState(MAP_HULAOGUAN);
    hzuState.phase = 'battle';
    hzuState.wave = 1;
    hzuState.waveTimer = 99;
    const hzu = spawnFusedHero(hzuState, 'bottom', 2, 6, '黄', '祖');
    hzu.skillCharge = 0;
    hzu.atkTimer = 0;
    // (3, 6.5) 到 pathDist=10 ((5.5, 8.5) 距离 ~3.20)
    hzuState.enemies.push(makeEnemy(hzuState, { hp: 200, maxHp: 200, speed: 0, pathDist: 10 }));
    stepGame(hzuState, 0.05, MAP_HULAOGUAN);
    const hzuArrow = hzuState.projectiles.find((p) => p.sourceHeroId === hzu.id)!;
    expect(hzuArrow.damage).toBeGreaterThan(heroDamage(hzuRecipe.baseDamage, 1) * 1.15);
  });

  it('applies new relics 升职 (promotion), 御敌千里 (far_sight), and 齐头并进 (full_throttle)', () => {
    // 1. 升职：22% 概率征兵直接出 Lv.2 兵种
    const promoState = createGameState(MAP_HULAOGUAN, { playerRelics: ['promotion'] });
    promoState.sides.bottom.buns = 5000;
    let lv2Count = 0;
    const rng = makeRng(777);
    for (let i = 0; i < 60; i++) {
      const batch = recruit(promoState, 'bottom', rng);
      lv2Count += batch.filter((b) => b.type === 'soldier' && b.level === 2).length;
    }
    expect(lv2Count).toBeGreaterThan(10);

    // 2. 御敌千里：远程单位（弓/黄忠/黄祖）射程 +50%（弓 3.5 -> 5.25）
    const fsState = createGameState(MAP_HULAOGUAN, { playerRelics: ['far_sight'] });
    fsState.phase = 'battle';
    fsState.wave = 1;
    fsState.waveTimer = 99;
    placeSoldier(fsState, 2, 6, '弓', 1); // center (2.5, 6.5)
    // pathDist=14 -> (7.5, 6.5)，距离 = 5.0 > 3.5 且 <= 5.25！
    fsState.enemies.push(makeEnemy(fsState, { hp: 200, maxHp: 200, speed: 0, pathDist: 14 }));
    stepGame(fsState, 0.05, MAP_HULAOGUAN);
    expect(fsState.projectiles.length).toBe(1);

    // 3. 齐头并进：我方全军攻速 +50%，己方侧敌兵移速 +30%
    const ftState = createGameState(MAP_HULAOGUAN, { playerRelics: ['full_throttle'] });
    ftState.phase = 'battle';
    ftState.wave = 1;
    ftState.waveTimer = 99;
    placeSoldier(ftState, 2, 6, '弓', 1);
    const ftBow = ftState.cells[6][2].occupant as SoldierItem;
    ftBow.atkTimer = 2.0;
    const eBot = makeEnemy(ftState, { side: 'bottom', hp: 200, maxHp: 200, speed: 1.0, pathDist: 2 });
    const eTop = makeEnemy(ftState, { side: 'top', hp: 200, maxHp: 200, speed: 1.0, pathDist: 2 });
    ftState.enemies.push(eBot, eTop);
    stepGame(ftState, 0.05, MAP_HULAOGUAN);
    expect(ftBow.atkTimer).toBeCloseTo(2.0 - 0.05 * 1.5, 5);
    expect(eBot.pathDist).toBeCloseTo(2 + 1.0 * 1.3 * 0.05, 5);
    expect(eTop.pathDist).toBeCloseTo(2 + 1.0 * 0.05, 5);
  });

  it('aligns Boss rosters per stage/map and triggers Zhang Jiao mystic_haste +28% minion speed buff for 3.5s', () => {
    // 1. 虎牢关 Stage 2 第 5 波刷新华雄（区别于 Stage 1 黄巾张宝）
    const s2 = createGameState(MAP_HULAOGUAN, { stageConfig: stageToMatchConfig(getStageDef(2)) });
    s2.phase = 'battle';
    s2.wave = 4;
    s2.waveTimer = 0.01;
    stepGame(s2, 0.05, MAP_HULAOGUAN);
    const s2Boss = s2.spawnQueue.find((e) => e.isBoss);
    expect(s2Boss?.char).toBe('华雄');

    // 赤壁第 5 波刷新张角
    const cb = createGameState(MAP_CHIBI, { stageConfig: stageToMatchConfig(getStageDef(5)) });
    cb.phase = 'battle';
    cb.wave = 4;
    cb.waveTimer = 0.01;
    stepGame(cb, 0.05, MAP_CHIBI);
    const cbBoss = cb.spawnQueue.find((e) => e.isBoss);
    expect(cbBoss?.char).toBe('张角');

    // 2. 张角施放妖术时既回血，又令同场小兵移速 +28% 持续 3.5s 并发出 mystic_haste VFX
    const zjState = createGameState(MAP_HULAOGUAN);
    zjState.phase = 'battle';
    zjState.wave = 15;
    zjState.waveTimer = 99;
    const zjBoss = makeEnemy(zjState, {
      side: 'bottom',
      hp: 400,
      maxHp: 500,
      speed: 1.0,
      pathDist: 2,
      isBoss: true,
      char: '张角',
      bossTrait: 'mystic',
      traitTimer: 0.01,
    });
    const allyMinion = makeEnemy(zjState, {
      side: 'bottom',
      hp: 100,
      maxHp: 100,
      speed: 1.0,
      pathDist: 3,
      isBoss: false,
    });
    const topMinion = makeEnemy(zjState, {
      side: 'top',
      hp: 100,
      maxHp: 100,
      speed: 1.0,
      pathDist: 3,
      isBoss: false,
    });
    zjState.enemies.push(zjBoss, allyMinion, topMinion);
    stepGame(zjState, 0.05, MAP_HULAOGUAN);
    expect(zjBoss.hp).toBeCloseTo(430, 5);
    expect(allyMinion.minionHasteTimer).toBeCloseTo(3.45, 5);
    expect(topMinion.minionHasteTimer ?? 0).toBe(0);
    expect(zjState.effects.some((fx) => fx.kind === 'mystic_haste')).toBe(true);
    // 同场小兵以 1.28× 速度推进
    expect(allyMinion.pathDist).toBeCloseTo(3 + 1.0 * 1.28 * 0.05, 5);
    const prevDist = allyMinion.pathDist;
    stepGame(zjState, 0.05, MAP_HULAOGUAN);
    expect(allyMinion.pathDist).toBeCloseTo(prevDist + 1.0 * 1.28 * 0.05, 5);
  });
});
