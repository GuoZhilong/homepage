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
const unitPanelTitleEl = document.getElementById('unit-panel-title') as HTMLElement;
const unitPanelBadgeEl = document.getElementById('unit-panel-badge') as HTMLElement;
const unitPanelLinesEl = document.getElementById('unit-panel-lines') as HTMLElement;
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
  // Anchor fuse hint right at the board midline so it never overlaps top HUD or dragged tiles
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
  // On touchscreens, gently lift the dragged tile above the fingertip for unobstructed targeting
  const liftY = pointerType === 'touch' ? -Math.round(L.cellSize * 0.36) : 0;
  const x = Math.max(8, Math.min(L.width - 8, rawX));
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
      ? '阿斗奔逃中'
      : state.wave === 0
        ? '准备迎敌'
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

  // 点击查看棋盘单位属性面板（拖拽时隐藏，并根据单位所在半区智能贴靠避免遮挡）
  const info = drag ? null : getUnitInspectInfo(state, selected);
  if (info) {
    positionUnitPanel();
    const key = `${info.title}|${info.badge}|${info.lines.join('|')}`;
    if (key !== lastPanelKey) {
      lastPanelKey = key;
      unitPanelTitleEl.textContent = info.title;
      unitPanelTitleEl.style.color = info.accent;
      unitPanelBadgeEl.textContent = info.badge;
      unitPanelLinesEl.innerHTML = info.lines.map((l) => `<div>${l}</div>`).join('');
      unitPanelEl.style.borderColor = info.accent;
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
  // Guard against multi-touch interrupting an active drag
  if (pointerDownInfo) return;

  const pt = toCanvasCoords(e.clientX, e.clientY);
  const loc = hitTestLocation(renderer.layout, pt.x, pt.y);
  if (!loc) {
    selected = null;
    return;
  }

  // 允许点击查看双方棋盘上的任意单位（只允许拖拽己方单位）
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

  // 短按点击棋盘己方单位 → 切换选中（显示攻击范围圈与属性面板）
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

  // Smooth floating drag tile motion while hover/drop stays instant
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
