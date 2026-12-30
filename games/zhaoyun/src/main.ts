import './style.css';
import { sfx } from './audio/sfx';
import { runAiStep } from './core/ai';
import { BOARD_COLS, BOARD_ROWS } from './core/constants';
import {
  applyBrushRewrite,
  applyDivineTalisman,
  canUseDivineTalisman,
  canUseTactical,
  createGameState,
  drainSfxEvents,
  getBrushOptions,
  getCell,
  getRecruitCost,
  getWaveProgress,
  isTacticalEnabled,
  moveItem,
  peekDraggedItem,
  previewDrop,
  recruit,
  setSpeedMult,
  stepGame,
  toggleSpeedMult,
  useTactical,
} from './core/engine';
import { getMapById, getPath, type MapDef } from './core/maps';
import type { BrushOption, DragLocation, GameState, TacticalId } from './core/types';
import { HERO_RECIPES } from './core/units';
import {
  advanceCoachProgress,
  buildMatchHeroWeapons,
  buyRelic,
  canAffordAnyUnownedRelic,
  canForgeOrUpgradeAnyWeapon,
  createCoachProgress,
  equipWeaponToHero,
  extractCoachSnapshot,
  forgeWeapon,
  getMetaUnlocks,
  getRelicById,
  getStageDef,
  getWeaponById,
  hasUnseenUnlock,
  isStageMechanicNew,
  loadProfile,
  markUnlockSeen,
  recordCodexDiscoveries,
  setSelectedStage,
  settleMatch,
  setTutorialSeen,
  stageToMatchConfig,
  toggleEquipRelic,
  upgradeWeapon,
  type CoachProgress,
  type MatchSettlement,
  type PlayerProfile,
  type StageDef,
} from './meta/index';
import {
  GameRenderer,
  getHeroFuseHint,
  getUnitInspectInfo,
  type ActiveToolMode,
  type DragVisualState,
  type SelectedUnit,
  type ToolDragVisualState,
} from './render/canvas';
import { hitTestLocation, locationCenter } from './render/layout';
import { createBackpackController } from './ui/backpack';
import { createCoachController } from './ui/coach';
import { createCodexController } from './ui/codex';
import { createDesktopSidebarsController } from './ui/desktop-sidebars';
import { createLobbyController } from './ui/lobby';
import { createMerchantController } from './ui/merchant';

const canvas = document.getElementById('game') as HTMLCanvasElement;
const bunPillEl = document.getElementById('bun-pill') as HTMLElement;
const bunCountEl = document.getElementById('bun-count')!;
const activeRelicsStripEl = document.getElementById('active-relics-strip') as HTMLElement;
const mapNameEl = document.getElementById('map-name')!;
const waveLabelEl = document.getElementById('wave-label')!;
const waveProgressWrapEl = document.getElementById('wave-progress-wrap') as HTMLElement;
const waveBossSealEl = document.getElementById('wave-boss-seal') as HTMLElement;
const waveProgressBarEl = document.getElementById('wave-progress-bar') as HTMLElement;
const footerBarEl = document.getElementById('footer-bar') as HTMLElement;
const tacticalBarEl = document.getElementById('tactical-bar') as HTMLElement;
const TACTICAL_ORDER: readonly TacticalId[] = ['drill', 'goldShovel', 'trap', 'inkSpill'];
const tacBtns: Record<TacticalId, HTMLButtonElement> = {
  drill: document.getElementById('tac-drill') as HTMLButtonElement,
  goldShovel: document.getElementById('tac-shovel') as HTMLButtonElement,
  trap: document.getElementById('tac-trap') as HTMLButtonElement,
  inkSpill: document.getElementById('tac-ink') as HTMLButtonElement,
  haste: document.getElementById('tac-haste') as HTMLButtonElement,
};
const tacCdEls: Record<TacticalId, HTMLElement> = {
  drill: document.getElementById('tac-drill-cd') as HTMLElement,
  goldShovel: document.getElementById('tac-shovel-cd') as HTMLElement,
  trap: document.getElementById('tac-trap-cd') as HTMLElement,
  inkSpill: document.getElementById('tac-ink-cd') as HTMLElement,
  haste: document.getElementById('tac-haste-cd') as HTMLElement,
};
const unitPanelEl = document.getElementById('unit-panel') as HTMLElement;
const unitPortraitEl = document.getElementById('unit-portrait') as HTMLElement;
const unitPortraitGlyphEl = document.getElementById('unit-portrait-glyph') as HTMLElement;
const unitPanelTitleEl = document.getElementById('unit-panel-title') as HTMLElement;
const unitPanelBadgeEl = document.getElementById('unit-panel-badge') as HTMLElement;
const unitPanelStatEl = document.getElementById('unit-panel-stat') as HTMLElement;
const unitPanelSubnoteEl = document.getElementById('unit-panel-subnote') as HTMLElement;
const unitXpBlockEl = document.getElementById('unit-xp-block') as HTMLElement;
const unitXpTextEl = document.getElementById('unit-xp-text') as HTMLElement;
const unitXpFillEl = document.getElementById('unit-xp-fill') as HTMLElement;
const unitWeaponRowEl = document.getElementById('unit-weapon-row') as HTMLElement;
const unitWeaponPortraitEl = document.getElementById('unit-weapon-portrait') as HTMLElement;
const unitWeaponNameEl = document.getElementById('unit-weapon-name') as HTMLElement;
const unitWeaponAtkEl = document.getElementById('unit-weapon-atk') as HTMLElement;
const unitWeaponDescEl = document.getElementById('unit-weapon-desc') as HTMLElement;
const fuseHintEl = document.getElementById('fuse-hint') as HTMLElement;
const opponentNoticeEl = document.getElementById('opponent-notice') as HTMLElement;
const toolModePillEl = document.getElementById('tool-mode-pill') as HTMLElement;
const statusPillsEl = document.getElementById('status-pills') as HTMLElement;
const oppTacticalStripEl = document.getElementById('opp-tactical-strip') as HTMLElement;
const oppTacChips: Record<TacticalId, HTMLElement> = {
  drill: document.getElementById('opp-tac-drill') as HTMLElement,
  goldShovel: document.getElementById('opp-tac-shovel') as HTMLElement,
  trap: document.getElementById('opp-tac-trap') as HTMLElement,
  inkSpill: document.getElementById('opp-tac-ink') as HTMLElement,
  haste: document.getElementById('opp-tac-haste') as HTMLElement,
};
const brushPickerEl = document.getElementById('brush-picker') as HTMLElement;
const brushPickerTitleEl = document.getElementById('brush-picker-title') as HTMLElement;
const brushPickerOptionsEl = document.getElementById('brush-picker-options') as HTMLElement;
const brushPickerCloseBtn = document.getElementById('brush-picker-close') as HTMLButtonElement;
const brushBtn = document.getElementById('brush-btn') as HTMLButtonElement;
const brushFillEl = document.getElementById('brush-fill') as HTMLElement;
const talismanBtn = document.getElementById('talisman-btn') as HTMLButtonElement;
const talismanFillEl = document.getElementById('talisman-fill') as HTMLElement;
const recruitBtn = document.getElementById('recruit-btn') as HTMLButtonElement;
const recruitFillEl = document.getElementById('recruit-fill') as HTMLElement;
const recruitCostEl = document.getElementById('recruit-cost')!;
const helpBtn = document.getElementById('help-btn') as HTMLButtonElement;
const pauseBtn = document.getElementById('pause-btn') as HTMLButtonElement;
const speedBtn = document.getElementById('speed-btn') as HTMLButtonElement;
const muteBtn = document.getElementById('mute-btn') as HTMLButtonElement;
const overlayEl = document.getElementById('overlay')!;
const modalMainViewEl = document.getElementById('modal-main-view') as HTMLElement;
const modalRecipesViewEl = document.getElementById('modal-recipes-view') as HTMLElement;
const recipesListEl = document.getElementById('recipes-list') as HTMLElement;
const recipesBtn = document.getElementById('recipes-btn') as HTMLButtonElement;
const recipesBackBtn = document.getElementById('recipes-back-btn') as HTMLButtonElement;
const modalBadgeEl = document.getElementById('modal-badge')!;
const modalTitleEl = document.getElementById('modal-title')!;
const modalSubEl = document.getElementById('modal-sub')!;
const modalRecordEl = document.getElementById('modal-record') as HTMLElement;
const modalStatsEl = document.getElementById('modal-stats') as HTMLElement;
const statKillsEl = document.getElementById('stat-kills')!;
const statHeroesEl = document.getElementById('stat-heroes')!;
const statBossesEl = document.getElementById('stat-bosses')!;
const modalControlsHintEl = document.getElementById('modal-controls-hint') as HTMLElement;
const modalActionsEl = document.getElementById('modal-actions') as HTMLElement;
const resumeBtn = document.getElementById('resume-btn') as HTMLButtonElement;
const nextStageBtn = document.getElementById('next-stage-btn') as HTMLButtonElement;
const settlementMerchantBtn = document.getElementById('settlement-merchant-btn') as HTMLButtonElement;
const settlementMerchantNewEl = document.getElementById('settlement-merchant-new') as HTMLElement;
const settlementMerchantDotEl = document.getElementById('settlement-merchant-dot') as HTMLElement;
const settlementBackpackBtn = document.getElementById('settlement-backpack-btn') as HTMLButtonElement;
const settlementBackpackNewEl = document.getElementById('settlement-backpack-new') as HTMLElement;
const settlementBackpackDotEl = document.getElementById('settlement-backpack-dot') as HTMLElement;
const restartBtn = document.getElementById('restart-btn') as HTMLButtonElement;
const lobbyReturnBtn = document.getElementById('lobby-return-btn') as HTMLButtonElement;

let profile: PlayerProfile = loadProfile();
let appMode: 'lobby' | 'battle' = 'lobby';
let recipesOpenedFromLobby = false;
let matchSettled = false;
let lastSettlement: MatchSettlement | null = null;
let currentStageDef: StageDef = getStageDef(profile.selectedStage);
let activeMatchRelics: string[] = getMetaUnlocks(profile).merchant ? [...profile.equippedRelics] : [];
let coachProgress: CoachProgress = createCoachProgress(profile.tutorialSeen);
let helpPausedMatch = false;

function renderActiveRelicsStrip(relicIds: readonly string[]): void {
  activeRelicsStripEl.innerHTML = '';
  if (relicIds.length === 0) {
    activeRelicsStripEl.classList.add('hidden');
    return;
  }
  for (const id of relicIds) {
    const relic = getRelicById(id);
    if (!relic) continue;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `active-relic-chip rarity-${relic.rarity}`;
    btn.style.borderColor = relic.accent;
    btn.textContent = relic.glyph;
    btn.title = `${relic.name}：${relic.shortEffect}`;
    btn.setAttribute('aria-label', `${relic.name}：${relic.shortEffect}`);
    btn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      sfx.unlock();
      sfx.playUiClick(true);
      state.toast = { text: `${relic.name}：${relic.shortEffect}`, timer: 2.2 };
    });
    activeRelicsStripEl.appendChild(btn);
  }
  activeRelicsStripEl.classList.remove('hidden');
}

function renderModalRecord(showNewBadge: boolean): void {
  const rec = profile.mapRecords[currentMap.id];
  if (!rec || rec.bestWave <= 0) {
    modalRecordEl.classList.add('hidden');
    return;
  }
  modalRecordEl.innerHTML = '';
  const text = document.createElement('span');
  text.textContent = `最佳 第${rec.bestWave}波 · ${rec.wins}胜`;
  modalRecordEl.appendChild(text);
  if (showNewBadge && lastSettlement?.isNewBestWave) {
    const badge = document.createElement('span');
    badge.className = 'record-new-tag';
    badge.textContent = '新纪录!';
    modalRecordEl.appendChild(badge);
  }
  modalRecordEl.classList.remove('hidden');
}

