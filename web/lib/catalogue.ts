export type Book = {
  id: string;
  slug: string;
  title: string;
  normalized_title: string;
  authors: string[];
  normalized_authors: string[];
  description?: string | null;
  isbn13?: string | null;
  isbn10?: string | null;
  published_year?: number | null;
  language: string;
  cover_url?: string | null;
  url?: string | null;
  publisher?: string | null;
  page_count?: number | null;
  series?: { name: string; volume?: string | null; normalized_name: string } | null;
  series_id?: string | null;
  author_ids: string[];
  rating?: number | null;
  subjects: string[];
  created_at: string;
  updated_at: string;
};

export type Author = {
  id: string;
  slug: string;
  name: string;
  normalized_name: string;
  language: string;
  bio?: string | null;
  wikipedia_url?: string | null;
  openlibrary_url?: string | null;
  cover_url?: string | null;
  birth_date?: string | null;
  death_date?: string | null;
  book_ids: string[];
  created_at: string;
  updated_at: string;
};

export type Series = {
  id: string;
  slug: string;
  name: string;
  normalized_name: string;
  language: string;
  description?: string | null;
  cover_url?: string | null;
  book_ids: string[];
  created_at?: string;
  updated_at?: string;
};

export type Paged<T> = {
  total: number;
  skip: number;
  limit: number;
  items: T[];
};

export type BookSearchResult = {
  query: string;
  total: number;
  fetched: number;
  stored: number;
  items: Book[];
};

export type SitemapBookItem = {
  id: string;
  slug: string;
  title: string;
  language: string;
  isbn13?: string | null;
  isbn10?: string | null;
  cover_url?: string | null;
  updated_at: string;
};

const CATALOGUE_API_URL =
  process.env.CATALOGUE_API_URL || "http://127.0.0.1:8001";

export function getCatalogueBaseUrl() {
  return CATALOGUE_API_URL.replace(/\/$/, "");
}

export async function catalogueFetch<T>(
  path: string,
  init?: RequestInit & { next?: { revalidate?: number; tags?: string[] } },
): Promise<T> {
  const url = `${getCatalogueBaseUrl()}${path}`;
  const res = await fetch(url, {
    ...init,
    headers: {
      Accept: "application/json",
      ...(init?.headers || {}),
    },
    next: init?.next ?? { revalidate: 300 },
  });
  if (!res.ok) {
    throw new Error(`Catalogue request failed ${res.status}: ${url}`);
  }
  return (await res.json()) as T;
}

export async function getBook(idOrSlug: string) {
  return catalogueFetch<Book>(`/api/v1/catalogue/books/${idOrSlug}`);
}

export async function listBooks(params: { limit?: number; skip?: number; language?: string; search?: string } = {}) {
  const q = new URLSearchParams();
  if (params.limit) q.set("limit", String(params.limit));
  if (params.skip) q.set("skip", String(params.skip));
  if (params.language) q.set("language", params.language);
  if (params.search) q.set("search", params.search);
  return catalogueFetch<Paged<Book>>(`/api/v1/catalogue/books?${q.toString()}`);
}

export async function listAuthors(
  params: { limit?: number; skip?: number; language?: string; bookId?: string; search?: string } = {},
) {
  const q = new URLSearchParams();
  if (params.limit) q.set("limit", String(params.limit));
  if (params.skip) q.set("skip", String(params.skip));
  if (params.language) q.set("language", params.language);
  if (params.bookId) q.set("book_id", params.bookId);
  if (params.search) q.set("search", params.search);
  return catalogueFetch<Paged<Author>>(`/api/v1/catalogue/authors?${q.toString()}`);
}

export async function listSeries(
  params: { limit?: number; skip?: number; language?: string; bookId?: string } = {},
) {
  const q = new URLSearchParams();
  if (params.limit) q.set("limit", String(params.limit));
  if (params.skip) q.set("skip", String(params.skip));
  if (params.language) q.set("language", params.language);
  if (params.bookId) q.set("book_id", params.bookId);
  return catalogueFetch<Paged<Series>>(`/api/v1/catalogue/series?${q.toString()}`);
}

export async function searchBooks(query: string, limit = 24) {
  const q = new URLSearchParams({ q: query, limit: String(limit) });
  return catalogueFetch<BookSearchResult>(`/api/v1/catalogue/books/search?${q.toString()}`, {
    next: { revalidate: 60 },
  });
}

export async function getSitemapBooks(params: { limit?: number; skip?: number; language?: string } = {}) {
  const q = new URLSearchParams();
  q.set("limit", String(params.limit ?? 1000));
  q.set("skip", String(params.skip ?? 0));
  if (params.language) q.set("language", params.language);
  // Sitemap must always reflect the latest catalogue; never serve a stale cached page.
  return catalogueFetch<Paged<SitemapBookItem>>(`/api/v1/catalogue/sitemap/books?${q.toString()}`, {
    next: { revalidate: 0 },
  });
}

export async function getSitemapAuthors(params: { limit?: number; skip?: number; language?: string } = {}) {
  const q = new URLSearchParams();
  q.set("limit", String(params.limit ?? 1000));
  q.set("skip", String(params.skip ?? 0));
  if (params.language) q.set("language", params.language);
  return catalogueFetch<Paged<{ id: string; slug: string; name: string; language: string; updated_at: string }>>(
    `/api/v1/catalogue/sitemap/authors?${q.toString()}`,
    { next: { revalidate: 0 } },
  );
}

export async function getSitemapSeries(params: { limit?: number; skip?: number; language?: string } = {}) {
  const q = new URLSearchParams();
  q.set("limit", String(params.limit ?? 1000));
  q.set("skip", String(params.skip ?? 0));
  if (params.language) q.set("language", params.language);
  return catalogueFetch<Paged<{ id: string; slug: string; name: string; language: string; updated_at: string }>>(
    `/api/v1/catalogue/sitemap/series?${q.toString()}`,
    { next: { revalidate: 0 } },
  );
}
