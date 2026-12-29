import './style.css';
import { runAiStep } from './core/ai';
import {
  createGameState,
  getCell,
  getRecruitCost,
  moveItem,
  peekDraggedItem,
  recruit,
  stepGame,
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
const overlayEl = document.getElementById('overlay')!;
const modalBadgeEl = document.getElementById('modal-badge')!;
const modalTitleEl = document.getElementById('modal-title')!;
const modalSubEl = document.getElementById('modal-sub')!;
const resumeBtn = document.getElementById('resume-btn') as HTMLButtonElement;
const restartBtn = document.getElementById('restart-btn') as HTMLButtonElement;

const renderer = new GameRenderer(canvas);
let state: GameState = createGameState(MAP_HULAOGUAN);
let drag: DragVisualState | null = null;
let selected: SelectedBoardUnit | null = null;
let pointerDownInfo: {
  pointerId: number;
  loc: DragLocation;
  startX: number;
  startY: number;
  moved: boolean;
} | null = null;

function syncLayoutDom(): void {
  const L = renderer.layout;
  footerBarEl.style.top = `${L.recruitTopY}px`;
  const panelTop = Math.max(4, L.board.y - 4);
  unitPanelEl.style.top = `${panelTop}px`;
  fuseHintEl.style.top = `${Math.max(4, L.board.y - 26)}px`;
}

function toCanvasCoords(clientX: number, clientY: number): { x: number; y: number } {
  const r = canvas.getBoundingClientRect();
  return { x: clientX - r.left, y: clientY - r.top };
}

function updateHud(): void {
  const player = state.sides.bottom;
  bunCountEl.textContent = String(player.buns);
  mapNameEl.textContent = state.mapName;
  if (state.phase === 'opening') {
    waveLabelEl.textContent = '阿斗奔逃中';
  } else {
    waveLabelEl.textContent = state.wave === 0 ? '准备迎敌' : `第${state.wave}波`;
  }

  const cost = getRecruitCost(player);
  const fillPct = Math.max(0, Math.min(100, (player.buns / Math.max(1, cost)) * 100));
  recruitFillEl.style.width = `${fillPct.toFixed(1)}%`;
  recruitCostEl.textContent = String(cost);
  recruitBtn.classList.toggle('low-buns', player.buns < cost);

  const hint = getHeroFuseHint(state, drag);
  if (hint) {
    fuseHintEl.textContent = hint;
    fuseHintEl.classList.remove('hidden');
  } else {
    fuseHintEl.classList.add('hidden');
  }

  // 点击查看棋盘单位属性面板（拖拽时隐藏）
  const info = drag ? null : getUnitInspectInfo(state, selected);
  if (info) {
    unitPanelTitleEl.textContent = info.title;
    unitPanelTitleEl.style.color = info.accent;
    unitPanelBadgeEl.textContent = info.badge;
    unitPanelLinesEl.innerHTML = info.lines.map((l) => `<div>${l}</div>`).join('');
    unitPanelEl.style.borderColor = info.accent;
    unitPanelEl.classList.remove('hidden');
  } else {
    unitPanelEl.classList.add('hidden');
    if (!drag && selected) selected = null;
  }

  if (state.winner) {
    const win = state.winner === 'bottom';
    overlayEl.classList.remove('hidden');
    modalBadgeEl.classList.remove('hidden', 'win', 'lose');
    modalBadgeEl.classList.add(win ? 'win' : 'lose');
    modalBadgeEl.textContent = win ? '胜' : '败';
    modalTitleEl.textContent = win ? '大捷！护住阿斗' : '阿斗失守';
    modalSubEl.textContent = `当前战至第 ${Math.max(1, state.wave)} 波`;
    resumeBtn.classList.add('hidden');
  } else if (state.paused) {
    overlayEl.classList.remove('hidden');
    modalBadgeEl.classList.add('hidden');
    modalTitleEl.textContent = '已暂停';
    modalSubEl.textContent = `${state.mapName} · 第 ${Math.max(1, state.wave)} 波`;
    resumeBtn.classList.remove('hidden');
  } else {
    overlayEl.classList.add('hidden');
  }
}

function resetGame(): void {
  state = createGameState(MAP_HULAOGUAN);
  drag = null;
  selected = null;
  pointerDownInfo = null;
  canvas.classList.remove('dragging');
  updateHud();
}

canvas.addEventListener('pointerdown', (e) => {
  if (e.button !== 0 || state.paused || state.winner) return;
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
      selected =
        selected && selected.c === loc.c && selected.r === loc.r
          ? null
          : { c: loc.c, r: loc.r };
      return;
    }
  }

  const item = peekDraggedItem(state, 'bottom', loc);
  if (!item) {
    selected = null;
    return;
  }

  pointerDownInfo = {
    pointerId: e.pointerId,
    loc,
    startX: pt.x,
    startY: pt.y,
    moved: false,
  };
  e.preventDefault();
});

