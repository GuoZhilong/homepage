import test from 'node:test';
import assert from 'node:assert/strict';

import {
  COLOR_PALETTE,
  DIRS,
  attemptEscape,
  checkEscape,
  computeDirection,
  createGameState,
  getAllGuidelines,
  getArrowAtCell,
  getEscapableArrows,
  getHint,
  getHintDetail,
  getRayCells,
  getStarRating,
  reviveGame,
  undoMove,
  updateElapsedTime,
} from '../src/engine.js';

import { createRng, generateLevel, solveBoard } from '../src/generator.js';

import {
  BUILTIN_LEVELS,
  createLevel,
  getDailyLevelConfig,
  getEndlessLevelConfig,
  getLevelConfig,
} from '../src/levels.js';

import {
  BEST_LEVEL_KEY,
  STORAGE_KEY,
  loadProgress,
  recordLevelClear,
  resetProgress,
  saveProgress,
  updateSettings,
} from '../src/storage.js';

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem(k) {
      return map.has(k) ? map.get(k) : null;
    },
    setItem(k, v) {
      map.set(k, String(v));
    },
    removeItem(k) {
      map.delete(k);
    },
  };
}

test('computeDirection and getRayCells basics', () => {
  assert.equal(computeDirection({ r: 2, c: 2 }, { r: 1, c: 2 }), 'up');
  assert.equal(computeDirection({ r: 2, c: 2 }, { r: 3, c: 2 }), 'down');
  assert.equal(computeDirection({ r: 2, c: 2 }, { r: 2, c: 1 }), 'left');
  assert.equal(computeDirection({ r: 2, c: 2 }, { r: 2, c: 3 }), 'right');
  assert.throws(() => computeDirection({ r: 0, c: 0 }, { r: 1, c: 1 }));

  const rayRight = getRayCells(4, 5, { r: 1, c: 2 }, 'right');
  assert.deepEqual(rayRight, [
    { r: 1, c: 3 },
    { r: 1, c: 4 },
  ]);
  const rayUpEdge = getRayCells(4, 5, { r: 0, c: 2 }, 'up');
  assert.deepEqual(rayUpEdge, []);
});

test('raycast escape detection, exact blocker info, and heart deduction', () => {
  // 5x5 board:
  // Arrow 0: (2,0)->(2,1) pointing right -> blocked by Arrow 1 at (2,3), hitDistance = 2
  // Arrow 1: (3,3)->(2,3) pointing up -> clear!
  const state = createGameState({
    rows: 5,
    cols: 5,
    arrows: [
      { id: 0, cells: [{ r: 2, c: 0 }, { r: 2, c: 1 }], dir: 'right', colorIndex: 0 },
      { id: 1, cells: [{ r: 3, c: 3 }, { r: 2, c: 3 }], dir: 'up', colorIndex: 1 },
    ],
  });

  // Lookup check
  assert.equal(getArrowAtCell(state, 2, 1)?.id, 0);
  assert.equal(getArrowAtCell(state, 0, 0), null);

  // Blocked arrow check (read-only)
  const check0 = checkEscape(state, 0);
  assert.equal(check0.ok, false);
  assert.equal(check0.reason, 'blocked');
  assert.equal(check0.blockerArrowId, 1);
  assert.deepEqual(check0.blockerCell, { r: 2, c: 3 });
  assert.equal(check0.hitDistance, 2);
  assert.deepEqual(check0.rayCells, [{ r: 2, c: 2 }]);

  // Attempting blocked arrow deducts 1 heart and increments mistakes
  const resBlocked = attemptEscape(state, 0, 1000);
  assert.equal(resBlocked.ok, false);
  assert.equal(resBlocked.hearts, 2);
  assert.equal(resBlocked.mistakes, 1);
  assert.equal(state.hearts, 2);
  assert.equal(state.status, 'playing');

  // Hint should recommend arrow 1 (the only free arrow, unlocking arrow 0)
  const hintDetail = getHintDetail(state);
  assert.equal(hintDetail.arrowId, 1);
  assert.equal(hintDetail.unlocksCount, 1);
  assert.equal(getHint(state), 1);

  // Escape arrow 1
  const res1 = attemptEscape(state, 1, 1500);
  assert.equal(res1.ok, true);
  assert.equal(res1.clearedCount, 1);
  assert.equal(res1.remainingCount, 1);
  assert.equal(res1.combo, 1);
  assert.equal(res1.rapidCombo, 1);
  assert.equal(getArrowAtCell(state, 2, 3), null);

  // Clicking already-cleared arrow 1 does NOT deduct a heart
  const resAgain = attemptEscape(state, 1, 1600);
  assert.equal(resAgain.ok, false);
  assert.equal(resAgain.reason, 'not_alive');
  assert.equal(state.hearts, 2);

  // Now arrow 0 is clear and escapes -> wins the game!
  const res0 = attemptEscape(state, 0, 2000);
  assert.equal(res0.ok, true);
  assert.equal(res0.combo, 2);
  assert.equal(res0.rapidCombo, 2);
  assert.equal(res0.status, 'won');
  assert.equal(res0.stars, 2); // 1 mistake -> 2 stars
});

