import type { SoldierKind, TacticalId } from './types';

/**
 * 数值平衡表（对照原版实机视频 BV1fuTu6kEeB 校准）
 * - 刀 Lv.1: 攻击 3.00 / 攻速 1.25 / 射程 1.5 / 满级 5 级
 * - 弓 Lv.1: 攻击 2.00 / 攻速 1.25 / 射程 3.5 → Lv.2: 攻击 3.00 / 攻速 1.88 (1.5× 攻 & 1.5× 攻速)
 * - 枪 Lv.1: 攻击 2.00 / 攻速 1.25 / 射程 2.5 / 贯穿 / 满级 5 级
 * - 骑 Lv.1: 攻击 2.20 / 攻速 1.25 / 射程 1.85 / 360° 环绕攻击 / 满级 5 级
 * - 关平 Lv.1: 攻击 7.00 / 攻速 1.00 / 范围 2.4 / 经验 8 升 2 级 / 满级 3 级
 */

// ---------- 经济与生命 ----------
/** 阿斗基础红心数（不含局外加血道具，2×3 排列） */
export const INITIAL_HEARTS = 6;

/** 阿斗每掉 1 滴血补偿的包子数（伴随「快拿去招兵买马」气泡） */
export const HEART_LOSS_BUN_BONUS = 10;

/** 击杀普通「兵」掉落的包子数 */
export const MINION_KILL_BUNS = 1;

/** 击杀 Boss 掉落的包子数 */
export const BOSS_KILL_BUNS = 10;

/** 开局初始包子（与视频 00:05 实机一致：开局 20 包子，首抽 10 包子） */
export const INITIAL_BUNS = 20;

/** 整批征兵（刷新覆盖整排营帐）初始花费与每次递增：10, 12, 14, 16, 18, 20... */
export const RECRUIT_BASE_COST = 10;
export const RECRUIT_COST_STEP = 2;

/** 征兵权重（全图暗格挖空后铲子权重自动归 0；农为经济产包子单位） */
export const RECRUIT_WEIGHTS = {
  soldier: 52,
  heroChar: 24,
  shovel: 14,
  peasant: 10,
} as const;

/** 「农」产包子间隔（秒/个，Lv.1–Lv.5） */
export const PEASANT_INTERVAL_BY_LEVEL = [8.5, 6.2, 4.2, 2.8, 1.6] as const;
export const MAX_PEASANT_LEVEL = 5;

/** 单位出售/遣散返还包子表 */
export const SOLDIER_SELL_BUNS = [0, 2, 4, 7, 12, 18] as const;
export const HERO_CHAR_SELL_BUNS = 3;
export const HERO_FUSED_SELL_BUNS = [0, 6, 12, 20] as const;

/** 洛阳铲每 60 秒自动生成 1 把铁铲 */
export const LUOYANG_SHOVEL_INTERVAL_SEC = 60;

/** 开局阿斗沿路线奔跑至终点安全位的速度（格/秒） */
export const ADOU_RUN_SPEED = 5.4;

// ---------- 兵种数值（1–5 级，每级双倍率放大，保证 dps(lv+1) > 2 * dps(lv)）----------
export const SOLDIER_ATK_MULT = [1.0, 1.5, 2.35, 3.7, 5.8] as const;

export const SOLDIER_DAMAGE_BY_LEVEL: Record<
  SoldierKind,
  readonly [number, number, number, number, number]
> = {
  刀: [3.0, 4.5, 7.05, 11.1, 17.4],
  弓: [2.0, 3.0, 4.7, 7.4, 11.6],
  枪: [2.0, 3.0, 4.7, 7.4, 11.6],
  骑: [2.2, 3.3, 5.17, 8.14, 12.76],
};

/** 攻速（次/秒），冷却时间 = 1 / aspd（对齐 弓 Lv.1 1.25 → Lv.2 1.88） */
export const SOLDIER_ASPD_BY_LEVEL: Record<
  SoldierKind,
  readonly [number, number, number, number, number]
> = {
  刀: [1.25, 1.88, 2.45, 3.15, 4.05],
  弓: [1.25, 1.88, 2.45, 3.15, 4.05],
  枪: [1.25, 1.88, 2.45, 3.15, 4.05],
  骑: [1.25, 1.88, 2.45, 3.15, 4.05],
};