const renderer = new GameRenderer(canvas);
let currentMap: MapDef = getMapById(currentStageDef.mapId);
const initialUnlocks = getMetaUnlocks(profile);
let state: GameState = createGameState(currentMap, {
  playerRelics: activeMatchRelics,
  heroWeapons: initialUnlocks.backpack ? buildMatchHeroWeapons(profile) : {},
  enabledFeatures: currentStageDef.features,
  stageConfig: stageToMatchConfig(currentStageDef),
});
let drag: DragVisualState | null = null;
let dragTarget: { x: number; y: number } | null = null;
let toolDrag: ToolDragVisualState | null = null;
let toolDragTarget: { x: number; y: number } | null = null;
let selected: SelectedUnit | null = null;
let activeTool: ActiveToolMode = null;
let brushTargetLoc: DragLocation | null = null;
let lastPlayerBuns = state.sides.bottom.buns;
let lastCouldAffordRecruit = state.sides.bottom.buns >= getRecruitCost(state.sides.bottom);
let lastBrushReady = false;
let lastTalismanReady = false;
let lastBrushFillText = '';
let lastTalismanFillText = '';
let lastOpponentNoticeKey = '';
let lastToolPillText = '';
let lastStatusPillsKey = '';
let lastStatusShifted = false;
const lastOppTacReady: Record<TacticalId, boolean> = {
  drill: false,
  goldShovel: false,
  trap: false,
  inkSpill: false,
  haste: false,
};
const lastTacReady: Record<TacticalId, boolean> = {
  drill: false,
  goldShovel: false,
  trap: false,
  inkSpill: false,
  haste: false,
};
const lastTacCdText: Record<TacticalId, string> = {
  drill: '',
  goldShovel: '',
  trap: '',
  inkSpill: '',
  haste: '',
};
const tacShakeTimers: Record<TacticalId, number | null> = {
  drill: null,
  goldShovel: null,
  trap: null,
  inkSpill: null,
  haste: null,
};
const tacPulseTimers: Record<TacticalId, number | null> = {
  drill: null,
  goldShovel: null,
  trap: null,
  inkSpill: null,
  haste: null,
};
let lastBunText = '';
let lastMapText = '';
let lastWaveText = '';
let lastWaveProgText = '';
let lastWaveBoss = false;
let lastRecruitCostText = '';
let lastRecruitFillText = '';
let lastFuseHintText = '';
let lastOverlayKey = '';
let lastPanelKey = '';
let lastPanelPlacement: 'top' | 'bottom' | '' = '';
let recruitPressTimer: number | null = null;
let recruitShakeTimer: number | null = null;
let recruitPulseTimer: number | null = null;
let bunBumpTimer: number | null = null;
let waveBumpTimer: number | null = null;
let brushShakeTimer: number | null = null;
let talismanShakeTimer: number | null = null;
let brushPulseTimer: number | null = null;
let talismanPulseTimer: number | null = null;

interface PointerSession {
  pointerId: number;
  pointerType: string;
  loc: DragLocation;
  startX: number;
  startY: number;
  moved: boolean;
  captured: boolean;
}

let pointerDownInfo: PointerSession | null = null;
let lastBenchTap: { index: number; time: number } | null = null;

interface ToolPointerSession {
  tool: 'brush' | 'talisman';
  btn: HTMLButtonElement;
  pointerId: number;
  pointerType: string;
  startX: number;
  startY: number;
  originX: number;
  originY: number;
  moved: boolean;
  captured: boolean;
}

let toolPointerInfo: ToolPointerSession | null = null;
let suppressNextToolClick: 'brush' | 'talisman' | null = null;

/** Hand-drawn ink SVG icon for bench shovel inspection */
const SHOVEL_PORTRAIT_SVG = `<svg viewBox="0 0 64 64" aria-hidden="true">
  <g transform="translate(32 32) rotate(-45)">
    <line x1="0" y1="22" x2="0" y2="-3" stroke="#181614" stroke-width="8" stroke-linecap="round"/>
    <line x1="0" y1="22" x2="0" y2="-3" stroke="#a46435" stroke-width="4.4" stroke-linecap="round"/>
    <path d="M-13 -2 L13 -2 Q12 -18 0 -24 Q-12 -18 -13 -2 Z" fill="#9aa1a6" stroke="#181614" stroke-width="2.6" stroke-linejoin="round"/>
  </g>
</svg>`;

/** Hand-drawn ink SVG icons for all 12 generals' weapons & 8 backpack weapons */
function renderWeaponSvg(skillId: string): string {
  switch (skillId) {
    case 'guanping':
      // 三尖刀 (frame 241 exact silhouette: 3-pronged white blade + tan collar + blue-grey shaft)
      return `<svg viewBox="0 0 64 64" aria-hidden="true">
        <rect x="29.5" y="34" width="5" height="23" rx="1.5" fill="#6b7888" stroke="#181614" stroke-width="2.2"/>
        <rect x="28" y="54" width="8" height="4" rx="1.2" fill="#d3a356" stroke="#181614" stroke-width="2"/>
        <rect x="27" y="30" width="10" height="5" rx="1" fill="#d3a356" stroke="#181614" stroke-width="2"/>
        <path d="M27 30 L22 10 L28 15 L32 6 L36 15 L42 10 L37 30 Z" fill="#faf9f4" stroke="#181614" stroke-width="2.2" stroke-linejoin="round"/>
      </svg>`;
    case 'zhaoyun':
    case 'machao':
    case 'liangyin_spear':
      // 亮银枪 / 虎头湛金枪
      return `<svg viewBox="0 0 64 64" aria-hidden="true">
        <rect x="30" y="26" width="4" height="31" rx="1.5" fill="${skillId === 'machao' ? '#b88b3a' : '#7b8794'}" stroke="#181614" stroke-width="2"/>
        <rect x="28" y="23" width="8" height="4" rx="1" fill="#d9a646" stroke="#181614" stroke-width="1.8"/>
        <path d="M32 5 L39 21 L32 25 L25 21 Z" fill="#ffffff" stroke="#181614" stroke-width="2.2" stroke-linejoin="round"/>
      </svg>`;
    case 'guanyu':
    case 'guanxing':
    case 'zhangyi':
    case 'qinglong_blade':
      // 青龙偃月刀 / 冷艳锯 / 斩马刀
      return `<svg viewBox="0 0 64 64" aria-hidden="true">
        <rect x="30" y="32" width="4.5" height="25" rx="1.5" fill="#7c5638" stroke="#181614" stroke-width="2"/>
        <path d="M29 33 Q24 16 33 6 Q42 13 38 28 L34 33 Z" fill="${skillId === 'guanyu' || skillId === 'qinglong_blade' ? '#dcfce7' : '#faf9f4'}" stroke="#181614" stroke-width="2.2" stroke-linejoin="round"/>
      </svg>`;
    case 'zhangfei':
    case 'zhangbao':
    case 'zhangba_spear':
      // 丈八蛇矛 / 丈八点钢矛
      return `<svg viewBox="0 0 64 64" aria-hidden="true">
        <rect x="30" y="32" width="4" height="25" rx="1.5" fill="#4f4d4b" stroke="#181614" stroke-width="2"/>
        <path d="M32 32 C26 26 38 21 29 14 L32 6 L35 14 C27 20 38 26 32 32 Z" fill="#faf9f4" stroke="#181614" stroke-width="2.2" stroke-linejoin="round"/>
      </svg>`;
    case 'huangzhong':
    case 'huangzu':
    case 'baodiao_bow':
      // 宝雕弓 / 雕翎弓
      return `<svg viewBox="0 0 64 64" aria-hidden="true">
        <path d="M22 10 Q46 32 22 54" fill="none" stroke="#181614" stroke-width="6" stroke-linecap="round"/>
        <path d="M22 10 Q46 32 22 54" fill="none" stroke="${skillId === 'huangzu' ? '#7b589c' : '#c88228'}" stroke-width="2.6" stroke-linecap="round"/>
        <line x1="22" y1="10" x2="22" y2="54" stroke="#181614" stroke-width="1.8"/>
        <line x1="16" y1="32" x2="48" y2="32" stroke="#181614" stroke-width="2.2"/>
        <path d="M51 32 L43 27 L45 32 L43 37 Z" fill="#181614"/>
      </svg>`;
    case 'liubei':
    case 'shuanggu_sword':
      // 双股剑
      return `<svg viewBox="0 0 64 64" aria-hidden="true">
        <g transform="rotate(-16 32 36)">
          <path d="M26 10 L30 16 L30 42 L22 42 L22 16 Z" fill="#fef9e7" stroke="#181614" stroke-width="2"/>
          <rect x="20" y="42" width="12" height="3.5" fill="#d4a348" stroke="#181614" stroke-width="1.6"/>
          <rect x="24" y="45.5" width="4" height="9" fill="#5c422c" stroke="#181614" stroke-width="1.6"/>
        </g>
        <g transform="rotate(16 32 36)">
          <path d="M38 10 L42 16 L42 42 L34 42 L34 16 Z" fill="#fef9e7" stroke="#181614" stroke-width="2"/>
          <rect x="32" y="42" width="12" height="3.5" fill="#d4a348" stroke="#181614" stroke-width="1.6"/>
          <rect x="36" y="45.5" width="4" height="9" fill="#5c422c" stroke="#181614" stroke-width="1.6"/>
        </g>
      </svg>`;
    case 'qixing_blade':
      // 七星宝刀
      return `<svg viewBox="0 0 64 64" aria-hidden="true">
        <path d="M32 7 L39 17 L36 40 L28 40 L25 17 Z" fill="#fff7d6" stroke="#181614" stroke-width="2.2" stroke-linejoin="round"/>
        <circle cx="32" cy="18" r="1.5" fill="#c83e2b"/>
        <circle cx="32" cy="24" r="1.5" fill="#c83e2b"/>
        <circle cx="32" cy="30" r="1.5" fill="#c83e2b"/>
        <rect x="23" y="40" width="18" height="4.5" rx="1.2" fill="#e0a938" stroke="#181614" stroke-width="2"/>
        <rect x="29.5" y="44.5" width="5" height="12" rx="1.5" fill="#6b3a24" stroke="#181614" stroke-width="2"/>
      </svg>`;
    case 'feather_fan':
      // 鹅毛羽扇
      return `<svg viewBox="0 0 64 64" aria-hidden="true">
        <path d="M32 42 C16 36 12 20 20 12 C25 15 28 10 32 9 C36 10 39 15 44 12 C52 20 48 36 32 42 Z" fill="#fbfaf4" stroke="#181614" stroke-width="2.2" stroke-linejoin="round"/>
        <line x1="32" y1="42" x2="32" y2="15" stroke="#8a7e6e" stroke-width="1.5"/>
        <line x1="32" y1="42" x2="22" y2="21" stroke="#8a7e6e" stroke-width="1.3"/>
        <line x1="32" y1="42" x2="42" y2="21" stroke="#8a7e6e" stroke-width="1.3"/>
        <rect x="30" y="42" width="4" height="15" rx="1.5" fill="#a8743c" stroke="#181614" stroke-width="2"/>
      </svg>`;
    case 'fangtian_halberd':
      // 方天画戟
      return `<svg viewBox="0 0 64 64" aria-hidden="true">
        <rect x="30" y="23" width="4" height="34" rx="1.5" fill="#7c281c" stroke="#181614" stroke-width="2"/>
        <path d="M32 6 L36 22 L32 25 L28 22 Z" fill="#fff7e2" stroke="#181614" stroke-width="2" stroke-linejoin="round"/>
        <path d="M29 20 C19 17 15 24 19 32 C22 27 25 27 29 28 Z" fill="#f7e3a6" stroke="#181614" stroke-width="2" stroke-linejoin="round"/>
        <path d="M35 20 C45 17 49 24 45 32 C42 27 39 27 35 28 Z" fill="#f7e3a6" stroke="#181614" stroke-width="2" stroke-linejoin="round"/>
      </svg>`;
    default:
      // 黄盖 铁鞭
      return `<svg viewBox="0 0 64 64" aria-hidden="true">
        <rect x="29" y="10" width="6" height="32" rx="2" fill="#6b7075" stroke="#181614" stroke-width="2.2"/>
        <line x1="29" y1="18" x2="35" y2="18" stroke="#181614" stroke-width="1.8"/>
        <line x1="29" y1="26" x2="35" y2="26" stroke="#181614" stroke-width="1.8"/>
        <line x1="29" y1="34" x2="35" y2="34" stroke="#181614" stroke-width="1.8"/>
        <rect x="26" y="42" width="12" height="3.5" fill="#c8923e" stroke="#181614" stroke-width="1.8"/>
        <rect x="30" y="45.5" width="4" height="11" fill="#6e4b2e" stroke="#181614" stroke-width="1.8"/>
      </svg>`;
  }
}

