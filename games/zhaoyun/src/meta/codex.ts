import {
  BRUSH_CHARGE_KILLS,
  DRILL_SUCCESS_CHANCE,
  HASTE_UNIT_DURATION_SEC,
  HASTE_UNIT_MULT,
  HERO_CHAR_SELL_BUNS,
  HERO_FUSED_SELL_BUNS,
  INK_SLOW_DURATION_SEC,
  INK_SLOW_MULT,
  SOLDIER_SELL_BUNS,
  TACTICAL_COOLDOWNS,
  TALISMAN_CHARGE_KILLS,
  TRAP_BOSS_STUN_SEC,
  TRAP_CHARGES,
  TRAP_STUN_SEC,
} from '../core/balance';
import type { BossTrait } from '../core/types';
import { peasantInterval, SOLDIER_STATS, soldierAspd, soldierDamage } from '../core/units';

export interface SoldierCodexEntry {
  id: string;
  glyph: string;
  name: string;
  roleTag: string;
  rangeText: string;
  statsText: string;
  tip: string;
}

export interface BossCodexEntry {
  name: string;
  trait: BossTrait;
  traitLabel: string;
  heartDamage: number;
  traitDesc: string;
  counterTip: string;
}

export interface TacticalCodexEntry {
  id: string;
  glyph: string;
  name: string;
  hotkey: string;
  category: 'tool' | 'tactical';
  costOrCd: string;
  desc: string;
  tip: string;
}

/** 兵种与基础功能单位图鉴（数值直接同步自 src/core/units.ts 与 balance.ts） */
export const SOLDIER_CODEX: readonly SoldierCodexEntry[] = [
  {
    id: 'dao',
    glyph: '刀',
    name: '刀兵',
    roleTag: '单体近战',
    rangeText: `射程 ${SOLDIER_STATS['刀'].range}格`,
    statsText: `攻击 ${soldierDamage('刀', 1)}→${soldierDamage('刀', 5)} · 攻速 ${soldierAspd('刀', 1)}→${soldierAspd('刀', 5)}`,
    tip: '放凸出格或三面临路位可覆盖5格路线，同级合成攻速与伤害双涨，后期多余兵可点详情遣散回包子。',
  },
  {
    id: 'gong',
    glyph: '弓',
    name: '弓手',
    roleTag: '远程单体',
    rangeText: `射程 ${SOLDIER_STATS['弓'].range}格`,
    statsText: `攻击 ${soldierDamage('弓', 1)}→${soldierDamage('弓', 5)} · 攻速 ${soldierAspd('弓', 1)}→${soldierAspd('弓', 5)}`,
    tip: '全兵种最远射程且箭矢自动跟踪，配合宝物「御敌千里」射程 +50%，坐镇安全内格收割残血。',
  },
  {
    id: 'qiang',
    glyph: '枪',
    name: '枪兵',
    roleTag: '贯穿3敌',
    rangeText: `射程 ${SOLDIER_STATS['枪'].range}格`,
    statsText: `攻击 ${soldierDamage('枪', 1)}→${soldierDamage('枪', 5)} · 攻速 ${soldierAspd('枪', 1)}→${soldierAspd('枪', 5)}`,
    tip: '直线长枪最多贯穿 3 名敌军，对准长直道路输出效率极高。',
  },
  {
    id: 'qi',
    glyph: '骑',
    name: '骑兵',
    roleTag: '全周范围',
    rangeText: `射程 ${SOLDIER_STATS['骑'].range}格`,
    statsText: `攻击 ${soldierDamage('骑', 1)}→${soldierDamage('骑', 5)} · 攻速 ${soldierAspd('骑', 1)}→${soldierAspd('骑', 5)}`,
    tip: '360° 同时枪刺周围所有敌兵，拐角与密集兵潮的最佳清线核心。',
  },
  {
    id: 'nong',
    glyph: '农',
    name: '农夫',
    roleTag: '产粮经济',
    rangeText: '全图产包子',
    statsText: `每 ${peasantInterval(1)}s→${peasantInterval(5)}s +1包子 · 满级5级`,
    tip: '前期可用练兵符/神兵符速养高阶农，中后期满编后点击遣散（最高返 18 包子）或改字笔转兵腾位！',
  },
  {
    id: 'chan',
    glyph: '铲',
    name: '铁铲',
    roleTag: '开垦工具',
    rangeText: '一次性消耗',
    statsText: '解锁 1 格深灰未开发阵地',
    tip: '拖至暗格即可开辟新阵地，优先挖掘三面临路的凸出黄金格；佩戴「洛阳铲」每60秒自动产1铲。',
  },
];

