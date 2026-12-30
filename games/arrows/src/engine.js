/**
 * Arrows Puzzle Escape — Core Game Engine
 * Pure native ES Module (works in both browsers and Node.js >= 18).
 */

export const DIRS = Object.freeze({
  up: Object.freeze({ dr: -1, dc: 0 }),
  down: Object.freeze({ dr: 1, dc: 0 }),
  left: Object.freeze({ dr: 0, dc: -1 }),
  right: Object.freeze({ dr: 0, dc: 1 }),
});

export const DIR_NAMES = Object.freeze(['up', 'down', 'left', 'right']);

/**
 * Curated pastel/vivid color palette matching the reference dark & light themes.
 */
export const COLOR_PALETTE = Object.freeze([
  Object.freeze({ id: 'orange', name: '暖橙', dark: '#f4a261', light: '#de7628' }),
  Object.freeze({ id: 'mint', name: '薄荷', dark: '#5cd6c8', light: '#1c9e92' }),
  Object.freeze({ id: 'lilac', name: '丁香', dark: '#a98bfa', light: '#7655e0' }),
  Object.freeze({ id: 'yellow', name: '奶油黄', dark: '#f4d35e', light: '#cf9b12' }),
  Object.freeze({ id: 'coral', name: '珊瑚粉', dark: '#f082a0', light: '#d64e75' }),
  Object.freeze({ id: 'sky', name: '天蓝', dark: '#66b3f5', light: '#2b7ed4' }),
  Object.freeze({ id: 'lime', name: '青柠', dark: '#77d97a', light: '#35a03d' }),
]);

const RAPID_COMBO_WINDOW_MS = 3500;

/**
 * Compute cardinal direction from one orthogonally adjacent cell to another.
 * @param {{r: number, c: number}} fromCell
 * @param {{r: number, c: number}} toCell
 * @returns {'up' | 'down' | 'left' | 'right'}
 */
export function computeDirection(fromCell, toCell) {
  const dr = toCell.r - fromCell.r;
  const dc = toCell.c - fromCell.c;
  if (dr === -1 && dc === 0) return 'up';
  if (dr === 1 && dc === 0) return 'down';
  if (dr === 0 && dc === -1) return 'left';
  if (dr === 0 && dc === 1) return 'right';
  throw new Error(
    `Cells (${fromCell.r},${fromCell.c}) and (${toCell.r},${toCell.c}) are not orthogonally adjacent`
  );
}

/**
 * Return the head (tip) cell of an arrow.
 * @param {{cells: Array<{r: number, c: number}>}} arrow
 */
export function getArrowHead(arrow) {
  return arrow.cells[arrow.cells.length - 1];
}

/**
 * Compute all in-bounds grid cells strictly ahead of `head` along `dir`.
 * @param {number} rows
 * @param {number} cols
 * @param {{r: number, c: number}} head
 * @param {'up' | 'down' | 'left' | 'right'} dir
 * @returns {Array<{r: number, c: number}>}
 */
export function getRayCells(rows, cols, head, dir) {
  const delta = DIRS[dir];
  if (!delta) {
    throw new Error(`Invalid direction: ${dir}`);
  }
  const result = [];
  let r = head.r + delta.dr;
  let c = head.c + delta.dc;
  while (r >= 0 && r < rows && c >= 0 && c < cols) {
    result.push({ r, c });
    r += delta.dr;
    c += delta.dc;
  }
  return result;
}

/**
 * Build flat Int32Array occupancy grid (-1 = empty, else arrow.id) for alive arrows.
 */
export function buildOccupancyMap(rows, cols, arrows) {
  const occupancy = new Int32Array(rows * cols);
  occupancy.fill(-1);
  for (let i = 0; i < arrows.length; i++) {
    const arrow = arrows[i];
    if (!arrow.alive) continue;
    const cells = arrow.cells;
    for (let j = 0; j < cells.length; j++) {
      const { r, c } = cells[j];
      if (r >= 0 && r < rows && c >= 0 && c < cols) {
        occupancy[r * cols + c] = arrow.id;
      }
    }
  }
  return occupancy;
}

/**
 * Normalize and clone a single arrow definition.
 */
