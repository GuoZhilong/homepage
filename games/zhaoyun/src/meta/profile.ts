import type { EquippedWeaponSpec } from '../core/types';
import { HERO_RECIPES } from '../core/units';
import { BOSS_CODEX } from './codex';
import { getRankForMerit, type RankDef } from './ranks';
import {
  getRelicById,
  hasRelic,
  MAX_EQUIPPED_RELICS,
  RELIC_CATALOG,
  type RelicId,
} from './relics';
import {
  getMaxUnlockedStage,
  getMetaUnlocks,
  getStageDef,
  getUnlockDisplayInfo,
  type MetaSystemId,
  type UnlockDisplayInfo,
} from './stages';
import {
  getWeaponById,
  getWeaponUpgradeCost,
  getWeaponUpgradeIronCost,
  MAX_WEAPON_LEVEL,
  migrateLegacyWeaponId,
  WEAPON_CATALOG,
  type WeaponDef,
  type WeaponId,
} from './weapons';

const VALID_HERO_NAMES = new Set<string>(HERO_RECIPES.map((r) => r.name));
const VALID_BOSS_NAMES = new Set<string>(BOSS_CODEX.map((b) => b.name));

export const META_STORAGE_KEY = 'zhaoyun_meta_v1';
export const LEGACY_RECORDS_STORAGE_KEY = 'zhaoyun_records_v1';
export const INITIAL_GOLD = 80;
export const INITIAL_IRON = 0;

export interface MapRecord {
  bestWave: number;
  wins: number;
  plays: number;
}

export interface PlayerProfile {
  version: 1;
  gold: number;
  iron: number;
  merit: number;
  totalWins: number;
  totalMatches: number;
  selectedMapId: string;
  highestClearedStage: number;
  selectedStage: number;
  seenUnlocks: string[];
  tutorialSeen: boolean;
  mapRecords: Record<string, MapRecord>;
  ownedRelics: string[];
  equippedRelics: string[];
  weaponInventory: Record<string, number>;
  equippedWeapons: Record<string, string>;
  discoveredHeroes: string[];
  discoveredBosses: string[];
}

export interface MatchResultInput {
  mapId: string;
  stage?: number;
  won: boolean;
  wave: number;
  kills: number;
  heroesFused: number;
  bossesSlain: number;
  fusedHeroNames?: readonly string[];
  encounteredBossNames?: readonly string[];
}

export interface MatchLootDrop {
  weaponId: WeaponId;
  weaponName: string;
  kind: 'new' | 'upgrade';
  newLevel: number;
}

export interface MatchSettlement {
  stage: number;
  goldEarned: number;
  ironEarned: number;
  firstClearIronBonus: number;
  isFirstClear: boolean;
  newlyUnlocked: UnlockDisplayInfo[];
  nextStage: number;
  meritEarned: number;
  relicGoldBonus?: number;
  lootDrop?: MatchLootDrop;
  newlyDiscoveredHeroes: string[];
  prevRank: RankDef;
  newRank: RankDef;
  rankUp: boolean;
  isNewBestWave: boolean;
  profile: PlayerProfile;
}

function resolveStorage(storage?: Storage): Storage | null {
  if (storage) return storage;
  try {
    if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis) {
      return globalThis.localStorage;
    }
  } catch {
    // 隐私模式或受限环境下忽略存储异常
  }
  return null;
}

function nonNegInt(value: unknown, fallback = 0): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return fallback;
  return Math.floor(value);
}

function sanitizeStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of value) {
    if (typeof item === 'string' && item.length > 0 && !seen.has(item)) {
      seen.add(item);
      out.push(item);
    }
  }
  return out;
}

function sanitizeNumberRecord(value: unknown): Record<string, number> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (k.length > 0) {
      const n = nonNegInt(v, -1);
      if (n >= 0) out[k] = n;
    }
  }
  return out;
}

function sanitizeWeaponInventory(value: unknown): Record<string, number> {
  const raw = sanitizeNumberRecord(value);
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(raw)) {
    const migrated = migrateLegacyWeaponId(k);
    out[migrated] = Math.max(out[migrated] ?? 0, v);
  }
  return out;
}

