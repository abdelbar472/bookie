export type ReviewAuthor = {
  id: string;
  username: string;
  full_name: string;
  avatar_url: string | null;
};

export type Review = {
  id: string;
  user_id: string;
  isbn: string;
  parent_review_id: string | null;
  title: string;
  content: string;
  likes_count: number;
  replies_count: number;
  author?: ReviewAuthor | null;
  created_at: string;
  updated_at: string;
};

export type ReviewList = { items: Review[]; total: number };

export type UserSummary = {
  id: string;
  username: string;
  full_name: string;
  bio: string | null;
  avatar_url: string | null;
  is_following: boolean;
};

export type UserSummaryList = { items: UserSummary[]; total: number };

export type UserProfile = {
  id: string;
  username: string;
  email: string;
  full_name: string;
  is_active: boolean;
  is_superuser: boolean;
  bio: string | null;
  avatar_url: string | null;
  location: string | null;
  website: string | null;
  created_at: string;
  updated_at: string;
  followers_count: number;
  following_count: number;
  is_following: boolean;
  is_followed_by: boolean;
};

export type Shelf = {
  id: string;
  user_id: string;
  name: string;
  description: string | null;
  visibility: string;
  created_at: string;
  updated_at: string;
};

export type ShelfBookItem = {
  id: string;
  shelf_id: string;
  isbn: string;
  position: number;
  created_at: string;
  title?: string | null;
  year?: number | null;
  author_id?: string | null;
  author_name?: string | null;
  publisher?: string | null;
};

export type ShelfBookList = { items: ShelfBookItem[]; total: number };

export async function getShelf(authFetch: typeof fetch, shelfId: string) {
  const res = await authFetch(`/api/bff/core/social/shelves/${shelfId}`);
  if (!res.ok) throw new Error(await readError(res, "Could not load shelf."));
  return (await res.json()) as Shelf;
}

export async function getShelfBooks(authFetch: typeof fetch, shelfId: string, skip = 0, limit = 20) {
  const res = await authFetch(
    `/api/bff/core/social/shelves/${shelfId}/books?skip=${skip}&limit=${limit}`,
  );
  if (!res.ok) throw new Error(await readError(res, "Could not load shelf books."));
  return (await res.json()) as ShelfBookList;
}

export async function listUserShelves(
  authFetch: typeof fetch,
  userId: string,
  skip = 0,
  limit = 20,
) {
  const res = await authFetch(
    `/api/bff/core/social/users/${userId}/shelves?skip=${skip}&limit=${limit}`,
  );
  if (!res.ok) throw new Error(await readError(res, "Could not load shelves."));
  return (await res.json()) as Shelf[];
}

export async function listUserReviews(
  authFetch: typeof fetch,
  userId: string,
  skip = 0,
  limit = 20,
) {
  const res = await authFetch(
    `/api/bff/core/social/users/${userId}/reviews?skip=${skip}&limit=${limit}`,
  );
  if (!res.ok) throw new Error(await readError(res, "Could not load reviews."));
  return (await res.json()) as ReviewList;
}

export async function listPublicShelves(authFetch: typeof fetch, skip = 0, limit = 20) {
  const res = await authFetch(
    `/api/bff/core/social/shelves/public?skip=${skip}&limit=${limit}`,
  );
  if (!res.ok) throw new Error(await readError(res, "Could not load public shelves."));
  return (await res.json()) as Shelf[];
}

export async function listPublicShelvesForBook(
  authFetch: typeof fetch,
  isbn: string,
  skip = 0,
  limit = 20,
) {
  const res = await authFetch(
    `/api/bff/core/social/books/${encodeURIComponent(isbn)}/shelves/public?skip=${skip}&limit=${limit}`,
  );
  if (!res.ok) throw new Error(await readError(res, "Could not load public shelves."));
  return (await res.json()) as Shelf[];
}

export async function readError(res: Response, fallback: string) {
  const data = (await res.json().catch(() => null)) as { detail?: unknown } | null;
  if (data && typeof data.detail === "string") return data.detail;
  return fallback;
}

export function formatDate(value?: string | null) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("en", {
    year: "numeric",
    month: "short",
    day: "numeric",
  }).format(date);
}

export function initials(value?: string | null) {
  const clean = (value || "").trim();
  if (!clean) return "?";
  const parts = clean.split(/[\s._-]+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

export function displayName(person?: {
  full_name?: string | null;
  username?: string | null;
  id?: string | null;
}) {
  if (!person) return "Reader";
  return person.full_name?.trim() || person.username?.trim() || `Reader #${person.id ?? "?"}`;
}

export function safeWebsite(value?: string | null) {
  const clean = (value || "").trim();
  if (!clean) return null;
  return /^https?:\/\//i.test(clean) ? clean : `https://${clean}`;
}

export type ShelfVisibility = "private" | "public";

export async function updateShelf(
  authFetch: typeof fetch,
  shelfId: string,
  updates: { name?: string; description?: string; visibility?: ShelfVisibility },
) {
  const res = await authFetch(`/api/bff/core/social/shelves/${shelfId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(updates),
  });
  if (!res.ok) throw new Error(await readError(res, "Could not update shelf."));
  return (await res.json()) as Shelf;
}
