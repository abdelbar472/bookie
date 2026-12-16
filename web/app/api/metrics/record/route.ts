import { NextResponse, type NextRequest } from "next/server";
import { recordRequest } from "@/lib/frontendMetrics";

/**
 * Internal sink for request metrics.
 *
 * Middleware runs in the Edge runtime and cannot share the in-memory metric
 * store used by the `/api/metrics` handler (Node runtime). It forwards a small
 * JSON payload here so frontend traffic shows up in Prometheus/Grafana.
 */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const method = typeof body?.method === "string" && body.method ? body.method : "GET";
    const endpoint =
      typeof body?.endpoint === "string" && body.endpoint ? body.endpoint : "/";
    const status = Number.isFinite(body?.status) ? Number(body.status) : 200;
    const duration = Number.isFinite(body?.duration) ? Number(body.duration) : 0;

    recordRequest(method, endpoint, status, duration);
  } catch {
    return NextResponse.json({ ok: false }, { status: 400 });
  }

  return NextResponse.json({ ok: true });
}
