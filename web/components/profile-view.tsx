"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/app/auth-context";
import CoverImage from "@/components/cover-image";
import {
  displayName,
  formatDate,
  getShelfBooks,
  initials,
  listUserReviews,
  listUserShelves,
  readError,
  safeWebsite,
  type Review,
  type ShelfBookItem,
  type UserProfile,
} from "@/lib/social";
import { readingApi, type BookProgress, type ProgressStatus } from "@/lib/reading";
import ShareMenu from "@/components/share-menu";

const emptyForm = { bio: "", location: "", website: "", avatar_url: "" };

type Shelf = {
  id: string;
  user_id: string;
  name: string;
  visibility: string;
  created_at: string;
  updated_at: string;
};

type BookInfo = {
  title: string;
  cover_url?: string | null;
  authors?: string[] | null;
  published_year?: number | null;
};

type BookTitleCache = { [isbn: string]: BookInfo };
type Tab = "overview" | "diary" | "reviews" | "shelves";

const statusLabel: Record<ProgressStatus, string> = {
  reading: "Reading",
  read: "Finished",
  paused: "Paused",
  dropped: "Dropped",
};

function Stars({ value }: { value: number }) {
  const rating = Math.max(0, Math.min(5, value));
  if (rating <= 0) return null;
  return (
    <span className="lp-stars" aria-label={`Rated ${rating} out of 5`}>
      {Array.from({ length: 5 }, (_, i) => {
        const fill = Math.max(0, Math.min(1, rating - i));
        return (
          <span key={i} className="lp-star-slot" aria-hidden="true">
            <span className="lp-star-empty">★</span>
            <span className="lp-star-filled" style={{ width: `${fill * 100}%` }}>
              ★
            </span>
          </span>
        );
      })}
      <span className="lp-star-number">{rating.toFixed(1)}</span>
    </span>
  );
}

function ProgressBar({ progress }: { progress: BookProgress }) {
  const percent = Math.min(100, Math.max(0, progress.percent || 0));
  const label =
    progress.total_pages && progress.total_pages > 0
      ? `${progress.current_page} / ${progress.total_pages} pages`
      : `${progress.current_page} pages`;

  return (
    <div className="lp-progress">
      <div className="lp-progress-track" role="progressbar" aria-valuenow={Math.round(percent)} aria-valuemin={0} aria-valuemax={100} aria-label="Reading progress">
        <span className="lp-progress-fill" style={{ width: `${percent}%` }} />
      </div>
      <div className="lp-progress-meta">
        <span>{label}</span>
        <strong>{Math.round(percent)}%</strong>
      </div>
    </div>
  );
}

function BookCoverTile({
  book,
  title,
  rating,
  className = "",
}: {
  book?: BookInfo;
  title?: string;
  rating?: number | null;
  className?: string;
}) {
  const label = book?.title || title || "Untitled";
  const fallback = (
    <span className="lp-cover-fallback">
      <span className="lp-cover-initial" aria-hidden="true">
        {label.trim().slice(0, 1).toUpperCase() || "?"}
      </span>
      <span className="lp-cover-label">{label}</span>
    </span>
  );

  return (
    <span className={`lp-cover ${className}`}>
      {book?.cover_url ? (
        <CoverImage src={book.cover_url} alt={`Cover of ${label}`} fallback={fallback} />
      ) : (
        fallback
      )}
      {rating ? (
        <span className="lp-cover-rating" aria-label={`Rated ${rating} out of 5`}>
          ★ {rating.toFixed(1)}
        </span>
      ) : null}
    </span>
  );
}