function cloneArrow(raw, fallbackId) {
  if (!raw || !Array.isArray(raw.cells) || raw.cells.length < 2) {
    throw new Error(`Arrow ${fallbackId} must have at least 2 cells`);
  }
  const cells = raw.cells.map((cell) => ({ r: cell.r, c: cell.c }));
  const derivedDir = computeDirection(cells[cells.length - 2], cells[cells.length - 1]);
  const dir = raw.dir || derivedDir;
  if (dir !== derivedDir) {
    throw new Error(
      `Arrow ${raw.id ?? fallbackId} dir "${dir}" mismatches last segment "${derivedDir}"`
    );
  }
  const paletteLen = COLOR_PALETTE.length;
  const colorIndex =
    typeof raw.colorIndex === 'number'
      ? ((raw.colorIndex % paletteLen) + paletteLen) % paletteLen
      : fallbackId % paletteLen;
  return {
    id: raw.id !== undefined ? raw.id : fallbackId,
    cells,
    dir,
    colorIndex,
    alive: raw.alive !== false,
  };
}

/**
 * Create a fresh mutable game state from level data.
 * @param {object} levelData
 * @param {object} [options]
 */
export function createGameState(levelData, options = {}) {
  const { rows, cols } = levelData;
  if (!Number.isInteger(rows) || rows <= 0 || !Number.isInteger(cols) || cols <= 0) {
    throw new Error(`Invalid board dimensions: ${rows}x${cols}`);
  }
  const arrows = (levelData.arrows || []).map((a, idx) => cloneArrow(a, idx));
  const arrowById = new Map();
  let aliveCount = 0;
  for (const arrow of arrows) {
    arrowById.set(arrow.id, arrow);
    if (arrow.alive) aliveCount++;
  }

  const occupancy = buildOccupancyMap(rows, cols, arrows);
  const maxHearts = options.maxHearts ?? levelData.maxHearts ?? 3;

  return {
    levelId: levelData.levelId ?? 1,
    levelName: levelData.name ?? '',
    mode: levelData.mode ?? 'campaign',
    seed: levelData.seed ?? 0,
    rows,
    cols,
    arrows,
    arrowById,
    occupancy,
    totalCount: arrows.length,
    clearedCount: arrows.length - aliveCount,
    remainingCount: aliveCount,
    maxHearts,
    hearts: maxHearts,
    mistakes: 0,
    hintsUsed: 0,
    combo: 0,
    maxCombo: 0,
    rapidCombo: 0,
    lastEscapeAt: null,
    status: aliveCount === 0 ? 'won' : 'playing',
    startedAt: null,
    elapsedMs: 0,
    undoStack: [],
    reviveCount: 0,
  };
}

/**
 * Look up the alive arrow occupying cell (r, c), or null if empty/out-of-bounds.
 */
export function getArrowAtCell(state, r, c) {
  if (r < 0 || r >= state.rows || c < 0 || c >= state.cols) return null;
  const id = state.occupancy[r * state.cols + c];
  if (id < 0) return null;
  return state.arrowById.get(id) || null;
}

/**
 * Pure raycast check: determine whether `arrowId` can escape cleanly without mutating state.
 */
export function checkEscape(state, arrowId) {
  const arrow = state.arrowById.get(arrowId);
  if (!arrow || !arrow.alive) {
    return {
      ok: false,
      reason: 'not_alive',
      arrowId,
      blockerArrowId: null,
      blockerCell: null,
      hitDistance: 0,
      rayCells: [],
    };
  }

  const head = getArrowHead(arrow);
  const delta = DIRS[arrow.dir];
  const { rows, cols, occupancy } = state;
  const rayCells = [];

  let r = head.r + delta.dr;
  let c = head.c + delta.dc;
  let dist = 1;

  while (r >= 0 && r < rows && c >= 0 && c < cols) {
    const occupantId = occupancy[r * cols + c];
    if (occupantId !== -1) {
      return {
        ok: false,
        reason: occupantId === arrow.id ? 'self_blocked' : 'blocked',
        arrowId: arrow.id,
        blockerArrowId: occupantId,
        blockerCell: { r, c },
        hitDistance: dist,
        rayCells,
        dir: arrow.dir,
        head: { r: head.r, c: head.c },
      };
    }
    rayCells.push({ r, c });
    r += delta.dr;
    c += delta.dc;
    dist++;
  }

  return {
    ok: true,
    reason: 'clear',
    arrowId: arrow.id,
    blockerArrowId: null,
    blockerCell: null,
    hitDistance: 0,
    rayCells,
    exitSteps: rayCells.length + 1,
    dir: arrow.dir,
    head: { r: head.r, c: head.c },
  };
}

/**
 * Calculate 1-3 star rating for a cleared or in-progress state.
 */
export function getStarRating(state) {
  if (state.reviveCount > 0) return 1;
  if (state.mistakes === 0) return 3;
  if (state.mistakes === 1) return 2;
  return 1;
}

/**
 * Attempt to extract an arrow from the board.
 * Mutates state on valid escape or blocked mistake.
 * Clicking an already-cleared arrow does NOT penalize hearts.
 */
