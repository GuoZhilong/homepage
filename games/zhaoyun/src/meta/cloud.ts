import {
  INITIAL_GOLD,
  INITIAL_IRON,
  sanitizeProfileData,
  type MapRecord,
  type PlayerProfile,
} from './profile';

export { sanitizeProfileData };

export const AUTH_STORAGE_KEY = 'lvbu_drop_auth';

export interface AuthSession {
  name: string;
  token: string;
  best?: number;
  maxLevel?: number;
  games?: number;
}

export type SyncStatus = 'guest' | 'syncing' | 'synced' | 'offline' | 'error';

export interface CloudAccountSnapshot {
  session: AuthSession | null;
  status: SyncStatus;
  lastSyncedAt: string | null;
  online: boolean;
  message: string | null;
}

export interface AuthActionResult {
  ok: boolean;
  error?: string;
  warning?: string;
  session?: AuthSession;
  profile?: PlayerProfile;
  merged?: boolean;
  updatedAt?: string | null;
}

export interface SyncStartupResult {
  ok: boolean;
  skipped?: boolean;
  reason?: 'guest' | 'offline';
  expired?: boolean;
  offline?: boolean;
  error?: string;
  profile?: PlayerProfile;
  changed?: boolean;
  merged?: boolean;
  updatedAt?: string | null;
}

export interface PushResult {
  ok: boolean;
  expired?: boolean;
  offline?: boolean;
  error?: string;
  updatedAt?: string | null;
}

export interface PullResult {
  ok: boolean;
  empty?: boolean;
  expired?: boolean;
  offline?: boolean;
  error?: string;
  profile?: PlayerProfile | null;
  merged?: boolean;
  updatedAt?: string | null;
}

