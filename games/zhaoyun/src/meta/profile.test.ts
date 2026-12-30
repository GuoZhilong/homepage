import { describe, expect, it } from 'vitest';
import { createGameState, moveItem, reconcileHeroFusions, recruit } from '../core/engine';
import { MAP_HULAOGUAN } from '../core/maps';
import {
  advanceCoachProgress,
  BOSS_CODEX,
  buildMatchHeroWeapons,
  buyRelic,
  calculateRewards,
  CAMPAIGN_STAGES,
  canAffordAnyUnownedRelic,
  canForgeOrUpgradeAnyWeapon,
  COACH_STEPS,
  createCoachProgress,
  createDefaultProfile,
  equipWeaponToHero,
  extractCoachSnapshot,
  forgeWeapon,
  getCodexProgress,
  getMaxUnlockedStage,
  getMetaUnlocks,
  getNextRank,
  getRankForMerit,
  getRankProgress,
  getRelicById,
  getStageDef,
  getUnlockDisplayInfo,
  getWeaponAtk,
  getWeaponById,
  getWeaponHolder,
  getWeaponUpgradeCost,
  getWeaponUpgradeIronCost,
  hasRelic,
  hasUnseenUnlock,
  INITIAL_GOLD,
  INITIAL_IRON,
  isStageMechanicNew,
  isWeaponPreferredFor,
  LEGACY_RECORDS_STORAGE_KEY,
  loadProfile,
  markTutorialSeen,
  markUnlockSeen,
  MAX_EQUIPPED_RELICS,
  MAX_WEAPON_LEVEL,
  META_STORAGE_KEY,
  RANKS,
  recordCodexDiscoveries,
  RELIC_CATALOG,
  saveProfile,
  setSelectedMap,
  setSelectedStage,
  settleMatch,
  setTutorialSeen,
  SOLDIER_CODEX,
  stageToMatchConfig,
  TACTICAL_CODEX,
  toggleEquipRelic,
  upgradeWeapon,
  WEAPON_CATALOG,
  WEAPON_UPGRADE_COSTS,
  WEAPON_UPGRADE_IRON_COSTS,
} from './index';

function createMemoryStorage(initial: Record<string, string> = {}): Storage {
  const map = new Map<string, string>(Object.entries(initial));
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.has(key) ? map.get(key)! : null;
    },
    key(index: number) {
      return Array.from(map.keys())[index] ?? null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
    setItem(key: string, value: string) {
      map.set(key, String(value));
    },
  };
}

describe('Three Kingdoms rank progression (src/meta/ranks.ts)', () => {
  it('defines 10 ordered classic ranks and resolves boundaries accurately', () => {
    expect(RANKS.length).toBe(10);
    expect(RANKS[0].title).toBe('新兵');
    expect(RANKS[0].minMerit).toBe(0);
    expect(RANKS[9].title).toBe('武圣');
    expect(RANKS[9].minMerit).toBe(2600);

    expect(getRankForMerit(-10).title).toBe('新兵');
    expect(getRankForMerit(0).title).toBe('新兵');
    expect(getRankForMerit(59).title).toBe('新兵');
    expect(getRankForMerit(60).title).toBe('伍长');
    expect(getRankForMerit(150).title).toBe('什长');
    expect(getRankForMerit(2599).title).toBe('大将军');
    expect(getRankForMerit(2600).title).toBe('武圣');
    expect(getRankForMerit(99999).title).toBe('武圣');

    expect(getNextRank(0)?.title).toBe('伍长');
    expect(getNextRank(60)?.title).toBe('什长');
    expect(getNextRank(2600)).toBeNull();
  });

  it('computes rank progress ratio and merit needed cleanly including max rank', () => {
    const p0 = getRankProgress(30);
    expect(p0.current.title).toBe('新兵');
    expect(p0.next?.title).toBe('伍长');
    expect(p0.meritInTier).toBe(30);
    expect(p0.meritNeeded).toBe(60);
    expect(p0.ratio).toBeCloseTo(0.5, 5);

    const pMax = getRankProgress(3000);
    expect(pMax.current.title).toBe('武圣');
    expect(pMax.next).toBeNull();
    expect(pMax.ratio).toBe(1);
    expect(pMax.meritInTier).toBe(0);
    expect(pMax.meritNeeded).toBe(0);
  });
});

