export type WeaponId =
  | 'liangyin_spear'
  | 'qinglong_blade'
  | 'zhangba_spear'
  | 'baodiao_bow'
  | 'shuanggu_sword'
  | 'qixing_blade'
  | 'fangtian_halberd'
  | 'feather_fan';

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
}

/** 8 件三国神兵（可锻造或战后掉落，Lv.1–5 强化，契合武将额外 +15% 攻击力） */
export const WEAPON_CATALOG: readonly WeaponDef[] = [
  {
    id: 'liangyin_spear',
    name: '亮银枪',
    glyph: '枪',
    rarity: 'common',
    forgeCost: 70,
    forgeIron: 2,
    baseAtk: 2.0,
    atkPerLevel: 0.8,
    preferredHeroes: ['赵云', '马超'],
    passiveSummary: '攻速 +8%',
    accent: '#4f6d7a',
    aspdMult: 1.08,
  },
  {
    id: 'shuanggu_sword',
    name: '双股剑',
    glyph: '剑',
    rarity: 'common',
    forgeCost: 80,
    forgeIron: 2,
    baseAtk: 1.8,
    atkPerLevel: 0.7,
    preferredHeroes: ['刘备'],
    passiveSummary: '技能充能 +18%',
    accent: '#4c7355',
    skillChargeMult: 1.18,
  },
  {
    id: 'baodiao_bow',
    name: '宝雕弓',
    glyph: '弓',
    rarity: 'rare',
    forgeCost: 100,
    forgeIron: 4,
    baseAtk: 2.2,
    atkPerLevel: 0.9,
    preferredHeroes: ['黄忠', '黄祖'],
    passiveSummary: '射程 +0.45格',
    accent: '#b4742a',
    rangeBonus: 0.45,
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
    passiveSummary: '范围斩击 +12%',
    accent: '#2f7c6e',
    aoeMult: 1.12,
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
    passiveSummary: '晕眩/减速 +25%',
    accent: '#6b4c8a',
    ccMult: 1.25,
  },
  {
    id: 'qixing_blade',
    name: '七星宝刀',
    glyph: '匕',
    rarity: 'epic',
    forgeCost: 170,
    forgeIron: 6,
    baseAtk: 3.2,
    atkPerLevel: 1.1,
    preferredHeroes: [],
    passiveSummary: '20%概率1.6倍暴击',
    accent: '#a63a50',
    critChance: 0.2,
  },
  {
    id: 'feather_fan',
    name: '鹅毛羽扇',
    glyph: '扇',
    rarity: 'epic',
    forgeCost: 190,
    forgeIron: 6,
    baseAtk: 2.6,
    atkPerLevel: 1.0,
    preferredHeroes: [],
    passiveSummary: '技能冷却 -18%',
    accent: '#3e638c',
    skillCdMult: 0.82,
  },
  {
    id: 'fangtian_halberd',
    name: '方天画戟',
    glyph: '戟',
    rarity: 'epic',
    forgeCost: 210,
    forgeIron: 6,
    baseAtk: 3.8,
    atkPerLevel: 1.3,
    preferredHeroes: [],
    passiveSummary: '对将领/精英伤害 +25%',
    accent: '#c83e2b',
    bossDmgMult: 1.25,
  },
];

const WEAPON_MAP = new Map<string, WeaponDef>(WEAPON_CATALOG.map((w) => [w.id, w]));

export function getWeaponById(id: string): WeaponDef | undefined {
  return WEAPON_MAP.get(id);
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
