import type { MatchFeatureFlags, StageMatchConfig } from '../core/types';
import { getMapById } from '../core/maps';

export type MetaSystemId = 'merchant' | 'codex' | 'backpack';

export type UnlockFeatureId =
  | 'merchant'
  | 'talisman'
  | 'map_changbanpo'
  | 'brush'
  | 'peasant'
  | 'codex'
  | 'backpack'
  | 'tac_drill'
  | 'tac_haste'
  | 'tac_goldShovel'
  | 'map_chibi'
  | 'tac_trap'
  | 'tac_inkSpill'
  | 'endless';

export interface UnlockDisplayInfo {
  id: UnlockFeatureId;
  label: string;
  desc: string;
  category: 'system' | 'mechanic' | 'map';
}

export interface StageDef {
  stage: number;
  title: string;
  mapId: string;
  mapName: string;
  rivalName: string;
  difficultyTag: string;
  aiHearts: number;
  aiStartBuns: number;
  aiThinkInterval: number;
  minionHpScale?: number;
  baseGoldDrop: number;
  baseIronDrop: number;
  firstClearIronBonus: number;
  defeatIronDrop: number;
  canDropWeapon: boolean;
  features: MatchFeatureFlags;
  firstClearUnlocks: readonly UnlockFeatureId[];
  unlockPreviewText: string | null;
  introTip: string | null;
}

export interface MetaUnlocks {
  merchant: boolean;
  codex: boolean;
  backpack: boolean;
  changbanpo: boolean;
  chibi: boolean;
  endless: boolean;
}

const UNLOCK_DISPLAY_MAP: Record<UnlockFeatureId, UnlockDisplayInfo> = {
  merchant: {
    id: 'merchant',
    label: '神秘商人',
    desc: '消耗金币购置随身宝物，战前最多佩戴 3 件强化战力',
    category: 'system',
  },
  talisman: {
    id: 'talisman',
    label: '神兵符',
    desc: '斩敌充能满后立即为任意兵种或名将提升 1 级',
    category: 'mechanic',
  },
  map_changbanpo: {
    id: 'map_changbanpo',
    label: '新战场 · 长坂坡',
    desc: '开启长坂桥孤岛伏击地形，纵横拦截敌军',
    category: 'map',
  },
  brush: {
    id: 'brush',
    label: '改字笔',
    desc: '充能满后改写单字或兵种，精准凑齐绝世名将',
    category: 'mechanic',
  },
  peasant: {
    id: 'peasant',
    label: '农夫「农」',
    desc: '征兵加入经济单位「农」，上阵持续生产包子',
    category: 'mechanic',
  },
  codex: {
    id: 'codex',
    label: '兵书图鉴',
    desc: '查阅名将合体配方、兵种属性与敌将弱点',
    category: 'system',
  },
  backpack: {
    id: 'backpack',
    label: '武器背包',
    desc: '消耗金币与精铁锻造强化三国神兵，授兵名将',
    category: 'system',
  },
  tac_drill: {
    id: 'tac_drill',
    label: '战术 · 练兵符',
    desc: '75% 概率使指定未满级单位直接升 1 级（未中不降级）',
    category: 'mechanic',
  },
  tac_haste: {
    id: 'tac_haste',
    label: '战术 · 攻速符',
    desc: '令指定单位攻速提升 +50%，持续 6 秒',
    category: 'mechanic',
  },
  tac_goldShovel: {
    id: 'tac_goldShovel',
    label: '战术 · 金铲',
    desc: '免消耗自动开垦 1 格价值最高的未开发暗格',
    category: 'mechanic',
  },
  map_chibi: {
    id: 'map_chibi',
    label: '新战场 · 赤壁',
    desc: '开启双半岛江岸地形，迎战周瑜水师',
    category: 'map',
  },
  tac_trap: {
    id: 'tac_trap',
    label: '战术 · 陷阱',
    desc: '在己方道路布设陷坑，定身前排敌军 2.4 秒',
    category: 'mechanic',
  },
  tac_inkSpill: {
    id: 'tac_inkSpill',
    label: '战术 · 砚台',
    desc: '打翻砚台向敌方半场泼墨，令敌军攻速降低 25%',
    category: 'mechanic',
  },
  endless: {
    id: 'endless',
    label: '无双征途',
    desc: '开启第 6 关及无限递增强敌挑战，掉落更丰厚精铁与神兵',
    category: 'system',
  },
};

