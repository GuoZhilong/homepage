import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  AUTH_STORAGE_KEY,
  clearAuthSession,
  CloudAccountManager,
  createDefaultProfile,
  INITIAL_GOLD,
  INITIAL_IRON,
  isFreshGuestProfile,
  loadAuthSession,
  loadProfile,
  mergeProfiles,
  META_STORAGE_KEY,
  sanitizeProfileData,
  saveAuthSession,
  saveProfile,
  type CloudAccountSnapshot,
  type PlayerProfile,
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
      map.set(key, value);
    },
  };
}

function createBrokenStorage(): Storage {
  return {
    get length(): number {
      throw new Error('blocked');
    },
    clear() {
      throw new Error('blocked');
    },
    getItem(): string | null {
      throw new Error('blocked');
    },
    key(): string | null {
      throw new Error('blocked');
    },
    removeItem() {
      throw new Error('blocked');
    },
    setItem() {
      throw new Error('blocked');
    },
  };
}

function mockJsonResponse(status: number, body: unknown): Response {
  return {
    status,
    ok: status >= 200 && status < 300,
    json: async () => body,
  } as unknown as Response;
}

function makeProfile(overrides: Partial<PlayerProfile> = {}): PlayerProfile {
  return sanitizeProfileData({
    ...createDefaultProfile(),
    ...overrides,
  });
}

afterEach(() => {
  vi.useRealTimers();
});

describe('lvbu_drop_auth session storage', () => {
  it('saves and loads auth session while preserving sibling fields from 合成大吕布', () => {
    const storage = createMemoryStorage({
      [AUTH_STORAGE_KEY]: JSON.stringify({
        name: '旧名',
        token: 'old-tok',
        best: 4820,
        maxLevel: 9,
        games: 17,
        customFlag: 'keep-me',
      }),
    });

    saveAuthSession({ name: '常山赵云', token: 'tok-new' }, storage);

    const raw = JSON.parse(storage.getItem(AUTH_STORAGE_KEY)!) as Record<string, unknown>;
    expect(raw.name).toBe('常山赵云');
    expect(raw.token).toBe('tok-new');
    expect(raw.best).toBe(4820);
    expect(raw.maxLevel).toBe(9);
    expect(raw.games).toBe(17);
    expect(raw.customFlag).toBe('keep-me');

    const loaded = loadAuthSession(storage);
    expect(loaded).toEqual({
      name: '常山赵云',
      token: 'tok-new',
      best: 4820,
      maxLevel: 9,
      games: 17,
    });
  });

  it('handles corrupt JSON, invalid shapes, and disabled storage gracefully', () => {
    const corrupt = createMemoryStorage({ [AUTH_STORAGE_KEY]: '{not-json' });
    expect(loadAuthSession(corrupt)).toBeNull();

    const missingToken = createMemoryStorage({
      [AUTH_STORAGE_KEY]: JSON.stringify({ name: '赵云' }),
    });
    expect(loadAuthSession(missingToken)).toBeNull();

    const broken = createBrokenStorage();
    expect(loadAuthSession(broken)).toBeNull();
    expect(() => saveAuthSession({ name: '赵云', token: 'tok' }, broken)).not.toThrow();
    expect(() => clearAuthSession(broken)).not.toThrow();
  });

  it('clearAuthSession removes auth without touching local zhaoyun profile', () => {
    const storage = createMemoryStorage();
    const local = makeProfile({ gold: 260, highestClearedStage: 2, totalMatches: 3 });
    saveProfile(local, storage);
    saveAuthSession({ name: '赵云', token: 'tok-1' }, storage);

    clearAuthSession(storage);

    expect(storage.getItem(AUTH_STORAGE_KEY)).toBeNull();
    expect(storage.getItem(META_STORAGE_KEY)).not.toBeNull();
    expect(loadProfile(storage).gold).toBe(260);
  });
});

