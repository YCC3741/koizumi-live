const login = 'koizumi_000';
const endpoint = 'https://api.ivr.fi/v2/twitch/user?login=' + login;
export const queryTimeout = 8000;

function parseStart(value, now) {
  if (typeof value !== 'string' || !/^\d{4}-\d\d-\d\dT/.test(value)) return null;
  const time = Date.parse(value);
  return Number.isFinite(time) && time > 0 && time <= now ? time : null;
}

export function parseChannel(payload, now) {
  const user = Array.isArray(payload) && payload.find((item) => item?.login === login);
  if (!user) throw new Error('Missing channel');

  if (user.stream === null) {
    const value = user.lastBroadcast?.startedAt;
    const startedAt = parseStart(value, now);
    if (value != null && startedAt === null) throw new Error('Invalid broadcast date');
    return { state: 'offline', startedAt };
  }

  const startedAt = parseStart(user.stream?.createdAt, now);
  if (user.stream?.type !== 'live' || startedAt === null) {
    throw new Error('Unrecognised stream data');
  }
  return { state: 'live', startedAt };
}

export async function queryChannel(request = fetch) {
  const response = await request(endpoint, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(queryTimeout),
  });
  if (!response.ok) throw new Error('IVR returned ' + response.status);
  return parseChannel(await response.json(), Date.now());
}
