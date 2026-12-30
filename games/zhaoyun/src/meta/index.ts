export type { EquippedWeaponSpec, MatchFeatureFlags, StageMatchConfig } from '../core/types';

export {
  CAMPAIGN_STAGES,
  getMaxUnlockedStage,
  getMetaUnlocks,
  getStageDef,
  getUnlockDisplayInfo,
  isStageMechanicNew,
  stageToMatchConfig,
  type MetaSystemId,
  type MetaUnlocks,
  type StageDef,
  type UnlockDisplayInfo,
  type UnlockFeatureId,
} from './stages';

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
  getWeaponUpgradeIronCost,
  isWeaponPreferredFor,
  MAX_WEAPON_LEVEL,
  WEAPON_CATALOG,
  WEAPON_UPGRADE_COSTS,
  WEAPON_UPGRADE_IRON_COSTS,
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
  hasUnseenUnlock,
  INITIAL_GOLD,
  INITIAL_IRON,
  LEGACY_RECORDS_STORAGE_KEY,
  loadProfile,
  markTutorialSeen,
  markUnlockSeen,
  META_STORAGE_KEY,
  recordCodexDiscoveries,
  sanitizeProfileData,
  saveProfile,
  setSelectedMap,
  setSelectedStage,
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

export {
  areProfilesEqual,
  AUTH_STORAGE_KEY,
  clearAuthSession,
  CloudAccountManager,
  formatSyncTime,
  isFreshGuestProfile,
  loadAuthSession,
  mergeProfiles,
  saveAuthSession,
  type AuthActionResult,
  type AuthSession,
  type CloudAccountOptions,
  type CloudAccountSnapshot,
  type PullResult,
  type PushResult,
  type SyncStartupResult,
  type SyncStatus,
} from './cloud';