test('self-collision detection (hook/G-shape pointing into own body)', () => {
  // G-shape arrow curling back toward its own tail:
  // (0,0) -> (0,1) -> (0,2) -> (1,2) -> (2,2) -> (2,1) -> (2,0) -> (1,0) pointing UP into (0,0)!
  const state = createGameState({
    rows: 4,
    cols: 4,
    arrows: [
      {
        id: 0,
        cells: [
          { r: 0, c: 0 },
          { r: 0, c: 1 },
          { r: 0, c: 2 },
          { r: 1, c: 2 },
          { r: 2, c: 2 },
          { r: 2, c: 1 },
          { r: 2, c: 0 },
          { r: 1, c: 0 },
        ],
        dir: 'up',
        colorIndex: 2,
      },
    ],
  });

  const check = checkEscape(state, 0);
  assert.equal(check.ok, false);
  assert.equal(check.reason, 'self_blocked');
  assert.equal(check.blockerArrowId, 0);
  assert.deepEqual(check.blockerCell, { r: 0, c: 0 });
  assert.equal(check.hitDistance, 1);

  // Solver must reject this board as unsolvable
  const solved = solveBoard(4, 4, state.arrows);
  assert.equal(solved.solvable, false);
  assert.deepEqual(solved.stuckArrowIds, [0]);
});

test('undo, fail after 3 mistakes, revive, and guidelines API', () => {
  const state = createGameState({
    rows: 4,
    cols: 4,
    arrows: [
      { id: 0, cells: [{ r: 1, c: 0 }, { r: 1, c: 1 }], dir: 'right', colorIndex: 0 },
      { id: 1, cells: [{ r: 2, c: 2 }, { r: 1, c: 2 }], dir: 'up', colorIndex: 1 },
    ],
  });

  const guides = getAllGuidelines(state);
  assert.equal(guides.length, 2);
  const g0 = guides.find((g) => g.arrowId === 0);
  const g1 = guides.find((g) => g.arrowId === 1);
  assert.equal(g0.clear, false);
  assert.deepEqual(g0.blockerCell, { r: 1, c: 2 });
  assert.equal(g1.clear, true);

  // Escape arrow 1 then undo
  assert.equal(attemptEscape(state, 1, 1000).ok, true);
  assert.equal(state.remainingCount, 1);
  const undoRes = undoMove(state);
  assert.equal(undoRes.ok, true);
  assert.equal(undoRes.arrowId, 1);
  assert.equal(state.remainingCount, 2);
  assert.equal(getArrowAtCell(state, 1, 2)?.id, 1);

  // Fail 3 times on arrow 0
  attemptEscape(state, 0, 1100);
  attemptEscape(state, 0, 1200);
  const third = attemptEscape(state, 0, 1300);
  assert.equal(third.hearts, 0);
  assert.equal(third.status, 'lost');

  // Cannot move while lost
  assert.equal(attemptEscape(state, 1, 1400).reason, 'game_not_active');

  // Revive and finish
  const rev = reviveGame(state, 2);
  assert.equal(rev.ok, true);
  assert.equal(rev.hearts, 2);
  assert.equal(state.status, 'playing');

  updateElapsedTime(state, 5000);
  assert.equal(state.elapsedMs, 5000);

  assert.equal(attemptEscape(state, 1, 2000).ok, true);
  assert.equal(attemptEscape(state, 0, 2500).status, 'won');
  assert.equal(getStarRating(state), 1); // revived -> 1 star
});

