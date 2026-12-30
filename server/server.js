/* ============================================================
 * LOVE2000 小游戏后端服务（合成大吕布·掉落版 / 赵云与阿斗）
 * 零依赖（无需 npm install），要求 Node.js >= 18
 *
 *   启动:  node server.js
 *   端口:  默认 8080，可用环境变量 PORT 覆盖
 *   数据:  默认同目录 users.json，可用环境变量 DB_FILE 覆盖
 *   页面:  托管仓库根目录的 index.html（主页）+ 游戏页面（白名单）
 *
 * API:
 *   POST /api/register        {name, pass}         → {name, token, best, maxLevel, games, hasZhaoyunSave}
 *                                                  （昵称全局唯一 = 账号用户名）
 *   POST /api/login           {name, pass}         → {name, token, best, maxLevel, games, hasZhaoyunSave}
 *   GET  /api/me              (Authorization)      → {name, best, maxLevel, games, hasZhaoyunSave}
 *   POST /api/save            (Authorization)      → {best, maxLevel, games, rank}
 *                             {score, maxLevel, games}
 *   POST /api/logout          (Authorization)      → {ok:true}
 *   GET  /api/leaderboard     (Authorization 可选) → {top:[...], me:{rank,...}|null}
 *   POST /api/autosave        (Authorization)      → {ok:true}   自动存档槽
 *                             {snapshot:{score,dropsCount,curIdx,nextIdx,lvbuCount,pieces}}
 *   POST /api/manualsave      (Authorization)      → {ok:true}   手动存档槽（同结构）
 *   GET  /api/snapshots       (Authorization)      → {auto, manual}
 *   POST /api/snapshot/clear  (Authorization)      → {ok:true}   {slot:'auto'|'manual'|'all'}
 *   GET  /api/zhaoyun/profile (Authorization)      → {name, profile, updatedAt}
 *   POST /api/zhaoyun/profile (Authorization)      → {ok:true, profile, updatedAt}
 *                             {profile: PlayerProfile}
 * ============================================================ */
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const DEFAULT_HOST = '127.0.0.1';
const DEFAULT_PORT = 8080;
const STATIC_DIR = path.resolve(__dirname, '..');
// 允许托管的静态页面白名单（防路径穿越）
const STATIC_PAGES = {
  '/': 'index.html',
  '/index.html': 'index.html',
  '/游戏导览.html': '游戏导览.html',
  '/合成大吕布-掉落版.html': '合成大吕布-掉落版.html',
  '/合成大吕布.html': '合成大吕布.html',
  '/赵云与阿斗.html': '赵云与阿斗.html',
  '/箭头逃脱.html': '箭头逃脱.html',
};
const MAX_BODY = 64 * 1024;                 // 请求体上限 64 KB
const SESSION_TTL = 30 * 24 * 3600 * 1000;  // 登录令牌 30 天有效
const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

/* ---------- 通用工具 ---------- */
const hasOwn = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);
const hash = (pass, salt) => crypto.scryptSync(pass, salt, 32).toString('hex');
const genToken = () => crypto.randomBytes(24).toString('hex');
const nowStr = () => new Date().toISOString();

function send(res, code, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(body);
}
const bad = (res, msg) => send(res, 400, { error: msg });

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    let settled = false;
    const chunks = [];
    req.on('data', c => {
      if (settled) return;
      size += c.length;
      if (size > MAX_BODY) {
        settled = true;
        reject(new Error('请求体过大'));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => {
      if (settled) return;
      settled = true;
      try {
        const parsed = chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {};
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          reject(new Error('JSON 格式错误'));
          return;
        }
        resolve(parsed);
      } catch (e) {
        reject(new Error('JSON 格式错误'));
      }
    });
    req.on('error', err => {
      if (settled) return;
      settled = true;
      reject(err);
    });
  });
}

