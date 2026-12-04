"""Export upcoming Korean hololive shop tournaments from BushiNavi Global."""

import argparse
import json
import re
from datetime import datetime, timedelta, timezone
from pathlib import Path

SEARCH_URL = "https://www.en.bushi-navi.com/event?game_title_id%5B%5D=108&country_id=170"
KST = timezone(timedelta(hours=9))
TITLE = re.compile(r"^\[JP\]\[(Monthly|Casual)\] hololive OFFICIAL CARD GAME Shop Tournament")
SESSION_TIME = re.compile(r"([A-Z][a-z]{2}-\d{2}-\d{4} \d{1,2}:\d{2} [AP]M)\s*\(KST\)")
CAPACITY = re.compile(r"(\d+)\s*People")
RESULTS = re.compile(r"Showing ([\d,]+) - ([\d,]+) of ([\d,]+) results")
CARDS = ".event-search-result-box"
READ_CARDS = """cards => cards.map(card => {
    const title = card.querySelector('.event-title');
    const sessions = [...card.querySelectorAll('.eseb-date-list-detail-body')].map(row => ({
        time: row.children[0]?.textContent ?? '',
        capacity: row.children[1]?.textContent ?? '',
        canceled: Boolean(row.querySelector('.icon-canceled')),
    }));
    return {title: title?.textContent.trim() ?? '',
            url: title?.closest('a')?.href ?? '', text: card.innerText, sessions};
})"""
WAIT_FOR_RESULTS = r"""({end, selector, seen, total}) => {
    const match = document.body.innerText.match(/Showing ([\d,]+) - ([\d,]+) of ([\d,]+) results/);
    if (!match) return false;
    const [start, pageEnd, resultCount] = match.slice(1).map(value => Number(value.replaceAll(',', '')));
    if (start !== end + 1 || pageEnd < start || pageEnd > resultCount ||
        (total !== null && resultCount !== total)) return false;

    const cards = [...document.querySelectorAll(selector)];
    if (cards.length !== pageEnd - start + 1) return false;
    const key = JSON.stringify(cards.map(card => [
        card.querySelector('.event-title')?.closest('a')?.href ?? '',
        card.innerText,
    ]));
    return !seen.includes(key) && {key, pageEnd, resultCount};
}"""


def parse_card(card):
    kind = TITLE.match(card["title"])
    if not kind or "South Korea" not in card["text"]:
        return []

    lines = card["text"].splitlines()
    if not card["sessions"] or len(lines) < 3 or not card["url"].startswith(
        "https://www.en.bushi-navi.com/event?"
    ):
        raise ValueError(f"Unrecognized tournament card: {card['title']}")

    events = []
    for session in card["sessions"]:
        time = SESSION_TIME.search(session["time"])
        if not time:
            raise ValueError(f"Unrecognized tournament time: {session['time']}")
        capacity = CAPACITY.fullmatch(session["capacity"].strip())
        events.append({
            "kind": kind[1].lower(),
            "shop": lines[2].strip(),
            "startsAt": datetime.strptime(time[1], "%b-%d-%Y %I:%M %p")
            .replace(tzinfo=KST).isoformat(),
            "capacity": int(capacity[1]) if capacity else None,
            "canceled": session["canceled"],
            "url": card["url"],
        })
    return events


def collect(page):
    from playwright.sync_api import TimeoutError as PlaywrightTimeoutError

    page.goto(SEARCH_URL, wait_until="domcontentloaded")
    summary = page.get_by_text(RESULTS, exact=True)
    end = 0
    total = None
    seen = []
    events = {}
    while True:
        try:
            ready = page.wait_for_function(
                WAIT_FOR_RESULTS,
                arg={"end": end, "selector": CARDS, "seen": seen, "total": total},
                polling=100,
            ).json_value()
        except PlaywrightTimeoutError as error:
            visible_ranges = summary.all_text_contents()
            card_count = page.locator(CARDS).count()
            raise ValueError(
                f"BushiNavi did not load a new, complete results page after card {end} "
                f"(reported ranges: {visible_ranges!r}; rendered cards: {card_count})"
            ) from error

        start, page_end, total = (
            int(value.replace(",", "")) for value in RESULTS.search(summary.inner_text()).groups()
        )
        cards = page.locator(CARDS).evaluate_all(READ_CARDS)
        if (start != end + 1 or page_end != ready["pageEnd"] or total != ready["resultCount"]
                or len(cards) != page_end - start + 1):
            raise ValueError("BushiNavi results changed while reading the page")
        seen.append(ready["key"])

        for card in cards:
            for event in parse_card(card):
                key = (event["url"], event["startsAt"])
                if key not in events or event["canceled"]:
                    events[key] = event

        if page_end == total:
            break
        end = page_end
        # The loading overlay can still cover Next after new results have rendered.
        # Trigger the pager directly after validating the current results page.
        page.get_by_text("Next >", exact=True).first.dispatch_event("click")

    if not events:
        raise ValueError("BushiNavi returned no recognizable Korean hololive tournaments")
    today = datetime.now(KST).date().isoformat()
    return sorted(
        (event for event in events.values() if event["startsAt"][:10] >= today),
        key=lambda event: (event["startsAt"], event["shop"], event["kind"], event["url"]),
    )


def main():
    from playwright.sync_api import sync_playwright

    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("output", type=Path)
    cli.add_argument("--channel", help="Use an installed browser channel, such as chrome")
    args = cli.parse_args()
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(channel=args.channel)
        page = browser.new_page()
        page.set_default_timeout(20_000)
        events = collect(page)
        browser.close()

    payload = {"fetchedAt": datetime.now(timezone.utc).isoformat(timespec="seconds"), "events": events}
    args.output.write_text(json.dumps(payload, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"Exported {len(events)} upcoming tournament sessions")


if __name__ == "__main__":
    main()