test('hint prioritizes arrow that unlocks the most blocked arrows', () => {
  // Arrow 0 (free): blocks Arrow 2 AND Arrow 3 (unlocks 2)
  // Arrow 1 (free): blocks nothing (unlocks 0)
  // Arrow 2: points right into Arrow 0
  // Arrow 3: points right into Arrow 0
  const state = createGameState({
    rows: 5,
    cols: 5,
    arrows: [
      { id: 0, cells: [{ r: 2, c: 3 }, { r: 1, c: 3 }, { r: 0, c: 3 }], dir: 'up', colorIndex: 0 },
      { id: 1, cells: [{ r: 4, c: 0 }, { r: 4, c: 1 }], dir: 'right', colorIndex: 1 },
      { id: 2, cells: [{ r: 1, c: 0 }, { r: 1, c: 1 }], dir: 'right', colorIndex: 2 },
      { id: 3, cells: [{ r: 2, c: 0 }, { r: 2, c: 1 }], dir: 'right', colorIndex: 3 },
    ],
  });

  const free = getEscapableArrows(state);
  assert.deepEqual(free.sort(), [0, 1]);

  const detail = getHintDetail(state, { recordUsage: true });
  assert.equal(detail.arrowId, 0);
  assert.equal(detail.unlocksCount, 2);
  assert.equal(state.hintsUsed, 1);
});

