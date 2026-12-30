export type Side = 'top' | 'bottom';

export type SoldierKind = '刀' | '枪' | '弓' | '骑';
export type HeroRarity = 'gold' | 'purple';
export type CellKind = 'void' | 'road' | 'locked' | 'unlocked'; // 8×10 满矩形棋盘不产生 'void'（保留兼容旧渲染判断）
export type GamePhase = 'opening' | 'battle';
export type GameSpeed = 1 | 2;
export type BossTrait = 'tanky' | 'brisk' | 'warlord' | 'mystic';
export type TacticalId = 'drill' | 'goldShovel' | 'trap' | 'inkSpill' | 'haste';

export type SfxEventKind =
  | 'recruit'
  | 'recruitFail'
  | 'drop'
  | 'swap'
  | 'merge'
  | 'heroFuse'
  | 'heroLevelUp'
  | 'shovelDig'
  | 'attack'
  | 'heroSkill'
  | 'enemyKill'
  | 'bossSpawn'
  | 'bossSkill'
  | 'adouHit'
  | 'brushUse'
  | 'talismanUse'
  | 'tacticalUse'
  | 'bunHarvest'
  | 'waveStart'
  | 'win'
  | 'lose';

export interface SfxEvent {
  kind: SfxEventKind;
  side?: Side;
  soldierKind?: SoldierKind;
  level?: number;
  rarity?: HeroRarity;
  skillId?: string;
  tacticalId?: TacticalId;
  isBoss?: boolean;
}

export interface GridPos {
  c: number;
  r: number;
}

export interface Vec2 {
  x: number;
  y: number;
}

export interface SoldierItem {
  id: number;
  type: 'soldier';
  kind: SoldierKind;
  level: number;
  atkTimer: number;
  morph: number; // 0..1 attack morph animation intensity
  aimAngle: number;
  hasTarget?: boolean;
  unitHasteTimer?: number;
  unitHasteMult?: number;
}

export interface HeroCharItem {
  id: number;
  type: 'heroChar';
  char: string;
  level: number;
  savedXp?: number;
}

export interface ShovelItem {
  id: number;
  type: 'shovel';
}

export interface PeasantItem {
  id: number;
  type: 'peasant';
  level: number;
  prodTimer: number;
  harvestPop: number;
  unitHasteTimer?: number;
  unitHasteMult?: number;
}

export interface HeroUnit {
  id: number;
  type: 'hero';
  side: Side;
  c: number; // left cell col (spans c and c+1)
  r: number;
  leftChar: string;
  rightChar: string;
  leftLevel: number;
  rightLevel: number;
  level: number; // 1..MAX_HERO_LEVEL (3)
  xp: number;
  name: string;
  rarity: HeroRarity;
  skillId: string;
  atkTimer: number;
  skillTimer: number;
  skillCd: number;
  attackCount: number;
  skillCharge: number; // 0..1 readiness (attack-driven + gentle passive trickle)
  lastSkillId?: string;
  morph: number;
  aimAngle: number;
  skillFlash: number; // 0..1
  unitHasteTimer?: number;
  unitHasteMult?: number;
  killStacks?: number; // 点钢枪击杀叠加层数（0..15）
}

export interface SpiritSnake {
  id: number;
  heroId: number;
  side: Side;
  x: number;
  y: number;
  atkTimer: number;
  enraged: boolean;
  enrageTimer: number;
  aimAngle: number;
  biteFlash: number;
}

export type BenchItem = SoldierItem | HeroCharItem | ShovelItem | PeasantItem;
export type CellOccupant =
  | SoldierItem
  | HeroCharItem
  | PeasantItem
  | { type: 'heroRef'; heroId: number; half: 'left' | 'right' };

export type DragLocation =
  | { zone: 'bench'; index: number }
  | { zone: 'board'; c: number; r: number };

export interface BoardCell {
  c: number;
  r: number;
  owner: Side;
  kind: CellKind;
  isSpawn: boolean;
  isGoal: boolean;
  occupant: CellOccupant | null;
  unlockPop: number; // 0..1 animation
  digTimer: number; // >0 while standing shovel digs into the newly unlocked cell
  digDuration: number;
}

export interface Enemy {
  id: number;
  side: Side;
  char: string;
  isBoss: boolean;
  isElite: boolean;
  bossTrait?: BossTrait;
  hp: number;
  maxHp: number;
  speed: number; // cells per second
  pathDist: number; // progress along waypoint polyline in cell units
  reward: number;
  damage: number;
  hitFlash: number; // 0..1
  recoil: number; // 0..1 hit knockback visual offset
  hitAngle: number;
  stunTimer: number; // >0 freezes movement
  slowTimer: number;
  burnTimer: number;
  burnDps: number;
  burnTick: number;
  wobblePhase: number;
  laneOffset: number; // 垂直路面的微小偏移（[-0.11, +0.11]，Boss 为 0）
  traitTimer?: number;
  surgeTimer?: number;
  armorShredTimer?: number; // 马超破甲：受击伤害 +20%
  minionHasteTimer?: number; // 张角妖术：同场小兵移速 +28%
}

export type ProjectileKind = 'arrow' | 'spear' | 'fireArrow' | 'crescent';

export interface Projectile {
  id: number;
  side: Side;
  kind: ProjectileKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  targetId: number | null;
  damage: number;
  life: number;
  maxLife: number;
  pierce: number;
  hitIds: number[];
  burnDps?: number;
  burnSec?: number;
  slowSec?: number;
  stunSec?: number;
  armorShredSec?: number;
  sourceHeroId?: number;
  color: string;
}