export interface CloudAccountOptions {
  fetchImpl?: typeof fetch;
  storage?: Storage;
  isOnline?: () => boolean;
  apiBase?: string;
  onStateChange?: (snapshot: CloudAccountSnapshot) => void;
  onProfileSync?: (
    profile: PlayerProfile,
    meta: { source: 'startup' | 'login' | 'pull'; merged: boolean; updatedAt: string | null },
  ) => void;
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

function defaultIsOnline(): boolean {
  try {
    if (typeof window !== 'undefined' && window.location) {
      const proto = window.location.protocol;
      return proto === 'http:' || proto === 'https:';
    }
  } catch {
    // ignore
  }
  return false;
}

function defaultFetchImpl(): typeof fetch | null {
  try {
    if (typeof globalThis !== 'undefined' && typeof globalThis.fetch === 'function') {
      return globalThis.fetch.bind(globalThis);
    }
  } catch {
    // ignore
  }
  return null;
}

export function loadAuthSession(storage?: Storage): AuthSession | null {
  const store = resolveStorage(storage);
  if (!store) return null;
  try {
    const raw = store.getItem(AUTH_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    const rec = parsed as Record<string, unknown>;
    const name = typeof rec.name === 'string' ? rec.name.trim() : '';
    const token = typeof rec.token === 'string' ? rec.token.trim() : '';
    if (!name || !token) return null;
    const session: AuthSession = { name, token };
    if (typeof rec.best === 'number' && Number.isFinite(rec.best)) session.best = rec.best;
    if (typeof rec.maxLevel === 'number' && Number.isFinite(rec.maxLevel)) {
      session.maxLevel = rec.maxLevel;
    }
    if (typeof rec.games === 'number' && Number.isFinite(rec.games)) session.games = rec.games;
    return session;
  } catch {
    return null;
  }
}

export function saveAuthSession(session: AuthSession, storage?: Storage): void {
  const store = resolveStorage(storage);
  if (!store) return;
  try {
    let existing: Record<string, unknown> = {};
    try {
      const raw = store.getItem(AUTH_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as unknown;
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          existing = { ...(parsed as Record<string, unknown>) };
        }
      }
    } catch {
      existing = {};
    }

    const next: Record<string, unknown> = {
      ...existing,
      name: session.name,
      token: session.token,
    };
    if (typeof session.best === 'number' && Number.isFinite(session.best)) {
      next.best = session.best;
    }
    if (typeof session.maxLevel === 'number' && Number.isFinite(session.maxLevel)) {
      next.maxLevel = session.maxLevel;
    }
    if (typeof session.games === 'number' && Number.isFinite(session.games)) {
      next.games = session.games;
    }
    store.setItem(AUTH_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // 忽略配额或受限存储异常
  }
}

export function clearAuthSession(storage?: Storage): void {
  const store = resolveStorage(storage);
  if (!store) return;
  try {
    store.removeItem(AUTH_STORAGE_KEY);
  } catch {
    // 忽略受限存储异常
  }
}

export function isFreshGuestProfile(profile: PlayerProfile): boolean {
  return (
    profile.totalMatches === 0 &&
    profile.highestClearedStage === 0 &&
    profile.merit === 0 &&
    profile.ownedRelics.length === 0 &&
    Object.keys(profile.weaponInventory).length === 0 &&
    profile.gold === INITIAL_GOLD &&
    profile.iron === INITIAL_IRON
  );
}

function unionStringArrays(a: readonly string[], b: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of a) {
    if (!seen.has(item)) {
      seen.add(item);
      out.push(item);
    }
  }
  for (const item of b) {
    if (!seen.has(item)) {
      seen.add(item);
      out.push(item);
    }
  }
  return out;
}

export function mergeProfiles(local: PlayerProfile, remote: PlayerProfile): PlayerProfile {
  const a = sanitizeProfileData(local);
  const b = sanitizeProfileData(remote);

  if (isFreshGuestProfile(a)) return b;
  if (isFreshGuestProfile(b)) return a;

  const highestClearedStage = Math.max(a.highestClearedStage, b.highestClearedStage);
  const merit = Math.max(a.merit, b.merit);
  const totalWins = Math.max(a.totalWins, b.totalWins);
  const totalMatches = Math.max(totalWins, Math.max(a.totalMatches, b.totalMatches));
  const gold = Math.max(a.gold, b.gold);
  const iron = Math.max(a.iron, b.iron);

  const ownedRelics = unionStringArrays(a.ownedRelics, b.ownedRelics);
  const seenUnlocks = unionStringArrays(a.seenUnlocks, b.seenUnlocks);
  const discoveredHeroes = unionStringArrays(a.discoveredHeroes, b.discoveredHeroes);
  const discoveredBosses = unionStringArrays(a.discoveredBosses, b.discoveredBosses);

  const weaponInventory: Record<string, number> = { ...a.weaponInventory };
  for (const [wid, lv] of Object.entries(b.weaponInventory)) {
    weaponInventory[wid] = Math.max(weaponInventory[wid] ?? 0, lv);
  }

  const mapRecords: Record<string, MapRecord> = {};
  const mapIds = new Set([...Object.keys(a.mapRecords), ...Object.keys(b.mapRecords)]);
  for (const mapId of mapIds) {
    const ra = a.mapRecords[mapId];
    const rb = b.mapRecords[mapId];
    const bestWave = Math.max(ra?.bestWave ?? 0, rb?.bestWave ?? 0);
    const wins = Math.max(ra?.wins ?? 0, rb?.wins ?? 0);
    const plays = Math.max(wins, Math.max(ra?.plays ?? 0, rb?.plays ?? 0));
    mapRecords[mapId] = { bestWave, wins, plays };
  }

  const preferRemote =
    b.highestClearedStage > a.highestClearedStage ||
    (b.highestClearedStage === a.highestClearedStage && b.merit >= a.merit);
  const primary = preferRemote ? b : a;

  return sanitizeProfileData({
    version: 1,
    gold,
    iron,
    merit,
    totalWins,
    totalMatches,
    selectedMapId: primary.selectedMapId,
    highestClearedStage,
    selectedStage: primary.selectedStage,
    seenUnlocks,
    tutorialSeen: a.tutorialSeen || b.tutorialSeen,
    mapRecords,
    ownedRelics,
    equippedRelics: primary.equippedRelics,
    weaponInventory,
    equippedWeapons: primary.equippedWeapons,
    discoveredHeroes,
    discoveredBosses,
  });
}

function canonicalStringRecord(rec: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const k of Object.keys(rec).sort()) {
    out[k] = rec[k];
  }
  return out;
}