describe('isFreshGuestProfile & sanitizeProfileData', () => {
  it('detects untouched default guest profile accurately', () => {
    const fresh = createDefaultProfile();
    expect(isFreshGuestProfile(fresh)).toBe(true);
    expect(isFreshGuestProfile({ ...fresh, gold: INITIAL_GOLD + 10 })).toBe(false);
    expect(isFreshGuestProfile({ ...fresh, iron: INITIAL_IRON + 1 })).toBe(false);
    expect(isFreshGuestProfile({ ...fresh, totalMatches: 1 })).toBe(false);
    expect(isFreshGuestProfile({ ...fresh, highestClearedStage: 1 })).toBe(false);
    expect(isFreshGuestProfile({ ...fresh, merit: 5 })).toBe(false);
    expect(isFreshGuestProfile({ ...fresh, ownedRelics: ['golden_steamer'] })).toBe(false);
    expect(isFreshGuestProfile({ ...fresh, weaponInventory: { liangyin_spear: 1 } })).toBe(false);
  });

  it('sanitizes malformed remote profiles identically to local profiles', () => {
    const sanitized = sanitizeProfileData({
      gold: -50,
      iron: Number.NaN,
      merit: 120.8,
      totalWins: 4,
      totalMatches: 2,
      highestClearedStage: 2,
      selectedStage: 99,
      ownedRelics: ['golden_steamer', 'golden_steamer', 'mojin_captain'],
      equippedRelics: ['golden_steamer', 'not_owned', 'mojin_captain'],
      weaponInventory: { liangyin_spear: 3, bad_neg: -2 },
      equippedWeapons: {
        赵云: 'liangyin_spear',
        关羽: 'liangyin_spear', // duplicate weapon should be stripped
        不存在的武将: 'liangyin_spear',
      },
      discoveredHeroes: ['赵云', '无名氏'],
      discoveredBosses: ['董卓', '假Boss'],
      mapRecords: {
        hulaoguan: { bestWave: 12, wins: 3, plays: 1 },
      },
    });

    expect(sanitized.gold).toBe(INITIAL_GOLD);
    expect(sanitized.iron).toBe(INITIAL_IRON);
    expect(sanitized.merit).toBe(120);
    expect(sanitized.totalMatches).toBe(4);
    expect(sanitized.selectedStage).toBe(3); // highestClearedStage + 1
    expect(sanitized.ownedRelics).toEqual(['golden_steamer', 'mojin_captain']);
    expect(sanitized.equippedRelics).toEqual(['golden_steamer', 'mojin_captain']);
    expect(sanitized.equippedWeapons).toEqual({ 赵云: 'liangyin_spear' });
    expect(sanitized.discoveredHeroes).toEqual(['赵云']);
    expect(sanitized.discoveredBosses).toEqual(['董卓']);
    expect(sanitized.mapRecords.hulaoguan).toEqual({ bestWave: 12, wins: 3, plays: 3 });
  });
});

