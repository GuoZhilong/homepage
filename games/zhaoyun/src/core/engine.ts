import {
  getWeaponAtk,
  getWeaponById,
  migrateLegacyWeaponId,
  type WeaponDef,
} from '../meta/weapons';
import { waveBossHp, waveEnemyCount, waveMinionHp } from './balance';
import {
  ADOU_RUN_SPEED,
  AI_THINK_INTERVAL_SEC,
  BENCH_SIZE,
  BOARD_COLS,
  BOARD_ROWS,
  BOSS_KILL_BUNS,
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
  HERO_SKILL_PASSIVE_CHARGE_PER_SEC,
  INITIAL_BUNS,
  INITIAL_HEARTS,
  INK_SLOW_DURATION_SEC,
  INK_SLOW_MULT,
  LUOYANG_SHOVEL_INTERVAL_SEC,
  MAX_HERO_LEVEL,
  MAX_PEASANT_LEVEL,
  MAX_SOLDIER_LEVEL,
  MINION_KILL_BUNS,
  RECRUIT_ANIM_DURATION_SEC,
  RECRUIT_BASE_COST,
  RECRUIT_BATCH_SIZE,
  RECRUIT_COST_STEP,
  RECRUIT_WEIGHTS,
  SHOVEL_DIG_DURATION_SEC,
  SOLDIER_SELL_BUNS,
  TACTICAL_COOLDOWNS,
  TACTICAL_INITIAL_CD,
  TALISMAN_CHARGE_KILLS,
  TRAP_BOSS_STUN_SEC,
  TRAP_CHARGES,
  TRAP_LIFE_SEC,
  TRAP_STUN_SEC,
  WAVE_CLEAR_DELAY_SEC,
  WAVE_CLEAR_TOOL_CHARGE,
  WAVE_DURATION_SEC,
} from './constants';
import { buildBoardCells, getPath, getPathLength, MAP_HULAOGUAN, samplePath, type MapDef } from './maps';
import type {
  BenchItem,
  BoardCell,
  BossTrait,
  BrushOption,
  DragLocation,
  DragPreview,
  Enemy,
  EquippedWeaponSpec,
  GameSpeed,
  GameState,
  GridPos,
  HeroCharItem,
  HeroRarity,
  HeroUnit,
  MatchFeatureFlags,
  PeasantItem,
  SfxEvent,
  ShovelItem,
  Side,
  SideState,
  SoldierItem,
  SoldierKind,
  SpawnEntry,
  StageMatchConfig,
  TacticalId,
} from './types';
import {
  HERO_CHAR_POOL,
  HERO_RECIPES,
  heroAspd,
  heroCooldown,
  heroDamage,
  heroNextXp,
  peasantInterval,
  resolveHeroPair,
  SOLDIER_KINDS,
  SOLDIER_STATS,
  soldierAspd,
  soldierCooldown,
  soldierDamage,
} from './units';

export type RngFn = () => number;

interface BossDef {
  name: string;
  hpMult: number;
  speedMult: number;
  damage: number;
  trait: BossTrait;
}

const BOSS_DEFS: readonly BossDef[] = [
  { name: '张宝', hpMult: 1.0, speedMult: 1.0, damage: 2, trait: 'mystic' },
  { name: '张梁', hpMult: 1.08, speedMult: 0.96, damage: 2, trait: 'tanky' },
  { name: '张角', hpMult: 1.06, speedMult: 1.02, damage: 2, trait: 'mystic' },
  { name: '董卓', hpMult: 1.28, speedMult: 0.82, damage: 3, trait: 'tanky' },
  { name: '华雄', hpMult: 0.96, speedMult: 1.28, damage: 2, trait: 'brisk' },
  { name: '吕布', hpMult: 1.32, speedMult: 1.15, damage: 3, trait: 'warlord' },
];

const BOSS_DEFS_MAP = new Map<string, BossDef>(BOSS_DEFS.map((b) => [b.name, b]));

function getBossRoster(mapId: string, stageNumber: number): readonly string[] {
  if (mapId === 'hulaoguan') {
    if (stageNumber <= 1) {
      return ['张宝', '张梁', '张角', '华雄', '董卓', '吕布'];
    }
    return ['华雄', '董卓', '吕布', '张宝', '张梁', '张角'];
  }
  if (mapId === 'changbanpo') {
    return ['华雄', '董卓', '吕布', '张梁', '张宝', '张角'];
  }
  if (mapId === 'chibi') {
    return ['张角', '董卓', '吕布', '张宝', '华雄', '张梁'];
  }
  return ['张宝', '张梁', '张角', '华雄', '董卓', '吕布'];
}

const BOSS_TRAIT_CD: Record<BossTrait, number> = {
  mystic: 4.5,
  tanky: 0,
  brisk: 3.8,
  warlord: 4.2,
};

const TACTICAL_IDS: readonly TacticalId[] = ['drill', 'goldShovel', 'trap', 'inkSpill', 'haste'];

const MAX_SFX_QUEUE = 96;

/** 敌军刷出时的初始路径距离（避免重叠在木栅门格 (0,5)/(7,4) 之上） */
export const ENEMY_SPAWN_DIST = 0.65;

function createSideState(side: Side): SideState {
  return {
    side,
    hearts: INITIAL_HEARTS,
    maxHearts: INITIAL_HEARTS,
    buns: INITIAL_BUNS,
    recruitCount: 0,
    recruitAnimTimer: 0,
    bench: Array.from({ length: BENCH_SIZE }, () => null),
    adouDist: 1,
    adouArrived: false,
    spawnGateOpen: 0,
    brushCharge: 0,
    talismanCharge: 0,
    tacticals: { ...TACTICAL_INITIAL_CD },
    hasteTimer: 0,
    hasteMult: 1,
    intimidateTimer: 0,
    inkSlowTimer: 0,
    dangerPulse: 0,
    goalHitFlash: 0,
    speechBubble: { text: '护驾！护驾！', timer: 3.2 },
    aiTimer: AI_THINK_INTERVAL_SEC * 0.5,
    activeRelics: [],
    heroWeapons: {},
    xumingBonusUsed: false,
    meteorWaveFired: 0,
    luoyangShovelTimer: 0,
    gudingBunCd: 0,
    weaponKillStacks: {},
  };
}

export interface CreateGameOptions {
  playerRelics?: readonly string[];
  heroWeapons?: Record<string, EquippedWeaponSpec>;
  enabledFeatures?: Partial<MatchFeatureFlags>;
  stageConfig?: Partial<StageMatchConfig>;
}

export const ALL_MATCH_FEATURES: Readonly<MatchFeatureFlags> = {
  talisman: true,
  brush: true,
  peasant: true,
  tacticals: ['drill', 'haste', 'goldShovel', 'trap', 'inkSpill'],
};

export function isTacticalEnabled(state: GameState, id: TacticalId): boolean {
  return state.features.tacticals.includes(id);
}

function hasSideRelic(s: SideState, relicId: string): boolean {
  return s.activeRelics.includes(relicId);
}

function sideDamageMult(state: GameState, side: Side): number {
  return side === 'bottom' && hasSideRelic(state.sides.bottom, 'imperial_jade') ? 1.15 : 1;
}

function getHeroEquippedWeapon(
  state: GameState,
  side: Side,
  heroName: string,
): { def: WeaponDef; spec: EquippedWeaponSpec; bonusAtk: number } | null {
  const spec = state.sides[side].heroWeapons[heroName];
  if (!spec || spec.level < 1) return null;
  const def = getWeaponById(spec.weaponId);
  if (!def) return null;
  return { def, spec, bonusAtk: getWeaponAtk(def, spec.level, heroName) };
}

export function createGameState(
  map: MapDef = MAP_HULAOGUAN,
  options?: CreateGameOptions,
): GameState {
  const features: MatchFeatureFlags = {
    talisman: options?.enabledFeatures?.talisman ?? true,
    brush: options?.enabledFeatures?.brush ?? true,
    peasant: options?.enabledFeatures?.peasant ?? true,
    tacticals: options?.enabledFeatures?.tacticals
      ? Array.from(new Set(options.enabledFeatures.tacticals))
      : [...TACTICAL_IDS],
  };

  const stageNumber =
    typeof options?.stageConfig?.stageNumber === 'number' &&
    Number.isFinite(options.stageConfig.stageNumber) &&
    options.stageConfig.stageNumber >= 1
      ? Math.floor(options.stageConfig.stageNumber)
      : 1;
  const rivalName =
    typeof options?.stageConfig?.rivalName === 'string' &&
    options.stageConfig.rivalName.trim().length > 0
      ? options.stageConfig.rivalName.trim()
      : '敌方守将';
  const aiThinkInterval =
    typeof options?.stageConfig?.aiThinkInterval === 'number' &&
    Number.isFinite(options.stageConfig.aiThinkInterval) &&
    options.stageConfig.aiThinkInterval > 0
      ? options.stageConfig.aiThinkInterval
      : AI_THINK_INTERVAL_SEC;
  const minionHpScale =
    typeof options?.stageConfig?.minionHpScale === 'number' &&
    Number.isFinite(options.stageConfig.minionHpScale) &&
    options.stageConfig.minionHpScale > 0
      ? options.stageConfig.minionHpScale
      : 1.0;

  const state: GameState = {
    mapId: map.id,
    mapName: map.name,
    features,
    stageNumber,
    rivalName,
    aiThinkInterval,
    minionHpScale,
    phase: 'opening',
    time: 0,
    wave: 0,
    waveTimer: 0.7,
    waveTotalCount: 0,
    spawnQueue: [],
    spawnElapsed: 0,
    paused: false,
    speedMult: 1,
    winner: null,
    nextId: 1,
    cells: buildBoardCells(map),
    heroes: new Map(),
    spiritSnakes: [],
    enemies: [],
    traps: [],
    projectiles: [],
    effects: [],
    texts: [],
    sfxEvents: [],
    sides: {
      top: createSideState('top'),
      bottom: createSideState('bottom'),
    },
    toast: null,
    banner: null,
    opponentNotice: null,
    stats: {
      kills: { top: 0, bottom: 0 },
      heroesFused: { top: 0, bottom: 0 },
      bossesSlain: { top: 0, bottom: 0 },
      fusedHeroNames: [],
      encounteredBossNames: [],
    },
    screenShake: 0,
  };

  const bottomRelics = options?.playerRelics ? Array.from(new Set(options.playerRelics)) : [];
  if (bottomRelics.length > 0) {
    const bot = state.sides.bottom;
    bot.activeRelics = bottomRelics;
    if (hasSideRelic(bot, 'luoyang_shovel')) {
      bot.bench[0] = makeShovel(state);
      bot.luoyangShovelTimer = LUOYANG_SHOVEL_INTERVAL_SEC;
    }
    if (hasSideRelic(bot, 'big_bun')) {
      bot.buns += 15;
    }
    if (hasSideRelic(bot, 'xuming_dan')) {
      bot.maxHearts = INITIAL_HEARTS + 3;
      bot.hearts = INITIAL_HEARTS + 3;
    }
  }

  if (options?.heroWeapons) {
    const cleanWeapons: Record<string, EquippedWeaponSpec> = {};
    for (const [heroName, spec] of Object.entries(options.heroWeapons)) {
      if (!spec || spec.level < 1) continue;
      const migratedId = migrateLegacyWeaponId(spec.weaponId);
      if (getWeaponById(migratedId)) {
        cleanWeapons[heroName] = { weaponId: migratedId, level: Math.floor(spec.level) };
      }
    }
    state.sides.bottom.heroWeapons = cleanWeapons;
  }

  if (options?.stageConfig) {
    const top = state.sides.top;
    if (
      typeof options.stageConfig.aiHearts === 'number' &&
      Number.isFinite(options.stageConfig.aiHearts) &&
      options.stageConfig.aiHearts >= 1
    ) {
      const h = Math.floor(options.stageConfig.aiHearts);
      top.hearts = h;
      top.maxHearts = h;
    }
    if (
      typeof options.stageConfig.aiStartBuns === 'number' &&
      Number.isFinite(options.stageConfig.aiStartBuns) &&
      options.stageConfig.aiStartBuns >= 0
    ) {
      top.buns = Math.floor(options.stageConfig.aiStartBuns);
    }
    top.aiTimer = aiThinkInterval * 0.5;
  }

  return state;
}

export function allocId(state: GameState): number {
  return state.nextId++;
}

export function emitSfx(state: GameState, event: SfxEvent): void {
  if (state.sfxEvents.length >= MAX_SFX_QUEUE) {
    state.sfxEvents.shift();
  }
  state.sfxEvents.push(event);
}

/** 供主循环每帧或交互后消费并清空音效事件队列 */
export function drainSfxEvents(state: GameState): SfxEvent[] {
  if (state.sfxEvents.length === 0) return [];
  return state.sfxEvents.splice(0, state.sfxEvents.length);
}

export function setSpeedMult(state: GameState, mult: GameSpeed): void {
  state.speedMult = mult;
}

export function toggleSpeedMult(state: GameState): GameSpeed {
  state.speedMult = state.speedMult === 1 ? 2 : 1;
  return state.speedMult;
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
    hasTarget: false,
  };
}

function makeHeroChar(
  state: GameState,
  char: string,
  level = 1,
  savedXp?: number,
): HeroCharItem {
  return {
    id: allocId(state),
    type: 'heroChar',
    char,
    level,
    ...(savedXp && savedXp > 0 ? { savedXp } : {}),
  };
}

function makeShovel(state: GameState): ShovelItem {
  return { id: allocId(state), type: 'shovel' };
}

function makePeasant(state: GameState, level = 1): PeasantItem {
  return {
    id: allocId(state),
    type: 'peasant',
    level,
    prodTimer: peasantInterval(level),
    harvestPop: 0,
  };
}

function collectHeroBoardSets(state: GameState, side: Side, ignorePos?: GridPos) {
  const fusedNames = new Set<string>();
  for (const h of state.heroes.values()) {
    if (h.side === side) fusedNames.add(h.name);
  }
  const boardSleepingChars = new Set<string>();
  for (let r = 0; r < BOARD_ROWS; r++) {
    for (let c = 0; c < BOARD_COLS; c++) {
      if (ignorePos && ignorePos.c === c && ignorePos.r === r) continue;
      const cell = state.cells[r][c];
      if (cell.owner === side && cell.kind === 'unlocked' && cell.occupant?.type === 'heroChar') {
        boardSleepingChars.add(cell.occupant.char);
      }
    }
  }
  return { fusedNames, boardSleepingChars };
}

function hasUnfusedRecipeForChar(char: string, fusedNames: Set<string>): boolean {
  return HERO_RECIPES.some((r) => (r.left === char || r.right === char) && !fusedNames.has(r.name));
}

/** 返回该阵营当前允许在征兵中出现的武将单字（批内去重、排除棋盘已有休眠字、排除所有配方已合体的废字） */
export function getEligibleHeroChars(
  state: GameState,
  side: Side,
  excludeChars?: Set<string>,
): { char: string; weight: number }[] {
  const { fusedNames, boardSleepingChars } = collectHeroBoardSets(state, side);
  return HERO_CHAR_POOL.filter(
    (entry) =>
      !excludeChars?.has(entry.char) &&
      !boardSleepingChars.has(entry.char) &&
      hasUnfusedRecipeForChar(entry.char, fusedNames),
  );
}

function pickWeightedHeroChar(
  pool: readonly { char: string; weight: number }[],
  rng: RngFn,
): string {
  const total = pool.reduce((s, e) => s + e.weight, 0);
  let roll = rng() * total;
  for (const e of pool) {
    roll -= e.weight;
    if (roll <= 0) return e.char;
  }
  return pool[pool.length - 1].char;
}

/**
 * 原版征兵规则：
 * - 花费当前包子数（10, 12, 14, 16... 每次 +2）
 * - 无论下方「营」是否为空，都会直接清空并刷新整排征兵栏，生成一批新单位（5 个）
 * - 留在「营」里的金字/兵种/铲子会被直接刷掉，想留必须先拖到上方棋盘
 * - 单次征兵批内不出现重复武将单字，且不刷出棋盘已有休眠单字或所有配方已合体的单字
 */
export function recruit(state: GameState, side: Side, rng: RngFn = Math.random): BenchItem[] {
  if (state.paused || state.winner) return [];
  const s = state.sides[side];
  const cost = getRecruitCost(s);
  if (s.buns < cost) {
    emitSfx(state, { kind: 'recruitFail', side });
    if (side === 'bottom') setToast(state, `包子不足（需 ${cost}）`);
    return [];
  }

  s.buns -= cost;
  s.recruitCount += 1;
  s.recruitAnimTimer = RECRUIT_ANIM_DURATION_SEC;
  s.bench.fill(null);

  const lockedCount = countLockedCells(state, side);
  let shovelsRolled = 0;
  const rolledHeroChars = new Set<string>();
  const created: BenchItem[] = [];
  const count = Math.min(RECRUIT_BATCH_SIZE, BENCH_SIZE);

  for (let i = 0; i < count; i++) {
    const needShovel = shovelsRolled < lockedCount;
    const eligibleHeroChars = getEligibleHeroChars(state, side, rolledHeroChars);
    const wSoldier = RECRUIT_WEIGHTS.soldier;
    const bannerMult = side === 'bottom' && hasSideRelic(s, 'hero_banner') ? 1.35 : 1;
    const wHero = eligibleHeroChars.length > 0 ? RECRUIT_WEIGHTS.heroChar * bannerMult : 0;
    const wShovel = needShovel ? RECRUIT_WEIGHTS.shovel : 0;
    const wPeasant = state.features.peasant ? RECRUIT_WEIGHTS.peasant : 0;
    const roll = rng() * (wSoldier + wHero + wShovel + wPeasant);

    let item: BenchItem;
    if (roll < wSoldier) {
      const kind = SOLDIER_KINDS[Math.floor(rng() * SOLDIER_KINDS.length) % SOLDIER_KINDS.length];
      const promoLv =
        side === 'bottom' && hasSideRelic(s, 'promotion') && rng() < 0.22 ? 2 : 1;
      item = makeSoldier(state, kind, promoLv);
    } else if (roll < wSoldier + wHero) {
      const ch = pickWeightedHeroChar(eligibleHeroChars, rng);
      rolledHeroChars.add(ch);
      item = makeHeroChar(state, ch, 1);
    } else if (roll < wSoldier + wHero + wShovel) {
      item = makeShovel(state);
      shovelsRolled++;
    } else {
      item = makePeasant(state, 1);
    }

    s.bench[i] = item;
    created.push(item);
  }

  emitSfx(state, { kind: 'recruit', side });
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
    };
  }
  return cell.occupant;
}