function sanitizeEquippedWeapons(
  value: unknown,
  inventory: Record<string, number>,
): Record<string, string> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const out: Record<string, string> = {};
  const usedWeapons = new Set<string>();
  for (const [heroName, rawWid] of Object.entries(value as Record<string, unknown>)) {
    if (!VALID_HERO_NAMES.has(heroName) || typeof rawWid !== 'string') continue;
    const wid = migrateLegacyWeaponId(rawWid);
    if (!getWeaponById(wid) || (inventory[wid] ?? 0) < 1) continue;
    if (usedWeapons.has(wid)) continue;
    usedWeapons.add(wid);
    out[heroName] = wid;
  }
  return out;
}

function sanitizeMapRecords(value: unknown): Record<string, MapRecord> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const out: Record<string, MapRecord> = {};
  for (const [mapId, rawRec] of Object.entries(value as Record<string, unknown>)) {
    if (!mapId || !rawRec || typeof rawRec !== 'object' || Array.isArray(rawRec)) continue;
    const rec = rawRec as { bestWave?: unknown; wins?: unknown; plays?: unknown };
    const bestWave = nonNegInt(rec.bestWave, 0);
    const wins = nonNegInt(rec.wins, 0);
    const plays = Math.max(wins, nonNegInt(rec.plays, bestWave > 0 ? Math.max(1, wins) : wins));
    out[mapId] = { bestWave, wins, plays };
  }
  return out;
}

export function createDefaultProfile(): PlayerProfile {
  return {
    version: 1,
    gold: INITIAL_GOLD,
    iron: INITIAL_IRON,
    merit: 0,
    totalWins: 0,
    totalMatches: 0,
    selectedMapId: 'hulaoguan',
    highestClearedStage: 0,
    selectedStage: 1,
    seenUnlocks: [],
    tutorialSeen: false,
    mapRecords: {},
    ownedRelics: [],
    equippedRelics: [],
    weaponInventory: {},
    equippedWeapons: {},
    discoveredHeroes: [],
    discoveredBosses: [],
  };
}

export function saveProfile(profile: PlayerProfile, storage?: Storage): void {
  const store = resolveStorage(storage);
  if (!store) return;
  try {
    store.setItem(META_STORAGE_KEY, JSON.stringify(profile));
  } catch {
    // 忽略配额或禁用 localStorage 错误
  }
}

export function loadProfile(storage?: Storage): PlayerProfile {
  const store = resolveStorage(storage);
  if (!store) return createDefaultProfile();

  try {
    const raw = store.getItem(META_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as unknown;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const p = parsed as Partial<PlayerProfile>;
        const mapRecords = sanitizeMapRecords(p.mapRecords);
        const totalWins = nonNegInt(p.totalWins, 0);
        const totalMatches = Math.max(totalWins, nonNegInt(p.totalMatches, 0));
        const ownedRelics = sanitizeStringArray(p.ownedRelics);
        const equippedRelics = sanitizeStringArray(p.equippedRelics)
          .filter((id) => ownedRelics.includes(id))
          .slice(0, MAX_EQUIPPED_RELICS);
        const weaponInventory = sanitizeWeaponInventory(p.weaponInventory);
        const equippedWeapons = sanitizeEquippedWeapons(p.equippedWeapons, weaponInventory);
        const discoveredHeroes = sanitizeStringArray(p.discoveredHeroes).filter((name) =>
          VALID_HERO_NAMES.has(name),
        );
        const discoveredBosses = sanitizeStringArray(p.discoveredBosses).filter((name) =>
          VALID_BOSS_NAMES.has(name),
        );
        const hasClearedField =
          typeof p.highestClearedStage === 'number' &&
          Number.isFinite(p.highestClearedStage) &&
          p.highestClearedStage >= 0;
        const highestClearedStage = hasClearedField
          ? Math.floor(p.highestClearedStage!)
          : totalWins > 0
            ? Math.min(5, totalWins)
            : 0;
        const maxUnlockedStage = highestClearedStage + 1;
        const hasSelectedStageField =
          typeof p.selectedStage === 'number' &&
          Number.isFinite(p.selectedStage) &&
          p.selectedStage >= 1;
        const selectedStage = hasSelectedStageField
          ? Math.min(maxUnlockedStage, Math.floor(p.selectedStage!))
          : maxUnlockedStage;
        const seenUnlocks = sanitizeStringArray(p.seenUnlocks);
        return {
          version: 1,
          gold: nonNegInt(p.gold, INITIAL_GOLD),
          iron: nonNegInt(p.iron, INITIAL_IRON),
          merit: nonNegInt(p.merit, 0),
          totalWins,
          totalMatches,
          selectedMapId:
            typeof p.selectedMapId === 'string' && p.selectedMapId.length > 0
              ? p.selectedMapId
              : 'hulaoguan',
          highestClearedStage,
          selectedStage,
          seenUnlocks,
          tutorialSeen: Boolean(p.tutorialSeen),
          mapRecords,
          ownedRelics,
          equippedRelics,
          weaponInventory,
          equippedWeapons,
          discoveredHeroes,
          discoveredBosses,
        };
      }
    }
  } catch {
    // 存档损坏时回退至默认或旧版迁移
  }

  // 一次性迁移旧版 zhaoyun_records_v1 地图记录
  const migrated = createDefaultProfile();
  try {
    const legacyRaw = store.getItem(LEGACY_RECORDS_STORAGE_KEY);
    if (legacyRaw) {
      const legacyParsed = JSON.parse(legacyRaw) as unknown;
      const mapRecords = sanitizeMapRecords(legacyParsed);
      if (Object.keys(mapRecords).length > 0) {
        let wins = 0;
        let plays = 0;
        for (const rec of Object.values(mapRecords)) {
          wins += rec.wins;
          plays += rec.plays;
        }
        migrated.mapRecords = mapRecords;
        migrated.totalWins = wins;
        migrated.totalMatches = Math.max(wins, plays);
        migrated.highestClearedStage = wins > 0 ? Math.min(5, wins) : 0;
        migrated.selectedStage = migrated.highestClearedStage + 1;
        migrated.selectedMapId = getStageDef(migrated.selectedStage).mapId;
        saveProfile(migrated, store);
      }
    }
  } catch {
    // 忽略损坏的旧版记录
  }

  return migrated;
}

