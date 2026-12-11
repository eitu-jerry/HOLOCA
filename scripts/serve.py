"""Serve the card library and fetch the current official news on demand."""

import argparse
import json
import re
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from functools import partial
from html.parser import HTMLParser
from http.client import HTTPException
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urljoin, urlsplit
from urllib.request import urlopen

OFFICIAL_NEWS = "https://hololive-official-cardgame.com/news/"
ARTICLE_PATH = re.compile(r"/(?:news/post|news_detail)/[^/]+/?$")
ROOT = Path(__file__).resolve().parent.parent


class OfficialNewsParser(HTMLParser):
    def __init__(self):
        super().__init__()
        self.articles = []
        self.article = None
        self.field = None

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == "a":
            url = urljoin(OFFICIAL_NEWS, attrs.get("href", ""))
            parts = urlsplit(url)
            if (
                parts.scheme == "https"
                and parts.netloc == urlsplit(OFFICIAL_NEWS).netloc
                and ARTICLE_PATH.fullmatch(parts.path)
            ):
                self.article = {"url": url, "date": "", "title": ""}
        if self.article is not None:
            if tag == "time":
                self.field = "date"
            elif tag == "p" and "text" in attrs.get("class", "").split():
                self.field = "title"

    def handle_data(self, data):
        if self.field is not None:
            self.article[self.field] += data

    def handle_endtag(self, tag):
        if (tag == "time" and self.field == "date") or (
            tag == "p" and self.field == "title"
        ):
            self.field = None
        if tag == "a" and self.article is not None:
            article = self.article
            article["title"] = " ".join(article["title"].split())
            article["date"] = article["date"].strip()
            if article["title"] and re.fullmatch(r"\d{4}\.\d{2}\.\d{2}", article["date"]):
                self.articles.append(article)
            self.article = None
            self.field = None


class OpenGraphImageParser(HTMLParser):
    def __init__(self, page_url):
        super().__init__()
        self.page_url = page_url
        self.image_url = None

    def handle_starttag(self, tag, attrs):
        if tag != "meta" or self.image_url:
            return
        attrs = dict(attrs)
        if attrs.get("property") != "og:image":
            return
        content = (attrs.get("content") or "").strip()
        if content:
            url = urljoin(self.page_url, content)
            parts = urlsplit(url)
            if parts.scheme == "https" and parts.hostname:
                self.image_url = url


def fetch_article_image(url):
    try:
        with urlopen(url, timeout=4) as response:
            parser = OpenGraphImageParser(response.geturl())
            html = response.read(256 * 1024)
            parser.feed(html.decode(response.headers.get_content_charset() or "utf-8", errors="replace"))
            return parser.image_url
    except (OSError, HTTPException, ValueError, LookupError):
        return None


def fetch_news():
    with urlopen(OFFICIAL_NEWS, timeout=8) as response:
        parser = OfficialNewsParser()
        parser.feed(response.read().decode(response.headers.get_content_charset() or "utf-8"))
        parser.close()
    if not parser.articles:
        raise ValueError("Official news page returned no recognizable articles")
    with ThreadPoolExecutor(max_workers=8) as executor:
        images = executor.map(fetch_article_image, (article["url"] for article in parser.articles))
        for article, image_url in zip(parser.articles, images):
            if image_url:
                article["imageUrl"] = image_url
    return {
        "fetchedAt": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "articles": parser.articles,
    }


def export_news(path):
    path.write_text(json.dumps(fetch_news(), ensure_ascii=False) + "\n", encoding="utf-8")


class LibraryServer(ThreadingHTTPServer):
    # Chrome can request many ES modules at once when opening the deck editor.
    request_queue_size = 64


class Handler(SimpleHTTPRequestHandler):
    def do_GET(self):
        path = urlsplit(self.path).path
        if path not in ("/api/news", "/data/news.json"):
            super().do_GET()
            return

        try:
            news = fetch_news()
        except (OSError, ValueError) as error:
            self.log_error("Official news request failed: %s", error)
            self.send_error(502, "Could not load official news")
            return

        payload = news["articles"] if path == "/api/news" else news
        body = (json.dumps(payload, ensure_ascii=False) + "\n").encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--export-news", type=Path, metavar="PATH")
    args = cli.parse_args()
    if args.export_news:
        export_news(args.export_news)
    else:
        with LibraryServer(("127.0.0.1", 8000), partial(Handler, directory=ROOT)) as server:
            server.serve_forever()