function sameLocation(a: DragLocation, b: DragLocation): boolean {
  if (a.zone !== b.zone) return false;
  if (a.zone === 'bench' && b.zone === 'bench') return a.index === b.index;
  if (a.zone === 'board' && b.zone === 'board') return a.c === b.c && a.r === b.r;
  return false;
}

function flushSfx(): void {
  const events = drainSfxEvents(state);
  if (events.length > 0) {
    sfx.playEvents(events);
  }
}

function syncUtilityButtons(): void {
  const muted = sfx.isMuted();
  muteBtn.classList.toggle('muted', muted);
  muteBtn.setAttribute('aria-pressed', String(muted));
  muteBtn.setAttribute('aria-label', muted ? '开启音效' : '静音音效');

  const isFast = state.speedMult === 2;
  speedBtn.textContent = isFast ? '2×' : '1×';
  speedBtn.classList.toggle('active', isFast);
  speedBtn.setAttribute('aria-pressed', String(isFast));
}

function syncFeatureVisibility(): void {
  const feat = state.features;
  const unlocks = getMetaUnlocks(profile);

  brushBtn.classList.toggle('hidden', !feat.brush);
  talismanBtn.classList.toggle('hidden', !feat.talisman);

  const hasTacticals = feat.tacticals.length > 0;
  tacticalBarEl.classList.toggle('hidden', !hasTacticals);
  oppTacticalStripEl.classList.toggle('hidden', !hasTacticals);

  for (const id of TACTICAL_ORDER) {
    const enabled = feat.tacticals.includes(id);
    tacBtns[id].classList.toggle('hidden', !enabled);
    oppTacChips[id].classList.toggle('hidden', !enabled);
  }

  renderActiveRelicsStrip(unlocks.merchant ? activeMatchRelics : []);
  renderer.setShowTacticalBar(hasTacticals);
  syncLayoutDom();
}

function buildPauseControlsHint(): string {
  const line1 = '双击营帐快派/合并 · 空格征兵';
  const extras: string[] = [];
  if (state.features.brush) extras.push('Q改字');
  if (state.features.talisman) extras.push('E神兵');
  if (state.features.tacticals.length > 0) {
    extras.push(state.features.tacticals.length >= 4 ? '1-4锦囊' : '1-2锦囊');
  }
  return extras.length > 0 ? `${line1}<br />${extras.join(' · ')}` : line1;
}

function syncLayoutDom(): void {
  const L = renderer.layout;
  footerBarEl.style.top = `${L.recruitTopY}px`;
  tacticalBarEl.style.top = `${L.tacticalTopY}px`;
  const midlineY = Math.max(L.headerHeight + 4, Math.round(L.board.y + L.board.h * 0.5 - 14));
  fuseHintEl.style.top = `${midlineY}px`;
  opponentNoticeEl.style.top = `${Math.max(L.headerHeight + 4, L.board.y + 8)}px`;
  coach.setTop(Math.max(L.headerHeight + 6, Math.round(L.board.y + L.cellSize * 1.15)));
  toolModePillEl.style.top = `${Math.max(L.board.y + 12, L.benchY - 34)}px`;
  positionStatusPills(true);
  positionUnitPanel(true);
  if (brushTargetLoc) {
    positionBrushPicker(brushTargetLoc);
  }
}

function positionStatusPills(force = false): void {
  const shifted = Boolean(activeTool || toolDrag);
  if (!force && shifted === lastStatusShifted && statusPillsEl.style.top !== '') return;
  lastStatusShifted = shifted;
  const L = renderer.layout;
  const offset = shifted ? 58 : 24;
  statusPillsEl.style.top = `${Math.max(L.board.y + 12, L.benchY - offset)}px`;
}

function clearActiveTool(): void {
  activeTool = null;
  brushTargetLoc = null;
  brushPickerEl.classList.add('hidden');
}

function triggerMedallionShake(btn: HTMLButtonElement, kind: 'brush' | 'talisman'): void {
  btn.classList.remove('shake');
  void btn.offsetWidth;
  btn.classList.add('shake');
  if (kind === 'brush') {
    if (brushShakeTimer !== null) window.clearTimeout(brushShakeTimer);
    brushShakeTimer = window.setTimeout(() => {
      btn.classList.remove('shake');
      brushShakeTimer = null;
    }, 280);
  } else {
    if (talismanShakeTimer !== null) window.clearTimeout(talismanShakeTimer);
    talismanShakeTimer = window.setTimeout(() => {
      btn.classList.remove('shake');
      talismanShakeTimer = null;
    }, 280);
  }
}

function triggerMedallionReadyPulse(btn: HTMLButtonElement, kind: 'brush' | 'talisman'): void {
  btn.classList.remove('ready-pulse');
  void btn.offsetWidth;
  btn.classList.add('ready-pulse');
  if (kind === 'brush') {
    if (brushPulseTimer !== null) window.clearTimeout(brushPulseTimer);
    brushPulseTimer = window.setTimeout(() => {
      btn.classList.remove('ready-pulse');
      brushPulseTimer = null;
    }, 380);
  } else {
    if (talismanPulseTimer !== null) window.clearTimeout(talismanPulseTimer);
    talismanPulseTimer = window.setTimeout(() => {
      btn.classList.remove('ready-pulse');
      talismanPulseTimer = null;
    }, 380);
  }
}

function positionBrushPicker(loc: DragLocation): void {
  const L = renderer.layout;
  const center = locationCenter(L, loc);
  const pickerW = Math.max(216, brushPickerEl.offsetWidth || 236);
  const pickerH = Math.max(92, brushPickerEl.offsetHeight || 104);
  const left = Math.max(8, Math.min(L.width - pickerW - 8, Math.round(center.x - pickerW / 2)));
  let top = Math.round(center.y - L.cellSize * 0.65 - pickerH);
  if (top < L.headerHeight + 6) {
    top = Math.min(L.height - pickerH - 8, Math.round(center.y + L.cellSize * 0.65));
  }
  brushPickerEl.style.left = `${left}px`;
  brushPickerEl.style.top = `${top}px`;
}

function openBrushPicker(loc: DragLocation, options: BrushOption[]): void {
  brushTargetLoc = loc;
  const targetItem = peekDraggedItem(state, 'bottom', loc);
  const isHeroChar = targetItem?.type === 'heroChar';
  brushPickerTitleEl.textContent = isHeroChar
    ? `改字笔 · 改写「${targetItem.char}」`
    : targetItem?.type === 'soldier'
      ? `改字笔 · 改写「${targetItem.kind}」`
      : targetItem?.type === 'peasant'
        ? '改字笔 · 「农」转兵种'
        : '改字笔 · 选择改写';

  brushPickerOptionsEl.innerHTML = '';
  for (const opt of options) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'brush-opt';
    const isPeasantOpt = opt.value === '农';
    if (isHeroChar) btn.classList.add('is-hero-char');
    if (isPeasantOpt) btn.classList.add('is-peasant');
    if (opt.fuseRarity === 'gold') btn.classList.add('fuse-gold');
    else if (opt.fuseRarity === 'purple') btn.classList.add('fuse-purple');

    const glyph = document.createElement('span');
    glyph.className = 'brush-opt-glyph';
    glyph.textContent = opt.value;
    btn.appendChild(glyph);

    if (opt.fuseName) {
      const tag = document.createElement('span');
      tag.className = 'brush-opt-tag';
      tag.textContent = `合·${opt.fuseName}`;
      btn.appendChild(tag);
    } else if (isPeasantOpt) {
      const tag = document.createElement('span');
      tag.className = 'brush-opt-tag';
      tag.textContent = '产粮';
      btn.appendChild(tag);
    }

    btn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      sfx.unlock();
      if (!brushTargetLoc || state.paused || state.winner) {
        clearActiveTool();
        updateHud();
        return;
      }
      const ok = applyBrushRewrite(state, 'bottom', brushTargetLoc, opt.value);
      flushSfx();
      if (!ok) {
        sfx.playInvalid();
      }
      clearActiveTool();
      updateHud();
    });

    brushPickerOptionsEl.appendChild(btn);
  }

  brushPickerEl.classList.remove('hidden');
  positionBrushPicker(loc);
}

function triggerTacShake(id: TacticalId): void {
  const btn = tacBtns[id];
  btn.classList.remove('shake');
  void btn.offsetWidth;
  btn.classList.add('shake');
  if (tacShakeTimers[id] !== null) window.clearTimeout(tacShakeTimers[id]!);
  tacShakeTimers[id] = window.setTimeout(() => {
    btn.classList.remove('shake');
    tacShakeTimers[id] = null;
  }, 260);
}

function triggerTacReadyPulse(id: TacticalId): void {
  const btn = tacBtns[id];
  btn.classList.remove('ready-pulse');
  void btn.offsetWidth;
  btn.classList.add('ready-pulse');
  if (tacPulseTimers[id] !== null) window.clearTimeout(tacPulseTimers[id]!);
  tacPulseTimers[id] = window.setTimeout(() => {
    btn.classList.remove('ready-pulse');
    tacPulseTimers[id] = null;
  }, 360);
}

function handleUseTactical(id: TacticalId): void {
  sfx.unlock();
  if (state.paused || state.winner) return;
  if (!isTacticalEnabled(state, id)) return;
  if (!canUseTactical(state, 'bottom', id)) {
    sfx.playInvalid();
    triggerTacShake(id);
    return;
  }
  const ok = useTactical(state, 'bottom', id, currentMap);
  flushSfx();
  if (!ok) {
    sfx.playInvalid();
    triggerTacShake(id);
  }
  updateHud();
}

function toggleTool(tool: 'brush' | 'talisman'): void {
  sfx.unlock();
  if (state.paused || state.winner) return;
  if (tool === 'brush' && !state.features.brush) return;
  if (tool === 'talisman' && !state.features.talisman) return;
  cancelActiveDrag();
  selected = null;

  if (activeTool === tool) {
    clearActiveTool();
    sfx.playUiClick(false);
    updateHud();
    return;
  }

  const player = state.sides.bottom;
  const charge = tool === 'brush' ? player.brushCharge : player.talismanCharge;
  if (charge < 1) {
    sfx.playInvalid();
    triggerMedallionShake(tool === 'brush' ? brushBtn : talismanBtn, tool);
    return;
  }

  brushTargetLoc = null;
  brushPickerEl.classList.add('hidden');
  activeTool = tool;
  sfx.playUiClick(true);
  updateHud();
}

function positionUnitPanel(force = false): void {
  const L = renderer.layout;
  const placement: 'top' | 'bottom' =
    selected && selected.zone === 'board' && selected.r < BOARD_ROWS / 2 ? 'bottom' : 'top';
  if (!force && placement === lastPanelPlacement && unitPanelEl.style.top !== '') return;
  lastPanelPlacement = placement;

  if (placement === 'top') {
    unitPanelEl.style.top = `${Math.max(L.headerHeight + 4, L.board.y + 6)}px`;
    unitPanelEl.style.bottom = 'auto';
  } else {
    const bottomOffset = Math.max(8, L.height - (L.board.y + L.board.h) + 6);
    unitPanelEl.style.top = 'auto';
    unitPanelEl.style.bottom = `${bottomOffset}px`;
  }
}

function toCanvasCoords(clientX: number, clientY: number): { x: number; y: number } {
  const r = canvas.getBoundingClientRect();
  return { x: clientX - r.left, y: clientY - r.top };
}