/** 6 位三国敌将 Boss 图鉴（每 5 波登场，对应 engine.ts BOSS_DEFS 与特质机制） */
export const BOSS_CODEX: readonly BossCodexEntry[] = [
  {
    name: '张宝',
    trait: 'mystic',
    traitLabel: '妖术',
    heartDamage: 2,
    traitDesc: '每 4.5 秒施放妖术，回复 6% 最大生命并短暂提速 22%。',
    counterTip: '搭配高爆发名将与马超破甲持续集火压血，切忌输出不足陷入回血拉锯。',
  },
  {
    name: '张梁',
    trait: 'tanky',
    traitLabel: '蛮力',
    heartDamage: 2,
    traitDesc: '厚甲重盾，常驻减免 18% 非灼烧直接伤害。',
    counterTip: '灼烧伤害（黄忠/黄盖）无视重甲减免，搭配马超破甲（+20% 易伤）与点钢枪叠加输出快速击穿。',
  },
  {
    name: '张角',
    trait: 'mystic',
    traitLabel: '妖术',
    heartDamage: 2,
    traitDesc: '每 4.5 秒回血 6% 并加速突进，同时施放妖术令同场黄巾小兵移速 +28%（持续 3.5 秒）。',
    counterTip: '弯道布设「陷阱」并配合张飞大喝、刘备圣剑/倚天剑强控，防止加速兵潮趁机冲线。',
  },
  {
    name: '董卓',
    trait: 'tanky',
    traitLabel: '蛮力',
    heartDamage: 3,
    traitDesc: '超高血量叠加 18% 非灼烧减伤，突破阿斗将一次性碎裂 3 颗红心。',
    counterTip: '切勿放近终盘！提前开垦凸出位并集结高等级名将、万箭齐发与青龙斩集火。',
  },
  {
    name: '华雄',
    trait: 'brisk',
    traitLabel: '疾风',
    heartDamage: 2,
    traitDesc: '天生高移速，每 3.8 秒触发「疾驰」冲刺 1.25 秒（移速 +45%）。',
    counterTip: '善用「陷阱」、张飞丈八灵蛇、黄祖减速箭或「淤泥」宝物压制移速。',
  },
  {
    name: '吕布',
    trait: 'warlord',
    traitLabel: '无双',
    heartDamage: 3,
    traitDesc: '每 4.2 秒释放「无双」震慑波，令全军攻速 -22%（1.8 秒），破阵伤 3 心。',
    counterTip: '刘备「仁德圣剑」全军鼓舞可抵御无双震慑，配合「攻速符」定向给主力输出拉满攻速！',
  },
];

