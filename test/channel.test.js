import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { parseChannel, queryChannel } from '../src/ivr.js';
import { refresh, readStatus } from '../src/status.js';
import worker from '../src/worker.js';
import { elapsed, taipeiTime } from '../public/time.js';

const login = 'koizumi_000';
const createdAt = '2026-12-30T11:33:35Z';
const start = Date.parse(createdAt);
const now = start + 600_000;
const live = { login, stream: { type: 'live', createdAt } };
const offline = { login, stream: null, lastBroadcast: { startedAt: '2026-12-30T11:33:39.5218Z' } };

function database(t) {
  t.mock.timers.enable({ apis: ['Date'], now });
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  db.exec(readFileSync(new URL('../migrations/0001_channel_status.sql', import.meta.url), 'utf8'));
  return {
    prepare(sql) {
      const statement = db.prepare(sql);
      return {
        bind: (...values) => ({
          run: () => statement.run(...values),
          first: () => statement.get(...values),
        }),
        first: () => statement.get(),
      };
    },
  };
}

test('only the configured channel supplies a live start', async t => {
  t.mock.timers.enable({ apis: ['Date'], now });
  const data = await queryChannel(url => {
    assert.equal(url, 'https://api.ivr.fi/v2/twitch/user?login=' + login);
    return Response.json([{ login: 'other', stream: null }, live]);
  });
  assert.deepEqual(data, { state: 'live', startedAt: start });
});

test('an offline first check uses the most recent broadcast', () => {
  assert.deepEqual(parseChannel([offline], now), { state: 'offline', startedAt: start + 4521 });
  assert.deepEqual(parseChannel([{ login, stream: null }], now), { state: 'offline', startedAt: null });
});

test('missing, incorrect and partial responses never imply an offline channel', async () => {
  for (const payload of [[], {}, [null], [{ login: 'other', stream: null }], [{ login }],
    [{ login, stream: {} }], [{ login, stream: { type: 'live', createdAt: 'invalid' } }]]) {
    assert.throws(() => parseChannel(payload, now));
  }
  assert.throws(() => parseChannel([live], start - 1000));
  await assert.rejects(queryChannel(() => new Response(null, { status: 429 })), /429/);
});

test('the same live start survives sign-off, absent history and delayed archive timestamps', async t => {
  const db = database(t);
  await refresh(db, () => parseChannel([live], now));
  assert.equal((await readStatus(db)).state, 'live');
  for (const user of [offline, { login, stream: null }]) {
    t.mock.timers.tick(60000);
    await refresh(db, () => parseChannel([user], now));
    const result = await readStatus(db);
    assert.equal(result.state, 'offline');
    assert.equal(result.startedAt, start);
  }
  t.mock.timers.tick(60000);
  await refresh(db, () => ({ state: 'live', startedAt: now }));
  assert.equal((await readStatus(db)).startedAt, now);
});

test('an unseen new broadcast is recovered from history', async t => {
  const db = database(t);
  await refresh(db, () => ({ state: 'offline', startedAt: start }));
  t.mock.timers.tick(60000);
  await refresh(db, () => ({ state: 'offline', startedAt: now }));
  assert.equal((await readStatus(db)).startedAt, now);
});

test('a failed check retains the successful date, then recovers, then expires', async t => {
  const db = database(t);
  t.mock.method(console, 'warn', () => {});
  await refresh(db, () => parseChannel([live], now));
  t.mock.timers.tick(60000);
  await refresh(db, () => { throw new Error('timeout'); });
  assert.deepEqual(await readStatus(db), {
    state: 'unknown', startedAt: start, checkedAt: now, now: now + 60000,
  });
  t.mock.timers.tick(60000);
  await refresh(db, () => parseChannel([live], now));
  assert.equal((await readStatus(db)).state, 'live');
  t.mock.timers.tick(151000);
  assert.equal((await readStatus(db, () => { throw new Error('timeout'); })).state, 'unknown');
});

test('a delayed earlier check cannot overwrite the latest check', async t => {
  const db = database(t);
  const delayed = Promise.withResolvers();
  const earlier = refresh(db, () => delayed.promise);
  t.mock.timers.tick(60000);
  await refresh(db, () => parseChannel([live], now));
  delayed.resolve({ state: 'offline', startedAt: null });
  await earlier;
  assert.equal((await readStatus(db)).state, 'live');
});

