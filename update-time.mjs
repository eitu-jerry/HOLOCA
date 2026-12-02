const formatter = new Intl.DateTimeFormat("en-US", {
  timeZone: "Asia/Seoul",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h12",
});

export function formatUpdateTime(timestamp) {
  const { year, month, day, dayPeriod, hour, minute } = Object.fromEntries(
    formatter.formatToParts(timestamp).map(({ type, value }) => [type, value]),
  );
  return `${year}. ${month}. ${day} ${dayPeriod} ${hour}:${minute}`;
}
