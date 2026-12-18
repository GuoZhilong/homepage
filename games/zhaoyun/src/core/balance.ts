import type { SoldierKind } from './types';

/**
 * 数值平衡表（集中管理，方便 1:1 对照原版微调）
 * - [已核实]：来自 TapTap / GameRes / 3DM 实机截图或官方/社区交叉验证
 * - [近似反推]：原版闭源未公开完整数值表，依据实机截图曲线反推
 */

// ---------- 经济与生命 ----------
/** [已核实] 阿斗初始红心数（不含大补丸/续命丹） */
export const INITIAL_HEARTS = 3;

/** [已核实] 阿斗每掉 1 滴血补偿的馒头数（伴随「快拿去招兵买马」气泡） */
export const HEART_LOSS_BUN_BONUS = 10;

/** [已核实] 击杀普通小怪掉落的馒头数（实机图均为 +1） */
export const MINION_KILL_BUNS = 1;

/** [近似反推] 击杀 Boss 掉落的馒头数 */
export const BOSS_KILL_BUNS = 10;

/** [近似反推] 开局初始馒头（够立刻点 1 次整批征兵填满 5 格备战席） */
export const INITIAL_BUNS = 10;

/** [近似反推] 系统自然产出 1 个馒头的间隔（秒）；设为 0 可关闭 */
export const PASSIVE_BUN_INTERVAL_SEC = 1.0;

/** [近似反推] 整批征兵（填满空位）初始花费与每次递增（10, 12, 14, ... 14次到 38、17次到 44、25次到 60） */
export const RECRUIT_BASE_COST = 10;
export const RECRUIT_COST_STEP = 2;

/** [近似反推] 遣散单位返还馒头 */
export const DISCARD_REFUND_BUNS = 1;

/** [近似反推] 征兵权重（全图暗格挖空后铲子权重自动归 0） */
export const RECRUIT_WEIGHTS = {
  soldier: 58,
  heroChar: 24,
  shovel: 18,
} as const;

// ---------- 兵种数值（1–5 级）----------
/** [已核实] 升级同时提升攻击力与攻速；伤害按实机个位数起步（2–4 → 5级 24–36）校准 */
export const SOLDIER_DAMAGE_BY_LEVEL: Record<SoldierKind, readonly [number, number, number, number, number]> = {
  刀: [3, 6, 11, 20, 36],
  枪: [3, 5, 9, 17, 30],
  弓: [2, 4, 7, 13, 24],
  骑: [2, 4, 7, 14, 28],
};

export const SOLDIER_COOLDOWN_BY_LEVEL: Record<SoldierKind, readonly [number, number, number, number, number]> = {
  刀: [0.86, 0.76, 0.66, 0.56, 0.46],
  枪: [0.96, 0.85, 0.74, 0.63, 0.52],
  弓: [0.88, 0.78, 0.68, 0.58, 0.48],
  骑: [0.58, 0.51, 0.44, 0.38, 0.32],
};

/** [近似反推] 未合体单字武将 1–5 级伤害 */
export const SINGLE_CHAR_DAMAGE = [1, 2, 4, 7, 12] as const;

/** [近似反推] 2×1 武将各等级伤害倍率（1–5 级）与攻速倍率（1–5 级） */
export const HERO_DMG_MULT = [1.0, 1.85, 3.2, 5.4, 8.8] as const;
export const HERO_CD_MULT = [1.0, 0.9, 0.81, 0.73, 0.65] as const;

// ---------- 波次与敌军 ----------
/** [已核实] 第 1 波小怪数量为 10 只 */
export const WAVE_1_ENEMY_COUNT = 10;

export const WAVE_DURATION_SEC = 18;
export const WAVE_CLEAR_DELAY_SEC = 1.6;
export const AI_THINK_INTERVAL_SEC = 0.85;

/** [近似反推] 第 w 波普通小怪数量（W1 = 10，随波次温和增加） */
export function waveEnemyCount(wave: number): number {
  return WAVE_1_ENEMY_COUNT + Math.min(18, (wave - 1) * 2);
}

/** [近似反推] 第 w 波普通小怪血量（W1=12，W5≈41，W10≈191，W13≈480） */
export function waveMinionHp(wave: number): number {
  return Math.round(12 * Math.pow(1.36, wave - 1));
}

/** [近似反推] 第 w 波 Boss 血量（W5 张宝 ≈ 900，W10 张梁 ≈ 4000，对齐实机 3923/4082） */
export function waveBossHp(wave: number): number {
  const mult = Math.max(16, 22 - Math.floor(wave / 5) * 0.5);
  return Math.round(waveMinionHp(wave) * mult);
}
