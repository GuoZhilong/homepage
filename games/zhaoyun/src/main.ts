import './style.css';
import { runAiStep } from './core/ai';
import {
  createGameState,
  discardItem,
  getRecruitCost,
  moveItem,
  peekDraggedItem,
  recruit,
  stepGame,
} from './core/engine';
import { MAP_JULU } from './core/maps';
import type { GameState } from './core/types';
import { GameRenderer, getHeroFuseHint, type DragVisualState } from './render/canvas';
import { hitTestLocation } from './render/layout';

const canvas = document.getElementById('game') as HTMLCanvasElement;
const bunCountEl = document.getElementById('bun-count')!;
const mapNameEl = document.getElementById('map-name')!;
const waveLabelEl = document.getElementById('wave-label')!;
const footerBarEl = document.getElementById('footer-bar') as HTMLElement;
const fuseHintEl = document.getElementById('fuse-hint') as HTMLElement;
const recruitBtn = document.getElementById('recruit-btn') as HTMLButtonElement;
const recruitFillEl = document.getElementById('recruit-fill') as HTMLElement;
const recruitTitleEl = document.getElementById('recruit-title')!;
const recruitCostWrapEl = document.getElementById('recruit-cost-wrap')!;
const recruitCostEl = document.getElementById('recruit-cost')!;
const pauseBtn = document.getElementById('pause-btn') as HTMLButtonElement;
const overlayEl = document.getElementById('overlay')!;
const modalBadgeEl = document.getElementById('modal-badge')!;
const modalTitleEl = document.getElementById('modal-title')!;
const modalSubEl = document.getElementById('modal-sub')!;
const resumeBtn = document.getElementById('resume-btn') as HTMLButtonElement;
const restartBtn = document.getElementById('restart-btn') as HTMLButtonElement;

const renderer = new GameRenderer(canvas);
let state: GameState = createGameState(MAP_JULU);
let drag: DragVisualState | null = null;
let dragPointerId: number | null = null;
let hoveringDiscard = false;

function syncLayoutDom(): void {
  const L = renderer.layout;
  footerBarEl.style.top = `${L.recruitTopY}px`;
  fuseHintEl.style.top = `${Math.max(4, L.board.y - 26)}px`;
}

function isOverRecruitBtn(clientX: number, clientY: number): boolean {
  const r = recruitBtn.getBoundingClientRect();
  return clientX >= r.left && clientX <= r.right && clientY >= r.top && clientY <= r.bottom;
}

function toCanvasCoords(clientX: number, clientY: number): { x: number; y: number } {
  const r = canvas.getBoundingClientRect();
  return { x: clientX - r.left, y: clientY - r.top };
}

function updateHud(): void {
  const player = state.sides.bottom;
  bunCountEl.textContent = String(player.buns);
  mapNameEl.textContent = state.mapName;
  waveLabelEl.textContent = state.wave === 0 ? '准备迎敌' : `第${state.wave}波`;

  const cost = getRecruitCost(player);
  const benchFull = player.bench.every((b) => b !== null);
  const fillPct = Math.max(0, Math.min(100, (player.buns / Math.max(1, cost)) * 100));

  if (drag) {
    recruitBtn.classList.remove('bench-full');
    recruitBtn.classList.add('discard-mode');
    recruitBtn.classList.toggle('discard-hover', hoveringDiscard);
    recruitTitleEl.textContent = hoveringDiscard ? '松手遣散' : '拖至此遣散';
    recruitCostWrapEl.classList.remove('hidden');
    recruitCostEl.textContent = '+1';
  } else {
    recruitBtn.classList.remove('discard-mode', 'discard-hover');
    recruitBtn.classList.toggle('bench-full', benchFull);
    recruitFillEl.style.width = `${fillPct.toFixed(1)}%`;
    recruitTitleEl.textContent = '征兵';
    recruitCostWrapEl.classList.remove('hidden');
    recruitCostEl.textContent = String(cost);
  }

  const hint = getHeroFuseHint(state, drag);
  if (hint) {
    fuseHintEl.textContent = hint;
    fuseHintEl.classList.remove('hidden');
  } else {
    fuseHintEl.classList.add('hidden');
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
  state = createGameState(MAP_JULU);
  drag = null;
  dragPointerId = null;
  hoveringDiscard = false;
  canvas.classList.remove('dragging');
  updateHud();
}

canvas.addEventListener('pointerdown', (e) => {
  if (e.button !== 0 || state.paused || state.winner) return;
  const pt = toCanvasCoords(e.clientX, e.clientY);
  const loc = hitTestLocation(renderer.layout, pt.x, pt.y);
  if (!loc) return;
  const item = peekDraggedItem(state, 'bottom', loc);
  if (!item) return;

  drag = { from: loc, item, x: pt.x, y: pt.y, hover: loc };
  dragPointerId = e.pointerId;
  hoveringDiscard = false;
  canvas.classList.add('dragging');
  e.preventDefault();
});

window.addEventListener('pointermove', (e) => {
  if (!drag || e.pointerId !== dragPointerId) return;
  const pt = toCanvasCoords(e.clientX, e.clientY);
  drag.x = pt.x;
  drag.y = pt.y;
  drag.hover = hitTestLocation(renderer.layout, pt.x, pt.y);
  hoveringDiscard = isOverRecruitBtn(e.clientX, e.clientY);
});

function finishDrag(clientX: number, clientY: number, commit: boolean): void {
  if (!drag) return;
  if (commit && !state.paused && !state.winner) {
    if (isOverRecruitBtn(clientX, clientY)) {
      discardItem(state, 'bottom', drag.from);
    } else {
      const pt = toCanvasCoords(clientX, clientY);
      const target = hitTestLocation(renderer.layout, pt.x, pt.y);
      if (target) {
        moveItem(state, 'bottom', drag.from, target);
      }
    }
  }
  drag = null;
  dragPointerId = null;
  hoveringDiscard = false;
  canvas.classList.remove('dragging');
}

window.addEventListener('pointerup', (e) => {
  if (e.pointerId !== dragPointerId) return;
  finishDrag(e.clientX, e.clientY, true);
});

window.addEventListener('pointercancel', (e) => {
  if (e.pointerId !== dragPointerId) return;
  finishDrag(e.clientX, e.clientY, false);
});

recruitBtn.addEventListener('click', () => {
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
  stepGame(state, dt, MAP_JULU, runAiStep);
  renderer.render(state, drag, MAP_JULU);
  updateHud();
  requestAnimationFrame(loop);
}

requestAnimationFrame(loop);
