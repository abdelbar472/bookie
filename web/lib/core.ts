const CORE_API_URL = (process.env.CORE_API_URL || "http://127.0.0.1:8000").replace(/\/$/, "");

export async function coreFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${CORE_API_URL}${path}`, {
    ...init,
    headers: { Accept: "application/json", ...(init?.headers || {}) },
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Core request failed ${res.status}: ${path}`);
  return (await res.json()) as T;
}

// BFF clients (browser-side) should call /api/bff/core/*.
// This server-side helper is for SSR/server actions when needed.
