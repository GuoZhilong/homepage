/**
 * Arrows Puzzle Escape — Local Storage Persistence
 * Unified key: `arrows_escape_progress`
 * Portal summary key: `arrows_escape_best_level`
 */

export const STORAGE_KEY = 'arrows_escape_progress';
export const BEST_LEVEL_KEY = 'arrows_escape_best_level';

export function getDefaultProgress() {
  return {
    maxClearedLevel: 0,
    levelStats: {},
    settings: {
      theme: 'dark',
      sound: true,
      guidelines: false,
      haptics: true,
    },
  };
}

function resolveStorage(customStorage) {
  if (customStorage) return customStorage;
  try {
    if (typeof globalThis !== 'undefined' && globalThis.localStorage) {
      return globalThis.localStorage;
    }
  } catch {
    // Ignore SecurityError in restricted environments
  }
  return null;
}

function sanitizeProgress(raw) {
  const defaults = getDefaultProgress();
  if (!raw || typeof raw !== 'object') return defaults;

  const maxClearedLevel =
    Number.isInteger(raw.maxClearedLevel) && raw.maxClearedLevel >= 0
      ? raw.maxClearedLevel
      : 0;

  const levelStats = {};
  if (raw.levelStats && typeof raw.levelStats === 'object') {
    for (const [key, val] of Object.entries(raw.levelStats)) {
      if (!val || typeof val !== 'object') continue;
      levelStats[key] = {
        bestTime: typeof val.bestTime === 'number' && val.bestTime >= 0 ? val.bestTime : null,
        bestMistakes:
          typeof val.bestMistakes === 'number' && val.bestMistakes >= 0 ? val.bestMistakes : null,
        bestStars:
          typeof val.bestStars === 'number' && val.bestStars >= 1 && val.bestStars <= 3
            ? val.bestStars
            : null,
        cleared: Boolean(val.cleared),
      };
    }
  }

  const rawSettings = raw.settings && typeof raw.settings === 'object' ? raw.settings : {};
  const settings = {
    theme: rawSettings.theme === 'light' ? 'light' : 'dark',
    sound: rawSettings.sound !== undefined ? Boolean(rawSettings.sound) : defaults.settings.sound,
    guidelines:
      rawSettings.guidelines !== undefined
        ? Boolean(rawSettings.guidelines)
        : defaults.settings.guidelines,
    haptics:
      rawSettings.haptics !== undefined ? Boolean(rawSettings.haptics) : defaults.settings.haptics,
  };

  return { maxClearedLevel, levelStats, settings };
}

/**
 * Load progress from storage, gracefully handling missing or corrupted data.
 */
export function loadProgress(customStorage) {
  const storage = resolveStorage(customStorage);
  if (!storage) return getDefaultProgress();
  try {
    const text = storage.getItem(STORAGE_KEY);
    if (!text) return getDefaultProgress();
    return sanitizeProgress(JSON.parse(text));
  } catch {
    return getDefaultProgress();
  }
}

/**
 * Save progress to storage and sync `arrows_escape_best_level` for the home portal.
 */
export function saveProgress(progress, customStorage) {
  const clean = sanitizeProgress(progress);
  const storage = resolveStorage(customStorage);
  if (!storage) return clean;
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(clean));
    if (clean.maxClearedLevel > 0) {
      storage.setItem(BEST_LEVEL_KEY, String(clean.maxClearedLevel));
    } else {
      storage.removeItem(BEST_LEVEL_KEY);
    }
  } catch {
    // Ignore storage quota / private mode failures
  }
  return clean;
}

/**
 * Record completion of a level (campaign, daily, or endless).
 * Updates bestTime, bestMistakes, bestStars, and maxClearedLevel (for numeric campaign IDs).
 */
export function recordLevelClear(
  levelId,
  { timeMs = null, mistakes = 0, stars = 3 } = {},
  customStorage
) {
  const progress = loadProgress(customStorage);
  const key = String(levelId);
  const prev = progress.levelStats[key];

  const nextBestTime =
    typeof timeMs === 'number' && timeMs >= 0
      ? prev && typeof prev.bestTime === 'number'
        ? Math.min(prev.bestTime, timeMs)
        : timeMs
      : prev?.bestTime ?? null;

  const nextBestMistakes =
    typeof mistakes === 'number' && mistakes >= 0
      ? prev && typeof prev.bestMistakes === 'number'
        ? Math.min(prev.bestMistakes, mistakes)
        : mistakes
      : prev?.bestMistakes ?? null;

  const nextBestStars =
    typeof stars === 'number' && stars >= 1 && stars <= 3
      ? prev && typeof prev.bestStars === 'number'
        ? Math.max(prev.bestStars, stars)
        : stars
      : prev?.bestStars ?? null;

  progress.levelStats[key] = {
    bestTime: nextBestTime,
    bestMistakes: nextBestMistakes,
    bestStars: nextBestStars,
    cleared: true,
  };

  // Only numeric campaign levels update maxClearedLevel
  const numericId = typeof levelId === 'number' ? levelId : /^\d+$/.test(key) ? Number(key) : null;
  if (numericId !== null && numericId > progress.maxClearedLevel) {
    progress.maxClearedLevel = numericId;
  }

  return saveProgress(progress, customStorage);
}

/**
 * Update user settings (theme, sound, guidelines, haptics).
 */
export function updateSettings(partialSettings, customStorage) {
  const progress = loadProgress(customStorage);
  progress.settings = {
    ...progress.settings,
    ...partialSettings,
  };
  const saved = saveProgress(progress, customStorage);
  return saved.settings;
}

/**
 * Clear saved game progress (optionally preserving user settings).
 */
export function resetProgress({ keepSettings = true } = {}, customStorage) {
  const current = loadProgress(customStorage);
  const fresh = getDefaultProgress();
  if (keepSettings) {
    fresh.settings = { ...current.settings };
  }
  return saveProgress(fresh, customStorage);
}
