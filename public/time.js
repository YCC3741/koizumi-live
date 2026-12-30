const clock = new Intl.DateTimeFormat('zh-TW', {
  timeZone: 'Asia/Taipei', hourCycle: 'h23',
  hour: '2-digit', minute: '2-digit', second: '2-digit',
});

const calendar = new Intl.DateTimeFormat('zh-TW', {
  timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit',
});

export function taipeiTime(ms, withDate = false) {
  return (withDate ? calendar.format(ms) + ' ' : '') + clock.format(ms);
}

export function elapsed(startedAt, now) {
  const total = Math.max(0, Math.floor((now - startedAt) / 1000));
  const twoDigits = n => String(n).padStart(2, '0');
  return {
    days: Math.floor(total / 86400),
    hours: twoDigits(Math.floor(total / 3600) % 24),
    minutes: twoDigits(Math.floor(total / 60) % 60),
    seconds: twoDigits(total % 60),
  };
}
