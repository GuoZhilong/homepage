'use strict';
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { createServer, validZhaoyunProfile, MAX_BODY } = require('./server');

async function startTestServer(dbFile) {
  const server = createServer({ dbFile, saveDebounceMs: 50 });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  return { server, baseUrl };
}

async function stopTestServer(server) {
  await new Promise((resolve) => server.close(resolve));
}

async function reqJson(baseUrl, method, urlPath, { token, body, rawBody } = {}) {
  const headers = {};
  if (token) headers['Authorization'] = `Bearer ${token}`;
  let payload;
  if (rawBody !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = rawBody;
  } else if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  const res = await fetch(`${baseUrl}${urlPath}`, { method, headers, body: payload });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* non-json */ }
  return { status: res.status, json, text };
}

function makeValidProfile(overrides = {}) {
  return {
    version: 1,
    gold: 260,
    iron: 45,
    merit: 320,
    totalWins: 3,
    totalMatches: 5,
    selectedMapId: 'changbanpo',
    highestClearedStage: 3,
    selectedStage: 4,
    seenUnlocks: ['merchant', 'weapons'],
    tutorialSeen: true,
    mapRecords: {
      hulaoguan: { bestWave: 12, wins: 2, plays: 3 },
      changbanpo: { bestWave: 10, wins: 1, plays: 2 },
    },
    ownedRelics: ['bronze_drum', 'mojin_captain', 'jade_seal', 'tiger_tally', 'sun_tzu'],
    equippedRelics: ['bronze_drum', 'mojin_captain'],
    weaponInventory: { green_dragon: 3, iron_spear: 2 },
    equippedWeapons: { '关羽': 'green_dragon', '赵云': 'iron_spear' },
    discoveredHeroes: ['赵云', '关羽', '张飞'],
    discoveredBosses: ['华雄', '吕布'],
    ...overrides,
  };
}

describe('validZhaoyunProfile unit tests', () => {
  it('accepts a clean v1 profile and preserves all fields', () => {
    const input = makeValidProfile();
    const res = validZhaoyunProfile(input);
    assert.equal(res.err, undefined);
    assert.deepEqual(res.data, input);
  });

  it('rejects non-object, array, wrong version, and out-of-range numeric bounds', () => {
    assert.ok(validZhaoyunProfile(null).err);
    assert.ok(validZhaoyunProfile([]).err);
    assert.ok(validZhaoyunProfile(makeValidProfile({ version: 2 })).err);
    assert.ok(validZhaoyunProfile(makeValidProfile({ gold: -1 })).err);
    assert.ok(validZhaoyunProfile(makeValidProfile({ gold: 10_000_001 })).err);
    assert.ok(validZhaoyunProfile(makeValidProfile({ iron: 1_000_001 })).err);
    assert.ok(validZhaoyunProfile(makeValidProfile({ merit: -5 })).err);
    assert.ok(validZhaoyunProfile(makeValidProfile({ highestClearedStage: 1000 })).err);
    assert.ok(validZhaoyunProfile(makeValidProfile({ weaponInventory: { spear: 11 } })).err);
    assert.ok(validZhaoyunProfile(makeValidProfile({ selectedMapId: 'x'.repeat(33) })).err);
  });

  it('sanitizes arrays, clamps invariants, and strips dangerous keys', () => {
    const raw = JSON.parse(`{
      "version": 1,
      "gold": 100.9,
      "iron": 20.4,
      "merit": 50,
      "totalWins": 5,
      "totalMatches": 2,
      "selectedMapId": "",
      "highestClearedStage": 2,
      "selectedStage": 99,
      "seenUnlocks": ["merchant", "merchant", "  ", "${'a'.repeat(40)}"],
      "tutorialSeen": 1,
      "ownedRelics": ["r1", "r2", "r3", "r4", "r5", "r1"],
      "equippedRelics": ["r1", "not_owned", "r2", "r3", "r4", "r5"],
      "discoveredHeroes": ["赵云", "赵云"],
      "discoveredBosses": ["吕布"],
      "mapRecords": {
        "__proto__": {"bestWave": 99, "wins": 99, "plays": 99},
        "constructor": {"bestWave": 1, "wins": 1, "plays": 1},
        "prototype": {"bestWave": 1, "wins": 1, "plays": 1},
        "hulaoguan": {"bestWave": 8.7, "wins": 4, "plays": 1}
      },
      "weaponInventory": {
        "__proto__": 5,
        "constructor": 3,
        "spear": 4.9
      },
      "equippedWeapons": {
        "__proto__": "spear",
        "prototype": "spear",
        "赵云": "spear"
      }
    }`);

    const res = validZhaoyunProfile(raw);
    assert.equal(res.err, undefined);
    const d = res.data;
    assert.equal(d.gold, 100);
    assert.equal(d.iron, 20);
    assert.equal(d.totalWins, 5);
    assert.equal(d.totalMatches, 5); // clamped >= totalWins
    assert.equal(d.selectedMapId, 'hulaoguan'); // empty defaults to hulaoguan
    assert.equal(d.selectedStage, 3); // clamped to highestClearedStage + 1
    assert.equal(d.tutorialSeen, true);
    assert.deepEqual(d.seenUnlocks, ['merchant']);
    assert.deepEqual(d.ownedRelics, ['r1', 'r2', 'r3', 'r4', 'r5']);
    assert.deepEqual(d.equippedRelics, ['r1', 'r2', 'r3', 'r4']); // max 4, subset of owned
    assert.deepEqual(d.discoveredHeroes, ['赵云']);
    assert.deepEqual(d.mapRecords, { hulaoguan: { bestWave: 8, wins: 4, plays: 4 } });
    assert.deepEqual(d.weaponInventory, { spear: 4 });
    assert.deepEqual(d.equippedWeapons, { '赵云': 'spear' });

    // Ensure dangerous keys were not attached as own properties and prototypes are intact
    for (const rec of [d.mapRecords, d.weaponInventory, d.equippedWeapons]) {
      assert.equal(Object.prototype.hasOwnProperty.call(rec, '__proto__'), false);
      assert.equal(Object.prototype.hasOwnProperty.call(rec, 'constructor'), false);
      assert.equal(Object.prototype.hasOwnProperty.call(rec, 'prototype'), false);
      assert.equal(Object.getPrototypeOf(rec), Object.prototype);
    }
  });
});

