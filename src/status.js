import { queryChannel, queryTimeout } from './ivr.js';

const maxAge = 150_000;
const retryInterval = 60_000;

// Only one request can reserve the next attempt, even across Worker instances.
// Check both timestamps again in D1 in case the schedule has already recovered.
const reserve = `
  INSERT INTO channel_status (id, state, attempted_at)
  VALUES (1, 'unknown', ?)
  ON CONFLICT(id) DO UPDATE SET
    state = 'unknown',
    attempted_at = excluded.attempted_at
  WHERE (checked_at IS NULL OR checked_at < ?)
    AND attempted_at <= ?
  RETURNING id`;

// IVR can date the archive a few seconds after the actual broadcast began.
// Retain the live timestamp for that session, including after it has ended.
const save = `
  INSERT INTO channel_status (id, state, started_at, checked_at, attempted_at)
  VALUES (1, ?, ?, ?, ?)
  ON CONFLICT(id) DO UPDATE SET
    state = excluded.state,
    started_at = CASE
      WHEN excluded.started_at IS NULL THEN started_at
      WHEN excluded.state = 'offline' AND excluded.started_at <= started_at + 30000 THEN started_at
      ELSE excluded.started_at END,
    checked_at = COALESCE(excluded.checked_at, checked_at),
    attempted_at = excluded.attempted_at
  WHERE excluded.attempted_at > attempted_at
     OR (excluded.attempted_at = attempted_at AND state = 'unknown')`;

export async function refresh(db, query = queryChannel, attemptedAt = Date.now()) {
  let observation;
  try {
    observation = await query();
  } catch (error) {
    console.warn('Could not check the channel', error.message);
    observation = { state: 'unknown', startedAt: null };
  }
  const checkedAt = observation.state === 'unknown' ? null : Date.now();
  await db.prepare(save).bind(observation.state, observation.startedAt, checkedAt, attemptedAt).run();
}

function readRow(db) {
  return db.prepare(`
    SELECT state, started_at AS startedAt, checked_at AS checkedAt, attempted_at AS attemptedAt
    FROM channel_status WHERE id = 1`).first();
}

function expired(row, now) {
  return row?.checkedAt == null || now - row.checkedAt > maxAge;
}

async function recover(db, row, query) {
  const now = Date.now();
  if (!row || now - row.attemptedAt >= retryInterval) {
    const claimed = await db.prepare(reserve).bind(now, now - maxAge, now - retryInterval).first();
    if (claimed) {
      await refresh(db, query, now);
      return readRow(db);
    }
    row = await readRow(db);
  }

  // Give a concurrent check a chance to finish without making another IVR call.
  for (const delay of [200, 500, 1000, 1600, 2200, 2500]) {
    if (!row || !expired(row, Date.now())) break;
    const remaining = queryTimeout - (Date.now() - row.attemptedAt);
    if (remaining <= 0) break;
    await new Promise(resolve => setTimeout(resolve, Math.min(delay, remaining)));
    row = await readRow(db);
  }
  return row;
}

export async function readStatus(db, query = queryChannel) {
  let row = await readRow(db);
  if (expired(row, Date.now())) row = await recover(db, row, query);
  const now = Date.now();
  return {
    state: expired(row, now) ? 'unknown' : row.state,
    startedAt: row?.startedAt ?? null,
    checkedAt: row?.checkedAt ?? null,
    now,
  };
}