// 校验单局中途快照：{score, dropsCount, curIdx, nextIdx, lvbuCount, pieces:[{lvl,x,y}]}
function validSnapshot(raw) {
  if (!raw || typeof raw !== 'object') return { err: '快照格式错误' };
  const score = Math.floor(Number(raw.score));
  if (!Number.isFinite(score) || score < 0 || score > 10_000_000) return { err: '快照分数非法' };
  const drops = Math.floor(Number(raw.dropsCount));
  if (!Number.isFinite(drops) || drops < 0 || drops > 100000) return { err: '快照局数非法' };
  const cur = Number(raw.curIdx), next = Number(raw.nextIdx);
  if (!Number.isInteger(cur) || cur < 0 || cur > 10 || !Number.isInteger(next) || next < 0 || next > 10) return { err: '快照武将非法' };
  if (!Array.isArray(raw.pieces) || raw.pieces.length > 150) return { err: '快照棋面非法' };
  const pieces = [];
  for (const p of raw.pieces) {
    if (!p || typeof p !== 'object') return { err: '快照棋面非法' };
    const lvl = Number(p.lvl), x = Number(p.x), y = Number(p.y);
    if (!Number.isInteger(lvl) || lvl < 0 || lvl > 10 ||
        !Number.isFinite(x) || !Number.isFinite(y) || x < 0 || x > 1000 || y < 0 || y > 1000) {
      return { err: '快照棋面非法' };
    }
    pieces.push({ lvl, x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 });
  }
  const lvbu = Math.floor(Number(raw.lvbuCount));
  return {
    data: {
      score,
      dropsCount: drops,
      curIdx: cur,
      nextIdx: next,
      lvbuCount: Number.isFinite(lvbu) && lvbu >= 0 ? Math.min(lvbu, 9999) : 0,
      pieces,
    },
  };
}

function isSafeRecordKey(key) {
  return typeof key === 'string' && key.length > 0 && key.length <= 32 && !DANGEROUS_KEYS.has(key);
}

function readBoundedInt(val, min, max, errMsg) {
  if (typeof val !== 'number' || !Number.isFinite(val)) return { err: errMsg };
  const n = Math.floor(val);
  if (n < min || n > max) return { err: errMsg };
  return { val: n };
}

function clampNonNegInt(val, max, fallback) {
  if (typeof val !== 'number' || !Number.isFinite(val) || val < 0) return fallback;
  return Math.min(max, Math.floor(val));
}

function sanitizeStrArray(val, maxItems = 64) {
  if (val === undefined) return [];
  if (!Array.isArray(val)) return null;
  const seen = new Set();
  const out = [];
  for (const item of val) {
    if (typeof item !== 'string') continue;
    const s = item.trim();
    if (!s || s.length > 32 || seen.has(s)) continue;
    seen.add(s);
    out.push(s);
    if (out.length >= maxItems) break;
  }
  return out;
}

