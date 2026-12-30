/**
 * Arrows Puzzle Escape — Built-in Campaign Levels, Daily Challenge & Endless Mode
 *
 * 18 handcrafted strictly monotonic levels:
 *  - L01..L04: smooth onboarding ramp (6x6 8 arrows -> 18x14 ~47 arrows)
 *  - L05: 30x20 (115 arrows, avgLen 5.22, straightRatio 6.1%) signature high-density showcase
 *  - L06..L18: strictly increasing grid area, difficulty tier, and arrow count up to 40x28 (216 arrows)
 * Plus deterministic Daily Challenge and infinite Endless Mode generators.
 */

import { generateLevel, hashSeed } from './generator.js';

export const BUILTIN_LEVELS = Object.freeze([
  Object.freeze({
    levelId: 1,
    name: '初识箭头',
    difficulty: '入门',
    rows: 6,
    cols: 6,
    minLen: 3,
    maxLen: 6,
    avgLen: 4.3,
    turnBias: 0.72,
    perimeterSnakes: 0,
    targetInitialFree: 3,
    maxHearts: 3,
    seed: 201001,
  }),
  Object.freeze({
    levelId: 2,
    name: '折线初探',
    difficulty: '入门',
    rows: 8,
    cols: 8,
    minLen: 3,
    maxLen: 8,
    avgLen: 4.5,
    turnBias: 0.76,
    perimeterSnakes: 0,
    targetInitialFree: 4,
    maxHearts: 3,
    seed: 202000,
  }),
  Object.freeze({
    levelId: 3,
    name: '层层解锁',
    difficulty: '简单',
    rows: 12,
    cols: 10,
    minLen: 3,
    maxLen: 10,
    avgLen: 4.8,
    turnBias: 0.78,
    perimeterSnakes: 1,
    targetInitialFree: 5,
    maxHearts: 3,
    seed: 203004,
  }),
  Object.freeze({
    levelId: 4,
    name: '曲径通幽',
    difficulty: '普通',
    rows: 18,
    cols: 14,
    minLen: 3,
    maxLen: 12,
    avgLen: 5.0,
    turnBias: 0.8,
    perimeterSnakes: 2,
    targetInitialFree: 7,
    maxHearts: 3,
    seed: 204047,
  }),
  Object.freeze({
    levelId: 5,
    name: '万箭齐发',
    difficulty: '经典',
    rows: 30,
    cols: 20,
    minLen: 3,
    maxLen: 13,
    avgLen: 5.1,
    turnBias: 0.82,
    perimeterSnakes: 2,
    targetInitialFree: 10,
    maxHearts: 3,
    seed: 205043,
  }),
  Object.freeze({
    levelId: 6,
    name: '丝路回环',
    difficulty: '进阶',
    rows: 30,
    cols: 21,
    minLen: 3,
    maxLen: 13,
    avgLen: 5.1,
    turnBias: 0.82,
    perimeterSnakes: 2,
    targetInitialFree: 10,
    maxHearts: 3,
    seed: 206049,
  }),
  Object.freeze({
    levelId: 7,
    name: '迷宫织锦',
    difficulty: '进阶',
    rows: 31,
    cols: 21,
    minLen: 3,
    maxLen: 14,
    avgLen: 5.1,
    turnBias: 0.82,
    perimeterSnakes: 2,
    targetInitialFree: 10,
    maxHearts: 3,
    seed: 207014,
  }),
  Object.freeze({
    levelId: 8,
    name: '千回百转',
    difficulty: '进阶',
    rows: 32,
    cols: 22,
    minLen: 3,
    maxLen: 14,
    avgLen: 5.2,
    turnBias: 0.82,
    perimeterSnakes: 2,
    targetInitialFree: 10,
    maxHearts: 3,
    seed: 208075,
  }),
  Object.freeze({
    levelId: 9,
    name: '九曲连环',
    difficulty: '困难',
    rows: 32,
    cols: 23,
    minLen: 3,
    maxLen: 14,
    avgLen: 5.2,
    turnBias: 0.84,
    perimeterSnakes: 3,
    targetInitialFree: 10,
    maxHearts: 3,
    seed: 209030,
  }),
  Object.freeze({
    levelId: 10,
    name: '暗流涌动',
    difficulty: '困难',
    rows: 33,
    cols: 23,
    minLen: 3,
    maxLen: 15,
    avgLen: 5.2,
    turnBias: 0.84,
    perimeterSnakes: 3,
    targetInitialFree: 10,
    maxHearts: 3,
    seed: 210059,
  }),
  Object.freeze({
    levelId: 11,
    name: '抽丝剥茧',
    difficulty: '困难',
    rows: 34,
    cols: 24,
    minLen: 3,
    maxLen: 15,
    avgLen: 5.3,
    turnBias: 0.84,
    perimeterSnakes: 3,
    targetInitialFree: 10,
    maxHearts: 3,
    seed: 211001,
  }),
  Object.freeze({
    levelId: 12,
    name: '盘龙卧虎',
    difficulty: '挑战',
    rows: 35,
    cols: 24,
    minLen: 3,
    maxLen: 15,
    avgLen: 5.3,
    turnBias: 0.84,
    perimeterSnakes: 3,
    targetInitialFree: 10,
    maxHearts: 3,
    seed: 212016,
  }),
  Object.freeze({
    levelId: 13,
    name: '天罗地网',
    difficulty: '挑战',
    rows: 36,
    cols: 25,
    minLen: 3,
    maxLen: 16,
    avgLen: 5.3,
    turnBias: 0.84,
    perimeterSnakes: 3,
    targetInitialFree: 11,
    maxHearts: 3,
    seed: 213078,
  }),
  Object.freeze({
    levelId: 14,
    name: '破阵之锋',
    difficulty: '挑战',
    rows: 36,
    cols: 26,
    minLen: 3,
    maxLen: 16,
    avgLen: 5.4,
    turnBias: 0.85,
    perimeterSnakes: 3,
    targetInitialFree: 11,
    maxHearts: 3,
    seed: 214029,
  }),
  Object.freeze({
    levelId: 15,
    name: '终极迷阵',
    difficulty: '大师',
    rows: 37,
    cols: 26,
    minLen: 3,
    maxLen: 16,
    avgLen: 5.3,
    turnBias: 0.85,
    perimeterSnakes: 3,
    targetInitialFree: 11,
    maxHearts: 3,
    seed: 215036,
  }),
  Object.freeze({
    levelId: 16,
    name: '大师试炼 I',
    difficulty: '大师',
    rows: 38,
    cols: 27,
    minLen: 3,
    maxLen: 17,
    avgLen: 5.4,
    turnBias: 0.85,
    perimeterSnakes: 3,
    targetInitialFree: 11,
    maxHearts: 3,
    seed: 216072,
  }),
  Object.freeze({
    levelId: 17,
    name: '大师试炼 II',
    difficulty: '大师',
    rows: 39,
    cols: 28,
    minLen: 3,
    maxLen: 17,
    avgLen: 5.4,
    turnBias: 0.86,
    perimeterSnakes: 4,
    targetInitialFree: 12,
    maxHearts: 3,
    seed: 217075,
  }),
  Object.freeze({
    levelId: 18,
    name: '万象归宗',
    difficulty: '宗师',
    rows: 40,
    cols: 28,
    minLen: 3,
    maxLen: 18,
    avgLen: 5.4,
    turnBias: 0.86,
    perimeterSnakes: 4,
    targetInitialFree: 12,
    maxHearts: 3,
    seed: 218060,
  }),
]);