export function setSelectedMap(
  profile: PlayerProfile,
  mapId: string,
  storage?: Storage,
): PlayerProfile {
  const nextId = typeof mapId === 'string' && mapId.length > 0 ? mapId : profile.selectedMapId;
  const next: PlayerProfile = {
    ...profile,
    selectedMapId: nextId,
  };
  saveProfile(next, storage);
  return next;
}

export function setSelectedStage(
  profile: PlayerProfile,
  stage: number,
  storage?: Storage,
): PlayerProfile {
  const maxUnlocked = getMaxUnlockedStage(profile);
  const clamped = Number.isFinite(stage)
    ? Math.max(1, Math.min(maxUnlocked, Math.floor(stage)))
    : profile.selectedStage;
  const stageDef = getStageDef(clamped);
  const next: PlayerProfile = {
    ...profile,
    selectedStage: clamped,
    selectedMapId: stageDef.mapId,
  };
  saveProfile(next, storage);
  return next;
}

export function markUnlockSeen(
  profile: PlayerProfile,
  sysId: MetaSystemId,
  storage?: Storage,
): PlayerProfile {
  if (profile.seenUnlocks.includes(sysId)) return profile;
  const next: PlayerProfile = {
    ...profile,
    seenUnlocks: [...profile.seenUnlocks, sysId],
  };
  saveProfile(next, storage);
  return next;
}

export function hasUnseenUnlock(profile: PlayerProfile, sysId: MetaSystemId): boolean {
  const unlocks = getMetaUnlocks(profile);
  return unlocks[sysId] && !profile.seenUnlocks.includes(sysId);
}

export function setTutorialSeen(
  profile: PlayerProfile,
  seen: boolean,
  storage?: Storage,
): PlayerProfile {
  if (profile.tutorialSeen === seen) return profile;
  const next: PlayerProfile = {
    ...profile,
    tutorialSeen: seen,
  };
  saveProfile(next, storage);
  return next;
}

export function markTutorialSeen(profile: PlayerProfile, storage?: Storage): PlayerProfile {
  return setTutorialSeen(profile, true, storage);
}

