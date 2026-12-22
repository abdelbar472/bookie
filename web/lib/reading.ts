export type ProgressStatus = "reading" | "read" | "paused" | "dropped";

export type BookProgress = {
  id: number;
  user_id: number;
  isbn: string;
  current_page: number;
  total_pages: number | null;
  percent: number;
  status: ProgressStatus;
  started_at: string | null;
  finished_at: string | null;
  read_count: number;
  last_updated: string;
};

export type ProgressUpsertRequest = {
  current_page: number;
  total_pages?: number | null;
  percent: number;
  status?: ProgressStatus;
  started_at?: string | null;
  finished_at?: string | null;
  read_count?: number;
};

export type BookQuote = {
  id: number;
  user_id: number;
  isbn: string;
  content: string;
  page: number | null;
  location: string | null;
  note: string | null;
  is_public: boolean;
  shared_at: string;
};

export type QuoteCreateRequest = {
  isbn: string;
  content: string;
  page?: number | null;
  location?: string | null;
  note?: string | null;
  is_public?: boolean;
};

export type QuoteListResponse = {
  items: BookQuote[];
  total: number;
};

export type BookEdition = {
  id: number;
  isbn: string;
  format: "hardcover" | "paperback" | "ebook" | "audiobook" | "other";
  publisher: string | null;
  narrator: string | null;
  publication_date: string | null;
  cover_url: string | null;
  is_primary: boolean;
};

export type RecommendationResponse = {
  isbn: string;
  score: number;
  reason: string;
};

export type EditionCreateRequest = {
  isbn: string;
  format: BookEdition["format"];
  publisher?: string | null;
  narrator?: string | null;
  publication_date?: string | null;
  cover_url?: string | null;
  is_primary?: boolean;
};

const CORE_BFF = "/api/bff/core";

async function readingFetch<T>(
  path: string,
  init?: RequestInit,
  authFetch?: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>,
): Promise<T> {
  const fetchFn = authFetch || fetch;
  const res = await fetchFn(`${CORE_BFF}/reading/${path}`, {
    ...init,
    headers: { Accept: "application/json", ...(init?.headers || {}) },
    cache: "no-store",
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`Reading request failed ${res.status}: ${path} ${body}`);
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

export const readingApi = {
  // Progress
  upsertProgress: (
    isbn: string,
    payload: ProgressUpsertRequest,
    authFetch: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>,
  ) =>
    readingFetch<BookProgress>(
      `progress/${encodeURIComponent(isbn)}`,
      { method: "PUT", body: JSON.stringify(payload), headers: { "Content-Type": "application/json" } },
      authFetch,
    ),

  getProgress: (
    isbn: string,
    authFetch: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>,
  ) =>
    readingFetch<BookProgress>(
      `progress/${encodeURIComponent(isbn)}`,
      { method: "GET" },
      authFetch,
    ),

  listMyProgress: (
    authFetch: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>,
    skip = 0,
    limit = 20,
  ) => {
    const q = new URLSearchParams({ skip: String(skip), limit: String(limit) });
    return readingFetch<BookProgress[]>(`progress/me?${q.toString()}`, { method: "GET" }, authFetch);
  },

  // Quotes
  createQuote: (
    payload: QuoteCreateRequest,
    authFetch: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>,
  ) =>
    readingFetch<BookQuote>(
      "quotes",
      { method: "POST", body: JSON.stringify(payload), headers: { "Content-Type": "application/json" } },
      authFetch,
    ),

  listBookQuotes: (
    isbn: string,
    skip = 0,
    limit = 20,
  ) => {
    const q = new URLSearchParams({ skip: String(skip), limit: String(limit) });
    return readingFetch<QuoteListResponse>(
      `books/${encodeURIComponent(isbn)}/quotes?${q.toString()}`,
      { method: "GET" },
    );
  },

  listMyQuotes: (
    authFetch: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>,
    skip = 0,
    limit = 20,
  ) => {
    const q = new URLSearchParams({ skip: String(skip), limit: String(limit) });
    return readingFetch<QuoteListResponse>(`quotes/me?${q.toString()}`, { method: "GET" }, authFetch);
  },

  deleteQuote: (
    quoteId: number,
    authFetch: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>,
  ) =>
    readingFetch<void>(
      `quotes/${quoteId}`,
      { method: "DELETE" },
      authFetch,
    ),

  // Editions
  createEdition: (
    payload: EditionCreateRequest,
    authFetch: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>,
  ) =>
    readingFetch<BookEdition>(
      "editions",
      { method: "POST", body: JSON.stringify(payload), headers: { "Content-Type": "application/json" } },
      authFetch,
    ),

  listEditions: (isbn: string) =>
    readingFetch<BookEdition[]>(`books/${encodeURIComponent(isbn)}/editions`, { method: "GET" }),

  // Views
  recordView: (
    isbn: string,
    authFetch: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>,
  ) =>
    readingFetch<void>(
      `view/${encodeURIComponent(isbn)}`,
      { method: "POST" },
      authFetch,
    ),

  getRecommendations: (
    authFetch: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>,
    limit = 20,
  ) => {
    const q = new URLSearchParams({ limit: String(limit) });
    return readingFetch<RecommendationResponse[]>(`recommendations?${q.toString()}`, {
      method: "GET",
    }, authFetch);
  },

  getSimilarBooks: (
    isbn: string,
    limit = 10,
  ) => {
    const q = new URLSearchParams({ limit: String(limit) });
    return readingFetch<RecommendationResponse[]>(
      `books/${encodeURIComponent(isbn)}/similar?${q.toString()}`,
      { method: "GET" },
    );
  },
};

export function formatPercent(p: number | null | undefined) {
  if (p == null) return "—";
  return `${Math.round(p)}%`;
}

export function formatStatus(status: ProgressStatus) {
  const map: Record<ProgressStatus, string> = {
    reading: "Currently reading",
    read: "Finished",
    paused: "Paused",
    dropped: "Dropped",
  };
  return map[status];
}

export function formatDate(value?: string | null) {
  if (!value) return "";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat("en", {
    year: "numeric",
    month: "short",
    day: "numeric",
  }).format(d);
}
