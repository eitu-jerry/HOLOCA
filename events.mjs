const scroll = document.querySelector("#events-scroll");
const dateRow = document.querySelector("#events-dates");
const timeRows = document.querySelector("#events-times");
const status = document.querySelector("#events-status");
const filter = document.querySelector("#events-filter");
const kind = document.querySelector("#event-kind");
const updated = document.querySelector("#events-updated");
const updatedTime = document.querySelector("#events-updated-time");

const formatter = new Intl.DateTimeFormat("ko-KR", {
  timeZone: "Asia/Seoul",
  dateStyle: "medium",
  timeStyle: "short",
});
const labels = { monthly: "먼슬리", casual: "캐주얼" };

const dayFormatter = new Intl.DateTimeFormat("ko-KR", {
  timeZone: "UTC",
  month: "numeric",
  day: "numeric",
  weekday: "short",
});

function eventLink(event) {
  const link = document.createElement("a");
  const shop = document.createElement("strong");
  const details = document.createElement("span");
  const badge = document.createElement("span");

  link.href = event.url;
  if (event.canceled) link.classList.add("event-canceled");
  shop.textContent = event.shop;
  details.className = "news-meta event-details";
  badge.className = "event-kind";
  badge.dataset.kind = event.kind;
  badge.textContent = labels[event.kind];
  const capacity = event.capacity == null ? "" : `정원 ${event.capacity}명`;
  details.append(badge, [capacity, event.canceled && "취소"].filter(Boolean).join(" · "));
  link.append(shop, details);
  return link;
}

function render(events) {
  const bySlot = new Map();
  const dates = [...new Set(events.map(event => event.startsAt.slice(0, 10)))].sort();
  const times = [...new Set(events.map(event => event.startsAt.slice(11, 16)))].sort();
  for (const event of events) {
    if (kind.value && event.kind !== kind.value) continue;
    const slot = event.startsAt.slice(0, 16);
    if (!bySlot.has(slot)) bySlot.set(slot, []);
    bySlot.get(slot).push(event);
  }

  const corner = dateRow.firstElementChild;
  dateRow.replaceChildren(corner, ...dates.map(date => {
    const header = document.createElement("th");
    const day = document.createElement("time");
    header.scope = "col";
    day.dateTime = date;
    day.textContent = dayFormatter.format(new Date(date));
    header.append(day);
    return header;
  }));

  timeRows.replaceChildren(...times.map(time => {
    const row = document.createElement("tr");
    const header = document.createElement("th");
    header.scope = "row";
    header.textContent = time;
    row.append(header);

    for (const date of dates) {
      const cell = document.createElement("td");
      const slot = bySlot.get(`${date}T${time}`) ?? [];
      cell.append(...slot.map(eventLink));
      row.append(cell);
    }
    return row;
  }));

  status.textContent = bySlot.size ? "" : "표시할 예정 대회가 없습니다.";
  status.hidden = bySlot.size > 0;
  scroll.hidden = bySlot.size === 0;
}

try {
  const response = await fetch("./data/events.json");
  if (!response.ok) throw new Error(`Schedule request failed (${response.status})`);
  const { events, fetchedAt } = await response.json();
  const now = new Date();
  const today = new Date(now.getTime() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const upcoming = events.filter(event => event.startsAt.slice(0, 10) >= today);
  render(upcoming);

  const fetched = new Date(fetchedAt);
  if (Number.isFinite(fetched.getTime())) {
    updatedTime.dateTime = fetchedAt;
    updatedTime.textContent = formatter.format(fetched);
    updated.hidden = false;
  }
  filter.hidden = upcoming.length === 0;
  kind.addEventListener("change", () => render(upcoming));
} catch {
  status.textContent = "대회 일정을 불러오지 못했습니다. 부시나비 공식 일정에서 확인해 주세요.";
}
