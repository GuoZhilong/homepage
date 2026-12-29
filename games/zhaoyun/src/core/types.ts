export type Side = 'top' | 'bottom';

export type SoldierKind = '刀' | '枪' | '弓' | '骑';
export type HeroRarity = 'gold' | 'purple';
export type CellKind = 'void' | 'road' | 'locked' | 'unlocked';
export type GamePhase = 'opening' | 'battle';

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
}

export interface HeroCharItem {
  id: number;
  type: 'heroChar';
  char: string;
  level: number;
}

export interface ShovelItem {
  id: number;
  type: 'shovel';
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
  morph: number;
  aimAngle: number;
  skillFlash: number; // 0..1
}

export type BenchItem = SoldierItem | HeroCharItem | ShovelItem;
export type CellOccupant =
  | SoldierItem
  | HeroCharItem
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
}

export interface Enemy {
  id: number;
  side: Side;
  char: string;
  isBoss: boolean;
  hp: number;
  maxHp: number;
  speed: number; // cells per second
  pathDist: number; // progress along waypoint polyline in cell units
  reward: number;
  damage: number;
  hitFlash: number; // 0..1
  slowTimer: number;
  burnTimer: number;
  burnDps: number;
  burnTick: number;
  wobblePhase: number;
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
  | 'aura';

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
  hp: number;
  speed: number;
  reward: number;
  damage: number;
}

export interface SideState {
  side: Side;
  hearts: number;
  maxHearts: number;
  buns: number;
  recruitCount: number;
  bench: (BenchItem | null)[];
  adouDist: number;
  adouArrived: boolean;
  hasteTimer: number; // Liu Bei buff
  hasteMult: number;
  dangerPulse: number; // 0..1 when enemy near goal
  goalHitFlash: number; // 0..1
  speechBubble: { text: string; timer: number } | null;
  aiTimer: number;
}

export interface GameBanner {
  title: string;
  sub: string;
  color: string;
  timer: number;
  maxTimer: number;
}

export interface GameState {
  mapId: string;
  mapName: string;
  phase: GamePhase;
  time: number;
  wave: number;
  waveTimer: number;
  spawnQueue: SpawnEntry[];
  spawnElapsed: number;
  paused: boolean;
  winner: Side | null;
  nextId: number;
  cells: BoardCell[][]; // [r][c]
  heroes: Map<number, HeroUnit>;
  enemies: Enemy[];
  projectiles: Projectile[];
  effects: VisualEffect[];
  texts: FloatingText[];
  sides: Record<Side, SideState>;
  toast: { text: string; timer: number } | null;
  banner: GameBanner | null;
  screenShake: number;
}

export interface DragPreview {
  valid: boolean;
  action: 'move' | 'swap' | 'merge' | 'unlock' | 'invalid';
  fuseRarity?: HeroRarity;
  fuseName?: string;
}
