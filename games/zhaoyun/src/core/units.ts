import {
  HERO_ASPD_MULT,
  HERO_DMG_MULT,
  HERO_XP_THRESHOLDS,
  PEASANT_INTERVAL_BY_LEVEL,
  SOLDIER_ASPD_BY_LEVEL,
  SOLDIER_DAMAGE_BY_LEVEL,
} from './balance';
import type { SoldierKind } from './types';

export interface SoldierStat {
  kind: SoldierKind;
  modeLabel: '单体' | '贯穿' | '范围';
  range: number; // 攻击半径（格）
  projSpeed: number; // 格/秒 (0 = 近战/瞬发)
  pierce: number;
  isAoeAll: boolean; // 骑：360° 同时攻击范围内所有敌人
  color: string;
}

export const SOLDIER_KINDS: SoldierKind[] = ['刀', '弓', '枪', '骑'];

export const SOLDIER_STATS: Record<SoldierKind, SoldierStat> = {
  // 刀：半径 1.5 格（覆盖周围 3×3，放凸出格 (4,8) 恰好打 5 格路线），高伤单体
  刀: { kind: '刀', modeLabel: '单体', range: 1.5, projSpeed: 0, pierce: 1, isAoeAll: false, color: '#1e1c1a' },
  // 弓：大射程单体跟踪箭
  弓: { kind: '弓', modeLabel: '单体', range: 3.5, projSpeed: 12.0, pierce: 1, isAoeAll: false, color: '#1e1c1a' },
  // 枪：中程直线贯穿（视频实测射程 2.5 格）
  枪: { kind: '枪', modeLabel: '贯穿', range: 2.5, projSpeed: 11.0, pierce: 3, isAoeAll: false, color: '#1e1c1a' },
  // 骑：以自身为中心同时攻击周围所有敌人
  骑: { kind: '骑', modeLabel: '范围', range: 1.85, projSpeed: 0, pierce: 99, isAoeAll: true, color: '#1e1c1a' },
};

function clampSoldierIdx(level: number): number {
  return Math.max(0, Math.min(4, Math.floor(level) - 1));
}

function clampHeroIdx(level: number): number {
  return Math.max(0, Math.min(2, Math.floor(level) - 1));
}

export function soldierDamage(kind: SoldierKind, level: number): number {
  return SOLDIER_DAMAGE_BY_LEVEL[kind][clampSoldierIdx(level)];
}

export function soldierAspd(kind: SoldierKind, level: number): number {
  return SOLDIER_ASPD_BY_LEVEL[kind][clampSoldierIdx(level)];
}

export function soldierCooldown(kind: SoldierKind, level: number): number {
  return 1 / soldierAspd(kind, level);
}

/** 「农」单次产包子间隔（秒，Lv.1–Lv.5：8.5 / 6.2 / 4.2 / 2.8 / 1.6） */
export function peasantInterval(level: number): number {
  const idx = Math.max(0, Math.min(PEASANT_INTERVAL_BY_LEVEL.length - 1, Math.floor(level) - 1));
  return PEASANT_INTERVAL_BY_LEVEL[idx];
}

export interface HeroRecipe {
  left: string;
  right: string;
  name: string;
  rarity: 'gold' | 'purple';
  modeLabel: '单体' | '范围' | '辅助';
  baseDamage: number;
  baseAspd: number; // 次/秒
  range: number; // 攻击半径（格，以 2×1 中心为圆心）
  isAoeBasic?: boolean; // 普攻是否为范围斩击（如关平、关羽）
  skillId: string;
  skillName: string;
  skillCd: number;
  weaponName: string;
  weaponAtk: number;
  weaponDesc: string;
}