function rarityRank(r: HeroRarity): number {
  return r === 'gold' ? 2 : 1;
}

function checkFusePreview(
  state: GameState,
  side: Side,
  c: number,
  r: number,
  char: string,
  overridePos?: { c: number; r: number; char: string | null },
): { rarity: HeroRarity; name: string } | undefined {
  let best: { rarity: HeroRarity; name: string } | undefined;

  const getCharAt = (tc: number, tr: number): string | null => {
    if (overridePos && overridePos.c === tc && overridePos.r === tr) {
      return overridePos.char;
    }
    const cell = getCell(state, tc, tr);
    if (!cell || cell.owner !== side || cell.kind !== 'unlocked') return null;
    if (cell.occupant?.type === 'heroChar') return cell.occupant.char;
    return null;
  };

  const check = (leftChar: string, rightChar: string) => {
    const res = resolveHeroPair(leftChar, rightChar);
    if (!res) return;
    if (!best || rarityRank(res.rarity) > rarityRank(best.rarity)) {
      best = { rarity: res.rarity, name: res.name };
    }
  };

  const leftC = getCharAt(c - 1, r);
  if (leftC) check(leftC, char);
  const rightC = getCharAt(c + 1, r);
  if (rightC) check(char, rightC);
  return best;
}

function canMergeItems(a: BenchItem, b: BenchItem): boolean {
  if (a.type === 'soldier' && b.type === 'soldier') {
    return a.kind === b.kind && a.level === b.level && a.level < MAX_SOLDIER_LEVEL;
  }
  if (a.type === 'heroChar' && b.type === 'heroChar') {
    return a.char === b.char && a.level === b.level && a.level < MAX_HERO_LEVEL;
  }
  if (a.type === 'peasant' && b.type === 'peasant') {
    return a.level === b.level && a.level < MAX_PEASANT_LEVEL;
  }
  return false;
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

  if (!cell.occupant) {
    const overridePos = from.zone === 'board' ? { c: from.c, r: from.r, char: null } : undefined;
    const fuse =
      src.type === 'heroChar'
        ? checkFusePreview(state, side, to.c, to.r, src.char, overridePos)
        : undefined;
    return { valid: true, action: 'move', fuseRarity: fuse?.rarity, fuseName: fuse?.name };
  }

  if (cell.occupant.type === 'heroRef') {
    const h = state.heroes.get(cell.occupant.heroId);
    if (!h) return { valid: false, action: 'invalid' };
    const isLeft = cell.occupant.half === 'left';
    const targetChar = isLeft ? h.leftChar : h.rightChar;
    const targetLv = isLeft ? h.leftLevel : h.rightLevel;
    if (
      src.type === 'heroChar' &&
      src.char === targetChar &&
      src.level === targetLv &&
      h.level < MAX_HERO_LEVEL
    ) {
      return { valid: true, action: 'merge' };
    }
    return { valid: true, action: 'swap' };
  }

  if (canMergeItems(src, cell.occupant)) {
    return { valid: true, action: 'merge' };
  }

  // 交换两个棋盘单字时，预测是否能合成合法名将（例如「云」「赵」互换 → 「赵云」）
  let fuse: { rarity: HeroRarity; name: string } | undefined;
  if (src.type === 'heroChar') {
    const swappedChar = cell.occupant.type === 'heroChar' ? cell.occupant.char : null;
    const overridePos =
      from.zone === 'board' ? { c: from.c, r: from.r, char: swappedChar } : undefined;
    fuse = checkFusePreview(state, side, to.c, to.r, src.char, overridePos);
  }
  return { valid: true, action: 'swap', fuseRarity: fuse?.rarity, fuseName: fuse?.name };
}

/** 查询棋盘单格上单位的遣散/出售返还包子数 */
export function getSellValue(state: GameState, cell: BoardCell | null): number {
  if (!cell || !cell.occupant) return 0;
  const occ = cell.occupant;
  if (occ.type === 'soldier' || occ.type === 'peasant') {
    const lv = Math.max(1, Math.min(SOLDIER_SELL_BUNS.length - 1, Math.floor(occ.level)));
    return SOLDIER_SELL_BUNS[lv] ?? 0;
  }
  if (occ.type === 'heroChar') {
    return HERO_CHAR_SELL_BUNS;
  }
  const h = state.heroes.get(occ.heroId);
  if (!h) return 0;
  const lv = Math.max(1, Math.min(HERO_FUSED_SELL_BUNS.length - 1, Math.floor(h.level)));
  return HERO_FUSED_SELL_BUNS[lv] ?? 0;
}

/** 遣散/出售己方半场棋盘格 (r, c) 上的兵种/农/单字/合体武将，腾出格子并返还包子 */
export function sellCell(
  state: GameState,
  r: number,
  c: number,
  side: Side = 'bottom',
): { ok: boolean; refunded: number } {
  if (state.paused || state.winner) return { ok: false, refunded: 0 };
  const cell = getCell(state, c, r);
  if (!cell || cell.owner !== side || cell.kind !== 'unlocked' || !cell.occupant) {
    return { ok: false, refunded: 0 };
  }
  const refunded = getSellValue(state, cell);
  if (refunded <= 0) return { ok: false, refunded: 0 };

  let fxX = c + 0.5;
  let fxY = r + 0.5;
  if (cell.occupant.type === 'heroRef') {
    const h = state.heroes.get(cell.occupant.heroId);
    if (h) {
      fxX = h.c + 1;
      fxY = h.r + 0.5;
      const leftCell = getCell(state, h.c, h.r);
      const rightCell = getCell(state, h.c + 1, h.r);
      if (leftCell) leftCell.occupant = null;
      if (rightCell) rightCell.occupant = null;
      state.heroes.delete(h.id);
      state.spiritSnakes = state.spiritSnakes.filter((sn) => sn.heroId !== h.id);
    } else {
      cell.occupant = null;
    }
  } else {
    cell.occupant = null;
  }

  state.sides[side].buns += refunded;
  state.effects.push({
    id: allocId(state),
    kind: 'sell_bun',
    x: fxX,
    y: fxY,
    radius: 0.95,
    color: '#f5b82e',
    life: 0.5,
    maxLife: 0.5,
  });
  state.texts.push({
    id: allocId(state),
    x: fxX,
    y: fxY - 0.25,
    vy: -0.8,
    text: `+${refunded}`,
    color: '#ffe066',
    scale: 1.08,
    isBun: true,
    life: 0.85,
    maxLife: 0.85,
  });
  emitSfx(state, { kind: 'bunHarvest', side });
  return { ok: true, refunded };
}

function syncSpiritSnakes(state: GameState): void {
  const validHeroIds = new Set<number>();
  for (const h of state.heroes.values()) {
    const wpn = getHeroEquippedWeapon(state, h.side, h.name);
    if (!wpn?.def.spawnsSpiritSnakes) continue;
    validHeroIds.add(h.id);
    const existing = state.spiritSnakes.filter((sn) => sn.heroId === h.id);
    const desired = Math.max(1, Math.min(MAX_HERO_LEVEL, h.level));
    const hx = h.c + 1;
    const hy = h.r + 0.5;
    if (existing.length < desired) {
      const inheritedEnrage = existing.reduce((m, sn) => Math.max(m, sn.enrageTimer), 0);
      for (let i = existing.length; i < desired; i++) {
        const ang = (i * 2.1 + 0.6) % (Math.PI * 2);
        state.spiritSnakes.push({
          id: allocId(state),
          heroId: h.id,
          side: h.side,
          x: hx + Math.cos(ang) * 0.58,
          y: hy + Math.sin(ang) * 0.45,
          atkTimer: 0.35 + i * 0.2,
          enraged: inheritedEnrage > 0,
          enrageTimer: inheritedEnrage,
          aimAngle: h.aimAngle,
          biteFlash: 0,
        });
      }
    } else if (existing.length > desired) {
      let toDrop = existing.length - desired;
      state.spiritSnakes = state.spiritSnakes.filter((sn) => {
        if (sn.heroId === h.id && toDrop > 0) {
          toDrop--;
          return false;
        }
        return true;
      });
    }
  }
  state.spiritSnakes = state.spiritSnakes.filter((sn) => validHeroIds.has(sn.heroId));
}

/** 拆散一个 2×1 武将，保留两半等级与已积累经验（移动/换位不掉已获得的经验进度） */
function splitHero(state: GameState, heroId: number): void {
  const h = state.heroes.get(heroId);
  if (!h) return;
  const leftCell = getCell(state, h.c, h.r);
  const rightCell = getCell(state, h.c + 1, h.r);
  if (leftCell && leftCell.occupant?.type === 'heroRef' && leftCell.occupant.heroId === heroId) {
    leftCell.occupant = makeHeroChar(state, h.leftChar, h.leftLevel, h.xp);
  }
  if (rightCell && rightCell.occupant?.type === 'heroRef' && rightCell.occupant.heroId === heroId) {
    rightCell.occupant = makeHeroChar(state, h.rightChar, h.rightLevel, h.xp);
  }
  state.heroes.delete(heroId);
  state.spiritSnakes = state.spiritSnakes.filter((sn) => sn.heroId !== heroId);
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
  if (!cell || item.type === 'shovel') return;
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
        if (!res) continue; // 错拼绝不合体，两字继续睡觉
        const nearPriority =
          priority && priority.r === r && (priority.c === c || priority.c === c + 1) ? 1 : 0;
        candidates.push({ c, r, rank: rarityRank(res.rarity), nearPriority });
      }
    }
  }

  candidates.sort((x, y) => y.rank - x.rank || y.nearPriority - x.nearPriority || x.c - y.c);

  for (const cand of candidates) {
    const a = state.cells[cand.r][cand.c];
    const b = state.cells[cand.r][cand.c + 1];
    if (a.occupant?.type !== 'heroChar' || b.occupant?.type !== 'heroChar') continue;
    const res = resolveHeroPair(a.occupant.char, b.occupant.char);
    if (!res) continue;

    const id = allocId(state);
    const lv = Math.min(MAX_HERO_LEVEL, Math.max(a.occupant.level, b.occupant.level));
    const nextXp = heroNextXp(lv);
    const savedXp = Math.max(a.occupant.savedXp ?? 0, b.occupant.savedXp ?? 0);
    const restoredXp = nextXp === null ? 0 : Math.max(0, Math.min(nextXp - 0.01, savedXp));
    const initialCharge = 0.45;
    const eqWpn = getHeroEquippedWeapon(state, side, res.name);
    const effectiveSkillCd = res.skillCd * (eqWpn?.def.skillCdMult ?? 1);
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
      level: lv,
      xp: restoredXp,
      name: res.name,
      rarity: res.rarity,
      skillId: res.skillId,
      atkTimer: 0,
      skillTimer: effectiveSkillCd * (1 - initialCharge),
      skillCd: effectiveSkillCd,
      attackCount: 0,
      skillCharge: initialCharge,
      morph: 0,
      aimAngle: side === 'bottom' ? -Math.PI / 2 : Math.PI / 2,
      skillFlash: res.rarity === 'gold' ? 1 : 0.7,
      killStacks: state.sides[side].weaponKillStacks[res.name] ?? 0,
    };
    state.heroes.set(id, hero);
    syncSpiritSnakes(state);
    state.stats.heroesFused[side] += 1;
    if (side === 'bottom' && !state.stats.fusedHeroNames.includes(hero.name)) {
      state.stats.fusedHeroNames.push(hero.name);
    }
    a.occupant = { type: 'heroRef', heroId: id, half: 'left' };
    b.occupant = { type: 'heroRef', heroId: id, half: 'right' };

    const fxColor = res.rarity === 'gold' ? '#f5b82e' : '#9c5be8';
    state.effects.push({
      id: allocId(state),
      kind: 'mergeBurst',
      x: cand.c + 1,
      y: cand.r + 0.5,
      radius: res.rarity === 'gold' ? 1.45 : 1.05,
      color: fxColor,
      life: 0.48,
      maxLife: 0.48,
      skillId: res.skillId,
    });
    state.texts.push({
      id: allocId(state),
      x: cand.c + 1,
      y: cand.r + 0.1,
      vy: -0.9,
      text: `${res.name}!`,
      color: res.rarity === 'gold' ? '#ffd24c' : '#d2a6ff',
      scale: res.rarity === 'gold' ? 1.25 : 1.08,
      life: 0.9,
      maxLife: 0.9,
    });

    emitSfx(state, {
      kind: 'heroFuse',
      side,
      rarity: res.rarity,
      skillId: res.skillId,
      level: lv,
    });

    if (side === 'bottom') {
      state.banner = {
        title: '合成武将',
        sub: `${res.name} · 攻击提升`,
        color: fxColor,
        timer: 1.5,
        maxTimer: 1.5,
        gx: cand.c + 1,
        gy: cand.r,
      };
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

  // 铲子开垦暗格：逻辑瞬时解锁 + 0.45s 视觉立铲挖掘动画
  if (check.action === 'unlock' && to.zone === 'board') {
    takeFromLocation(state, side, from);
    const cell = getCell(state, to.c, to.r)!;
    cell.kind = 'unlocked';
    cell.unlockPop = 1;
    cell.digTimer = SHOVEL_DIG_DURATION_SEC;
    cell.digDuration = SHOVEL_DIG_DURATION_SEC;
    state.effects.push({
      id: allocId(state),
      kind: 'shovelDig',
      x: to.c + 0.5,
      y: to.r + 0.5,
      radius: 0.9,
      color: '#9a8466',
      life: SHOVEL_DIG_DURATION_SEC,
      maxLife: SHOVEL_DIG_DURATION_SEC,
    });
    state.effects.push({
      id: allocId(state),
      kind: 'dust',
      x: to.c + 0.5,
      y: to.r + 0.5,
      radius: 0.85,
      color: '#d8c9b0',
      life: 0.42,
      maxLife: 0.42,
    });
    emitSfx(state, { kind: 'shovelDig', side });
    return true;
  }

  // 拖同字同级到已合体武将对应半边 → 就地升级（上限 3 级）
  if (check.action === 'merge' && to.zone === 'board') {
    const dstCell = getCell(state, to.c, to.r);
    if (dstCell?.occupant?.type === 'heroRef') {
      const h = state.heroes.get(dstCell.occupant.heroId);
      if (h && h.level < MAX_HERO_LEVEL) {
        const isLeft = dstCell.occupant.half === 'left';
        takeFromLocation(state, side, from);
        if (isLeft) h.leftLevel = Math.min(MAX_HERO_LEVEL, h.leftLevel + 1);
        else h.rightLevel = Math.min(MAX_HERO_LEVEL, h.rightLevel + 1);
        h.level = Math.min(MAX_HERO_LEVEL, Math.max(h.level + 1, h.leftLevel, h.rightLevel));
        h.skillFlash = 0.85;
        syncSpiritSnakes(state);
        dstCell.unlockPop = 0.65;
        state.effects.push({
          id: allocId(state),
          kind: 'mergeBurst',
          x: h.c + 1,
          y: h.r + 0.5,
          radius: 1.05,
          color: h.rarity === 'gold' ? '#ffd24c' : '#c084fc',
          life: 0.38,
          maxLife: 0.38,
          skillId: h.skillId,
        });
        state.texts.push({
          id: allocId(state),
          x: h.c + 1,
          y: h.r + 0.18,
          vy: -0.75,
          text: `Lv.${h.level}!`,
          color: '#ffe680',
          scale: 0.95,
          life: 0.62,
          maxLife: 0.62,
        });
        emitSfx(state, {
          kind: 'heroLevelUp',
          side,
          level: h.level,
          rarity: h.rarity,
          skillId: h.skillId,
        });
        reconcileHeroFusions(
          state,
          side,
          from.zone === 'board' ? { c: from.c, r: from.r } : undefined,
        );
        return true;
      }
    }
  }

  // 普通二合一升级
  if (check.action === 'merge') {
    const src = takeFromLocation(state, side, from)!;
    const dst = takeFromLocation(state, side, to)!;
    let merged: BenchItem;
    if (src.type === 'soldier' && dst.type === 'soldier') {
      merged = makeSoldier(state, dst.kind, Math.min(MAX_SOLDIER_LEVEL, dst.level + 1));
    } else if (src.type === 'heroChar' && dst.type === 'heroChar') {
      merged = makeHeroChar(state, dst.char, Math.min(MAX_HERO_LEVEL, dst.level + 1));
    } else if (src.type === 'peasant' && dst.type === 'peasant') {
      merged = makePeasant(state, Math.min(MAX_PEASANT_LEVEL, dst.level + 1));
    } else {
      merged = dst;
    }
    putAtLocation(state, side, to, merged);
    if (to.zone === 'board') {
      const dstCell = getCell(state, to.c, to.r);
      if (dstCell) dstCell.unlockPop = 0.65;
      const mergedLv = merged.type === 'shovel' ? 1 : merged.level;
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
      state.texts.push({
        id: allocId(state),
        x: to.c + 0.5,
        y: to.r + 0.18,
        vy: -0.75,
        text: `Lv.${mergedLv}!`,
        color: '#ffe680',
        scale: 0.95,
        life: 0.62,
        maxLife: 0.62,
      });
    }
    emitSfx(state, {
      kind: 'merge',
      side,
      soldierKind: merged.type === 'soldier' ? merged.kind : undefined,
      level: merged.type === 'shovel' ? 1 : merged.level,
    });
    reconcileHeroFusions(state, side, to.zone === 'board' ? { c: to.c, r: to.r } : undefined);
    return true;
  }

  // 移动或互换（若拖起 2×1 武将的其中一半，会暂时拆散并在落点重新检测合体）
  const src = takeFromLocation(state, side, from)!;
  const dst = takeFromLocation(state, side, to);
  putAtLocation(state, side, to, src);
  if (dst) {
    putAtLocation(state, side, from, dst);
  }
  emitSfx(state, { kind: dst ? 'swap' : 'drop', side });
  const prio =
    to.zone === 'board'
      ? { c: to.c, r: to.r }
      : from.zone === 'board'
        ? { c: from.c, r: from.r }
        : undefined;
  reconcileHeroFusions(state, side, prio);
  return true;
}

