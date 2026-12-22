import { NextRequest, NextResponse } from "next/server";

const CORE_API_URL = (process.env.CORE_API_URL || "http://127.0.0.1:8000").replace(/\/$/, "");

async function proxy(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  const { path } = await ctx.params;
  const targetPath = "/api/v1/" + path.join("/");
  const url = `${CORE_API_URL}${targetPath}${req.nextUrl.search}`;

  const headers = new Headers();
  const contentType = req.headers.get("content-type");
  const accept = req.headers.get("accept");
  const auth = req.headers.get("authorization");
  if (contentType) headers.set("content-type", contentType);
  if (accept) headers.set("accept", accept);
  if (auth) headers.set("authorization", auth);

  const init: RequestInit = { method: req.method, headers, cache: "no-store" };
  if (!["GET", "HEAD"].includes(req.method)) {
    init.body = Buffer.from(await req.arrayBuffer());
  }

  const upstream = await fetch(url, init);
  const status = upstream.status;
  const responseHeaders = new Headers();
  const upstreamContentType = upstream.headers.get("content-type");
  const upstreamCache = upstream.headers.get("cache-control");
  if (upstreamContentType) responseHeaders.set("content-type", upstreamContentType);
  if (upstreamCache) responseHeaders.set("cache-control", upstreamCache);
  else responseHeaders.set("cache-control", "no-store");

  // 204/205/304 responses must not carry a body.
  if (status === 204 || status === 205 || status === 304) {
    return new NextResponse(null, { status, headers: responseHeaders });
  }

  const body = Buffer.from(await upstream.arrayBuffer());
  return new NextResponse(body, {
    status,
    headers: responseHeaders,
  });
}

export async function GET(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) { return proxy(req, ctx); }
export async function POST(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) { return proxy(req, ctx); }
export async function PUT(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) { return proxy(req, ctx); }
export async function PATCH(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) { return proxy(req, ctx); }
export async function DELETE(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) { return proxy(req, ctx); }
