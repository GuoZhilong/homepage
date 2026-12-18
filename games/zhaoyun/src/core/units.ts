import {
  HERO_CD_MULT,
  HERO_DMG_MULT,
  SINGLE_CHAR_DAMAGE,
  SOLDIER_COOLDOWN_BY_LEVEL,
  SOLDIER_DAMAGE_BY_LEVEL,
} from './balance';
import type { HeroRarity, SoldierKind } from './types';

export interface SoldierStat {
  kind: SoldierKind;
  range: number; // in cells
  projSpeed: number; // cells/sec (0 = melee)
  pierce: number;
  cleaveRadius: number;
  color: string;
}

export const SOLDIER_KINDS: SoldierKind[] = ['刀', '枪', '弓', '骑'];

export const SOLDIER_STATS: Record<SoldierKind, SoldierStat> = {
  刀: { kind: '刀', range: 1.75, projSpeed: 0, pierce: 1, cleaveRadius: 0.85, color: '#1e1c1a' },
  枪: { kind: '枪', range: 2.5, projSpeed: 10.5, pierce: 3, cleaveRadius: 0, color: '#1e1c1a' },
  弓: { kind: '弓', range: 4.0, projSpeed: 11.5, pierce: 1, cleaveRadius: 0, color: '#1e1c1a' },
  骑: { kind: '骑', range: 2.1, projSpeed: 0, pierce: 2, cleaveRadius: 0.7, color: '#1e1c1a' },
};

function clampLvIdx(level: number): number {
  return Math.max(0, Math.min(4, Math.floor(level) - 1));
}

export function soldierDamage(kind: SoldierKind, level: number): number {
  return SOLDIER_DAMAGE_BY_LEVEL[kind][clampLvIdx(level)];
}

export function soldierCooldown(kind: SoldierKind, level: number): number {
  return SOLDIER_COOLDOWN_BY_LEVEL[kind][clampLvIdx(level)];
}

export function singleCharDamage(level: number): number {
  return SINGLE_CHAR_DAMAGE[clampLvIdx(level)];
}

export interface HeroRecipe {
  left: string;
  right: string;
  name: string;
  rarity: 'gold' | 'purple';
  baseDamage: number;
  cooldown: number;
  range: number;
  skillId: string;
  skillName: string;
  skillCd: number;
}

export const HERO_RECIPES: HeroRecipe[] = [
  // 6 位金框核心名将（1 级 7–11，5 级 62–97，大招约 140–340，贴合实机第 13–18 波跳字）
  { left: '赵', right: '云', name: '赵云', rarity: 'gold', baseDamage: 9, cooldown: 0.62, range: 2.9, skillId: 'zhaoyun', skillName: '七进七出', skillCd: 6.0 },
  { left: '关', right: '羽', name: '关羽', rarity: 'gold', baseDamage: 11, cooldown: 0.82, range: 2.7, skillId: 'guanyu', skillName: '青龙斩', skillCd: 6.4 },
  { left: '张', right: '飞', name: '张飞', rarity: 'gold', baseDamage: 9, cooldown: 0.72, range: 2.5, skillId: 'zhangfei', skillName: '当阳爆喝', skillCd: 6.0 },
  { left: '黄', right: '忠', name: '黄忠', rarity: 'gold', baseDamage: 8, cooldown: 0.72, range: 4.6, skillId: 'huangzhong', skillName: '烈焰神箭', skillCd: 6.8 },
  { left: '刘', right: '备', name: '刘备', rarity: 'gold', baseDamage: 7, cooldown: 0.76, range: 3.1, skillId: 'liubei', skillName: '仁德号令', skillCd: 7.2 },
  { left: '马', right: '超', name: '马超', rarity: 'gold', baseDamage: 8, cooldown: 0.56, range: 2.8, skillId: 'machao', skillName: '锦骑突袭', skillCd: 5.8 },

  // 6 位紫框次级名将
  { left: '关', right: '平', name: '关平', rarity: 'purple', baseDamage: 6, cooldown: 0.78, range: 2.4, skillId: 'guanping', skillName: '拖刀斩', skillCd: 6.5 },
  { left: '关', right: '兴', name: '关兴', rarity: 'purple', baseDamage: 5, cooldown: 0.62, range: 2.5, skillId: 'guanxing', skillName: '疾风刺', skillCd: 6.0 },
  { left: '张', right: '苞', name: '张苞', rarity: 'purple', baseDamage: 6, cooldown: 0.74, range: 2.4, skillId: 'zhangbao', skillName: '蛇矛震', skillCd: 6.5 },
  { left: '张', right: '翼', name: '张翼', rarity: 'purple', baseDamage: 6, cooldown: 0.72, range: 2.7, skillId: 'zhangyi', skillName: '稳阵剑', skillCd: 6.5 },
  { left: '黄', right: '盖', name: '黄盖', rarity: 'purple', baseDamage: 5, cooldown: 0.78, range: 2.5, skillId: 'huanggai', skillName: '火攻', skillCd: 6.8 },
  { left: '黄', right: '祖', name: '黄祖', rarity: 'purple', baseDamage: 5, cooldown: 0.74, range: 3.8, skillId: 'huangzu', skillName: '乱箭', skillCd: 6.5 },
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
    weight: GOLD_CHARS.has(char) ? 2.2 : 1.0,
  }),
);

export function isGoldHeroChar(char: string): boolean {
  return GOLD_CHARS.has(char);
}

export interface ResolvedHero {
  name: string;
  rarity: HeroRarity;
  baseDamage: number;
  cooldown: number;
  range: number;
  skillId: string | null;
  skillCd: number;
}

export function resolveHeroPair(left: string, right: string): ResolvedHero {
  const recipe = RECIPE_MAP.get(left + right);
  if (recipe) {
    return {
      name: recipe.name,
      rarity: recipe.rarity,
      baseDamage: recipe.baseDamage,
      cooldown: recipe.cooldown,
      range: recipe.range,
      skillId: recipe.skillId,
      skillCd: recipe.skillCd,
    };
  }
  // 任意错拼生成蓝框杂牌将（如 刘云、马祖），只拿小木棍平 A
  return {
    name: left + right,
    rarity: 'blue',
    baseDamage: 2.2,
    cooldown: 0.92,
    range: 2.0,
    skillId: null,
    skillCd: 999,
  };
}

export function heroDamage(baseDamage: number, level: number): number {
  return Math.max(1, Math.round(baseDamage * HERO_DMG_MULT[clampLvIdx(level)]));
}

export function heroCooldown(baseCooldown: number, level: number): number {
  return baseCooldown * HERO_CD_MULT[clampLvIdx(level)];
}

export function heroLevel(leftLevel: number, rightLevel: number): number {
  return Math.max(leftLevel, rightLevel);
}

export function getHeroRecipe(name: string): HeroRecipe | undefined {
  return RECIPE_MAP.get(name);
}