describe('PlayerProfile persistence, legacy migration & match settlement (src/meta/profile.ts)', () => {
  it('creates clean default profile and recovers gracefully from corrupt JSON', () => {
    const def = createDefaultProfile();
    expect(def).toEqual({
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
    });
    expect(INITIAL_GOLD).toBe(80);
    expect(INITIAL_IRON).toBe(0);

    const corruptStorage = createMemoryStorage({
      [META_STORAGE_KEY]: '{not-valid-json',
    });
    expect(loadProfile(corruptStorage)).toEqual(def);

    const emptyStorage = createMemoryStorage();
    expect(loadProfile(emptyStorage)).toEqual(def);
  });

  it('migrates legacy zhaoyun_records_v1 once on first load', () => {
    const store = createMemoryStorage({
      [LEGACY_RECORDS_STORAGE_KEY]: JSON.stringify({
        hulaoguan: { bestWave: 9, wins: 2 },
        chibi: { bestWave: 4, wins: 0 },
      }),
    });

    const loaded = loadProfile(store);
    expect(loaded.mapRecords.hulaoguan).toEqual({ bestWave: 9, wins: 2, plays: 2 });
    expect(loaded.mapRecords.chibi).toEqual({ bestWave: 4, wins: 0, plays: 1 });
    expect(loaded.totalWins).toBe(2);
    expect(loaded.totalMatches).toBe(3);
    // 已写入新版存档键
    expect(store.getItem(META_STORAGE_KEY)).not.toBeNull();
  });

  it('persists selectedMapId and tutorialSeen across reloads', () => {
    const store = createMemoryStorage();
    let profile = loadProfile(store);
    profile = setSelectedMap(profile, 'changbanpo', store);
    profile = markTutorialSeen(profile, store);

    const reloaded = loadProfile(store);
    expect(reloaded.selectedMapId).toBe('changbanpo');
    expect(reloaded.tutorialSeen).toBe(true);

    // 显式 saveProfile 往返验证
    const custom = {
      ...reloaded,
      gold: 320,
      merit: 180,
      ownedRelics: ['luoyang_shovel'],
      equippedRelics: ['luoyang_shovel'],
      weaponInventory: { liangyinqiang: 2 },
    };
    saveProfile(custom, store);
    const reloaded2 = loadProfile(store);
    expect(reloaded2.gold).toBe(320);
    expect(reloaded2.merit).toBe(180);
    expect(reloaded2.ownedRelics).toEqual(['luoyang_shovel']);
    expect(reloaded2.weaponInventory).toEqual({ liangyinqiang: 2 });
  });

  it('scales calculateRewards meaningfully for both defeat and victory', () => {
    const defeatWave3 = calculateRewards({
      mapId: 'hulaoguan',
      won: false,
      wave: 3,
      kills: 18,
      heroesFused: 0,
      bossesSlain: 0,
    });
    expect(defeatWave3.goldEarned).toBeGreaterThanOrEqual(35);
    expect(defeatWave3.goldEarned).toBeLessThanOrEqual(55);
    expect(defeatWave3.meritEarned).toBeGreaterThanOrEqual(25);
    expect(defeatWave3.meritEarned).toBeLessThanOrEqual(40);

    const winWave6 = calculateRewards({
      mapId: 'hulaoguan',
      won: true,
      wave: 6,
      kills: 65,
      heroesFused: 2,
      bossesSlain: 1,
    });
    expect(winWave6.goldEarned).toBeGreaterThanOrEqual(140);
    expect(winWave6.goldEarned).toBeLessThanOrEqual(260);
    expect(winWave6.meritEarned).toBeGreaterThanOrEqual(100);
    expect(winWave6.meritEarned).toBeLessThanOrEqual(180);
    expect(winWave6.goldEarned).toBeGreaterThan(defeatWave3.goldEarned);
    expect(winWave6.meritEarned).toBeGreaterThan(defeatWave3.meritEarned);
  });

  it('settles matches with gold, merit, rank-up detection, isNewBestWave, and storage persistence', () => {
    const store = createMemoryStorage();
    const initial = loadProfile(store);

    // 第 1 局：第 3 波惜败（新纪录，未晋升）
    const s1 = settleMatch(
      initial,
      {
        mapId: 'hulaoguan',
        won: false,
        wave: 3,
        kills: 18,
        heroesFused: 0,
        bossesSlain: 0,
      },
      store,
    );
    expect(s1.isNewBestWave).toBe(true);
    expect(s1.prevRank.title).toBe('新兵');
    expect(s1.newRank.title).toBe('新兵');
    expect(s1.rankUp).toBe(false);
    expect(s1.profile.totalMatches).toBe(1);
    expect(s1.profile.totalWins).toBe(0);
    expect(s1.profile.mapRecords.hulaoguan).toEqual({ bestWave: 3, wins: 0, plays: 1 });

    // 第 2 局：第 6 波获胜（刷新最高波次 + 官阶晋升！）
    const s2 = settleMatch(
      s1.profile,
      {
        mapId: 'hulaoguan',
        won: true,
        wave: 6,
        kills: 65,
        heroesFused: 2,
        bossesSlain: 1,
      },
      store,
    );
    expect(s2.isNewBestWave).toBe(true);
    expect(s2.prevRank.title).toBe('新兵');
    expect(s2.rankUp).toBe(true);
    expect(s2.newRank.level).toBeGreaterThan(s2.prevRank.level);
    expect(s2.profile.totalMatches).toBe(2);
    expect(s2.profile.totalWins).toBe(1);
    expect(s2.profile.gold).toBe(INITIAL_GOLD + s1.goldEarned + s2.goldEarned);
    expect(s2.profile.merit).toBe(s1.meritEarned + s2.meritEarned);

    // 第 3 局：第 4 波获胜（未超过第 6 波最高纪录）
    const s3 = settleMatch(
      s2.profile,
      {
        mapId: 'hulaoguan',
        won: true,
        wave: 4,
        kills: 32,
        heroesFused: 1,
        bossesSlain: 0,
      },
      store,
    );
    expect(s3.isNewBestWave).toBe(false);
    expect(s3.profile.mapRecords.hulaoguan).toEqual({ bestWave: 6, wins: 2, plays: 3 });

    // 重新读取持久化存档确认完全一致
    const reloaded = loadProfile(store);
    expect(reloaded).toEqual(s3.profile);
  });
});