export function getUnlockDisplayInfo(id: UnlockFeatureId): UnlockDisplayInfo {
  return UNLOCK_DISPLAY_MAP[id];
}

/** 第 1–5 关主线渐进解锁阶梯（第 6 关起进入无双无限递增征途） */
export const CAMPAIGN_STAGES: readonly StageDef[] = [
  {
    stage: 1,
    title: '第 1 关 · 虎牢关',
    mapId: 'hulaoguan',
    mapName: '虎牢关',
    rivalName: '黄巾先锋',
    difficultyTag: '初阵',
    aiHearts: 4,
    aiStartBuns: 14,
    aiThinkInterval: 2.4,
    minionHpScale: 0.85,
    baseGoldDrop: 70,
    baseIronDrop: 2,
    firstClearIronBonus: 2,
    defeatIronDrop: 1,
    canDropWeapon: false,
    features: {
      talisman: false,
      brush: false,
      peasant: false,
      tacticals: [],
    },
    firstClearUnlocks: ['merchant', 'talisman'],
    unlockPreviewText: '神秘商人 · 神兵符',
    introTip: null,
  },
  {
    stage: 2,
    title: '第 2 关 · 虎牢关',
    mapId: 'hulaoguan',
    mapName: '虎牢关',
    rivalName: '华雄前军',
    difficultyTag: '进阶',
    aiHearts: 5,
    aiStartBuns: 16,
    aiThinkInterval: 1.8,
    minionHpScale: 1.0,
    baseGoldDrop: 85,
    baseIronDrop: 3,
    firstClearIronBonus: 2,
    defeatIronDrop: 1,
    canDropWeapon: false,
    features: {
      talisman: true,
      brush: false,
      peasant: false,
      tacticals: [],
    },
    firstClearUnlocks: ['map_changbanpo', 'brush', 'peasant', 'codex'],
    unlockPreviewText: '长坂坡 · 改字笔 · 农夫 · 兵书图鉴',
    introTip: '新机制【神兵符】：斩敌充能满后点「神兵」或按 E，直接为任意单位升 1 级！',
  },
  {
    stage: 3,
    title: '第 3 关 · 长坂坡',
    mapId: 'changbanpo',
    mapName: '长坂坡',
    rivalName: '夏侯渊',
    difficultyTag: '激战',
    aiHearts: 5,
    aiStartBuns: 18,
    aiThinkInterval: 1.4,
    minionHpScale: 1.0,
    baseGoldDrop: 100,
    baseIronDrop: 4,
    firstClearIronBonus: 2,
    defeatIronDrop: 1,
    canDropWeapon: false,
    features: {
      talisman: true,
      brush: true,
      peasant: true,
      tacticals: [],
    },
    firstClearUnlocks: ['backpack', 'tac_drill', 'tac_haste', 'tac_goldShovel'],
    unlockPreviewText: '武器背包 · 练兵符 · 攻速符 · 金铲',
    introTip: '新机制【改字笔 & 农夫】：笔满充能可改字凑名将；「农」上阵持续产包子！',
  },
  {
    stage: 4,
    title: '第 4 关 · 长坂坡',
    mapId: 'changbanpo',
    mapName: '长坂坡',
    rivalName: '张辽',
    difficultyTag: '险关',
    aiHearts: 6,
    aiStartBuns: 20,
    aiThinkInterval: 1.1,
    minionHpScale: 1.0,
    baseGoldDrop: 115,
    baseIronDrop: 5,
    firstClearIronBonus: 3,
    defeatIronDrop: 2,
    canDropWeapon: true,
    features: {
      talisman: true,
      brush: true,
      peasant: true,
      tacticals: ['drill', 'haste', 'goldShovel'],
    },
    firstClearUnlocks: ['map_chibi', 'tac_trap', 'tac_inkSpill'],
    unlockPreviewText: '赤壁 · 陷阱 · 砚台',
    introTip: '新战术【练兵符 & 攻速符 & 金铲】：概率升星、定向攻速 +50% 或自动开垦黄金暗格！',
  },
  {
    stage: 5,
    title: '第 5 关 · 赤壁',
    mapId: 'chibi',
    mapName: '赤壁',
    rivalName: '周瑜水师',
    difficultyTag: '决战',
    aiHearts: 6,
    aiStartBuns: 20,
    aiThinkInterval: 0.9,
    minionHpScale: 1.0,
    baseGoldDrop: 135,
    baseIronDrop: 6,
    firstClearIronBonus: 3,
    defeatIronDrop: 2,
    canDropWeapon: true,
    features: {
      talisman: true,
      brush: true,
      peasant: true,
      tacticals: ['drill', 'haste', 'goldShovel', 'trap', 'inkSpill'],
    },
    firstClearUnlocks: ['endless'],
    unlockPreviewText: '无双征途（无限递增挑战）',
    introTip: '全战术就绪【陷阱 & 砚台】：路中布陷定身敌兵，打翻砚台泼墨降敌攻速！',
  },
];