function getEffectiveDragPoint(
  rawX: number,
  rawY: number,
  pointerType: string,
): { x: number; y: number } {
  const L = renderer.layout;
  const liftY = pointerType === 'touch' ? -Math.round(L.cellSize * 0.34) : 0;
  const x = Math.max(4, Math.min(L.width - 4, rawX));
  const y = Math.max(L.board.y + 4, Math.min(L.benchY + L.benchSlotSize - 4, rawY + liftY));
  return { x, y };
}

function releaseCapture(info: PointerSession): void {
  if (!info.captured) return;
  info.captured = false;
  try {
    if (canvas.hasPointerCapture(info.pointerId)) {
      canvas.releasePointerCapture(info.pointerId);
    }
  } catch {
    // Ignore if pointer already lost capture
  }
}

function getEffectiveToolDragPoint(
  rawX: number,
  rawY: number,
  pointerType: string,
): { x: number; y: number } {
  const L = renderer.layout;
  const liftY = pointerType === 'touch' ? -Math.round(L.cellSize * 0.34) : 0;
  const x = Math.max(4, Math.min(L.width - 4, rawX));
  const y = Math.max(L.board.y + 4, Math.min(L.height - 4, rawY + liftY));
  return { x, y };
}

function getMedallionCenterCanvas(btn: HTMLButtonElement): { x: number; y: number } {
  const br = btn.getBoundingClientRect();
  const cr = canvas.getBoundingClientRect();
  return {
    x: br.left + br.width / 2 - cr.left,
    y: br.top + br.height / 2 - cr.top,
  };
}

function releaseToolCapture(info: ToolPointerSession): void {
  if (!info.captured) return;
  info.captured = false;
  try {
    if (info.btn.hasPointerCapture(info.pointerId)) {
      info.btn.releasePointerCapture(info.pointerId);
    }
  } catch {
    // Ignore if pointer already lost capture
  }
}

function cancelToolDrag(): void {
  if (toolPointerInfo) {
    releaseToolCapture(toolPointerInfo);
    toolPointerInfo = null;
  }
  if (toolDrag) {
    toolDrag = null;
    toolDragTarget = null;
    canvas.classList.remove('dragging');
  }
}

function cancelActiveDrag(): void {
  if (pointerDownInfo) {
    releaseCapture(pointerDownInfo);
    pointerDownInfo = null;
  }
  if (drag) {
    drag = null;
    dragTarget = null;
    canvas.classList.remove('dragging');
  }
  cancelToolDrag();
}

function triggerBunBump(): void {
  bunPillEl.classList.remove('bump');
  void bunPillEl.offsetWidth;
  bunPillEl.classList.add('bump');
  if (bunBumpTimer !== null) window.clearTimeout(bunBumpTimer);
  bunBumpTimer = window.setTimeout(() => {
    bunPillEl.classList.remove('bump');
    bunBumpTimer = null;
  }, 240);
}

function triggerWaveBump(isBoss: boolean): void {
  waveLabelEl.classList.remove('wave-bump', 'wave-bump-boss');
  void (waveLabelEl as HTMLElement).offsetWidth;
  waveLabelEl.classList.add(isBoss ? 'wave-bump-boss' : 'wave-bump');
  if (waveBumpTimer !== null) window.clearTimeout(waveBumpTimer);
  waveBumpTimer = window.setTimeout(() => {
    waveLabelEl.classList.remove('wave-bump', 'wave-bump-boss');
    waveBumpTimer = null;
  }, isBoss ? 500 : 380);
}

function triggerRecruitPress(): void {
  recruitBtn.classList.add('pressed');
  if (recruitPressTimer !== null) window.clearTimeout(recruitPressTimer);
  recruitPressTimer = window.setTimeout(() => {
    recruitBtn.classList.remove('pressed');
    recruitPressTimer = null;
  }, 115);
}

function triggerRecruitShake(): void {
  recruitBtn.classList.remove('shake');
  void recruitBtn.offsetWidth;
  recruitBtn.classList.add('shake');
  if (recruitShakeTimer !== null) window.clearTimeout(recruitShakeTimer);
  recruitShakeTimer = window.setTimeout(() => {
    recruitBtn.classList.remove('shake');
    recruitShakeTimer = null;
  }, 280);
}

function triggerRecruitReadyPulse(): void {
  recruitBtn.classList.remove('ready-pulse');
  void recruitBtn.offsetWidth;
  recruitBtn.classList.add('ready-pulse');
  if (recruitPulseTimer !== null) window.clearTimeout(recruitPulseTimer);
  recruitPulseTimer = window.setTimeout(() => {
    recruitBtn.classList.remove('ready-pulse');
    recruitPulseTimer = null;
  }, 340);
}

