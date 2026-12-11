import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { recordRequest } from "@/lib/frontendMetrics";

export function middleware(request: NextRequest) {
  const start = Date.now();

  const response = NextResponse.next();

  const duration = (Date.now() - start) / 1000;
  recordRequest(
    request.method,
    request.nextUrl.pathname,
    response.status,
    duration
  );

  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