function canonicalNumberRecord(rec: Record<string, number>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const k of Object.keys(rec).sort()) {
    out[k] = rec[k];
  }
  return out;
}

function canonicalMapRecords(rec: Record<string, MapRecord>): Record<string, MapRecord> {
  const out: Record<string, MapRecord> = {};
  for (const k of Object.keys(rec).sort()) {
    const r = rec[k];
    out[k] = { bestWave: r.bestWave, wins: r.wins, plays: r.plays };
  }
  return out;
}

export function areProfilesEqual(a: PlayerProfile, b: PlayerProfile): boolean {
  const normA = {
    ...a,
    seenUnlocks: [...a.seenUnlocks].sort(),
    ownedRelics: [...a.ownedRelics].sort(),
    equippedRelics: [...a.equippedRelics],
    discoveredHeroes: [...a.discoveredHeroes].sort(),
    discoveredBosses: [...a.discoveredBosses].sort(),
    weaponInventory: canonicalNumberRecord(a.weaponInventory),
    equippedWeapons: canonicalStringRecord(a.equippedWeapons),
    mapRecords: canonicalMapRecords(a.mapRecords),
  };
  const normB = {
    ...b,
    seenUnlocks: [...b.seenUnlocks].sort(),
    ownedRelics: [...b.ownedRelics].sort(),
    equippedRelics: [...b.equippedRelics],
    discoveredHeroes: [...b.discoveredHeroes].sort(),
    discoveredBosses: [...b.discoveredBosses].sort(),
    weaponInventory: canonicalNumberRecord(b.weaponInventory),
    equippedWeapons: canonicalStringRecord(b.equippedWeapons),
    mapRecords: canonicalMapRecords(b.mapRecords),
  };
  return JSON.stringify(normA) === JSON.stringify(normB);
}

export function formatSyncTime(iso: string | null): string {
  if (!iso) return '尚未同步';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '尚未同步';
  const hh = String(dt.getHours()).padStart(2, '0');
  const mm = String(dt.getMinutes()).padStart(2, '0');
  const ss = String(dt.getSeconds()).padStart(2, '0');
  return `${hh}:${mm}:${ss}`;
}

interface JsonResponse {
  status: number;
  ok: boolean;
  data: Record<string, unknown>;
}

export class CloudAccountManager {
  private readonly fetchImpl: typeof fetch | null;
  private readonly storage: Storage | undefined;
  private readonly isOnlineFn: () => boolean;
  private readonly apiBase: string;
  private readonly onProfileSync?: CloudAccountOptions['onProfileSync'];
  private readonly listeners = new Set<(snapshot: CloudAccountSnapshot) => void>();

  private session: AuthSession | null;
  private status: SyncStatus;
  private lastSyncedAt: string | null = null;
  private message: string | null = null;
  private pushTimer: ReturnType<typeof setTimeout> | null = null;
  private pendingProfile: PlayerProfile | null = null;
  private pushGen = 0;

  constructor(options: CloudAccountOptions = {}) {
    this.fetchImpl = options.fetchImpl ?? defaultFetchImpl();
    this.storage = options.storage;
    this.isOnlineFn = options.isOnline ?? defaultIsOnline;
    this.apiBase = (options.apiBase ?? '').replace(/\/+$/, '');
    this.onProfileSync = options.onProfileSync;
    if (options.onStateChange) {
      this.listeners.add(options.onStateChange);
    }

    this.session = loadAuthSession(this.storage);
    const online = this.isOnlineFn();
    this.status = !this.session ? 'guest' : online ? 'synced' : 'offline';
  }

  getSession(): AuthSession | null {
    return this.session ? { ...this.session } : null;
  }

  getStatus(): SyncStatus {
    return this.status;
  }

  getLastSyncedAt(): string | null {
    return this.lastSyncedAt;
  }

  isOnlineMode(): boolean {
    return this.isOnlineFn();
  }

  getSnapshot(): CloudAccountSnapshot {
    return {
      session: this.getSession(),
      status: this.status,
      lastSyncedAt: this.lastSyncedAt,
      online: this.isOnlineFn(),
      message: this.message,
    };
  }

