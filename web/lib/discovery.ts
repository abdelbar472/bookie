export type SemanticMatch = {
  score: number;
  book: {
    id: string;
    title: string;
    authors: string[];
    description?: string | null;
    isbn13?: string | null;
    isbn10?: string | null;
    language: string;
    cover_url?: string | null;
    subjects: string[];
  };
};

export type SemanticSearchResponse = {
  query: string;
  count: number;
  items: SemanticMatch[];
};

const DISCOVERY_API_URL = (process.env.DISCOVERY_API_URL || "http://127.0.0.1:8002").replace(/\/$/, "");

export async function discoveryFetch<T>(
  path: string,
  init?: RequestInit & { next?: { revalidate?: number } },
): Promise<T> {
  const res = await fetch(`${DISCOVERY_API_URL}${path}`, {
    ...init,
    headers: { Accept: "application/json", ...(init?.headers || {}) },
    next: init?.next ?? { revalidate: 300 },
  });
  if (!res.ok) throw new Error(`Discovery request failed ${res.status}: ${path}`);
  return (await res.json()) as T;
}

export async function searchSimilarBooks(query: string, limit = 8, language?: string) {
  const q = new URLSearchParams({ q: query, limit: String(limit) });
  if (language) q.set("language", language);
  return discoveryFetch<SemanticSearchResponse>(`/api/v1/discovery/vectors/books/search?${q.toString()}`);
}
