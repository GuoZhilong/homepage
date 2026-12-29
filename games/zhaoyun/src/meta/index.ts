export type { EquippedWeaponSpec } from '../core/types';

export {
  getNextRank,
  getRankForMerit,
  getRankProgress,
  RANKS,
  type RankDef,
  type RankProgress,
} from './ranks';

export {
  getRelicById,
  hasRelic,
  MAX_EQUIPPED_RELICS,
  RELIC_CATALOG,
  type RelicDef,
  type RelicId,
} from './relics';

export {
  getWeaponAtk,
  getWeaponById,
  getWeaponUpgradeCost,
  isWeaponPreferredFor,
  MAX_WEAPON_LEVEL,
  WEAPON_CATALOG,
  WEAPON_UPGRADE_COSTS,
  type WeaponDef,
  type WeaponId,
} from './weapons';

export {
  BOSS_CODEX,
  SOLDIER_CODEX,
  TACTICAL_CODEX,
  type BossCodexEntry,
  type SoldierCodexEntry,
  type TacticalCodexEntry,
} from './codex';

export {
  advanceCoachProgress,
  COACH_STEPS,
  createCoachProgress,
  extractCoachSnapshot,
  type CoachProgress,
  type CoachSnapshot,
  type CoachStepDef,
  type CoachStepId,
} from './coach';

export {
  buildMatchHeroWeapons,
  buyRelic,
  calculateRewards,
  canAffordAnyUnownedRelic,
  canForgeOrUpgradeAnyWeapon,
  createDefaultProfile,
  equipWeaponToHero,
  forgeWeapon,
  getCodexProgress,
  getWeaponHolder,
  INITIAL_GOLD,
  LEGACY_RECORDS_STORAGE_KEY,
  loadProfile,
  markTutorialSeen,
  META_STORAGE_KEY,
  recordCodexDiscoveries,
  saveProfile,
  setSelectedMap,
  settleMatch,
  setTutorialSeen,
  toggleEquipRelic,
  upgradeWeapon,
  type MapRecord,
  type MatchLootDrop,
  type MatchResultInput,
  type MatchSettlement,
  type PlayerProfile,
} from './profile';