// 校验并清洗《赵云与阿斗》PlayerProfile v1
function validZhaoyunProfile(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { err: '存档格式错误' };
  }
  if (raw.version !== 1) {
    return { err: '不支持的存档版本' };
  }

  const goldR = readBoundedInt(raw.gold, 0, 10_000_000, '金币数值非法');
  if (goldR.err) return goldR;
  const ironR = readBoundedInt(raw.iron, 0, 1_000_000, '精铁数值非法');
  if (ironR.err) return ironR;
  const meritR = readBoundedInt(raw.merit, 0, 10_000_000, '功勋数值非法');
  if (meritR.err) return meritR;
  const winsR = readBoundedInt(raw.totalWins, 0, 1_000_000, '胜场数值非法');
  if (winsR.err) return winsR;
  const matchesR = readBoundedInt(raw.totalMatches, 0, 1_000_000, '总场次非法');
  if (matchesR.err) return matchesR;
  const clearedR = readBoundedInt(raw.highestClearedStage, 0, 999, '通关关卡非法');
  if (clearedR.err) return clearedR;

  const totalWins = winsR.val;
  const totalMatches = Math.max(totalWins, matchesR.val);
  const highestClearedStage = clearedR.val;
  const maxUnlockedStage = highestClearedStage + 1;

  let selectedStage = maxUnlockedStage;
  if (raw.selectedStage !== undefined) {
    if (typeof raw.selectedStage !== 'number' || !Number.isFinite(raw.selectedStage)) {
      return { err: '选中关卡非法' };
    }
    selectedStage = Math.max(1, Math.min(maxUnlockedStage, Math.floor(raw.selectedStage)));
  }

  let selectedMapId = 'hulaoguan';
  if (raw.selectedMapId !== undefined) {
    if (typeof raw.selectedMapId !== 'string') return { err: '地图标识非法' };
    const trimmed = raw.selectedMapId.trim();
    if (trimmed.length > 32) return { err: '地图标识过长' };
    if (trimmed.length > 0) selectedMapId = trimmed;
  }

  const tutorialSeen = Boolean(raw.tutorialSeen);

  const seenUnlocks = sanitizeStrArray(raw.seenUnlocks, 64);
  if (!seenUnlocks) return { err: '解锁记录格式错误' };
  const ownedRelics = sanitizeStrArray(raw.ownedRelics, 64);
  if (!ownedRelics) return { err: '宝物列表格式错误' };
  const rawEquippedRelics = sanitizeStrArray(raw.equippedRelics, 64);
  if (!rawEquippedRelics) return { err: '装备宝物格式错误' };
  const ownedRelicSet = new Set(ownedRelics);
  const equippedRelics = rawEquippedRelics.filter(id => ownedRelicSet.has(id)).slice(0, 4);

  const discoveredHeroes = sanitizeStrArray(raw.discoveredHeroes, 64);
  if (!discoveredHeroes) return { err: '武将图鉴格式错误' };
  const discoveredBosses = sanitizeStrArray(raw.discoveredBosses, 64);
  if (!discoveredBosses) return { err: '首领图鉴格式错误' };

  const mapRecords = {};
  if (raw.mapRecords !== undefined) {
    if (!raw.mapRecords || typeof raw.mapRecords !== 'object' || Array.isArray(raw.mapRecords)) {
      return { err: '地图战绩格式错误' };
    }
    let count = 0;
    for (const mapId of Object.keys(raw.mapRecords)) {
      if (!isSafeRecordKey(mapId)) continue;
      const rec = raw.mapRecords[mapId];
      if (!rec || typeof rec !== 'object' || Array.isArray(rec)) continue;
      const bestWave = clampNonNegInt(rec.bestWave, 10_000, 0);
      const wins = clampNonNegInt(rec.wins, 1_000_000, 0);
      const plays = Math.max(wins, clampNonNegInt(rec.plays, 1_000_000, wins));
      mapRecords[mapId] = { bestWave, wins, plays };
      if (++count >= 64) break;
    }
  }

  const weaponInventory = {};
  if (raw.weaponInventory !== undefined) {
    if (!raw.weaponInventory || typeof raw.weaponInventory !== 'object' || Array.isArray(raw.weaponInventory)) {
      return { err: '神兵库存格式错误' };
    }
    let count = 0;
    for (const weaponId of Object.keys(raw.weaponInventory)) {
      if (!isSafeRecordKey(weaponId)) continue;
      const lv = raw.weaponInventory[weaponId];
      if (typeof lv !== 'number' || !Number.isFinite(lv)) continue;
      const level = Math.floor(lv);
      if (level < 0 || level > 10) return { err: '神兵等级非法' };
      weaponInventory[weaponId] = level;
      if (++count >= 64) break;
    }
  }

  const equippedWeapons = {};
  if (raw.equippedWeapons !== undefined) {
    if (!raw.equippedWeapons || typeof raw.equippedWeapons !== 'object' || Array.isArray(raw.equippedWeapons)) {
      return { err: '装备神兵格式错误' };
    }
    let count = 0;
    for (const heroName of Object.keys(raw.equippedWeapons)) {
      if (!isSafeRecordKey(heroName)) continue;
      const wid = raw.equippedWeapons[heroName];
      if (typeof wid !== 'string') continue;
      const cleanWid = wid.trim();
      if (!cleanWid || cleanWid.length > 32) continue;
      equippedWeapons[heroName] = cleanWid;
      if (++count >= 64) break;
    }
  }

  return {
    data: {
      version: 1,
      gold: goldR.val,
      iron: ironR.val,
      merit: meritR.val,
      totalWins,
      totalMatches,
      selectedMapId,
      highestClearedStage,
      selectedStage,
      seenUnlocks,
      tutorialSeen,
      mapRecords,
      ownedRelics,
      equippedRelics,
      weaponInventory,
      equippedWeapons,
      discoveredHeroes,
      discoveredBosses,
    },
  };
}

function clientIp(req) {
  const remote = req.socket.remoteAddress || '?';
  const isLocalProxy = remote === '127.0.0.1' || remote === '::1' || remote === '::ffff:127.0.0.1';
  if (isLocalProxy) {
    const realIp = String(req.headers['x-real-ip'] || '').trim();
    if (realIp) return realIp;
    const xff = String(req.headers['x-forwarded-for'] || '').split(',').map(s => s.trim()).filter(Boolean);
    if (xff.length) return xff[xff.length - 1];
  }
  return remote;
}

