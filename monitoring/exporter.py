#!/usr/bin/env python3
"""Stdlib-only Prometheus exporter for Bookiev2 health and Kafka statistics."""

from __future__ import annotations

import json
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.request import urlopen

PORT = 9115

TARGETS = {
    "core": "http://core:8000/health",
    "catalogue": "http://catalogue:8001/health",
    "discovery": "http://discovery:8002/health",
    "discovery_events": "http://discovery:8002/api/v1/discovery/events/status",
}
HEALTH_TARGETS = {"core", "catalogue", "discovery"}
DEPENDENCY_KEYS = (
    "mongodb",
    "qdrant",
    "kafka",
    "kafka_events",
    "grpc",
    "external_gateways",
)
STAT_METRICS = {
    "processed": ("bookiev2_events_processed", "Kafka events processed by discovery."),
    "books": ("bookiev2_events_books", "Book events processed by discovery."),
    "authors": ("bookiev2_events_authors", "Author events processed by discovery."),
    "series": ("bookiev2_events_series", "Series events processed by discovery."),
    "interactions": (
        "bookiev2_events_interactions",
        "User interaction events processed by discovery.",
    ),
    "errors": ("bookiev2_events_errors", "Kafka event handling errors in discovery."),
    "grpc_fetches": (
        "bookiev2_events_grpc_fetches",
        "Book fetches from catalogue over gRPC.",
    ),
    "mongo_fallbacks": (
        "bookiev2_events_mongo_fallbacks",
        "Fallback reads from MongoDB during event handling.",
    ),
}

ERROR_COUNTS = {name: 0 for name in TARGETS}


def _fetch(url: str) -> dict:
    with urlopen(url, timeout=3) as response:
        payload = json.loads(response.read().decode("utf-8"))
    return payload if isinstance(payload, dict) else {}


def _escape(value: str) -> str:
    return value.replace("\\", "\\\\").replace('"', '\\"').replace("\n", "\\n")


def _emit(lines: list[str], metric: str, help_text: str, metric_type: str, samples: list) -> None:
    lines.append(f"# HELP {metric} {help_text}")
    lines.append(f"# TYPE {metric} {metric_type}")
    for labels, value in samples:
        rendered = ",".join(f'{key}="{_escape(str(label_value))}"' for key, label_value in labels.items())
        suffix = f"{{{rendered}}}" if rendered else ""
        lines.append(f"{metric}{suffix} {value}")


def collect() -> str:
    payloads: dict[str, dict] = {}
    for name, url in TARGETS.items():
        try:
            payloads[name] = _fetch(url)
        except Exception:
            ERROR_COUNTS[name] += 1

    lines: list[str] = []
    reachable: list = []
    healthy: list = []
    kafka_enabled: list = []
    dependencies: list = []
    consumer_running: list = []

    for name in TARGETS:
        payload = payloads.get(name)
        reachable.append(({"target": name}, 1 if payload is not None else 0))
        if payload is None:
            continue

        if name in HEALTH_TARGETS:
            status_ok = str(payload.get("status") or "").strip().lower() == "healthy"
            healthy.append(({"service": name}, int(status_ok)))

            kafka = payload.get("kafka_events", payload.get("kafka"))
            if isinstance(kafka, bool):
                kafka_enabled.append(({"service": name}, int(kafka)))

            for key in DEPENDENCY_KEYS:
                value = payload.get(key)
                if isinstance(value, bool):
                    dependencies.append(
                        ({"service": name, "dependency": key}, int(value))
                    )

        if name == "core":
            published = payload.get("interactions_published")
            if isinstance(published, (int, float)):
                _emit(
                    lines,
                    "bookiev2_interactions_published",
                    "core interaction events published to Kafka.",
                    "gauge",
                    [({"service": "core"}, published)],
                )

        if name == "discovery_events":
            running = payload.get("running")
            if isinstance(running, bool):
                consumer_running.append(({"service": "discovery"}, int(running)))
            grpc = payload.get("catalogue_grpc") or {}
            connected = grpc.get("connected") if isinstance(grpc, dict) else None
            if isinstance(connected, bool):
                dependencies.append(
                    ({"service": "discovery", "dependency": "catalogue_grpc"}, int(connected))
                )

            stats = payload.get("stats") or {}
            if isinstance(stats, dict):
                for key, (metric, help_text) in STAT_METRICS.items():
                    value = stats.get(key)
                    if isinstance(value, (int, float)):
                        _emit(
                            lines,
                            metric,
                            help_text,
                            "gauge",
                            [({"service": "discovery"}, value)],
                        )

    _emit(lines, "bookiev2_http_up", "Health endpoint answered.", "gauge", reachable)
    _emit(lines, "bookiev2_health_status", "Service reports healthy status.", "gauge", healthy)
    _emit(lines, "bookiev2_kafka_enabled", "Kafka integration is enabled.", "gauge", kafka_enabled)
    _emit(lines, "bookiev2_dependency_ok", "Service dependency reports ready.", "gauge", dependencies)
    _emit(
        lines,
        "bookiev2_kafka_consumer_running",
        "Discovery Kafka consumer is running.",
        "gauge",
        consumer_running,
    )
    _emit(
        lines,
        "bookiev2_scrape_errors_total",
        "Exporter target fetch failures since start.",
        "counter",
        [({"target": name}, ERROR_COUNTS[name]) for name in TARGETS],
    )
    return "\n".join(lines) + "\n"


class Handler(BaseHTTPRequestHandler):
    server_version = "bookiev2-metrics"

    def do_GET(self) -> None:
        path = self.path.split("?", 1)[0]
        if path == "/health":
            body = json.dumps({"status": "ok", "targets": len(TARGETS)}).encode("utf-8")
            content_type = "application/json"
            status = 200
        elif path == "/metrics":
            body = collect().encode("utf-8")
            content_type = "text/plain; version=0.0.4; charset=utf-8"
            status = 200
        else:
            body = b'{"detail":"Not Found"}'
            content_type = "application/json"
            status = 404

        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, fmt: str, *args) -> None:
        return


def main() -> None:
    server = ThreadingHTTPServer(("0.0.0.0", PORT), Handler)
    print(f"Bookiev2 metrics exporter listening on :{PORT}", flush=True)
    server.serve_forever()


if __name__ == "__main__":
    main()