export function attemptEscape(state, arrowId, now = Date.now()) {
  if (state.status !== 'playing') {
    return {
      ok: false,
      reason: 'game_not_active',
      arrowId,
      status: state.status,
      hearts: state.hearts,
    };
  }

  if (state.startedAt === null) {
    state.startedAt = now;
  }

  const check = checkEscape(state, arrowId);

  if (check.reason === 'not_alive') {
    return {
      ...check,
      hearts: state.hearts,
      mistakes: state.mistakes,
      status: state.status,
    };
  }

  if (check.ok) {
    const arrow = state.arrowById.get(arrowId);
    const prevCombo = state.combo;
    const prevMaxCombo = state.maxCombo;
    const prevRapidCombo = state.rapidCombo;
    const prevLastEscapeAt = state.lastEscapeAt;

    arrow.alive = false;
    const { cols, occupancy } = state;
    for (let i = 0; i < arrow.cells.length; i++) {
      const cell = arrow.cells[i];
      occupancy[cell.r * cols + cell.c] = -1;
    }

    state.clearedCount++;
    state.remainingCount--;
    state.combo++;
    if (state.combo > state.maxCombo) {
      state.maxCombo = state.combo;
    }
    if (state.lastEscapeAt !== null && now - state.lastEscapeAt <= RAPID_COMBO_WINDOW_MS) {
      state.rapidCombo++;
    } else {
      state.rapidCombo = 1;
    }
    state.lastEscapeAt = now;

    state.undoStack.push({
      arrowId: arrow.id,
      prevCombo,
      prevMaxCombo,
      prevRapidCombo,
      prevLastEscapeAt,
    });

    if (state.remainingCount === 0) {
      state.status = 'won';
    }

    return {
      ...check,
      clearedCount: state.clearedCount,
      totalCount: state.totalCount,
      remainingCount: state.remainingCount,
      hearts: state.hearts,
      mistakes: state.mistakes,
      combo: state.combo,
      rapidCombo: state.rapidCombo,
      status: state.status,
      stars: state.status === 'won' ? getStarRating(state) : null,
    };
  }

  // Blocked or self-blocked: deduct 1 heart and reset combo
  state.mistakes++;
  state.combo = 0;
  state.rapidCombo = 0;
  state.hearts = Math.max(0, state.hearts - 1);
  if (state.hearts === 0) {
    state.status = 'lost';
  }

  return {
    ...check,
    hearts: state.hearts,
    mistakes: state.mistakes,
    combo: state.combo,
    rapidCombo: state.rapidCombo,
    status: state.status,
  };
}

/**
 * Undo the most recent arrow removal.
 */
export function undoMove(state) {
  if (state.status !== 'playing') {
    return { ok: false, reason: 'game_not_active', status: state.status };
  }
  if (state.undoStack.length === 0) {
    return { ok: false, reason: 'nothing_to_undo' };
  }

  const entry = state.undoStack.pop();
  const arrow = state.arrowById.get(entry.arrowId);
  if (!arrow) {
    return { ok: false, reason: 'arrow_missing' };
  }

  arrow.alive = true;
  const { cols, occupancy } = state;
  for (let i = 0; i < arrow.cells.length; i++) {
    const cell = arrow.cells[i];
    occupancy[cell.r * cols + cell.c] = arrow.id;
  }

  state.clearedCount--;
  state.remainingCount++;
  state.combo = entry.prevCombo;
  state.maxCombo = entry.prevMaxCombo;
  state.rapidCombo = entry.prevRapidCombo;
  state.lastEscapeAt = entry.prevLastEscapeAt;

  return {
    ok: true,
    arrowId: arrow.id,
    clearedCount: state.clearedCount,
    remainingCount: state.remainingCount,
  };
}

/**
 * Revive a failed game with extra hearts so the player can keep going.
 */
export function reviveGame(state, extraHearts = 1) {
  if (state.status !== 'lost') {
    return { ok: false, reason: 'not_lost', status: state.status };
  }
  const granted = Math.max(1, Math.min(state.maxHearts, extraHearts));
  state.hearts = granted;
  state.status = 'playing';
  state.reviveCount++;
  return {
    ok: true,
    hearts: state.hearts,
    reviveCount: state.reviveCount,
    status: state.status,
  };
}

/**
 * Advance accumulated play timer by deltaMs (only while actively playing).
 */
export function updateElapsedTime(state, deltaMs) {
  if (state.status !== 'playing' || deltaMs <= 0) return state.elapsedMs;
  state.elapsedMs += deltaMs;
  return state.elapsedMs;
}

/**
 * Return all currently escapable arrow IDs.
 */
