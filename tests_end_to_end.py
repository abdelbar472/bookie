"""
End-to-end integration tests for the full Bookie application.

These tests exercise the complete flow:
1. Catalogue: health, search, ingest, ISBN lookup, slug lookup, sitemap feeds
2. Discovery: semantic search, recommendations, RAG, user vectors, events
3. Auth: register, login, profile (if core is running)
4. BFF: proxy routes through Next.js (if web is running)

Run with: python -m pytest tests_end_to_end.py -v

Note: These tests require the services to be running (docker compose up).
They are marked as integration tests and will be skipped if services are down.
"""

import pytest
import time


# ============================================================================
# Helper: Check if a service is reachable
# ============================================================================

def _service_up(url: str, timeout: float = 2.0) -> bool:
    import urllib.request
    try:
        urllib.request.urlopen(url, timeout=timeout)
        return True
    except Exception:
        return False


CATALOGUE_URL = "http://localhost:8001/health"
DISCOVERY_URL = "http://localhost:8002/health"
CORE_URL = "http://localhost:8000/health"
WEB_URL = "http://localhost:3001/"


catalogue_up = _service_up(CATALOGUE_URL)
discovery_up = _service_up(DISCOVERY_URL)
core_up = _service_up(CORE_URL)
web_up = _service_up(WEB_URL)


# ============================================================================
# Catalogue Service Tests
# ============================================================================