function updateHud(): void {
  const player = state.sides.bottom;
  if (player.buns > lastPlayerBuns) {
    triggerBunBump();
  }
  lastPlayerBuns = player.buns;

  const bunText = String(player.buns);
  if (bunText !== lastBunText) {
    lastBunText = bunText;
    bunCountEl.textContent = bunText;
  }

  const mapHeaderText = `第${state.stageNumber}关 · ${state.mapName}`;
  if (mapHeaderText !== lastMapText) {
    lastMapText = mapHeaderText;
    mapNameEl.textContent = mapHeaderText;
  }

  const waveText =
    state.phase === 'opening'
      ? '第1波'
      : state.wave === 0
        ? '第1波'
        : `第${state.wave}波`;
  if (waveText !== lastWaveText) {
    const hadPrev = lastWaveText !== '';
    lastWaveText = waveText;
    waveLabelEl.textContent = waveText;
    if (hadPrev && state.phase === 'battle' && state.wave > 0) {
      triggerWaveBump(state.wave % 5 === 0);
    }
  }

  const waveProgPct = `${Math.max(0, Math.min(100, getWaveProgress(state) * 100)).toFixed(1)}%`;
  if (waveProgPct !== lastWaveProgText) {
    lastWaveProgText = waveProgPct;
    waveProgressBarEl.style.width = waveProgPct;
  }
  const isBossWave = state.wave > 0 && state.wave % 5 === 0;
  if (isBossWave !== lastWaveBoss) {
    lastWaveBoss = isBossWave;
    waveProgressWrapEl.classList.toggle('boss-wave', isBossWave);
    waveBossSealEl.classList.toggle('hidden', !isBossWave);
  }

  const cost = getRecruitCost(player);
  const canAfford = player.buns >= cost;
  if (canAfford && !lastCouldAffordRecruit && !state.paused && !state.winner) {
    triggerRecruitReadyPulse();
  }
  lastCouldAffordRecruit = canAfford;

  const fillPct = Math.max(0, Math.min(100, (player.buns / Math.max(1, cost)) * 100));
  const fillText = `${fillPct.toFixed(1)}%`;
  if (fillText !== lastRecruitFillText) {
    lastRecruitFillText = fillText;
    recruitFillEl.style.width = fillText;
  }

  const costText = String(cost);
  if (costText !== lastRecruitCostText) {
    lastRecruitCostText = costText;
    recruitCostEl.textContent = costText;
  }

  recruitBtn.classList.toggle('low-buns', !canAfford);
  recruitBtn.classList.toggle('ready', canAfford && !state.paused && !state.winner);

  // Flanking 笔 (Brush) & 神兵 (Talisman) circular medallions
  const brushReady =
    state.features.brush && player.brushCharge >= 1 && !state.paused && !state.winner;
  const talismanReady =
    state.features.talisman && player.talismanCharge >= 1 && !state.paused && !state.winner;

  if (brushReady && !lastBrushReady) {
    triggerMedallionReadyPulse(brushBtn, 'brush');
  }
  if (talismanReady && !lastTalismanReady) {
    triggerMedallionReadyPulse(talismanBtn, 'talisman');
  }
  lastBrushReady = brushReady;
  lastTalismanReady = talismanReady;

  if ((activeTool === 'brush' && !brushReady) || (activeTool === 'talisman' && !talismanReady)) {
    clearActiveTool();
  }
  if ((toolDrag?.tool === 'brush' && !brushReady) || (toolDrag?.tool === 'talisman' && !talismanReady)) {
    cancelToolDrag();
  }

  const brushPctText = `${Math.max(0, Math.min(100, player.brushCharge * 100)).toFixed(1)}%`;
  if (brushPctText !== lastBrushFillText) {
    lastBrushFillText = brushPctText;
    brushFillEl.style.height = brushPctText;
  }
  const talismanPctText = `${Math.max(0, Math.min(100, player.talismanCharge * 100)).toFixed(1)}%`;
  if (talismanPctText !== lastTalismanFillText) {
    lastTalismanFillText = talismanPctText;
    talismanFillEl.style.height = talismanPctText;
  }

  const brushArmed = activeTool === 'brush' || toolDrag?.tool === 'brush';
  const talismanArmed = activeTool === 'talisman' || toolDrag?.tool === 'talisman';

  brushBtn.classList.toggle('ready', brushReady);
  brushBtn.classList.toggle('armed', brushArmed);
  brushBtn.setAttribute('aria-pressed', String(brushArmed));

  talismanBtn.classList.toggle('ready', talismanReady);
  talismanBtn.classList.toggle('armed', talismanArmed);
  talismanBtn.setAttribute('aria-pressed', String(talismanArmed));

  // Bottom 4-slot PvP tactical tray (练兵 / 金铲 / 陷阱 / 擂台)
  let hasLockedBottom = false;
  for (let r = 0; r < BOARD_ROWS && !hasLockedBottom; r++) {
    for (let c = 0; c < BOARD_COLS; c++) {
      const cell = state.cells[r][c];
      if (cell.owner === 'bottom' && cell.kind === 'locked') {
        hasLockedBottom = true;
        break;
      }
    }
  }

  for (const id of TACTICAL_ORDER) {
    if (!isTacticalEnabled(state, id)) continue;
    const cd = player.tacticals[id];
    const ready = canUseTactical(state, 'bottom', id);
    const exhausted = id === 'goldShovel' && !hasLockedBottom;
    if (ready && !lastTacReady[id]) {
      triggerTacReadyPulse(id);
    }
    lastTacReady[id] = ready;

    const btn = tacBtns[id];
    const cdEl = tacCdEls[id];
    btn.classList.toggle('ready', ready);
    btn.classList.toggle('exhausted', exhausted);
    const cdText = exhausted ? '满' : cd > 0.05 ? String(Math.ceil(cd)) : '';
    if (cdText !== lastTacCdText[id]) {
      lastTacCdText[id] = cdText;
      if (cdText) {
        cdEl.textContent = cdText;
        cdEl.classList.remove('hidden');
      } else {
        cdEl.classList.add('hidden');
      }
    }

    // Opponent top-right mini tactical readiness chips (铲 / 练 / 陷 / 擂, frames 241 & 319)
    const oppReady = canUseTactical(state, 'top', id);
    if (oppReady !== lastOppTacReady[id]) {
      lastOppTacReady[id] = oppReady;
      oppTacChips[id].classList.toggle('ready', oppReady);
    }
  }

  // Compact Player Active Status Pills (hidden when idle; zero clutter)
  const pills: { cls: string; text: string }[] = [];
  if (player.hasteTimer > 0.05) {
    const pct = Math.max(1, Math.round((player.hasteMult - 1) * 100));
    pills.push({ cls: 'haste', text: `疾速 +${pct}% ${player.hasteTimer.toFixed(1)}s` });
  }
  if (player.inkSlowTimer > 0.05) {
    pills.push({ cls: 'ink', text: `泼墨 -25% ${player.inkSlowTimer.toFixed(1)}s` });
  }
  if (player.intimidateTimer > 0.05) {
    pills.push({ cls: 'intimidate', text: `震慑 -22% ${player.intimidateTimer.toFixed(1)}s` });
  }
  const pillsKey = pills.map((p) => `${p.cls}:${p.text}`).join('|');
  if (pills.length > 0) {
    positionStatusPills();
    if (pillsKey !== lastStatusPillsKey) {
      lastStatusPillsKey = pillsKey;
      statusPillsEl.innerHTML = '';
      for (const p of pills) {
        const el = document.createElement('span');
        el.className = `status-pill ${p.cls}`;
        el.textContent = p.text;
        statusPillsEl.appendChild(el);
      }
    }
    statusPillsEl.classList.remove('hidden');
  } else if (lastStatusPillsKey !== '') {
    lastStatusPillsKey = '';
    statusPillsEl.classList.add('hidden');
  }

  // Tool mode guidance pill
  const pillText =
    toolDrag?.tool === 'brush'
      ? '改字笔：拖至单字或兵种松手改写'
      : toolDrag?.tool === 'talisman'
        ? '神兵符：拖至单位松手升1级'
        : activeTool === 'brush'
          ? '改字笔：点击单字或兵种 · Esc取消'
          : activeTool === 'talisman'
            ? '神兵符：点击单位升1级 · Esc取消'
            : '';
  if (pillText !== lastToolPillText) {
    lastToolPillText = pillText;
    if (pillText) {
      toolModePillEl.textContent = pillText;
      toolModePillEl.classList.remove('hidden');
    } else {
      toolModePillEl.classList.add('hidden');
    }
  }

  // Translucent top Opponent Notice Banner (frame 270: 敌方使用了...)
  const opp = state.opponentNotice;
  if (opp && opp.timer > 0) {
    const elapsed = opp.maxTimer - opp.timer;
    const alpha = Math.min(1, elapsed / 0.18, opp.timer / 0.38);
    const noticeKey = `${opp.text}|${alpha.toFixed(2)}`;
    if (noticeKey !== lastOpponentNoticeKey) {
      lastOpponentNoticeKey = noticeKey;
      opponentNoticeEl.textContent = opp.text;
      opponentNoticeEl.style.opacity = alpha.toFixed(2);
    }
    opponentNoticeEl.classList.remove('hidden');
  } else if (lastOpponentNoticeKey !== '') {
    lastOpponentNoticeKey = '';
    opponentNoticeEl.classList.add('hidden');
  }

  const hint = getHeroFuseHint(state, drag) ?? '';
  if (hint !== lastFuseHintText) {
    lastFuseHintText = hint;
    if (hint) {
      fuseHintEl.textContent = hint;
      fuseHintEl.classList.toggle('purple', hint.includes('紫将'));
      fuseHintEl.classList.remove('hidden');
    } else {
      fuseHintEl.classList.add('hidden');
    }
  }

  // Authentic Charcoal Ink Unit Inspect Card (matching frames 427 & 241)
  const info = drag ? null : getUnitInspectInfo(state, selected);
  if (info) {
    positionUnitPanel();
    const xpStr = info.xp
      ? info.xp.max === null
        ? 'max'
        : `${info.xp.current.toFixed(1)}/${info.xp.max}`
      : '';
    const key = `${info.kind}|${info.title}|${info.statLine}|${info.subNote ?? ''}|${xpStr}|${info.weapon?.name ?? ''}|${info.weapon?.atkLabel ?? ''}|${info.weapon?.desc ?? ''}`;
    if (key !== lastPanelKey) {
      lastPanelKey = key;
      unitPortraitEl.classList.toggle('is-hero', info.kind === 'hero');
      unitPortraitEl.classList.toggle('is-shovel', info.kind === 'shovel');
      if (info.kind === 'shovel') {
        unitPortraitGlyphEl.innerHTML = SHOVEL_PORTRAIT_SVG;
      } else {
        unitPortraitGlyphEl.textContent = info.portraitText;
        unitPortraitGlyphEl.style.color = info.portraitColor;
      }
      unitPanelTitleEl.textContent = info.title;
      unitPanelBadgeEl.textContent = info.maxLabel;
      unitPanelStatEl.textContent = info.statLine;

      if (info.subNote) {
        unitPanelSubnoteEl.textContent = info.subNote;
        unitPanelSubnoteEl.classList.remove('hidden');
      } else {
        unitPanelSubnoteEl.classList.add('hidden');
      }

      if (info.xp) {
        const pct =
          info.xp.max === null
            ? 100
            : Math.max(0, Math.min(100, (info.xp.current / Math.max(1, info.xp.max)) * 100));
        unitXpTextEl.textContent =
          info.xp.max === null ? '(已满级)' : `(${info.xp.current.toFixed(1)}/${info.xp.max})`;
        unitXpFillEl.style.width = `${pct.toFixed(1)}%`;
        unitXpBlockEl.classList.remove('hidden');
      } else {
        unitXpBlockEl.classList.add('hidden');
      }

      if (info.weapon) {
        unitWeaponPortraitEl.innerHTML = renderWeaponSvg(info.weapon.weaponId ?? info.weapon.skillId);
        unitWeaponNameEl.textContent = info.weapon.name;
        unitWeaponAtkEl.textContent = info.weapon.atkLabel ?? `攻击力: ${info.weapon.atk}`;
        unitWeaponDescEl.textContent = info.weapon.desc;
        unitWeaponRowEl.classList.remove('hidden');
      } else {
        unitWeaponRowEl.classList.add('hidden');
      }
    }
    unitPanelEl.classList.remove('hidden');
  } else {
    lastPanelKey = '';
    unitPanelEl.classList.add('hidden');
    if (!drag && selected) selected = null;
  }

  const modalsClosed =
    !lobby.isGuideOpen() &&
    !codex.isOpen() &&
    !merchant.isOpen() &&
    !backpack.isOpen();

  // Stage 2–5 single-line newly unlocked mechanic banner visibility
  coach.setIntroVisible(
    appMode === 'battle' && !state.winner && !state.paused && selected === null && modalsClosed,
  );

  // Stage 1 Ultra-Brief 2-Step Non-Blocking Coach Banner (only on Stage 1 when !profile.tutorialSeen)
  if (
    appMode === 'battle' &&
    state.stageNumber === 1 &&
    !state.winner &&
    !state.paused &&
    !profile.tutorialSeen
  ) {
    const coachRes = advanceCoachProgress(coachProgress, extractCoachSnapshot(state));
    coachProgress = coachRes.progress;
    if (coachRes.justCompletedAll) {
      profile = setTutorialSeen(profile, true);
      state.toast = { text: '上手完成！祝将军旗开得胜', timer: 2.2 };
    }
    const showCoach = coachRes.activeStep !== null && selected === null && modalsClosed;
    coach.render(coachRes.activeStep, showCoach);
  } else {
    coach.render(null, false);
  }

  const overlayKey =
    appMode === 'lobby'
      ? recipesOpenedFromLobby
        ? 'lobby:recipes'
        : 'lobby:hidden'
      : state.winner
        ? `win:${state.winner}:${state.wave}:${state.stats.kills.bottom}:${state.stats.heroesFused.bottom}:${state.stats.bossesSlain.bottom}`
        : state.paused && !lobby.isGuideOpen()
          ? `pause:${state.mapName}:${state.wave}`
          : 'none';
  if (overlayKey !== lastOverlayKey) {
    lastOverlayKey = overlayKey;
    if (appMode === 'lobby') {
      cancelActiveDrag();
      clearActiveTool();
      lobby.renderSettlement(null);
      if (recipesOpenedFromLobby) {
        showModalRecipesView();
        overlayEl.classList.remove('hidden');
      } else {
        showModalMainView();
        overlayEl.classList.add('hidden');
      }
    } else if (state.winner) {
      cancelActiveDrag();
      clearActiveTool();
      coach.clearStageIntro();
      showModalMainView();
      const win = state.winner === 'bottom';
      const reachedWave = Math.max(1, state.wave);
      if (!matchSettled) {
        matchSettled = true;
        lastSettlement = settleMatch(profile, {
          mapId: currentMap.id,
          stage: currentStageDef.stage,
          won: win,
          wave: reachedWave,
          kills: state.stats.kills.bottom,
          heroesFused: state.stats.heroesFused.bottom,
          bossesSlain: state.stats.bossesSlain.bottom,
          fusedHeroNames: state.stats.fusedHeroNames,
          encounteredBossNames: state.stats.encounteredBossNames,
        });
        profile = lastSettlement.profile;
        syncProfileUi();
      }
      const postUnlocks = getMetaUnlocks(profile);
      overlayEl.classList.remove('hidden');
      modalBadgeEl.classList.remove('hidden', 'win', 'lose');
      modalBadgeEl.classList.add(win ? 'win' : 'lose');
      modalBadgeEl.textContent = win ? '胜' : '败';
      modalTitleEl.textContent = win
        ? `第 ${currentStageDef.stage} 关大捷`
        : '阿斗失守';
      modalSubEl.textContent = win
        ? `击败 ${currentStageDef.rivalName} · 战至第 ${reachedWave} 波`
        : `第 ${currentStageDef.stage} 关 · 战至第 ${reachedWave} 波`;
      renderModalRecord(true);
      lobby.renderSettlement(lastSettlement);
      statKillsEl.textContent = String(state.stats.kills.bottom);
      statHeroesEl.textContent = String(state.stats.heroesFused.bottom);
      statBossesEl.textContent = String(state.stats.bossesSlain.bottom);
      modalStatsEl.classList.remove('hidden');
      modalControlsHintEl.classList.add('hidden');
      resumeBtn.classList.add('hidden');
      recipesBtn.classList.add('hidden');
      settlementMerchantBtn.classList.toggle('hidden', !postUnlocks.merchant);
      settlementBackpackBtn.classList.toggle('hidden', !postUnlocks.backpack);
      syncMetaDots();
      modalActionsEl.classList.add('is-settlement');
      modalActionsEl.classList.toggle(
        'has-two-meta',
        postUnlocks.merchant && postUnlocks.backpack,
      );

      if (win && lastSettlement) {
        nextStageBtn.textContent = `挑战第 ${lastSettlement.nextStage} 关`;
        nextStageBtn.classList.remove('hidden');
        restartBtn.classList.add('hidden');
        restartBtn.classList.remove('primary');
      } else {
        nextStageBtn.classList.add('hidden');
        restartBtn.classList.remove('hidden');
        restartBtn.classList.add('primary');
        restartBtn.textContent = '再战本关';
      }
    } else if (state.paused && !lobby.isGuideOpen()) {
      cancelActiveDrag();
      clearActiveTool();
      showModalMainView();
      lobby.renderSettlement(null);
      const unlocks = getMetaUnlocks(profile);
      overlayEl.classList.remove('hidden');
      modalBadgeEl.classList.add('hidden');
      modalStatsEl.classList.add('hidden');
      modalControlsHintEl.innerHTML = buildPauseControlsHint();
      modalControlsHintEl.classList.remove('hidden');
      modalTitleEl.textContent = '已暂停';
      modalSubEl.textContent = `第 ${state.stageNumber} 关 · ${state.mapName} · 第 ${Math.max(1, state.wave)} 波`;
      renderModalRecord(false);
      resumeBtn.classList.remove('hidden');
      nextStageBtn.classList.add('hidden');
      recipesBtn.classList.toggle('hidden', !unlocks.codex);
      settlementMerchantBtn.classList.add('hidden');
      settlementBackpackBtn.classList.add('hidden');
      modalActionsEl.classList.remove('is-settlement');
      restartBtn.classList.remove('hidden', 'primary');
      restartBtn.textContent = '重新开始';
    } else {
      showModalMainView();
      lobby.renderSettlement(null);
      overlayEl.classList.add('hidden');
      modalRecordEl.classList.add('hidden');
      modalStatsEl.classList.add('hidden');
      nextStageBtn.classList.add('hidden');
      settlementMerchantBtn.classList.add('hidden');
      settlementBackpackBtn.classList.add('hidden');
      modalActionsEl.classList.remove('is-settlement');
      restartBtn.classList.remove('primary');
      modalControlsHintEl.classList.add('hidden');
    }
  }
}

function countRoadNeighbors(c: number, r: number, radius: number): number {
  const path = getPath(currentMap, 'bottom');
  let count = 0;
  for (const pt of path) {
    if (Math.hypot(pt.c - c, pt.r - r) <= radius) {
      count++;
    }
  }
  return count;
}

/**
 * Smart double-tap bench quick-action (fuse -> merge -> shovel unlock -> deploy to best unlocked cell).
 */
