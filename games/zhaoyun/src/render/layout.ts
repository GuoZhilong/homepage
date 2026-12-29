import { BENCH_SIZE, BOARD_COLS, BOARD_ROWS } from '../core/constants';
import type { DragLocation } from '../core/types';

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface BoardLayout {
  width: number;
  height: number;
  cellSize: number;
  board: Rect;
  benchY: number;
  benchSlotSize: number;
  hutRect: Rect;
  benchSlots: Rect[];
  recruitTopY: number;
  headerHeight: number;
}

export function computeLayout(width: number, height: number): BoardLayout {
  const padX = Math.max(8, width * 0.024);
  const headerHeight = Math.max(60, height * 0.105);
  const footerHeight = Math.max(114, height * 0.195);

  const availW = width - padX * 2;
  const availH = height - headerHeight - footerHeight;
  const cellSize = Math.floor(Math.min(availW / BOARD_COLS, availH / BOARD_ROWS));

  const boardW = cellSize * BOARD_COLS;
  const boardH = cellSize * BOARD_ROWS;
  const boardX = Math.floor((width - boardW) / 2);
  const boardY = Math.floor(headerHeight + (availH - boardH) * 0.45);

  const benchGap = Math.max(6, Math.floor(cellSize * 0.22));
  const benchSlotSize = Math.floor(
    Math.min(cellSize * 1.1, (width - padX * 2 - 8) / (BENCH_SIZE + 1.12)),
  );
  const totalBenchW = benchSlotSize * (BENCH_SIZE + 1.12);
  const benchStartX = Math.floor((width - totalBenchW) / 2);
  const benchY = boardY + boardH + benchGap;

  const hutRect: Rect = {
    x: benchStartX,
    y: benchY,
    w: benchSlotSize,
    h: benchSlotSize,
  };

  const benchSlots: Rect[] = [];
  const slotsStartX = benchStartX + Math.floor(benchSlotSize * 1.12);
  for (let i = 0; i < BENCH_SIZE; i++) {
    benchSlots.push({
      x: slotsStartX + i * benchSlotSize,
      y: benchY,
      w: benchSlotSize,
      h: benchSlotSize,
    });
  }

  const recruitTopY = benchY + benchSlotSize + Math.max(7, Math.floor(cellSize * 0.18));

  return {
    width,
    height,
    cellSize,
    board: { x: boardX, y: boardY, w: boardW, h: boardH },
    benchY,
    benchSlotSize,
    hutRect,
    benchSlots,
    recruitTopY,
    headerHeight: boardY,
  };
}

export function hitTestLocation(layout: BoardLayout, x: number, y: number): DragLocation | null {
  for (let i = 0; i < layout.benchSlots.length; i++) {
    const r = layout.benchSlots[i];
    if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) {
      return { zone: 'bench', index: i };
    }
  }
  const b = layout.board;
  if (x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h) {
    const c = Math.floor((x - b.x) / layout.cellSize);
    const r = Math.floor((y - b.y) / layout.cellSize);
    if (c >= 0 && c < BOARD_COLS && r >= 0 && r < BOARD_ROWS) {
      return { zone: 'board', c, r };
    }
  }
  return null;
}

export function locationCenter(layout: BoardLayout, loc: DragLocation): { x: number; y: number } {
  if (loc.zone === 'bench') {
    const r = layout.benchSlots[loc.index];
    return { x: r.x + r.w / 2, y: r.y + r.h / 2 };
  }
  return {
    x: layout.board.x + (loc.c + 0.5) * layout.cellSize,
    y: layout.board.y + (loc.r + 0.5) * layout.cellSize,
  };
}

export function cellToScreen(layout: BoardLayout, gx: number, gy: number): { x: number; y: number } {
  return {
    x: layout.board.x + gx * layout.cellSize,
    y: layout.board.y + gy * layout.cellSize,
  };
}