describe('Mysterious Merchant relic catalog, buy/equip loadout & mojin bonus (src/meta/relics.ts)', () => {
  it('defines 11 classic relics (including 升职/御敌千里/齐头并进) and allows buying, auto-equipping up to 3 slots, toggling, and persisting', () => {
    expect(RELIC_CATALOG.length).toBe(11);
    expect(MAX_EQUIPPED_RELICS).toBe(3);
    expect(getRelicById('luoyang_shovel')?.price).toBe(80);
    expect(getRelicById('imperial_jade')?.price).toBe(260);
    expect(getRelicById('promotion')?.name).toBe('升职');
    expect(getRelicById('far_sight')?.name).toBe('御敌千里');
    expect(getRelicById('full_throttle')?.name).toBe('齐头并进');
    expect(getRelicById('xuming_dan')?.shortEffect).toContain('+3');

    const store = createMemoryStorage();
    let profile = loadProfile(store);
    expect(profile.gold).toBe(80);
    expect(canAffordAnyUnownedRelic(profile)).toBe(true);

    // 初始 80 金可直接购买并自动装备洛阳铲
    const r1 = buyRelic(profile, 'luoyang_shovel', store);
    expect(r1.ok).toBe(true);
    profile = r1.profile;
    expect(profile.gold).toBe(0);
    expect(profile.ownedRelics).toEqual(['luoyang_shovel']);
    expect(profile.equippedRelics).toEqual(['luoyang_shovel']);
    expect(hasRelic(profile.equippedRelics, 'luoyang_shovel')).toBe(true);
    expect(canAffordAnyUnownedRelic(profile)).toBe(false);

    // 重复购买拒绝，金币不足拒绝
    expect(buyRelic(profile, 'luoyang_shovel', store)).toMatchObject({ ok: false, reason: 'owned' });
    expect(buyRelic(profile, 'big_bun', store)).toMatchObject({
      ok: false,
      reason: 'insufficient_gold',
    });

    // 充裕金币下再购 3 件：前 2 件自动装备（达 3/3 上限），第 4 件仅入库不自动装备
    profile = { ...profile, gold: 1000 };
    profile = buyRelic(profile, 'big_bun', store).profile;
    profile = buyRelic(profile, 'mojin_captain', store).profile;
    profile = buyRelic(profile, 'mire_mud', store).profile;
    expect(profile.ownedRelics.length).toBe(4);
    expect(profile.equippedRelics).toEqual(['luoyang_shovel', 'big_bun', 'mojin_captain']);

    // 槽位满时尝试装备第 4 件返回 slots_full；卸下 1 件后可顺利装备
    expect(toggleEquipRelic(profile, 'mire_mud', store)).toMatchObject({
      ok: false,
      equipped: false,
      reason: 'slots_full',
    });
    const unequipRes = toggleEquipRelic(profile, 'big_bun', store);
    expect(unequipRes).toMatchObject({ ok: true, equipped: false });
    profile = unequipRes.profile;
    expect(profile.equippedRelics).toEqual(['luoyang_shovel', 'mojin_captain']);

    const equipRes = toggleEquipRelic(profile, 'mire_mud', store);
    expect(equipRes).toMatchObject({ ok: true, equipped: true });
    profile = equipRes.profile;
    expect(profile.equippedRelics).toEqual(['luoyang_shovel', 'mojin_captain', 'mire_mud']);

    // 持久化重新加载校验
    const reloaded = loadProfile(store);
    expect(reloaded.ownedRelics).toEqual(profile.ownedRelics);
    expect(reloaded.equippedRelics).toEqual(profile.equippedRelics);

    // 装备摸金校尉时战后结算金币 +25% 并返回 relicGoldBonus
    const baseRew = calculateRewards({
      mapId: 'hulaoguan',
      won: true,
      wave: 6,
      kills: 50,
      heroesFused: 2,
      bossesSlain: 1,
    });
    const settled = settleMatch(
      profile,
      {
        mapId: 'hulaoguan',
        won: true,
        wave: 6,
        kills: 50,
        heroesFused: 2,
        bossesSlain: 1,
      },
      store,
    );
    expect(settled.goldEarned).toBe(Math.round(baseRew.goldEarned * 1.25));
    expect(settled.relicGoldBonus).toBe(settled.goldEarned - baseRew.goldEarned);
    expect(settled.relicGoldBonus).toBeGreaterThan(0);
  });
});