export default function ProfileView({
  username,
  own = false,
}: {
  username?: string;
  own?: boolean;
}) {
  const { user, isReady, authenticatedFetch, refreshUser } = useAuth();
  const authFetch = useRef(authenticatedFetch);
  useEffect(() => {
    authFetch.current = authenticatedFetch;
  }, [authenticatedFetch]);

  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [progress, setProgress] = useState<BookProgress[]>([]);
  const [shelves, setShelves] = useState<Shelf[]>([]);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [shelfBooks, setShelfBooks] = useState<Record<string, ShelfBookItem[]>>({});
  const [ratings, setRatings] = useState<Record<string, number>>({});
  const [tab, setTab] = useState<Tab>("overview");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [actionError, setActionError] = useState("");
  const [notice, setNotice] = useState("");
  const [followBusy, setFollowBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [bookCache, setBookCache] = useState<BookTitleCache>({});
  const bookCacheRef = useRef<BookTitleCache>({});
  const [newShelfName, setNewShelfName] = useState("");
  const [newShelfVisibility, setNewShelfVisibility] = useState("private");
  const [showNewShelfForm, setShowNewShelfForm] = useState(false);
  const [shelfBusy, setShelfBusy] = useState(false);

  const fetchBookTitle = useCallback(async (isbn: string): Promise<BookInfo> => {
    if (bookCacheRef.current[isbn]) return bookCacheRef.current[isbn];
    const fallback: BookInfo = { title: isbn };
    bookCacheRef.current[isbn] = fallback;
    try {
      const res = await fetch(`/api/bff/catalogue/books/${encodeURIComponent(isbn)}`);
      if (res.ok) {
        const book = await res.json();
        const data: BookInfo = {
          title: book.title || isbn,
          cover_url: book.cover_url ?? null,
          authors: book.authors ?? null,
          published_year: book.published_year ?? null,
        };
        bookCacheRef.current[isbn] = data;
        setBookCache((prev) => ({ ...prev, [isbn]: data }));
        return data;
      }
    } catch {
      // ignore lookup failures
    }
    return fallback;
  }, []);

  const loadAllBookTitles = useCallback(
    async (isbns: string[]) => {
      const unique = [...new Set(isbns.filter(Boolean))];
      await Promise.all(unique.map((isbn) => fetchBookTitle(isbn)));
    },
    [fetchBookTitle],
  );

  const loadRatings = useCallback(async (isbns: string[]) => {
    const unique = [...new Set(isbns.filter(Boolean))];
    const found: Record<string, number> = {};
    await Promise.all(
      unique.map(async (isbn) => {
        try {
          const res = await authFetch.current(
            `/api/bff/core/social/ratings/${encodeURIComponent(isbn)}/me`,
          );
          if (res.ok) {
            const data = (await res.json()) as { rating: number };
            if (typeof data.rating === "number") found[isbn] = data.rating;
          }
        } catch {
          // ratings are optional
        }
      }),
    );
    if (Object.keys(found).length) setRatings((prev) => ({ ...prev, ...found }));
  }, []);

  const loadShelfBooks = useCallback(
    async (items: Shelf[]) => {
      const entries = await Promise.all(
        items.slice(0, 12).map(async (shelf) => {
          try {
            const data = await getShelfBooks(authFetch.current, shelf.id, 0, 6);
            await loadAllBookTitles(data.items.map((item) => item.isbn));
            return [shelf.id, data.items] as const;
          } catch {
            return [shelf.id, []] as const;
          }
        }),
      );
      const result = Object.fromEntries(entries) as Record<string, ShelfBookItem[]>;
      setShelfBooks(result);
      return result;
    },
    [loadAllBookTitles],
  );

  const loadProgress = useCallback(async (userId?: string): Promise<BookProgress[]> => {
    const endpoint =
      userId === undefined
        ? `/api/bff/core/reading/progress/me?limit=50`
        : `/api/bff/core/reading/progress/users/${userId}?limit=50`;
    try {
      const res = await authFetch.current(endpoint);
      if (res.ok) {
        const data = (await res.json()) as BookProgress[];
        setProgress(data);
        await loadAllBookTitles(data.map((p) => p.isbn));
        return data;
      }
    } catch {
      // progress list is optional
    }
    return [];
  }, [loadAllBookTitles]);

  const loadShelves = useCallback(async (): Promise<{ items: Shelf[]; isbns: string[] }> => {
    try {
      const res = await authFetch.current(`/api/bff/core/social/shelves/me?limit=50`);
      if (res.ok) {
        const data = (await res.json()) as Shelf[];
        setShelves(data);
        const bookMap = await loadShelfBooks(data);
        return {
          items: data,
          isbns: Object.values(bookMap).flatMap((items) => items.map((item) => item.isbn)),
        };
      }
    } catch {
      // shelves list is optional
    }
    return { items: [], isbns: [] };
  }, [loadShelfBooks]);

  const loadReviews = useCallback(async (): Promise<Review[]> => {
    try {
      const res = await authFetch.current(`/api/bff/core/social/reviews/me?limit=50`);
      if (res.ok) {
        const data = (await res.json()) as { items: Review[]; total: number };
        setReviews(data.items);
        await loadAllBookTitles(data.items.map((r) => r.isbn));
        return data.items;
      }
    } catch {
      // reviews list is optional
    }
    return [];
  }, [loadAllBookTitles]);

  useEffect(() => {
    if (!isReady) return;
    if (own && !user) {
      setProfile(null);
      setLoading(false);
      return;
    }
    if (!own && !username) {
      setError("Reader not found.");
      setLoading(false);
      return;
    }

    let cancelled = false;

    (async () => {
      setLoading(true);
      setError("");
      setActionError("");
      try {
        const endpoint = own
          ? "/api/bff/core/me"
          : `/api/bff/core/users/${encodeURIComponent(username || "")}`;
        const res = await authFetch.current(endpoint);
        if (!res.ok) {
          throw new Error(
            await readError(
              res,
              res.status === 404
                ? "We could not find that reader."
                : "Could not load this profile.",
            ),
          );
        }

        const next = (await res.json()) as UserProfile;
        if (cancelled) return;

        setProfile(next);
        setForm({
          bio: next.bio || "",
          location: next.location || "",
          website: next.website || "",
          avatar_url: next.avatar_url || "",
        });

        if (isOwn(next.id)) {
          const [myProgress, myShelves, myReviews] = await Promise.all([
            loadProgress(),
            loadShelves(),
            loadReviews(),
          ]);
          const ownIsbns = [
            ...myProgress.map((p) => p.isbn),
            ...myReviews.map((r) => r.isbn),
            ...myShelves.isbns,
          ];
          await loadRatings(ownIsbns);
        } else {
          await Promise.all([
            loadProgress(next.id),
            (async () => {
              try {
                const otherShelves = await listUserShelves(fetch, next.id, 0, 50);
                if (cancelled) return;
                setShelves(otherShelves);
                await loadShelfBooks(otherShelves);
              } catch {
                // shelves load is optional
              }
            })(),
            (async () => {
              try {
                const otherReviews = await listUserReviews(fetch, next.id, 0, 50);
                if (cancelled) return;
                setReviews(otherReviews.items);
                await loadAllBookTitles(otherReviews.items.map((r) => r.isbn));
              } catch {
                // reviews load is optional
              }
            })(),
          ]);
        }
        if (cancelled) return;
      } catch (err) {
        if (!cancelled) {
          setProfile(null);
          setError(err instanceof Error ? err.message : "Could not load this profile.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isReady, own, user?.id, username]);

  const isOwn = (id: string) => Boolean(user && user.id === id);

  const toggleFollow = async () => {
    if (!profile) return;
    setFollowBusy(true);
    setActionError("");
    setNotice("");
    try {
      const res = profile.is_following
        ? await authFetch.current(`/api/bff/core/follow/${profile.id}`, { method: "DELETE" })
        : await authFetch.current(`/api/bff/core/follow/${profile.id}`, { method: "POST" });
      if (!res.ok && res.status !== 404) {
        throw new Error(await readError(res, "Could not update follow."));
      }
      const nowFollowing = !profile.is_following;
      setProfile((current) =>
        current
          ? {
              ...current,
              is_following: nowFollowing,
              followers_count: Math.max(
                0,
                current.followers_count + (nowFollowing ? 1 : -1),
              ),
            }
          : current,
      );
      setNotice(nowFollowing ? `You now follow @${profile.username}.` : `You unfollowed @${profile.username}.`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Could not update follow.");
    } finally {
      setFollowBusy(false);
    }
  };

  const uploadAvatar = async (file: File) => {
    setUploadingAvatar(true);
    setActionError("");
    setNotice("");
    try {
      const body = new FormData();
      body.append("file", file);
      const res = await authFetch.current("/api/bff/core/me/avatar", {
        method: "POST",
        body,
      });
      if (!res.ok) throw new Error(await readError(res, "Could not upload your photo."));
      const next = (await res.json()) as UserProfile;
      setProfile(next);
      setForm((current) => ({ ...current, avatar_url: next.avatar_url || "" }));
      setNotice("Profile photo updated.");
      await refreshUser();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Could not upload your photo.");
    } finally {
      setUploadingAvatar(false);
    }
  };

  const saveProfile = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setActionError("");
    setNotice("");
    try {
      const res = await authFetch.current("/api/bff/core/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          bio: form.bio.trim(),
          location: form.location.trim(),
          website: form.website.trim(),
          avatar_url: form.avatar_url.trim(),
        }),
      });
      if (!res.ok) throw new Error(await readError(res, "Could not save your profile."));
      const next = (await res.json()) as UserProfile;
      setProfile(next);
      setForm({
        bio: next.bio || "",
        location: next.location || "",
        website: next.website || "",
        avatar_url: next.avatar_url || "",
      });
      setEditing(false);
      setNotice("Profile updated.");
      await refreshUser();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Could not save your profile.");
    } finally {
      setSaving(false);
    }
  };

  const createShelf = async (event: React.FormEvent) => {
    event.preventDefault();
    setShelfBusy(true);
    setActionError("");
    setNotice("");
    try {
      const res = await authFetch.current("/api/bff/core/social/shelves", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: newShelfName.trim(), visibility: newShelfVisibility }),
      });
      if (!res.ok) throw new Error(await readError(res, "Could not create shelf."));
      const shelf = (await res.json()) as Shelf;
      setShelves((current) => [shelf, ...current]);
      setNewShelfName("");
      setShowNewShelfForm(false);
      setNotice("Shelf created.");
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Could not create shelf.");
    } finally {
      setShelfBusy(false);
    }
  };

  if (!isReady || (loading && !profile)) {
    return (
      <div className="lp-loading">
        <p>Loading profile…</p>
      </div>
    );
  }

  if (own && !user) {
    return (
      <div className="lp-state-card">
        <span className="lp-state-icon" aria-hidden="true">📖</span>
        <h1>Your Bookie profile</h1>
        <p>Sign in to update your bio, track your reading, and build your shelves.</p>
        <div className="lp-actions">
          <Link href="/login" className="lp-btn primary">Sign in</Link>
          <Link href="/register" className="lp-btn">Create account</Link>
        </div>
      </div>
    );
  }

  if (error || !profile) {
    return (
      <div className="lp-state-card">
        <span className="lp-state-icon" aria-hidden="true">📖</span>
        <h1>Profile unavailable</h1>
        <p>{error || "We could not find that reader."}</p>
        <div className="lp-actions">
          <Link href="/" className="lp-btn">Back home</Link>
        </div>
      </div>
    );
  }

  const isSelf = Boolean(user && user.id === profile.id);
  const canEdit = own || isSelf;
  const website = safeWebsite(profile.website);
  const totalPagesRead = progress.reduce((sum, p) => sum + (p.current_page || 0), 0);
  const booksRead = progress.filter((p) => p.status === "read").length;
  const currentlyReading = progress.filter((p) => p.status === "reading").length;
  const progressByIsbn: Record<string, BookProgress> = {};
  for (const item of progress) progressByIsbn[item.isbn] = item;
  const readingNowBooks = progress
    .filter((p) => p.status === "reading")
    .sort((a, b) => new Date(b.last_updated || 0).getTime() - new Date(a.last_updated || 0).getTime());

  const shelfBookIsbns = Object.values(shelfBooks).flatMap((items) =>
    items.map((item) => item.isbn),
  );
  const knownIsbns = [
    ...new Set([
      ...reviews.map((r) => r.isbn),
      ...progress.map((p) => p.isbn),
      ...Object.keys(ratings),
      ...shelfBookIsbns,
    ]),
  ];
  const knownBooks = knownIsbns
    .map((isbn) => ({ isbn, ...bookCache[isbn] }))
    .filter((book) => Boolean(book.title));

  const backdropBooks = knownBooks.filter((book) => book.cover_url).slice(0, 6);
  const favoriteBooks = Object.entries(ratings)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([isbn, rating]) => ({ isbn, rating, ...bookCache[isbn] }));
  const favorites = favoriteBooks.length
    ? favoriteBooks
    : knownBooks.filter((book) => book.cover_url).slice(0, 4).map((book) => ({ ...book, rating: null }));

  const showcaseBooks = (favorites.length ? favorites : knownBooks)
    .filter((book) => book.cover_url)
    .slice(0, 4);
  const profileCardParams = new URLSearchParams();
  profileCardParams.set("title", displayName(profile));
  profileCardParams.set("username", profile.username);
  if (profile.bio) profileCardParams.set("bio", profile.bio);
  if (profile.avatar_url) profileCardParams.set("avatarUrl", profile.avatar_url);
  profileCardParams.set("booksRead", String(booksRead));
  profileCardParams.set("readingNow", String(currentlyReading));
  profileCardParams.set("pages", String(totalPagesRead));
  profileCardParams.set("reviews", String(reviews.length));
  if (showcaseBooks.length) {
    profileCardParams.set("coverUrls", showcaseBooks.map((book) => book.cover_url || "").join(","));
    profileCardParams.set("coverTitles", showcaseBooks.map((book) => book.title).join(","));
  }
  const profileCardHref = `/share/profile?${profileCardParams.toString()}`;

  const profileOgParams = new URLSearchParams();
  profileOgParams.set("type", "profile");
  profileOgParams.set("title", displayName(profile));
  profileOgParams.set("username", profile.username);
  if (profile.bio) profileOgParams.set("quote", profile.bio);
  if (profile.avatar_url) profileOgParams.set("avatarUrl", profile.avatar_url);
  profileOgParams.set("booksRead", String(booksRead));
  profileOgParams.set("readingNow", String(currentlyReading));
  profileOgParams.set("pages", String(totalPagesRead));
  profileOgParams.set("count", String(reviews.length));
  if (showcaseBooks.length) {
    profileOgParams.set("coverUrls", showcaseBooks.map((book) => book.cover_url || "").join(","));
    profileOgParams.set("coverTitles", showcaseBooks.map((book) => book.title).join(","));
  }
  const profileCardOgUrl = `${window.location.origin}/api/og/reading-card?${profileOgParams.toString()}`;

  const diaryEntries = isSelf
    ? [
        ...progress.map((p) => ({
          key: `progress-${p.id}`,
          isbn: p.isbn,
          status: statusLabel[p.status] || p.status,
          page: p.current_page,
          percent: p.percent,
          rating: ratings[p.isbn] ?? null,
          date: p.finished_at || p.started_at,
          review: null as Review | null,
        })),
        ...reviews.map((r) => ({
          key: `review-${r.id}`,
          isbn: r.isbn,
          status: "Reviewed",
          page: null,
          percent: null,
          rating: ratings[r.isbn] ?? null,
          date: r.created_at,
          review: r,
        })),
      ].sort((a, b) => new Date(b.date || 0).getTime() - new Date(a.date || 0).getTime())
    : reviews.map((r) => ({
        key: `review-${r.id}`,
        isbn: r.isbn,
        status: "Reviewed",
        page: null,
        percent: null,
        rating: null as number | null,
        date: r.created_at,
        review: r,
      }));

  const stats = [
    { value: booksRead, label: "Books read" },
    { value: currentlyReading, label: "Reading now" },
    { value: totalPagesRead.toLocaleString(), label: "Pages" },
    { value: reviews.length, label: "Reviews" },
    { value: shelves.length, label: "Shelves" },
    { value: profile.followers_count, label: "Followers" },
    { value: profile.following_count, label: "Following" },
  ];

  const tabs: { id: Tab; label: string; count?: number }[] = [
    { id: "overview", label: "Overview" },
    { id: "diary", label: "Books", count: diaryEntries.length },
    { id: "reviews", label: "Reviews", count: reviews.length },
    { id: "shelves", label: "Shelves", count: shelves.length },
  ];

  return (
    <div className="lp-page">
      <div className="lp-backdrop" aria-hidden="true">
        {backdropBooks.map((book) => (
          <span
            key={book.isbn}
            className="lp-backdrop-panel"
            style={book.cover_url ? { backgroundImage: `url(${book.cover_url})` } : undefined}
          />
        ))}
        <span className="lp-backdrop-shade" />
      </div>

      <div className="lp-shell">
        <header className="lp-hero">
          <div
            className="lp-avatar"
            aria-hidden="true"
            style={
              profile.avatar_url
                ? {
                    backgroundImage: `url(${profile.avatar_url})`,
                    backgroundSize: "cover",
                    backgroundPosition: "center",
                    color: "transparent",
                  }
                : undefined
            }
          >
            {initials(profile.full_name || profile.username)}
          </div>

          <div className="lp-identity">
            <div className="lp-name-row">
              <h1>{displayName(profile)}</h1>
              {profile.is_followed_by && !isSelf ? (
                <span className="lp-follow-tag">Follows you</span>
              ) : null}
            </div>
            <p className="lp-handle">@{profile.username}</p>
            {profile.bio && <p className="lp-bio">{profile.bio}</p>}
            <div className="lp-meta">
              {profile.location && <span>📍 {profile.location}</span>}
              {website && (
                <a href={website} target="_blank" rel="noreferrer">
                  ↗ {profile.website}
                </a>
              )}
              {profile.created_at && <span>Joined {formatDate(profile.created_at)}</span>}
            </div>
          </div>

          <div className="lp-actions">
            {canEdit ? (
              <>
                <button
                  type="button"
                  className={`lp-btn${editing ? " primary" : ""}`}
                  onClick={() => setEditing((value) => !value)}
                >
                  {editing ? "Close editor" : "Edit profile"}
                </button>
                {own ? (
                  <Link href={`/users/${profile.username}`} className="lp-btn primary">
                    View public page
                  </Link>
                ) : (
                  <Link href="/profile" className="lp-btn">
                    Your profile
                  </Link>
                )}
              </>
            ) : user ? (
              <button
                type="button"
                className={`lp-btn${profile.is_following ? "" : " primary"}`}
                onClick={toggleFollow}
                disabled={followBusy}
                aria-pressed={profile.is_following}
              >
                {followBusy ? "Updating…" : profile.is_following ? "✓ Following" : "+ Follow"}
              </button>
            ) : (
              <Link href="/login" className="lp-btn primary">
                Sign in to follow
              </Link>
            )}
            <ShareMenu cardHref={profileCardHref} ogUrl={profileCardOgUrl} label="Share" dark />
          </div>
        </header>

        <div className="lp-stats" aria-label="Reader statistics">
          {stats.map((stat) => (
            <div key={stat.label} className="lp-stat">
              <strong>{stat.value}</strong>
              <span>{stat.label}</span>
            </div>
          ))}
        </div>

        <nav className="lp-tabs" aria-label="Profile sections">
          {tabs.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`lp-tab${tab === item.id ? " active" : ""}`}
              onClick={() => setTab(item.id)}
              aria-current={tab === item.id ? "page" : undefined}
            >
              {item.label}
              {item.count !== undefined && <span className="lp-tab-count">{item.count}</span>}
            </button>
          ))}
        </nav>

        {actionError ? (
          <div className="lp-alert error" role="alert">{actionError}</div>
        ) : null}
        {notice ? (
          <div className="lp-alert success" role="status">{notice}</div>
        ) : null}

        {editing && canEdit ? (
          <section className="lp-editor">
            <h2>Edit your profile</h2>
            <form className="profile-form" onSubmit={saveProfile}>
              <label className="field">
                <span>Bio</span>
                <textarea
                  className="input review-textarea"
                  rows={4}
                  maxLength={500}
                  value={form.bio}
                  onChange={(event) => setForm((current) => ({ ...current, bio: event.target.value }))}
                  placeholder="Tell readers what you love to read."
                />
              </label>
              <div className="profile-form-grid">
                <label className="field">
                  <span>Location</span>
                  <input
                    className="input"
                    maxLength={255}
                    value={form.location}
                    onChange={(event) =>
                      setForm((current) => ({ ...current, location: event.target.value }))}
                    placeholder="City, country"
                  />
                </label>
                <label className="field">
                  <span>Website</span>
                  <input
                    className="input"
                    maxLength={255}
                    value={form.website}
                    onChange={(event) =>
                      setForm((current) => ({ ...current, website: event.target.value }))}
                    placeholder="https://example.com"
                  />
                </label>
              </div>
              <div className="field">
                <span>Profile photo</span>
                <div className="avatar-upload-row">
                  <div
                    className="avatar-upload-preview"
                    aria-hidden="true"
                    style={
                      (form.avatar_url || profile.avatar_url)
                        ? {
                            backgroundImage: `url(${form.avatar_url || profile.avatar_url})`,
                            backgroundSize: "cover",
                            backgroundPosition: "center",
                            color: "transparent",
                          }
                        : undefined
                    }
                  >
                    {initials(profile.full_name || profile.username)}
                  </div>
                  <div className="avatar-upload-controls">
                    <label className="btn secondary btn-sm avatar-upload-btn">
                      {uploadingAvatar ? "Uploading…" : "Upload photo"}
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/gif"
                        className="sr-only"
                        disabled={uploadingAvatar}
                        onChange={(event) => {
                          const file = event.target.files?.[0];
                          if (file) void uploadAvatar(file);
                          event.target.value = "";
                        }}
                      />
                    </label>
                    <span className="form-help">JPG, PNG, WEBP or GIF. Max 2 MB.</span>
                  </div>
                </div>
              </div>
              <label className="field">
                <span>Avatar image URL (optional)</span>
                <input
                  className="input"
                  maxLength={255}
                  value={form.avatar_url}
                  onChange={(event) =>
                    setForm((current) => ({ ...current, avatar_url: event.target.value }))}
                  placeholder="https://example.com/avatar.jpg"
                />
              </label>
              <div className="review-form-foot">
                <span className="form-help">Changes appear on your public profile instantly.</span>
                <button type="submit" className="btn" disabled={saving}>
                  {saving ? "Saving…" : "Save profile"}
                </button>
              </div>
            </form>
          </section>
        ) : null}

        {tab === "overview" ? (
          <div className="lp-columns">
            <aside className="lp-sidebar">
              {readingNowBooks.length > 0 ? (
                <section className="lp-side-section">
                  <h2>Currently reading</h2>
                  <div className="lp-current-list">
                    {readingNowBooks.slice(0, 4).map((item) => {
                      const book = bookCache[item.isbn];
                      return (
                        <Link
                          key={item.id}
                          href={`/books/${encodeURIComponent(item.isbn)}`}
                          className="lp-current-item"
                        >
                          <BookCoverTile book={book} className="lp-current-cover" />
                          <div className="lp-current-body">
                            <strong>{book?.title || item.isbn}</strong>
                            <ProgressBar progress={item} />
                          </div>
                        </Link>
                      );
                    })}
                  </div>
                </section>
              ) : null}

              {favorites.length > 0 ? (
                <section className="lp-side-section">
                  <h2>Favorite books</h2>
                  <div className="lp-fav-grid">
                    {favorites.map((book) => (
                      <Link
                        key={book.isbn}
                        href={`/books/${encodeURIComponent(book.isbn)}`}
                        className="lp-fav-item"
                        title={book.title}
                      >
                        <BookCoverTile book={book} rating={book.rating} />
                      </Link>
                    ))}
                  </div>
                </section>
              ) : null}

              {shelves.length > 0 ? (
                <section className="lp-side-section">
                  <div className="lp-section-head">
                    <h2>Shelves</h2>
                    <button type="button" className="lp-link-btn" onClick={() => setTab("shelves")}>
                      All →
                    </button>
                  </div>
                  <ul className="lp-shelf-links">
                    {shelves.slice(0, 6).map((shelf) => (
                      <li key={shelf.id}>
                        <Link href={`/shelves/${shelf.id}`}>
                          <span>{shelf.name}</span>
                          <span className="lp-shelf-count">{shelfBooks[shelf.id]?.length ?? ""}</span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}

              <section className="lp-side-section">
                <h2>About this reader</h2>
                <p className="lp-side-note">
                  {profile.bio || "No bio yet — this reader is still filling in their reading story."}
                </p>
                {isSelf ? (
                  <Link href="/books" className="lp-link-btn">
                    Find your next book →
                  </Link>
                ) : null}
              </section>
            </aside>

            <div className="lp-main">
              <section>
                <div className="lp-section-head">
                  <h2>Recent activity</h2>
                  {reviews.length > 1 ? (
                    <button type="button" className="lp-link-btn" onClick={() => setTab("reviews")}>
                      All reviews →
                    </button>
                  ) : null}
                </div>
                {diaryEntries.length ? (
                  <div className="lp-activity-list">
                    {diaryEntries.slice(0, 6).map((entry) => {
                      const book = bookCache[entry.isbn];
                      return (
                        <article key={entry.key} className="lp-activity-row">
                          <Link href={`/books/${encodeURIComponent(entry.isbn)}`} aria-label={book?.title || entry.isbn}>
                            <BookCoverTile book={book} className="lp-activity-cover" />
                          </Link>
                          <div className="lp-activity-body">
                            <div className="lp-activity-top">
                              <div>
                                <h3>
                                  <Link href={`/books/${encodeURIComponent(entry.isbn)}`}>
                                    {book?.title || entry.isbn}
                                  </Link>
                                </h3>
                                {book?.authors?.length ? (
                                  <p className="lp-activity-author">{book.authors.join(", ")}</p>
                                ) : null}
                              </div>
                              {entry.rating ? <Stars value={entry.rating} /> : null}
                            </div>
                            {entry.review?.content ? (
                              <p className="lp-review-text">“{entry.review.content}”</p>
                            ) : null}
                            {progressByIsbn[entry.isbn] ? (
                              <ProgressBar progress={progressByIsbn[entry.isbn]} />
                            ) : null}
                            <div className="lp-activity-foot">
                              <span className="lp-status-tag">{entry.status}</span>
                              {entry.date && <time dateTime={entry.date}>{formatDate(entry.date)}</time>}
                              {entry.review ? (
                                <>
                                  <span>♥ {entry.review.likes_count}</span>
                                  <span>💬 {entry.review.replies_count}</span>
                                </>
                              ) : null}
                              {entry.percent ? <span>{Math.round(entry.percent)}%</span> : null}
                            </div>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                ) : (
                  <div className="lp-empty">
                    <p>No reading activity yet.</p>
                    <Link href="/books" className="lp-btn primary">Browse books →</Link>
                  </div>
                )}
              </section>

              {shelves.length > 0 ? (
                <section className="lp-main-section">
                  <div className="lp-section-head">
                    <h2>Shelf highlights</h2>
                    <button type="button" className="lp-link-btn" onClick={() => setTab("shelves")}>
                      All shelves →
                    </button>
                  </div>
                  <div className="lp-shelf-strip">
                    {shelves.slice(0, 3).map((shelf) => (
                      <Link key={shelf.id} href={`/shelves/${shelf.id}`} className="lp-shelf-strip-item">
                        <div className="lp-mini-covers">
                          {(shelfBooks[shelf.id] || []).slice(0, 3).map((item) => (
                            <BookCoverTile
                              key={item.isbn}
                              book={bookCache[item.isbn]}
                              title={item.title || item.isbn}
                              className="lp-mini-cover"
                            />
                          ))}
                          {!(shelfBooks[shelf.id] || []).length ? (
                            <span className="lp-mini-cover lp-mini-empty">📖</span>
                          ) : null}
                        </div>
                        <div className="lp-shelf-strip-meta">
                          <strong>{shelf.name}</strong>
                          <span>{shelfBooks[shelf.id]?.length ?? 0} books</span>
                        </div>
                      </Link>
                    ))}
                  </div>
                </section>
              ) : null}
            </div>
          </div>
        ) : null}

        {tab === "diary" ? (
          <section>
            <div className="lp-section-head">
              <h2>Book shelf &amp; diary</h2>
            </div>
            {knownBooks.length ? (
              <div className="lp-book-grid">
                {knownBooks.map((book) => {
                  const itemProgress = progressByIsbn[book.isbn];
                  return (
                    <Link
                      key={book.isbn}
                      href={`/books/${encodeURIComponent(book.isbn)}`}
                      className="lp-book-tile"
                    >
                      <BookCoverTile book={book} rating={ratings[book.isbn]} />
                      <strong>{book.title}</strong>
                      {book.authors?.length ? <span>{book.authors[0]}</span> : null}
                      {itemProgress ? (
                        <>
                          <span className="lp-tile-status">
                            {statusLabel[itemProgress.status] || itemProgress.status}
                          </span>
                          <ProgressBar progress={itemProgress} />
                        </>
                      ) : null}
                    </Link>
                  );
                })}
              </div>
            ) : (
              <div className="lp-empty">
                <p>No books on this profile yet.</p>
                <Link href="/books" className="lp-btn primary">Browse books →</Link>
              </div>
            )}
          </section>
        ) : null}

        {tab === "reviews" ? (
          <section>
            <div className="lp-section-head">
              <h2>Reviews ({reviews.length})</h2>
            </div>
            {reviews.length ? (
              <div className="lp-activity-list">
                {reviews.map((r) => {
                  const book = bookCache[r.isbn];
                  return (
                    <article key={r.id} className="lp-activity-row">
                      <Link href={`/books/${encodeURIComponent(r.isbn)}`} aria-label={book?.title || r.isbn}>
                        <BookCoverTile book={book} className="lp-activity-cover" />
                      </Link>
                      <div className="lp-activity-body">
                        <div className="lp-activity-top">
                          <div>
                            <h3>
                              <Link href={`/books/${encodeURIComponent(r.isbn)}`}>
                                {book?.title || r.isbn}
                              </Link>
                            </h3>
                            {book?.authors?.length ? (
                              <p className="lp-activity-author">{book.authors.join(", ")}</p>
                            ) : null}
                          </div>
                          {ratings[r.isbn] ? <Stars value={ratings[r.isbn]} /> : null}
                        </div>
                        {r.title ? <h4 className="lp-review-title">{r.title}</h4> : null}
                        <p className="lp-review-text">“{r.content}”</p>
                        {progressByIsbn[r.isbn] ? (
                          <ProgressBar progress={progressByIsbn[r.isbn]} />
                        ) : null}
                        <div className="lp-activity-foot">
                          <time dateTime={r.created_at}>{formatDate(r.created_at)}</time>
                          <span>♥ {r.likes_count}</span>
                          <span>💬 {r.replies_count}</span>
                          <Link href={`/books/${encodeURIComponent(r.isbn)}`}>Open book →</Link>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            ) : (
              <div className="lp-empty">
                <p>No reviews yet.</p>
                <Link href="/books" className="lp-btn primary">Find a book to review →</Link>
              </div>
            )}
          </section>
        ) : null}

        {tab === "shelves" ? (
          <section>
            <div className="lp-section-head">
              <h2>Shelves ({shelves.length})</h2>
              {canEdit ? (
                <button
                  type="button"
                  className="lp-link-btn"
                  onClick={() => setShowNewShelfForm((value) => !value)}
                >
                  {showNewShelfForm ? "Cancel" : "+ New shelf"}
                </button>
              ) : null}
            </div>

            {showNewShelfForm && canEdit ? (
              <form className="lp-shelf-form" onSubmit={createShelf}>
                <input
                  className="lp-input"
                  value={newShelfName}
                  onChange={(e) => setNewShelfName(e.target.value)}
                  maxLength={120}
                  placeholder="Shelf name, e.g. Want to read"
                  required
                />
                <select
                  className="lp-input"
                  value={newShelfVisibility}
                  onChange={(e) =>
                    setNewShelfVisibility(e.target.value === "public" ? "public" : "private")}
                  aria-label="Shelf visibility"
                >
                  <option value="private">Private</option>
                  <option value="public">Public</option>
                </select>
                <button type="submit" className="lp-btn primary" disabled={shelfBusy}>
                  {shelfBusy ? "Creating…" : "Create shelf"}
                </button>
              </form>
            ) : null}

            {shelves.length ? (
              <div className="lp-shelf-grid">
                {shelves.map((shelf) => (
                  <article key={shelf.id} className="lp-shelf-card">
                    <div className="lp-shelf-card-head">
                      <h3>{shelf.name}</h3>
                      <span className="lp-visibility">
                        {shelf.visibility === "public" ? "Public" : "Private"}
                      </span>
                    </div>
                    <div className="lp-mini-covers">
                      {(shelfBooks[shelf.id] || []).slice(0, 5).map((item) => (
                        <BookCoverTile
                          key={item.isbn}
                          book={bookCache[item.isbn]}
                          title={item.title || item.isbn}
                          className="lp-mini-cover"
                        />
                      ))}
                      {!(shelfBooks[shelf.id] || []).length ? (
                        <span className="lp-mini-cover lp-mini-empty">📖</span>
                      ) : null}
                    </div>
                    <div className="lp-shelf-card-foot">
                      <span>{shelfBooks[shelf.id]?.length ?? 0} books · {formatDate(shelf.created_at)}</span>
                      <Link href={`/shelves/${shelf.id}`}>Open shelf →</Link>
                    </div>
                  </article>
                ))}
              </div>
            ) : (
              <div className="lp-empty">
                <p>No shelves yet.</p>
                {canEdit ? (
                  <button
                    type="button"
                    className="lp-btn primary"
                    onClick={() => setShowNewShelfForm(true)}
                  >
                    Create shelf
                  </button>
                ) : (
                  <Link href="/books" className="lp-btn primary">Browse books →</Link>
                )}
              </div>
            )}
          </section>
        ) : null}
      </div>
    </div>
  );
}