function tryQuickBenchAction(index: number): boolean {
  if (state.paused || state.winner) return false;
  const from: DragLocation = { zone: 'bench', index };
  const item = peekDraggedItem(state, 'bottom', from);
  if (!item) return false;

  let bestFuse: { loc: DragLocation; score: number } | null = null;
  let bestMerge: { loc: DragLocation; score: number } | null = null;
  let bestUnlock: { loc: DragLocation; score: number } | null = null;
  let bestDeploy: { loc: DragLocation; score: number } | null = null;

  for (let r = 0; r < BOARD_ROWS; r++) {
    for (let c = 0; c < BOARD_COLS; c++) {
      const cell = state.cells[r][c];
      if (cell.owner !== 'bottom') continue;
      const loc: DragLocation = { zone: 'board', c, r };
      const p = previewDrop(state, 'bottom', from, loc);
      if (!p.valid) continue;

      if (p.fuseRarity) {
        const score = (p.fuseRarity === 'gold' ? 2000 : 1000) + countRoadNeighbors(c, r, 2.5) * 10;
        if (!bestFuse || score > bestFuse.score) {
          bestFuse = { loc, score };
        }
      } else if (p.action === 'merge') {
        const isHeroUpgrade = cell.occupant?.type === 'heroRef' ? 500 : 0;
        const score = isHeroUpgrade + countRoadNeighbors(c, r, 1.85) * 10;
        if (!bestMerge || score > bestMerge.score) {
          bestMerge = { loc, score };
        }
      } else if (item.type === 'shovel' && p.action === 'unlock') {
        const score = countRoadNeighbors(c, r, 1.55) * 20 + countRoadNeighbors(c, r, 2.4);
        if (!bestUnlock || score > bestUnlock.score) {
          bestUnlock = { loc, score };
        }
      } else if (p.action === 'move' && !cell.occupant) {
        let score = 0;
        if (item.type === 'soldier') {
          if (item.kind === '刀') score = countRoadNeighbors(c, r, 1.55) * 20;
          else if (item.kind === '骑') score = countRoadNeighbors(c, r, 1.85) * 20;
          else if (item.kind === '枪') score = countRoadNeighbors(c, r, 2.35) * 15;
          else score = 100 - countRoadNeighbors(c, r, 1.55) * 12 + countRoadNeighbors(c, r, 3.5);
        } else if (item.type === 'peasant') {
          // 农: tuck onto safe inner backline tile so frontline combat tiles remain open
          score = 120 - countRoadNeighbors(c, r, 1.55) * 22 - countRoadNeighbors(c, r, 2.35) * 4;
        } else {
          // heroChar: prefer safe inner tile with an empty unlocked horizontal neighbor ready for fusion
          const hasEmptyHoriz =
            (c > 0 && state.cells[r][c - 1].owner === 'bottom' && state.cells[r][c - 1].kind === 'unlocked' && !state.cells[r][c - 1].occupant) ||
            (c + 1 < BOARD_COLS && state.cells[r][c + 1].owner === 'bottom' && state.cells[r][c + 1].kind === 'unlocked' && !state.cells[r][c + 1].occupant);
          score = 100 - countRoadNeighbors(c, r, 1.55) * 10 + (hasEmptyHoriz ? 25 : 0);
        }
        if (!bestDeploy || score > bestDeploy.score) {
          bestDeploy = { loc, score };
        }
      }
    }
  }

  const chosen = bestFuse ?? bestMerge ?? bestUnlock ?? bestDeploy;
  if (!chosen) {
    sfx.playInvalid();
    return false;
  }

  const ok = moveItem(state, 'bottom', from, chosen.loc);
  flushSfx();
  if (ok) {
    selected = null;
    updateHud();
    return true;
  }
  sfx.playInvalid();
  return false;
}

function handleRecruit(): void {
  sfx.unlock();
  if (state.paused || state.winner) return;
  selected = null;
  lastBenchTap = null;
  clearActiveTool();
  triggerRecruitPress();
  const created = recruit(state, 'bottom');
  flushSfx();
  if (created.length === 0) {
    triggerRecruitShake();
  }
  updateHud();
}

function toggleSpeed(): void {
  sfx.unlock();
  const next = toggleSpeedMult(state);
  sfx.playUiClick(next === 2);
  syncUtilityButtons();
}

function showModalMainView(): void {
  modalRecipesViewEl.classList.add('hidden');
  modalMainViewEl.classList.remove('hidden');
}

function showModalRecipesView(): void {
  modalMainViewEl.classList.add('hidden');
  modalRecipesViewEl.classList.remove('hidden');
}

function initRecipesCompendium(): void {
  recipesListEl.innerHTML = '';
  const groups: { rarity: 'gold' | 'purple'; label: string }[] = [
    { rarity: 'gold', label: '金将 (6位 · 满级3级)' },
    { rarity: 'purple', label: '紫将 (6位 · 满级3级)' },
  ];

  for (const g of groups) {
    const header = document.createElement('div');
    header.className = `recipes-group-label ${g.rarity}`;
    header.textContent = g.label;
    recipesListEl.appendChild(header);

    for (const r of HERO_RECIPES.filter((rec) => rec.rarity === g.rarity)) {
      const row = document.createElement('div');
      row.className = `recipe-row ${g.rarity}`;

      const pair = document.createElement('div');
      pair.className = 'recipe-pair';

      const c1 = document.createElement('span');
      c1.className = 'recipe-char';
      c1.textContent = r.left;

      const plus = document.createElement('span');
      plus.className = 'recipe-op';
      plus.textContent = '+';

      const c2 = document.createElement('span');
      c2.className = 'recipe-char';
      c2.textContent = r.right;

      const eq = document.createElement('span');
      eq.className = 'recipe-op';
      eq.textContent = '=';

      const hero = document.createElement('span');
      hero.className = 'recipe-hero';
      hero.textContent = r.name;

      pair.append(c1, plus, c2, eq, hero);

      const meta = document.createElement('div');
      meta.className = 'recipe-meta';
      meta.textContent = `${r.weaponName} · ${r.skillName}`;

      row.append(pair, meta);
      recipesListEl.appendChild(row);
    }
  }
}

function syncLiveCodexDiscoveries(): void {
  const heroes = state.stats.fusedHeroNames;
  const bosses = state.stats.encounteredBossNames;
  if (heroes.length === 0 && bosses.length === 0) return;
  const res = recordCodexDiscoveries(profile, { heroes, bosses });
  if (res.newHeroes.length > 0 || res.newBosses.length > 0) {
    profile = res.profile;
    syncProfileUi();
  }
}

function enterLobby(): void {
  sfx.unlock();
  sfx.playUiClick(false);
  helpPausedMatch = false;
  coach.clearStageIntro();
  syncLiveCodexDiscoveries();
  cancelActiveDrag();
  clearActiveTool();
  recipesOpenedFromLobby = false;
  appMode = 'lobby';
  resetGame(true);
  syncProfileUi();
  lobby.show();
  updateHud();
}

function startBattleFromLobby(): void {
  sfx.unlock();
  sfx.playUiClick(true);
  helpPausedMatch = false;
  recipesOpenedFromLobby = false;
  lobby.closeGuide();
  lobby.hide();
  appMode = 'battle';
  resetGame(true);
  if (isStageMechanicNew(profile, currentStageDef.stage) && currentStageDef.introTip) {
    coach.showStageIntro(currentStageDef.introTip);
  }
  updateHud();
}

const desktopSidebars = createDesktopSidebarsController();

const coach = createCoachController({
  onDismiss() {
    sfx.unlock();
    sfx.playUiClick(false);
    coachProgress = { ...coachProgress, dismissed: true };
    profile = setTutorialSeen(profile, true);
    coach.render(null, false);
  },
});

function syncProfileUi(): void {
  lobby.sync(profile);
  desktopSidebars.sync(profile, currentStageDef);
  syncMetaDots();
}

function syncMetaDots(): void {
  const unlocks = getMetaUnlocks(profile);
  const merchantNew = unlocks.merchant && hasUnseenUnlock(profile, 'merchant');
  const backpackNew = unlocks.backpack && hasUnseenUnlock(profile, 'backpack');
  settlementMerchantNewEl.classList.toggle('hidden', !merchantNew);
  settlementMerchantDotEl.classList.toggle(
    'hidden',
    !unlocks.merchant || merchantNew || !canAffordAnyUnownedRelic(profile),
  );
  settlementBackpackNewEl.classList.toggle('hidden', !backpackNew);
  settlementBackpackDotEl.classList.toggle(
    'hidden',
    !unlocks.backpack || backpackNew || !canForgeOrUpgradeAnyWeapon(profile),
  );
}

const merchant = createMerchantController({
  onBuy(relicId) {
    sfx.unlock();
    const res = buyRelic(profile, relicId);
    if (!res.ok) {
      sfx.playInvalid();
      if (res.reason === 'insufficient_gold') {
        merchant.showNotice('金币不足，再战一局积攒军饷！', true);
      } else {
        merchant.showNotice('无法购入该宝物', true);
      }
      return;
    }
    profile = res.profile;
    const relic = getRelicById(relicId);
    const equippedNow = profile.equippedRelics.includes(relicId);
    sfx.playMerge(3);
    merchant.sync(profile);
    syncProfileUi();
    if (relic) {
      merchant.showNotice(
        equippedNow ? `已购入并装备「${relic.name}」` : `已购入「${relic.name}」（宝物栏已满）`,
      );
    }
  },
  onToggleEquip(relicId) {
    sfx.unlock();
    const res = toggleEquipRelic(profile, relicId);
    if (!res.ok) {
      sfx.playInvalid();
      if (res.reason === 'slots_full') {
        merchant.showNotice('宝物栏已满(3/3)，请先卸下1件', true);
      }
      return;
    }
    profile = res.profile;
    const relic = getRelicById(relicId);
    sfx.playUiClick(res.equipped);
    merchant.sync(profile);
    syncProfileUi();
    if (relic) {
      merchant.showNotice(res.equipped ? `已装备「${relic.name}」` : `已卸下「${relic.name}」`);
    }
  },
  onClose() {
    sfx.playUiClick(false);
    syncProfileUi();
  },
});

const backpack = createBackpackController({
  onForge(weaponId) {
    sfx.unlock();
    const res = forgeWeapon(profile, weaponId);
    if (!res.ok) {
      sfx.playInvalid();
      if (res.reason === 'insufficient_gold') {
        backpack.showNotice('金币不足，征战破敌积攒军饷！', true);
      } else if (res.reason === 'insufficient_iron') {
        backpack.showNotice('精铁不足，闯关挑战即可掉落精铁！', true);
      } else {
        backpack.showNotice('无法锻造该武器', true);
      }
      return;
    }
    profile = res.profile;
    const weapon = getWeaponById(weaponId);
    sfx.playMerge(3);
    backpack.sync(profile);
    syncProfileUi();
    if (weapon) {
      const autoHero = Object.entries(profile.equippedWeapons).find(([, wid]) => wid === weaponId)?.[0];
      backpack.showNotice(
        autoHero
          ? `锻造成功！「${weapon.name}」已自动授于【${autoHero}】`
          : `锻造成功！获得「${weapon.name}」Lv.1`,
      );
    }
  },
  onUpgrade(weaponId) {
    sfx.unlock();
    const res = upgradeWeapon(profile, weaponId);
    if (!res.ok) {
      sfx.playInvalid();
      if (res.reason === 'insufficient_gold') {
        backpack.showNotice('金币不足，无法强化！', true);
      } else if (res.reason === 'insufficient_iron') {
        backpack.showNotice('精铁不足，闯关挑战即可掉落精铁！', true);
      } else if (res.reason === 'max_level') {
        backpack.showNotice('该神兵已达满阶 Lv.5', true);
      }
      return;
    }
    profile = res.profile;
    const weapon = getWeaponById(weaponId);
    sfx.playMerge(4);
    backpack.sync(profile);
    syncProfileUi();
    if (weapon) {
      backpack.showNotice(`强化成功！「${weapon.name}」晋升至 Lv.${res.newLevel ?? 1}`);
    }
  },
  onEquip(heroName, weaponId) {
    sfx.unlock();
    const res = equipWeaponToHero(profile, heroName, weaponId);
    if (!res.ok) {
      sfx.playInvalid();
      backpack.showNotice('授兵失败', true);
      return;
    }
    profile = res.profile;
    sfx.playUiClick(weaponId !== null);
    backpack.sync(profile);
    syncProfileUi();
    if (weaponId === null) {
      backpack.showNotice(`已卸下【${heroName}】佩戴的武器`);
    } else {
      const weapon = getWeaponById(weaponId);
      backpack.showNotice(
        weapon ? `已将「${weapon.name}」授于【${heroName}】` : `已授兵于【${heroName}】`,
      );
    }
  },
  onClose() {
    sfx.playUiClick(false);
    syncProfileUi();
  },
});