export const HERO_RECIPES: HeroRecipe[] = [
  // 6 位金框名将（满级 3 级）
  {
    left: '赵',
    right: '云',
    name: '赵云',
    rarity: 'gold',
    modeLabel: '范围',
    baseDamage: 9.0,
    baseAspd: 1.45,
    range: 2.6,
    skillId: 'zhaoyun',
    skillName: '七进七出',
    skillCd: 5.5,
    weaponName: '龙胆亮银枪',
    weaponAtk: 6,
    weaponDesc: '七进七出银枪连刺',
  },
  {
    left: '关',
    right: '羽',
    name: '关羽',
    rarity: 'gold',
    modeLabel: '范围',
    baseDamage: 11.0,
    baseAspd: 1.05,
    range: 2.5,
    isAoeBasic: true,
    skillId: 'guanyu',
    skillName: '青龙斩',
    skillCd: 6.0,
    weaponName: '青龙偃月刀',
    weaponAtk: 7,
    weaponDesc: '青龙斩击退并斩杀残血敌军',
  },
  {
    left: '张',
    right: '飞',
    name: '张飞',
    rarity: 'gold',
    modeLabel: '范围',
    baseDamage: 9.0,
    baseAspd: 1.15,
    range: 2.35,
    isAoeBasic: true,
    skillId: 'zhangfei',
    skillName: '当阳大喝',
    skillCd: 5.8,
    weaponName: '丈八蛇矛',
    weaponAtk: 6,
    weaponDesc: '当阳大喝大范围强晕并击退敌军',
  },
  {
    left: '黄',
    right: '忠',
    name: '黄忠',
    rarity: 'gold',
    modeLabel: '范围',
    baseDamage: 8.5,
    baseAspd: 1.25,
    range: 4.1,
    skillId: 'huangzhong',
    skillName: '万箭齐发',
    skillCd: 6.2,
    weaponName: '落日弓',
    weaponAtk: 5,
    weaponDesc: '远距狙击并降下全场万箭齐发',
  },
  {
    left: '刘',
    right: '备',
    name: '刘备',
    rarity: 'gold',
    modeLabel: '辅助',
    baseDamage: 7.5,
    baseAspd: 1.15,
    range: 2.8,
    skillId: 'liubei',
    skillName: '仁德圣剑',
    skillCd: 6.8,
    weaponName: '倚天剑',
    weaponAtk: 5,
    weaponDesc: '圣剑大范围眩晕、鼓舞攻速并赐包子',
  },
  {
    left: '马',
    right: '超',
    name: '马超',
    rarity: 'gold',
    modeLabel: '单体',
    baseDamage: 9.5,
    baseAspd: 1.35,
    range: 2.55,
    skillId: 'machao',
    skillName: '锦骑破阵',
    skillCd: 5.8,
    weaponName: '虎头湛金枪',
    weaponAtk: 6,
    weaponDesc: '中程投枪破甲，三连枪聚焦高血威胁',
  },

  // 6 位紫框名将（关平对齐视频 02:30 tooltip：攻击力 7.00、攻速 1.00、范围、三尖刀攻击力 4）
  {
    left: '关',
    right: '平',
    name: '关平',
    rarity: 'purple',
    modeLabel: '范围',
    baseDamage: 7.0,
    baseAspd: 1.0,
    range: 2.4,
    isAoeBasic: true,
    skillId: 'guanping',
    skillName: '三尖刀气',
    skillCd: 6.0,
    weaponName: '三尖刀',
    weaponAtk: 4,
    weaponDesc: '每攻击10次释放刀气',
  },
  {
    left: '关',
    right: '兴',
    name: '关兴',
    rarity: 'purple',
    modeLabel: '单体',
    baseDamage: 6.5,
    baseAspd: 1.25,
    range: 2.4,
    skillId: 'guanxing',
    skillName: '疾风刺',
    skillCd: 5.8,
    weaponName: '冷艳锯',
    weaponAtk: 4,
    weaponDesc: '疾风突刺眩晕前排敌军',
  },
  {
    left: '张',
    right: '苞',
    name: '张苞',
    rarity: 'purple',
    modeLabel: '范围',
    baseDamage: 7.0,
    baseAspd: 1.05,
    range: 2.4,
    skillId: 'zhangbao',
    skillName: '蛇矛贯穿',
    skillCd: 6.2,
    weaponName: '丈八点钢矛',
    weaponAtk: 4,
    weaponDesc: '连刺贯穿并减速敌军',
  },
  {
    left: '张',
    right: '翼',
    name: '张翼',
    rarity: 'purple',
    modeLabel: '单体',
    baseDamage: 6.8,
    baseAspd: 1.15,
    range: 2.55,
    skillId: 'zhangyi',
    skillName: '稳阵跳劈',
    skillCd: 6.2,
    weaponName: '斩马刀',
    weaponAtk: 4,
    weaponDesc: '稳阵跳劈击退敌军',
  },
  {
    left: '黄',
    right: '盖',
    name: '黄盖',
    rarity: 'purple',
    modeLabel: '范围',
    baseDamage: 6.5,
    baseAspd: 1.05,
    range: 2.4,
    isAoeBasic: true,
    skillId: 'huanggai',
    skillName: '苦肉火攻',
    skillCd: 6.4,
    weaponName: '铁鞭',
    weaponAtk: 4,
    weaponDesc: '苦肉火攻范围灼烧敌军',
  },
  {
    left: '黄',
    right: '祖',
    name: '黄祖',
    rarity: 'purple',
    modeLabel: '范围',
    baseDamage: 6.0,
    baseAspd: 1.15,
    range: 3.5,
    skillId: 'huangzu',
    skillName: '江夏乱箭',
    skillCd: 6.2,
    weaponName: '雕翎弓',
    weaponAtk: 3,
    weaponDesc: '远距增伤（最高+20%）与江夏五连箭减速',
  },
];

