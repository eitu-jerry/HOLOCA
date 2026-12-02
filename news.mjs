const list = document.querySelector("#news-list");
const status = document.querySelector("#news-status");
const retry = document.querySelector("#news-retry");
const updated = document.querySelector("#news-updated");
const updatedTime = document.querySelector("#news-updated-time");
const dateFormatter = new Intl.DateTimeFormat("ko-KR", {
  timeZone: "Asia/Seoul",
  year: "numeric",
  month: "long",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

async function loadNews() {
  status.hidden = false;
  status.textContent = "공식 공지를 불러오는 중…";
  if (document.activeElement === retry) status.focus();
  retry.hidden = true;

  try {
    const response = await fetch("./data/news.json", { cache: "no-store" });
    if (!response.ok) throw new Error(`News request failed (${response.status})`);

    const news = await response.json();
    const articles = Array.isArray(news) ? news : news.articles;
    if (articles.length === 0) {
      list.replaceChildren();
      status.textContent = "표시할 공지가 없습니다.";
      return;
    }

    const items = articles.map(({ url, date, title, imageUrl }) => {
      const item = document.createElement("li");
      const link = document.createElement("a");
      const text = document.createElement("div");
      const time = document.createElement("time");
      const headline = document.createElement("strong");

      link.href = url;
      time.className = "news-meta";
      time.dateTime = date.replaceAll(".", "-");
      time.textContent = date;
      headline.textContent = title;

      if (imageUrl) {
        const image = document.createElement("img");
        image.className = "news-thumbnail";
        image.alt = "";
        image.loading = "lazy";
        image.addEventListener("error", () => image.remove(), { once: true });
        image.src = imageUrl;
        link.append(image);
      }
      text.className = "news-copy";
      text.append(time, headline);
      link.append(text);
      item.append(link);
      return item;
    });
    list.replaceChildren(...items);
    const fetchedAt = Date.parse(news.fetchedAt);
    if (Number.isFinite(fetchedAt)) {
      updatedTime.dateTime = news.fetchedAt;
      updatedTime.textContent = dateFormatter.format(fetchedAt);
    }
    updated.hidden = !Number.isFinite(fetchedAt);
    if (document.activeElement === status) list.querySelector("a").focus();
    status.hidden = true;
    status.textContent = "";
  } catch {
    status.textContent = "공식 공지를 불러오지 못했습니다. 다시 시도하거나 일본어판 전체 공지를 열어 주세요.";
    retry.hidden = false;
  }
}

retry.addEventListener("click", loadNews);
await loadNews();