/** 2 大充能秘宝 + 核心 4 战术图鉴（与 profile.test.ts 兼容） */
export const TACTICAL_CODEX: readonly TacticalCodexEntry[] = [
  {
    id: 'brush',
    glyph: '笔',
    name: '改字笔',
    hotkey: 'Q',
    category: 'tool',
    costOrCd: `斩敌 ${BRUSH_CHARGE_KILLS} 满充能`,
    desc: '充能快于神兵符！改写单字或兵种（保留原等级），支持兵种与「农」双向互转。',
    tip: '点击或直接从「笔」拖向目标单位，优先提示可立即合将的绝配字！',
  },
  {
    id: 'talisman',
    glyph: '神',
    name: '神兵符',
    hotkey: 'E',
    category: 'tool',
    costOrCd: `斩敌 ${TALISMAN_CHARGE_KILLS} 满充能`,
    desc: '100% 稳妥令任意未满级兵种、农夫或 2 格合体名将直升 1 级。',
    tip: '点击或拖向单位可实时预览「Lv.X → Lv.(X+1)」，优先升金将或高阶农夫。',
  },
  {
    id: 'drill',
    glyph: '练',
    name: '练兵符',
    hotkey: '1',
    category: 'tactical',
    costOrCd: `冷却 ${TACTICAL_COOLDOWNS.drill}s`,
    desc: `${Math.round(DRILL_SUCCESS_CHANCE * 100)}% 概率使指定未满级单位直升 1 级，未中不降级。`,
    tip: '点按钮后点击己方单位定向升星（再点按钮或按 1 键自动选优），速养高阶农与核心名将！',
  },
  {
    id: 'goldShovel',
    glyph: '铲',
    name: '金铲',
    hotkey: '2',
    category: 'tactical',
    costOrCd: `冷却 ${TACTICAL_COOLDOWNS.goldShovel}s`,
    desc: '不消耗营帐铁铲，自动开垦己方战区 1 格战略价值最高的暗格。',
    tip: '缓解前期抽不到铲子的困境，冷却一好即可一键挖开凸出黄金位。',
  },
  {
    id: 'trap',
    glyph: '陷',
    name: '陷阱',
    hotkey: '3',
    category: 'tactical',
    costOrCd: `冷却 ${TACTICAL_COOLDOWNS.trap}s`,
    desc: `在最前排敌军前方布设陷坑，困住最多 ${TRAP_CHARGES} 敌 ${TRAP_STUN_SEC} 秒（Boss ${TRAP_BOSS_STUN_SEC} 秒）。`,
    tip: '专克华雄疾驰与张角加速兵潮，也可在危急关头临门一脚定住漏网之鱼。',
  },
  {
    id: 'inkSpill',
    glyph: '砚',
    name: '砚台',
    hotkey: '4',
    category: 'tactical',
    costOrCd: `冷却 ${TACTICAL_COOLDOWNS.inkSpill}s`,
    desc: `打翻砚台向敌方半场泼墨，令敌方全军攻速 -${Math.round((1 - INK_SLOW_MULT) * 100)}%，持续 ${INK_SLOW_DURATION_SEC} 秒。`,
    tip: '在 Boss 波或敌方防线吃紧时泼墨干扰，加速击穿敌方阿斗！',
  },
];

/** 扩展妙计：攻速符（快捷键 5）与棋盘遣散回收机制 */
export const EXTRA_TACTICAL_CODEX: readonly TacticalCodexEntry[] = [
  {
    id: 'haste',
    glyph: '速',
    name: '攻速符',
    hotkey: '5',
    category: 'tactical',
    costOrCd: `冷却 ${TACTICAL_COOLDOWNS.haste}s`,
    desc: `令指定单位攻速提升 +${Math.round((HASTE_UNIT_MULT - 1) * 100)}%，持续 ${HASTE_UNIT_DURATION_SEC} 秒。`,
    tip: '点按钮后指定主力名将（再点或按 5 自动给最高输出），攻速越高大招与专武触发越快！',
  },
  {
    id: 'sell',
    glyph: '遣',
    name: '遣散回收',
    hotkey: '点将',
    category: 'tool',
    costOrCd: '无冷却',
    desc: `点击己方棋盘单位打开详情卡，点击「遣散」腾出格位并返还包子：兵/农 ${SOLDIER_SELL_BUNS.slice(1).join('/')}，单字 ${HERO_CHAR_SELL_BUNS}，名将 ${HERO_FUSED_SELL_BUNS.slice(1).join('/')}。`,
    tip: '农民流成型后及时遣散低阶兵或富余农夫，腾出黄金格位铺满强力名将！',
  },
];

export const ALL_TACTICAL_CODEX: readonly TacticalCodexEntry[] = [
  ...TACTICAL_CODEX,
  ...EXTRA_TACTICAL_CODEX,
];