  subscribe(listener: (snapshot: CloudAccountSnapshot) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(): void {
    const snap = this.getSnapshot();
    for (const listener of this.listeners) {
      try {
        listener(snap);
      } catch {
        // 避免监听者异常中断同步流程
      }
    }
  }

  private setState(status: SyncStatus, message: string | null = this.message): void {
    this.status = status;
    this.message = message;
    this.emit();
  }

  private handleSessionExpired(): void {
    this.cancelScheduledPush();
    clearAuthSession(this.storage);
    this.session = null;
    this.lastSyncedAt = null;
    this.setState('guest', '登录已过期，请重新登录');
  }

  private async requestJson(
    path: string,
    options: { method: 'GET' | 'POST'; body?: unknown; token?: string | null },
  ): Promise<JsonResponse> {
    if (!this.fetchImpl) {
      throw new Error('fetch unavailable');
    }
    const headers: Record<string, string> = {};
    if (options.body !== undefined) {
      headers['Content-Type'] = 'application/json';
    }
    if (options.token) {
      headers.Authorization = `Bearer ${options.token}`;
    }
    const res = await this.fetchImpl(`${this.apiBase}${path}`, {
      method: options.method,
      headers,
      ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
    });
    let data: Record<string, unknown> = {};
    try {
      const parsed = (await res.json()) as unknown;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        data = parsed as Record<string, unknown>;
      }
    } catch {
      data = {};
    }
    return { status: res.status, ok: res.ok, data };
  }

  private extractSessionFromAuthPayload(data: Record<string, unknown>, fallbackName: string): AuthSession | null {
    const token = typeof data.token === 'string' ? data.token.trim() : '';
    const name = typeof data.name === 'string' && data.name.trim() ? data.name.trim() : fallbackName;
    if (!token || !name) return null;
    const session: AuthSession = { name, token };
    if (typeof data.best === 'number' && Number.isFinite(data.best)) session.best = data.best;
    if (typeof data.maxLevel === 'number' && Number.isFinite(data.maxLevel)) {
      session.maxLevel = data.maxLevel;
    }
    if (typeof data.games === 'number' && Number.isFinite(data.games)) session.games = data.games;
    return session;
  }

  async register(
    name: string,
    pass: string,
    currentLocalProfile: PlayerProfile,
  ): Promise<AuthActionResult> {
    const trimmedName = name.trim();
    if (!trimmedName || trimmedName.length > 12) {
      return { ok: false, error: '昵称需为 1–12 个字' };
    }
    if (pass.length < 4 || pass.length > 32) {
      return { ok: false, error: '密码需为 4–32 位' };
    }
    if (!this.isOnlineFn()) {
      return { ok: false, error: '当前为离线本地模式，请通过网站访问后注册' };
    }

    let res: JsonResponse;
    try {
      res = await this.requestJson('/api/register', {
        method: 'POST',
        body: { name: trimmedName, pass },
      });
    } catch {
      return { ok: false, error: '网络连接失败，请稍后重试' };
    }

    if (!res.ok) {
      const errMsg = typeof res.data.error === 'string' ? res.data.error : '注册失败，请稍后重试';
      return { ok: false, error: errMsg };
    }

    const session = this.extractSessionFromAuthPayload(res.data, trimmedName);
    if (!session) {
      return { ok: false, error: '服务器返回异常，请稍后重试' };
    }

    saveAuthSession(session, this.storage);
    this.session = session;
    const cleanLocal = sanitizeProfileData(currentLocalProfile);
    const pushRes = await this.pushNow(cleanLocal);

    return {
      ok: true,
      session: this.getSession()!,
      profile: cleanLocal,
      merged: false,
      updatedAt: pushRes.updatedAt ?? null,
      ...(pushRes.ok ? {} : { warning: '账号已创建，首次同步暂未完成，稍后将自动重试' }),
    };
  }