const codex = createCodexController({
  onTabChange() {
    sfx.unlock();
    sfx.playUiClick(true);
  },
  onClose() {
    sfx.playUiClick(false);
    syncProfileUi();
  },
});

const lobby = createLobbyController({
  onSelectStage(stage) {
    sfx.unlock();
    if (profile.selectedStage === stage) {
      sfx.playUiClick(false);
      return;
    }
    sfx.playUiClick(true);
    profile = setSelectedStage(profile, stage);
    currentStageDef = getStageDef(profile.selectedStage);
    currentMap = getMapById(currentStageDef.mapId);
    syncProfileUi();
    resetGame(true);
  },
  onStartBattle() {
    startBattleFromLobby();
  },
  onOpenMerchant() {
    sfx.unlock();
    sfx.playUiClick(true);
    if (hasUnseenUnlock(profile, 'merchant')) {
      profile = markUnlockSeen(profile, 'merchant');
      syncProfileUi();
    }
    merchant.open(profile);
  },
  onOpenBackpack() {
    sfx.unlock();
    sfx.playUiClick(true);
    if (hasUnseenUnlock(profile, 'backpack')) {
      profile = markUnlockSeen(profile, 'backpack');
      syncProfileUi();
    }
    backpack.open(profile);
  },
  onOpenRecipes() {
    sfx.unlock();
    sfx.playUiClick(true);
    if (hasUnseenUnlock(profile, 'codex')) {
      profile = markUnlockSeen(profile, 'codex');
      syncProfileUi();
    }
    syncLiveCodexDiscoveries();
    codex.open(profile, 'heroes');
  },
  onOpenGuide() {
    sfx.unlock();
    sfx.playUiClick(true);
  },
  onCloseGuide() {
    sfx.playUiClick(false);
    if (appMode === 'battle' && helpPausedMatch) {
      helpPausedMatch = false;
      state.paused = false;
    }
    lastOverlayKey = '';
    updateHud();
  },
  onReplayCoach() {
    sfx.unlock();
    sfx.playUiClick(true);
    profile = setTutorialSeen(profile, false);
    coachProgress = createCoachProgress(false);
    lobby.showGuideNotice(
      appMode === 'battle' ? '已重开实战指引，关闭指南后立即生效！' : '已重置新手指引，下次出征生效！',
    );
  },
});

function resetGame(silent = false): void {
  if (!silent) {
    sfx.unlock();
    sfx.playUiClick(true);
  }
  cancelActiveDrag();
  clearActiveTool();
  coach.clearStageIntro();
  lastBenchTap = null;
  matchSettled = false;
  lastSettlement = null;
  helpPausedMatch = false;
  coachProgress = createCoachProgress(profile.tutorialSeen);
  const prevSpeed = state.speedMult;
  currentStageDef = getStageDef(profile.selectedStage);
  currentMap = getMapById(currentStageDef.mapId);
  const unlocks = getMetaUnlocks(profile);
  activeMatchRelics = unlocks.merchant ? [...profile.equippedRelics] : [];
  state = createGameState(currentMap, {
    playerRelics: activeMatchRelics,
    heroWeapons: unlocks.backpack ? buildMatchHeroWeapons(profile) : {},
    enabledFeatures: currentStageDef.features,
    stageConfig: stageToMatchConfig(currentStageDef),
  });
  setSpeedMult(state, prevSpeed);
  syncFeatureVisibility();
  desktopSidebars.sync(profile, currentStageDef);
  selected = null;
  lastPlayerBuns = state.sides.bottom.buns;
  lastCouldAffordRecruit = state.sides.bottom.buns >= getRecruitCost(state.sides.bottom);
  lastBrushReady = false;
  lastTalismanReady = false;
  lastBrushFillText = '';
  lastTalismanFillText = '';
  lastOpponentNoticeKey = '';
  lastToolPillText = '';
  lastStatusPillsKey = '';
  lastStatusShifted = false;
  statusPillsEl.classList.add('hidden');
  for (const id of TACTICAL_ORDER) {
    lastTacReady[id] = false;
    lastTacCdText[id] = '';
    lastOppTacReady[id] = false;
    tacBtns[id].classList.remove('exhausted');
    oppTacChips[id].classList.remove('ready');
  }
  lastBunText = '';
  lastMapText = '';
  lastWaveText = '';
  lastWaveProgText = '';
  lastWaveBoss = false;
  waveProgressWrapEl.classList.remove('boss-wave');
  waveBossSealEl.classList.add('hidden');
  waveProgressBarEl.style.width = '0%';
  lastRecruitCostText = '';
  lastRecruitFillText = '';
  lastFuseHintText = '';
  lastOverlayKey = '';
  lastPanelKey = '';
  lastPanelPlacement = '';
  syncUtilityButtons();
  updateHud();
}

canvas.addEventListener('pointerdown', (e) => {
  sfx.unlock();
  if ((e.pointerType === 'mouse' && e.button !== 0) || state.paused || state.winner) return;
  if (pointerDownInfo) return;

  const pt = toCanvasCoords(e.clientX, e.clientY);
  const loc = hitTestLocation(renderer.layout, pt.x, pt.y);

  // Active tactical tool mode (改字笔 / 神兵符) intercepts board & bench taps
  if (activeTool) {
    e.preventDefault();
    if (!loc) {
      clearActiveTool();
      sfx.playUiClick(false);
      updateHud();
      return;
    }

    if (activeTool === 'talisman') {
      if (canUseDivineTalisman(state, 'bottom', loc)) {
        const ok = applyDivineTalisman(state, 'bottom', loc);
        flushSfx();
        if (!ok) sfx.playInvalid();
        clearActiveTool();
      } else {
        sfx.playInvalid();
        clearActiveTool();
      }
      updateHud();
      return;
    }

    // activeTool === 'brush'
    const options = getBrushOptions(state, 'bottom', loc);
    if (options.length > 0) {
      openBrushPicker(loc, options);
      sfx.playUiClick(true);
    } else {
      sfx.playInvalid();
      clearActiveTool();
    }
    updateHud();
    return;
  }

  if (!loc) {
    selected = null;
    return;
  }

  // Allow inspecting opponent top-half units on tap
  if (loc.zone === 'board') {
    const cell = getCell(state, loc.c, loc.r);
    if (cell && cell.owner === 'top' && cell.occupant) {
      const same = selected?.zone === 'board' && selected.c === loc.c && selected.r === loc.r;
      selected = same ? null : { zone: 'board', c: loc.c, r: loc.r };
      sfx.playUiClick(!same);
      updateHud();
      return;
    }
  }

  const item = peekDraggedItem(state, 'bottom', loc);
  if (!item) {
    selected = null;
    return;
  }

  let captured = false;
  try {
    canvas.setPointerCapture(e.pointerId);
    captured = true;
  } catch {
    captured = false;
  }

  pointerDownInfo = {
    pointerId: e.pointerId,
    pointerType: e.pointerType,
    loc,
    startX: pt.x,
    startY: pt.y,
    moved: false,
    captured,
  };
  e.preventDefault();
});

canvas.addEventListener('pointermove', (e) => {
  if (!pointerDownInfo || e.pointerId !== pointerDownInfo.pointerId) return;
  if (state.paused || state.winner) {
    cancelActiveDrag();
    return;
  }

  const pt = toCanvasCoords(e.clientX, e.clientY);
  const dist = Math.hypot(pt.x - pointerDownInfo.startX, pt.y - pointerDownInfo.startY);
  const dragThreshold = pointerDownInfo.pointerType === 'mouse' ? 5 : 7;

  if (!pointerDownInfo.moved && dist >= dragThreshold) {
    const item = peekDraggedItem(state, 'bottom', pointerDownInfo.loc);
    if (!item) {
      cancelActiveDrag();
      return;
    }
    pointerDownInfo.moved = true;
    selected = null;
    lastBenchTap = null;
    const eff = getEffectiveDragPoint(pt.x, pt.y, pointerDownInfo.pointerType);
    dragTarget = { x: eff.x, y: eff.y };
    drag = {
      from: pointerDownInfo.loc,
      item,
      x: eff.x,
      y: eff.y,
      hover: hitTestLocation(renderer.layout, eff.x, eff.y),
    };
    canvas.classList.add('dragging');
    sfx.playPickup();
  }

  if (drag) {
    const eff = getEffectiveDragPoint(pt.x, pt.y, pointerDownInfo.pointerType);
    dragTarget = { x: eff.x, y: eff.y };
    drag.hover = hitTestLocation(renderer.layout, eff.x, eff.y);
  }
});

function finishPointer(clientX: number, clientY: number, commit: boolean): void {
  if (!pointerDownInfo) return;
  const info = pointerDownInfo;
  pointerDownInfo = null;
  releaseCapture(info);

  if (drag) {
    const activeDrag = drag;
    drag = null;
    dragTarget = null;
    canvas.classList.remove('dragging');

    if (commit && !state.paused && !state.winner) {
      const pt = toCanvasCoords(clientX, clientY);
      const eff = getEffectiveDragPoint(pt.x, pt.y, info.pointerType);
      const target = hitTestLocation(renderer.layout, eff.x, eff.y);
      if (target) {
        if (sameLocation(activeDrag.from, target)) {
          sfx.playDrop();
        } else {
          const ok = moveItem(state, 'bottom', activeDrag.from, target);
          flushSfx();
          if (!ok) {
            sfx.playInvalid();
          }
        }
      } else {
        sfx.playInvalid();
      }
    }
    return;
  }

  // Tap on bottom-half board unit OR bench unit (double-tap bench executes smart quick-action!)
  if (commit && info.loc.zone === 'board') {
    lastBenchTap = null;
    const same =
      selected?.zone === 'board' && selected.c === info.loc.c && selected.r === info.loc.r;
    selected = same ? null : { zone: 'board', c: info.loc.c, r: info.loc.r };
    sfx.playUiClick(!same);
    updateHud();
  } else if (commit && info.loc.zone === 'bench') {
    const now = performance.now();
    if (lastBenchTap && lastBenchTap.index === info.loc.index && now - lastBenchTap.time <= 320) {
      lastBenchTap = null;
      tryQuickBenchAction(info.loc.index);
      return;
    }
    lastBenchTap = { index: info.loc.index, time: now };
    const same = selected?.zone === 'bench' && selected.index === info.loc.index;
    selected = same ? null : { zone: 'bench', index: info.loc.index };
    sfx.playUiClick(!same);
    updateHud();
  } else {
    lastBenchTap = null;
    selected = null;
  }
}

canvas.addEventListener('pointerup', (e) => {
  if (!pointerDownInfo || e.pointerId !== pointerDownInfo.pointerId) return;
  finishPointer(e.clientX, e.clientY, true);
});

canvas.addEventListener('pointercancel', (e) => {
  if (!pointerDownInfo || e.pointerId !== pointerDownInfo.pointerId) return;
  finishPointer(e.clientX, e.clientY, false);
});

canvas.addEventListener('lostpointercapture', (e) => {
  if (!pointerDownInfo || e.pointerId !== pointerDownInfo.pointerId) return;
  finishPointer(e.clientX, e.clientY, false);
});

window.addEventListener('blur', () => {
  cancelActiveDrag();
});