export function buyRelic(
  profile: PlayerProfile,
  relicId: RelicId,
  storage?: Storage,
): { ok: boolean; reason?: 'owned' | 'insufficient_gold' | 'invalid'; profile: PlayerProfile } {
  const relic = getRelicById(relicId);
  if (!relic) {
    return { ok: false, reason: 'invalid', profile };
  }
  if (profile.ownedRelics.includes(relicId)) {
    return { ok: false, reason: 'owned', profile };
  }
  if (profile.gold < relic.price) {
    return { ok: false, reason: 'insufficient_gold', profile };
  }

  const ownedRelics = [...profile.ownedRelics, relicId];
  const equippedRelics =
    profile.equippedRelics.length < MAX_EQUIPPED_RELICS &&
    !profile.equippedRelics.includes(relicId)
      ? [...profile.equippedRelics, relicId]
      : [...profile.equippedRelics];

  const next: PlayerProfile = {
    ...profile,
    gold: profile.gold - relic.price,
    ownedRelics,
    equippedRelics,
  };
  saveProfile(next, storage);
  return { ok: true, profile: next };
}

export function toggleEquipRelic(
  profile: PlayerProfile,
  relicId: RelicId,
  storage?: Storage,
): { ok: boolean; equipped: boolean; reason?: 'not_owned' | 'slots_full'; profile: PlayerProfile } {
  if (!profile.ownedRelics.includes(relicId)) {
    return { ok: false, equipped: false, reason: 'not_owned', profile };
  }

  if (profile.equippedRelics.includes(relicId)) {
    const next: PlayerProfile = {
      ...profile,
      equippedRelics: profile.equippedRelics.filter((id) => id !== relicId),
    };
    saveProfile(next, storage);
    return { ok: true, equipped: false, profile: next };
  }

  if (profile.equippedRelics.length >= MAX_EQUIPPED_RELICS) {
    return { ok: false, equipped: false, reason: 'slots_full', profile };
  }

  const next: PlayerProfile = {
    ...profile,
    equippedRelics: [...profile.equippedRelics, relicId],
  };
  saveProfile(next, storage);
  return { ok: true, equipped: true, profile: next };
}

export function canAffordAnyUnownedRelic(profile: PlayerProfile): boolean {
  return RELIC_CATALOG.some(
    (r) => !profile.ownedRelics.includes(r.id) && profile.gold >= r.price,
  );
}

function autoEquipPreferredHero(
  equippedWeapons: Record<string, string>,
  def: WeaponDef,
): Record<string, string> {
  const next = { ...equippedWeapons };
  for (const heroName of def.preferredHeroes) {
    if (!next[heroName]) {
      next[heroName] = def.id;
      break;
    }
  }
  return next;
}

export function forgeWeapon(
  profile: PlayerProfile,
  weaponId: WeaponId,
  storage?: Storage,
): {
  ok: boolean;
  reason?: 'owned' | 'insufficient_gold' | 'insufficient_iron' | 'invalid';
  profile: PlayerProfile;
} {
  const def = getWeaponById(weaponId);
  if (!def) return { ok: false, reason: 'invalid', profile };
  if ((profile.weaponInventory[weaponId] ?? 0) >= 1) {
    return { ok: false, reason: 'owned', profile };
  }
  if (profile.gold < def.forgeCost) {
    return { ok: false, reason: 'insufficient_gold', profile };
  }
  if (profile.iron < def.forgeIron) {
    return { ok: false, reason: 'insufficient_iron', profile };
  }

  const next: PlayerProfile = {
    ...profile,
    gold: profile.gold - def.forgeCost,
    iron: profile.iron - def.forgeIron,
    weaponInventory: {
      ...profile.weaponInventory,
      [weaponId]: 1,
    },
    equippedWeapons: autoEquipPreferredHero(profile.equippedWeapons, def),
  };
  saveProfile(next, storage);
  return { ok: true, profile: next };
}

export function upgradeWeapon(
  profile: PlayerProfile,
  weaponId: WeaponId,
  storage?: Storage,
): {
  ok: boolean;
  reason?: 'not_owned' | 'max_level' | 'insufficient_gold' | 'insufficient_iron' | 'invalid';
  newLevel?: number;
  profile: PlayerProfile;
} {
  const def = getWeaponById(weaponId);
  if (!def) return { ok: false, reason: 'invalid', profile };
  const curLv = profile.weaponInventory[weaponId] ?? 0;
  if (curLv < 1) return { ok: false, reason: 'not_owned', profile };
  const cost = getWeaponUpgradeCost(curLv);
  const ironCost = getWeaponUpgradeIronCost(curLv);
  if (cost === null || ironCost === null) return { ok: false, reason: 'max_level', profile };
  if (profile.gold < cost) return { ok: false, reason: 'insufficient_gold', profile };
  if (profile.iron < ironCost) return { ok: false, reason: 'insufficient_iron', profile };

  const newLevel = curLv + 1;
  const next: PlayerProfile = {
    ...profile,
    gold: profile.gold - cost,
    iron: profile.iron - ironCost,
    weaponInventory: {
      ...profile.weaponInventory,
      [weaponId]: newLevel,
    },
  };
  saveProfile(next, storage);
  return { ok: true, newLevel, profile: next };
}