  async login(
    name: string,
    pass: string,
    currentLocalProfile: PlayerProfile,
  ): Promise<AuthActionResult> {
    const trimmedName = name.trim();
    if (!trimmedName || trimmedName.length > 12) {
      return { ok: false, error: '请输入 1–12 字昵称' };
    }
    if (pass.length < 4 || pass.length > 32) {
      return { ok: false, error: '请输入 4–32 位密码' };
    }
    if (!this.isOnlineFn()) {
      return { ok: false, error: '当前为离线本地模式，请通过网站访问后登录' };
    }

    let res: JsonResponse;
    try {
      res = await this.requestJson('/api/login', {
        method: 'POST',
        body: { name: trimmedName, pass },
      });
    } catch {
      return { ok: false, error: '网络连接失败，请稍后重试' };
    }

    if (!res.ok) {
      const errMsg =
        typeof res.data.error === 'string' ? res.data.error : '登录失败，请检查昵称或密码';
      return { ok: false, error: errMsg };
    }

    const session = this.extractSessionFromAuthPayload(res.data, trimmedName);
    if (!session) {
      return { ok: false, error: '服务器返回异常，请稍后重试' };
    }

    saveAuthSession(session, this.storage);
    this.session = session;
    this.setState('syncing', null);

    const cleanLocal = sanitizeProfileData(currentLocalProfile);
    let getRes: JsonResponse;
    try {
      getRes = await this.requestJson('/api/zhaoyun/profile', {
        method: 'GET',
        token: session.token,
      });
    } catch {
      this.setState('offline', '已登录，但暂时无法读取云端存档');
      return {
        ok: true,
        session: this.getSession()!,
        profile: cleanLocal,
        merged: false,
        updatedAt: null,
        warning: '已登录，但暂时无法读取云端存档',
      };
    }

    if (getRes.status === 401) {
      this.handleSessionExpired();
      return { ok: false, error: '登录已过期，请重新登录' };
    }

    if (!getRes.ok) {
      const errMsg = typeof getRes.data.error === 'string' ? getRes.data.error : '云端存档读取失败';
      this.setState('error', errMsg);
      return {
        ok: true,
        session: this.getSession()!,
        profile: cleanLocal,
        merged: false,
        updatedAt: null,
        warning: errMsg,
      };
    }

    const remoteRaw = getRes.data.profile;
    const remoteUpdatedAt = typeof getRes.data.updatedAt === 'string' ? getRes.data.updatedAt : null;

    if (remoteRaw === null || remoteRaw === undefined) {
      const pushRes = await this.pushNow(cleanLocal);
      const finalUpdatedAt = pushRes.updatedAt ?? remoteUpdatedAt;
      this.onProfileSync?.(cleanLocal, {
        source: 'login',
        merged: false,
        updatedAt: finalUpdatedAt,
      });
      return {
        ok: true,
        session: this.getSession()!,
        profile: cleanLocal,
        merged: false,
        updatedAt: finalUpdatedAt,
      };
    }

    const cleanRemote = sanitizeProfileData(remoteRaw);
    const mergedProfile = mergeProfiles(cleanLocal, cleanRemote);
    const localContributed = !areProfilesEqual(mergedProfile, cleanRemote);
    const merged =
      !isFreshGuestProfile(cleanLocal) &&
      !isFreshGuestProfile(cleanRemote) &&
      (!areProfilesEqual(mergedProfile, cleanLocal) || localContributed);

    let finalUpdatedAt = remoteUpdatedAt;
    if (localContributed) {
      const pushRes = await this.pushNow(mergedProfile);
      if (pushRes.updatedAt) finalUpdatedAt = pushRes.updatedAt;
    } else {
      this.lastSyncedAt = remoteUpdatedAt ?? new Date().toISOString();
      this.setState('synced', null);
    }

    this.onProfileSync?.(mergedProfile, {
      source: 'login',
      merged,
      updatedAt: finalUpdatedAt,
    });

    return {
      ok: true,
      session: this.getSession()!,
      profile: mergedProfile,
      merged,
      updatedAt: finalUpdatedAt,
    };
  }