describe('mergeProfiles', () => {
  it('adopts remote directly when local is a fresh guest profile', () => {
    const local = createDefaultProfile();
    const remote = makeProfile({
      gold: 420,
      iron: 14,
      merit: 230,
      totalWins: 3,
      totalMatches: 5,
      highestClearedStage: 3,
      selectedStage: 4,
      selectedMapId: 'guandu',
      tutorialSeen: true,
      ownedRelics: ['golden_steamer'],
      equippedRelics: ['golden_steamer'],
      weaponInventory: { liangyin_spear: 2 },
      equippedWeapons: { 赵云: 'liangyin_spear' },
    });

    const merged = mergeProfiles(local, remote);
    expect(merged).toEqual(remote);
  });

  it('keeps local directly when remote is a fresh guest profile', () => {
    const local = makeProfile({
      gold: 185,
      iron: 6,
      merit: 95,
      totalWins: 1,
      totalMatches: 2,
      highestClearedStage: 1,
      selectedStage: 2,
      tutorialSeen: true,
    });
    const remote = createDefaultProfile();

    const merged = mergeProfiles(local, remote);
    expect(merged).toEqual(local);
  });

  it('performs conflict-safe union merge and picks higher-progress loadout', () => {
    const local = makeProfile({
      gold: 300,
      iron: 10,
      merit: 180,
      totalWins: 2,
      totalMatches: 4,
      highestClearedStage: 2,
      selectedStage: 2,
      selectedMapId: 'hulaoguan',
      tutorialSeen: false,
      seenUnlocks: ['merchant'],
      ownedRelics: ['golden_steamer'],
      equippedRelics: ['golden_steamer'],
      weaponInventory: { liangyin_spear: 3, baodiao_bow: 1 },
      equippedWeapons: { 赵云: 'liangyin_spear' },
      discoveredHeroes: ['赵云', '关羽'],
      discoveredBosses: ['董卓'],
      mapRecords: {
        hulaoguan: { bestWave: 15, wins: 2, plays: 4 },
      },
    });

    const remote = makeProfile({
      gold: 210,
      iron: 22,
      merit: 340,
      totalWins: 4,
      totalMatches: 5,
      highestClearedStage: 4,
      selectedStage: 5,
      selectedMapId: 'chibi',
      tutorialSeen: true,
      seenUnlocks: ['merchant', 'backpack'],
      ownedRelics: ['mojin_captain'],
      equippedRelics: ['mojin_captain'],
      weaponInventory: { liangyin_spear: 2, qinglong_blade: 4 },
      equippedWeapons: { 关羽: 'qinglong_blade' },
      discoveredHeroes: ['关羽', '张飞'],
      discoveredBosses: ['吕布'],
      mapRecords: {
        hulaoguan: { bestWave: 12, wins: 3, plays: 3 },
        chibi: { bestWave: 20, wins: 1, plays: 2 },
      },
    });

    const merged = mergeProfiles(local, remote);

    expect(merged.highestClearedStage).toBe(4);
    expect(merged.merit).toBe(340);
    expect(merged.totalWins).toBe(4);
    expect(merged.totalMatches).toBe(5);
    expect(merged.gold).toBe(300);
    expect(merged.iron).toBe(22);
    expect(merged.tutorialSeen).toBe(true);
    expect(merged.ownedRelics).toEqual(['golden_steamer', 'mojin_captain']);
    expect(merged.seenUnlocks).toEqual(['merchant', 'backpack']);
    expect(merged.discoveredHeroes).toEqual(['赵云', '关羽', '张飞']);
    expect(merged.discoveredBosses).toEqual(['董卓', '吕布']);
    expect(merged.weaponInventory).toEqual({
      liangyin_spear: 3,
      baodiao_bow: 1,
      qinglong_blade: 4,
    });
    expect(merged.mapRecords).toEqual({
      hulaoguan: { bestWave: 15, wins: 3, plays: 4 },
      chibi: { bestWave: 20, wins: 1, plays: 2 },
    });
    // Remote has higher highestClearedStage (4 > 2), so remote loadout & stage win
    expect(merged.equippedRelics).toEqual(['mojin_captain']);
    expect(merged.equippedWeapons).toEqual({ 关羽: 'qinglong_blade' });
    expect(merged.selectedStage).toBe(5);
    expect(merged.selectedMapId).toBe('chibi');
  });

  it('prefers local loadout when stage ties and local merit exceeds remote merit', () => {
    const local = makeProfile({
      highestClearedStage: 2,
      merit: 260,
      selectedStage: 3,
      selectedMapId: 'guandu',
      ownedRelics: ['golden_steamer'],
      equippedRelics: ['golden_steamer'],
    });
    const remote = makeProfile({
      highestClearedStage: 2,
      merit: 180,
      selectedStage: 1,
      selectedMapId: 'hulaoguan',
      ownedRelics: ['mojin_captain'],
      equippedRelics: ['mojin_captain'],
    });

    const merged = mergeProfiles(local, remote);
    expect(merged.equippedRelics).toEqual(['golden_steamer']);
    expect(merged.selectedStage).toBe(3);
    expect(merged.selectedMapId).toBe('guandu');
  });
});

