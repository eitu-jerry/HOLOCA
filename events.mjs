import { plan } from './records-model.mjs';
import { records, watchRecords } from './record-session.mjs';
import { favorites } from './site-account.mjs';
import { venueName } from './venue-favorites.mjs';
import { formatUpdateTime } from "./update-time.mjs";

const agenda = document.querySelector("#events-agenda");
const scroll = document.querySelector("#events-scroll");
const timeHeadings = document.querySelector("#events-time-headings");
const dateRows = document.querySelector("#events-date-rows");
const status = document.querySelector("#events-status");
const filter = document.querySelector("#events-filter");
const kind = document.querySelector("#event-kind");
const updated = document.querySelector("#events-updated");
const updatedTime = document.querySelector("#events-updated-time");
const periodNav = document.querySelector("#events-period");
const periodLabel = document.querySelector("#events-period-label");
const previous = document.querySelector("#events-prev");
const next = document.querySelector("#events-next");

const only = document.querySelector('#favorite-only');
const venueError = document.querySelector('#venue-error');
let favoriteOnly = new URLSearchParams(location.search).get('favorites') === '1';

function reportError(error) {
  venueError.hidden = false;
  venueError.textContent = error.message;
}

function updateStar(button) {
  const selected = favorites.names.includes(button.dataset.venue);
  button.setAttribute('aria-pressed', String(selected));
  button.textContent = selected ? '★' : '☆';
}

const labels = { monthly: "먼슬리", casual: "캐주얼" };

const dayFormatter = new Intl.DateTimeFormat("ko-KR", {
  timeZone: "UTC",
  month: "numeric",
  day: "numeric",
  weekday: "short",
});

function groupPeriods(events) {
  const groups = new Map();
  for (const event of events) {
    const day = new Date(event.startsAt.slice(0, 10));
    const offset = (day.getUTCDay() + 6) % 7;
    const weekend = offset >= 5;
    const start = new Date(day);
    start.setUTCDate(day.getUTCDate() - offset + (weekend ? 5 : 0));
    const key = start.toISOString().slice(0, 10);
    if (!groups.has(key)) {
      const end = new Date(start);
      end.setUTCDate(start.getUTCDate() + (weekend ? 1 : 4));
      groups.set(key, { weekend, start, end, events: [] });
    }
    groups.get(key).events.push(event);
  }
  return [...groups.keys()].sort().map(key => groups.get(key));
}

const planStatus = document.querySelector('#plan-status');
function updatePlan(button) {
  const saved = records.rows.find(row => row.id === button.dataset.plan);
  button.textContent = saved ? (saved.played ? '전적 보기 →' : '✓ 참가 예정 →') : '+ 참가 예정';
  button.dataset.saved = String(!!saved);
}
records.addEventListener('change', () => document.querySelectorAll('[data-plan]').forEach(updatePlan));
watchRecords(error => { planStatus.textContent = error.message; });

function eventLink(event, showTime = false) {
  const link = document.createElement("a");
  const shop = document.createElement("strong");
  const details = document.createElement("span");
  const badge = document.createElement("span");

  link.href = event.url;
  link.className = "event-link";
  if (event.canceled) link.classList.add("event-canceled");
  shop.textContent = event.shop;
  details.className = "news-meta event-details";
  badge.className = "event-kind";
  badge.dataset.kind = event.kind;
  badge.textContent = labels[event.kind];
  const capacity = event.capacity == null ? "" : `정원 ${event.capacity}명`;
  details.append(badge, [capacity, event.canceled && "취소"].filter(Boolean).join(" · "));
  if (showTime) {
    const time = document.createElement("time");
    time.dateTime = event.startsAt;
    time.textContent = event.startsAt.slice(11, 16);
    link.append(time);
  }
  link.append(shop, details);
  const entry = document.createElement('div');
  entry.className = 'event-entry';
  const star = document.createElement('button');
  star.type = 'button';
  star.className = 'venue-star';
  star.dataset.venue = venueName(event.shop);
  star.setAttribute('aria-label', event.shop + ' 즐겨찾기');
  updateStar(star);
  star.onclick = async () => {
    venueError.hidden = true;
    const buttons = document.querySelectorAll('.venue-star');
    buttons.forEach(button => { button.disabled = true; });
    try {
      await favorites.set(event.shop, !favorites.names.includes(star.dataset.venue));
    } catch (error) {
      reportError(error);
    } finally {
      buttons.forEach(button => { button.disabled = false; });
      if (star.isConnected) star.focus({ preventScroll: true });
      else only.focus({ preventScroll: true });
    }
  };
  entry.append(link, star);
  const item = plan(event);
  if (item) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'plan-event secondary';
    button.dataset.plan = item.id;
    updatePlan(button);
    button.onclick = async () => {
      if (button.dataset.saved === 'true') {
        location.href = './records.html#' + item.id;
        return;
      }
      button.disabled = true;
      try {
        await records.save(item);
        planStatus.textContent = event.shop + ' 대회를 개인 일정에 저장했습니다. 부시나비 신청은 별도입니다.';
      } catch (error) {
        planStatus.textContent = error.message;
        await records.refresh().catch(() => {});
      } finally { button.disabled = false; }
    };
    entry.append(button);
  }
  return entry;
}

