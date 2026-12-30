export type WeaponId =
  | 'liangyin_spear'
  | 'shuanggu_sword'
  | 'baodiao_bow'
  | 'qinglong_blade'
  | 'zhangba_spear'
  | 'sanjian_blade'
  | 'guding_blade'
  | 'diangang_spear';

/** 旧版存档武器 ID 无缝迁移映射 */
export const LEGACY_WEAPON_ID_MAP: Readonly<Record<string, WeaponId>> = {
  yushan_fan: 'guding_blade',
  feather_fan: 'guding_blade',
  qixing_blade: 'diangang_spear',
  fangtian_halberd: 'sanjian_blade',
};

export const MAX_WEAPON_LEVEL = 5;

/** 强化耗金（Lv1->2: 50, Lv2->3: 85, Lv3->4: 130, Lv4->5: 190） */
export const WEAPON_UPGRADE_COSTS: readonly number[] = [50, 85, 130, 190];

/** 强化耗精铁（Lv1->2: 2, Lv2->3: 3, Lv3->4: 5, Lv4->5: 8） */
export const WEAPON_UPGRADE_IRON_COSTS: readonly number[] = [2, 3, 5, 8];

export interface WeaponDef {
  id: WeaponId;
  name: string;
  glyph: string;
  rarity: 'common' | 'rare' | 'epic';
  forgeCost: number;
  forgeIron: number;
  baseAtk: number;
  atkPerLevel: number;
  preferredHeroes: readonly string[];
  passiveSummary: string;
  accent: string;
  aspdMult?: number;
  rangeBonus?: number;
  skillChargeMult?: number;
  skillCdMult?: number;
  critChance?: number;
  bossDmgMult?: number;
  ccMult?: number;
  aoeMult?: number;
  // 机制型专武参数
  flyingSpearChance?: number; // 龙胆亮银枪：普攻概率召唤全屏飞枪
  flyingSpearCount?: number;
  flyingSpearDmgMult?: number;
  spawnsSpiritSnakes?: boolean; // 丈八蛇矛：随武将等级生成灵蛇，开大攻速翻倍
  killCleaveRadius?: number; // 青龙偃月刀：击杀溅射半径与倍率 + 低血斩杀
  killCleaveDmgMult?: number;
  executeThreshold?: number;
  distanceDmgMaxBonus?: number; // 落日弓：远距增伤上限
  holyStunChance?: number; // 倚天剑：普攻概率触发范围圣剑眩晕
  holyStunRadius?: number;
  holyStunSec?: number;
  crescentEveryN?: number; // 三尖刀：每 N 攻释放贯穿刀气
  bunOnHitCd?: number; // 古锭刀：攻击产包子内置 CD（秒）
  killStackBonus?: number; // 点钢枪：每击杀叠加攻/攻速
  killStackMax?: number;
}