test('all 18 built-in levels are 100% solvable, monotonic, dense, winding, and fast', () => {
  assert.ok(BUILTIN_LEVELS.length >= 15, 'Must have at least 15 built-in levels');

  const summaryRows = [];
  let prevArea = 0;
  let prevArrows = 0;

  for (const cfg of BUILTIN_LEVELS) {
    const level = createLevel(cfg.levelId);
    const solved = solveBoard(level.rows, level.cols, level.arrows);

    assert.equal(
      solved.validationErrors.length,
      0,
      `Level ${cfg.levelId} validation errors: ${solved.validationErrors.join('; ')}`
    );
    assert.equal(
      solved.solvable,
      true,
      `Level ${cfg.levelId} is NOT solvable (stuck: ${solved.stuckArrowIds.length})`
    );
    assert.equal(solved.solutionOrder.length, level.arrows.length);

    // Strictly monotonic progression in grid area and arrow count across all 18 levels
    const area = level.rows * level.cols;
    assert.ok(
      area > prevArea,
      `Level ${cfg.levelId} area ${area} must strictly exceed previous ${prevArea}`
    );
    assert.ok(
      level.arrows.length > prevArrows,
      `Level ${cfg.levelId} arrowCount ${level.arrows.length} must strictly exceed previous ${prevArrows}`
    );
    prevArea = area;
    prevArrows = level.arrows.length;

    // Check density requirements: mid/high levels >= 95% fill
    if (cfg.levelId >= 3) {
      assert.ok(
        level.stats.fillRatio >= 0.95,
        `Level ${cfg.levelId} fillRatio ${level.stats.fillRatio.toFixed(3)} < 0.95`
      );
    } else {
      assert.ok(
        level.stats.fillRatio >= 0.85,
        `Level ${cfg.levelId} fillRatio ${level.stats.fillRatio.toFixed(3)} < 0.85`
      );
    }

    // Winding & length quality for L05..L18 (straightRatio <= 22%, avgLength >= 5.0, fast < 50ms)
    if (cfg.levelId >= 5) {
      assert.ok(
        level.stats.straightRatio <= 0.22,
        `Level ${cfg.levelId} straightRatio ${(level.stats.straightRatio * 100).toFixed(1)}% > 22%`
      );
      assert.ok(
        level.stats.avgLength >= 5.0,
        `Level ${cfg.levelId} avgLength ${level.stats.avgLength.toFixed(2)} < 5.0`
      );
      assert.ok(
        level.stats.generationMs < 50,
        `Level ${cfg.levelId} generation took ${level.stats.generationMs}ms (limit < 50ms)`
      );
    }

    // Check Level 5 specifically matches high-density reference target (115-125 arrows)
    if (cfg.levelId === 5) {
      assert.ok(
        level.arrows.length >= 115 && level.arrows.length <= 125,
        `Level 5 arrowCount ${level.arrows.length} outside [115, 125]`
      );
    }

    // Verify full interactive play-through via engine using getHint() never deadlocks!
    const state = createGameState(level);
    let steps = 0;
    while (state.status === 'playing') {
      const hintId = getHint(state);
      assert.notEqual(hintId, null, `Level ${cfg.levelId} hit null hint at step ${steps}`);
      const res = attemptEscape(state, hintId);
      assert.equal(res.ok, true, `Level ${cfg.levelId} hint ${hintId} failed escape`);
      steps++;
      assert.ok(steps <= level.arrows.length, 'Infinite loop guard');
    }
    assert.equal(state.status, 'won');
    assert.equal(state.mistakes, 0);

    // Check color adjacency quality (zero orthogonal same-color neighbors expected with 7 colors)
    const occ = new Int32Array(level.rows * level.cols).fill(-1);
    for (const a of level.arrows) {
      for (const cell of a.cells) {
        occ[cell.r * level.cols + cell.c] = a.id;
      }
    }
    let sameColorEdges = 0;
    const seenPairs = new Set();
    for (const a of level.arrows) {
      for (const { r, c } of a.cells) {
        for (const { dr, dc } of Object.values(DIRS)) {
          const nr = r + dr;
          const nc = c + dc;
          if (nr < 0 || nr >= level.rows || nc < 0 || nc >= level.cols) continue;
          const otherId = occ[nr * level.cols + nc];
          if (otherId !== -1 && otherId !== a.id) {
            const key = a.id < otherId ? `${a.id}:${otherId}` : `${otherId}:${a.id}`;
            if (!seenPairs.has(key)) {
              seenPairs.add(key);
              if (level.arrows[otherId].colorIndex === a.colorIndex) {
                sameColorEdges++;
              }
            }
          }
        }
      }
    }
    assert.equal(
      sameColorEdges,
      0,
      `Level ${cfg.levelId} has ${sameColorEdges} adjacent same-color arrow pairs`
    );

    // Verify determinism: regenerating with same config yields identical arrows
    const levelAgain = createLevel(cfg.levelId);
    assert.equal(levelAgain.arrows.length, level.arrows.length);
    assert.deepEqual(levelAgain.arrows[0].cells, level.arrows[0].cells);

    summaryRows.push(
      `L${String(cfg.levelId).padStart(2, '0')} (${level.rows}x${level.cols}): ` +
        `arrows=${String(level.arrows.length).padStart(3)} ` +
        `avgL=${level.stats.avgLength.toFixed(2)} ` +
        `fill=${(level.stats.fillRatio * 100).toFixed(1)}% ` +
        `str=${(level.stats.straightRatio * 100).toFixed(1)}% ` +
        `stub2=${String(level.stats.shortStubCount).padStart(2)} ` +
        `initFree=${String(level.stats.initialFreeCount).padStart(2)} ` +
        `depth=${String(level.stats.maxDepth).padStart(2)} ` +
        `time=${level.stats.generationMs.toFixed(1)}ms`
    );
  }

  console.log('\nBuilt-in 18 Levels Summary:\n' + summaryRows.join('\n') + '\n');
});

test('random seed stress test across 40 seeds and multiple board sizes', () => {
  const sizes = [
    { rows: 6, cols: 6 },
    { rows: 10, cols: 10 },
    { rows: 16, cols: 12 },
    { rows: 24, cols: 18 },
    { rows: 28, cols: 20 },
  ];

  let maxGenMs = 0;

  for (let i = 0; i < 40; i++) {
    const size = sizes[i % sizes.length];
    const level = generateLevel({
      rows: size.rows,
      cols: size.cols,
      seed: `stress-seed-${i * 7919 + 42}`,
      avgLen: 5.2,
      maxLen: 15,
    });
    const solved = solveBoard(level.rows, level.cols, level.arrows);
    assert.equal(solved.validationErrors.length, 0, `Stress seed ${i} had validation errors`);
    assert.equal(solved.solvable, true, `Stress seed ${i} was unsolvable`);
    assert.ok(level.stats.fillRatio >= 0.78, `Stress seed ${i} low fill ${level.stats.fillRatio}`);
    assert.ok(
      level.stats.generationMs < 150,
      `Stress seed ${i} (${size.rows}x${size.cols}) took ${level.stats.generationMs}ms`
    );
    if (level.stats.generationMs > maxGenMs) {
      maxGenMs = level.stats.generationMs;
    }
  }

  console.log(`Stress test (40 random boards): 100% solvable, maxGenMs=${maxGenMs.toFixed(1)}ms`);
});