export function equipWeaponToHero(
  profile: PlayerProfile,
  heroName: string,
  weaponId: WeaponId | null,
  storage?: Storage,
): { ok: boolean; reason?: 'not_owned' | 'invalid_hero'; profile: PlayerProfile } {
  if (!VALID_HERO_NAMES.has(heroName)) {
    return { ok: false, reason: 'invalid_hero', profile };
  }

  const nextEquipped = { ...profile.equippedWeapons };
  if (weaponId === null) {
    delete nextEquipped[heroName];
    const next: PlayerProfile = { ...profile, equippedWeapons: nextEquipped };
    saveProfile(next, storage);
    return { ok: true, profile: next };
  }

  if (!getWeaponById(weaponId) || (profile.weaponInventory[weaponId] ?? 0) < 1) {
    return { ok: false, reason: 'not_owned', profile };
  }

  // 一把神兵仅归属一名武将：若已佩于其他武将则自动解绑转移
  for (const [holder, wid] of Object.entries(nextEquipped)) {
    if (wid === weaponId) delete nextEquipped[holder];
  }
  nextEquipped[heroName] = weaponId;
  const next: PlayerProfile = { ...profile, equippedWeapons: nextEquipped };
  saveProfile(next, storage);
  return { ok: true, profile: next };
}

export function getWeaponHolder(profile: PlayerProfile, weaponId: WeaponId): string | null {
  for (const [heroName, wid] of Object.entries(profile.equippedWeapons)) {
    if (wid === weaponId) return heroName;
  }
  return null;
}

export function buildMatchHeroWeapons(profile: PlayerProfile): Record<string, EquippedWeaponSpec> {
  const out: Record<string, EquippedWeaponSpec> = {};
  for (const [heroName, weaponId] of Object.entries(profile.equippedWeapons)) {
    const level = profile.weaponInventory[weaponId] ?? 0;
    if (level >= 1 && getWeaponById(weaponId)) {
      out[heroName] = { weaponId, level: Math.min(MAX_WEAPON_LEVEL, level) };
    }
  }
  return out;
}

export function canForgeOrUpgradeAnyWeapon(profile: PlayerProfile): boolean {
  return WEAPON_CATALOG.some((def) => {
    const lv = profile.weaponInventory[def.id] ?? 0;
    if (lv < 1) return profile.gold >= def.forgeCost && profile.iron >= def.forgeIron;
    const cost = getWeaponUpgradeCost(lv);
    const ironCost = getWeaponUpgradeIronCost(lv);
    return (
      cost !== null &&
      ironCost !== null &&
      profile.gold >= cost &&
      profile.iron >= ironCost
    );
  });
}

function mergeCodexLists(
  existing: readonly string[],
  incoming: readonly string[] | undefined,
  allowed: Set<string>,
): { merged: string[]; added: string[] } {
  const seen = new Set(existing);
  const merged = [...existing];
  const added: string[] = [];
  if (incoming) {
    for (const item of incoming) {
      if (allowed.has(item) && !seen.has(item)) {
        seen.add(item);
        merged.push(item);
        added.push(item);
      }
    }
  }
  return { merged, added };
}

export function recordCodexDiscoveries(
  profile: PlayerProfile,
  discovered: { heroes?: readonly string[]; bosses?: readonly string[] },
  storage?: Storage,
): { profile: PlayerProfile; newHeroes: string[]; newBosses: string[] } {
  const heroesRes = mergeCodexLists(profile.discoveredHeroes, discovered.heroes, VALID_HERO_NAMES);
  const bossesRes = mergeCodexLists(profile.discoveredBosses, discovered.bosses, VALID_BOSS_NAMES);
  if (heroesRes.added.length === 0 && bossesRes.added.length === 0) {
    return { profile, newHeroes: [], newBosses: [] };
  }
  const next: PlayerProfile = {
    ...profile,
    discoveredHeroes: heroesRes.merged,
    discoveredBosses: bossesRes.merged,
  };
  saveProfile(next, storage);
  return { profile: next, newHeroes: heroesRes.added, newBosses: bossesRes.added };
}