/**
 * Get configuration for a built-in campaign level (1..BUILTIN_LEVELS.length).
 */
export function getLevelConfig(levelId) {
  const num = Number(levelId);
  if (!Number.isInteger(num) || num < 1 || num > BUILTIN_LEVELS.length) {
    return null;
  }
  return { ...BUILTIN_LEVELS[num - 1], mode: 'campaign' };
}

/**
 * Format a Date object or string as YYYY-MM-DD (local date).
 */
export function formatDateKey(date = new Date()) {
  if (typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return date;
  }
  const d = date instanceof Date ? date : new Date(date);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

/**
 * Get deterministic Daily Challenge level config for the given date.
 */
export function getDailyLevelConfig(date = new Date()) {
  const dateKey = formatDateKey(date);
  const h = hashSeed(`arrows-daily-${dateKey}`);
  const presets = [
    { rows: 24, cols: 18, avgLen: 5.2, maxLen: 14, perimeterSnakes: 2 },
    { rows: 26, cols: 18, avgLen: 5.2, maxLen: 15, perimeterSnakes: 2 },
    { rows: 28, cols: 20, avgLen: 5.3, maxLen: 15, perimeterSnakes: 2 },
    { rows: 30, cols: 20, avgLen: 5.2, maxLen: 15, perimeterSnakes: 3 },
  ];
  const preset = presets[h % presets.length];
  return {
    levelId: `daily-${dateKey}`,
    name: `每日挑战 ${dateKey}`,
    difficulty: '每日',
    mode: 'daily',
    dateKey,
    rows: preset.rows,
    cols: preset.cols,
    minLen: 3,
    maxLen: preset.maxLen,
    avgLen: preset.avgLen,
    turnBias: 0.82,
    perimeterSnakes: preset.perimeterSnakes,
    targetInitialFree: 9,
    maxHearts: 3,
    seed: `daily:${dateKey}`,
  };
}

/**
 * Get Endless Mode level config for `stage` (1, 2, 3, ...).
 */
export function getEndlessLevelConfig(stage = 1, customSeed = null) {
  const s = Math.max(1, Math.floor(Number(stage) || 1));
  // Smoothly scale board from 12x10 up to 38x26 as stage increases
  const progress = Math.min(1, (s - 1) / 14);
  const cols = Math.round(10 + progress * 16);
  const rows = Math.round(12 + progress * 26);
  const avgLen = 4.8 + progress * 0.8;
  const maxLen = Math.round(10 + progress * 8);

  return {
    levelId: `endless-${s}`,
    stage: s,
    name: `无尽模式 #${s}`,
    difficulty: s <= 3 ? '普通' : s <= 8 ? '进阶' : s <= 14 ? '困难' : '大师',
    mode: 'endless',
    rows,
    cols,
    minLen: 3,
    maxLen,
    avgLen,
    turnBias: 0.78 + progress * 0.08,
    perimeterSnakes: rows >= 16 ? (rows >= 28 ? 3 : 2) : 1,
    targetInitialFree: Math.max(5, Math.min(11, Math.round(4 + progress * 7))),
    maxHearts: 3,
    seed: customSeed !== null && customSeed !== undefined ? customSeed : `endless:${s}:${Date.now()}`,
  };
}

/**
 * Convenience helper: generate a complete level from either a built-in levelId or a config object.
 */
export function createLevel(levelIdOrConfig) {
  const config =
    typeof levelIdOrConfig === 'number' || typeof levelIdOrConfig === 'string'
      ? getLevelConfig(levelIdOrConfig)
      : levelIdOrConfig;
  if (!config) {
    throw new Error(`Unknown level: ${levelIdOrConfig}`);
  }
  return generateLevel(config);
}