/* ---------- 创建 HTTP 服务实例 ---------- */
function createServer(options = {}) {
  const dbFile = options.dbFile || process.env.DB_FILE || path.join(__dirname, 'users.json');
  const staticDir = options.staticDir || STATIC_DIR;
  const saveDebounceMs = Number.isFinite(options.saveDebounceMs) ? options.saveDebounceMs : 200;

  /* ---------- 存储（JSON 文件，原子写入） ---------- */
  let db = { users: {}, sessions: {} };
  try {
    const loaded = JSON.parse(fs.readFileSync(dbFile, 'utf8'));
    if (loaded && typeof loaded === 'object') {
      db = {
        users: loaded.users && typeof loaded.users === 'object' ? loaded.users : {},
        sessions: loaded.sessions && typeof loaded.sessions === 'object' ? loaded.sessions : {},
      };
    }
  } catch (e) { /* 首次启动无文件 */ }

  let saveTimer = null;
  let dirty = false;

  function writeDbSync() {
    if (saveTimer) {
      clearTimeout(saveTimer);
      saveTimer = null;
    }
    dirty = false;
    try {
      const tmp = dbFile + '.tmp';
      fs.writeFileSync(tmp, JSON.stringify(db));
      fs.renameSync(tmp, dbFile);
    } catch (e) {
      console.error('[db] 保存失败:', e.message);
    }
  }

  function saveDb() {
    dirty = true;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      saveTimer = null;
      writeDbSync();
    }, saveDebounceMs);
  }

  function flushDb() {
    if (dirty || saveTimer) {
      writeDbSync();
    }
  }

  function authUser(req) {
    const m = /^Bearer\s+(.+)$/.exec(req.headers['authorization'] || '');
    if (!m || !hasOwn(db.sessions, m[1])) return null;
    const sess = db.sessions[m[1]];
    if (!sess || Date.now() - new Date(sess.created).getTime() > SESSION_TTL) return null;
    return hasOwn(db.users, sess.userId) ? db.users[sess.userId] : null;
  }

  function createSession(userId) {
    // 顺手清理过期会话
    const cutoff = Date.now() - SESSION_TTL;
    for (const [t, s] of Object.entries(db.sessions)) {
      if (!s || new Date(s.created).getTime() < cutoff) delete db.sessions[t];
    }
    const token = genToken();
    db.sessions[token] = { userId, created: nowStr() };
    return token;
  }

  function profile(u) {
    return {
      name: u.name,
      best: u.best,
      maxLevel: u.maxLevel,
      games: u.games,
      hasZhaoyunSave: Boolean(u.zhaoyun && u.zhaoyun.profile),
    };
  }

  // 全量排序（当前规模下 Object.values 足够快；上榜人数破万再考虑优化）
  function sortedUsers() {
    return Object.values(db.users)
      .filter(u => u.best > 0)
      .sort((a, b) => b.best - a.best || (a.updated < b.updated ? -1 : 1));
  }

  /* ---------- 简易限流：每 IP 每分钟 120 次 ---------- */
  const hits = new Map();
  function rateLimited(ip) {
    const now = Date.now();
    const arr = (hits.get(ip) || []).filter(t => now - t < 60000);
    arr.push(now);
    hits.set(ip, arr);
    if (hits.size > 5000) hits.clear();  // 防止 Map 无限膨胀
    return arr.length > 120;
  }

  /* ---------- API 路由 ---------- */
  const routes = {

    'POST /api/register': async (req, res) => {
      const b = await readBody(req);
      const name = String(b.name || '').trim();
      const pass = String(b.pass || '');
      if (!name || name.length > 12) return bad(res, '昵称需要 1-12 个字');
      if (pass.length < 4 || pass.length > 32) return bad(res, '密码需要 4-32 位');
      // 昵称即用户名（作存储主键），需唯一；同时挡掉危险的对象键名
      if (DANGEROUS_KEYS.has(name)) return bad(res, '这个昵称不能用');
      if (hasOwn(db.users, name)) return bad(res, '该昵称已被注册，换一个试试');
      const salt = crypto.randomBytes(8).toString('hex');
      const u = { name, salt, hash: hash(pass, salt), best: 0, maxLevel: 0, games: 0, created: nowStr(), updated: nowStr() };
      db.users[name] = u;
      const token = createSession(name);
      saveDb();
      send(res, 200, { token, ...profile(u) });
    },

    'POST /api/login': async (req, res) => {
      const b = await readBody(req);
      const name = String(b.name || '').trim();
      const pass = String(b.pass || '');
      if (!name) return bad(res, '请输入昵称');
      const u = hasOwn(db.users, name) ? db.users[name] : null;
      if (!u) return bad(res, '昵称不存在，检查一下有没有输错');
      const expect = Buffer.from(u.hash, 'hex');
      const actual = Buffer.from(hash(pass, u.salt), 'hex');
      if (expect.length !== actual.length || !crypto.timingSafeEqual(expect, actual)) {
        return bad(res, '密码不对');
      }
      const token = createSession(name);
      saveDb();
      send(res, 200, { token, ...profile(u) });
    },

    'GET /api/me': async (req, res) => {
      const u = authUser(req);
      if (!u) return send(res, 401, { error: '未登录或登录已过期' });
      send(res, 200, profile(u));
    },

    'POST /api/save': async (req, res) => {
      const u = authUser(req);
      if (!u) return send(res, 401, { error: '未登录或登录已过期' });
      const b = await readBody(req);
      const score = Math.floor(Number(b.score));
      const maxLevel = Math.floor(Number(b.maxLevel));
      const games = Math.floor(Number(b.games));
      if (!Number.isFinite(score) || score < 0 || score > 10_000_000) return bad(res, '分数非法');
      if (!Number.isFinite(maxLevel) || maxLevel < 0 || maxLevel > 10) return bad(res, '等级非法');
      if (!Number.isFinite(games) || games < 0 || games > 1_000_000) return bad(res, '局数非法');
      // 各维度只增不减，避免多设备/旧数据回滚
      u.best = Math.max(u.best, score);
      u.maxLevel = Math.max(u.maxLevel, maxLevel);
      u.games = Math.max(u.games, games);
      u.updated = nowStr();
      saveDb();
      const rank = sortedUsers().findIndex(x => x.name === u.name);
      send(res, 200, { best: u.best, maxLevel: u.maxLevel, games: u.games, rank: rank >= 0 ? rank + 1 : null });
    },

    'POST /api/logout': async (req, res) => {
      const m = /^Bearer\s+(.+)$/.exec(req.headers['authorization'] || '');
      if (m && hasOwn(db.sessions, m[1])) {
        delete db.sessions[m[1]];
        saveDb();
      }
      send(res, 200, { ok: true });
    },

    'POST /api/autosave': async (req, res) => {
      const u = authUser(req);
      if (!u) return send(res, 401, { error: '未登录或登录已过期' });
      const b = await readBody(req);
      const s = validSnapshot(b.snapshot);
      if (s.err) return bad(res, s.err);
      s.data.savedAt = nowStr();
      u.auto = s.data;
      delete u.snapshot;        // 旧版单存档字段迁移清理
      saveDb();
      send(res, 200, { ok: true });
    },

    'POST /api/manualsave': async (req, res) => {
      const u = authUser(req);
      if (!u) return send(res, 401, { error: '未登录或登录已过期' });
      const b = await readBody(req);
      const s = validSnapshot(b.snapshot);
      if (s.err) return bad(res, s.err);
      s.data.savedAt = nowStr();
      u.manual = s.data;
      saveDb();
      send(res, 200, { ok: true });
    },

    'GET /api/snapshots': async (req, res) => {
      const u = authUser(req);
      if (!u) return send(res, 401, { error: '未登录或登录已过期' });
      // 旧版数据迁移：单存档 snapshot 视为自动存档
      send(res, 200, { auto: u.auto || u.snapshot || null, manual: u.manual || null });
    },

    'POST /api/snapshot/clear': async (req, res) => {
      const u = authUser(req);
      if (!u) return send(res, 401, { error: '未登录或登录已过期' });
      const b = await readBody(req);
      const slot = b.slot || 'auto';
      if (slot !== 'auto' && slot !== 'manual' && slot !== 'all') return bad(res, 'slot 非法');
      if (slot === 'auto' || slot === 'all') { u.auto = null; delete u.snapshot; }
      if (slot === 'manual' || slot === 'all') u.manual = null;
      saveDb();
      send(res, 200, { ok: true });
    },

    'GET /api/leaderboard': async (req, res) => {
      const sorted = sortedUsers();
      const top = sorted.slice(0, 50).map((u, i) => ({
        rank: i + 1, name: u.name, best: u.best, maxLevel: u.maxLevel, games: u.games,
      }));
      let me = null;
      const u = authUser(req);
      if (u && u.best > 0) {
        const rank = sorted.findIndex(x => x.name === u.name) + 1;
        me = { rank, name: u.name, best: u.best, maxLevel: u.maxLevel };
      }
      send(res, 200, { top, me });
    },

    'GET /api/zhaoyun/profile': async (req, res) => {
      const u = authUser(req);
      if (!u) return send(res, 401, { error: '未登录或登录已过期' });
      send(res, 200, {
        name: u.name,
        profile: (u.zhaoyun && u.zhaoyun.profile) || null,
        updatedAt: (u.zhaoyun && u.zhaoyun.updatedAt) || null,
      });
    },

    'POST /api/zhaoyun/profile': async (req, res) => {
      const u = authUser(req);
      if (!u) return send(res, 401, { error: '未登录或登录已过期' });
      const b = await readBody(req);
      const v = validZhaoyunProfile(b.profile);
      if (v.err) return bad(res, v.err);
      u.zhaoyun = {
        profile: v.data,
        updatedAt: nowStr(),
      };
      saveDb();
      send(res, 200, {
        ok: true,
        profile: u.zhaoyun.profile,
        updatedAt: u.zhaoyun.updatedAt,
      });
    },
  };

  /* ---------- 静态页面 ---------- */
  function serveStatic(res, filename) {
    fs.readFile(path.join(staticDir, filename), (err, buf) => {
      if (err) { send(res, 500, { error: '页面文件缺失: ' + filename }); return; }
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' });
      res.end(buf);
    });
  }

  /* ---------- HTTP 服务 ---------- */
  const server = http.createServer(async (req, res) => {
    const ip = clientIp(req);
    try {
      const url = new URL(req.url, 'http://localhost');
      // 中文路径会以百分号编码到达，需解码后再匹配白名单
      let pathname = url.pathname;
      try { pathname = decodeURIComponent(pathname); } catch (e) {}
      const route = routes[req.method + ' ' + pathname];
      if (route) {
        if (rateLimited(ip)) return send(res, 429, { error: '请求太频繁，稍后再试' });
        await route(req, res);
        return;
      }
      if (req.method === 'GET' && hasOwn(STATIC_PAGES, pathname)) {
        return serveStatic(res, STATIC_PAGES[pathname]);
      }
      if (pathname.startsWith('/api/')) return send(res, 404, { error: '接口不存在' });
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
    } catch (e) {
      console.error('[err]', ip, req.method, req.url, '-', e.message);
      if (!res.headersSent) send(res, 400, { error: e.message || '服务器错误' });
    }
  });

  server.flushDb = flushDb;
  server.dbFile = dbFile;
  server.on('close', flushDb);

  return server;
}