function finishToolPointer(clientX: number, clientY: number, commit: boolean): void {
  if (!toolPointerInfo) return;
  const info = toolPointerInfo;
  toolPointerInfo = null;
  releaseToolCapture(info);

  // Prevent browser synthesized click from double-firing after pointerup
  suppressNextToolClick = info.tool;
  window.setTimeout(() => {
    if (suppressNextToolClick === info.tool) {
      suppressNextToolClick = null;
    }
  }, 80);

  if (toolDrag) {
    const draggedTool = toolDrag.tool;
    toolDrag = null;
    toolDragTarget = null;
    canvas.classList.remove('dragging');

    if (commit && !state.paused && !state.winner) {
      const pt = toCanvasCoords(clientX, clientY);
      const eff = getEffectiveToolDragPoint(pt.x, pt.y, info.pointerType);
      const hover = hitTestLocation(renderer.layout, eff.x, eff.y);

      if (draggedTool === 'talisman') {
        if (hover && canUseDivineTalisman(state, 'bottom', hover)) {
          const ok = applyDivineTalisman(state, 'bottom', hover);
          flushSfx();
          if (!ok) sfx.playInvalid();
        } else {
          sfx.playInvalid();
        }
      } else {
        // draggedTool === 'brush'
        const opts = hover ? getBrushOptions(state, 'bottom', hover) : [];
        if (hover && opts.length > 0) {
          activeTool = 'brush';
          openBrushPicker(hover, opts);
          sfx.playUiClick(true);
        } else {
          sfx.playInvalid();
        }
      }
    }
    updateHud();
    return;
  }

  // Released without dragging (< 6px): keep tap-to-arm toggle behavior 100% intact
  if (commit && !state.paused && !state.winner) {
    toggleTool(info.tool);
  }
}

function bindToolMedallionDrag(btn: HTMLButtonElement, tool: 'brush' | 'talisman'): void {
  btn.addEventListener('pointerdown', (e) => {
    sfx.unlock();
    if ((e.pointerType === 'mouse' && e.button !== 0) || state.paused || state.winner) return;
    if (toolPointerInfo || pointerDownInfo) return;

    const player = state.sides.bottom;
    const charge = tool === 'brush' ? player.brushCharge : player.talismanCharge;
    if (charge < 1) {
      // Let normal click handler play invalid + shake feedback
      return;
    }

    let captured = false;
    try {
      btn.setPointerCapture(e.pointerId);
      captured = true;
    } catch {
      captured = false;
    }

    const pt = toCanvasCoords(e.clientX, e.clientY);
    const origin = getMedallionCenterCanvas(btn);
    toolPointerInfo = {
      tool,
      btn,
      pointerId: e.pointerId,
      pointerType: e.pointerType,
      startX: pt.x,
      startY: pt.y,
      originX: origin.x,
      originY: origin.y,
      moved: false,
      captured,
    };
  });

  btn.addEventListener('lostpointercapture', (e) => {
    if (!toolPointerInfo || e.pointerId !== toolPointerInfo.pointerId) return;
    finishToolPointer(e.clientX, e.clientY, false);
  });

  btn.addEventListener('click', () => {
    if (suppressNextToolClick === tool) {
      suppressNextToolClick = null;
      return;
    }
    toggleTool(tool);
  });
}

window.addEventListener('pointermove', (e) => {
  if (!toolPointerInfo || e.pointerId !== toolPointerInfo.pointerId) return;
  if (state.paused || state.winner) {
    cancelToolDrag();
    return;
  }

  const pt = toCanvasCoords(e.clientX, e.clientY);
  const dist = Math.hypot(pt.x - toolPointerInfo.startX, pt.y - toolPointerInfo.startY);

  if (!toolPointerInfo.moved && dist >= 6) {
    const player = state.sides.bottom;
    const charge =
      toolPointerInfo.tool === 'brush' ? player.brushCharge : player.talismanCharge;
    if (charge < 1) {
      cancelToolDrag();
      return;
    }
    toolPointerInfo.moved = true;
    selected = null;
    clearActiveTool();
    const eff = getEffectiveToolDragPoint(pt.x, pt.y, toolPointerInfo.pointerType);
    toolDragTarget = { x: eff.x, y: eff.y };
    toolDrag = {
      tool: toolPointerInfo.tool,
      originX: toolPointerInfo.originX,
      originY: toolPointerInfo.originY,
      x: eff.x,
      y: eff.y,
      hover: hitTestLocation(renderer.layout, eff.x, eff.y),
    };
    canvas.classList.add('dragging');
    sfx.playPickup();
    updateHud();
  }

  if (toolDrag) {
    const eff = getEffectiveToolDragPoint(pt.x, pt.y, toolPointerInfo.pointerType);
    toolDragTarget = { x: eff.x, y: eff.y };
    toolDrag.hover = hitTestLocation(renderer.layout, eff.x, eff.y);
  }
});

window.addEventListener('pointerup', (e) => {
  if (!toolPointerInfo || e.pointerId !== toolPointerInfo.pointerId) return;
  finishToolPointer(e.clientX, e.clientY, true);
});

window.addEventListener('pointercancel', (e) => {
  if (!toolPointerInfo || e.pointerId !== toolPointerInfo.pointerId) return;
  finishToolPointer(e.clientX, e.clientY, false);
});

recruitBtn.addEventListener('click', handleRecruit);
bindToolMedallionDrag(brushBtn, 'brush');
bindToolMedallionDrag(talismanBtn, 'talisman');
tacBtns.drill.addEventListener('click', () => handleUseTactical('drill'));
tacBtns.goldShovel.addEventListener('click', () => handleUseTactical('goldShovel'));
tacBtns.trap.addEventListener('click', () => handleUseTactical('trap'));
tacBtns.inkSpill.addEventListener('click', () => handleUseTactical('inkSpill'));
brushPickerCloseBtn.addEventListener('click', () => {
  sfx.unlock();
  clearActiveTool();
  sfx.playUiClick(false);
  updateHud();
});
speedBtn.addEventListener('click', toggleSpeed);

muteBtn.addEventListener('click', () => {
  sfx.toggleMute();
  syncUtilityButtons();
});

helpBtn.addEventListener('click', () => {
  sfx.unlock();
  if (appMode !== 'battle' || state.winner) return;
  if (lobby.isGuideOpen()) {
    lobby.closeGuide();
    return;
  }
  helpPausedMatch = !state.paused;
  state.paused = true;
  sfx.playUiClick(true);
  lobby.openGuide();
  lastOverlayKey = '';
  updateHud();
});

pauseBtn.addEventListener('click', () => {
  sfx.unlock();
  if (state.winner) return;
  state.paused = !state.paused;
  sfx.playUiClick(!state.paused);
  updateHud();
});

resumeBtn.addEventListener('click', () => {
  sfx.unlock();
  state.paused = false;
  sfx.playUiClick(true);
  updateHud();
});

recipesBtn.addEventListener('click', () => {
  sfx.unlock();
  sfx.playUiClick(true);
  if (hasUnseenUnlock(profile, 'codex')) {
    profile = markUnlockSeen(profile, 'codex');
    syncProfileUi();
  }
  syncLiveCodexDiscoveries();
  codex.open(profile, 'heroes');
});

recipesBackBtn.addEventListener('click', () => {
  sfx.unlock();
  sfx.playUiClick(false);
  if (appMode === 'lobby' && recipesOpenedFromLobby) {
    recipesOpenedFromLobby = false;
    lastOverlayKey = '';
    updateHud();
    return;
  }
  showModalMainView();
});

nextStageBtn.addEventListener('click', () => {
  const targetStage = lastSettlement?.nextStage ?? profile.selectedStage;
  profile = setSelectedStage(profile, targetStage);
  startBattleFromLobby();
});

settlementMerchantBtn.addEventListener('click', () => {
  sfx.unlock();
  sfx.playUiClick(true);
  if (hasUnseenUnlock(profile, 'merchant')) {
    profile = markUnlockSeen(profile, 'merchant');
    syncProfileUi();
  }
  merchant.open(profile);
});

settlementBackpackBtn.addEventListener('click', () => {
  sfx.unlock();
  sfx.playUiClick(true);
  if (hasUnseenUnlock(profile, 'backpack')) {
    profile = markUnlockSeen(profile, 'backpack');
    syncProfileUi();
  }
  backpack.open(profile);
});

restartBtn.addEventListener('click', () => {
  appMode = 'battle';
  lobby.hide();
  resetGame();
  if (isStageMechanicNew(profile, currentStageDef.stage) && currentStageDef.introTip) {
    coach.showStageIntro(currentStageDef.introTip);
  }
});

lobbyReturnBtn.addEventListener('click', () => {
  enterLobby();
});

window.addEventListener('keydown', (e) => {
  sfx.unlock();
  if (e.code === 'KeyM') {
    sfx.toggleMute();
    syncUtilityButtons();
    return;
  }

  if (merchant.isOpen()) {
    if (e.code === 'Escape') {
      merchant.close();
    }
    return;
  }

  if (backpack.isOpen()) {
    if (e.code === 'Escape') {
      backpack.close();
    }
    return;
  }

  if (codex.isOpen()) {
    if (e.code === 'Escape') {
      codex.close();
    }
    return;
  }

  if (lobby.isGuideOpen()) {
    if (e.code === 'Escape') {
      lobby.closeGuide();
    }
    return;
  }

  if (appMode === 'lobby') {
    if (e.code === 'Escape') {
      if (lobby.isGuideOpen()) {
        lobby.closeGuide();
      } else if (recipesOpenedFromLobby) {
        recipesOpenedFromLobby = false;
        lastOverlayKey = '';
        sfx.playUiClick(false);
        updateHud();
      }
    }
    return;
  }

  if (e.code === 'Space') {
    e.preventDefault();
    handleRecruit();
  } else if (e.code === 'Escape') {
    if (toolDrag || toolPointerInfo) {
      cancelToolDrag();
      sfx.playUiClick(false);
      updateHud();
    } else if (activeTool || brushTargetLoc) {
      clearActiveTool();
      sfx.playUiClick(false);
      updateHud();
    } else if (drag || pointerDownInfo) {
      cancelActiveDrag();
      sfx.playUiClick(false);
    } else if (!state.winner) {
      state.paused = !state.paused;
      sfx.playUiClick(!state.paused);
      updateHud();
    }
  } else if (e.code === 'KeyQ') {
    toggleTool('brush');
  } else if (e.code === 'KeyE') {
    toggleTool('talisman');
  } else if (e.code === 'Digit1') {
    handleUseTactical('drill');
  } else if (e.code === 'Digit2') {
    handleUseTactical('goldShovel');
  } else if (e.code === 'Digit3') {
    handleUseTactical('trap');
  } else if (e.code === 'Digit4') {
    handleUseTactical('inkSpill');
  } else if (e.code === 'KeyP') {
    if (!state.winner) {
      state.paused = !state.paused;
      sfx.playUiClick(!state.paused);
      updateHud();
    }
  } else if (e.code === 'KeyF' || e.code === 'KeyX') {
    toggleSpeed();
  }
});

window.addEventListener('resize', () => {
  renderer.resize();
  syncLayoutDom();
});

initRecipesCompendium();
syncFeatureVisibility();
syncProfileUi();
lobby.show();
syncUtilityButtons();
syncLayoutDom();
updateHud();

let lastTs = performance.now();
function loop(ts: number): void {
  const rawDt = Math.min(0.05, Math.max(0, (ts - lastTs) / 1000));
  lastTs = ts;

  if (appMode === 'battle') {
    if (drag && dragTarget) {
      const smooth = 1 - Math.exp(-36 * rawDt);
      drag.x += (dragTarget.x - drag.x) * smooth;
      drag.y += (dragTarget.y - drag.y) * smooth;
    }

    if (toolDrag && toolDragTarget) {
      const smooth = 1 - Math.exp(-36 * rawDt);
      toolDrag.x += (toolDragTarget.x - toolDrag.x) * smooth;
      toolDrag.y += (toolDragTarget.y - toolDrag.y) * smooth;
    }

    stepGame(state, rawDt, currentMap, runAiStep);
    flushSfx();
    if (!state.paused && !state.winner && state.sides.bottom.dangerPulse > 0) {
      sfx.playDangerPulse();
    }
  }

  renderer.render(state, drag, selected, currentMap, activeTool, toolDrag);
  updateHud();
  requestAnimationFrame(loop);
}

requestAnimationFrame(loop);