export type EffectKind =
  | 'slashArc'
  | 'cavalrySweep'
  | 'ring'
  | 'lightning'
  | 'inkSplatter'
  | 'dust'
  | 'mergeBurst'
  | 'dashLine'
  | 'aura'
  | 'shovelDig'
  | 'heartBreak'
  | 'flameRain'
  | 'sonicWave'
  | 'hitSpark'
  | 'spearLunge'
  | 'stuckArrow'
  | 'sell_bun'
  | 'crescent_wave'
  | 'flying_spear'
  | 'blade_cleave'
  | 'holy_sword_stun'
  | 'drill_result'
  | 'haste_aura'
  | 'mystic_haste';

export interface VisualEffect {
  id: number;
  kind: EffectKind;
  x: number;
  y: number;
  x2?: number;
  y2?: number;
  angle?: number;
  radius?: number;
  color: string;
  life: number;
  maxLife: number;
  skillId?: string;
}

export interface FloatingText {
  id: number;
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  scale: number;
  isBun?: boolean;
  life: number;
  maxLife: number;
}

export interface SpawnEntry {
  delay: number;
  char: string;
  isBoss: boolean;
  isElite?: boolean;
  bossTrait?: BossTrait;
  hp: number;
  speed: number;
  reward: number;
  damage: number;
}

export interface EquippedWeaponSpec {
  weaponId: string;
  level: number;
}

export interface RoadTrap {
  id: number;
  side: Side;
  pathDist: number;
  charges: number;
  maxCharges: number;
  life: number;
  maxLife: number;
  caughtIds: number[];
}

export interface SideState {
  side: Side;
  hearts: number;
  maxHearts: number;
  buns: number;
  recruitCount: number;
  recruitAnimTimer: number; // >0 期间用于播放「营」向 5 格槽位飞出的白色抛物线动画
  bench: (BenchItem | null)[];
  adouDist: number;
  adouArrived: boolean;
  spawnGateOpen: number; // 0..1 出怪木门开启进度（0=闭合，1=全开）
  brushCharge: number; // 0..1 改字笔充能进度
  talismanCharge: number; // 0..1 神兵符充能进度
  tacticals: Record<TacticalId, number>; // 各战术剩余冷却秒数（0 = 就绪）
  hasteTimer: number; // Liu Bei 团队攻速鼓舞 buff
  hasteMult: number;
  intimidateTimer: number; // Lv Bu warlord debuff (>0 reduces attack speed to 0.78x unless hasteTimer > 0)
  inkSlowTimer: number; // 敌方「砚台」泼墨减速（>0 期间攻速 ×0.75）
  dangerPulse: number; // 0..1 when enemy near goal
  goalHitFlash: number; // 0..1
  speechBubble: { text: string; timer: number } | null;
  aiTimer: number;
  activeRelics: string[];
  heroWeapons: Record<string, EquippedWeaponSpec>;
  xumingBonusUsed: boolean;
  meteorWaveFired: number;
  luoyangShovelTimer: number; // 洛阳铲每 60s 自动产铲倒计时
  gudingBunCd: number; // 古锭刀产包子 8s 内置冷却
  weaponKillStacks: Record<string, number>; // 点钢枪击杀叠加（按武将名跨移位保留）
}

export interface GameBanner {
  title: string;
  sub: string;
  color: string;
  timer: number;
  maxTimer: number;
  gx?: number;
  gy?: number;
}

export interface MatchFeatureFlags {
  talisman: boolean;
  brush: boolean;
  peasant: boolean;
  tacticals: TacticalId[];
}

export interface StageMatchConfig {
  stageNumber: number;
  rivalName: string;
  aiHearts: number;
  aiStartBuns: number;
  aiThinkInterval: number;
  minionHpScale?: number;
}

export interface GameState {
  mapId: string;
  mapName: string;
  features: MatchFeatureFlags;
  stageNumber: number;
  rivalName: string;
  aiThinkInterval: number;
  minionHpScale: number;
  phase: GamePhase;
  time: number;
  wave: number;
  waveTimer: number;
  waveTotalCount: number;
  spawnQueue: SpawnEntry[];
  spawnElapsed: number;
  paused: boolean;
  speedMult: GameSpeed;
  winner: Side | null;
  nextId: number;
  cells: BoardCell[][]; // [r][c]
  heroes: Map<number, HeroUnit>;
  spiritSnakes: SpiritSnake[];
  enemies: Enemy[];
  traps: RoadTrap[];
  projectiles: Projectile[];
  effects: VisualEffect[];
  texts: FloatingText[];
  sfxEvents: SfxEvent[];
  sides: Record<Side, SideState>;
  toast: { text: string; timer: number } | null;
  banner: GameBanner | null;
  opponentNotice: { text: string; timer: number; maxTimer: number } | null;
  stats: {
    kills: Record<Side, number>;
    heroesFused: Record<Side, number>;
    bossesSlain: Record<Side, number>;
    fusedHeroNames: string[];
    encounteredBossNames: string[];
  };
  screenShake: number;
}

export interface BrushOption {
  value: string;
  fuseName?: string;
  fuseRarity?: HeroRarity;
}

export interface DragPreview {
  valid: boolean;
  action: 'move' | 'swap' | 'merge' | 'unlock' | 'invalid';
  fuseRarity?: HeroRarity;
  fuseName?: string;
}

export type BattleState = GameState;