/* ---------- 改字笔 / 神兵符主动道具 ---------- */

const GOLD_BRUSH_FALLBACK_CHARS: readonly string[] = [
  '赵',
  '云',
  '关',
  '羽',
  '张',
  '飞',
  '黄',
  '忠',
  '刘',
  '备',
  '马',
  '超',
];

/** 查询某位置使用「改字笔」可改写的候选列表（最多 4 项；优先凑齐棋盘上已有睡觉单字的武将配方） */
export function getBrushOptions(state: GameState, side: Side, loc: DragLocation): BrushOption[] {
  if (!state.features.brush) return [];
  let item: BenchItem | null = null;
  if (loc.zone === 'bench') {
    if (loc.index < 0 || loc.index >= BENCH_SIZE) return [];
    const benchItem = state.sides[side].bench[loc.index];
    if (!benchItem || benchItem.type === 'shovel') return [];
    item = benchItem;
  } else {
    const cell = getCell(state, loc.c, loc.r);
    if (!cell || cell.owner !== side || cell.kind !== 'unlocked' || !cell.occupant) return [];
    if (cell.occupant.type === 'heroRef') return [];
    item = cell.occupant;
  }

  if (item.type === 'soldier') {
    const opts: BrushOption[] = SOLDIER_KINDS.filter((k) => k !== item.kind).map((value) => ({
      value,
    }));
    if (state.features.peasant) opts.push({ value: '农' });
    return opts;
  }
  if (item.type === 'peasant') {
    return SOLDIER_KINDS.map((value) => ({ value }));
  }

  const currentChar = item.char;
  const { fusedNames, boardSleepingChars } = collectHeroBoardSets(
    state,
    side,
    loc.zone === 'board' ? { c: loc.c, r: loc.r } : undefined,
  );
  const partnerMap = new Map<
    string,
    { option: BrushOption; rarityScore: number; adjacentScore: number }
  >();

  for (let r = 0; r < BOARD_ROWS; r++) {
    for (let c = 0; c < BOARD_COLS; c++) {
      if (loc.zone === 'board' && loc.c === c && loc.r === r) continue;
      const cell = state.cells[r][c];
      if (cell.owner !== side || cell.kind !== 'unlocked' || cell.occupant?.type !== 'heroChar') {
        continue;
      }
      const otherChar = cell.occupant.char;
      const isLeftNeighbor = loc.zone === 'board' && loc.r === r && c === loc.c - 1;
      const isRightNeighbor = loc.zone === 'board' && loc.r === r && c === loc.c + 1;

      for (const recipe of HERO_RECIPES) {
        if (fusedNames.has(recipe.name)) continue;
        let cand: string | null = null;
        let adjacentExact = false;
        if (recipe.left === otherChar && recipe.right !== currentChar) {
          cand = recipe.right;
          adjacentExact = isLeftNeighbor;
        } else if (recipe.right === otherChar && recipe.left !== currentChar) {
          cand = recipe.left;
          adjacentExact = isRightNeighbor;
        }
        if (!cand || boardSleepingChars.has(cand) || !hasUnfusedRecipeForChar(cand, fusedNames)) {
          continue;
        }

        const rScore = rarityRank(recipe.rarity);
        const aScore = adjacentExact ? 1 : 0;
        const prev = partnerMap.get(cand);
        if (
          !prev ||
          rScore > prev.rarityScore ||
          (rScore === prev.rarityScore && aScore > prev.adjacentScore)
        ) {
          partnerMap.set(cand, {
            option: { value: cand, fuseName: recipe.name, fuseRarity: recipe.rarity },
            rarityScore: rScore,
            adjacentScore: aScore,
          });
        }
      }
    }
  }

  const rankedPartners = Array.from(partnerMap.values())
    .sort((a, b) => b.rarityScore - a.rarityScore || b.adjacentScore - a.adjacentScore)
    .map((entry) => entry.option);

  const result: BrushOption[] = [];
  const used = new Set<string>([currentChar]);
  for (const opt of rankedPartners) {
    if (result.length >= 4) break;
    if (used.has(opt.value)) continue;
    used.add(opt.value);
    result.push(opt);
  }

  const candidatePool = [
    ...GOLD_BRUSH_FALLBACK_CHARS,
    ...HERO_CHAR_POOL.map((e) => e.char),
  ];
  for (const ch of candidatePool) {
    if (result.length >= 4) break;
    if (used.has(ch) || boardSleepingChars.has(ch) || !hasUnfusedRecipeForChar(ch, fusedNames)) {
      continue;
    }
    used.add(ch);
    result.push({ value: ch });
  }

  // 极端兜底（例如 12 名将全已合体时仍至少保留 1 个非自身可选项）
  if (result.length === 0) {
    for (const ch of GOLD_BRUSH_FALLBACK_CHARS) {
      if (used.has(ch)) continue;
      used.add(ch);
      result.push({ value: ch });
      break;
    }
  }

  return result;
}

/** 使用「改字笔」改写指定单字或兵种，保留等级并立即触发合将检测 */
export function applyBrushRewrite(
  state: GameState,
  side: Side,
  loc: DragLocation,
  targetValue: string,
): boolean {
  if (state.paused || state.winner || !state.features.brush) return false;
  const s = state.sides[side];
  if (s.brushCharge < 1) return false;

  const options = getBrushOptions(state, side, loc);
  if (!options.some((o) => o.value === targetValue)) return false;

  if (loc.zone === 'bench') {
    const item = s.bench[loc.index];
    if (!item || item.type === 'shovel') return false;
    if (item.type === 'heroChar') {
      item.char = targetValue;
    } else if (item.type === 'peasant') {
      s.bench[loc.index] = makeSoldier(state, targetValue as SoldierKind, item.level);
    } else if (targetValue === '农') {
      s.bench[loc.index] = makePeasant(state, Math.min(MAX_PEASANT_LEVEL, item.level));
    } else {
      item.kind = targetValue as SoldierKind;
    }
  } else {
    const cell = getCell(state, loc.c, loc.r);
    if (!cell || cell.owner !== side || cell.kind !== 'unlocked' || !cell.occupant) return false;
    if (cell.occupant.type === 'heroRef') return false;
    if (cell.occupant.type === 'heroChar') {
      cell.occupant.char = targetValue;
    } else if (cell.occupant.type === 'peasant') {
      cell.occupant = makeSoldier(state, targetValue as SoldierKind, cell.occupant.level);
    } else if (targetValue === '农') {
      cell.occupant = makePeasant(state, Math.min(MAX_PEASANT_LEVEL, cell.occupant.level));
    } else {
      cell.occupant.kind = targetValue as SoldierKind;
    }
    state.effects.push({
      id: allocId(state),
      kind: 'mergeBurst',
      x: loc.c + 0.5,
      y: loc.r + 0.5,
      radius: 0.95,
      color: '#f5b82e',
      life: 0.42,
      maxLife: 0.42,
    });
  }

  s.brushCharge = 0;
  emitSfx(state, { kind: 'brushUse', side });
  reconcileHeroFusions(state, side, loc.zone === 'board' ? { c: loc.c, r: loc.r } : undefined);
  if (side === 'top') {
    state.opponentNotice = { text: '敌方使用了改字笔', timer: 2.2, maxTimer: 2.2 };
  }
  return true;
}

/** 校验目标位置是否为「神兵符」合法升级对象（兵种/农 < Lv.5、单字/合体武将 < Lv.3） */
export function canUseDivineTalisman(state: GameState, side: Side, loc: DragLocation): boolean {
  if (!state.features.talisman) return false;
  if (loc.zone === 'bench') {
    if (loc.index < 0 || loc.index >= BENCH_SIZE) return false;
    const item = state.sides[side].bench[loc.index];
    if (!item || item.type === 'shovel') return false;
    if (item.type === 'soldier') return item.level < MAX_SOLDIER_LEVEL;
    if (item.type === 'peasant') return item.level < MAX_PEASANT_LEVEL;
    return item.level < MAX_HERO_LEVEL;
  }

  const cell = getCell(state, loc.c, loc.r);
  if (!cell || cell.owner !== side || cell.kind !== 'unlocked' || !cell.occupant) return false;
  if (cell.occupant.type === 'soldier') return cell.occupant.level < MAX_SOLDIER_LEVEL;
  if (cell.occupant.type === 'peasant') return cell.occupant.level < MAX_PEASANT_LEVEL;
  if (cell.occupant.type === 'heroChar') return cell.occupant.level < MAX_HERO_LEVEL;
  const h = state.heroes.get(cell.occupant.heroId);
  return Boolean(h && h.level < MAX_HERO_LEVEL);
}

/** 使用「神兵符」立即为目标单位提升 1 级 */
export function applyDivineTalisman(state: GameState, side: Side, loc: DragLocation): boolean {
  if (state.paused || state.winner || !state.features.talisman) return false;
  const s = state.sides[side];
  if (s.talismanCharge < 1) return false;
  if (!canUseDivineTalisman(state, side, loc)) return false;

  let newLevel = 1;
  if (loc.zone === 'bench') {
    const item = s.bench[loc.index];
    if (!item || item.type === 'shovel') return false;
    if (item.type === 'soldier') {
      item.level = Math.min(MAX_SOLDIER_LEVEL, item.level + 1);
      newLevel = item.level;
    } else if (item.type === 'peasant') {
      item.level = Math.min(MAX_PEASANT_LEVEL, item.level + 1);
      item.prodTimer = Math.min(item.prodTimer, peasantInterval(item.level));
      item.harvestPop = 1;
      newLevel = item.level;
    } else {
      item.level = Math.min(MAX_HERO_LEVEL, item.level + 1);
      newLevel = item.level;
    }
  } else {
    const cell = getCell(state, loc.c, loc.r)!;
    const occ = cell.occupant!;
    let fxX = loc.c + 0.5;
    let fxY = loc.r + 0.5;
    let fxRadius = 1.0;

    if (occ.type === 'soldier') {
      occ.level = Math.min(MAX_SOLDIER_LEVEL, occ.level + 1);
      newLevel = occ.level;
    } else if (occ.type === 'peasant') {
      occ.level = Math.min(MAX_PEASANT_LEVEL, occ.level + 1);
      occ.prodTimer = Math.min(occ.prodTimer, peasantInterval(occ.level));
      occ.harvestPop = 1;
      newLevel = occ.level;
    } else if (occ.type === 'heroChar') {
      occ.level = Math.min(MAX_HERO_LEVEL, occ.level + 1);
      newLevel = occ.level;
    } else {
      const h = state.heroes.get(occ.heroId)!;
      h.level = Math.min(MAX_HERO_LEVEL, h.level + 1);
      h.leftLevel = Math.max(h.leftLevel, h.level);
      h.rightLevel = Math.max(h.rightLevel, h.level);
      if (h.level >= MAX_HERO_LEVEL) h.xp = 0;
      h.skillFlash = 1;
      syncSpiritSnakes(state);
      newLevel = h.level;
      fxX = h.c + 1;
      fxY = h.r + 0.5;
      fxRadius = 1.25;
    }

    state.effects.push({
      id: allocId(state),
      kind: 'mergeBurst',
      x: fxX,
      y: fxY,
      radius: fxRadius,
      color: '#ffd24c',
      life: 0.45,
      maxLife: 0.45,
    });
    state.texts.push({
      id: allocId(state),
      x: fxX,
      y: fxY - 0.35,
      vy: -0.85,
      text: '+1级!',
      color: '#ffd24c',
      scale: 1.12,
      life: 0.9,
      maxLife: 0.9,
    });
  }

  s.talismanCharge = 0;
  emitSfx(state, { kind: 'talismanUse', side, level: newLevel });
  if (side === 'top') {
    state.opponentNotice = { text: '敌方使用了神兵符', timer: 2.2, maxTimer: 2.2 };
  }
  return true;
}

/* ---------- 局内 PvP 战术托盘（练兵符 / 攻速符 / 金铲 / 陷阱 / 砚台）---------- */

function pickBestLockedCellForGoldShovel(
  state: GameState,
  side: Side,
  map: MapDef,
): BoardCell | null {
  const path = getPath(map, side);
  let bestCell: BoardCell | null = null;
  let bestScore = -Infinity;
  for (let r = 0; r < BOARD_ROWS; r++) {
    for (let c = 0; c < BOARD_COLS; c++) {
      const cell = state.cells[r][c];
      if (cell.owner !== side || cell.kind !== 'locked') continue;
      let ortho = 0;
      let cov15 = 0;
      let cov185 = 0;
      for (let i = 0; i < path.length; i++) {
        const p = path[i];
        if (Math.abs(p.c - c) + Math.abs(p.r - r) === 1) ortho++;
        const d = Math.hypot(p.c - c, p.r - r);
        if (d <= 1.52) cov15 += 1 + (i / path.length) * 0.15;
        if (d <= 1.87) cov185 += 1 + (i / path.length) * 0.15;
      }
      const score = ortho * 6.0 + cov15 * 5.0 + cov185 * 1.4;
      if (score > bestScore) {
        bestScore = score;
        bestCell = cell;
      }
    }
  }
  return bestCell;
}

type TacticalUnitTarget =
  | { kind: 'hero'; hero: HeroUnit; x: number; y: number }
  | { kind: 'cell'; cell: BoardCell; x: number; y: number };

function findDrillTarget(
  state: GameState,
  side: Side,
  targetPos?: GridPos,
): TacticalUnitTarget | null {
  if (targetPos) {
    const cell = getCell(state, targetPos.c, targetPos.r);
    if (cell && cell.owner === side && cell.kind === 'unlocked' && cell.occupant) {
      const occ = cell.occupant;
      if (occ.type === 'heroRef') {
        const h = state.heroes.get(occ.heroId);
        if (h && h.level < MAX_HERO_LEVEL) {
          return { kind: 'hero', hero: h, x: h.c + 1, y: h.r + 0.5 };
        }
      } else if (
        (occ.type === 'soldier' && occ.level < MAX_SOLDIER_LEVEL) ||
        (occ.type === 'peasant' && occ.level < MAX_PEASANT_LEVEL) ||
        (occ.type === 'heroChar' && occ.level < MAX_HERO_LEVEL)
      ) {
        return { kind: 'cell', cell, x: cell.c + 0.5, y: cell.r + 0.5 };
      }
    }
  }

  let best: { target: TacticalUnitTarget; score: number } | null = null;
  for (const h of state.heroes.values()) {
    if (h.side !== side || h.level >= MAX_HERO_LEVEL) continue;
    const score = (h.rarity === 'gold' ? 300 : 220) + h.level * 20;
    if (!best || score > best.score) {
      best = { target: { kind: 'hero', hero: h, x: h.c + 1, y: h.r + 0.5 }, score };
    }
  }
  for (let r = 0; r < BOARD_ROWS; r++) {
    for (let c = 0; c < BOARD_COLS; c++) {
      const cell = state.cells[r][c];
      if (cell.owner !== side || cell.kind !== 'unlocked' || !cell.occupant) continue;
      const occ = cell.occupant;
      if (occ.type === 'heroRef') continue;
      if (occ.type === 'peasant' && occ.level < MAX_PEASANT_LEVEL) {
        const score = 140 + occ.level * 25;
        if (!best || score > best.score) {
          best = { target: { kind: 'cell', cell, x: c + 0.5, y: r + 0.5 }, score };
        }
      } else if (occ.type === 'soldier' && occ.level < MAX_SOLDIER_LEVEL) {
        const score = 100 + occ.level * 22;
        if (!best || score > best.score) {
          best = { target: { kind: 'cell', cell, x: c + 0.5, y: r + 0.5 }, score };
        }
      } else if (occ.type === 'heroChar' && occ.level < MAX_HERO_LEVEL) {
        const score = 40 + occ.level * 10;
        if (!best || score > best.score) {
          best = { target: { kind: 'cell', cell, x: c + 0.5, y: r + 0.5 }, score };
        }
      }
    }
  }
  return best?.target ?? null;
}

function findHasteTarget(
  state: GameState,
  side: Side,
  targetPos?: GridPos,
): TacticalUnitTarget | null {
  if (targetPos) {
    const cell = getCell(state, targetPos.c, targetPos.r);
    if (cell && cell.owner === side && cell.kind === 'unlocked' && cell.occupant) {
      const occ = cell.occupant;
      if (occ.type === 'heroRef') {
        const h = state.heroes.get(occ.heroId);
        if (h) return { kind: 'hero', hero: h, x: h.c + 1, y: h.r + 0.5 };
      } else if (occ.type === 'soldier' || occ.type === 'peasant') {
        return { kind: 'cell', cell, x: cell.c + 0.5, y: cell.r + 0.5 };
      }
    }
  }

  // 智能兜底：优先最高 DPS 合体名将，其次最高 DPS 兵种，最后最高等级农夫
  let best: { target: TacticalUnitTarget; score: number } | null = null;
  for (const h of state.heroes.values()) {
    if (h.side !== side) continue;
    const res = resolveHeroPair(h.leftChar, h.rightChar);
    const dps = res ? heroDamage(res.baseDamage, h.level) * heroAspd(res.baseAspd, h.level) : 10;
    const score = 1000 + dps;
    if (!best || score > best.score) {
      best = { target: { kind: 'hero', hero: h, x: h.c + 1, y: h.r + 0.5 }, score };
    }
  }
  for (let r = 0; r < BOARD_ROWS; r++) {
    for (let c = 0; c < BOARD_COLS; c++) {
      const cell = state.cells[r][c];
      if (cell.owner !== side || cell.kind !== 'unlocked' || !cell.occupant) continue;
      const occ = cell.occupant;
      if (occ.type === 'soldier') {
        const dps = soldierDamage(occ.kind, occ.level) * soldierAspd(occ.kind, occ.level);
        const score = 200 + dps;
        if (!best || score > best.score) {
          best = { target: { kind: 'cell', cell, x: c + 0.5, y: r + 0.5 }, score };
        }
      } else if (occ.type === 'peasant') {
        const score = 50 + occ.level * 10;
        if (!best || score > best.score) {
          best = { target: { kind: 'cell', cell, x: c + 0.5, y: r + 0.5 }, score };
        }
      }
    }
  }
  return best?.target ?? null;
}

