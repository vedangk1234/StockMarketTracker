from types import SimpleNamespace
from job.news import fetch_news


def _feed(entries):
    return SimpleNamespace(entries=entries)


def test_returns_first_entry():
    entry = SimpleNamespace(
        title="Reliance hits record", link="https://news/x",
        source=SimpleNamespace(title="ET"), published="2026-12-03",
    )
    result = fetch_news("Reliance Industries Ltd", rss_parser=lambda url: _feed([entry]))
    assert result == {"headline": "Reliance hits record", "url": "https://news/x", "source": "ET", "published": "2026-12-03"}


def test_no_entries_returns_none():
    assert fetch_news("X", rss_parser=lambda url: _feed([])) is None


def test_parser_error_returns_none():
    def boom(url):
        raise RuntimeError("rss down")

    assert fetch_news("X", rss_parser=boom) is None


def test_query_is_url_encoded():
    captured = {}

    def capture(url):
        captured["url"] = url
        return _feed([])

    fetch_news("Tata Consultancy Services Ltd", rss_parser=capture)
    assert "Tata%20Consultancy" in captured["url"] or "Tata+Consultancy" in captured["url"]
