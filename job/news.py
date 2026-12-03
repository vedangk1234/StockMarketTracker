from urllib.parse import quote


def _default_rss_parser(url: str):
    import feedparser

    return feedparser.parse(url)


def fetch_news(company_name: str, *, rss_parser=None) -> dict | None:
    parser = rss_parser or _default_rss_parser
    url = f"https://news.google.com/rss/search?q={quote(company_name)}&hl=en-IN&gl=IN&ceid=IN:en"
    try:
        feed = parser(url)
    except Exception:
        return None
    entries = getattr(feed, "entries", [])
    if not entries:
        return None
    entry = entries[0]
    source = getattr(getattr(entry, "source", None), "title", None)
    return {
        "headline": getattr(entry, "title", None),
        "url": getattr(entry, "link", None),
        "source": source,
        "published": getattr(entry, "published", None),
    }
