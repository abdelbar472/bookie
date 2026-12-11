import { NextResponse } from "next/server";
import { generateMetrics } from "@/lib/frontendMetrics";

export async function GET() {
  return new NextResponse(generateMetrics(), {
    headers: { "content-type": "text/plain; version=0.0.4; charset=utf-8" },
  });
}