export function getEscapableArrows(state) {
  const free = [];
  for (let i = 0; i < state.arrows.length; i++) {
    const arrow = state.arrows[i];
    if (!arrow.alive) continue;
    if (checkEscape(state, arrow.id).ok) {
      free.push(arrow.id);
    }
  }
  return free;
}

/**
 * Detailed hint calculation: chooses the escapable arrow that unlocks the most
 * currently blocked arrows (tie-breaking by total blockers reduced, then length).
 */
export function getHintDetail(state, { recordUsage = false } = {}) {
  const { rows, cols, occupancy, arrows } = state;
  const freeArrows = [];
  const blockedArrows = [];

  for (let i = 0; i < arrows.length; i++) {
    const arrow = arrows[i];
    if (!arrow.alive) continue;
    const res = checkEscape(state, arrow.id);
    if (res.ok) {
      freeArrows.push(arrow);
    } else {
      blockedArrows.push(arrow);
    }
  }

  if (freeArrows.length === 0) return null;

  // For each blocked arrow, find the distinct set of arrows blocking its ray.
  // Removing arrow A unlocks B immediately iff B's unique blocker set is {A},
  // and reduces B's blockers if A is in B's blocker set.
  const unlocksMap = new Map();
  const reducesMap = new Map();

  for (let i = 0; i < blockedArrows.length; i++) {
    const bArrow = blockedArrows[i];
    const head = getArrowHead(bArrow);
    const delta = DIRS[bArrow.dir];
    let r = head.r + delta.dr;
    let c = head.c + delta.dc;

    let firstBlocker = -1;
    let secondBlocker = -1;
    let selfBlocked = false;
    let seen = null;

    while (r >= 0 && r < rows && c >= 0 && c < cols) {
      const occ = occupancy[r * cols + c];
      if (occ !== -1) {
        if (occ === bArrow.id) {
          selfBlocked = true;
          break;
        }
        if (firstBlocker === -1) {
          firstBlocker = occ;
        } else if (occ !== firstBlocker) {
          if (secondBlocker === -1) {
            secondBlocker = occ;
            seen = new Set([firstBlocker, secondBlocker]);
          } else {
            seen.add(occ);
          }
        }
      }
      r += delta.dr;
      c += delta.dc;
    }

    if (selfBlocked || firstBlocker === -1) continue;

    if (secondBlocker === -1) {
      // Single blocker: removing firstBlocker immediately unlocks bArrow!
      unlocksMap.set(firstBlocker, (unlocksMap.get(firstBlocker) || 0) + 1);
      reducesMap.set(firstBlocker, (reducesMap.get(firstBlocker) || 0) + 1);
    } else {
      for (const blockerId of seen) {
        reducesMap.set(blockerId, (reducesMap.get(blockerId) || 0) + 1);
      }
    }
  }

  let bestArrow = freeArrows[0];
  let bestUnlocks = -1;
  let bestReduces = -1;
  let bestLen = -1;

  for (let i = 0; i < freeArrows.length; i++) {
    const candidate = freeArrows[i];
    const unlocks = unlocksMap.get(candidate.id) || 0;
    const reduces = reducesMap.get(candidate.id) || 0;
    const len = candidate.cells.length;

    if (
      unlocks > bestUnlocks ||
      (unlocks === bestUnlocks && reduces > bestReduces) ||
      (unlocks === bestUnlocks && reduces === bestReduces && len > bestLen)
    ) {
      bestArrow = candidate;
      bestUnlocks = unlocks;
      bestReduces = reduces;
      bestLen = len;
    }
  }

  if (recordUsage) {
    state.hintsUsed++;
  }

  return {
    arrowId: bestArrow.id,
    arrow: bestArrow,
    unlocksCount: bestUnlocks,
    reducesCount: bestReduces,
    freeCount: freeArrows.length,
  };
}

/**
 * Return the recommended escapable arrow ID (or null if none exist).
 * Prioritizes arrows whose removal unlocks the most other arrows.
 */
export function getHint(state, options = {}) {
  const detail = getHintDetail(state, options);
  return detail ? detail.arrowId : null;
}

/**
 * Return raycast guideline info for every alive arrow (used by UI guidelines mode).
 */
export function getAllGuidelines(state) {
  const list = [];
  for (let i = 0; i < state.arrows.length; i++) {
    const arrow = state.arrows[i];
    if (!arrow.alive) continue;
    const res = checkEscape(state, arrow.id);
    list.push({
      arrowId: arrow.id,
      head: res.head,
      dir: arrow.dir,
      clear: res.ok,
      rayCells: res.rayCells,
      blockerCell: res.blockerCell,
      blockerArrowId: res.blockerArrowId,
    });
  }
  return list;
}