test('daily challenge and endless mode configs generate valid levels', () => {
  const d1 = getDailyLevelConfig('2026-12-30');
  const d2 = getDailyLevelConfig('2026-12-30');
  assert.deepEqual(d1, d2);
  const dailyLevel = createLevel(d1);
  assert.equal(solveBoard(dailyLevel.rows, dailyLevel.cols, dailyLevel.arrows).solvable, true);

  for (const stage of [1, 5, 12]) {
    const eCfg = getEndlessLevelConfig(stage, `fixed-endless-${stage}`);
    const eLevel = createLevel(eCfg);
    assert.equal(solveBoard(eLevel.rows, eLevel.cols, eLevel.arrows).solvable, true);
    assert.ok(eLevel.stats.fillRatio >= 0.85);
  }

  assert.equal(getLevelConfig(999), null);
  assert.equal(COLOR_PALETTE.length, 7);
});

test('storage persistence, portal best-level sync, and corruption resilience', () => {
  const mem = createMemoryStorage();

  // Default state
  const init = loadProgress(mem);
  assert.equal(init.maxClearedLevel, 0);
  assert.equal(init.settings.theme, 'dark');
  assert.equal(init.settings.sound, true);
  assert.equal(init.settings.guidelines, false);

  // Record level 1 clear
  recordLevelClear(1, { timeMs: 42000, mistakes: 1, stars: 2 }, mem);
  assert.equal(mem.getItem(BEST_LEVEL_KEY), '1');

  // Re-clear level 1 with better time and 0 mistakes
  recordLevelClear(1, { timeMs: 31000, mistakes: 0, stars: 3 }, mem);
  // Clear level 5
  const after5 = recordLevelClear(5, { timeMs: 185000, mistakes: 0, stars: 3 }, mem);
  assert.equal(after5.maxClearedLevel, 5);
  assert.equal(mem.getItem(BEST_LEVEL_KEY), '5');
  assert.equal(after5.levelStats['1'].bestTime, 31000);
  assert.equal(after5.levelStats['1'].bestMistakes, 0);
  assert.equal(after5.levelStats['1'].bestStars, 3);

  // Daily clear should NOT overwrite numeric maxClearedLevel
  const afterDaily = recordLevelClear('daily-2026-12-30', { timeMs: 99000, mistakes: 0, stars: 3 }, mem);
  assert.equal(afterDaily.maxClearedLevel, 5);
  assert.equal(afterDaily.levelStats['daily-2026-12-30'].cleared, true);

  // Update settings
  const newSettings = updateSettings({ theme: 'light', guidelines: true }, mem);
  assert.equal(newSettings.theme, 'light');
  assert.equal(newSettings.guidelines, true);
  assert.equal(newSettings.sound, true);

  // Reset keeping settings
  resetProgress({ keepSettings: true }, mem);
  const afterReset = loadProgress(mem);
  assert.equal(afterReset.maxClearedLevel, 0);
  assert.equal(mem.getItem(BEST_LEVEL_KEY), null);
  assert.equal(afterReset.settings.theme, 'light');

  // Corrupted JSON resilience
  mem.setItem(STORAGE_KEY, '{not valid json!!!');
  const recovered = loadProgress(mem);
  assert.equal(recovered.maxClearedLevel, 0);
  assert.equal(recovered.settings.theme, 'dark');

  // Direct saveProgress syncs best level key
  saveProgress({ maxClearedLevel: 7, levelStats: {}, settings: { theme: 'dark' } }, mem);
  assert.equal(mem.getItem(BEST_LEVEL_KEY), '7');

  // Deterministic RNG sanity
  const r1 = createRng('hello');
  const r2 = createRng('hello');
  assert.equal(r1.next(), r2.next());
  assert.equal(r1.int(1, 100), r2.int(1, 100));
});
