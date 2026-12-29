import { getRankForMerit, type RankDef } from './ranks';
import {
  getRelicById,
  hasRelic,
  MAX_EQUIPPED_RELICS,
  RELIC_CATALOG,
  type RelicId,
} from './relics';

export const META_STORAGE_KEY = 'zhaoyun_meta_v1';
export const LEGACY_RECORDS_STORAGE_KEY = 'zhaoyun_records_v1';
export const INITIAL_GOLD = 80;

export interface MapRecord {
  bestWave: number;
  wins: number;
  plays: number;
}

export interface PlayerProfile {
  version: 1;
  gold: number;
  merit: number;
  totalWins: number;
  totalMatches: number;
  selectedMapId: string;
  tutorialSeen: boolean;
  mapRecords: Record<string, MapRecord>;
  ownedRelics: string[];
  equippedRelics: string[];
  weaponInventory: Record<string, number>;
}

export interface MatchResultInput {
  mapId: string;
  won: boolean;
  wave: number;
  kills: number;
  heroesFused: number;
  bossesSlain: number;
}

export interface MatchSettlement {
  goldEarned: number;
  meritEarned: number;
  relicGoldBonus?: number;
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
    merit: 0,
    totalWins: 0,
    totalMatches: 0,
    selectedMapId: 'hulaoguan',
    tutorialSeen: false,
    mapRecords: {},
    ownedRelics: [],
    equippedRelics: [],
    weaponInventory: {},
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
        return {
          version: 1,
          gold: nonNegInt(p.gold, INITIAL_GOLD),
          merit: nonNegInt(p.merit, 0),
          totalWins,
          totalMatches,
          selectedMapId:
            typeof p.selectedMapId === 'string' && p.selectedMapId.length > 0
              ? p.selectedMapId
              : 'hulaoguan',
          tutorialSeen: Boolean(p.tutorialSeen),
          mapRecords,
          ownedRelics,
          equippedRelics,
          weaponInventory: sanitizeNumberRecord(p.weaponInventory),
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

export function markTutorialSeen(profile: PlayerProfile, storage?: Storage): PlayerProfile {
  if (profile.tutorialSeen) return profile;
  const next: PlayerProfile = {
    ...profile,
    tutorialSeen: true,
  };
  saveProfile(next, storage);
  return next;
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

  const baseGold = Math.round(
    15 +
      wave * 9 +
      Math.min(60, Math.floor(kills * 0.45)) +
      heroesFused * 8 +
      bossesSlain * 22 +
      (input.won ? 80 : 0),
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
): MatchSettlement {
  const prevRank = getRankForMerit(profile.merit);
  const { goldEarned, meritEarned, relicGoldBonus } = calculateRewards(
    input,
    profile.equippedRelics,
  );
  const wave = Math.max(0, Math.floor(input.wave));

  const prevRec = profile.mapRecords[input.mapId] ?? { bestWave: 0, wins: 0, plays: 0 };
  const isNewBestWave = wave > 0 && wave > prevRec.bestWave;
  const nextRec: MapRecord = {
    bestWave: Math.max(prevRec.bestWave, wave),
    wins: prevRec.wins + (input.won ? 1 : 0),
    plays: prevRec.plays + 1,
  };

  const nextProfile: PlayerProfile = {
    ...profile,
    gold: profile.gold + goldEarned,
    merit: profile.merit + meritEarned,
    totalWins: profile.totalWins + (input.won ? 1 : 0),
    totalMatches: profile.totalMatches + 1,
    mapRecords: {
      ...profile.mapRecords,
      [input.mapId]: nextRec,
    },
  };

  const newRank = getRankForMerit(nextProfile.merit);
  const rankUp = newRank.level > prevRank.level;
  saveProfile(nextProfile, storage);

  return {
    goldEarned,
    meritEarned,
    relicGoldBonus,
    prevRank,
    newRank,
    rankUp,
    isNewBestWave,
    profile: nextProfile,
  };
}