  async syncOnStartup(currentLocalProfile: PlayerProfile): Promise<SyncStartupResult> {
    if (!this.session) {
      this.setState('guest', null);
      return { ok: false, skipped: true, reason: 'guest' };
    }
    if (!this.isOnlineFn()) {
      this.setState('offline', '当前为离线本地模式');
      return { ok: false, skipped: true, reason: 'offline' };
    }

    const token = this.session.token;
    this.setState('syncing', null);

    let getRes: JsonResponse;
    try {
      getRes = await this.requestJson('/api/zhaoyun/profile', {
        method: 'GET',
        token,
      });
    } catch {
      this.setState('offline', '无法连接云端，已使用本地存档');
      return { ok: false, offline: true, error: '无法连接云端，已使用本地存档' };
    }

    if (getRes.status === 401) {
      this.handleSessionExpired();
      return { ok: false, expired: true, error: '登录已过期，请重新登录' };
    }

    if (!getRes.ok) {
      const errMsg = typeof getRes.data.error === 'string' ? getRes.data.error : '云端同步失败';
      this.setState('offline', errMsg);
      return { ok: false, offline: true, error: errMsg };
    }

    const cleanLocal = sanitizeProfileData(currentLocalProfile);
    const remoteRaw = getRes.data.profile;
    const remoteUpdatedAt = typeof getRes.data.updatedAt === 'string' ? getRes.data.updatedAt : null;

    if (remoteRaw === null || remoteRaw === undefined) {
      const pushRes = await this.pushNow(cleanLocal);
      return {
        ok: true,
        profile: cleanLocal,
        changed: false,
        merged: false,
        updatedAt: pushRes.updatedAt ?? remoteUpdatedAt,
      };
    }

    const cleanRemote = sanitizeProfileData(remoteRaw);
    const finalProfile = mergeProfiles(cleanLocal, cleanRemote);
    const changed = !areProfilesEqual(finalProfile, cleanLocal);
    const remoteNeedsUpdate = !areProfilesEqual(finalProfile, cleanRemote);
    const merged =
      !isFreshGuestProfile(cleanLocal) &&
      !isFreshGuestProfile(cleanRemote) &&
      (changed || remoteNeedsUpdate);

    let finalUpdatedAt = remoteUpdatedAt;
    if (remoteNeedsUpdate) {
      const pushRes = await this.pushNow(finalProfile);
      if (pushRes.updatedAt) finalUpdatedAt = pushRes.updatedAt;
    } else {
      this.lastSyncedAt = remoteUpdatedAt ?? new Date().toISOString();
      this.setState('synced', null);
    }

    if (changed) {
      this.onProfileSync?.(finalProfile, {
        source: 'startup',
        merged,
        updatedAt: finalUpdatedAt,
      });
    }

    return {
      ok: true,
      profile: finalProfile,
      changed,
      merged,
      updatedAt: finalUpdatedAt,
    };
  }

  async pushNow(profile: PlayerProfile): Promise<PushResult> {
    this.cancelScheduledPush();
    if (!this.session) {
      this.setState('guest', null);
      return { ok: false, error: '未登录' };
    }
    if (!this.isOnlineFn()) {
      this.setState('offline', '当前为离线本地模式');
      return { ok: false, offline: true, error: '当前为离线本地模式' };
    }

    const token = this.session.token;
    const gen = ++this.pushGen;
    const cleanProfile = sanitizeProfileData(profile);
    this.setState('syncing', null);

    let res: JsonResponse;
    try {
      res = await this.requestJson('/api/zhaoyun/profile', {
        method: 'POST',
        token,
        body: { profile: cleanProfile },
      });
    } catch {
      if (gen === this.pushGen) {
        this.setState('offline', '网络异常，进度已保存在本地');
      }
      return { ok: false, offline: true, error: '网络异常，进度已保存在本地' };
    }

    if (res.status === 401) {
      this.handleSessionExpired();
      return { ok: false, expired: true, error: '登录已过期，请重新登录' };
    }

    if (!res.ok) {
      const errMsg = typeof res.data.error === 'string' ? res.data.error : '云端保存失败';
      if (gen === this.pushGen) {
        this.setState('error', errMsg);
      }
      return { ok: false, error: errMsg };
    }

    const updatedAt =
      typeof res.data.updatedAt === 'string' ? res.data.updatedAt : new Date().toISOString();
    if (gen === this.pushGen) {
      this.lastSyncedAt = updatedAt;
      this.setState('synced', null);
    }
    return { ok: true, updatedAt };
  }