export function getCodexProgress(profile: PlayerProfile): {
  heroesDiscovered: number;
  heroesTotal: number;
  bossesDiscovered: number;
  bossesTotal: number;
} {
  return {
    heroesDiscovered: profile.discoveredHeroes.filter((h) => VALID_HERO_NAMES.has(h)).length,
    heroesTotal: HERO_RECIPES.length,
    bossesDiscovered: profile.discoveredBosses.filter((b) => VALID_BOSS_NAMES.has(b)).length,
    bossesTotal: BOSS_CODEX.length,
  };
}

function rollBossVictoryLootDrop(
  inventory: Record<string, number>,
  equippedWeapons: Record<string, string>,
  rng: () => number,
): {
  lootDrop?: MatchLootDrop;
  weaponInventory: Record<string, number>;
  equippedWeapons: Record<string, string>;
} {
  const unownedByRarity: Record<WeaponDef['rarity'], WeaponDef[]> = {
    common: [],
    rare: [],
    epic: [],
  };
  for (const def of WEAPON_CATALOG) {
    if ((inventory[def.id] ?? 0) < 1) {
      unownedByRarity[def.rarity].push(def);
    }
  }

  // 优先掉落未收录的精铁 / 名器，其次神兵
  const pool =
    unownedByRarity.common.length > 0
      ? unownedByRarity.common
      : unownedByRarity.rare.length > 0
        ? unownedByRarity.rare
        : unownedByRarity.epic;

  if (pool.length > 0) {
    const idx = Math.floor(Math.max(0, Math.min(0.999999, rng())) * pool.length);
    const picked = pool[idx];
    return {
      lootDrop: {
        weaponId: picked.id,
        weaponName: picked.name,
        kind: 'new',
        newLevel: 1,
      },
      weaponInventory: { ...inventory, [picked.id]: 1 },
      equippedWeapons: autoEquipPreferredHero(equippedWeapons, picked),
    };
  }

  const upgradable = WEAPON_CATALOG.filter(
    (def) => (inventory[def.id] ?? 0) >= 1 && (inventory[def.id] ?? 0) < MAX_WEAPON_LEVEL,
  );
  if (upgradable.length > 0) {
    const idx = Math.floor(Math.max(0, Math.min(0.999999, rng())) * upgradable.length);
    const picked = upgradable[idx];
    const newLevel = (inventory[picked.id] ?? 1) + 1;
    return {
      lootDrop: {
        weaponId: picked.id,
        weaponName: picked.name,
        kind: 'upgrade',
        newLevel,
      },
      weaponInventory: { ...inventory, [picked.id]: newLevel },
      equippedWeapons,
    };
  }

  return { weaponInventory: inventory, equippedWeapons };
}

export function calculateRewards(
  input: MatchResultInput,
  equippedRelics?: readonly string[],
): {
  goldEarned: number;
  meritEarned: number;
  relicGoldBonus: number;
} {
  const wave = Math.max(0, Math.floor(input.wave));
  const kills = Math.max(0, Math.floor(input.kills));
  const heroesFused = Math.max(0, Math.floor(input.heroesFused));
  const bossesSlain = Math.max(0, Math.floor(input.bossesSlain));

  const winGoldBonus =
    input.stage !== undefined
      ? input.won
        ? getStageDef(input.stage).baseGoldDrop
        : Math.floor((Math.max(1, Math.floor(input.stage)) - 1) * 5)
      : input.won
        ? 80
        : 0;

  const baseGold = Math.round(
    15 +
      wave * 9 +
      Math.min(60, Math.floor(kills * 0.45)) +
      heroesFused * 8 +
      bossesSlain * 22 +
      winGoldBonus,
  );

  const meritEarned = Math.round(
    10 +
      wave * 6 +
      Math.min(40, Math.floor(kills * 0.3)) +
      heroesFused * 6 +
      bossesSlain * 18 +
      (input.won ? 60 : 0),
  );

  const hasMojin = Boolean(equippedRelics && hasRelic(equippedRelics, 'mojin_captain'));
  const goldEarned = hasMojin ? Math.round(baseGold * 1.25) : baseGold;
  const relicGoldBonus = goldEarned - baseGold;

  return { goldEarned, meritEarned, relicGoldBonus };
}

