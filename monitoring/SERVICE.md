# Monitoring — Metrics Exporter, Prometheus & Grafana

`monitoring/` holds the observability stack: a small custom exporter that turns service health and Kafka statistics into Prometheus metrics, the Prometheus server config, and the provisioned Grafana datasource/dashboard. In `docker-compose.yml` this becomes three containers: `metrics-exporter`, `prometheus`, and `grafana`.

## Containers & ports

| Service | Container | Port | Data volume |
|---------|-----------|------|-------------|
| `metrics-exporter` | `bookiev2-metrics-exporter` | `9115` | — |
| `prometheus` | `bookiev2-prometheus` | `9090` | `prometheus_data` |
| `grafana` | `bookiev2-grafana` | `3000` | `grafana_data` |

Startup order: `core` + `catalogue` + `discovery` (healthy) → `metrics-exporter` → `prometheus` → `grafana`.

## `exporter.py` (`:9115`)

Stdlib-only Python HTTP server (`ThreadingHTTPServer`). It polls four JSON targets every scrape:

| Target key | URL |
|------------|-----|
| `core` | `http://core:8000/health` |
| `catalogue` | `http://catalogue:8001/health` |
| `discovery` | `http://discovery:8002/health` |
| `discovery_events` | `http://discovery:8002/api/v1/discovery/events/status` |

Endpoints:
- `GET /health` → `{"status": "ok", "targets": 4}`
- `GET /metrics` → Prometheus text format (`version=0.0.4`)

Metrics emitted:
- `bookiev2_http_up{target}` — health endpoint answered
- `bookiev2_health_status{service}` — service reports `"healthy"`
- `bookiev2_kafka_enabled{service}` — Kafka integration enabled
- `bookiev2_dependency_ok{service,dependency}` — booleans such as `mongodb`, `qdrant`, `kafka`, `kafka_events`, `grpc`, `external_gateways`, `catalogue_grpc`
- `bookiev2_kafka_consumer_running{service}` — discovery consumer active
- `bookiev2_interactions_published{service}` — count from Core
- `bookiev2_events_{processed,books,authors,series,interactions,errors,grpc_fetches,mongo_fallbacks}{service}` — counters from Discovery's `/events/status`
- `bookiev2_scrape_errors_total{target}` — target fetch failures since exporter start

A failed target fetch increments the error counter rather than failing the scrape. Built from `monitoring/Dockerfile`.

## `prometheus.yml`

`prometheus:9090` scrapes 4 jobs every 15s:
- `prometheus` → `localhost:9090`
- `bookiev2` → `metrics-exporter:9115/metrics`
- `bookiev2-services` → `core:8000/metrics`, `catalogue:8001/metrics`, `discovery:8002/metrics`, `web:3000/metrics`

Config is mounted read-only at `/etc/prometheus/prometheus.yml`; lifecycle API is enabled (`--web.enable-lifecycle`).

## Grafana provisioning

`grafana/` contains everything auto-provisioned at container start:
- `grafana/provisioning/datasources/prometheus.yml` — default Prometheus datasource (`uid: bookiev2-prometheus`, `http://prometheus:9090`, 15s interval)
- `grafana/provisioning/dashboards/dashboards.yml` — file provider for the `Bookiev2` folder
- `grafana/dashboards/bookiev2-overview.json` — **Bookiev2 Overview** dashboard (service health, dependencies, Kafka producer/consumer state, interaction publishing and event throughput)

Compose sets `GF_SECURITY_ADMIN_USER=admin`, `GF_SECURITY_ADMIN_PASSWORD=secret123`, and enables anonymous Admin access. Open `http://127.0.0.1:3000`.

## Quick checks

```bash
curl http://127.0.0.1:9115/health
curl http://127.0.0.1:9115/metrics | Select-String bookiev2
# Grafana http://127.0.0.1:3000 · Prometheus http://127.0.0.1:9090
```