module.exports = { createServer, validZhaoyunProfile, validSnapshot, MAX_BODY };

if (require.main === module) {
  const HOST = process.env.HOST || DEFAULT_HOST;
  const parsedPort = process.env.PORT !== undefined && process.env.PORT !== '' ? Number(process.env.PORT) : DEFAULT_PORT;
  const PORT = Number.isInteger(parsedPort) && parsedPort >= 0 ? parsedPort : DEFAULT_PORT;
  const DB_FILE = process.env.DB_FILE || path.join(__dirname, 'users.json');
  const server = createServer({ dbFile: DB_FILE, staticDir: STATIC_DIR });

  let shuttingDown = false;
  function shutdown(signal) {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`[server] 收到 ${signal}，正在保存数据并退出...`);
    server.flushDb();
    server.close(() => {
      server.flushDb();
      process.exit(0);
    });
    setTimeout(() => {
      server.flushDb();
      process.exit(0);
    }, 5000).unref();
  }
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));

  server.listen(PORT, HOST, () => {
    const addr = server.address();
    const actualPort = addr && typeof addr === 'object' ? addr.port : PORT;
    console.log(`LOVE2000 游戏服务已启动: http://${HOST}:${actualPort}`);
    console.log(`数据文件: ${DB_FILE}`);
    console.log(`游戏页面: ${STATIC_DIR} (index.html + 游戏页白名单)`);
  });
}
