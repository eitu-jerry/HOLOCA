"""Merge ranked Deck Log records into the tournament deck snapshot."""

from collections import Counter
from datetime import date, datetime
from html import unescape
import json
from pathlib import Path
import re
import sys
from urllib.error import HTTPError
from urllib.request import Request, urlopen
from zoneinfo import ZoneInfo

META = "https://raw.githubusercontent.com/holocardgame-meta/holocardgame-meta.github.io/master/web/data/decklog_decks.json"
PORTAL = "https://trecaportal.com"
PUBLISHED = "https://eitu-jerry.github.io/HOLOCA/data/tournament-decks.json"
GROUPS = (("oshi_cards", "推しホロメン", 1), ("main_deck", "メインデッキ", 50),
          ("cheer_deck", "エールデッキ", 20))
RANK = re.compile(
    r"^(?:(?:Individual|Trio)(?: [A-Z])? )?"
    r"(?:(?:Preliminary|Qualifier|Finals?)(?: [A-Z])? )?(\d+)(?:st|nd|rd|th)\b",
    re.IGNORECASE,
)
CODE = re.compile(r"[A-Z0-9]{4,8}")


def download(url, etag=None):
    headers = {"User-Agent": "HOLOCA tournament deck snapshot"}
    if etag:
        headers["If-None-Match"] = etag
    with urlopen(Request(url, headers=headers), timeout=12) as response:
        return response.read(), response.headers.get("ETag")


def meta_records(raw, known):
    for entry in json.loads(raw):
        code = entry["deck_code"].upper()
        placement = entry["placement"] or ""
        rank = RANK.match(placement)
        if code in known or not CODE.fullmatch(code) or rank is None:
            continue
        played = date.fromisoformat(entry["event_date"]).isoformat()
        names, groups = {}, {}
        for field, _, _ in GROUPS:
            counts = Counter()
            for card in entry[field]:
                number = card["card_id"]
                counts[number] += card["count"]
                names[number] = card["name"]
            groups[field] = dict(counts)
        yield dict(title=entry["title"], oshi=entry["oshi"], event=entry["event"],
                   event_date=played, placement=placement, code=code,
                   rank=int(rank[1]), **groups), names


def portal_record(raw, event_id, code, rank, played):
    html = unescape(raw.decode())
    event = re.search(rf'href="{PORTAL}/tournaments/{event_id}/"[^>]*>([^<]+)</a>', html)
    actual_date = re.search(r"開催日</span><b>(\d+)/(\d+)/(\d+)</b>", html)
    actual_rank = re.search(r"順位</span><b>(\d+)位</b>", html)
    if (not event or not actual_date or not actual_rank or
            date(*map(int, actual_date.groups())).isoformat() != played or int(actual_rank[1]) != rank):
        raise ValueError(f"Unverified tournament metadata for {code}")

    names, groups = {}, {}
    for field, heading, expected in GROUPS:
        start = html.index(f"<h2>{heading}</h2>")
        end = html.index("</a></div>", start)
        counts = Counter()
        for quantity, number, name in re.findall(
            r'tp6200-qty">×(\d+)</span>.*?<small>[^<]*?\b(h[A-Z]+\d+-\d+)</small><strong>([^<]+)</strong>',
            html[start:end], re.S,
        ):
            counts[number] += int(quantity)
            names[number] = name
        if sum(counts.values()) != expected:
            raise ValueError(f"Unexpected {field} count for {code}")
        groups[field] = dict(counts)

    oshi = names[next(iter(groups["oshi_cards"]))]
    placement = {1: "1st", 2: "2nd", 3: "3rd"}.get(rank, f"{rank}th")
    return dict(title=f"{oshi} 大会デッキ", oshi=oshi, event=event[1].strip(),
                event_date=played, placement=placement, code=code, rank=rank, **groups), names


def portal_records(known, since):
    raw, _ = download(f"{PORTAL}/tournaments/")
    index = unescape(raw.decode())
    events = re.findall(
        rf'href="{PORTAL}/tournaments/(\d+)/"[^>]*>(?:(?!</a>).)*?'
        r'<small>\s*(\d+)年(\d+)月(\d+)日',
        index, re.S,
    )
    if not events:
        raise ValueError("No entries in Holoca Portal tournament index")
    for event_id, year, month, day in events:
        played = date(int(year), int(month), int(day)).isoformat()
        if played < since:
            continue
        contents, _ = download(f"{PORTAL}/tournaments/{event_id}/")
        slugs = dict.fromkeys(re.findall(
            rf'{PORTAL}/deck/(bushi-navi-{event_id}-rank-(\d+)-([a-z0-9]+))/', contents.decode(),
        ))
        for slug, rank, code in slugs:
            code = code.upper()
            if code not in known and CODE.fullmatch(code):
                detail, _ = download(f"{PORTAL}/deck/{slug}/")
                yield portal_record(detail, event_id, code, int(rank), played)


def merge(published, seed):
    snapshot = dict(published)
    snapshot["cards"] = published["cards"] | seed["cards"]
    snapshot["originalNames"] = published["originalNames"] | seed["originalNames"]
    decks = {deck["code"]: deck for deck in published["decks"]}
    decks.update({deck["code"]: deck for deck in seed["decks"]})
    known = decks.keys()
    newest = max(deck["event_date"] for deck in decks.values())
    before = len(decks)

    def add(records):
        for deck, names in records:
            decks.setdefault(deck["code"], deck)
            for number, name in names.items():
                snapshot["cards"].setdefault(number, name)
                snapshot["originalNames"].setdefault(number, name)

    try:
        raw, etag = download(META, published.get("metaETag"))
        add(list(meta_records(raw, known)))
        if etag:
            snapshot["metaETag"] = etag
    except HTTPError as error:
        if error.code != 304:
            print(f"::warning::HOLOCARD META download failed ({error.code})")
    except (ValueError, KeyError, TypeError, OSError) as error:
        print(f"::warning::HOLOCARD META refresh failed: {error}")

    try:
        add(portal_records(known, newest))
    except (ValueError, KeyError, TypeError, OSError) as error:
        print(f"::warning::Holoca Portal refresh stopped: {error}")

    snapshot["decks"] = sorted(decks.values(), key=lambda deck: deck["event_date"], reverse=True)
    snapshot["snapshotDate"] = max(published["snapshotDate"], seed["snapshotDate"])
    if len(decks) > before:
        snapshot["snapshotDate"] = datetime.now(ZoneInfo("Asia/Seoul")).date().isoformat()
    return snapshot


def main():
    output = Path(sys.argv[1])
    seed = json.loads(Path("data/tournament-decks.json").read_text())
    try:
        raw, _ = download(PUBLISHED + "?run=" + sys.argv[2])
        published = json.loads(raw)
    except HTTPError as error:
        if error.code != 404:
            raise
        published = seed
    snapshot = merge(published, seed)
    output.write_text(json.dumps(snapshot, ensure_ascii=False, separators=(",", ":")) + "\n")
    print(f"Tournament decks: {len(snapshot['decks'])} ({len(snapshot['decks']) - len(published['decks'])} added)")
    if snapshot != published:
        with Path(sys.argv[3]).open("a") as actions_output:
            actions_output.write("publish=true\n")


if __name__ == "__main__":
    main()