describe('Permanent Weapon Backpack (src/meta/weapons.ts & profile.ts)', () => {
  it('computes weapon ATK with +15% affinity bonus, upgrade costs, and supports legacy v1 saves missing equippedWeapons', () => {
    expect(WEAPON_CATALOG.length).toBe(8);
    expect(MAX_WEAPON_LEVEL).toBe(5);
    expect(WEAPON_UPGRADE_COSTS).toEqual([50, 85, 130, 190]);
    expect(WEAPON_UPGRADE_IRON_COSTS).toEqual([2, 3, 5, 8]);

    const spear = getWeaponById('liangyin_spear')!;
    expect(spear.name).toBe('龙胆亮银枪');
    expect(spear.forgeIron).toBe(2);
    expect(getWeaponById('qinglong_blade')?.forgeIron).toBe(4);
    expect(getWeaponById('sanjian_blade')?.baseAtk).toBe(4.0);
    expect(getWeaponById('guding_blade')?.forgeIron).toBe(6);
    expect(getWeaponById('diangang_spear')?.forgeIron).toBe(6);
    expect(getWeaponById('baodiao_bow')?.name).toBe('落日弓');
    expect(getWeaponById('shuanggu_sword')?.name).toBe('倚天剑');
    expect(isWeaponPreferredFor(spear, '赵云')).toBe(true);
    expect(isWeaponPreferredFor(spear, '关羽')).toBe(false);
    expect(getWeaponAtk(spear, 1)).toBe(2.0);
    expect(getWeaponAtk(spear, 1, '赵云')).toBe(2.3); // 2.0 * 1.15
    expect(getWeaponAtk(spear, 3, '马超')).toBe(4.14); // (2.0 + 1.6) * 1.15
    expect(getWeaponUpgradeCost(1)).toBe(50);
    expect(getWeaponUpgradeCost(4)).toBe(190);
    expect(getWeaponUpgradeCost(5)).toBeNull();
    expect(getWeaponUpgradeIronCost(1)).toBe(2);
    expect(getWeaponUpgradeIronCost(2)).toBe(3);
    expect(getWeaponUpgradeIronCost(3)).toBe(5);
    expect(getWeaponUpgradeIronCost(4)).toBe(8);
    expect(getWeaponUpgradeIronCost(5)).toBeNull();

    // 旧版存档武器 ID 无缝迁移：yushan_fan / feather_fan -> guding_blade，qixing_blade -> diangang_spear，fangtian_halberd -> sanjian_blade
    const legacyWeaponStore = createMemoryStorage({
      [META_STORAGE_KEY]: JSON.stringify({
        version: 1,
        gold: 200,
        merit: 100,
        totalWins: 2,
        totalMatches: 2,
        selectedMapId: 'hulaoguan',
        tutorialSeen: true,
        mapRecords: {},
        ownedRelics: [],
        equippedRelics: [],
        weaponInventory: {
          yushan_fan: 3,
          qixing_blade: 4,
          fangtian_halberd: 2,
        },
        equippedWeapons: {
          赵云: 'qixing_blade',
          刘备: 'yushan_fan',
          关平: 'fangtian_halberd',
        },
      }),
    });
    const migratedWpn = loadProfile(legacyWeaponStore);
    expect(migratedWpn.weaponInventory.guding_blade).toBe(3);
    expect(migratedWpn.weaponInventory.diangang_spear).toBe(4);
    expect(migratedWpn.weaponInventory.sanjian_blade).toBe(2);
    expect(migratedWpn.weaponInventory.yushan_fan).toBeUndefined();
    expect(migratedWpn.weaponInventory.qixing_blade).toBeUndefined();
    expect(migratedWpn.equippedWeapons['赵云']).toBe('diangang_spear');
    expect(migratedWpn.equippedWeapons['刘备']).toBe('guding_blade');
    expect(migratedWpn.equippedWeapons['关平']).toBe('sanjian_blade');

    // feather_fan 旧存档也能迁移为 guding_blade
    const featherStore = createMemoryStorage({
      [META_STORAGE_KEY]: JSON.stringify({
        version: 1,
        gold: 100,
        merit: 50,
        totalWins: 1,
        totalMatches: 1,
        selectedMapId: 'hulaoguan',
        tutorialSeen: true,
        mapRecords: {},
        ownedRelics: [],
        equippedRelics: [],
        weaponInventory: { feather_fan: 2 },
        equippedWeapons: { 关羽: 'feather_fan' },
      }),
    });
    const migratedFeather = loadProfile(featherStore);
    expect(migratedFeather.weaponInventory.guding_blade).toBe(2);
    expect(migratedFeather.equippedWeapons['关羽']).toBe('guding_blade');

    // 旧版 zhaoyun_meta_v1（不含 equippedWeapons 字段）无缝兼容
    const legacyV1Store = createMemoryStorage({
      [META_STORAGE_KEY]: JSON.stringify({
        version: 1,
        gold: 120,
        merit: 60,
        totalWins: 1,
        totalMatches: 1,
        selectedMapId: 'hulaoguan',
        tutorialSeen: true,
        mapRecords: {},
        ownedRelics: [],
        equippedRelics: [],
        weaponInventory: {},
      }),
    });
    const loaded = loadProfile(legacyV1Store);
    expect(loaded.equippedWeapons).toEqual({});
    expect(loaded.gold).toBe(120);
  });

  it('forges, auto-equips preferred hero, upgrades to Lv.5 with gold+iron, reassigns/unequips cleanly, and awards Boss/Victory loot drops', () => {
    const store = createMemoryStorage();
    let profile = loadProfile(store);
    expect(profile.gold).toBe(80);
    expect(profile.iron).toBe(0);
    // 初始 0 精铁不可锻造，返回 insufficient_iron
    expect(canForgeOrUpgradeAnyWeapon(profile)).toBe(false);
    expect(forgeWeapon(profile, 'liangyin_spear', store)).toMatchObject({
      ok: false,
      reason: 'insufficient_iron',
    });

    // 拥有 2 精铁 + 80 金后可锻造亮银枪 (70 金 + 2 铁)，并自动授兵给首位契合武将「赵云」
    profile = { ...profile, iron: 2 };
    expect(canForgeOrUpgradeAnyWeapon(profile)).toBe(true);
    const forged = forgeWeapon(profile, 'liangyin_spear', store);
    expect(forged.ok).toBe(true);
    profile = forged.profile;
    expect(profile.gold).toBe(10);
    expect(profile.iron).toBe(0);
    expect(profile.weaponInventory.liangyin_spear).toBe(1);
    expect(getWeaponHolder(profile, 'liangyin_spear')).toBe('赵云');
    expect(buildMatchHeroWeapons(profile)).toEqual({
      赵云: { weaponId: 'liangyin_spear', level: 1 },
    });

    // 重复锻造、金币不足、精铁不足分别精准拒绝
    expect(forgeWeapon(profile, 'liangyin_spear', store)).toMatchObject({ ok: false, reason: 'owned' });
    expect(upgradeWeapon(profile, 'liangyin_spear', store)).toMatchObject({
      ok: false,
      reason: 'insufficient_gold',
    });
    expect(upgradeWeapon({ ...profile, gold: 500, iron: 1 }, 'liangyin_spear', store)).toMatchObject({
      ok: false,
      reason: 'insufficient_iron',
    });

    // 强化至 Lv.5（共耗精铁 2+3+5+8 = 18），满级后拒绝继续强化
    profile = { ...profile, gold: 1000, iron: 20 };
    for (let lv = 2; lv <= MAX_WEAPON_LEVEL; lv++) {
      const up = upgradeWeapon(profile, 'liangyin_spear', store);
      expect(up.ok).toBe(true);
      expect(up.newLevel).toBe(lv);
      profile = up.profile;
    }
    expect(profile.iron).toBe(2); // 20 - (2 + 3 + 5 + 8)
    expect(upgradeWeapon(profile, 'liangyin_spear', store)).toMatchObject({
      ok: false,
      reason: 'max_level',
    });

    // 转移授兵给马超时自动解除赵云占用（不克隆武器），传 null 干净卸下
    const reassigned = equipWeaponToHero(profile, '马超', 'liangyin_spear', store);
    expect(reassigned.ok).toBe(true);
    profile = reassigned.profile;
    expect(getWeaponHolder(profile, 'liangyin_spear')).toBe('马超');
    expect(profile.equippedWeapons['赵云']).toBeUndefined();

    const unequipped = equipWeaponToHero(profile, '马超', null, store);
    expect(unequipped.ok).toBe(true);
    profile = unequipped.profile;
    expect(getWeaponHolder(profile, 'liangyin_spear')).toBeNull();
    expect(buildMatchHeroWeapons(profile)).toEqual({});

    // 重新读取存档确认持久化
    const reloaded = loadProfile(store);
    expect(reloaded.weaponInventory.liangyin_spear).toBe(5);
    expect(reloaded.equippedWeapons).toEqual({});

    // 战败且未斩 Boss 无战利品；斩 Boss 或获胜触发新神兵掉落
    const lossNoBoss = settleMatch(
      profile,
      { mapId: 'hulaoguan', won: false, wave: 3, kills: 15, heroesFused: 0, bossesSlain: 0 },
      store,
      () => 0,
    );
    expect(lossNoBoss.lootDrop).toBeUndefined();

    const bossKillDrop = settleMatch(
      lossNoBoss.profile,
      { mapId: 'hulaoguan', won: false, wave: 5, kills: 40, heroesFused: 1, bossesSlain: 1 },
      store,
      () => 0,
    );
    expect(bossKillDrop.lootDrop).toBeDefined();
    expect(bossKillDrop.lootDrop!.kind).toBe('new');
    expect(bossKillDrop.lootDrop!.weaponId).toBe('shuanggu_sword');
    expect(bossKillDrop.profile.weaponInventory.shuanggu_sword).toBe(1);
    expect(getWeaponHolder(bossKillDrop.profile, 'shuanggu_sword')).toBe('刘备');

    // 当全部 8 把武器都已收录且存在未满阶武器时，掉落自动转为 +1 强化
    const allOwnedProfile = {
      ...bossKillDrop.profile,
      weaponInventory: Object.fromEntries(WEAPON_CATALOG.map((w) => [w.id, 2])),
    };
    const upgradeDrop = settleMatch(
      allOwnedProfile,
      { mapId: 'hulaoguan', won: true, wave: 6, kills: 55, heroesFused: 2, bossesSlain: 1 },
      store,
      () => 0,
    );
    expect(upgradeDrop.lootDrop?.kind).toBe('upgrade');
    expect(upgradeDrop.lootDrop?.newLevel).toBe(3);

    // 全部满阶 Lv.5 时优雅省略 lootDrop
    const allMaxProfile = {
      ...allOwnedProfile,
      weaponInventory: Object.fromEntries(WEAPON_CATALOG.map((w) => [w.id, MAX_WEAPON_LEVEL])),
    };
    const noMoreDrop = settleMatch(
      allMaxProfile,
      { mapId: 'hulaoguan', won: true, wave: 6, kills: 55, heroesFused: 2, bossesSlain: 1 },
      store,
      () => 0,
    );
    expect(noMoreDrop.lootDrop).toBeUndefined();
  });
});