export function settleMatch(
  profile: PlayerProfile,
  input: MatchResultInput,
  storage?: Storage,
  rng: () => number = Math.random,
): MatchSettlement {
  const prevRank = getRankForMerit(profile.merit);
  const { goldEarned, meritEarned, relicGoldBonus } = calculateRewards(
    input,
    profile.equippedRelics,
  );
  const wave = Math.max(0, Math.floor(input.wave));

  const stageNum =
    input.stage !== undefined && Number.isFinite(input.stage)
      ? Math.max(1, Math.floor(input.stage))
      : Math.max(1, profile.selectedStage);
  const stageDef = getStageDef(stageNum);
  const isFirstClear = input.won && stageNum > profile.highestClearedStage;
  const firstClearIronBonus = isFirstClear ? stageDef.firstClearIronBonus : 0;
  const ironEarned = input.won
    ? stageDef.baseIronDrop + firstClearIronBonus
    : stageDef.defeatIronDrop;
  const newlyUnlocked: UnlockDisplayInfo[] = isFirstClear
    ? stageDef.firstClearUnlocks.map(getUnlockDisplayInfo)
    : [];
  const nextHighestCleared = isFirstClear
    ? Math.max(profile.highestClearedStage, stageNum)
    : profile.highestClearedStage;
  const nextStage = input.won ? stageNum + 1 : stageNum;
  const nextSelectedStage = isFirstClear
    ? stageNum + 1
    : Math.min(nextHighestCleared + 1, Math.max(1, profile.selectedStage));
  const nextSelectedMapId =
    isFirstClear && input.stage !== undefined
      ? getStageDef(nextSelectedStage).mapId
      : profile.selectedMapId;

  const prevRec = profile.mapRecords[input.mapId] ?? { bestWave: 0, wins: 0, plays: 0 };
  const isNewBestWave = wave > 0 && wave > prevRec.bestWave;
  const nextRec: MapRecord = {
    bestWave: Math.max(prevRec.bestWave, wave),
    wins: prevRec.wins + (input.won ? 1 : 0),
    plays: prevRec.plays + 1,
  };

  let nextInventory = profile.weaponInventory;
  let nextEquippedWeapons = profile.equippedWeapons;
  let lootDrop: MatchLootDrop | undefined;
  const allowWeaponDrop = input.stage === undefined ? true : stageDef.canDropWeapon;
  if (allowWeaponDrop && (input.won || input.bossesSlain >= 1)) {
    const loot = rollBossVictoryLootDrop(nextInventory, nextEquippedWeapons, rng);
    nextInventory = loot.weaponInventory;
    nextEquippedWeapons = loot.equippedWeapons;
    lootDrop = loot.lootDrop;
  }

  const heroesRes = mergeCodexLists(
    profile.discoveredHeroes,
    input.fusedHeroNames,
    VALID_HERO_NAMES,
  );
  const bossesRes = mergeCodexLists(
    profile.discoveredBosses,
    input.encounteredBossNames,
    VALID_BOSS_NAMES,
  );

  const nextProfile: PlayerProfile = {
    ...profile,
    gold: profile.gold + goldEarned,
    iron: profile.iron + ironEarned,
    merit: profile.merit + meritEarned,
    totalWins: profile.totalWins + (input.won ? 1 : 0),
    totalMatches: profile.totalMatches + 1,
    selectedMapId: nextSelectedMapId,
    highestClearedStage: nextHighestCleared,
    selectedStage: nextSelectedStage,
    mapRecords: {
      ...profile.mapRecords,
      [input.mapId]: nextRec,
    },
    weaponInventory: nextInventory,
    equippedWeapons: nextEquippedWeapons,
    discoveredHeroes: heroesRes.merged,
    discoveredBosses: bossesRes.merged,
  };

  const newRank = getRankForMerit(nextProfile.merit);
  const rankUp = newRank.level > prevRank.level;
  saveProfile(nextProfile, storage);

  return {
    stage: stageNum,
    goldEarned,
    ironEarned,
    firstClearIronBonus,
    isFirstClear,
    newlyUnlocked,
    nextStage,
    meritEarned,
    relicGoldBonus,
    ...(lootDrop ? { lootDrop } : {}),
    newlyDiscoveredHeroes: heroesRes.added,
    prevRank,
    newRank,
    rankUp,
    isNewBestWave,
    profile: nextProfile,
  };
}