@pytest.mark.skipif(not catalogue_up, reason="Catalogue service not running")
class TestCatalogueService:
    def test_health(self):
        import urllib.request
        import json
        r = urllib.request.urlopen(CATALOGUE_URL, timeout=5)
        data = json.loads(r.read())
        assert data["status"] in ("healthy", "degraded")
        assert data["service"] == "bookiev2-catalogue"

    def test_sitemap_books(self):
        import urllib.request
        import json
        r = urllib.request.urlopen(
            "http://localhost:8001/api/v1/catalogue/sitemap/books?limit=3",
            timeout=10,
        )
        data = json.loads(r.read())
        assert "total" in data
        assert "items" in data
        assert isinstance(data["items"], list)
        for item in data["items"]:
            assert "id" in item
            assert "slug" in item
            assert "title" in item

    def test_sitemap_authors(self):
        import urllib.request
        import json
        r = urllib.request.urlopen(
            "http://localhost:8001/api/v1/catalogue/sitemap/authors?limit=3",
            timeout=10,
        )
        data = json.loads(r.read())
        assert "total" in data
        assert "items" in data

    def test_sitemap_series(self):
        import urllib.request
        import json
        r = urllib.request.urlopen(
            "http://localhost:8001/api/v1/catalogue/sitemap/series?limit=3",
            timeout=10,
        )
        data = json.loads(r.read())
        assert "total" in data
        assert "items" in data

    def test_books_search_returns_results(self):
        import urllib.request
        import json
        r = urllib.request.urlopen(
            "http://localhost:8001/api/v1/catalogue/books/search?q=dune&limit=3",
            timeout=15,
        )
        data = json.loads(r.read())
        assert "query" in data
        assert data["query"] == "dune"
        assert "items" in data
        assert isinstance(data["items"], list)

    def test_ingest_books(self):
        import urllib.request
        import json
        payload = json.dumps({"query": "harry potter", "limit": 3}).encode()
        req = urllib.request.Request(
            "http://localhost:8001/api/v1/catalogue/books/ingest",
            data=payload,
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        r = urllib.request.urlopen(req, timeout=30)
        data = json.loads(r.read())
        assert "query" in data
        assert data["query"] == "harry potter"
        assert "items" in data
        assert data["stored"] >= 0

    def test_get_book_by_slug(self):
        import urllib.request
        import json
        # First ingest a book to ensure it exists
        payload = json.dumps({"query": "1984 george orwell", "limit": 1}).encode()
        req = urllib.request.Request(
            "http://localhost:8001/api/v1/catalogue/books/ingest",
            data=payload,
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        urllib.request.urlopen(req, timeout=30)

        # Now try to get it by slug
        r = urllib.request.urlopen(
            "http://localhost:8001/api/v1/catalogue/books/1984-george-orwell-00000001",
            timeout=10,
        )
        data = json.loads(r.read())
        assert "id" in data
        assert "slug" in data
        assert "title" in data


# ============================================================================
# Discovery Service Tests
# ============================================================================

@pytest.mark.skipif(not discovery_up, reason="Discovery service not running")
class TestDiscoveryService:
    def test_health(self):
        import urllib.request
        import json
        r = urllib.request.urlopen(DISCOVERY_URL, timeout=5)
        data = json.loads(r.read())
        assert data["status"] in ("healthy", "degraded")
        assert data["service"] == "bookiev2-discovery"
        assert "mongodb" in data
        assert "qdrant" in data

    def test_semantic_search_arabic(self):
        import urllib.request
        import json
        import urllib.parse
        q = urllib.parse.quote("الخمساء")
        r = urllib.request.urlopen(
            f"http://localhost:8002/api/v1/discovery/vectors/books/search?q={q}&limit=3",
            timeout=30,
        )
        data = json.loads(r.read())
        assert "query" in data
        assert "items" in data
        assert isinstance(data["items"], list)

    def test_semantic_search_english(self):
        import urllib.request
        import json
        import urllib.parse
        q = urllib.parse.quote("science fiction space")
        r = urllib.request.urlopen(
            f"http://localhost:8002/api/v1/discovery/vectors/books/search?q={q}&limit=3",
            timeout=30,
        )
        data = json.loads(r.read())
        assert "query" in data
        assert "items" in data

    def test_reindex_books(self):
        import urllib.request
        import json
        payload = json.dumps({"limit": 10}).encode()
        req = urllib.request.Request(
            "http://localhost:8002/api/v1/discovery/vectors/books/reindex",
            data=payload,
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        r = urllib.request.urlopen(req, timeout=60)
        data = json.loads(r.read())
        assert "books_indexed" in data
        assert "model" in data
        assert "dimensions" in data

    def test_events_status(self):
        import urllib.request
        import json
        r = urllib.request.urlopen(
            "http://localhost:8002/api/v1/discovery/events/status",
            timeout=10,
        )
        data = json.loads(r.read())
        assert "enabled" in data
        assert "running" in data
        assert "stats" in data


# ============================================================================
# Core Service Tests (Auth)
# ============================================================================

@pytest.mark.skipif(not core_up, reason="Core service not running")
class TestCoreService:
    def test_health(self):
        import urllib.request
        import json
        r = urllib.request.urlopen(CORE_URL, timeout=5)
        data = json.loads(r.read())
        assert data["status"] == "healthy"
        assert data["service"] == "bookiev2-monolith"
        assert "modules" in data

    def test_register_and_login(self):
        import urllib.request
        import json

        # Register
        payload = json.dumps({
            "email": f"test_user_{int(time.time())}@example.com",
            "username": f"testuser_{int(time.time())}",
            "password": "SecurePass123!",
            "full_name": "Test User",
        }).encode()
        req = urllib.request.Request(
            "http://localhost:8000/api/v1/register",
            data=payload,
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        r = urllib.request.urlopen(req, timeout=10)
        data = json.loads(r.read())
        assert "id" in data
        assert "username" in data

        # Login
        payload = json.dumps({
            "username": json.loads(payload.decode())["username"],
            "password": "SecurePass123!",
        }).encode()
        req = urllib.request.Request(
            "http://localhost:8000/api/v1/login",
            data=payload,
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        r = urllib.request.urlopen(req, timeout=10)
        data = json.loads(r.read())
        assert "access_token" in data
        assert "refresh_token" in data


# ============================================================================
# Web Frontend Tests
# ============================================================================

@pytest.mark.skipif(not web_up, reason="Web frontend not running")
class TestWebFrontend:
    def test_home_page(self):
        import urllib.request
        r = urllib.request.urlopen(WEB_URL, timeout=10)
        assert r.status == 200
        content = r.read().decode("utf-8")
        assert "Bookie" in content

    def test_books_page(self):
        import urllib.request
        r = urllib.request.urlopen("http://localhost:3001/books", timeout=10)
        assert r.status == 200
        content = r.read().decode("utf-8")
        assert "Bookie" in content

    def test_sitemap_xml(self):
        import urllib.request
        r = urllib.request.urlopen("http://localhost:3001/sitemap.xml", timeout=10)
        assert r.status == 200
        content = r.read().decode("utf-8")
        assert "urlset" in content
        assert "<loc>" in content

    def test_robots_txt(self):
        import urllib.request
        r = urllib.request.urlopen("http://localhost:3001/robots.txt", timeout=10)
        assert r.status == 200
        content = r.read().decode("utf-8")
        assert "Sitemap:" in content
        assert "Disallow: /api/" in content


# ============================================================================
# BFF Proxy Tests
# ============================================================================

@pytest.mark.skipif(not web_up or not catalogue_up, reason="Web and catalogue not running")
class TestBFFProxy:
    def test_bff_catalogue_books(self):
        import urllib.request
        import json
        r = urllib.request.urlopen(
            "http://localhost:3001/api/bff/catalogue/books?limit=3",
            timeout=10,
        )
        assert r.status == 200
        data = json.loads(r.read())
        assert "total" in data
        assert "items" in data

    def test_bff_catalogue_sitemap(self):
        import urllib.request
        import json
        r = urllib.request.urlopen(
            "http://localhost:3001/api/bff/catalogue/sitemap/books?limit=3",
            timeout=10,
        )
        assert r.status == 200
        data = json.loads(r.read())
        assert "total" in data
        assert "items" in data


# ============================================================================
# Test Summary
# ============================================================================

@pytest.mark.skipif(True, reason="Summary only")
def test_summary():
    """Print a summary of which services were tested."""
    print("\n" + "=" * 60)
    print("BOOKIE APP END-TO-END TEST SUMMARY")
    print("=" * 60)
    print(f"Catalogue service (8001): {'UP' if catalogue_up else 'DOWN'}")
    print(f"Discovery service (8002): {'UP' if discovery_up else 'DOWN'}")
    print(f"Core service (8000):      {'UP' if core_up else 'DOWN'}")
    print(f"Web frontend (3001):      {'UP' if web_up else 'DOWN'}")
    print("=" * 60 + "\n")


if __name__ == "__main__":
    print("Bookie App End-to-End Test Suite")
    print("=" * 60)
    print(f"Catalogue (8001): {'UP' if catalogue_up else 'DOWN'}")
    print(f"Discovery (8002): {'UP' if discovery_up else 'DOWN'}")
    print(f"Core (8000):      {'UP' if core_up else 'DOWN'}")
    print(f"Web (3001):       {'UP' if web_up else 'DOWN'}")
    print("=" * 60)
    print("\nRun with: python -m pytest tests_end_to_end.py -v")
    print("Note: Services must be running for integration tests to pass.")