describe('LOVE2000 server HTTP integration tests', () => {
  let tmpDir;
  let dbFile;
  let server;
  let baseUrl;
  let token;
  let savedProfile;
  let savedUpdatedAt;

  before(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'love2000-server-test-'));
    dbFile = path.join(tmpDir, 'users.json');
    ({ server, baseUrl } = await startTestServer(dbFile));
  });

  after(async () => {
    if (server && server.listening) {
      await stopTestServer(server);
    }
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('registers a user and rejects duplicate or dangerous registrations', async () => {
    const r1 = await reqJson(baseUrl, 'POST', '/api/register', {
      body: { name: '常山赵子龙', pass: 'secret123' },
    });
    assert.equal(r1.status, 200);
    assert.equal(r1.json.name, '常山赵子龙');
    assert.equal(r1.json.best, 0);
    assert.equal(r1.json.maxLevel, 0);
    assert.equal(r1.json.games, 0);
    assert.equal(r1.json.hasZhaoyunSave, false);
    assert.ok(typeof r1.json.token === 'string' && r1.json.token.length >= 32);

    const dup = await reqJson(baseUrl, 'POST', '/api/register', {
      body: { name: '常山赵子龙', pass: 'otherpass' },
    });
    assert.equal(dup.status, 400);
    assert.ok(dup.json.error);

    const dangerous = await reqJson(baseUrl, 'POST', '/api/register', {
      body: { name: '__proto__', pass: 'secret123' },
    });
    assert.equal(dangerous.status, 400);
  });

  it('logs in with valid password and rejects wrong password', async () => {
    const badPass = await reqJson(baseUrl, 'POST', '/api/login', {
      body: { name: '常山赵子龙', pass: 'wrongpass' },
    });
    assert.equal(badPass.status, 400);
    assert.ok(badPass.json.error);

    const ok = await reqJson(baseUrl, 'POST', '/api/login', {
      body: { name: '常山赵子龙', pass: 'secret123' },
    });
    assert.equal(ok.status, 200);
    assert.equal(ok.json.name, '常山赵子龙');
    assert.equal(ok.json.hasZhaoyunSave, false);
    assert.ok(ok.json.token);
    token = ok.json.token;
  });

  it('returns null zhaoyun profile initially and enforces 401 when unauthenticated', async () => {
    const noAuthGet = await reqJson(baseUrl, 'GET', '/api/zhaoyun/profile');
    assert.equal(noAuthGet.status, 401);

    const badAuthPost = await reqJson(baseUrl, 'POST', '/api/zhaoyun/profile', {
      token: 'invalid-token',
      body: { profile: makeValidProfile() },
    });
    assert.equal(badAuthPost.status, 401);

    const initial = await reqJson(baseUrl, 'GET', '/api/zhaoyun/profile', { token });
    assert.equal(initial.status, 200);
    assert.deepEqual(initial.json, {
      name: '常山赵子龙',
      profile: null,
      updatedAt: null,
    });
  });

  it('saves and sanitizes zhaoyun profile (including blocking __proto__ keys over HTTP)', async () => {
    const invalid = await reqJson(baseUrl, 'POST', '/api/zhaoyun/profile', {
      token,
      body: { profile: { version: 99, gold: -10 } },
    });
    assert.equal(invalid.status, 400);
    assert.ok(invalid.json.error);

    const rawBody = JSON.stringify({ profile: makeValidProfile() }).replace(
      '"hulaoguan":',
      '"__proto__":{"bestWave":999,"wins":999,"plays":999},"hulaoguan":',
    );
    const saved = await reqJson(baseUrl, 'POST', '/api/zhaoyun/profile', {
      token,
      rawBody,
    });
    assert.equal(saved.status, 200);
    assert.equal(saved.json.ok, true);
    assert.ok(typeof saved.json.updatedAt === 'string' && saved.json.updatedAt.length > 0);
    assert.deepEqual(saved.json.profile, makeValidProfile());
    assert.equal(Object.prototype.hasOwnProperty.call(saved.json.profile.mapRecords, '__proto__'), false);

    savedProfile = saved.json.profile;
    savedUpdatedAt = saved.json.updatedAt;

    const fetched = await reqJson(baseUrl, 'GET', '/api/zhaoyun/profile', { token });
    assert.equal(fetched.status, 200);
    assert.deepEqual(fetched.json, {
      name: '常山赵子龙',
      profile: savedProfile,
      updatedAt: savedUpdatedAt,
    });

    const me = await reqJson(baseUrl, 'GET', '/api/me', { token });
    assert.equal(me.status, 200);
    assert.equal(me.json.hasZhaoyunSave, true);
  });

  it('persists profile and session across server restart with same DB_FILE', async () => {
    // Stop immediately without waiting for debounce timer — verifies flushDb on close
    await stopTestServer(server);
    assert.equal(fs.existsSync(dbFile), true);

    ({ server, baseUrl } = await startTestServer(dbFile));

    const fetched = await reqJson(baseUrl, 'GET', '/api/zhaoyun/profile', { token });
    assert.equal(fetched.status, 200);
    assert.deepEqual(fetched.json, {
      name: '常山赵子龙',
      profile: savedProfile,
      updatedAt: savedUpdatedAt,
    });
  });

  it('invalidates token on POST /api/logout', async () => {
    const out = await reqJson(baseUrl, 'POST', '/api/logout', { token });
    assert.equal(out.status, 200);
    assert.deepEqual(out.json, { ok: true });

    const afterLogout = await reqJson(baseUrl, 'GET', '/api/zhaoyun/profile', { token });
    assert.equal(afterLogout.status, 401);

    const meAfterLogout = await reqJson(baseUrl, 'GET', '/api/me', { token });
    assert.equal(meAfterLogout.status, 401);
  });

  it('preserves legacy /api/save, /api/snapshots, and /api/leaderboard endpoints', async () => {
    const login = await reqJson(baseUrl, 'POST', '/api/login', {
      body: { name: '常山赵子龙', pass: 'secret123' },
    });
    assert.equal(login.status, 200);
    assert.equal(login.json.hasZhaoyunSave, true);
    const freshToken = login.json.token;

    const save = await reqJson(baseUrl, 'POST', '/api/save', {
      token: freshToken,
      body: { score: 12345, maxLevel: 8, games: 4 },
    });
    assert.equal(save.status, 200);
    assert.deepEqual(save.json, { best: 12345, maxLevel: 8, games: 4, rank: 1 });

    const board = await reqJson(baseUrl, 'GET', '/api/leaderboard', { token: freshToken });
    assert.equal(board.status, 200);
    assert.equal(board.json.top.length, 1);
    assert.deepEqual(board.json.top[0], {
      rank: 1,
      name: '常山赵子龙',
      best: 12345,
      maxLevel: 8,
      games: 4,
    });
    assert.deepEqual(board.json.me, {
      rank: 1,
      name: '常山赵子龙',
      best: 12345,
      maxLevel: 8,
    });

    const snap = {
      score: 600,
      dropsCount: 15,
      curIdx: 2,
      nextIdx: 3,
      lvbuCount: 0,
      pieces: [{ lvl: 1, x: 120.34, y: 310.78 }],
    };
    const autoSave = await reqJson(baseUrl, 'POST', '/api/autosave', {
      token: freshToken,
      body: { snapshot: snap },
    });
    assert.equal(autoSave.status, 200);

    const snaps = await reqJson(baseUrl, 'GET', '/api/snapshots', { token: freshToken });
    assert.equal(snaps.status, 200);
    assert.equal(snaps.json.auto.score, 600);
    assert.equal(snaps.json.manual, null);

    const cleared = await reqJson(baseUrl, 'POST', '/api/snapshot/clear', {
      token: freshToken,
      body: { slot: 'all' },
    });
    assert.equal(cleared.status, 200);
    assert.deepEqual(cleared.json, { ok: true });
  });

  it('supports profile payloads larger than 10 KB up to 64 KB MAX_BODY', async () => {
    assert.equal(MAX_BODY, 64 * 1024);
    const login = await reqJson(baseUrl, 'POST', '/api/login', {
      body: { name: '常山赵子龙', pass: 'secret123' },
    });
    const freshToken = login.json.token;

    const largeMapRecords = {};
    const largeWeapons = {};
    const largeEquipped = {};
    const largeRelics = [];
    for (let i = 0; i < 64; i++) {
      largeMapRecords[`map_stage_${String(i).padStart(2, '0')}_extended`] = { bestWave: 15, wins: i, plays: i + 1 };
      largeWeapons[`weapon_artifact_${String(i).padStart(2, '0')}_id`] = i % 10;
      largeEquipped[`hero_name_${String(i).padStart(2, '0')}`] = `weapon_artifact_${String(i).padStart(2, '0')}_id`;
      largeRelics.push(`relic_item_identifier_${String(i).padStart(2, '0')}`);
    }
    const largeProfile = makeValidProfile({
      ownedRelics: largeRelics,
      equippedRelics: largeRelics.slice(0, 4),
      seenUnlocks: largeRelics,
      discoveredHeroes: largeRelics,
      discoveredBosses: largeRelics,
      mapRecords: largeMapRecords,
      weaponInventory: largeWeapons,
      equippedWeapons: largeEquipped,
    });
    const payload = JSON.stringify({ profile: largeProfile });
    assert.ok(Buffer.byteLength(payload, 'utf8') > 10 * 1024);
    assert.ok(Buffer.byteLength(payload, 'utf8') < MAX_BODY);

    const res = await reqJson(baseUrl, 'POST', '/api/zhaoyun/profile', {
      token: freshToken,
      rawBody: payload,
    });
    assert.equal(res.status, 200);
    assert.equal(res.json.ok, true);
    assert.equal(Object.keys(res.json.profile.mapRecords).length, 64);
  });

  it('respects process.env.DB_FILE and flushes pending writes on SIGTERM when run directly', async () => {
    const cliDir = fs.mkdtempSync(path.join(os.tmpdir(), 'love2000-cli-test-'));
    const cliDbFile = path.join(cliDir, 'cli-users.json');
    const child = spawn(process.execPath, [path.join(__dirname, 'server.js')], {
      env: { ...process.env, PORT: '0', HOST: '127.0.0.1', DB_FILE: cliDbFile },
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    try {
      const cliBaseUrl = await new Promise((resolve, reject) => {
        let out = '';
        const timer = setTimeout(() => reject(new Error('CLI server start timeout: ' + out)), 5000);
        child.stdout.on('data', chunk => {
          out += chunk.toString('utf8');
          const m = /http:\/\/127\.0\.0\.1:(\d+)/.exec(out);
          if (m) {
            clearTimeout(timer);
            resolve(`http://127.0.0.1:${m[1]}`);
          }
        });
        child.on('exit', code => {
          clearTimeout(timer);
          reject(new Error(`CLI exited early with code ${code}: ${out}`));
        });
      });

      const reg = await reqJson(cliBaseUrl, 'POST', '/api/register', {
        body: { name: '关云长', pass: 'qinglong' },
      });
      assert.equal(reg.status, 200);

      const saved = await reqJson(cliBaseUrl, 'POST', '/api/zhaoyun/profile', {
        token: reg.json.token,
        body: { profile: makeValidProfile({ gold: 777 }) },
      });
      assert.equal(saved.status, 200);

      // Immediately send SIGTERM before the 200ms debounce timer fires
      child.kill('SIGTERM');
      const exitCode = await new Promise((resolve) => child.on('exit', resolve));
      assert.equal(exitCode, 0);

      const diskData = JSON.parse(fs.readFileSync(cliDbFile, 'utf8'));
      assert.equal(diskData.users['关云长'].zhaoyun.profile.gold, 777);
    } finally {
      if (!child.killed) child.kill('SIGKILL');
      fs.rmSync(cliDir, { recursive: true, force: true });
    }
  });
});