test('the public route only accepts GET and database failures return unknown', async t => {
  const DB = database(t);
  const upstream = t.mock.method(globalThis, 'fetch', async () => Response.json([live]));
  const request = new Request('https://example.org/api/status');
  const result = await worker.fetch(request, { DB });
  assert.equal(result.headers.get('Cache-Control'), 'no-store');
  assert.deepEqual(await result.json(), { state: 'live', startedAt: start, checkedAt: now, now });
  assert.equal(upstream.mock.callCount(), 1);
  assert.equal((await worker.fetch(new Request(request, { method: 'POST' }), { DB })).status, 405);
  assert.equal((await worker.fetch(new Request('https://example.org/api/debug'), { DB })).status, 404);
  const failure = await worker.fetch(request, {});
  assert.equal(failure.status, 503);
  assert.deepEqual(await failure.json(), { state: 'unknown' });
  assert.equal(upstream.mock.callCount(), 1);
});

test('a fresh observation stays valid through 150 seconds, then the first reader refreshes it', async t => {
  const db = database(t);
  await refresh(db, () => parseChannel([live], now));
  const query = t.mock.fn(() => parseChannel([offline], now));
  t.mock.timers.tick(150_000);
  assert.equal((await readStatus(db, query)).state, 'live');
  assert.equal(query.mock.callCount(), 0);
  t.mock.timers.tick(1);
  const result = await readStatus(db, query);
  assert.equal(result.state, 'offline');
  assert.equal(result.startedAt, start);
  assert.equal(result.checkedAt, now + 150_001);
  assert.deepEqual(await readStatus(db, query), result);
  assert.equal(query.mock.callCount(), 1);
});

for (const initial of ['empty', 'expired']) {
  test('simultaneous readers share one IVR request for an ' + initial + ' record', async t => {
    const db = database(t);
    if (initial === 'expired') {
      await refresh(db, () => ({ state: 'offline', startedAt: null }));
      t.mock.timers.tick(151_000);
    }
    const query = t.mock.fn(async () => parseChannel([live], now));
    const results = await Promise.all(Array.from({ length: 24 }, () => readStatus(db, query)));
    assert.equal(query.mock.callCount(), 1);
    for (const result of results) {
      assert.equal(result.state, 'live');
      assert.equal(result.startedAt, start);
    }
  });
}

test('a failed recovery preserves the start and allows one retry after a full minute', async t => {
  const db = database(t);
  t.mock.method(console, 'warn', () => {});
  await refresh(db, () => parseChannel([live], now));
  t.mock.timers.tick(151_000);
  const query = t.mock.fn(() => { throw new Error('unavailable'); });
  const failed = await readStatus(db, query);
  assert.equal(failed.state, 'unknown');
  assert.equal(failed.startedAt, start);
  assert.equal(failed.checkedAt, now);
  t.mock.timers.tick(59_999);
  assert.equal((await readStatus(db, query)).state, 'unknown');
  assert.equal(query.mock.callCount(), 1);
  t.mock.timers.tick(1);
  const recovered = await readStatus(db, () => parseChannel([offline], now));
  assert.equal(recovered.state, 'offline');
  assert.equal(recovered.startedAt, start);
});

test('a newer scheduled check wins over an outstanding recovery', async t => {
  const db = database(t);
  const began = Promise.withResolvers();
  const delayed = Promise.withResolvers();
  const first = readStatus(db, () => {
    began.resolve();
    return delayed.promise;
  });
  await began.promise;
  t.mock.timers.tick(500);
  await refresh(db, () => parseChannel([live], now));
  delayed.resolve({ state: 'offline', startedAt: null });
  const result = await first;
  assert.equal(result.state, 'live');
  assert.equal(result.startedAt, start);
  assert.equal(result.checkedAt, now + 500);
});

test('the timer rolls over into days without depending on the device time zone', () => {
  assert.equal(taipeiTime(start, true), '2026/12/30 19:33:35');
  assert.equal(taipeiTime(Date.parse('2026-12-30T16:00:00Z')), '00:00:00');
  assert.deepEqual(elapsed(start, start - 500), { days: 0, hours: '00', minutes: '00', seconds: '00' });
  assert.deepEqual(elapsed(start, start + 86399999), { days: 0, hours: '23', minutes: '59', seconds: '59' });
  assert.deepEqual(elapsed(start, start + 180123000), { days: 2, hours: '02', minutes: '02', seconds: '03' });
});
