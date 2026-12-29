import './style.css';
import { sfx } from './audio/sfx';
import { runAiStep } from './core/ai';
import { BOARD_ROWS } from './core/constants';
import {
  createGameState,
  drainSfxEvents,
  getCell,
  getRecruitCost,
  moveItem,
  peekDraggedItem,
  recruit,
  setSpeedMult,
  stepGame,
  toggleSpeedMult,
} from './core/engine';
import { MAP_HULAOGUAN } from './core/maps';
import type { DragLocation, GameState } from './core/types';
import {
  GameRenderer,
  getHeroFuseHint,
  getUnitInspectInfo,
  type DragVisualState,
  type SelectedBoardUnit,
} from './render/canvas';
import { hitTestLocation } from './render/layout';

const canvas = document.getElementById('game') as HTMLCanvasElement;
const bunPillEl = document.getElementById('bun-pill') as HTMLElement;
const bunCountEl = document.getElementById('bun-count')!;
const mapNameEl = document.getElementById('map-name')!;
const waveLabelEl = document.getElementById('wave-label')!;
const footerBarEl = document.getElementById('footer-bar') as HTMLElement;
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
const recruitBtn = document.getElementById('recruit-btn') as HTMLButtonElement;
const recruitFillEl = document.getElementById('recruit-fill') as HTMLElement;
const recruitCostEl = document.getElementById('recruit-cost')!;
const pauseBtn = document.getElementById('pause-btn') as HTMLButtonElement;
const speedBtn = document.getElementById('speed-btn') as HTMLButtonElement;
const muteBtn = document.getElementById('mute-btn') as HTMLButtonElement;
const overlayEl = document.getElementById('overlay')!;
const modalBadgeEl = document.getElementById('modal-badge')!;
const modalTitleEl = document.getElementById('modal-title')!;
const modalSubEl = document.getElementById('modal-sub')!;
const resumeBtn = document.getElementById('resume-btn') as HTMLButtonElement;
const restartBtn = document.getElementById('restart-btn') as HTMLButtonElement;

const renderer = new GameRenderer(canvas);
let state: GameState = createGameState(MAP_HULAOGUAN);
let drag: DragVisualState | null = null;
let dragTarget: { x: number; y: number } | null = null;
let selected: SelectedBoardUnit | null = null;
let lastPlayerBuns = state.sides.bottom.buns;
let lastCouldAffordRecruit = state.sides.bottom.buns >= getRecruitCost(state.sides.bottom);
let lastBunText = '';
let lastMapText = '';
let lastWaveText = '';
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