describe('4-Tab Encyclopedia Codex & persistent discovery tracking (src/meta/codex.ts & profile.ts)', () => {
  it('provides accurate single-source codex catalogs (6 soldiers, 6 bosses, 6 tacticals)', () => {
    expect(SOLDIER_CODEX.length).toBe(6);
    expect(SOLDIER_CODEX.map((s) => s.glyph)).toEqual(['刀', '弓', '枪', '骑', '农', '铲']);
    expect(BOSS_CODEX.length).toBe(6);
    expect(BOSS_CODEX.map((b) => b.name)).toEqual(['张宝', '张梁', '张角', '董卓', '华雄', '吕布']);
    expect(TACTICAL_CODEX.length).toBe(6);
    expect(TACTICAL_CODEX.map((t) => t.hotkey)).toEqual(['Q', 'E', '1', '2', '3', '4']);
  });

  it('deduplicates and persists hero/boss discoveries, stays compatible with legacy saves, and records via settleMatch', () => {
    // 兼容旧版不含 discoveredHeroes/discoveredBosses 的存档
    const store = createMemoryStorage({
      [META_STORAGE_KEY]: JSON.stringify({
        version: 1,
        gold: 100,
        merit: 50,
        totalWins: 0,
        totalMatches: 1,
        selectedMapId: 'hulaoguan',
        tutorialSeen: true,
        mapRecords: {},
        ownedRelics: [],
        equippedRelics: [],
        weaponInventory: {},
        equippedWeapons: {},
      }),
    });
    let profile = loadProfile(store);
    expect(profile.discoveredHeroes).toEqual([]);
    expect(profile.discoveredBosses).toEqual([]);
    expect(getCodexProgress(profile)).toEqual({
      heroesDiscovered: 0,
      heroesTotal: 12,
      bossesDiscovered: 0,
      bossesTotal: 6,
    });

    // 记录新发现并过滤非法名字与重复项
    const d1 = recordCodexDiscoveries(
      profile,
      { heroes: ['赵云', '赵云', '无效武将'], bosses: ['张宝', '无效Boss'] },
      store,
    );
    expect(d1.newHeroes).toEqual(['赵云']);
    expect(d1.newBosses).toEqual(['张宝']);
    profile = d1.profile;
    expect(getCodexProgress(profile)).toEqual({
      heroesDiscovered: 1,
      heroesTotal: 12,
      bossesDiscovered: 1,
      bossesTotal: 6,
    });

    // 重复记录返回空新增
    const dDup = recordCodexDiscoveries(profile, { heroes: ['赵云'], bosses: ['张宝'] }, store);
    expect(dDup.newHeroes).toEqual([]);
    expect(dDup.newBosses).toEqual([]);

    // 战后 settleMatch 自动合并新发现名将/Boss 并暴露 newlyDiscoveredHeroes
    const settled = settleMatch(
      profile,
      {
        mapId: 'hulaoguan',
        won: true,
        wave: 5,
        kills: 45,
        heroesFused: 2,
        bossesSlain: 1,
        fusedHeroNames: ['赵云', '关羽'],
        encounteredBossNames: ['张宝', '董卓'],
      },
      store,
      () => 0,
    );
    expect(settled.newlyDiscoveredHeroes).toEqual(['关羽']);
    expect(settled.profile.discoveredHeroes).toEqual(['赵云', '关羽']);
    expect(settled.profile.discoveredBosses).toEqual(['张宝', '董卓']);

    // 重新加载持久化校验
    const reloaded = loadProfile(store);
    expect(reloaded.discoveredHeroes).toEqual(['赵云', '关羽']);
    expect(reloaded.discoveredBosses).toEqual(['张宝', '董卓']);
  });
});

