import { NextResponse } from "next/server";
import type { NextRequest, NextFetchEvent } from "next/server";

// The standalone server listens on 127.0.0.1:3000 inside the container.
// Edge middleware cannot read Node-side env reliably, so keep a safe default
// and allow an override for unusual deployments.
const INTERNAL_ORIGIN =
  process.env.INTERNAL_ORIGIN || "http://127.0.0.1:3000";

export function middleware(request: NextRequest, event: NextFetchEvent) {
  const start = Date.now();

  const response = NextResponse.next();

  const duration = (Date.now() - start) / 1000;
  const payload = JSON.stringify({
    method: request.method,
    endpoint: request.nextUrl.pathname,
    status: response.status,
    duration,
  });

  // Middleware runs in the Edge runtime; hand the sample to the Node runtime
  // so it lands in the same store exposed at /api/metrics.
  event.waitUntil(
    fetch(`${INTERNAL_ORIGIN}/api/metrics/record`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: payload,
    }).catch(() => undefined)
  );

  return response;
}

export const config = {
  matcher: [
    // Exclude static assets, favicon and the metrics endpoints themselves
    // (prevents recording Prometheus scrapes and avoids feedback loops).
    "/((?!_next/static|_next/image|favicon.ico|metrics|api/metrics).*)",
  ],
};