  schedulePush(profile: PlayerProfile, delayMs = 600): void {
    if (!this.session) return;
    if (!this.isOnlineFn()) {
      this.setState('offline', '当前为离线本地模式');
      return;
    }

    this.pendingProfile = sanitizeProfileData(profile);
    if (this.pushTimer !== null) {
      clearTimeout(this.pushTimer);
      this.pushTimer = null;
    }
    this.pushTimer = setTimeout(() => {
      this.pushTimer = null;
      const toPush = this.pendingProfile;
      this.pendingProfile = null;
      if (toPush && this.session) {
        void this.pushNow(toPush);
      }
    }, Math.max(0, delayMs));
  }

  cancelScheduledPush(): void {
    if (this.pushTimer !== null) {
      clearTimeout(this.pushTimer);
      this.pushTimer = null;
    }
    this.pendingProfile = null;
  }

  flushPendingPush(): void {
    if (!this.pendingProfile || !this.session) return;
    const toPush = this.pendingProfile;
    this.cancelScheduledPush();
    void this.pushNow(toPush);
  }

  async pullNow(currentLocalProfile?: PlayerProfile): Promise<PullResult> {
    this.cancelScheduledPush();
    if (!this.session) {
      this.setState('guest', null);
      return { ok: false, error: '未登录' };
    }
    if (!this.isOnlineFn()) {
      this.setState('offline', '当前为离线本地模式');
      return { ok: false, offline: true, error: '当前为离线本地模式' };
    }

    const token = this.session.token;
    this.setState('syncing', null);

    let res: JsonResponse;
    try {
      res = await this.requestJson('/api/zhaoyun/profile', {
        method: 'GET',
        token,
      });
    } catch {
      this.setState('offline', '无法连接云端，请稍后重试');
      return { ok: false, offline: true, error: '无法连接云端，请稍后重试' };
    }

    if (res.status === 401) {
      this.handleSessionExpired();
      return { ok: false, expired: true, error: '登录已过期，请重新登录' };
    }

    if (!res.ok) {
      const errMsg = typeof res.data.error === 'string' ? res.data.error : '拉取云端存档失败';
      this.setState('error', errMsg);
      return { ok: false, error: errMsg };
    }

    const remoteRaw = res.data.profile;
    const updatedAt = typeof res.data.updatedAt === 'string' ? res.data.updatedAt : null;

    if (remoteRaw === null || remoteRaw === undefined) {
      this.setState('synced', '云端暂无存档');
      return { ok: true, empty: true, profile: null, updatedAt };
    }

    const cleanRemote = sanitizeProfileData(remoteRaw);
    const cleanLocal = currentLocalProfile ? sanitizeProfileData(currentLocalProfile) : null;
    const finalProfile = cleanLocal ? mergeProfiles(cleanLocal, cleanRemote) : cleanRemote;
    const merged = Boolean(
      cleanLocal &&
        !isFreshGuestProfile(cleanLocal) &&
        !isFreshGuestProfile(cleanRemote) &&
        (!areProfilesEqual(finalProfile, cleanLocal) || !areProfilesEqual(finalProfile, cleanRemote)),
    );

    this.lastSyncedAt = updatedAt ?? new Date().toISOString();
    this.setState('synced', null);
    this.onProfileSync?.(finalProfile, {
      source: 'pull',
      merged,
      updatedAt: this.lastSyncedAt,
    });

    return {
      ok: true,
      empty: false,
      profile: finalProfile,
      merged,
      updatedAt: this.lastSyncedAt,
    };
  }

  async logout(): Promise<void> {
    this.cancelScheduledPush();
    const token = this.session?.token ?? null;
    clearAuthSession(this.storage);
    this.session = null;
    this.lastSyncedAt = null;
    this.setState('guest', null);

    if (token && this.isOnlineFn()) {
      try {
        await this.requestJson('/api/logout', { method: 'POST', token });
      } catch {
        // 登出接口最佳努力调用，网络异常不影响本地退出
      }
    }
  }
}