/** 校验指定战术当前是否可释放（需处于战斗阶段、未暂停、未分胜负、本关已启用且冷却归零） */
export function canUseTactical(state: GameState, side: Side, id: TacticalId): boolean {
  if (
    !state.features.tacticals.includes(id) ||
    state.phase !== 'battle' ||
    state.paused ||
    state.winner !== null ||
    state.sides[side].tacticals[id] > 0
  ) {
    return false;
  }
  if (id === 'goldShovel') {
    return countLockedCells(state, side) > 0;
  }
  if (id === 'drill') {
    return findDrillTarget(state, side) !== null;
  }
  if (id === 'haste') {
    return findHasteTarget(state, side) !== null;
  }
  return true;
}

/** 释放局内战术：练兵符（75% 概率升1级）/ 攻速符（单体 +50% 攻速 6s）/ 金铲 / 陷阱 / 砚台（向敌半场泼墨减速 5s） */
export function useTactical(
  state: GameState,
  side: Side,
  id: TacticalId,
  map: MapDef = MAP_HULAOGUAN,
  targetPos?: GridPos,
  rng: RngFn = Math.random,
): boolean {
  if (!canUseTactical(state, side, id)) return false;
  const s = state.sides[side];
  const oppSide: Side = side === 'bottom' ? 'top' : 'bottom';
  const centerX = BOARD_COLS / 2;
  const oppCenterY = oppSide === 'bottom' ? 7 : 3;

  if (id === 'drill') {
    const target = findDrillTarget(state, side, targetPos);
    if (!target) return false;
    const success = rng() < DRILL_SUCCESS_CHANCE;
    if (success) {
      if (target.kind === 'hero') {
        const h = target.hero;
        h.level = Math.min(MAX_HERO_LEVEL, h.level + 1);
        h.leftLevel = Math.max(h.leftLevel, h.level);
        h.rightLevel = Math.max(h.rightLevel, h.level);
        if (h.level >= MAX_HERO_LEVEL) h.xp = 0;
        h.skillFlash = 1;
        syncSpiritSnakes(state);
      } else {
        const occ = target.cell.occupant!;
        if (occ.type === 'soldier') {
          occ.level = Math.min(MAX_SOLDIER_LEVEL, occ.level + 1);
        } else if (occ.type === 'peasant') {
          occ.level = Math.min(MAX_PEASANT_LEVEL, occ.level + 1);
          occ.prodTimer = Math.min(occ.prodTimer, peasantInterval(occ.level));
          occ.harvestPop = 1;
        } else if (occ.type === 'heroChar') {
          occ.level = Math.min(MAX_HERO_LEVEL, occ.level + 1);
        }
        target.cell.unlockPop = 0.7;
      }
    }
    state.effects.push({
      id: allocId(state),
      kind: 'drill_result',
      x: target.x,
      y: target.y,
      radius: 1.15,
      color: success ? '#ffd24c' : '#9ca3af',
      life: 0.55,
      maxLife: 0.55,
      skillId: success ? 'success' : 'miss',
    });
    state.texts.push({
      id: allocId(state),
      x: target.x,
      y: target.y - 0.35,
      vy: -0.75,
      text: success ? '练兵+1级!' : '练兵未中',
      color: success ? '#ffd24c' : '#cbd5e1',
      scale: 1.12,
      life: 0.9,
      maxLife: 0.9,
    });
    if (side === 'top') {
      state.opponentNotice = { text: '敌方使用了练兵符', timer: 2.2, maxTimer: 2.2 };
    }
  } else if (id === 'haste') {
    const target = findHasteTarget(state, side, targetPos);
    if (!target) return false;
    if (target.kind === 'hero') {
      target.hero.unitHasteMult = HASTE_UNIT_MULT;
      target.hero.unitHasteTimer = Math.max(
        target.hero.unitHasteTimer ?? 0,
        HASTE_UNIT_DURATION_SEC,
      );
      target.hero.skillFlash = Math.max(target.hero.skillFlash, 0.75);
    } else {
      const occ = target.cell.occupant!;
      if (occ.type === 'soldier' || occ.type === 'peasant') {
        occ.unitHasteMult = HASTE_UNIT_MULT;
        occ.unitHasteTimer = Math.max(occ.unitHasteTimer ?? 0, HASTE_UNIT_DURATION_SEC);
      }
    }
    state.effects.push({
      id: allocId(state),
      kind: 'haste_aura',
      x: target.x,
      y: target.y,
      radius: 1.35,
      color: '#38bdf8',
      life: 0.65,
      maxLife: 0.65,
    });
    state.texts.push({
      id: allocId(state),
      x: target.x,
      y: target.y - 0.35,
      vy: -0.75,
      text: '攻速+50%!',
      color: '#7dd3fc',
      scale: 1.12,
      life: 0.9,
      maxLife: 0.9,
    });
    if (side === 'top') {
      state.opponentNotice = { text: '敌方使用了攻速符', timer: 2.2, maxTimer: 2.2 };
    }
  } else if (id === 'goldShovel') {
    const targetCell = pickBestLockedCellForGoldShovel(state, side, map);
    if (!targetCell) return false;
    targetCell.kind = 'unlocked';
    targetCell.unlockPop = 1;
    targetCell.digTimer = SHOVEL_DIG_DURATION_SEC;
    targetCell.digDuration = SHOVEL_DIG_DURATION_SEC;
    state.effects.push({
      id: allocId(state),
      kind: 'shovelDig',
      x: targetCell.c + 0.5,
      y: targetCell.r + 0.5,
      radius: 0.95,
      color: '#f2b824',
      life: SHOVEL_DIG_DURATION_SEC,
      maxLife: SHOVEL_DIG_DURATION_SEC,
    });
    state.effects.push({
      id: allocId(state),
      kind: 'mergeBurst',
      x: targetCell.c + 0.5,
      y: targetCell.r + 0.5,
      radius: 1.05,
      color: '#f2b824',
      life: 0.45,
      maxLife: 0.45,
    });
    state.texts.push({
      id: allocId(state),
      x: targetCell.c + 0.5,
      y: targetCell.r + 0.1,
      vy: -0.8,
      text: '金铲!',
      color: '#ffd24c',
      scale: 1.15,
      life: 0.9,
      maxLife: 0.9,
    });
    if (side === 'top') {
      state.opponentNotice = { text: '敌方使用了金铲', timer: 2.2, maxTimer: 2.2 };
    }
  } else if (id === 'trap') {
    const maxLen = getPathLength(map, side);
    const sideEnemies = state.enemies.filter((e) => e.side === side && e.hp > 0);
    let trapDist = 7.5;
    if (sideEnemies.length > 0) {
      const lead = sideEnemies.reduce((best, cur) => (cur.pathDist > best.pathDist ? cur : best));
      trapDist = Math.max(ENEMY_SPAWN_DIST + 0.5, Math.min(maxLen - 1.2, lead.pathDist + 1.1));
    }
    state.traps.push({
      id: allocId(state),
      side,
      pathDist: trapDist,
      charges: TRAP_CHARGES,
      maxCharges: TRAP_CHARGES,
      life: TRAP_LIFE_SEC,
      maxLife: TRAP_LIFE_SEC,
      caughtIds: [],
    });
    const tp = samplePath(map, side, trapDist);
    state.effects.push({
      id: allocId(state),
      kind: 'dust',
      x: tp.x,
      y: tp.y,
      radius: 1.0,
      color: '#9a8b78',
      life: 0.45,
      maxLife: 0.45,
    });
    state.texts.push({
      id: allocId(state),
      x: tp.x,
      y: tp.y - 0.35,
      vy: -0.75,
      text: '布陷!',
      color: '#e5e7eb',
      scale: 1.1,
      life: 0.85,
      maxLife: 0.85,
    });
    if (side === 'top') {
      state.opponentNotice = { text: '敌方使用了陷阱', timer: 2.2, maxTimer: 2.2 };
    }
  } else {
    state.sides[oppSide].inkSlowTimer = Math.max(
      state.sides[oppSide].inkSlowTimer,
      INK_SLOW_DURATION_SEC,
    );
    state.effects.push({
      id: allocId(state),
      kind: 'inkSplatter',
      x: centerX,
      y: oppCenterY,
      radius: 1.8,
      color: '#1b1d1c',
      life: 0.75,
      maxLife: 0.75,
    });
    state.texts.push({
      id: allocId(state),
      x: centerX,
      y: oppCenterY - 0.35,
      vy: -0.75,
      text: '泼墨!',
      color: '#e5e7eb',
      scale: 1.2,
      life: 0.9,
      maxLife: 0.9,
    });
    if (side === 'top') {
      state.opponentNotice = { text: '敌方使用了砚台', timer: 2.2, maxTimer: 2.2 };
    }
  }

  s.tacticals[id] = TACTICAL_COOLDOWNS[id];
  emitSfx(state, { kind: 'tacticalUse', side, tacticalId: id });
  return true;
}

/** 便捷战术释放入口（默认己方 'bottom'，支持传入可选 targetPos 与 rng） */
export function castTactical(
  state: GameState,
  id: TacticalId,
  targetPos?: GridPos,
  side: Side = 'bottom',
  map: MapDef = MAP_HULAOGUAN,
  rng: RngFn = Math.random,
): boolean {
  return useTactical(state, side, id, map, targetPos, rng);
}

/* ---------- 波次与刷怪 ---------- */

function buildWaveEntries(
  wave: number,
  mapId = 'hulaoguan',
  stageNumber = 1,
  minionHpScale = 1.0,
): SpawnEntry[] {
  const entries: SpawnEntry[] = [];
  const isBossWave = wave % 5 === 0;
  const count = waveEnemyCount(wave);
  const baseHp = Math.max(1, Math.round(waveMinionHp(wave) * minionHpScale));
  const baseSpeed = Math.min(1.55, 0.8 + (wave - 1) * 0.032);
  const interval = Math.max(0.56, 0.92 / baseSpeed);

  for (let i = 0; i < count; i++) {
    const isElite = wave >= 4 && i % 4 === 2;
    entries.push({
      delay: i * interval,
      char: '兵',
      isBoss: false,
      isElite,
      hp: Math.round(baseHp * (isElite ? 1.25 : 1)),
      speed: baseSpeed * (isElite ? 1.08 : 1),
      reward: MINION_KILL_BUNS,
      damage: 1,
    });
  }

  if (isBossWave) {
    const roster = getBossRoster(mapId, stageNumber);
    const bossName = roster[(Math.floor(wave / 5) - 1) % roster.length];
    const boss = BOSS_DEFS_MAP.get(bossName) ?? BOSS_DEFS[0];
    entries.push({
      delay: count * interval + 0.5,
      char: boss.name,
      isBoss: true,
      isElite: false,
      bossTrait: boss.trait,
      hp: Math.max(1, Math.round(waveBossHp(wave) * minionHpScale * boss.hpMult)),
      speed: Math.max(0.4, baseSpeed * 0.5 * boss.speedMult),
      reward: BOSS_KILL_BUNS,
      damage: boss.damage,
    });
  }
  return entries;
}

function startNextWave(state: GameState): void {
  state.wave += 1;
  if (state.wave > 1) {
    for (const side of ['top', 'bottom'] as Side[]) {
      const s = state.sides[side];
      if (state.features.talisman) {
        const nt = s.talismanCharge + WAVE_CLEAR_TOOL_CHARGE;
        s.talismanCharge = nt >= 1 - 1e-6 ? 1 : nt;
      }
      if (state.features.brush) {
        const nb = s.brushCharge + WAVE_CLEAR_TOOL_CHARGE;
        s.brushCharge = nb >= 1 - 1e-6 ? 1 : nb;
      }
    }
  }
  state.spawnQueue = buildWaveEntries(
    state.wave,
    state.mapId,
    state.stageNumber,
    state.minionHpScale,
  );
  state.waveTotalCount = state.spawnQueue.length;
  state.spawnElapsed = 0;
  state.waveTimer = WAVE_DURATION_SEC + (state.wave % 5 === 0 ? 5 : 0);
  emitSfx(state, { kind: 'waveStart', level: state.wave });
}

/** 计算当前波次平滑进度（0..1，开局阶段返回 0，战斗中融合出怪/清怪与波次倒计时） */
export function getWaveProgress(state: GameState): number {
  if (state.phase === 'opening' || state.wave <= 0) return 0;
  const total = Math.max(1, state.waveTotalCount || waveEnemyCount(state.wave));
  const remaining = state.spawnQueue.length;
  const spawned = Math.max(0, total - remaining);
  const bottomAlive = state.enemies.filter((e) => e.side === 'bottom' && e.hp > 0).length;
  const cleared = Math.max(0, spawned - bottomAlive);

  if (remaining > 0) {
    const lastDelay = Math.max(0.01, state.spawnQueue[remaining - 1].delay);
    const spawnFrac = Math.min(1, state.spawnElapsed / lastDelay);
    return Math.max(0, Math.min(0.85, spawnFrac * 0.45 + (cleared / total) * 0.4));
  }

  if (state.enemies.length === 0) {
    const clearFrac = 1 - Math.max(0, Math.min(WAVE_CLEAR_DELAY_SEC, state.waveTimer)) / WAVE_CLEAR_DELAY_SEC;
    return Math.max(0.85, Math.min(1, 0.85 + clearFrac * 0.15));
  }

  const waveMax = WAVE_DURATION_SEC + (state.wave % 5 === 0 ? 5 : 0);
  const timerFrac = 1 - Math.max(0, state.waveTimer) / waveMax;
  return Math.max(0, Math.min(0.95, Math.max(0.45 + (cleared / total) * 0.4, timerFrac * 0.95)));
}

function spawnEnemyForSide(state: GameState, side: Side, entry: SpawnEntry): void {
  state.sides[side].spawnGateOpen = 1;
  if (side === 'bottom' && entry.isBoss && !state.stats.encounteredBossNames.includes(entry.char)) {
    state.stats.encounteredBossNames.push(entry.char);
  }
  state.enemies.push({
    id: allocId(state),
    side,
    char: entry.char,
    isBoss: entry.isBoss,
    isElite: Boolean(entry.isElite),
    bossTrait: entry.bossTrait,
    hp: entry.hp,
    maxHp: entry.hp,
    speed: entry.speed,
    pathDist: ENEMY_SPAWN_DIST,
    reward: entry.reward,
    damage: entry.damage,
    hitFlash: 0,
    recoil: 0,
    hitAngle: 0,
    stunTimer: 0,
    slowTimer: 0,
    burnTimer: 0,
    burnDps: 0,
    burnTick: 0,
    wobblePhase: (state.nextId * 1.7) % (Math.PI * 2),
    laneOffset: entry.isBoss ? 0 : (((state.nextId * 37) % 11) - 5) * 0.022,
    traitTimer: entry.isBoss && entry.bossTrait ? BOSS_TRAIT_CD[entry.bossTrait] : 0,
    surgeTimer: 0,
  });
}

/* ---------- 战斗与武将经验/技能 ---------- */

const MAX_STUCK_ARROWS = 10;

function pushStuckArrow(
  state: GameState,
  x: number,
  y: number,
  angle: number,
  color: string,
): void {
  let count = 0;
  let oldestIdx = -1;
  for (let i = 0; i < state.effects.length; i++) {
    if (state.effects[i].kind === 'stuckArrow') {
      if (oldestIdx === -1) oldestIdx = i;
      count++;
    }
  }
  if (count >= MAX_STUCK_ARROWS && oldestIdx !== -1) {
    state.effects.splice(oldestIdx, 1);
  }
  state.effects.push({
    id: allocId(state),
    kind: 'stuckArrow',
    x,
    y,
    angle,
    color,
    life: 1.4,
    maxLife: 1.4,
  });
}

function enemyPos(map: MapDef, e: Enemy) {
  return samplePath(map, e.side, e.pathDist);
}

function lerpAngle(current: number, target: number, factor: number): number {
  let diff = (target - current) % (Math.PI * 2);
  if (diff > Math.PI) diff -= Math.PI * 2;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return current + diff * factor;
}

function findFurthestEnemyInRange(
  state: GameState,
  map: MapDef,
  side: Side,
  x: number,
  y: number,
  range: number,
  excludeId?: number,
): Enemy | null {
  const r2 = range * range;
  let best: Enemy | null = null;
  for (const e of state.enemies) {
    if (e.side !== side || e.hp <= 0 || e.id === excludeId) continue;
    const p = enemyPos(map, e);
    const dx = p.x - x;
    const dy = p.y - y;
    if (dx * dx + dy * dy <= r2) {
      if (!best || e.pathDist > best.pathDist) best = e;
    }
  }
  return best;
}

function effectiveSideAspdMult(s: SideState): number {
  let mult = s.hasteMult;
  if (s.side === 'bottom' && hasSideRelic(s, 'full_throttle')) {
    mult *= 1.5;
  }
  if (s.intimidateTimer > 0 && s.hasteTimer <= 0) {
    mult *= 0.78;
  }
  if (s.inkSlowTimer > 0) {
    mult *= INK_SLOW_MULT;
  }
  return mult;
}

function applyTeamHaste(s: SideState, mult: number, duration: number): void {
  if (mult > s.hasteMult) {
    s.hasteMult = mult;
    s.hasteTimer = Math.max(s.hasteTimer, duration);
  } else if (mult === s.hasteMult) {
    s.hasteTimer = Math.max(s.hasteTimer, duration);
  } else if (s.hasteTimer <= 0) {
    s.hasteMult = mult;
    s.hasteTimer = duration;
  }
}

function applyKnockback(e: Enemy, normalDist: number, bossDist: number): void {
  const amount = e.isBoss ? bossDist : normalDist;
  e.pathDist = Math.max(ENEMY_SPAWN_DIST, e.pathDist - amount);
}