/** Hand-drawn ink SVG icons for all 12 generals' weapons (matching frame 241's 三尖刀 box) */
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
      // 亮银枪 / 虎头湛金枪
      return `<svg viewBox="0 0 64 64" aria-hidden="true">
        <rect x="30" y="26" width="4" height="31" rx="1.5" fill="${skillId === 'machao' ? '#b88b3a' : '#7b8794'}" stroke="#181614" stroke-width="2"/>
        <rect x="28" y="23" width="8" height="4" rx="1" fill="#d9a646" stroke="#181614" stroke-width="1.8"/>
        <path d="M32 5 L39 21 L32 25 L25 21 Z" fill="#ffffff" stroke="#181614" stroke-width="2.2" stroke-linejoin="round"/>
      </svg>`;
    case 'guanyu':
    case 'guanxing':
    case 'zhangyi':
      // 青龙偃月刀 / 冷艳锯 / 斩马刀
      return `<svg viewBox="0 0 64 64" aria-hidden="true">
        <rect x="30" y="32" width="4.5" height="25" rx="1.5" fill="#7c5638" stroke="#181614" stroke-width="2"/>
        <path d="M29 33 Q24 16 33 6 Q42 13 38 28 L34 33 Z" fill="${skillId === 'guanyu' ? '#dcfce7' : '#faf9f4'}" stroke="#181614" stroke-width="2.2" stroke-linejoin="round"/>
      </svg>`;
    case 'zhangfei':
    case 'zhangbao':
      // 丈八蛇矛 / 丈八点钢矛
      return `<svg viewBox="0 0 64 64" aria-hidden="true">
        <rect x="30" y="32" width="4" height="25" rx="1.5" fill="#4f4d4b" stroke="#181614" stroke-width="2"/>
        <path d="M32 32 C26 26 38 21 29 14 L32 6 L35 14 C27 20 38 26 32 32 Z" fill="#faf9f4" stroke="#181614" stroke-width="2.2" stroke-linejoin="round"/>
      </svg>`;
    case 'huangzhong':
    case 'huangzu':
      // 宝雕弓 / 雕翎弓
      return `<svg viewBox="0 0 64 64" aria-hidden="true">
        <path d="M22 10 Q46 32 22 54" fill="none" stroke="#181614" stroke-width="6" stroke-linecap="round"/>
        <path d="M22 10 Q46 32 22 54" fill="none" stroke="${skillId === 'huangzhong' ? '#c88228' : '#7b589c'}" stroke-width="2.6" stroke-linecap="round"/>
        <line x1="22" y1="10" x2="22" y2="54" stroke="#181614" stroke-width="1.8"/>
        <line x1="16" y1="32" x2="48" y2="32" stroke="#181614" stroke-width="2.2"/>
        <path d="M51 32 L43 27 L45 32 L43 37 Z" fill="#181614"/>
      </svg>`;
    case 'liubei':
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

function syncLayoutDom(): void {
  const L = renderer.layout;
  footerBarEl.style.top = `${L.recruitTopY}px`;
  const midlineY = Math.max(L.headerHeight + 4, Math.round(L.board.y + L.board.h * 0.5 - 14));
  fuseHintEl.style.top = `${midlineY}px`;
  positionUnitPanel(true);
}