describe('CloudAccountManager', () => {
  it('registers account, preserves lvbu_drop_auth fields, and immediately uploads guest progress', async () => {
    const storage = createMemoryStorage({
      [AUTH_STORAGE_KEY]: JSON.stringify({ best: 999 }),
    });
    const calls: Array<{ url: string; method: string; auth?: string; body?: unknown }> = [];
    const fetchImpl = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const headers = (init?.headers ?? {}) as Record<string, string>;
      const body = init?.body ? JSON.parse(String(init.body)) : undefined;
      calls.push({ url, method: init?.method ?? 'GET', auth: headers.Authorization, body });

      if (url === '/api/register') {
        return mockJsonResponse(200, {
          token: 'reg-token-1',
          name: '常山子龙',
          best: 0,
          maxLevel: 0,
          games: 0,
        });
      }
      if (url === '/api/zhaoyun/profile' && init?.method === 'POST') {
        return mockJsonResponse(200, {
          ok: true,
          profile: (body as { profile: PlayerProfile }).profile,
          updatedAt: '2026-12-30T06:20:00.000Z',
        });
      }
      return mockJsonResponse(404, { error: 'not found' });
    }) as unknown as typeof fetch;

    const mgr = new CloudAccountManager({
      fetchImpl,
      storage,
      isOnline: () => true,
    });
    const guestProgress = makeProfile({ gold: 240, highestClearedStage: 1, totalMatches: 2 });

    const res = await mgr.register('常山子龙', '123456', guestProgress);

    expect(res.ok).toBe(true);
    expect(res.session?.name).toBe('常山子龙');
    expect(res.updatedAt).toBe('2026-12-30T06:20:00.000Z');
    expect(mgr.getStatus()).toBe('synced');
    expect(calls).toHaveLength(2);
    expect(calls[0].url).toBe('/api/register');
    expect(calls[1].url).toBe('/api/zhaoyun/profile');
    expect(calls[1].method).toBe('POST');
    expect(calls[1].auth).toBe('Bearer reg-token-1');
    expect((calls[1].body as { profile: PlayerProfile }).profile.gold).toBe(240);
    expect(loadAuthSession(storage)?.token).toBe('reg-token-1');
  });

  it('login merges local + remote progress and pushes merged profile back when local contributed', async () => {
    const storage = createMemoryStorage();
    const syncedProfiles: PlayerProfile[] = [];
    const postBodies: PlayerProfile[] = [];

    const remoteProfile = makeProfile({
      gold: 500,
      iron: 12,
      merit: 300,
      highestClearedStage: 3,
      totalWins: 3,
      totalMatches: 4,
      ownedRelics: ['mojin_captain'],
      equippedRelics: ['mojin_captain'],
    });
    const localProfile = makeProfile({
      gold: 180,
      iron: 20,
      merit: 90,
      highestClearedStage: 1,
      totalWins: 1,
      totalMatches: 2,
      ownedRelics: ['golden_steamer'],
      equippedRelics: ['golden_steamer'],
    });

    const fetchImpl = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === '/api/login') {
        return mockJsonResponse(200, { token: 'login-tok', name: '云长', best: 300 });
      }
      if (url === '/api/zhaoyun/profile' && init?.method === 'GET') {
        return mockJsonResponse(200, {
          name: '云长',
          profile: remoteProfile,
          updatedAt: '2026-12-30T05:00:00.000Z',
        });
      }
      if (url === '/api/zhaoyun/profile' && init?.method === 'POST') {
        const parsed = JSON.parse(String(init.body)) as { profile: PlayerProfile };
        postBodies.push(parsed.profile);
        return mockJsonResponse(200, {
          ok: true,
          profile: parsed.profile,
          updatedAt: '2026-12-30T06:30:00.000Z',
        });
      }
      return mockJsonResponse(404, { error: 'not found' });
    }) as unknown as typeof fetch;

    const mgr = new CloudAccountManager({
      fetchImpl,
      storage,
      isOnline: () => true,
      onProfileSync: (p) => syncedProfiles.push(p),
    });

    const res = await mgr.login('云长', 'pass1234', localProfile);

    expect(res.ok).toBe(true);
    expect(res.merged).toBe(true);
    expect(res.profile?.gold).toBe(500);
    expect(res.profile?.iron).toBe(20);
    expect(res.profile?.ownedRelics).toEqual(['golden_steamer', 'mojin_captain']);
    expect(res.profile?.equippedRelics).toEqual(['mojin_captain']);
    expect(postBodies).toHaveLength(1);
    expect(postBodies[0].iron).toBe(20);
    expect(syncedProfiles).toHaveLength(1);
    expect(mgr.getStatus()).toBe('synced');
    expect(mgr.getLastSyncedAt()).toBe('2026-12-30T06:30:00.000Z');
  });

  it('login uploads local profile when remote cloud profile is null', async () => {
    const storage = createMemoryStorage();
    let pushedProfile: PlayerProfile | null = null;

    const fetchImpl = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === '/api/login') {
        return mockJsonResponse(200, { token: 'tok-empty', name: '张飞' });
      }
      if (url === '/api/zhaoyun/profile' && init?.method === 'GET') {
        return mockJsonResponse(200, { name: '张飞', profile: null, updatedAt: null });
      }
      if (url === '/api/zhaoyun/profile' && init?.method === 'POST') {
        pushedProfile = (JSON.parse(String(init.body)) as { profile: PlayerProfile }).profile;
        return mockJsonResponse(200, {
          ok: true,
          profile: pushedProfile,
          updatedAt: '2026-12-30T06:40:00.000Z',
        });
      }
      return mockJsonResponse(404, {});
    }) as unknown as typeof fetch;

    const mgr = new CloudAccountManager({ fetchImpl, storage, isOnline: () => true });
    const local = makeProfile({ gold: 310, highestClearedStage: 2, totalMatches: 3 });

    const res = await mgr.login('张飞', '1234', local);
    expect(res.ok).toBe(true);
    expect(res.merged).toBe(false);
    expect(pushedProfile).not.toBeNull();
    expect(pushedProfile!.gold).toBe(310);
  });

  it('syncOnStartup clears stale session on 401 and emits guest expiration message', async () => {
    const storage = createMemoryStorage();
    saveAuthSession({ name: '过期账号', token: 'expired-tok' }, storage);
    const snapshots: CloudAccountSnapshot[] = [];

    const fetchImpl = vi.fn(async () =>
      mockJsonResponse(401, { error: 'invalid token' }),
    ) as unknown as typeof fetch;

    const mgr = new CloudAccountManager({
      fetchImpl,
      storage,
      isOnline: () => true,
      onStateChange: (s) => snapshots.push(s),
    });

    const res = await mgr.syncOnStartup(createDefaultProfile());

    expect(res.ok).toBe(false);
    expect(res.expired).toBe(true);
    expect(mgr.getSession()).toBeNull();
    expect(mgr.getStatus()).toBe('guest');
    expect(storage.getItem(AUTH_STORAGE_KEY)).toBeNull();
    expect(snapshots[snapshots.length - 1]?.message).toBe('登录已过期，请重新登录');
  });

  it('handles offline mode and network errors gracefully without losing session', async () => {
    const storage = createMemoryStorage();
    saveAuthSession({ name: '诸葛亮', token: 'tok-zhuge' }, storage);

    // file:// offline mode makes zero network calls
    const offlineFetch = vi.fn() as unknown as typeof fetch;
    const offlineMgr = new CloudAccountManager({
      fetchImpl: offlineFetch,
      storage,
      isOnline: () => false,
    });
    const offlineRes = await offlineMgr.syncOnStartup(createDefaultProfile());
    expect(offlineRes.skipped).toBe(true);
    expect(offlineRes.reason).toBe('offline');
    expect(offlineMgr.getStatus()).toBe('offline');
    expect(offlineFetch).not.toHaveBeenCalled();

    // Online mode with fetch throwing falls back to offline cleanly
    const failingFetch = vi.fn(async () => {
      throw new Error('ECONNREFUSED');
    }) as unknown as typeof fetch;
    const netMgr = new CloudAccountManager({
      fetchImpl: failingFetch,
      storage,
      isOnline: () => true,
    });
    const netRes = await netMgr.syncOnStartup(createDefaultProfile());
    expect(netRes.ok).toBe(false);
    expect(netRes.offline).toBe(true);
    expect(netMgr.getStatus()).toBe('offline');
    expect(netMgr.getSession()?.name).toBe('诸葛亮');
  });

  it('debounces rapid schedulePush mutations into a single cloud POST', async () => {
    vi.useFakeTimers();
    const storage = createMemoryStorage();
    saveAuthSession({ name: '马超', token: 'tok-mc' }, storage);

    const posted: PlayerProfile[] = [];
    const fetchImpl = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body)) as { profile: PlayerProfile };
      posted.push(body.profile);
      return mockJsonResponse(200, {
        ok: true,
        profile: body.profile,
        updatedAt: '2026-12-30T07:00:00.000Z',
      });
    }) as unknown as typeof fetch;

    const mgr = new CloudAccountManager({ fetchImpl, storage, isOnline: () => true });

    mgr.schedulePush(makeProfile({ gold: 100 }), 600);
    await vi.advanceTimersByTimeAsync(200);
    mgr.schedulePush(makeProfile({ gold: 150 }), 600);
    await vi.advanceTimersByTimeAsync(200);
    mgr.schedulePush(makeProfile({ gold: 225 }), 600);

    expect(posted).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(600);

    expect(posted).toHaveLength(1);
    expect(posted[0].gold).toBe(225);
    expect(mgr.getStatus()).toBe('synced');
  });

  it('pullNow fetches and adopts cloud profile cleanly', async () => {
    const storage = createMemoryStorage();
    saveAuthSession({ name: '黄忠', token: 'tok-hz' }, storage);
    const remote = makeProfile({
      gold: 777,
      iron: 33,
      highestClearedStage: 5,
      selectedStage: 6,
      totalWins: 5,
      totalMatches: 6,
    });

    const fetchImpl = vi.fn(async () =>
      mockJsonResponse(200, {
        name: '黄忠',
        profile: remote,
        updatedAt: '2026-12-30T07:10:00.000Z',
      }),
    ) as unknown as typeof fetch;

    let synced: PlayerProfile | null = null;
    const mgr = new CloudAccountManager({
      fetchImpl,
      storage,
      isOnline: () => true,
      onProfileSync: (p) => {
        synced = p;
      },
    });

    const res = await mgr.pullNow(createDefaultProfile());
    expect(res.ok).toBe(true);
    expect(res.profile?.gold).toBe(777);
    expect(synced).not.toBeNull();
    expect(synced!.highestClearedStage).toBe(5);
  });

  it('logout clears auth session, calls /api/logout best-effort, and preserves local save', async () => {
    const storage = createMemoryStorage();
    saveProfile(makeProfile({ gold: 444, highestClearedStage: 2, totalMatches: 3 }), storage);
    saveAuthSession({ name: '周瑜', token: 'tok-zy' }, storage);

    let logoutHeader: string | undefined;
    const fetchImpl = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input) === '/api/logout') {
        logoutHeader = (init?.headers as Record<string, string>)?.Authorization;
        return mockJsonResponse(200, { ok: true });
      }
      return mockJsonResponse(404, {});
    }) as unknown as typeof fetch;

    const mgr = new CloudAccountManager({ fetchImpl, storage, isOnline: () => true });
    await mgr.logout();

    expect(logoutHeader).toBe('Bearer tok-zy');
    expect(mgr.getSession()).toBeNull();
    expect(mgr.getStatus()).toBe('guest');
    expect(storage.getItem(AUTH_STORAGE_KEY)).toBeNull();
    // Local profile intact!
    expect(loadProfile(storage).gold).toBe(444);
  });

  it('login adopts remote profile directly without redundant POST when local is a fresh guest', async () => {
    const storage = createMemoryStorage();
    let postCount = 0;
    const remote = makeProfile({ gold: 320, highestClearedStage: 2, totalWins: 2, totalMatches: 3 });

    const fetchImpl = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === '/api/login') {
        return mockJsonResponse(200, { token: 'tok-fresh', name: '姜维' });
      }
      if (url === '/api/zhaoyun/profile' && init?.method === 'GET') {
        return mockJsonResponse(200, {
          name: '姜维',
          profile: remote,
          updatedAt: '2026-12-30T08:00:00.000Z',
        });
      }
      if (url === '/api/zhaoyun/profile' && init?.method === 'POST') {
        postCount++;
        return mockJsonResponse(200, { ok: true, profile: remote, updatedAt: '2026-12-30T08:01:00.000Z' });
      }
      return mockJsonResponse(404, {});
    }) as unknown as typeof fetch;

    const mgr = new CloudAccountManager({ fetchImpl, storage, isOnline: () => true });
    const res = await mgr.login('姜维', '1234', createDefaultProfile());

    expect(res.ok).toBe(true);
    expect(res.merged).toBe(false);
    expect(res.profile?.gold).toBe(320);
    expect(postCount).toBe(0);
    expect(mgr.getStatus()).toBe('synced');
  });

  it('pushNow clears expired session on 401 and register surfaces server 400 errors', async () => {
    const storage = createMemoryStorage();
    saveAuthSession({ name: '老将', token: 'bad-tok' }, storage);

    const fetchImpl = vi.fn(async (input: RequestInfo | URL) => {
      if (String(input) === '/api/zhaoyun/profile') {
        return mockJsonResponse(401, { error: 'token expired' });
      }
      if (String(input) === '/api/register') {
        return mockJsonResponse(400, { error: '该昵称已被占用' });
      }
      return mockJsonResponse(404, {});
    }) as unknown as typeof fetch;

    const mgr = new CloudAccountManager({ fetchImpl, storage, isOnline: () => true });
    const pushRes = await mgr.pushNow(makeProfile({ gold: 200 }));

    expect(pushRes.ok).toBe(false);
    expect(pushRes.expired).toBe(true);
    expect(mgr.getSession()).toBeNull();
    expect(mgr.getStatus()).toBe('guest');
    expect(storage.getItem(AUTH_STORAGE_KEY)).toBeNull();

    const regRes = await mgr.register('重复名', '1234', createDefaultProfile());
    expect(regRes.ok).toBe(false);
    expect(regRes.error).toBe('该昵称已被占用');
  });

  it('logout still succeeds locally even if /api/logout network request fails', async () => {
    const storage = createMemoryStorage();
    saveAuthSession({ name: '陆逊', token: 'tok-lx' }, storage);

    const fetchImpl = vi.fn(async () => {
      throw new Error('offline');
    }) as unknown as typeof fetch;

    const mgr = new CloudAccountManager({ fetchImpl, storage, isOnline: () => true });
    await expect(mgr.logout()).resolves.toBeUndefined();
    expect(mgr.getSession()).toBeNull();
    expect(mgr.getStatus()).toBe('guest');
    expect(storage.getItem(AUTH_STORAGE_KEY)).toBeNull();
  });
});
