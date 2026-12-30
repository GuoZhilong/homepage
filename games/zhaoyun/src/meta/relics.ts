export type RelicId =
  | 'luoyang_shovel'
  | 'big_bun'
  | 'xuming_dan'
  | 'mojin_captain'
  | 'mire_mud'
  | 'hero_banner'
  | 'meteor_stone'
  | 'imperial_jade'
  | 'promotion'
  | 'far_sight'
  | 'full_throttle';

export const MAX_EQUIPPED_RELICS = 3;

export interface RelicDef {
  id: RelicId;
  name: string;
  glyph: string;
  rarity: 'common' | 'rare' | 'epic';
  price: number;
  shortEffect: string;
  detail: string;
  accent: string;
}

/** 11 件神秘商人随身宝物（购买后永久持有，战前最多装备 3 件并在局内实装生效） */
export const RELIC_CATALOG: readonly RelicDef[] = [
  {
    id: 'luoyang_shovel',
    name: '洛阳铲',
    glyph: '铲',
    rarity: 'common',
    price: 80,
    shortEffect: '开局赠1铲，每60秒生成1铲',
    detail: '开局赠 1 把铁铲入营帐，且战斗中每 60 秒自动生成 1 把铁铲（营帐已满时自动开垦 1 格最优暗格）。',
    accent: '#6b7280',
  },
  {
    id: 'big_bun',
    name: '大补丸',
    glyph: '丸',
    rarity: 'common',
    price: 90,
    shortEffect: '开局额外 +15 包子',
    detail: '开局额外获得 +15 包子，抢占前期征兵先机。',
    accent: '#7c6344',
  },
  {
    id: 'xuming_dan',
    name: '续命丹',
    glyph: '丹',
    rarity: 'common',
    price: 110,
    shortEffect: '阿斗红心 +3，首伤 +6 包子',
    detail: '己方阿斗红心上限与初始红心 +3（6→9），且首次失心额外返还 +6 包子。',
    accent: '#b84438',
  },
  {
    id: 'mojin_captain',
    name: '摸金校尉',
    glyph: '摸',
    rarity: 'rare',
    price: 130,
    shortEffect: '斩敌30%掉+1包子，结算金+25%',
    detail: '斩敌有 30% 概率额外掉 +1 包子，且战后结算金币 +25%。',
    accent: '#4f5d95',
  },
  {
    id: 'mire_mud',
    name: '淤泥',
    glyph: '泥',
    rarity: 'rare',
    price: 140,
    shortEffect: '敌兵移速 -12%，陷阱 +0.8s',
    detail: '己方战区敌兵移速永久 -12%，且陷阱困敌时长 +0.8 秒。',
    accent: '#526b5c',
  },
  {
    id: 'hero_banner',
    name: '聚将旗',
    glyph: '旗',
    rarity: 'rare',
    price: 160,
    shortEffect: '征兵抽中名将字权重 +35%',
    detail: '征兵抽中武将单字权重 +35%，更易合成名将。',
    accent: '#7a4ca6',
  },
  {
    id: 'meteor_stone',
    name: '陨石',
    glyph: '陨',
    rarity: 'epic',
    price: 200,
    shortEffect: '每波3秒天降陨石重创前排3敌',
    detail: '每波开战 3 秒后天降陨石，重创我方战区前排最多 3 敌（22% 最大生命伤害 + 眩晕 0.9 秒）。',
    accent: '#c83e2b',
  },
  {
    id: 'imperial_jade',
    name: '传国玉玺',
    glyph: '玺',
    rarity: 'epic',
    price: 260,
    shortEffect: '全军伤害 +15%，笔/符充能 +25%',
    detail: '我方全军（兵种与名将）伤害 +15%，笔/神兵符击杀充能 +25%。',
    accent: '#b8860b',
  },
  {
    id: 'promotion',
    name: '升职',
    glyph: '升',
    rarity: 'rare',
    price: 150,
    shortEffect: '征兵兵种22%概率直接为Lv.2',
    detail: '征兵抽出的兵种有 22% 概率直接以 Lv.2 形态登场，大幅提速前期成型。',
    accent: '#d97706',
  },
  {
    id: 'far_sight',
    name: '御敌千里',
    glyph: '远',
    rarity: 'rare',
    price: 160,
    shortEffect: '远程单位攻击范围 +50%',
    detail: '所有远程单位（弓、黄忠、黄祖）攻击范围永久 +50%，全屏压制敌军。',
    accent: '#0f766e',
  },
  {
    id: 'full_throttle',
    name: '齐头并进',
    glyph: '进',
    rarity: 'epic',
    price: 220,
    shortEffect: '我军攻速 +50%，己方敌兵移速 +30%',
    detail: '双刃高风险宝物：我方全军攻速 +50%，同时己方战区敌兵移速 +30%。',
    accent: '#9f1239',
  },
];

const RELIC_MAP = new Map<string, RelicDef>(RELIC_CATALOG.map((r) => [r.id, r]));

export function getRelicById(id: string): RelicDef | undefined {
  return RELIC_MAP.get(id);
}

export function hasRelic(relicIds: readonly string[], id: RelicId): boolean {
  return relicIds.includes(id);
}