const ENDLESS_MAP_CYCLE = ['chibi', 'hulaoguan', 'changbanpo'] as const;
const ENDLESS_RIVAL_CYCLE = ['吕布无双', '曹操', '司马懿'] as const;

export function getStageDef(stage: number): StageDef {
  const s = Number.isFinite(stage) ? Math.max(1, Math.floor(stage)) : 1;
  if (s <= CAMPAIGN_STAGES.length) {
    const preset = CAMPAIGN_STAGES[s - 1];
    return {
      ...preset,
      features: {
        ...preset.features,
        tacticals: [...preset.features.tacticals],
      },
    };
  }

  const offset = s - 6;
  const mapId = ENDLESS_MAP_CYCLE[offset % ENDLESS_MAP_CYCLE.length];
  const mapName = getMapById(mapId).name;
  const rivalName = ENDLESS_RIVAL_CYCLE[offset % ENDLESS_RIVAL_CYCLE.length];

  return {
    stage: s,
    title: `第 ${s} 关 · ${mapName}`,
    mapId,
    mapName,
    rivalName,
    difficultyTag: '无双',
    aiHearts: Math.min(9, 6 + Math.floor((s - 5) / 2)),
    aiStartBuns: Math.min(34, 22 + offset * 2),
    aiThinkInterval: Number(Math.max(0.55, 0.85 - offset * 0.05).toFixed(2)),
    minionHpScale: 1.0,
    baseGoldDrop: 145 + offset * 15,
    baseIronDrop: 7 + offset,
    firstClearIronBonus: 3,
    defeatIronDrop: Math.min(5, 2 + Math.floor((s - 5) / 2)),
    canDropWeapon: true,
    features: {
      talisman: true,
      brush: true,
      peasant: true,
      tacticals: ['drill', 'haste', 'goldShovel', 'trap', 'inkSpill'],
    },
    firstClearUnlocks: [],
    unlockPreviewText: null,
    introTip: null,
  };
}

export function getMaxUnlockedStage(profile: { highestClearedStage: number }): number {
  const cleared = Number.isFinite(profile.highestClearedStage)
    ? Math.max(0, Math.floor(profile.highestClearedStage))
    : 0;
  return cleared + 1;
}

export function getMetaUnlocks(profile: { highestClearedStage: number }): MetaUnlocks {
  const cleared = Number.isFinite(profile.highestClearedStage)
    ? Math.max(0, Math.floor(profile.highestClearedStage))
    : 0;
  return {
    merchant: cleared >= 1,
    codex: cleared >= 2,
    changbanpo: cleared >= 2,
    backpack: cleared >= 3,
    chibi: cleared >= 4,
    endless: cleared >= 5,
  };
}

export function isStageMechanicNew(
  profile: { highestClearedStage: number },
  stage: number,
): boolean {
  const s = Number.isFinite(stage) ? Math.max(1, Math.floor(stage)) : 1;
  const cleared = Number.isFinite(profile.highestClearedStage)
    ? Math.max(0, Math.floor(profile.highestClearedStage))
    : 0;
  const def = getStageDef(s);
  return s >= 2 && s > cleared && def.introTip !== null;
}

export function stageToMatchConfig(stageDef: StageDef): StageMatchConfig {
  return {
    stageNumber: stageDef.stage,
    rivalName: stageDef.rivalName,
    aiHearts: stageDef.aiHearts,
    aiStartBuns: stageDef.aiStartBuns,
    aiThinkInterval: stageDef.aiThinkInterval,
    minionHpScale: stageDef.minionHpScale ?? 1.0,
  };
}