window.addEventListener('pointermove', (e) => {
  if (!pointerDownInfo || e.pointerId !== pointerDownInfo.pointerId) return;
  const pt = toCanvasCoords(e.clientX, e.clientY);
  const dist = Math.hypot(pt.x - pointerDownInfo.startX, pt.y - pointerDownInfo.startY);

  if (!pointerDownInfo.moved && dist >= 6) {
    const item = peekDraggedItem(state, 'bottom', pointerDownInfo.loc);
    if (!item) {
      pointerDownInfo = null;
      return;
    }
    pointerDownInfo.moved = true;
    selected = null;
    drag = {
      from: pointerDownInfo.loc,
      item,
      x: pt.x,
      y: pt.y,
      hover: hitTestLocation(renderer.layout, pt.x, pt.y),
    };
    canvas.classList.add('dragging');
  }

  if (drag) {
    drag.x = pt.x;
    drag.y = pt.y;
    drag.hover = hitTestLocation(renderer.layout, pt.x, pt.y);
  }
});

function finishPointer(clientX: number, clientY: number, commit: boolean): void {
  if (!pointerDownInfo) return;
  const info = pointerDownInfo;
  pointerDownInfo = null;

  if (drag) {
    if (commit && !state.paused && !state.winner) {
      const pt = toCanvasCoords(clientX, clientY);
      const target = hitTestLocation(renderer.layout, pt.x, pt.y);
      if (target) {
        moveItem(state, 'bottom', drag.from, target);
      }
    }
    drag = null;
    canvas.classList.remove('dragging');
    return;
  }

  // 短按点击棋盘己方单位 → 切换选中（显示攻击范围圈与属性面板）
  if (commit && info.loc.zone === 'board') {
    const same = selected && selected.c === info.loc.c && selected.r === info.loc.r;
    selected = same ? null : { c: info.loc.c, r: info.loc.r };
  } else {
    selected = null;
  }
}

window.addEventListener('pointerup', (e) => {
  if (!pointerDownInfo || e.pointerId !== pointerDownInfo.pointerId) return;
  finishPointer(e.clientX, e.clientY, true);
});

window.addEventListener('pointercancel', (e) => {
  if (!pointerDownInfo || e.pointerId !== pointerDownInfo.pointerId) return;
  finishPointer(e.clientX, e.clientY, false);
});

recruitBtn.addEventListener('click', () => {
  selected = null;
  recruit(state, 'bottom');
  updateHud();
});

pauseBtn.addEventListener('click', () => {
  if (state.winner) return;
  state.paused = !state.paused;
  updateHud();
});

resumeBtn.addEventListener('click', () => {
  state.paused = false;
  updateHud();
});

restartBtn.addEventListener('click', () => {
  resetGame();
});

window.addEventListener('keydown', (e) => {
  if (e.code === 'Space') {
    e.preventDefault();
    selected = null;
    recruit(state, 'bottom');
  } else if (e.code === 'Escape' || e.code === 'KeyP') {
    if (!state.winner) state.paused = !state.paused;
  }
});

window.addEventListener('resize', () => {
  renderer.resize();
  syncLayoutDom();
});

syncLayoutDom();
updateHud();

let lastTs = performance.now();
function loop(ts: number): void {
  const dt = (ts - lastTs) / 1000;
  lastTs = ts;
  stepGame(state, dt, MAP_HULAOGUAN, runAiStep);
  renderer.render(state, drag, selected, MAP_HULAOGUAN);
  updateHud();
  requestAnimationFrame(loop);
}

requestAnimationFrame(loop);