function render(events) {
  const bySlot = new Map();
  const byDate = new Map();
  for (const event of events) {
    if (favoriteOnly && !favorites.names.includes(venueName(event.shop))) continue;
    if (kind.value && event.kind !== kind.value) continue;
    const slot = event.startsAt.slice(0, 16);
    if (!bySlot.has(slot)) bySlot.set(slot, []);
    bySlot.get(slot).push(event);
    const date = slot.slice(0, 10);
    if (!byDate.has(date)) byDate.set(date, []);
    byDate.get(date).push(event);
  }
  const dates = [...byDate.keys()].sort();
  agenda.replaceChildren(...dates.map(date => {
    const section = document.createElement("section");
    const heading = document.createElement("h2");
    const day = document.createElement("time");
    day.dateTime = date;
    day.textContent = dayFormatter.format(new Date(date));
    heading.append(day);
    const list = document.createElement("ul");
    list.setAttribute("role", "list");
    for (const event of [...byDate.get(date)].sort((a, b) => a.startsAt.localeCompare(b.startsAt))) {
      const item = document.createElement("li");
      item.append(eventLink(event, true));
      list.append(item);
    }
    section.append(heading, list);
    return section;
  }));

  const times = [...new Set([...bySlot.keys()].map(slot => slot.slice(11, 16)))].sort();

  const corner = timeHeadings.firstElementChild;
  timeHeadings.replaceChildren(corner, ...times.map(time => {
    const header = document.createElement("th");
    const start = document.createElement("time");
    header.scope = "col";
    start.dateTime = time;
    start.textContent = time;
    header.append(start);
    return header;
  }));

  dateRows.replaceChildren(...dates.map(date => {
    const row = document.createElement("tr");
    const header = document.createElement("th");
    const day = document.createElement("time");
    header.scope = "row";
    day.dateTime = date;
    day.textContent = dayFormatter.format(new Date(date));
    header.append(day);
    row.append(header);

    for (const time of times) {
      const cell = document.createElement("td");
      const slot = bySlot.get(`${date}T${time}`) ?? [];
      cell.append(...slot.map(event => eventLink(event)));
      row.append(cell);
    }
    return row;
  }));

  status.textContent = bySlot.size ? "" : "표시할 예정 대회가 없습니다.";
  if (!bySlot.size && favoriteOnly) {
    status.textContent = favorites.names.length
      ? '즐겨찾기한 대회장에 조건에 맞는 예정 대회가 없습니다.'
      : '즐겨찾기한 대회장이 없습니다. 필터를 끄고 매장 옆 ☆을 눌러 추가하세요.';
  }
  status.hidden = bySlot.size > 0;
  scroll.hidden = bySlot.size === 0;
  agenda.hidden = bySlot.size === 0;
}

try {
  const response = await fetch("./data/events.json");
  if (!response.ok) throw new Error(`Schedule request failed (${response.status})`);
  const { events, fetchedAt } = await response.json();
  const now = new Date();
  const today = new Date(now.getTime() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const upcoming = events.filter(event => event.startsAt.slice(0, 10) >= today);
  const periods = groupPeriods(upcoming);
  let periodIndex = 0;

  function showPeriod() {
    const period = periods[periodIndex];
    previous.disabled = periodIndex === 0;
    next.disabled = periodIndex === periods.length - 1;
    periodLabel.textContent = `${period.weekend ? "주말" : "평일"} · ${dayFormatter.format(period.start)} ~ ${dayFormatter.format(period.end)}`;
    render(period.events);
    scroll.scrollTop = 0;
    scroll.scrollLeft = 0;
  }

  function showSchedule() {
    only.setAttribute('aria-pressed', String(favoriteOnly));
    only.textContent = (favoriteOnly ? '★' : '☆') + ' 즐겨찾기만 보기';
    periodNav.hidden = favoriteOnly || !periods.length;
    if (favoriteOnly || !periods.length) render(upcoming);
    else showPeriod();
  }

  previous.onclick = () => { periodIndex--; showPeriod(); };
  next.onclick = () => { periodIndex++; showPeriod(); };
  kind.onchange = showSchedule;
  only.onclick = () => {
    favoriteOnly = !favoriteOnly;
    const url = new URL(location.href);
    if (favoriteOnly) url.searchParams.set('favorites', '1');
    else url.searchParams.delete('favorites');
    history.replaceState(history.state, '', url);
    showSchedule();
  };
  favorites.addEventListener('change', () => {
    if (favoriteOnly) showSchedule();
    else document.querySelectorAll('.venue-star').forEach(updateStar);
  });
  const refresh = () => {
    venueError.hidden = true;
    favorites.refresh().catch(reportError);
  };
  favorites.addEventListener('sessionchange', refresh);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
  window.addEventListener('online', refresh);
  showSchedule();
  refresh();

  const fetched = new Date(fetchedAt);
  if (Number.isFinite(fetched.getTime())) {
    updatedTime.dateTime = fetchedAt;
    updatedTime.textContent = formatUpdateTime(fetched);
    updated.hidden = false;
  }
  filter.hidden = upcoming.length === 0;
} catch {
  status.textContent = "대회 일정을 불러오지 못했습니다. 부시나비 공식 일정에서 확인해 주세요.";
}