const RECIPE_MAP = new Map<string, HeroRecipe>();
const GOLD_CHARS = new Set<string>();
const ALL_HERO_CHARS = new Set<string>();

for (const r of HERO_RECIPES) {
  RECIPE_MAP.set(r.left + r.right, r);
  ALL_HERO_CHARS.add(r.left);
  ALL_HERO_CHARS.add(r.right);
  if (r.rarity === 'gold') {
    GOLD_CHARS.add(r.left);
    GOLD_CHARS.add(r.right);
  }
}

export const HERO_CHAR_POOL: { char: string; weight: number }[] = Array.from(ALL_HERO_CHARS).map(
  (char) => ({
    char,
    weight: GOLD_CHARS.has(char) ? 2.0 : 1.1,
  }),
);

export function isGoldHeroChar(char: string): boolean {
  return GOLD_CHARS.has(char);
}

/** 仅合法三国名将配方可合体；错拼（如「马云」）返回 null，两字继续睡觉不攻击 */
export function resolveHeroPair(left: string, right: string): HeroRecipe | null {
  return RECIPE_MAP.get(left + right) ?? null;
}

export function getHeroRecipe(name: string): HeroRecipe | undefined {
  return RECIPE_MAP.get(name);
}

/** 查询单个金字能合成的武将列表（用于选中单字时提示） */
export function getRecipesForChar(char: string): HeroRecipe[] {
  return HERO_RECIPES.filter((r) => r.left === char || r.right === char);
}

export function heroDamage(baseDamage: number, level: number): number {
  return Number((baseDamage * HERO_DMG_MULT[clampHeroIdx(level)]).toFixed(2));
}

export function heroAspd(baseAspd: number, level: number): number {
  return Number((baseAspd * HERO_ASPD_MULT[clampHeroIdx(level)]).toFixed(2));
}

export function heroCooldown(baseAspd: number, level: number): number {
  return 1 / heroAspd(baseAspd, level);
}

export function heroNextXp(level: number): number | null {
  if (level >= 3) return null;
  return HERO_XP_THRESHOLDS[Math.max(0, level - 1)];
}
