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
  tacticalTopY: number;
  headerHeight: number;
}

export function computeLayout(
  width: number,
  height: number,
  showTacticalBar = true,
): BoardLayout {
  // Full-width edge-to-edge 8×10 board matching original 9:16 mobile layout
  const padX = Math.max(1, Math.min(2, Math.floor(width * 0.004)));
  const compact = height <= 700 || width <= 390;
  const minHeader = Math.round(Math.max(58, Math.min(68, height * 0.088)));
  const minFooter = showTacticalBar
    ? Math.round(Math.max(168, height * 0.262))
    : Math.round(Math.max(122, height * 0.195));

  const availW = width - padX * 2;
  const availH = height - minHeader - minFooter;
  const cellSize = Math.floor(Math.min(availW / BOARD_COLS, availH / BOARD_ROWS));

  const boardW = cellSize * BOARD_COLS;
  const boardH = cellSize * BOARD_ROWS;
  const boardX = Math.floor((width - boardW) / 2);
  const extraH = Math.max(0, availH - boardH);
  const boardY = Math.floor(minHeader + extraH * (showTacticalBar ? 0.35 : 0.42));

  // Bottom grass strip holds 营 hut + 5 large square slots + 笔/征兵/神兵 row (+ optional tactical tray)
  const benchGap = Math.max(7, Math.round(cellSize * 0.16));
  const benchY = boardY + boardH + benchGap;

  // Match original proportions: 营 hut flush-left, 5 large square slots (~1.12× cellSize),
  // leaving room cleanly below for 征兵 (and flanking tools / tactical tray when unlocked)
  const maxSlotByW = Math.floor((boardW - 10) / (BENCH_SIZE + 1.05));
  const remainingH = height - benchY;
  const maxSlotByH = Math.floor(remainingH * (showTacticalBar ? 0.31 : 0.42));
  const benchSlotSize = Math.max(
    36,
    Math.min(Math.round(cellSize * 1.12), maxSlotByW, maxSlotByH),
  );

  const hutW = Math.round(benchSlotSize * 0.94);
  const hutGap = Math.max(4, Math.round(cellSize * 0.1));
  const hutX = Math.max(2, boardX + Math.round(cellSize * 0.05));

  const hutRect: Rect = {
    x: hutX,
    y: benchY,
    w: hutW,
    h: benchSlotSize,
  };

  const benchSlots: Rect[] = [];
  const slotsStartX = hutX + hutW + hutGap;
  for (let i = 0; i < BENCH_SIZE; i++) {
    benchSlots.push({
      x: slotsStartX + i * benchSlotSize,
      y: benchY,
      w: benchSlotSize,
      h: benchSlotSize,
    });
  }

  const recruitRowH = compact ? 52 : 58;
  const recruitGap = showTacticalBar
    ? Math.max(compact ? 7 : 8, Math.round(cellSize * 0.17))
    : Math.max(
        compact ? 8 : 10,
        Math.round((height - (benchY + benchSlotSize) - recruitRowH) * 0.45),
      );
  const recruitTopY = Math.min(height - recruitRowH - 6, benchY + benchSlotSize + recruitGap);
  const tacticalGap = compact ? 7 : 8;
  const tacHeight = compact ? 38 : 44;
  const tacticalTopY = Math.min(height - tacHeight, recruitTopY + recruitRowH + tacticalGap);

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
    tacticalTopY,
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
