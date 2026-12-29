import { describe, expect, it } from 'vitest';
import {
  calculateRewards,
  createDefaultProfile,
  getNextRank,
  getRankForMerit,
  getRankProgress,
  LEGACY_RECORDS_STORAGE_KEY,
  loadProfile,
  markTutorialSeen,
  META_STORAGE_KEY,
  RANKS,
  saveProfile,
  setSelectedMap,
  settleMatch,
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
      gold: 0,
      merit: 0,
      totalWins: 0,
      totalMatches: 0,
      selectedMapId: 'hulaoguan',
      tutorialSeen: false,
      mapRecords: {},
      ownedRelics: [],
      equippedRelics: [],
      weaponInventory: {},
    });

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
    expect(s2.profile.gold).toBe(s1.goldEarned + s2.goldEarned);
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
