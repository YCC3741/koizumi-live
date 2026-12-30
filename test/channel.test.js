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
  db.exec(readFileSync(new URL('../schema.sql', import.meta.url), 'utf8'));
  return {
    prepare(sql) {
      const statement = db.prepare(sql);
      return {
        bind: (...values) => ({ run: () => statement.run(...values) }),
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
  assert.equal((await readStatus(db)).state, 'unknown');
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
  assert.equal((await readStatus(db)).state, 'unknown');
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

test('the public route is read-only and database failures return unknown', async t => {
  const DB = database(t);
  const request = new Request('https://example.org/api/status');
  const result = await worker.fetch(request, { DB });
  assert.equal(result.headers.get('Cache-Control'), 'no-store');
  assert.equal((await result.json()).state, 'unknown');
  assert.equal((await worker.fetch(new Request(request, { method: 'POST' }), { DB })).status, 405);
  assert.equal((await worker.fetch(new Request('https://example.org/api/debug'), { DB })).status, 404);
  const failure = await worker.fetch(request, {});
  assert.equal(failure.status, 503);
  assert.deepEqual(await failure.json(), { state: 'unknown' });
});

test('the timer rolls over into days without depending on the device time zone', () => {
  assert.equal(taipeiTime(start, true), '2026/12/30 19:33:35');
  assert.equal(taipeiTime(Date.parse('2026-12-30T16:00:00Z')), '00:00:00');
  assert.deepEqual(elapsed(start, start - 500), { days: 0, hours: '00', minutes: '00', seconds: '00' });
  assert.deepEqual(elapsed(start, start + 86399999), { days: 0, hours: '23', minutes: '59', seconds: '59' });
  assert.deepEqual(elapsed(start, start + 180123000), { days: 2, hours: '02', minutes: '02', seconds: '03' });
});