function applyStun(e: Enemy, normalSec: number, bossSec: number): void {
  const dur = e.isBoss ? bossSec : normalSec;
  e.stunTimer = Math.max(e.stunTimer, dur);
}

function grantHeroXp(state: GameState, h: HeroUnit, amount: number): void {
  if (h.level >= MAX_HERO_LEVEL) return;
  h.xp += amount;
  let next = heroNextXp(h.level);
  while (next !== null && h.xp >= next && h.level < MAX_HERO_LEVEL) {
    h.xp -= next;
    h.level += 1;
    h.leftLevel = Math.max(h.leftLevel, h.level);
    h.rightLevel = Math.max(h.rightLevel, h.level);
    h.skillFlash = 1;
    syncSpiritSnakes(state);
    state.effects.push({
      id: allocId(state),
      kind: 'mergeBurst',
      x: h.c + 1,
      y: h.r + 0.5,
      radius: 1.25,
      color: h.rarity === 'gold' ? '#f5b82e' : '#a855f7',
      life: 0.45,
      maxLife: 0.45,
      skillId: h.skillId,
    });
    state.texts.push({
      id: allocId(state),
      x: h.c + 1,
      y: h.r + 0.1,
      vy: -0.85,
      text: `${h.name} Lv.${h.level}!`,
      color: '#ffd24c',
      scale: 1.12,
      life: 0.9,
      maxLife: 0.9,
    });
    emitSfx(state, {
      kind: 'heroLevelUp',
      side: h.side,
      level: h.level,
      rarity: h.rarity,
      skillId: h.skillId,
    });
    next = heroNextXp(h.level);
  }
  if (h.level >= MAX_HERO_LEVEL) h.xp = 0;
}

function getHeroEffectiveAtk(state: GameState, h: HeroUnit): number {
  const res = resolveHeroPair(h.leftChar, h.rightChar);
  if (!res) return 1;
  const dmgMult = sideDamageMult(state, h.side);
  const eqWpn = getHeroEquippedWeapon(state, h.side, h.name);
  const stackMult = eqWpn?.def.killStackBonus
    ? 1 + (h.killStacks ?? 0) * eqWpn.def.killStackBonus
    : 1;
  return (heroDamage(res.baseDamage, h.level) + (eqWpn?.bonusAtk ?? 0)) * dmgMult * stackMult;
}

function damageEnemy(
  state: GameState,
  map: MapDef,
  e: Enemy,
  dmg: number,
  isBurn = false,
  sourceHeroId?: number,
  hitAngle?: number,
  rng: RngFn = Math.random,
  isSplash = false,
): boolean {
  if (e.hp <= 0) return false;
  let rawDmg = dmg;
  let isCrit = false;
  const srcHero = sourceHeroId !== undefined ? state.heroes.get(sourceHeroId) : undefined;
  const srcWpn = srcHero ? getHeroEquippedWeapon(state, srcHero.side, srcHero.name) : null;
  if (!isBurn && srcWpn) {
    if (srcWpn.def.bossDmgMult && (e.isBoss || e.isElite)) {
      rawDmg *= srcWpn.def.bossDmgMult;
    }
    if (srcWpn.def.critChance && rng() < srcWpn.def.critChance) {
      rawDmg *= 1.6;
      isCrit = true;
    }
  }
  if (!isBurn && (e.armorShredTimer ?? 0) > 0) {
    rawDmg *= 1.2;
  }
  if (!isBurn && e.isBoss && e.bossTrait === 'tanky') {
    rawDmg *= 0.82;
  }
  const dealt = Math.max(0.5, rawDmg);
  e.hp -= dealt;
  // 青龙偃月刀：非 Boss 小兵血量跌破 18% 直接斩杀
  if (
    !isBurn &&
    !e.isBoss &&
    e.hp > 0 &&
    srcWpn?.def.executeThreshold &&
    e.hp / e.maxHp < srcWpn.def.executeThreshold
  ) {
    e.hp = 0;
  }
  e.hitFlash = isBurn ? Math.max(e.hitFlash, 0.35) : 1;
  e.recoil = isBurn ? Math.max(e.recoil, 0.25) : 1;
  if (hitAngle !== undefined) e.hitAngle = hitAngle;

  const p = enemyPos(map, e);
  if (isCrit) {
    state.texts.push({
      id: allocId(state),
      x: p.x,
      y: p.y - 0.45,
      vy: -0.85,
      text: '暴击!',
      color: '#ffd24c',
      scale: 1.08,
      life: 0.65,
      maxLife: 0.65,
    });
  }
  if (state.effects.length < 140) {
    state.effects.push({
      id: allocId(state),
      kind: 'hitSpark',
      x: p.x,
      y: p.y,
      angle: hitAngle ?? e.hitAngle,
      radius: isBurn ? 0.36 : dealt >= 18 ? 0.56 : 0.44,
      color: isBurn ? '#ff9d2e' : dealt >= 18 ? '#ffe066' : '#fff4d6',
      life: isBurn ? 0.14 : 0.18,
      maxLife: isBurn ? 0.14 : 0.18,
    });
  }
  if (e.hp <= 0) {
    const sideState = state.sides[e.side];
    sideState.buns += e.reward;
    const chargeMult =
      e.side === 'bottom' && hasSideRelic(sideState, 'imperial_jade') ? 1.25 : 1;
    if (state.features.talisman) {
      const nt = sideState.talismanCharge + (1 / TALISMAN_CHARGE_KILLS) * chargeMult;
      sideState.talismanCharge = nt >= 1 - 1e-6 ? 1 : nt;
    }
    if (state.features.brush) {
      const nb = sideState.brushCharge + (1 / BRUSH_CHARGE_KILLS) * chargeMult;
      sideState.brushCharge = nb >= 1 - 1e-6 ? 1 : nb;
    }
    state.stats.kills[e.side] += 1;
    if (e.isBoss) state.stats.bossesSlain[e.side] += 1;
    if (e.side === 'bottom' && hasSideRelic(sideState, 'mojin_captain') && rng() < 0.3) {
      sideState.buns += 1;
      state.texts.push({
        id: allocId(state),
        x: p.x,
        y: p.y - 0.42,
        vy: -0.8,
        text: '摸金 +1',
        color: '#ffd24c',
        scale: 0.95,
        isBun: true,
        life: 0.85,
        maxLife: 0.85,
      });
    }
    if (srcHero) {
      grantHeroXp(state, srcHero, HERO_KILL_XP);
      // 点钢枪：每次击杀叠加 +3% 攻击与 +3% 攻速（最多 15 层）
      if (srcWpn?.def.killStackBonus && srcWpn.def.killStackMax) {
        const nextStacks = Math.min(srcWpn.def.killStackMax, (srcHero.killStacks ?? 0) + 1);
        srcHero.killStacks = nextStacks;
        state.sides[srcHero.side].weaponKillStacks[srcHero.name] = nextStacks;
      }
      // 青龙偃月刀：击杀触发 1.8 格青龙刀气溅射（75% 攻击力）
      if (!isSplash && srcWpn?.def.killCleaveRadius && srcWpn.def.killCleaveDmgMult) {
        const cleaveR = srcWpn.def.killCleaveRadius;
        const splashDmg = getHeroEffectiveAtk(state, srcHero) * srcWpn.def.killCleaveDmgMult;
        state.effects.push({
          id: allocId(state),
          kind: 'blade_cleave',
          x: p.x,
          y: p.y,
          angle: hitAngle ?? 0,
          radius: cleaveR,
          color: '#10b981',
          life: 0.36,
          maxLife: 0.36,
          skillId: srcHero.skillId,
        });
        for (const other of state.enemies) {
          if (other.id === e.id || other.side !== e.side || other.hp <= 0) continue;
          const op = enemyPos(map, other);
          if (Math.hypot(op.x - p.x, op.y - p.y) <= cleaveR) {
            damageEnemy(
              state,
              map,
              other,
              splashDmg,
              false,
              srcHero.id,
              Math.atan2(op.y - p.y, op.x - p.x),
              rng,
              true,
            );
          }
        }
      }
    }
    state.texts.push({
      id: allocId(state),
      x: p.x,
      y: p.y - 0.1,
      vy: -0.75,
      text: `+${e.reward}`,
      color: '#fff8e7',
      scale: 0.9,
      isBun: true,
      life: 0.72,
      maxLife: 0.72,
    });
    state.effects.push({
      id: allocId(state),
      kind: 'inkSplatter',
      x: p.x,
      y: p.y,
      angle: e.hitAngle,
      radius: e.isBoss ? 1.15 : 0.55,
      color: e.isBoss ? '#7f1d1d' : '#2c2f2d',
      life: 0.55,
      maxLife: 0.55,
    });
    emitSfx(state, { kind: 'enemyKill', side: e.side, isBoss: e.isBoss });
    if (e.isBoss) {
      state.screenShake = Math.max(state.screenShake, 0.35);
      state.effects.push({
        id: allocId(state),
        kind: 'ring',
        x: p.x,
        y: p.y,
        radius: 1.9,
        color: '#f2b824',
        life: 0.55,
        maxLife: 0.55,
      });
      if (e.side === 'bottom') {
        state.banner = {
          title: '斩将大捷',
          sub: `击溃「${e.char}」+${e.reward}包子`,
          color: '#f2b824',
          timer: 1.55,
          maxTimer: 1.55,
          gx: p.x,
          gy: p.y,
        };
      }
    }
    return true;
  }
  return false;
}