// ---------- 2×1 武将数值（1–3 级）----------
export const HERO_DMG_MULT = [1.0, 1.75, 2.8] as const;
export const HERO_ASPD_MULT = [1.0, 1.18, 1.38] as const;
/** 武将升级所需经验（Lv.1→Lv.2 需 8 经验，对齐视频关平 tooltip (0.4/8 → 1.7/8)；Lv.2→Lv.3 需 20 经验） */
export const HERO_XP_THRESHOLDS = [8, 20] as const;
export const HERO_ATTACK_XP = 0.1;
export const HERO_KILL_XP = 0.1;

/** 武将大招充能：每次普攻 +0.20，战斗中每秒自然充能 +0.05（攻速越高大招越快） */
export const HERO_SKILL_ATTACK_CHARGE = 0.2;
export const HERO_SKILL_PASSIVE_CHARGE_PER_SEC = 0.05;

/** 铲子开垦暗格的视觉挖掘时长（逻辑瞬时解锁，保持快节奏拖放手感） */
export const SHOVEL_DIG_DURATION_SEC = 0.45;

/** 征兵成功时从「营」向 5 个槽位飞出抛物线的动画时长（秒） */
export const RECRUIT_ANIM_DURATION_SEC = 0.38;

// ---------- 局内道具充能（改字笔 / 神兵符）----------
/** 改字笔满充能所需击杀数（对齐实机视频 00:38 改字笔先于神兵符充满） */
export const BRUSH_CHARGE_KILLS = 9;
/** 神兵符满充能所需击杀数（对齐实机视频 01:11 神兵符晚于改字笔充满） */
export const TALISMAN_CHARGE_KILLS = 15;
/** 每推进新波次（第 2 波起）双方获得的道具基础充能 */
export const WAVE_CLEAR_TOOL_CHARGE = 0.25;

// ---------- 局内 PvP 战术托盘（练兵符 / 攻速符 / 金铲 / 陷阱 / 砚台）----------
export const TACTICAL_COOLDOWNS: Record<TacticalId, number> = {
  drill: 22,
  goldShovel: 26,
  trap: 24,
  inkSpill: 28,
  haste: 18,
};

export const TACTICAL_INITIAL_CD: Record<TacticalId, number> = {
  drill: 10,
  goldShovel: 16,
  trap: 14,
  inkSpill: 20,
  haste: 10,
};

/** 练兵符：75% 概率使指定未满级单位升 1 级，25% 未中（不降级） */
export const DRILL_SUCCESS_CHANCE = 0.75;
/** 攻速符：指定单个单位攻速 +50%，持续 6.0 秒 */
export const HASTE_UNIT_MULT = 1.5;
export const HASTE_UNIT_DURATION_SEC = 6.0;
/** 向后兼容旧导出（供 codex.ts 等引用） */
export const DRILL_HASTE_MULT = 1.28;
export const DRILL_DURATION_SEC = 4.5;
export const INK_SLOW_MULT = 0.75;
export const INK_SLOW_DURATION_SEC = 5.0;
export const TRAP_STUN_SEC = 2.4;
export const TRAP_BOSS_STUN_SEC = 1.0;
export const TRAP_CHARGES = 3;
export const TRAP_LIFE_SEC = 16;

// ---------- 波次与敌军 ----------
/** 第 1 波小怪数量为 10 只 */
export const WAVE_1_ENEMY_COUNT = 10;

export const WAVE_DURATION_SEC = 18;
export const WAVE_CLEAR_DELAY_SEC = 1.6;
export const AI_THINK_INTERVAL_SEC = 0.85;

/** 第 w 波普通「兵」数量（W1 = 10，W6 = 20，W7 = 22，随波次递增） */
export function waveEnemyCount(wave: number): number {
  return WAVE_1_ENEMY_COUNT + Math.min(20, (wave - 1) * 2);
}

/** 第 w 波普通「兵」血量（对齐视频 BV1fuTu6kEeB：W1=8, W2=12, W6=51, W7=74，W8 后放缓至 ×1.30/波保证 15–20 波可玩） */
export function waveMinionHp(wave: number): number {
  const w = Math.max(1, Math.floor(wave));
  if (w <= 8) {
    return Math.round(8 * Math.pow(1.45, w - 1));
  }
  const w8 = 8 * Math.pow(1.45, 7);
  return Math.round(w8 * Math.pow(1.3, w - 8));
}

/** 第 w 波 Boss 血量（每 5 波出现） */
export function waveBossHp(wave: number): number {
  const mult = Math.min(22, 14 + Math.floor(wave / 5) * 1.5);
  return Math.round(waveMinionHp(wave) * mult);
}
