export type SemanticMatch = {
  book_id: string;
  score: number;
  title: string;
  authors: string[];
  description?: string | null;
  language: string;
  cover_url?: string | null;
  url?: string | null;
};

export type SemanticSearchResponse = {
  query: string;
  count: number;
  items: SemanticMatch[];
};

export type RecommendationItem = {
  book_id: string;
  score: number;
  title: string;
  authors: string[];
  description?: string | null;
  language: string;
  cover_url?: string | null;
  url?: string | null;
  reason?: string;
};

export type RecommendationResponse = {
  user_id: string;
  count: number;
  items: RecommendationItem[];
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

export async function getRecommendationsForUser(userId: string, limit = 8) {
  const q = new URLSearchParams({ user_id: userId, limit: String(limit) });
  return discoveryFetch<RecommendationResponse>(`/api/v1/discovery/vectors/recommendations?${q.toString()}`);
}