describe('First-Match Hands-On Coach & setTutorialSeen (src/meta/coach.ts & profile.ts)', () => {
  it('advances progressively through ultra-brief 2-step Stage 1 coach (recruit -> deploy) and suppresses when tutorialSeen=true', () => {
    expect(COACH_STEPS.map((s) => s.id)).toEqual(['recruit', 'deploy']);
    expect(COACH_STEPS[0].highlightTarget).toBe('recruit');
    expect(COACH_STEPS[0].totalSteps).toBe(2);

    // 已看过引导的老玩家直接抑制
    const seenProg = createCoachProgress(true);
    const freshState = createGameState(MAP_HULAOGUAN);
    expect(advanceCoachProgress(seenProg, extractCoachSnapshot(freshState)).activeStep).toBeNull();

    // 新玩家从 Step 1 开始
    let prog = createCoachProgress(false);
    let res = advanceCoachProgress(prog, extractCoachSnapshot(freshState));
    expect(res.activeStep?.id).toBe('recruit');
    expect(res.justCompletedAll).toBe(false);
    prog = res.progress;

    // 完成 Step 1：征兵一次 -> 推进至 Step 2 (deploy)
    recruit(freshState, 'bottom', () => 0.1);
    res = advanceCoachProgress(prog, extractCoachSnapshot(freshState));
    expect(res.activeStep?.id).toBe('deploy');
    prog = res.progress;

    // 校验带洛阳铲开局不会误判已开垦
    const luoyangState = createGameState(MAP_HULAOGUAN, { playerRelics: ['luoyang_shovel'] });
    expect(extractCoachSnapshot(luoyangState).hasUpgradedOrDug).toBe(false);

    // 完成 Step 2：布阵上场 -> 2步新手引导全部完成 (justCompletedAll=true, activeStep=null)
    moveItem(freshState, 'bottom', { zone: 'bench', index: 0 }, { zone: 'board', c: 2, r: 6 });
    res = advanceCoachProgress(prog, extractCoachSnapshot(freshState));
    expect(res.activeStep).toBeNull();
    expect(res.justCompletedAll).toBe(true);
    expect(res.progress.dismissed).toBe(true);

    // 确认合将统计仍被 extractCoachSnapshot 正确采集
    freshState.cells[7][2].occupant = { id: freshState.nextId++, type: 'heroChar', char: '赵', level: 1 };
    freshState.cells[7][3].occupant = { id: freshState.nextId++, type: 'heroChar', char: '云', level: 1 };
    reconcileHeroFusions(freshState, 'bottom');
    expect(extractCoachSnapshot(freshState).heroesFused).toBe(1);
  });

  it('toggles and persists tutorialSeen via setTutorialSeen', () => {
    const store = createMemoryStorage();
    let profile = loadProfile(store);
    expect(profile.tutorialSeen).toBe(false);

    profile = setTutorialSeen(profile, true, store);
    expect(loadProfile(store).tutorialSeen).toBe(true);

    // 重开实战指引：重新置为 false 并持久化
    profile = setTutorialSeen(profile, false, store);
    expect(loadProfile(store).tutorialSeen).toBe(false);
  });
});