function triggerHeroSkill(
  state: GameState,
  map: MapDef,
  h: HeroUnit,
  rng: RngFn = Math.random,
): boolean {
  const sideEnemies = state.enemies.filter((e) => e.side === h.side && e.hp > 0);
  if (sideEnemies.length === 0 && h.skillId !== 'liubei') return false;

  const res = resolveHeroPair(h.leftChar, h.rightChar);
  if (!res) return false;
  const dmgMult = sideDamageMult(state, h.side);
  const eqWpn = getHeroEquippedWeapon(state, h.side, h.name);
  const aoeMult = eqWpn?.def.aoeMult ?? 1;
  const ccMult = eqWpn?.def.ccMult ?? 1;
  const stackMult = eqWpn?.def.killStackBonus
    ? 1 + (h.killStacks ?? 0) * eqWpn.def.killStackBonus
    : 1;
  const base = (heroDamage(res.baseDamage, h.level) + (eqWpn?.bonusAtk ?? 0)) * dmgMult * stackMult;
  const weaponBonus = res.weaponAtk * h.level * dmgMult;
  const hx = h.c + 1;
  const hy = h.r + 0.5;
  h.skillFlash = 1;
  h.morph = 1;
  grantHeroXp(state, h, HERO_ATTACK_XP * 2);

  // 丈八蛇矛：施放大招后，该武将所有灵蛇进入 4 秒狂暴（攻速 ×2）
  if (eqWpn?.def.spawnsSpiritSnakes) {
    syncSpiritSnakes(state);
    for (const sn of state.spiritSnakes) {
      if (sn.heroId === h.id) {
        sn.enraged = true;
        sn.enrageTimer = Math.max(sn.enrageTimer, 4.0);
      }
    }
  }

  switch (h.skillId) {
    case 'zhaoyun': {
      // 七进七出：最多 7 次连续银枪穿刺（敌人不足 7 只时可折返追击存活敌人/Boss）
      const sorted = [...sideEnemies].sort((a, b) => b.pathDist - a.pathDist);
      let prevX = hx;
      let prevY = hy;
      let hits = 0;
      let cursor = 0;
      while (hits < 7) {
        const alive = sorted.filter((e) => e.hp > 0);
        if (alive.length === 0) break;
        const target = alive[cursor % alive.length];
        const p = enemyPos(map, target);
        const ang = Math.atan2(p.y - prevY, p.x - prevX);
        state.effects.push({
          id: allocId(state),
          kind: 'dashLine',
          x: prevX,
          y: prevY,
          x2: p.x,
          y2: p.y,
          angle: ang,
          color: '#e8f6ff',
          life: 0.4,
          maxLife: 0.4,
          skillId: 'zhaoyun',
        });
        state.effects.push({
          id: allocId(state),
          kind: 'hitSpark',
          x: p.x,
          y: p.y,
          angle: ang,
          radius: 0.65,
          color: '#bae6fd',
          life: 0.24,
          maxLife: 0.24,
          skillId: 'zhaoyun',
        });
        damageEnemy(state, map, target, base * 1.45 + weaponBonus, false, h.id, ang, rng);
        prevX = p.x;
        prevY = p.y;
        hits += 1;
        cursor += 1;
      }
      if (hits === 0) return false;
      return true;
    }

    case 'guanyu': {
      // 青龙斩：对血量最高敌人劈出大范围青色月牙刀气 + 击退 + 血量 <25% 目标 +40% 斩杀增伤
      const target = [...sideEnemies].sort((a, b) => b.hp - a.hp)[0];
      const tp = enemyPos(map, target);
      const ang = Math.atan2(tp.y - hy, tp.x - hx);
      h.aimAngle = ang;
      state.effects.push({
        id: allocId(state),
        kind: 'slashArc',
        x: tp.x,
        y: tp.y,
        angle: ang,
        radius: 2.0,
        color: '#2dd4bf',
        life: 0.44,
        maxLife: 0.44,
        skillId: 'guanyu',
      });
      for (const e of sideEnemies) {
        const p = enemyPos(map, e);
        if (Math.hypot(p.x - tp.x, p.y - tp.y) <= 2.0) {
          const execMult = e.hp / e.maxHp < 0.25 ? 1.4 : 1.0;
          damageEnemy(
            state,
            map,
            e,
            (base * 2.5 + weaponBonus) * aoeMult * execMult,
            false,
            h.id,
            ang,
            rng,
          );
          if (e.hp > 0) applyKnockback(e, 0.75, 0.25);
        }
      }
      state.screenShake = Math.max(state.screenShake, 0.22);
      return true;
    }

    case 'zhangfei': {
      // 当阳大喝：2.5 格声波范围伤害 + 2.0s 真眩晕（Boss 0.85s）+ 击退 + 减速
      const target = [...sideEnemies].sort((a, b) => b.pathDist - a.pathDist)[0];
      const tp = enemyPos(map, target);
      const ang = Math.atan2(tp.y - hy, tp.x - hx);
      h.aimAngle = ang;
      state.effects.push({
        id: allocId(state),
        kind: 'sonicWave',
        x: tp.x,
        y: tp.y,
        radius: 2.5,
        color: '#f5b82e',
        life: 0.48,
        maxLife: 0.48,
        skillId: 'zhangfei',
      });
      for (const e of sideEnemies) {
        const p = enemyPos(map, e);
        if (Math.hypot(p.x - tp.x, p.y - tp.y) <= 2.5 || Math.hypot(p.x - hx, p.y - hy) <= 2.5) {
          damageEnemy(state, map, e, (base * 1.8 + weaponBonus) * aoeMult, false, h.id, ang, rng);
          if (e.hp > 0) {
            applyStun(e, 2.0 * ccMult, 0.85 * ccMult);
            applyKnockback(e, 0.65, 0.25);
            e.slowTimer = Math.max(e.slowTimer, 2.0 * ccMult);
          }
        }
      }
      state.texts.push({
        id: allocId(state),
        x: hx,
        y: hy - 0.5,
        vy: -0.7,
        text: '喝!',
        color: '#ffd24c',
        scale: 1.35,
        life: 0.65,
        maxLife: 0.65,
      });
      state.screenShake = Math.max(state.screenShake, 0.2);
      return true;
    }

    case 'huangzhong': {
      // 万箭齐发：对全场最多 20 名敌人降下火焰箭雨（flameRain）+ 灼烧 3s + 击退
      const targets = [...sideEnemies].sort((a, b) => b.pathDist - a.pathDist).slice(0, 20);
      for (const e of targets) {
        const p = enemyPos(map, e);
        const ang = Math.atan2(p.y - hy, p.x - hx);
        state.effects.push({
          id: allocId(state),
          kind: 'flameRain',
          x: hx,
          y: hy,
          x2: p.x,
          y2: p.y,
          angle: ang,
          radius: 0.75,
          color: '#ff7b00',
          life: 0.46,
          maxLife: 0.46,
          skillId: 'huangzhong',
        });
        damageEnemy(state, map, e, base * 1.75 + weaponBonus, false, h.id, ang, rng);
        if (e.hp > 0) {
          e.burnTimer = Math.max(e.burnTimer, 3.0);
          e.burnDps = Math.max(e.burnDps, base * 0.55);
          applyKnockback(e, 0.35, 0.12);
        }
      }
      state.texts.push({
        id: allocId(state),
        x: hx,
        y: hy - 0.5,
        vy: -0.7,
        text: '万箭!',
        color: '#ff9d2e',
        scale: 1.2,
        life: 0.75,
        maxLife: 0.75,
      });
      state.screenShake = Math.max(state.screenShake, 0.2);
      return true;
    }

    case 'liubei': {
      // 仁德圣剑：2.4 格大范围 1.4s 眩晕（Boss 0.65s）+ 全队攻速 +25% (3.5s) + 赠送 2 包子
      const s = state.sides[h.side];
      applyTeamHaste(s, 1.25, 3.5);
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
        skillId: 'liubei',
      });
      if (sideEnemies.length > 0) {
        const lead = [...sideEnemies].sort((a, b) => b.pathDist - a.pathDist)[0];
        const tp = enemyPos(map, lead);
        const ang = Math.atan2(tp.y - hy, tp.x - hx);
        state.effects.push({
          id: allocId(state),
          kind: 'ring',
          x: tp.x,
          y: tp.y,
          radius: 2.4,
          color: '#34d399',
          life: 0.45,
          maxLife: 0.45,
          skillId: 'liubei',
        });
        for (const e of sideEnemies) {
          if (Math.hypot(enemyPos(map, e).x - tp.x, enemyPos(map, e).y - tp.y) <= 2.4) {
            damageEnemy(state, map, e, (base * 1.3 + weaponBonus) * aoeMult, false, h.id, ang, rng);
            if (e.hp > 0) applyStun(e, 1.4 * ccMult, 0.65 * ccMult);
          }
        }
      }
      state.texts.push({
        id: allocId(state),
        x: hx,
        y: hy - 0.5,
        vy: -0.8,
        text: '仁德!',
        color: '#6ee7b7',
        scale: 1.15,
        life: 0.8,
        maxLife: 0.8,
      });
      return true;
    }

    case 'machao': {
      // 锦骑破阵：聚焦血量最高威胁的 3 连雷枪破甲爆发（弱化群体硬控，突出张飞/刘备群控定位）
      const topThreats = [...sideEnemies].sort((a, b) => b.hp - a.hp);
      if (topThreats.length === 0) return false;
      for (let i = 0; i < 3; i++) {
        const alive = topThreats.filter((e) => e.hp > 0);
        if (alive.length === 0) break;
        const e = alive[i % alive.length];
        const p = enemyPos(map, e);
        const ang = Math.atan2(p.y - hy, p.x - hx);
        state.effects.push({
          id: allocId(state),
          kind: 'lightning',
          x: hx,
          y: hy,
          x2: p.x,
          y2: p.y,
          angle: ang,
          color: '#60d5ff',
          life: 0.36,
          maxLife: 0.36,
          skillId: 'machao',
        });
        e.armorShredTimer = Math.max(e.armorShredTimer ?? 0, 4.0);
        damageEnemy(state, map, e, base * 2.15 + weaponBonus, false, h.id, ang, rng);
        if (e.hp > 0) {
          if (i === 0) applyStun(e, 0.35 * ccMult, 0.2 * ccMult);
          e.slowTimer = Math.max(e.slowTimer, 1.0 * ccMult);
        }
      }
      return true;
    }

    // ---------- 6 位紫将独立技能 ----------
    case 'guanping': {
      // 三尖刀气：宽幅月牙刀气斩击 + 击退 + 0.8s 小眩晕（张飞下位控场定位，不再提供全队攻速）
      const target = [...sideEnemies].sort((a, b) => b.pathDist - a.pathDist)[0];
      const tp = enemyPos(map, target);
      const ang = Math.atan2(tp.y - hy, tp.x - hx);
      h.aimAngle = ang;
      state.effects.push({
        id: allocId(state),
        kind: 'crescent_wave',
        x: hx,
        y: hy,
        x2: tp.x,
        y2: tp.y,
        angle: ang,
        radius: 2.1,
        color: '#b47cff',
        life: 0.42,
        maxLife: 0.42,
        skillId: 'guanping',
      });
      state.effects.push({
        id: allocId(state),
        kind: 'slashArc',
        x: tp.x,
        y: tp.y,
        angle: ang,
        radius: 2.1,
        color: '#b47cff',
        life: 0.4,
        maxLife: 0.4,
        skillId: 'guanping',
      });
      for (const e of sideEnemies) {
        if (Math.hypot(enemyPos(map, e).x - tp.x, enemyPos(map, e).y - tp.y) <= 2.1) {
          damageEnemy(state, map, e, (base * 1.7 + weaponBonus) * aoeMult, false, h.id, ang, rng);
          if (e.hp > 0) {
            applyKnockback(e, 0.55, 0.2);
            applyStun(e, 0.8 * ccMult, 0.35 * ccMult);
          }
        }
      }
      return true;
    }

    case 'zhangbao': {
      // 蛇矛贯穿：多段穿透长矛冲刺 + 减速 1.2s
      const targets = [...sideEnemies].sort((a, b) => b.pathDist - a.pathDist).slice(0, 4);
      let prevX = hx;
      let prevY = hy;
      for (const e of targets) {
        const p = enemyPos(map, e);
        const ang = Math.atan2(p.y - prevY, p.x - prevX);
        state.effects.push({
          id: allocId(state),
          kind: 'dashLine',
          x: prevX,
          y: prevY,
          x2: p.x,
          y2: p.y,
          angle: ang,
          color: '#a855f7',
          life: 0.36,
          maxLife: 0.36,
          skillId: 'zhangbao',
        });
        state.effects.push({
          id: allocId(state),
          kind: 'spearLunge',
          x: p.x,
          y: p.y,
          angle: ang,
          radius: 0.85,
          color: '#c084fc',
          life: 0.24,
          maxLife: 0.24,
          skillId: 'zhangbao',
        });
        damageEnemy(state, map, e, base * 1.55 + weaponBonus, false, h.id, ang, rng);
        if (e.hp > 0) e.slowTimer = Math.max(e.slowTimer, 1.2 * ccMult);
        prevX = p.x;
        prevY = p.y;
      }
      return true;
    }

    case 'guanxing': {
      // 疾风刺：高速斩刺 + 0.9s 眩晕
      const target = [...sideEnemies].sort((a, b) => b.pathDist - a.pathDist)[0];
      const tp = enemyPos(map, target);
      const ang = Math.atan2(tp.y - hy, tp.x - hx);
      h.aimAngle = ang;
      state.effects.push({
        id: allocId(state),
        kind: 'slashArc',
        x: tp.x,
        y: tp.y,
        angle: ang,
        radius: 1.55,
        color: '#a78bfa',
        life: 0.34,
        maxLife: 0.34,
        skillId: 'guanxing',
      });
      state.effects.push({
        id: allocId(state),
        kind: 'hitSpark',
        x: tp.x,
        y: tp.y,
        angle: ang,
        radius: 0.8,
        color: '#ddd6fe',
        life: 0.26,
        maxLife: 0.26,
        skillId: 'guanxing',
      });
      for (const e of sideEnemies) {
        if (Math.hypot(enemyPos(map, e).x - tp.x, enemyPos(map, e).y - tp.y) <= 1.55) {
          damageEnemy(state, map, e, (base * 1.6 + weaponBonus) * aoeMult, false, h.id, ang, rng);
          if (e.hp > 0) applyStun(e, 0.9 * ccMult, 0.35 * ccMult);
        }
      }
      return true;
    }

    case 'zhangyi': {
      // 稳阵跳劈：范围重劈 + 击退 (0.6 / Boss 0.2)
      const target = [...sideEnemies].sort((a, b) => b.pathDist - a.pathDist)[0];
      const tp = enemyPos(map, target);
      const ang = Math.atan2(tp.y - hy, tp.x - hx);
      h.aimAngle = ang;
      state.effects.push({
        id: allocId(state),
        kind: 'slashArc',
        x: tp.x,
        y: tp.y,
        angle: ang,
        radius: 1.65,
        color: '#c084fc',
        life: 0.38,
        maxLife: 0.38,
        skillId: 'zhangyi',
      });
      for (const e of sideEnemies) {
        if (Math.hypot(enemyPos(map, e).x - tp.x, enemyPos(map, e).y - tp.y) <= 1.65) {
          damageEnemy(state, map, e, (base * 1.7 + weaponBonus) * aoeMult, false, h.id, ang, rng);
          if (e.hp > 0) applyKnockback(e, 0.6, 0.2);
        }
      }
      return true;
    }

    case 'huanggai': {
      // 苦肉火攻：烈焰弹雨 + 火环爆发 + 强力灼烧 3.0s
      const target = [...sideEnemies].sort((a, b) => b.pathDist - a.pathDist)[0];
      const tp = enemyPos(map, target);
      const ang = Math.atan2(tp.y - hy, tp.x - hx);
      state.effects.push({
        id: allocId(state),
        kind: 'flameRain',
        x: hx,
        y: hy,
        x2: tp.x,
        y2: tp.y,
        angle: ang,
        radius: 1.1,
        color: '#ff6b35',
        life: 0.4,
        maxLife: 0.4,
        skillId: 'huanggai',
      });
      state.effects.push({
        id: allocId(state),
        kind: 'ring',
        x: tp.x,
        y: tp.y,
        radius: 1.85,
        color: '#ff6b35',
        life: 0.42,
        maxLife: 0.42,
        skillId: 'huanggai',
      });
      for (const e of sideEnemies) {
        if (Math.hypot(enemyPos(map, e).x - tp.x, enemyPos(map, e).y - tp.y) <= 1.85) {
          damageEnemy(state, map, e, (base * 1.45 + weaponBonus) * aoeMult, false, h.id, ang, rng);
          if (e.hp > 0) {
            e.burnTimer = Math.max(e.burnTimer, 3.0);
            e.burnDps = Math.max(e.burnDps, base * 0.5);
          }
        }
      }
      return true;
    }

    case 'huangzu': {
      // 江夏乱箭：5 支紫羽跟踪箭齐射 + 短暂减速 1.0s
      const sorted = [...sideEnemies].sort((a, b) => b.pathDist - a.pathDist);
      for (let i = 0; i < 5; i++) {
        const e = sorted[i % sorted.length];
        const p = enemyPos(map, e);
        const spread = (i - 2) * 0.08;
        const ang = Math.atan2(p.y - hy, p.x - hx) + spread;
        state.projectiles.push({
          id: allocId(state),
          side: h.side,
          kind: 'arrow',
          x: hx,
          y: hy,
          vx: Math.cos(ang) * 12.2,
          vy: Math.sin(ang) * 12.2,
          angle: ang,
          targetId: e.id,
          damage: base * 1.25 + weaponBonus,
          life: 0.95,
          maxLife: 0.95,
          pierce: 1,
          hitIds: [],
          slowSec: 1.0 * ccMult,
          sourceHeroId: h.id,
          color: '#9c5be8',
        });
      }
      return true;
    }

    default:
      return false;
  }
}

