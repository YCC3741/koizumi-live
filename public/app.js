import { elapsed, taipeiTime } from './time.js';

const get = id => document.getElementById(id);
const pollInterval = 60_000;
const labels = { live: '開台中', offline: '已關台', unknown: '狀態未確認' };
let snapshot = {};
let pending = false;
let lastRequest = 0;
let nextPoll;
let ticking;

function tick() {
  const now = snapshot.now + (performance.now() - snapshot.receivedAt);
  const duration = elapsed(snapshot.startedAt, now);
  get('day-group').hidden = !duration.days;
  for (const [part, value] of Object.entries(duration)) {
    const element = get(part);
    if (element.textContent !== String(value)) element.textContent = value;
  }
}

function synchroniseTimer() {
  clearInterval(ticking);
  if (document.hidden || get('timer').hidden) return;
  tick();
  ticking = setInterval(tick, 1000);
}

function render(data) {
  snapshot = { ...data, receivedAt: performance.now() };
  const { state, startedAt, checkedAt } = snapshot;
  const live = state === 'live';
  const unknown = state === 'unknown';
  const showTimer = !unknown && Boolean(startedAt);

  if (document.body.dataset.state !== state) {
    document.body.dataset.state = state;
    get('status').textContent = labels[state];
    get('link-text').textContent = live ? '前往 Twitch 觀看' : '前往 Twitch 頻道';
    document.title = '小熊貓泉' + (unknown ? '・' : '') + labels[state] + '｜Koizumi Live';
  }
  get('updated').textContent = checkedAt ? '最後確認 ' + taipeiTime(checkedAt, unknown) : '重新查詢';
  get('caption').textContent = live ? '已開台' : '距離上次開台已過';
  if (unknown) get('caption').textContent = '暫時無法確認，稍後會自動重試。';
  else if (!startedAt) get('caption').textContent = '尚無上次開台紀錄';

  get('detail').hidden = !startedAt;
  if (startedAt) {
    const prefix = live ? '開台時間' : unknown ? '最近紀錄' : '上次開台';
    get('detail').textContent = prefix + '　' + taipeiTime(startedAt, true) + '（台灣時間）';
  }
  get('timer').hidden = !showTimer;
  synchroniseTimer();
}

function schedule() {
  clearTimeout(nextPoll);
  if (!document.hidden) {
    const remaining = Math.max(0, lastRequest + pollInterval - Date.now());
    nextPoll = setTimeout(update, remaining);
  }
}

async function update() {
  if (pending || document.hidden) return;
  pending = true;
  lastRequest = Date.now();
  get('refresh').setAttribute('aria-busy', 'true');
  try {
    const res = await fetch('/api/status', { signal: AbortSignal.timeout(10000), cache: 'no-store' });
    if (!res.ok) throw new Error('Status unavailable');
    const data = await res.json();
    if (!Object.hasOwn(labels, data.state) || !Number.isFinite(data.now)) throw new Error('Invalid response');
    render(data);
  } catch {
    render({ ...snapshot, state: 'unknown' });
  } finally {
    pending = false;
    get('refresh').removeAttribute('aria-busy');
    schedule();
  }
}

get('refresh').addEventListener('click', update);
document.addEventListener('visibilitychange', () => {
  if (document.hidden || Date.now() - lastRequest < pollInterval) synchroniseTimer();
  schedule();
});
update();