describe('Stage-by-Stage Campaign Ladder, Progressive Unlocks & Iron Material Economy (src/meta/stages.ts & profile.ts)', () => {
  it('defines progressive Stages 1..5 and escalating endless Stage 6+ definitions', () => {
    expect(CAMPAIGN_STAGES.length).toBe(5);

    const s1 = getStageDef(1);
    expect(s1.mapId).toBe('hulaoguan');
    expect(s1.rivalName).toBe('黄巾先锋');
    expect(s1.difficultyTag).toBe('初阵');
    expect(s1.aiHearts).toBe(4);
    expect(s1.aiStartBuns).toBe(14);
    expect(s1.aiThinkInterval).toBe(2.4);
    expect(s1.canDropWeapon).toBe(false);
    expect(s1.features).toEqual({
      talisman: false,
      brush: false,
      peasant: false,
      tacticals: [],
    });
    expect(s1.firstClearUnlocks).toEqual(['merchant', 'talisman']);
    expect(stageToMatchConfig(s1)).toEqual({
      stageNumber: 1,
      rivalName: '黄巾先锋',
      aiHearts: 4,
      aiStartBuns: 14,
      aiThinkInterval: 2.4,
      minionHpScale: 0.85,
    });

    const s2 = getStageDef(2);
    expect(s2.minionHpScale).toBe(1.0);
    expect(s2.features).toEqual({
      talisman: true,
      brush: false,
      peasant: false,
      tacticals: [],
    });
    expect(s2.introTip).toContain('神兵符');

    const s3 = getStageDef(3);
    expect(s3.mapId).toBe('changbanpo');
    expect(s3.features).toEqual({
      talisman: true,
      brush: true,
      peasant: true,
      tacticals: [],
    });

    const s4 = getStageDef(4);
    expect(s4.canDropWeapon).toBe(true);
    expect(s4.features.tacticals).toEqual(['drill', 'haste', 'goldShovel']);

    const s5 = getStageDef(5);
    expect(s5.mapId).toBe('chibi');
    expect(s5.features.tacticals).toEqual(['drill', 'haste', 'goldShovel', 'trap', 'inkSpill']);
    expect(s5.firstClearUnlocks).toEqual(['endless']);
    expect(getUnlockDisplayInfo('tac_inkSpill').label).toContain('砚台');
    expect(getUnlockDisplayInfo('tac_haste').label).toContain('攻速符');

    // Stage 6+ 无双无限递增
    const s6 = getStageDef(6);
    expect(s6.stage).toBe(6);
    expect(s6.rivalName).toBe('吕布无双');
    expect(s6.mapId).toBe('chibi');
    expect(s6.aiHearts).toBe(6);
    expect(s6.aiStartBuns).toBe(22);
    expect(s6.aiThinkInterval).toBe(0.85);
    expect(s6.baseGoldDrop).toBe(145);
    expect(s6.baseIronDrop).toBe(7);

    const s7 = getStageDef(7);
    expect(s7.rivalName).toBe('曹操');
    expect(s7.mapId).toBe('hulaoguan');
    expect(s7.aiHearts).toBe(7);
    expect(s7.aiStartBuns).toBe(24);
    expect(s7.aiThinkInterval).toBe(0.8);
    expect(s7.baseGoldDrop).toBe(160);
    expect(s7.baseIronDrop).toBe(8);

    const s15 = getStageDef(15);
    expect(s15.aiHearts).toBe(9); // 上限 9 心
    expect(s15.aiStartBuns).toBe(34); // 上限 34 包
    expect(s15.aiThinkInterval).toBe(0.55); // 下限 0.55s
    expect(s15.defeatIronDrop).toBe(5); // 败北保底铁上限 5
  });

  it('progresses stages 1->5 with first-clear unlocks, iron drops, weapon drop gating, and unseen unlock badges', () => {
    const store = createMemoryStorage();
    let profile = loadProfile(store);
    expect(getMaxUnlockedStage(profile)).toBe(1);
    expect(getMetaUnlocks(profile)).toEqual({
      merchant: false,
      codex: false,
      backpack: false,
      changbanpo: false,
      chibi: false,
      endless: false,
    });
    expect(isStageMechanicNew(profile, 1)).toBe(false);
    expect(isStageMechanicNew(profile, 2)).toBe(true);

    // 第 1 关败北：获保底 1 精铁，不推进关卡，不掉武器
    const s1Loss = settleMatch(
      profile,
      { mapId: 'hulaoguan', stage: 1, won: false, wave: 2, kills: 12, heroesFused: 0, bossesSlain: 0 },
      store,
      () => 0,
    );
    expect(s1Loss.stage).toBe(1);
    expect(s1Loss.isFirstClear).toBe(false);
    expect(s1Loss.ironEarned).toBe(1);
    expect(s1Loss.firstClearIronBonus).toBe(0);
    expect(s1Loss.newlyUnlocked).toEqual([]);
    expect(s1Loss.nextStage).toBe(1);
    expect(s1Loss.lootDrop).toBeUndefined();
    expect(s1Loss.profile.highestClearedStage).toBe(0);
    profile = s1Loss.profile;

    // 第 1 关首通：得 2+2 = 4 精铁，解锁神秘商人 & 神兵符，自动推进至第 2 关，不掉武器
    const s1Win = settleMatch(
      profile,
      { mapId: 'hulaoguan', stage: 1, won: true, wave: 3, kills: 25, heroesFused: 1, bossesSlain: 0 },
      store,
      () => 0,
    );
    expect(s1Win.isFirstClear).toBe(true);
    expect(s1Win.ironEarned).toBe(4);
    expect(s1Win.firstClearIronBonus).toBe(2);
    expect(s1Win.goldEarned).toBeGreaterThanOrEqual(110);
    expect(s1Win.newlyUnlocked.map((u) => u.id)).toEqual(['merchant', 'talisman']);
    expect(s1Win.nextStage).toBe(2);
    expect(s1Win.lootDrop).toBeUndefined();
    profile = s1Win.profile;
    expect(profile.highestClearedStage).toBe(1);
    expect(profile.selectedStage).toBe(2);
    expect(getMaxUnlockedStage(profile)).toBe(2);
    expect(getMetaUnlocks(profile).merchant).toBe(true);
    expect(getMetaUnlocks(profile).codex).toBe(false);
    expect(hasUnseenUnlock(profile, 'merchant')).toBe(true);

    // 打开神秘商人后清除「新」角标并持久化
    profile = markUnlockSeen(profile, 'merchant', store);
    expect(hasUnseenUnlock(profile, 'merchant')).toBe(false);
    expect(loadProfile(store).seenUnlocks).toContain('merchant');

    // 重打第 1 关获胜：不再给首通奖励、不再触发新解锁、不倒退 selectedStage
    const s1Replay = settleMatch(
      profile,
      { mapId: 'hulaoguan', stage: 1, won: true, wave: 3, kills: 20, heroesFused: 0, bossesSlain: 0 },
      store,
      () => 0,
    );
    expect(s1Replay.isFirstClear).toBe(false);
    expect(s1Replay.firstClearIronBonus).toBe(0);
    expect(s1Replay.ironEarned).toBe(2);
    expect(s1Replay.newlyUnlocked).toEqual([]);
    expect(s1Replay.profile.selectedStage).toBe(2);
    profile = s1Replay.profile;

    // 切关选择器限制在 [1, maxUnlockedStage]
    profile = setSelectedStage(profile, 99, store);
    expect(profile.selectedStage).toBe(2);
    profile = setSelectedStage(profile, 1, store);
    expect(profile.selectedStage).toBe(1);
    profile = setSelectedStage(profile, 2, store);
    expect(profile.selectedStage).toBe(2);

    // 通关第 2、3 关：依次解锁 长坂坡+笔+农+图鉴 -> 武器背包+练兵+金铲
    const s2Win = settleMatch(
      profile,
      { mapId: 'hulaoguan', stage: 2, won: true, wave: 4, kills: 35, heroesFused: 1, bossesSlain: 0 },
      store,
      () => 0,
    );
    expect(s2Win.ironEarned).toBe(5);
    expect(s2Win.lootDrop).toBeUndefined();
    expect(s2Win.profile.selectedStage).toBe(3);
    expect(s2Win.profile.selectedMapId).toBe('changbanpo');
    expect(isStageMechanicNew(s2Win.profile, 2)).toBe(false);
    expect(isStageMechanicNew(s2Win.profile, 3)).toBe(true);

    const s3Win = settleMatch(
      s2Win.profile,
      { mapId: 'changbanpo', stage: 3, won: true, wave: 5, kills: 45, heroesFused: 2, bossesSlain: 1 },
      store,
      () => 0,
    );
    expect(s3Win.ironEarned).toBe(6);
    expect(s3Win.lootDrop).toBeUndefined(); // 第 3 关仍未开背包，不掉武器
    expect(getMetaUnlocks(s3Win.profile).backpack).toBe(true);
    expect(hasUnseenUnlock(s3Win.profile, 'backpack')).toBe(true);
    expect(s3Win.profile.iron).toBeGreaterThanOrEqual(15);

    // 通关第 4 关：触发武器蓝图掉落 + 解锁赤壁/陷阱/砚台
    const s4Win = settleMatch(
      s3Win.profile,
      { mapId: 'changbanpo', stage: 4, won: true, wave: 5, kills: 55, heroesFused: 2, bossesSlain: 1 },
      store,
      () => 0,
    );
    expect(s4Win.ironEarned).toBe(8);
    expect(s4Win.lootDrop).toBeDefined();
    expect(s4Win.lootDrop?.kind).toBe('new');
    expect(s4Win.profile.selectedMapId).toBe('chibi');
    expect(getMetaUnlocks(s4Win.profile).chibi).toBe(true);

    // 通关第 5 关：开启无双第 6 关
    const s5Win = settleMatch(
      s4Win.profile,
      { mapId: 'chibi', stage: 5, won: true, wave: 6, kills: 65, heroesFused: 2, bossesSlain: 1 },
      store,
      () => 0,
    );
    expect(s5Win.newlyUnlocked.map((u) => u.id)).toEqual(['endless']);
    expect(getMetaUnlocks(s5Win.profile).endless).toBe(true);
    expect(getMaxUnlockedStage(s5Win.profile)).toBe(6);
    expect(getUnlockDisplayInfo('endless').label).toBe('无双征途');
  });

  it('migrates legacy v1 saves missing campaign fields using totalWins cleanly', () => {
    const storeZero = createMemoryStorage({
      [META_STORAGE_KEY]: JSON.stringify({
        version: 1,
        gold: 95,
        merit: 20,
        totalWins: 0,
        totalMatches: 2,
        selectedMapId: 'hulaoguan',
        tutorialSeen: false,
        mapRecords: {},
        ownedRelics: [],
        equippedRelics: [],
        weaponInventory: {},
        equippedWeapons: {},
      }),
    });
    const p0 = loadProfile(storeZero);
    expect(p0.iron).toBe(0);
    expect(p0.highestClearedStage).toBe(0);
    expect(p0.selectedStage).toBe(1);
    expect(p0.seenUnlocks).toEqual([]);

    const storeVet = createMemoryStorage({
      [META_STORAGE_KEY]: JSON.stringify({
        version: 1,
        gold: 400,
        merit: 900,
        totalWins: 9,
        totalMatches: 12,
        selectedMapId: 'chibi',
        tutorialSeen: true,
        mapRecords: {},
        ownedRelics: ['luoyang_shovel'],
        equippedRelics: ['luoyang_shovel'],
        weaponInventory: {},
        equippedWeapons: {},
      }),
    });
    const pVet = loadProfile(storeVet);
    expect(pVet.highestClearedStage).toBe(5); // Math.min(5, 9)
    expect(pVet.selectedStage).toBe(6);
    expect(getMetaUnlocks(pVet).endless).toBe(true);
  });
});
