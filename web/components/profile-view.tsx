"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/app/auth-context";
import BookCard from "@/components/book-card";
import {
  displayName,
  formatDate,
  initials,
  listUserReviews,
  readError,
  safeWebsite,
  type Review,
  type UserProfile,
} from "@/lib/social";
import { readingApi, type BookProgress } from "@/lib/reading";
import { listUserShelves } from "@/lib/social";

const emptyForm = { bio: "", location: "", website: "", avatar_url: "" };

type Shelf = {
  id: number;
  user_id: number;
  name: string;
  visibility: string;
  created_at: string;
  updated_at: string;
};

type BookTitleCache = { [isbn: string]: { title: string; cover_url?: string | null; authors?: string[] | null } };

function progressBar(percent: number) {
  const p = Math.min(100, Math.max(0, percent));
  return (
    <div className="progress-track">
      <div
        className="progress-fill"
        style={{ width: `${p}%` }}
      />
      <span className="progress-label">{Math.round(p)}%</span>
    </div>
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

  const fetchBookTitle = useCallback(async (isbn: string) => {
    if (bookCacheRef.current[isbn]) return bookCacheRef.current[isbn];
    // Cache the fallback immediately so missing/failing ISBNs are never re-requested.
    const fallback = { title: isbn };
    bookCacheRef.current[isbn] = fallback;
    try {
      const res = await fetch(`/api/bff/catalogue/books/${encodeURIComponent(isbn)}`);
      if (res.ok) {
        const book = await res.json();
        const data = {
          title: book.title,
          cover_url: book.cover_url,
          authors: book.authors,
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

  const loadAllBookTitles = useCallback(async (isbns: string[]) => {
    await Promise.all(isbns.map((isbn) => fetchBookTitle(isbn)));
  }, [fetchBookTitle]);

  const loadProgress = useCallback(async () => {
    try {
      const res = await authFetch.current(`/api/bff/core/reading/progress/me?limit=50`);
      if (res.ok) {
        const data = (await res.json()) as BookProgress[];
        setProgress(data);
        await loadAllBookTitles(data.map((p) => p.isbn));
      }
    } catch {
      // progress list is optional; ignore failures
    }
  }, [authFetch, loadAllBookTitles]);

  const loadShelves = useCallback(async () => {
    try {
      const res = await authFetch.current(`/api/bff/core/social/shelves/me?limit=50`);
      if (res.ok) {
        const data = (await res.json()) as Shelf[];
        setShelves(data);
      }
    } catch {
      // shelves list is optional; ignore failures
    }
  }, [authFetch]);

  const loadReviews = useCallback(async () => {
    try {
      const res = await authFetch.current(`/api/bff/core/social/reviews/me?limit=50`);
      if (res.ok) {
        const data = (await res.json()) as { items: Review[]; total: number };
        setReviews(data.items);
        await loadAllBookTitles(data.items.map((r) => r.isbn));
      }
    } catch {
      // reviews list is optional; ignore failures
    }
  }, [authFetch, loadAllBookTitles]);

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
          await loadProgress();
          await loadShelves();
          await loadReviews();
        } else {
          try {
            const otherShelves = await listUserShelves(
              fetch,
              next.id,
              0,
              50,
            );
            setShelves(otherShelves);
          } catch {
            // shelves load is optional; ignore failures
          }
          try {
            const otherReviews = await listUserReviews(
              fetch,
              next.id,
              0,
              50,
            );
            setReviews(otherReviews.items);
            await loadAllBookTitles(
              otherReviews.items.map((r) => r.isbn),
            );
          } catch {
            // reviews load is optional; ignore failures
          }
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
  }, [isReady, own, user?.id, username, loadProgress, loadShelves, loadReviews]);

  const isOwn = (id: number) => Boolean(user && user.id === id);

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
      <div className="panel">
        <p className="muted">Loading profile…</p>
      </div>
    );
  }

  if (own && !user) {
    return (
      <div className="panel profile-guest">
        <h1>Your Bookie profile</h1>
        <p className="muted">
          Sign in to update your bio, track your reading, and manage your shelves.
        </p>
        <div className="profile-actions">
          <Link href="/login" className="btn">
            Sign in
          </Link>
          <Link href="/register" className="btn secondary">
            Create account
          </Link>
        </div>
      </div>
    );
  }

  if (error || !profile) {
    return (
      <div className="panel">
        <h1>Profile unavailable</h1>
        <p className="muted">{error || "We could not find that reader."}</p>
        <div className="profile-actions">
          <Link href="/" className="btn secondary">
            Back home
          </Link>
        </div>
      </div>
    );
  }

  const isSelf = Boolean(user && user.id === profile.id);
  const website = safeWebsite(profile.website);
  const totalPagesRead = progress.reduce((sum, p) => sum + (p.current_page || 0), 0);
  const booksRead = progress.filter((p) => p.status === "read").length;
  const currentlyReading = progress.filter((p) => p.status === "reading").length;

  return (
    <div>
      <nav className="breadcrumb" aria-label="Breadcrumb">
        <Link href="/">Home</Link>
        <span className="sep">/</span>
        {own ? <span>Your profile</span> : <span>Readers</span>}
        {own ? null : (
          <>
            <span className="sep">/</span>
            <span>@{profile.username}</span>
          </>
        )}
      </nav>

      <header className="profile-hero">
        <div
          className="profile-avatar"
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
        <div className="profile-info">
          <span className="eyebrow">
            {own ? "Your reader profile" : "Reader profile"}
            {profile.is_followed_by && !isSelf ? " · Follows you" : ""}
          </span>
          <h1>{displayName(profile)}</h1>
          <p className="profile-handle">@{profile.username}</p>
          {profile.bio && <p className="profile-bio">{profile.bio}</p>}

          <div className="profile-stats">
            <div className="profile-stat">
              <span className="profile-stat-value">{booksRead}</span>
              <span className="profile-stat-label">Finished</span>
            </div>
            <div className="profile-stat">
              <span className="profile-stat-value">{currentlyReading}</span>
              <span className="profile-stat-label">Reading now</span>
            </div>
            <div className="profile-stat">
              <span className="profile-stat-value">{totalPagesRead.toLocaleString()}</span>
              <span className="profile-stat-label">Pages read</span>
            </div>
            <div className="profile-stat">
              <span className="profile-stat-value">{shelves.length}</span>
              <span className="profile-stat-label">Shelves</span>
            </div>
            <div className="profile-stat">
              <span className="profile-stat-value">{reviews.length}</span>
              <span className="profile-stat-label">Reviews</span>
            </div>
          </div>

          <div className="profile-meta">
            {profile.location && <span className="pill">📍 {profile.location}</span>}
            {website && (
              <a className="pill" href={website} target="_blank" rel="noreferrer">
                {profile.website} ↗
              </a>
            )}
            {profile.created_at && (
              <span className="pill">Joined {formatDate(profile.created_at)}</span>
            )}
          </div>
        </div>
      </header>

      <div className="profile-actions">
        {own || isSelf ? (
          <>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => setEditing((value) => !value)}
            >
              {editing ? "Close editor" : "Edit profile"}
            </button>
            {own ? (
              <Link href={`/users/${profile.username}`} className="btn secondary">
                View public page
              </Link>
            ) : (
              <Link href="/profile" className="btn secondary">
                Go to your profile
              </Link>
            )}
          </>
        ) : user ? (
          <button
            type="button"
            className={`btn btn-sm${profile.is_following ? " secondary" : ""}`}
            onClick={toggleFollow}
            disabled={followBusy}
            aria-pressed={profile.is_following}
          >
            {followBusy
              ? "Updating…"
              : profile.is_following
                ? "Following"
                : "Follow"}
          </button>
        ) : (
          <Link href="/login" className="btn btn-sm">
            Sign in to follow
          </Link>
        )}
      </div>

      {actionError ? (
        <div className="alert alert-error" role="alert">
          {actionError}
        </div>
      ) : null}
      {notice ? (
        <div className="alert alert-success" role="status">
          {notice}
        </div>
      ) : null}

      {editing && (own || isSelf) ? (
        <section className="panel">
          <h2 className="panel-title">Edit your profile</h2>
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

      {(isOwn(profile.id) || shelves.length > 0 || reviews.length > 0) ? (
        <section className="panel profile-activity" aria-label="Reader activity">
          {/* Reading Progress Section */}
          {isOwn(profile.id) ? (
          <div className="profile-section">
            <div className="profile-section-head">
              <h2 className="profile-section-title">Reading progress</h2>
              <span className="profile-section-count">{progress.length}</span>
            </div>
            <div className="progress-list">
              {progress.length ? (
                progress.map((p) => {
                  const book = bookCache[p.isbn];
                  return (
                    <div key={p.id} className="progress-card">
                      <div className="progress-info">
                        <div className="progress-header">
                          <h3 className="progress-title">
                            {book?.title ? book.title : `#${p.isbn}`}
                          </h3>
                          <span className="progress-pill">
                            {p.status} · {Math.round(p.percent)}%
                          </span>
                        </div>
                        {progressBar(p.percent)}
                        <div className="progress-meta">
                          <span>
                            {p.current_page} page{p.current_page !== 1 ? "s" : ""}
                            {p.total_pages && ` of ${p.total_pages}`}
                          </span>
                          {p.read_count > 1 && <span> · re-read #{p.read_count}</span>}
                          {p.started_at && <span> · Started {formatDate(p.started_at)}</span>}
                          {p.finished_at && <span> · Finished {formatDate(p.finished_at)}</span>}
                        </div>
                      </div>
                      <div className="progress-actions">
                        <Link
                          href={`/books/${encodeURIComponent(p.isbn)}`}
                          className="btn btn-ghost btn-sm"
                        >
                          Open book →
                        </Link>
                      </div>
                    </div>
                  );
                })
              ) : (
                <div className="empty-state">
                  <div className="empty-icon" aria-hidden="true">📖</div>
                  <h3>No reading progress yet</h3>
                  <p>
                    Open any book and add your first page count to start tracking
                    your reading journey.
                  </p>
                  <Link href="/books" className="btn">
                    Browse books →
                  </Link>
                </div>
              )}
            </div>
          </div>
          ) : null}

          {/* Shelves Section */}
          <div className="profile-section">
            <div className="profile-section-head">
              <h2 className="profile-section-title">Shelves</h2>
              <span className="profile-section-count">{shelves.length}</span>
            </div>
            {isOwn(profile.id) ? (
              <>
                {showNewShelfForm ? (
                  <form className="shelf-create-form" onSubmit={createShelf}>
                    <input
                      className="input"
                      value={newShelfName}
                      onChange={(e) => setNewShelfName(e.target.value)}
                      maxLength={120}
                      placeholder="Shelf name, e.g. Want to read"
                      required
                    />
                    <select
                      className="input"
                      value={newShelfVisibility}
                      onChange={(e) =>
                        setNewShelfVisibility(e.target.value === "public" ? "public" : "private")}
                      aria-label="Shelf visibility"
                    >
                      <option value="private">Private</option>
                      <option value="public">Public</option>
                    </select>
                    <button
                      type="submit"
                      className="btn btn-sm"
                      disabled={shelfBusy}
                    >
                      {shelfBusy ? "Creating…" : "Create shelf"}
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => setShowNewShelfForm(false)}
                    >
                      Cancel
                    </button>
                  </form>
                ) : (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => setShowNewShelfForm(true)}
                  >
                    + New shelf
                  </button>
                )}
              </>
            ) : null}
            <div className="shelves-list">
              {shelves.length ? (
                shelves.map((shelf) => (
                  <div key={shelf.id} className="shelf-card">
                    <div className="shelf-info">
                      <div className="shelf-header">
                        <h3 className="shelf-title">{shelf.name}</h3>
                        <span className="shelf-pill">
                          {shelf.visibility === "public" ? "Public" : "Private"}
                        </span>
                      </div>
                      <div className="shelf-meta">
                        Created {formatDate(shelf.created_at)}
                      </div>
                    </div>
                    <div className="shelf-actions">
                      <Link
                        href={`/shelves/${shelf.id}`}
                        className="btn btn-ghost btn-sm"
                      >
                        View shelf →
                      </Link>
                    </div>
                  </div>
                ))
              ) : (
                <div className="empty-state">
                  <div className="empty-icon" aria-hidden="true">📚</div>
                  <h3>No shelves yet</h3>
                  <p>
                    Create your first shelf to organize your reading. Add books
                    to shelves from any book detail page.
                  </p>
                  {isOwn(profile.id) ? (
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => setShowNewShelfForm(true)}
                    >
                      Create shelf
                    </button>
                  ) : (
                    <Link href="/books" className="btn">
                      Browse books →
                    </Link>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Reviews Section */}
          <div className="profile-section">
            <div className="profile-section-head">
              <h2 className="profile-section-title">Reviews</h2>
              <span className="profile-section-count">{reviews.length}</span>
            </div>
            <div className="reviews-list">
              {reviews.length ? (
                reviews.map((r) => {
                  const book = bookCache[r.isbn];
                  return (
                    <div key={r.id} className="review-card">
                      <div className="review-info">
                        <div className="review-header">
                          <h3 className="review-title">
                            {book?.title ? book.title : `#${r.isbn}`}
                          </h3>
                          <div className="review-meta">
                            <span className="review-rating">
                              {Array.from({ length: 5 }, (_, i) => (
                                <span
                                  key={i}
                                  className={`review-star${i < (r.likes_count || 0) ? " filled" : ""}`}
                                  aria-hidden="true"
                                >
                                  ★
                                </span>
                              ))}
                            </span>
                            <span className="review-date">{formatDate(r.created_at)}</span>
                          </div>
                        </div>
                        {r.title && <h4 className="review-subtitle">{r.title}</h4>}
                        <p className="review-content">{r.content}</p>
                      </div>
                      <div className="review-actions">
                        <Link
                          href={`/books/${encodeURIComponent(r.isbn)}`}
                          className="btn btn-ghost btn-sm"
                        >
                          Open book →
                        </Link>
                      </div>
                    </div>
                  );
                })
              ) : (
                <div className="empty-state">
                  <div className="empty-icon" aria-hidden="true">✍️</div>
                  <h3>No reviews yet</h3>
                  <p>
                    Share your thoughts on books you've read. Your reviews will
                    appear here.
                  </p>
                  <Link href="/books" className="btn">
                    Browse books →
                  </Link>
                </div>
              )}
            </div>
          </div>
        </section>
      ) : null}
    </div>
  );
}
