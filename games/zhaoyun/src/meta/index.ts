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
  buyRelic,
  calculateRewards,
  canAffordAnyUnownedRelic,
  createDefaultProfile,
  INITIAL_GOLD,
  LEGACY_RECORDS_STORAGE_KEY,
  loadProfile,
  markTutorialSeen,
  META_STORAGE_KEY,
  saveProfile,
  setSelectedMap,
  settleMatch,
  toggleEquipRelic,
  type MapRecord,
  type MatchResultInput,
  type MatchSettlement,
  type PlayerProfile,
} from './profile';