function positionUnitPanel(force = false): void {
  const L = renderer.layout;
  const placement: 'top' | 'bottom' =
    selected && selected.r < BOARD_ROWS / 2 ? 'bottom' : 'top';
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

  if (state.mapName !== lastMapText) {
    lastMapText = state.mapName;
    mapNameEl.textContent = state.mapName;
  }

  const waveText =
    state.phase === 'opening'
      ? '第1波'
      : state.wave === 0
        ? '第1波'
        : `第${state.wave}波`;
  if (waveText !== lastWaveText) {
    lastWaveText = waveText;
    waveLabelEl.textContent = waveText;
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
    const key = `${info.kind}|${info.title}|${info.statLine}|${info.subNote ?? ''}|${xpStr}|${info.weapon?.name ?? ''}`;
    if (key !== lastPanelKey) {
      lastPanelKey = key;
      unitPortraitEl.classList.toggle('is-hero', info.kind === 'hero');
      unitPortraitGlyphEl.textContent = info.portraitText;
      unitPortraitGlyphEl.style.color = info.portraitColor;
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
        unitWeaponPortraitEl.innerHTML = renderWeaponSvg(info.weapon.skillId);
        unitWeaponNameEl.textContent = info.weapon.name;
        unitWeaponAtkEl.textContent = `攻击力: ${info.weapon.atk}`;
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

  const overlayKey = state.winner
    ? `win:${state.winner}:${state.wave}`
    : state.paused
      ? `pause:${state.mapName}:${state.wave}`
      : 'none';
  if (overlayKey !== lastOverlayKey) {
    lastOverlayKey = overlayKey;
    if (state.winner) {
      cancelActiveDrag();
      const win = state.winner === 'bottom';
      overlayEl.classList.remove('hidden');
      modalBadgeEl.classList.remove('hidden', 'win', 'lose');
      modalBadgeEl.classList.add(win ? 'win' : 'lose');
      modalBadgeEl.textContent = win ? '胜' : '败';
      modalTitleEl.textContent = win ? '大捷！护住阿斗' : '阿斗失守';
      modalSubEl.textContent = `当前战至第 ${Math.max(1, state.wave)} 波`;
      resumeBtn.classList.add('hidden');
    } else if (state.paused) {
      cancelActiveDrag();
      overlayEl.classList.remove('hidden');
      modalBadgeEl.classList.add('hidden');
      modalTitleEl.textContent = '已暂停';
      modalSubEl.textContent = `${state.mapName} · 第 ${Math.max(1, state.wave)} 波`;
      resumeBtn.classList.remove('hidden');
    } else {
      overlayEl.classList.add('hidden');
    }
  }
}

function handleRecruit(): void {
  sfx.unlock();
  if (state.paused || state.winner) return;
  selected = null;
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

function resetGame(): void {
  sfx.unlock();
  sfx.playUiClick(true);
  cancelActiveDrag();
  const prevSpeed = state.speedMult;
  state = createGameState(MAP_HULAOGUAN);
  setSpeedMult(state, prevSpeed);
  selected = null;
  lastPlayerBuns = state.sides.bottom.buns;
  lastCouldAffordRecruit = state.sides.bottom.buns >= getRecruitCost(state.sides.bottom);
  lastBunText = '';
  lastMapText = '';
  lastWaveText = '';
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
  if (!loc) {
    selected = null;
    return;
  }

  // Allow inspecting opponent top-half units on tap
  if (loc.zone === 'board') {
    const cell = getCell(state, loc.c, loc.r);
    if (cell && cell.owner === 'top' && cell.occupant) {
      const same = selected && selected.c === loc.c && selected.r === loc.r;
      selected = same ? null : { c: loc.c, r: loc.r };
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

  // Tap on bottom-half board unit -> toggle inspect card & range circle
  if (commit && info.loc.zone === 'board') {
    const same = selected && selected.c === info.loc.c && selected.r === info.loc.r;
    selected = same ? null : { c: info.loc.c, r: info.loc.r };
    sfx.playUiClick(!same);
    updateHud();
  } else {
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

recruitBtn.addEventListener('click', handleRecruit);
speedBtn.addEventListener('click', toggleSpeed);

muteBtn.addEventListener('click', () => {
  sfx.toggleMute();
  syncUtilityButtons();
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

restartBtn.addEventListener('click', () => {
  resetGame();
});

window.addEventListener('keydown', (e) => {
  sfx.unlock();
  if (e.code === 'Space') {
    e.preventDefault();
    handleRecruit();
  } else if (e.code === 'Escape') {
    if (drag || pointerDownInfo) {
      cancelActiveDrag();
      sfx.playUiClick(false);
    } else if (!state.winner) {
      state.paused = !state.paused;
      sfx.playUiClick(!state.paused);
      updateHud();
    }
  } else if (e.code === 'KeyP') {
    if (!state.winner) {
      state.paused = !state.paused;
      sfx.playUiClick(!state.paused);
      updateHud();
    }
  } else if (e.code === 'KeyM') {
    sfx.toggleMute();
    syncUtilityButtons();
  } else if (e.code === 'KeyF' || e.code === 'KeyX') {
    toggleSpeed();
  }
});

window.addEventListener('resize', () => {
  renderer.resize();
  syncLayoutDom();
});

syncUtilityButtons();
syncLayoutDom();
updateHud();

let lastTs = performance.now();
function loop(ts: number): void {
  const rawDt = Math.min(0.05, Math.max(0, (ts - lastTs) / 1000));
  lastTs = ts;

  if (drag && dragTarget) {
    const smooth = 1 - Math.exp(-36 * rawDt);
    drag.x += (dragTarget.x - drag.x) * smooth;
    drag.y += (dragTarget.y - drag.y) * smooth;
  }

  stepGame(state, rawDt, MAP_HULAOGUAN, runAiStep);
  flushSfx();

  renderer.render(state, drag, selected, MAP_HULAOGUAN);
  updateHud();
  requestAnimationFrame(loop);
}

requestAnimationFrame(loop);