/** 8 件机制型三国神兵（可锻造或战后掉落，Lv.1–5 强化，契合武将额外 +15% 攻击力） */
export const WEAPON_CATALOG: readonly WeaponDef[] = [
  {
    id: 'liangyin_spear',
    name: '龙胆亮银枪',
    glyph: '枪',
    rarity: 'common',
    forgeCost: 70,
    forgeIron: 2,
    baseAtk: 2.0,
    atkPerLevel: 0.8,
    preferredHeroes: ['赵云', '马超'],
    passiveSummary: '普攻10%召唤4道全屏飞枪(1.2×)',
    accent: '#4f6d7a',
    aspdMult: 1.08,
    flyingSpearChance: 0.1,
    flyingSpearCount: 4,
    flyingSpearDmgMult: 1.2,
  },
  {
    id: 'shuanggu_sword',
    name: '倚天剑',
    glyph: '剑',
    rarity: 'common',
    forgeCost: 80,
    forgeIron: 2,
    baseAtk: 1.8,
    atkPerLevel: 0.7,
    preferredHeroes: ['刘备'],
    passiveSummary: '普攻22%触发1.6格圣剑眩晕0.65s',
    accent: '#4c7355',
    skillChargeMult: 1.18,
    holyStunChance: 0.22,
    holyStunRadius: 1.6,
    holyStunSec: 0.65,
  },
  {
    id: 'baodiao_bow',
    name: '落日弓',
    glyph: '弓',
    rarity: 'rare',
    forgeCost: 100,
    forgeIron: 4,
    baseAtk: 2.2,
    atkPerLevel: 0.9,
    preferredHeroes: ['黄忠', '黄祖'],
    passiveSummary: '射程 +1.2格，距离增伤最高 +50%',
    accent: '#b4742a',
    rangeBonus: 1.2,
    distanceDmgMaxBonus: 0.5,
  },
  {
    id: 'qinglong_blade',
    name: '青龙偃月刀',
    glyph: '刀',
    rarity: 'rare',
    forgeCost: 110,
    forgeIron: 4,
    baseAtk: 2.8,
    atkPerLevel: 1.0,
    preferredHeroes: ['关羽', '关平', '关兴'],
    passiveSummary: '击杀触发1.8格75%青龙溅射，斩杀<18%血小兵',
    accent: '#2f7c6e',
    aoeMult: 1.12,
    killCleaveRadius: 1.8,
    killCleaveDmgMult: 0.75,
    executeThreshold: 0.18,
  },
  {
    id: 'zhangba_spear',
    name: '丈八蛇矛',
    glyph: '矛',
    rarity: 'rare',
    forgeCost: 110,
    forgeIron: 4,
    baseAtk: 2.4,
    atkPerLevel: 0.9,
    preferredHeroes: ['张飞', '张苞', '张翼'],
    passiveSummary: '随级生成1/2/3条灵蛇噬咬眩晕，开大4s攻速×2',
    accent: '#6b4c8a',
    ccMult: 1.25,
    spawnsSpiritSnakes: true,
  },
  {
    id: 'sanjian_blade',
    name: '三尖刀',
    glyph: '刃',
    rarity: 'rare',
    forgeCost: 120,
    forgeIron: 4,
    baseAtk: 4.0,
    atkPerLevel: 1.0,
    preferredHeroes: ['关平', '关羽', '关兴'],
    passiveSummary: '每10次普攻释放宽幅三尖刀气（关平额外强化）',
    accent: '#7c3aed',
    crescentEveryN: 10,
  },
  {
    id: 'diangang_spear',
    name: '点钢枪',
    glyph: '钢',
    rarity: 'epic',
    forgeCost: 170,
    forgeIron: 6,
    baseAtk: 3.0,
    atkPerLevel: 1.1,
    preferredHeroes: ['赵云', '马超', '张苞'],
    passiveSummary: '每次击杀叠加+3%攻与+3%攻速（上限15层）',
    accent: '#a63a50',
    killStackBonus: 0.03,
    killStackMax: 15,
  },
  {
    id: 'guding_blade',
    name: '古锭刀',
    glyph: '锭',
    rarity: 'epic',
    forgeCost: 190,
    forgeIron: 6,
    baseAtk: 2.8,
    atkPerLevel: 1.0,
    preferredHeroes: [],
    passiveSummary: '攻击产 +1 包子（内置冷却 8 秒）',
    accent: '#b8860b',
    bunOnHitCd: 8,
  },
];

const WEAPON_MAP = new Map<string, WeaponDef>(WEAPON_CATALOG.map((w) => [w.id, w]));

export function migrateLegacyWeaponId(id: string): string {
  return LEGACY_WEAPON_ID_MAP[id] ?? id;
}

export function getWeaponById(id: string): WeaponDef | undefined {
  return WEAPON_MAP.get(id) ?? WEAPON_MAP.get(migrateLegacyWeaponId(id));
}

export function isWeaponPreferredFor(def: WeaponDef, heroName: string): boolean {
  return def.preferredHeroes.includes(heroName);
}

/** 计算武器当前阶级提供的攻击力（若授兵给契合名将，额外 +15%） */
export function getWeaponAtk(def: WeaponDef, level: number, heroName?: string): number {
  const lv = Math.max(1, Math.min(MAX_WEAPON_LEVEL, Math.floor(level)));
  const raw = def.baseAtk + (lv - 1) * def.atkPerLevel;
  const mult = heroName && def.preferredHeroes.includes(heroName) ? 1.15 : 1;
  return Number((raw * mult).toFixed(2));
}

export function getWeaponUpgradeCost(level: number): number | null {
  const lv = Math.floor(level);
  if (lv < 1 || lv >= MAX_WEAPON_LEVEL) return null;
  return WEAPON_UPGRADE_COSTS[lv - 1] ?? null;
}

export function getWeaponUpgradeIronCost(level: number): number | null {
  const lv = Math.floor(level);
  if (lv < 1 || lv >= MAX_WEAPON_LEVEL) return null;
  return WEAPON_UPGRADE_IRON_COSTS[lv - 1] ?? null;
}
