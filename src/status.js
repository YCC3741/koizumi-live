import { queryChannel } from './ivr.js';

const maxAge = 150_000;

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
  WHERE excluded.attempted_at > attempted_at`;

export async function refresh(db, query = queryChannel) {
  const attemptedAt = Date.now();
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

export async function readStatus(db) {
  const row = await db.prepare(`
    SELECT state, started_at AS startedAt, checked_at AS checkedAt
    FROM channel_status WHERE id = 1`).first();
  const now = Date.now();
  const fresh = row?.checkedAt && now - row.checkedAt <= maxAge;
  return {
    state: fresh ? row.state : 'unknown',
    startedAt: row?.startedAt ?? null,
    checkedAt: row?.checkedAt ?? null,
    now,
  };
}