function stepGameOnce(
  state: GameState,
  dt: number,
  map: MapDef,
  onAiThink?: (state: GameState, side: Side, map: MapDef, rng: RngFn) => void,
  rng: RngFn = Math.random,
): void {
  if (state.paused || state.winner) return;
  state.time += dt;
  state.screenShake = Math.max(0, state.screenShake - dt * 1.8);
  if (state.toast) {
    state.toast.timer -= dt;
    if (state.toast.timer <= 0) state.toast = null;
  }
  if (state.banner) {
    state.banner.timer -= dt;
    if (state.banner.timer <= 0) state.banner = null;
  }
  if (state.opponentNotice) {
    state.opponentNotice.timer -= dt;
    if (state.opponentNotice.timer <= 0) state.opponentNotice = null;
  }

  const topLen = getPathLength(map, 'top');
  const botLen = getPathLength(map, 'bottom');

  for (const side of ['top', 'bottom'] as Side[]) {
    const s = state.sides[side];
    if (s.recruitAnimTimer > 0) {
      s.recruitAnimTimer = Math.max(0, s.recruitAnimTimer - dt);
    }
    if (s.hasteTimer > 0) {
      s.hasteTimer = Math.max(0, s.hasteTimer - dt);
      if (s.hasteTimer === 0) s.hasteMult = 1;
    }
    if (s.intimidateTimer > 0) {
      s.intimidateTimer = Math.max(0, s.intimidateTimer - dt);
    }
    if (s.inkSlowTimer > 0) {
      s.inkSlowTimer = Math.max(0, s.inkSlowTimer - dt);
    }
    if (s.gudingBunCd > 0) {
      s.gudingBunCd = Math.max(0, s.gudingBunCd - dt);
    }
    if (state.phase === 'battle') {
      for (const tid of TACTICAL_IDS) {
        if (state.features.tacticals.includes(tid) && s.tacticals[tid] > 0) {
          s.tacticals[tid] = Math.max(0, s.tacticals[tid] - dt);
        }
      }
      // 洛阳铲：战斗中每 60 秒自动生成 1 把铁铲入营帐（营帐满时自动开垦 1 格最优暗格）
      if (side === 'bottom' && hasSideRelic(s, 'luoyang_shovel')) {
        if (s.luoyangShovelTimer <= 0) s.luoyangShovelTimer = LUOYANG_SHOVEL_INTERVAL_SEC;
        s.luoyangShovelTimer -= dt;
        if (s.luoyangShovelTimer <= 0) {
          s.luoyangShovelTimer = LUOYANG_SHOVEL_INTERVAL_SEC;
          const emptyIdx = s.bench.findIndex((b) => b === null);
          if (emptyIdx !== -1) {
            s.bench[emptyIdx] = makeShovel(state);
            setToast(state, '洛阳铲：获得 1 把铁铲');
            emitSfx(state, { kind: 'recruit', side: 'bottom' });
          } else {
            const bestLocked = pickBestLockedCellForGoldShovel(state, 'bottom', map);
            if (bestLocked) {
              bestLocked.kind = 'unlocked';
              bestLocked.unlockPop = 1;
              bestLocked.digTimer = SHOVEL_DIG_DURATION_SEC;
              bestLocked.digDuration = SHOVEL_DIG_DURATION_SEC;
              state.effects.push({
                id: allocId(state),
                kind: 'shovelDig',
                x: bestLocked.c + 0.5,
                y: bestLocked.r + 0.5,
                radius: 0.9,
                color: '#9a8466',
                life: SHOVEL_DIG_DURATION_SEC,
                maxLife: SHOVEL_DIG_DURATION_SEC,
              });
              emitSfx(state, { kind: 'shovelDig', side: 'bottom' });
            }
          }
        }
      }
    }
    s.goalHitFlash = Math.max(0, s.goalHitFlash - dt * 2.5);
    if (s.speechBubble) {
      s.speechBubble.timer -= dt;
      if (s.speechBubble.timer <= 0) s.speechBubble = null;
    }
  }

  // 开局过场：阿斗沿外圈道路跑到终点安全位（期间玩家和 AI 可以同时征兵布阵）
  let spawnedThisStep = false;
  if (state.phase === 'opening') {
    for (const side of ['top', 'bottom'] as Side[]) {
      const s = state.sides[side];
      const maxLen = side === 'top' ? topLen : botLen;
      if (!s.adouArrived) {
        s.adouDist = Math.min(maxLen, s.adouDist + ADOU_RUN_SPEED * dt);
        if (s.adouDist >= maxLen) {
          s.adouArrived = true;
        }
      }
    }
    if (state.sides.top.adouArrived && state.sides.bottom.adouArrived) {
      state.phase = 'battle';
      state.waveTimer = 0.6;
    }
  } else {
    // 正式战斗波次推进
    if (state.spawnQueue.length > 0) {
      state.spawnElapsed += dt;
      while (state.spawnQueue.length > 0 && state.spawnQueue[0].delay <= state.spawnElapsed) {
        const entry = state.spawnQueue.shift()!;
        spawnEnemyForSide(state, 'top', entry);
        spawnEnemyForSide(state, 'bottom', entry);
        spawnedThisStep = true;
        if (entry.isBoss) {
          emitSfx(state, { kind: 'bossSpawn', isBoss: true });
          state.banner = {
            title: 'Boss来袭',
            sub: `强敌「${entry.char}」压境`,
            color: '#c83e2b',
            timer: 1.6,
            maxTimer: 1.6,
          };
        }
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
  }

  // 出怪木门开合进度：刷怪瞬时全开 (1)，队列未空时维持敞开 (>= 0.55)，队列清空后平滑闭合到 0
  if (!spawnedThisStep) {
    for (const side of ['top', 'bottom'] as Side[]) {
      const s = state.sides[side];
      if (state.spawnQueue.length > 0) {
        s.spawnGateOpen = Math.max(0.55, s.spawnGateOpen - dt * 1.8);
      } else if (s.spawnGateOpen > 0) {
        s.spawnGateOpen = Math.max(0, s.spawnGateOpen - dt * 1.8);
      }
    }
  }

  // 更新地块动画（解锁弹起 + 立铲挖掘进度）
  for (let r = 0; r < BOARD_ROWS; r++) {
    for (let c = 0; c < BOARD_COLS; c++) {
      const cell = state.cells[r][c];
      if (cell.unlockPop > 0) cell.unlockPop = Math.max(0, cell.unlockPop - dt * 3.5);
      if (cell.digTimer > 0) cell.digTimer = Math.max(0, cell.digTimer - dt);
    }
  }

  // 敌军移动、眩晕、灼烧与受击后坐力衰减
  let topDanger = false;
  let botDanger = false;

  for (const e of state.enemies) {
    if (e.hp <= 0) continue;
    e.hitFlash = Math.max(0, e.hitFlash - dt * 5);
    e.recoil = Math.max(0, e.recoil - dt * 6);
    if (e.stunTimer > 0) e.stunTimer = Math.max(0, e.stunTimer - dt);
    if (e.slowTimer > 0) e.slowTimer = Math.max(0, e.slowTimer - dt);
    if (e.surgeTimer && e.surgeTimer > 0) e.surgeTimer = Math.max(0, e.surgeTimer - dt);
    if (e.armorShredTimer && e.armorShredTimer > 0) {
      e.armorShredTimer = Math.max(0, e.armorShredTimer - dt);
    }
    if (e.minionHasteTimer && e.minionHasteTimer > 0) {
      e.minionHasteTimer = Math.max(0, e.minionHasteTimer - dt);
    }
    if (e.burnTimer > 0) {
      e.burnTimer = Math.max(0, e.burnTimer - dt);
      e.burnTick += dt;
      if (e.burnTick >= 0.5) {
        e.burnTick -= 0.5;
        damageEnemy(state, map, e, e.burnDps * 0.5, true, undefined, undefined, rng);
        if (e.hp <= 0) continue;
      }
    }

    // Boss 专属特质周期触发（妖术 / 疾驰 / 无双）
    if (e.isBoss && e.bossTrait && e.bossTrait !== 'tanky') {
      if (e.traitTimer === undefined) e.traitTimer = BOSS_TRAIT_CD[e.bossTrait];
      e.traitTimer -= dt;
      if (e.traitTimer <= 0) {
        const bp = enemyPos(map, e);
        if (e.bossTrait === 'mystic') {
          e.traitTimer = BOSS_TRAIT_CD.mystic;
          e.hp = Math.min(e.maxHp, e.hp + e.maxHp * 0.06);
          e.surgeTimer = Math.max(e.surgeTimer ?? 0, 1.4);
          state.effects.push({
            id: allocId(state),
            kind: 'ring',
            x: bp.x,
            y: bp.y,
            radius: 1.35,
            color: '#c084fc',
            life: 0.45,
            maxLife: 0.45,
          });
          // 张角妖术：同时令同场己方侧所有小兵移速 +28%（持续 3.5 秒）
          if (e.char === '张角') {
            for (const ally of state.enemies) {
              if (ally.side === e.side && !ally.isBoss && ally.hp > 0) {
                ally.minionHasteTimer = Math.max(ally.minionHasteTimer ?? 0, 3.5);
              }
            }
            state.effects.push({
              id: allocId(state),
              kind: 'mystic_haste',
              x: bp.x,
              y: bp.y,
              radius: 2.6,
              color: '#a855f7',
              life: 0.55,
              maxLife: 0.55,
            });
          }
          state.texts.push({
            id: allocId(state),
            x: bp.x,
            y: bp.y - 0.35,
            vy: -0.75,
            text: '妖术!',
            color: '#e9d5ff',
            scale: 1.1,
            life: 0.85,
            maxLife: 0.85,
          });
          emitSfx(state, { kind: 'bossSkill', side: e.side, isBoss: true });
        } else if (e.bossTrait === 'brisk') {
          e.traitTimer = BOSS_TRAIT_CD.brisk;
          e.surgeTimer = Math.max(e.surgeTimer ?? 0, 1.25);
          state.effects.push({
            id: allocId(state),
            kind: 'dust',
            x: bp.x,
            y: bp.y,
            radius: 1.0,
            color: '#d8c9b0',
            life: 0.42,
            maxLife: 0.42,
          });
          state.texts.push({
            id: allocId(state),
            x: bp.x,
            y: bp.y - 0.35,
            vy: -0.75,
            text: '疾驰!',
            color: '#fde68a',
            scale: 1.1,
            life: 0.85,
            maxLife: 0.85,
          });
          emitSfx(state, { kind: 'bossSkill', side: e.side, isBoss: true });
        } else if (e.bossTrait === 'warlord') {
          e.traitTimer = BOSS_TRAIT_CD.warlord;
          state.sides[e.side].intimidateTimer = Math.max(state.sides[e.side].intimidateTimer, 1.8);
          state.effects.push({
            id: allocId(state),
            kind: 'sonicWave',
            x: bp.x,
            y: bp.y,
            radius: 2.3,
            color: '#dc2626',
            life: 0.5,
            maxLife: 0.5,
          });
          state.texts.push({
            id: allocId(state),
            x: bp.x,
            y: bp.y - 0.35,
            vy: -0.75,
            text: '无双!',
            color: '#f87171',
            scale: 1.2,
            life: 0.9,
            maxLife: 0.9,
          });
          emitSfx(state, { kind: 'bossSkill', side: e.side, isBoss: true });
        }
      }
    }

    const stunned = e.stunTimer > 0;
    if (!stunned) {
      e.wobblePhase += dt * (e.isBoss ? 5 : 9);
    }
    const surgeMult =
      (e.surgeTimer ?? 0) > 0
        ? e.bossTrait === 'brisk'
          ? 1.45
          : e.bossTrait === 'mystic'
            ? 1.22
            : 1
        : 1;
    const mudMult =
      e.side === 'bottom' && hasSideRelic(state.sides.bottom, 'mire_mud') ? 0.88 : 1;
    const throttleMult =
      e.side === 'bottom' && hasSideRelic(state.sides.bottom, 'full_throttle') ? 1.3 : 1;
    const mysticMinionMult = (e.minionHasteTimer ?? 0) > 0 ? 1.28 : 1;
    const spd = stunned
      ? 0
      : e.speed * (e.slowTimer > 0 ? 0.55 : 1) * surgeMult * mudMult * throttleMult * mysticMinionMult;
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
      const gp = samplePath(map, e.side, maxLen);
      const heartBreakCount = Math.max(1, lost);
      for (let i = 0; i < heartBreakCount; i++) {
        state.effects.push({
          id: allocId(state),
          kind: 'heartBreak',
          x: gp.x + (i - (heartBreakCount - 1) / 2) * 0.28,
          y: gp.y - 0.35 - (i % 2) * 0.12,
          radius: 0.72,
          color: '#d93829',
          life: 0.5,
          maxLife: 0.5,
        });
      }
      state.texts.push({
        id: allocId(state),
        x: gp.x,
        y: gp.y - 0.15,
        vy: -0.65,
        text: '砰!',
        color: '#fff8e7',
        scale: 1.32,
        life: 0.55,
        maxLife: 0.55,
      });
      emitSfx(state, { kind: 'adouHit', side: e.side, isBoss: e.isBoss });
      if (lost > 0 && HEART_LOSS_BUN_BONUS > 0) {
        const bonus = lost * HEART_LOSS_BUN_BONUS;
        s.buns += bonus;
        s.speechBubble = { text: '快拿去招兵买马', timer: 1.8 };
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
      if (lost > 0 && e.side === 'bottom' && !s.xumingBonusUsed && hasSideRelic(s, 'xuming_dan')) {
        s.xumingBonusUsed = true;
        s.buns += 6;
        state.texts.push({
          id: allocId(state),
          x: gp.x,
          y: gp.y - 0.85,
          vy: -0.7,
          text: '续命丹 +6',
          color: '#ff9e8a',
          scale: 1.05,
          isBun: true,
          life: 1.15,
          maxLife: 1.15,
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

  // 道路陷阱更新与触发（捕获经过的敌军并定身，耗尽次数或寿命后消失）
  if (state.traps.length > 0) {
    for (const trap of state.traps) {
      trap.life -= dt;
      if (trap.life <= 0 || trap.charges <= 0) continue;
      for (const e of state.enemies) {
        if (e.side !== trap.side || e.hp <= 0 || trap.charges <= 0) continue;
        if (trap.caughtIds.includes(e.id)) continue;
        if (Math.abs(e.pathDist - trap.pathDist) <= 0.45) {
          const extraTrapStun =
            trap.side === 'bottom' && hasSideRelic(state.sides.bottom, 'mire_mud') ? 0.8 : 0;
          applyStun(e, TRAP_STUN_SEC + extraTrapStun, TRAP_BOSS_STUN_SEC + extraTrapStun);
          trap.caughtIds.push(e.id);
          trap.charges -= 1;
          const tp = enemyPos(map, e);
          state.effects.push({
            id: allocId(state),
            kind: 'dust',
            x: tp.x,
            y: tp.y,
            radius: 0.9,
            color: '#8a7f70',
            life: 0.42,
            maxLife: 0.42,
          });
          state.texts.push({
            id: allocId(state),
            x: tp.x,
            y: tp.y - 0.3,
            vy: -0.75,
            text: '陷落!',
            color: '#e5e7eb',
            scale: 1.05,
            life: 0.85,
            maxLife: 0.85,
          });
        }
      }
    }
    state.traps = state.traps.filter((t) => t.charges > 0 && t.life > 0);
  }

  // 宝物「陨石」：每波开战 3 秒后天降陨石，重创我方战区前排最多 3 名敌军（22% 最大生命伤害 + 眩晕 0.9s）
  const botRelicSide = state.sides.bottom;
  if (
    state.phase === 'battle' &&
    state.wave > 0 &&
    state.spawnElapsed >= 3.0 &&
    botRelicSide.meteorWaveFired < state.wave &&
    hasSideRelic(botRelicSide, 'meteor_stone')
  ) {
    const botLeading = state.enemies
      .filter((e) => e.side === 'bottom' && e.hp > 0)
      .sort((a, b) => b.pathDist - a.pathDist)
      .slice(0, 3);
    if (botLeading.length > 0) {
      botRelicSide.meteorWaveFired = state.wave;
      for (const target of botLeading) {
        const tp = enemyPos(map, target);
        state.effects.push({
          id: allocId(state),
          kind: 'flameRain',
          x: tp.x - 0.8,
          y: Math.max(0.4, tp.y - 2.6),
          x2: tp.x,
          y2: tp.y,
          angle: Math.atan2(2.6, 0.8),
          radius: 0.9,
          color: '#ef4444',
          life: 0.5,
          maxLife: 0.5,
        });
        state.effects.push({
          id: allocId(state),
          kind: 'ring',
          x: tp.x,
          y: tp.y,
          radius: 1.25,
          color: '#f97316',
          life: 0.45,
          maxLife: 0.45,
        });
        const meteorDmg = Math.max(4, Math.round(target.maxHp * 0.22));
        damageEnemy(state, map, target, meteorDmg, false, undefined, Math.PI / 2, rng);
        if (target.hp > 0) {
          applyStun(target, 0.9, 0.9);
        }
      }
      const leadPos = enemyPos(map, botLeading[0]);
      state.texts.push({
        id: allocId(state),
        x: leadPos.x,
        y: leadPos.y - 0.55,
        vy: -0.75,
        text: '陨石天降!',
        color: '#ff9d2e',
        scale: 1.2,
        life: 0.95,
        maxLife: 0.95,
      });
      state.screenShake = Math.max(state.screenShake, 0.25);
      emitSfx(state, { kind: 'heroSkill', side: 'bottom', rarity: 'gold' });
    }
  }

  state.enemies = state.enemies.filter((e) => e.hp > 0);

  // 胜负判定
  if (state.sides.top.hearts <= 0 && state.sides.bottom.hearts <= 0) {
    state.winner = 'bottom';
    emitSfx(state, { kind: 'win', side: 'bottom' });
    return;
  }
  if (state.sides.top.hearts <= 0) {
    state.winner = 'bottom';
    emitSfx(state, { kind: 'win', side: 'bottom' });
    return;
  }
  if (state.sides.bottom.hearts <= 0) {
    state.winner = 'top';
    emitSfx(state, { kind: 'lose', side: 'bottom' });
    return;
  }

  // 「农」后排持续产包子（仅在正式战斗阶段产出，受全军攻速/泼墨倍率影响）
  if (state.phase === 'battle') {
    for (let r = 0; r < BOARD_ROWS; r++) {
      for (let c = 0; c < BOARD_COLS; c++) {
        const cell = state.cells[r][c];
        const occ = cell.occupant;
        if (!occ || occ.type !== 'peasant') continue;
        occ.harvestPop = Math.max(0, occ.harvestPop - dt * 3.5);
        if (occ.unitHasteTimer && occ.unitHasteTimer > 0) {
          occ.unitHasteTimer = Math.max(0, occ.unitHasteTimer - dt);
        }
        const unitHaste = (occ.unitHasteTimer ?? 0) > 0 ? (occ.unitHasteMult ?? HASTE_UNIT_MULT) : 1;
        const prodRate = effectiveSideAspdMult(state.sides[cell.owner]) * unitHaste;
        occ.prodTimer -= dt * prodRate;
        if (occ.prodTimer <= 0) {
          state.sides[cell.owner].buns += 1;
          occ.prodTimer = peasantInterval(occ.level);
          occ.harvestPop = 1;
          state.texts.push({
            id: allocId(state),
            x: c + 0.5,
            y: r + 0.25,
            vy: -0.75,
            text: '+1',
            color: '#fff8e7',
            scale: 0.92,
            isBun: true,
            life: 0.72,
            maxLife: 0.72,
          });
          emitSfx(state, { kind: 'bunHarvest', side: cell.owner, level: occ.level });
        }
      }
    }
  }

  // 基础兵种攻击（未合成的金字单字处于睡觉状态，完全不攻击）
  for (let r = 0; r < BOARD_ROWS; r++) {
    for (let c = 0; c < BOARD_COLS; c++) {
      const cell = state.cells[r][c];
      const occ = cell.occupant;
      if (!occ || occ.type !== 'soldier') continue;
      occ.morph = Math.max(0, occ.morph - dt * 4.5);
      if (occ.unitHasteTimer && occ.unitHasteTimer > 0) {
        occ.unitHasteTimer = Math.max(0, occ.unitHasteTimer - dt);
      }
      const unitHaste = (occ.unitHasteTimer ?? 0) > 0 ? (occ.unitHasteMult ?? HASTE_UNIT_MULT) : 1;
      const haste = effectiveSideAspdMult(state.sides[cell.owner]) * unitHaste;
      occ.atkTimer -= dt * haste;

      const ux = c + 0.5;
      const uy = r + 0.5;
      const stat = SOLDIER_STATS[occ.kind];
      const effectiveSoldierRange =
        occ.kind === '弓' &&
        cell.owner === 'bottom' &&
        hasSideRelic(state.sides.bottom, 'far_sight')
          ? stat.range * 1.5
          : stat.range;
      const aimFactor = Math.min(1, dt * 16);

      if (stat.isAoeAll) {
        // 骑：同时攻击周围圆形范围内的所有敌人
        const r2 = stat.range * stat.range;
        const targets: Enemy[] = [];
        for (const e of state.enemies) {
          if (e.side !== cell.owner || e.hp <= 0) continue;
          const ep = enemyPos(map, e);
          const dx = ep.x - ux;
          const dy = ep.y - uy;
          if (dx * dx + dy * dy <= r2) targets.push(e);
        }
        if (targets.length === 0) {
          occ.hasTarget = false;
          continue;
        }
        occ.hasTarget = true;

        const lead = targets.reduce((best, cur) => (cur.pathDist > best.pathDist ? cur : best));
        const lp = enemyPos(map, lead);
        const leadAng = Math.atan2(lp.y - uy, lp.x - ux);
        if (occ.atkTimer > 0) {
          occ.aimAngle = lerpAngle(occ.aimAngle, leadAng, aimFactor);
          continue;
        }

        occ.aimAngle = leadAng;
        occ.morph = 1;
        occ.atkTimer = soldierCooldown(occ.kind, occ.level);
        const dmg = soldierDamage(occ.kind, occ.level) * sideDamageMult(state, cell.owner);

        state.effects.push({
          id: allocId(state),
          kind: 'cavalrySweep',
          x: ux,
          y: uy,
          angle: occ.aimAngle,
          radius: stat.range,
          color: '#1e1c1a',
          life: 0.24,
          maxLife: 0.24,
        });
        const lanceTargets =
          targets.length <= 6
            ? targets
            : [...targets].sort((a, b) => b.pathDist - a.pathDist).slice(0, 6);
        for (const e of lanceTargets) {
          const ep = enemyPos(map, e);
          const dx = ep.x - ux;
          const dy = ep.y - uy;
          state.effects.push({
            id: allocId(state),
            kind: 'spearLunge',
            x: ux,
            y: uy,
            x2: ep.x,
            y2: ep.y,
            angle: Math.atan2(dy, dx),
            radius: Math.hypot(dx, dy),
            color: '#181614',
            life: 0.22,
            maxLife: 0.22,
          });
        }
        emitSfx(state, { kind: 'attack', side: cell.owner, soldierKind: occ.kind, level: occ.level });
        for (const e of targets) {
          const ep = enemyPos(map, e);
          damageEnemy(state, map, e, dmg, false, undefined, Math.atan2(ep.y - uy, ep.x - ux), rng);
        }
      } else {
        const target = findFurthestEnemyInRange(
          state,
          map,
          cell.owner,
          ux,
          uy,
          effectiveSoldierRange,
        );
        if (!target) {
          occ.hasTarget = false;
          continue;
        }
        occ.hasTarget = true;
        const tp = enemyPos(map, target);
        const ang = Math.atan2(tp.y - uy, tp.x - ux);
        if (occ.atkTimer > 0) {
          occ.aimAngle = lerpAngle(occ.aimAngle, ang, aimFactor);
          continue;
        }

        occ.aimAngle = ang;
        occ.morph = 1;
        occ.atkTimer = soldierCooldown(occ.kind, occ.level);
        const dmg = soldierDamage(occ.kind, occ.level) * sideDamageMult(state, cell.owner);

        emitSfx(state, { kind: 'attack', side: cell.owner, soldierKind: occ.kind, level: occ.level });

        if (stat.projSpeed > 0) {
          if (occ.kind === '枪') {
            state.effects.push({
              id: allocId(state),
              kind: 'spearLunge',
              x: ux,
              y: uy,
              angle: ang,
              radius: 0.9,
              color: '#1e1c1a',
              life: 0.18,
              maxLife: 0.18,
            });
          }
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
            life: (effectiveSoldierRange + 0.8) / stat.projSpeed,
            maxLife: (effectiveSoldierRange + 0.8) / stat.projSpeed,
            pierce: stat.pierce,
            hitIds: [],
            color: '#1e1c1a',
          });
        } else {
          // 刀：高伤单体近身斩击
          state.effects.push({
            id: allocId(state),
            kind: 'slashArc',
            x: tp.x,
            y: tp.y,
            angle: ang,
            radius: 0.65,
            color: '#1e1c1a',
            life: 0.2,
            maxLife: 0.2,
          });
          damageEnemy(state, map, target, dmg, false, undefined, ang, rng);
        }
      }
    }
  }

  // 2×1 合体武将普攻与攻速驱动大招
  syncSpiritSnakes(state);
  const hasTopEnemies = state.enemies.some((e) => e.side === 'top' && e.hp > 0);
  const hasBotEnemies = state.enemies.some((e) => e.side === 'bottom' && e.hp > 0);

  for (const h of state.heroes.values()) {
    h.morph = Math.max(0, h.morph - dt * 4);
    h.skillFlash = Math.max(0, h.skillFlash - dt * 1.8);
    if (h.unitHasteTimer && h.unitHasteTimer > 0) {
      h.unitHasteTimer = Math.max(0, h.unitHasteTimer - dt);
    }
    const unitHaste = (h.unitHasteTimer ?? 0) > 0 ? (h.unitHasteMult ?? HASTE_UNIT_MULT) : 1;
    const haste = effectiveSideAspdMult(state.sides[h.side]) * unitHaste;
    h.atkTimer -= dt * haste;

    const eqWpn = getHeroEquippedWeapon(state, h.side, h.name);
    const chargeSpeedMult =
      (eqWpn?.def.skillChargeMult ?? 1) / (eqWpn?.def.skillCdMult ?? 1);
    const sideHasEnemy = h.side === 'top' ? hasTopEnemies : hasBotEnemies;
    if (sideHasEnemy || h.skillId === 'liubei') {
      h.skillCharge = Math.min(
        1,
        h.skillCharge + HERO_SKILL_PASSIVE_CHARGE_PER_SEC * chargeSpeedMult * dt,
      );
    }
    h.skillTimer = Math.max(0, (1 - h.skillCharge) * h.skillCd);

    if (h.skillCharge >= 1) {
      if (triggerHeroSkill(state, map, h, rng)) {
        h.skillCharge = 0;
        h.skillTimer = h.skillCd;
        h.lastSkillId = h.skillId;
        emitSfx(state, {
          kind: 'heroSkill',
          side: h.side,
          rarity: h.rarity,
          skillId: h.skillId,
          level: h.level,
        });
      }
    }

    if (h.atkTimer > 0) continue;
    const res = resolveHeroPair(h.leftChar, h.rightChar);
    if (!res) continue;
    const hx = h.c + 1;
    const hy = h.r + 0.5;
    const isRangedHero = h.skillId === 'huangzhong' || h.skillId === 'huangzu';
    const farSightMult =
      isRangedHero && h.side === 'bottom' && hasSideRelic(state.sides.bottom, 'far_sight')
        ? 1.5
        : 1;
    const effectiveRange = (res.range + (eqWpn?.def.rangeBonus ?? 0)) * farSightMult;
    const target = findFurthestEnemyInRange(state, map, h.side, hx, hy, effectiveRange);
    if (!target) continue;
    const tp = enemyPos(map, target);
    const ang = Math.atan2(tp.y - hy, tp.x - hx);
    h.aimAngle = ang;
    h.morph = 0.9;
    const stackMult = eqWpn?.def.killStackBonus
      ? 1 + (h.killStacks ?? 0) * eqWpn.def.killStackBonus
      : 1;
    h.atkTimer = heroCooldown(res.baseAspd, h.level) / ((eqWpn?.def.aspdMult ?? 1) * stackMult);
    h.attackCount += 1;
    h.skillCharge = Math.min(1, h.skillCharge + HERO_SKILL_ATTACK_CHARGE * chargeSpeedMult);
    h.skillTimer = Math.max(0, (1 - h.skillCharge) * h.skillCd);

    const dmgMult = sideDamageMult(state, h.side);
    const weaponAtkBonus = eqWpn?.bonusAtk ?? 0;
    const aoeMult = eqWpn?.def.aoeMult ?? 1;
    const ccMult = eqWpn?.def.ccMult ?? 1;
    const dmg = (heroDamage(res.baseDamage, h.level) + weaponAtkBonus) * dmgMult * stackMult;
    grantHeroXp(state, h, HERO_ATTACK_XP);
    emitSfx(state, {
      kind: 'attack',
      side: h.side,
      level: h.level,
      rarity: h.rarity,
      skillId: h.skillId,
    });

    // 古锭刀：攻击产 +1 包子（内置 8 秒冷却）
    if (eqWpn?.def.bunOnHitCd && state.sides[h.side].gudingBunCd <= 0) {
      state.sides[h.side].buns += 1;
      state.sides[h.side].gudingBunCd = eqWpn.def.bunOnHitCd;
      state.texts.push({
        id: allocId(state),
        x: hx,
        y: hy - 0.35,
        vy: -0.75,
        text: '古锭 +1',
        color: '#ffe066',
        scale: 0.96,
        isBun: true,
        life: 0.85,
        maxLife: 0.85,
      });
      emitSfx(state, { kind: 'bunHarvest', side: h.side });
    }

    // 龙胆亮银枪：每次普攻 10% 概率召唤 4 道全屏飞枪随机打击敌军（1.2× 伤害）
    if (eqWpn?.def.flyingSpearChance && rng() < eqWpn.def.flyingSpearChance) {
      const sideAlive = state.enemies.filter((e) => e.side === h.side && e.hp > 0);
      const spearCount = eqWpn.def.flyingSpearCount ?? 4;
      const spearMult = eqWpn.def.flyingSpearDmgMult ?? 1.2;
      for (let i = 0; i < spearCount; i++) {
        const pool = sideAlive.filter((e) => e.hp > 0);
        if (pool.length === 0) break;
        const pick = pool[Math.floor(rng() * pool.length) % pool.length];
        const ep = enemyPos(map, pick);
        const fAng = Math.atan2(ep.y - hy, ep.x - hx);
        state.effects.push({
          id: allocId(state),
          kind: 'flying_spear',
          x: hx,
          y: hy,
          x2: ep.x,
          y2: ep.y,
          angle: fAng,
          color: '#bae6fd',
          life: 0.36,
          maxLife: 0.36,
          skillId: h.skillId,
        });
        damageEnemy(state, map, pick, dmg * spearMult, false, h.id, fAng, rng);
      }
    }

    // 倚天剑：每次普攻 22% 概率触发 1.6 格黄金圣剑震波，眩晕敌军 0.65 秒
    if (eqWpn?.def.holyStunChance && rng() < eqWpn.def.holyStunChance) {
      const stunR = eqWpn.def.holyStunRadius ?? 1.6;
      const stunDur = (eqWpn.def.holyStunSec ?? 0.65) * ccMult;
      state.effects.push({
        id: allocId(state),
        kind: 'holy_sword_stun',
        x: tp.x,
        y: tp.y,
        radius: stunR,
        color: '#facc15',
        life: 0.42,
        maxLife: 0.42,
        skillId: h.skillId,
      });
      for (const e of state.enemies) {
        if (e.side !== h.side || e.hp <= 0) continue;
        const ep = enemyPos(map, e);
        if (Math.hypot(ep.x - tp.x, ep.y - tp.y) <= stunR) {
          damageEnemy(state, map, e, dmg * 0.35, false, h.id, ang, rng);
          if (e.hp > 0) applyStun(e, stunDur, stunDur * 0.5);
        }
      }
    }

    // 关平天生 / 三尖刀装备者：每第 10 次普攻发射宽幅贯穿「三尖刀气」
    const crescentInterval = eqWpn?.def.crescentEveryN ?? (h.skillId === 'guanping' ? 10 : 0);
    if (crescentInterval > 0 && h.attackCount % crescentInterval === 0) {
      const hasSanjian = Boolean(eqWpn?.def.crescentEveryN);
      const isEnhancedGuanping = h.skillId === 'guanping' && hasSanjian;
      const waveSpeed = 10.8;
      const waveLife = (effectiveRange + 2.2) / waveSpeed;
      const wavePierce = isEnhancedGuanping ? 6 : 4;
      const waveDmg = isEnhancedGuanping
        ? (heroDamage(res.baseDamage, h.level) + res.weaponAtk + weaponAtkBonus) *
          1.35 *
          dmgMult *
          aoeMult
        : h.skillId === 'guanping'
          ? (heroDamage(res.baseDamage, h.level) + res.weaponAtk + weaponAtkBonus) *
            dmgMult *
            aoeMult
          : (dmg + weaponAtkBonus) * aoeMult;
      state.effects.push({
        id: allocId(state),
        kind: 'crescent_wave',
        x: hx,
        y: hy,
        x2: tp.x,
        y2: tp.y,
        angle: ang,
        radius: isEnhancedGuanping ? 1.65 : 1.25,
        color: '#b47cff',
        life: 0.38,
        maxLife: 0.38,
        skillId: h.skillId,
      });
      state.projectiles.push({
        id: allocId(state),
        side: h.side,
        kind: 'crescent',
        x: hx,
        y: hy,
        vx: Math.cos(ang) * waveSpeed,
        vy: Math.sin(ang) * waveSpeed,
        angle: ang,
        targetId: null,
        damage: waveDmg,
        life: waveLife,
        maxLife: waveLife,
        pierce: wavePierce,
        hitIds: [],
        sourceHeroId: h.id,
        color: '#b47cff',
      });
      h.skillFlash = Math.max(h.skillFlash, 0.75);
      emitSfx(state, {
        kind: 'heroSkill',
        side: h.side,
        rarity: h.rarity,
        skillId: h.skillId,
        level: h.level,
      });
    }

    if (res.isAoeBasic) {
      // 关羽 / 张飞 / 关平 / 黄盖：「范围」普攻覆盖以自身为中心完整 effectiveRange 半径内全部敌军
      const arcColor =
        h.skillId === 'guanyu'
          ? '#2dd4bf'
          : h.skillId === 'huanggai'
            ? '#ff6b35'
            : res.rarity === 'gold'
              ? '#d97706'
              : '#8b46e0';
      state.effects.push({
        id: allocId(state),
        kind: 'slashArc',
        x: hx,
        y: hy,
        angle: ang,
        radius: effectiveRange,
        color: arcColor,
        life: 0.24,
        maxLife: 0.24,
        skillId: h.skillId,
      });
      for (const e of state.enemies) {
        if (e.side !== h.side || e.hp <= 0) continue;
        const ep = enemyPos(map, e);
        if (Math.hypot(ep.x - hx, ep.y - hy) <= effectiveRange) {
          damageEnemy(state, map, e, dmg * aoeMult, false, h.id, Math.atan2(ep.y - hy, ep.x - hx), rng);
          if (h.skillId === 'huanggai' && e.hp > 0) {
            e.burnTimer = Math.max(e.burnTimer, 1.5);
            e.burnDps = Math.max(e.burnDps, dmg * 0.22);
          }
        }
      }
    } else if (h.skillId === 'huangzhong' || h.skillId === 'huangzu') {
      // 黄忠（最高 +25% 距离增伤 + 灼烧）/ 黄祖（最高 +20% 距离增伤）；装备落日弓提升至最高 +50%
      const dist = Math.hypot(tp.x - hx, tp.y - hy);
      const baseMaxBonus = h.skillId === 'huangzhong' ? 0.25 : 0.2;
      const maxDistBonus = Math.max(baseMaxBonus, eqWpn?.def.distanceDmgMaxBonus ?? 0);
      const sniperMult = 1 + Math.min(maxDistBonus, (dist / effectiveRange) * maxDistBonus);
      state.projectiles.push({
        id: allocId(state),
        side: h.side,
        kind: h.skillId === 'huangzhong' ? 'fireArrow' : 'arrow',
        x: hx,
        y: hy,
        vx: Math.cos(ang) * 12.5,
        vy: Math.sin(ang) * 12.5,
        angle: ang,
        targetId: target.id,
        damage: dmg * sniperMult,
        life: Math.max(0.9, (effectiveRange + 1.5) / 12.5),
        maxLife: Math.max(0.9, (effectiveRange + 1.5) / 12.5),
        pierce: 1,
        hitIds: [],
        burnDps: h.skillId === 'huangzhong' ? dmg * 0.25 : 0,
        burnSec: h.skillId === 'huangzhong' ? 1.8 : 0,
        sourceHeroId: h.id,
        color: res.rarity === 'gold' ? '#f59e0b' : '#9c5be8',
      });
    } else if (h.skillId === 'zhaoyun' || h.skillId === 'zhangbao') {
      // 赵云（贯穿 4）/ 张苞（贯穿 3）：长枪直线突刺
      const pierce = h.skillId === 'zhaoyun' ? 4 : 3;
      const color = h.skillId === 'zhaoyun' ? '#e2f2ff' : '#a855f7';
      state.effects.push({
        id: allocId(state),
        kind: 'spearLunge',
        x: hx,
        y: hy,
        angle: ang,
        radius: 1.15,
        color,
        life: 0.22,
        maxLife: 0.22,
        skillId: h.skillId,
      });
      state.projectiles.push({
        id: allocId(state),
        side: h.side,
        kind: 'spear',
        x: hx,
        y: hy,
        vx: Math.cos(ang) * 12.2,
        vy: Math.sin(ang) * 12.2,
        angle: ang,
        targetId: null,
        damage: dmg,
        life: (effectiveRange + 0.7) / 12.2,
        maxLife: (effectiveRange + 0.7) / 12.2,
        pierce,
        hitIds: [],
        sourceHeroId: h.id,
        color,
      });
    } else if (h.skillId === 'machao' || h.skillId === 'guanxing') {
      // 马超（25% 概率 0.45s 单体小眩晕 + 3s 破甲）/ 关兴（15% 概率 0.4s 迷你眩晕）
      const stunChance = h.skillId === 'machao' ? 0.25 : 0.15;
      const stunSec = rng() < stunChance ? (h.skillId === 'machao' ? 0.45 : 0.4) * ccMult : 0;
      const color = h.skillId === 'machao' ? '#38bdf8' : '#a78bfa';
      state.effects.push({
        id: allocId(state),
        kind: 'spearLunge',
        x: hx,
        y: hy,
        angle: ang,
        radius: 1.0,
        color,
        life: 0.2,
        maxLife: 0.2,
        skillId: h.skillId,
      });
      state.projectiles.push({
        id: allocId(state),
        side: h.side,
        kind: 'spear',
        x: hx,
        y: hy,
        vx: Math.cos(ang) * 12.0,
        vy: Math.sin(ang) * 12.0,
        angle: ang,
        targetId: target.id,
        damage: dmg,
        life: (effectiveRange + 0.5) / 12.0,
        maxLife: (effectiveRange + 0.5) / 12.0,
        pierce: 1,
        hitIds: [],
        stunSec,
        armorShredSec: h.skillId === 'machao' ? 3.0 : 0,
        sourceHeroId: h.id,
        color,
      });
    } else if (h.skillId === 'liubei') {
      // 刘备双股剑：劈击主目标并顺势补击一名附近敌人
      state.effects.push({
        id: allocId(state),
        kind: 'slashArc',
        x: tp.x,
        y: tp.y,
        angle: ang,
        radius: 0.85,
        color: '#34d399',
        life: 0.22,
        maxLife: 0.22,
        skillId: 'liubei',
      });
      damageEnemy(state, map, target, dmg, false, h.id, ang, rng);
      const second = findFurthestEnemyInRange(state, map, h.side, hx, hy, effectiveRange, target.id);
      if (second) {
        const sp = enemyPos(map, second);
        const ang2 = Math.atan2(sp.y - hy, sp.x - hx);
        state.effects.push({
          id: allocId(state),
          kind: 'slashArc',
          x: sp.x,
          y: sp.y,
          angle: ang2,
          radius: 0.7,
          color: '#fbbf24',
          life: 0.2,
          maxLife: 0.2,
          skillId: 'liubei',
        });
        damageEnemy(state, map, second, dmg * 0.6, false, h.id, ang2, rng);
      }
    } else {
      // 张翼稳阵剑气
      state.projectiles.push({
        id: allocId(state),
        side: h.side,
        kind: 'crescent',
        x: hx,
        y: hy,
        vx: Math.cos(ang) * 11.5,
        vy: Math.sin(ang) * 11.5,
        angle: ang,
        targetId: target.id,
        damage: dmg,
        life: (effectiveRange + 0.5) / 11.5,
        maxLife: (effectiveRange + 0.5) / 11.5,
        pierce: 1,
        hitIds: [],
        sourceHeroId: h.id,
        color: '#a855f7',
      });
    }
  }

  // 丈八蛇矛：灵蛇周期噬咬附近道路敌军并附带 0.5s 眩晕（主将开大后 4s 攻速 ×2）
  for (const sn of state.spiritSnakes) {
    sn.biteFlash = Math.max(0, sn.biteFlash - dt * 4);
    if (sn.enrageTimer > 0) {
      sn.enrageTimer = Math.max(0, sn.enrageTimer - dt);
      sn.enraged = sn.enrageTimer > 0;
    } else {
      sn.enraged = false;
    }
    const speedMult = (sn.enraged ? 2.0 : 1.0) * effectiveSideAspdMult(state.sides[sn.side]);
    sn.atkTimer -= dt * speedMult;
    if (sn.atkTimer > 0) continue;

    const owner = state.heroes.get(sn.heroId);
    if (!owner) continue;
    const snakeTarget = findFurthestEnemyInRange(state, map, sn.side, sn.x, sn.y, 2.7);
    if (!snakeTarget) continue;

    const ep = enemyPos(map, snakeTarget);
    const sAng = Math.atan2(ep.y - sn.y, ep.x - sn.x);
    sn.aimAngle = sAng;
    sn.biteFlash = 1;
    sn.atkTimer = 1.6;
    const snakeDmg = getHeroEffectiveAtk(state, owner) * 0.45;
    state.effects.push({
      id: allocId(state),
      kind: 'spearLunge',
      x: sn.x,
      y: sn.y,
      x2: ep.x,
      y2: ep.y,
      angle: sAng,
      radius: Math.hypot(ep.x - sn.x, ep.y - sn.y),
      color: sn.enraged ? '#f59e0b' : '#a855f7',
      life: 0.22,
      maxLife: 0.22,
      skillId: owner.skillId,
    });
    damageEnemy(state, map, snakeTarget, snakeDmg, false, owner.id, sAng, rng);
    if (snakeTarget.hp > 0) {
      applyStun(snakeTarget, 0.5, 0.25);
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
        damageEnemy(state, map, e, pr.damage, false, pr.sourceHeroId, pr.angle, rng);
        if (e.hp > 0) {
          if (pr.burnDps && pr.burnSec) {
            e.burnTimer = Math.max(e.burnTimer, pr.burnSec);
            e.burnDps = Math.max(e.burnDps, pr.burnDps);
          }
          if (pr.slowSec) {
            e.slowTimer = Math.max(e.slowTimer, pr.slowSec);
          }
          if (pr.stunSec) {
            applyStun(e, pr.stunSec, pr.stunSec * 0.45);
          }
          if (pr.armorShredSec) {
            e.armorShredTimer = Math.max(e.armorShredTimer ?? 0, pr.armorShredSec);
          }
        }
        pr.pierce -= 1;
        if (pr.pierce <= 0) {
          pr.life = 0;
          break;
        }
      }
    }

    if (pr.life <= 0 && (pr.kind === 'arrow' || pr.kind === 'fireArrow')) {
      pushStuckArrow(
        state,
        pr.x,
        pr.y,
        pr.angle,
        pr.kind === 'fireArrow' ? '#ea580c' : '#181614',
      );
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
      top.aiTimer = state.aiThinkInterval * (0.85 + rng() * 0.4);
      onAiThink(state, 'top', map, rng);
    }
  }
}

export function stepGame(
  state: GameState,
  rawDt: number,
  map: MapDef = MAP_HULAOGUAN,
  onAiThink?: (state: GameState, side: Side, map: MapDef, rng: RngFn) => void,
  rng: RngFn = Math.random,
): void {
  if (state.paused || state.winner) return;
  const clamped = Math.min(0.05, Math.max(0, rawDt));
  const steps = state.speedMult === 2 ? 2 : 1;
  for (let i = 0; i < steps; i++) {
    if (state.paused || state.winner) break;
    stepGameOnce(state, clamped, map, onAiThink, rng);
  }
}
