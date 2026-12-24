import { NextRequest, NextResponse } from "next/server";

export const runtime = "edge";

// TEMP - will be replaced
export async function GET() {
  return new NextResponse("restoring", { status: 503 });
}
