"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/app/auth-context";
import ShareMenu from "@/components/share-menu";
import { getShelfBooks, type Shelf, type ShelfBookItem, type UserProfile, updateShelf, type ShelfVisibility } from "@/lib/social";

function formatDate(value: string): string {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat("en", { year: "numeric", month: "short", day: "numeric" }).format(d);
}

async function readJson<T>(res: Response): Promise<T | null> {
  try {
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

function bookCover(item: ShelfBookItem): string | null {
  const anyItem = item as ShelfBookItem & { cover_url?: string | null; cover?: string | null; image_url?: string | null };
  return anyItem.cover_url || anyItem.cover || anyItem.image_url || null;
}

export default function ShelfView({ shelfId }: { shelfId: string }) {
  const { user, authenticatedFetch, isReady } = useAuth();
  const [shelf, setShelf] = useState<Shelf | null>(null);
  const [owner, setOwner] = useState<UserProfile | null>(null);
  const [books, setBooks] = useState<ShelfBookItem[]>([]);
  const [total, setTotal] = useState(0);
  const [visibilityBusy, setVisibilityBusy] = useState(false);
  const [visibilityError, setVisibilityError] = useState("");
  const [descriptionBusy, setDescriptionBusy] = useState(false);
  const [descriptionError, setDescriptionError] = useState("");
  const [editingDescription, setEditingDescription] = useState(false);
  const [descriptionDraft, setDescriptionDraft] = useState("");
  const [status, setStatus] = useState<"loading" | "ready" | "private" | "not-found" | "error">("loading");

  useEffect(() => {
    if (!isReady) return;
    let cancelled = false;
    (async () => {
      setStatus("loading");
      try {
        const res = await authenticatedFetch(`/api/bff/core/social/shelves/${shelfId}`);
        if (res.status === 403) {
          if (!cancelled) setStatus("private");
          return;
        }
        if (res.status === 404) {
          if (!cancelled) setStatus("not-found");
          return;
        }
        if (!res.ok) throw new Error("Could not load shelf");
        const data = (await res.json()) as Shelf;
        if (cancelled) return;
        setShelf(data);
        setDescriptionDraft(data.description ?? "");

        const [booksResult, ownerRes] = await Promise.allSettled([
          getShelfBooks(authenticatedFetch, shelfId, 0, 60),
          authenticatedFetch(`/api/bff/core/users/by-id/${data.user_id}`),
        ]);

        if (booksResult.status === "fulfilled") {
          if (!cancelled) {
            setBooks(booksResult.value.items ?? []);
            setTotal(booksResult.value.total ?? booksResult.value.items?.length ?? 0);
          }
        } else if (!cancelled) {
          setBooks([]);
          setTotal(0);
        }

        if (ownerRes.status === "fulfilled" && ownerRes.value.ok) {
          const ownerPayload = await readJson<UserProfile>(ownerRes.value);
          if (!cancelled && ownerPayload) setOwner(ownerPayload);
        }

        if (!cancelled) setStatus("ready");
      } catch {
        if (!cancelled) setStatus("error");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [shelfId, user?.id, isReady, authenticatedFetch]);

  const setVisibility = async (next: ShelfVisibility) => {
    if (!shelf || shelf.visibility === next) return;
    setVisibilityBusy(true);
    setVisibilityError("");
    try {
      const updated = await updateShelf(authenticatedFetch, shelf.id, { visibility: next });
      setShelf(updated);
    } catch (err) {
      setVisibilityError(err instanceof Error ? err.message : "Could not update shelf visibility.");
    } finally {
      setVisibilityBusy(false);
    }
  };

  const setDescription = async (next: string) => {
    if (!shelf || shelf.description === next) return;
    setDescriptionBusy(true);
    setDescriptionError("");
    try {
      const updated = await updateShelf(authenticatedFetch, shelf.id, { description: next });
      setShelf(updated);
      setDescriptionDraft(next);
      setEditingDescription(false);
    } catch (err) {
      setDescriptionError(err instanceof Error ? err.message : "Could not update shelf description.");
    } finally {
      setDescriptionBusy(false);
    }
  };

  if (status === "loading") {
    return (
      <div className="detail-page">
        <nav className="breadcrumb" aria-label="Breadcrumb">
          <Link href="/">Home</Link>
          <span className="sep">/</span>
          <Link href="/shelves">Shelves</Link>
          <span className="sep">/</span>
          <span>Loading…</span>
        </nav>
        <div className="shelf-hero panel">
          <div className="shelf-hero-main">
            <div className="shelf-hero-icon skeleton" aria-hidden="true" />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div className="skeleton" style={{ height: 14, width: 90, marginBottom: 12, borderRadius: 6 }} />
              <div className="skeleton" style={{ height: 34, width: "min(320px, 70%)", marginBottom: 10, borderRadius: 8 }} />
              <div className="skeleton" style={{ height: 14, width: 220, borderRadius: 6 }} />
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (status === "not-found") {
    return (
      <div className="detail-page">
        <nav className="breadcrumb" aria-label="Breadcrumb">
          <Link href="/">Home</Link>
          <span className="sep">/</span>
          <Link href="/shelves">Shelves</Link>
          <span className="sep">/</span>
          <span>Not found</span>
        </nav>
        <div className="panel shelf-state-card">
          <span className="empty-icon" aria-hidden="true">#</span>
          <h1 className="shelf-state-title">Shelf not found</h1>
          <p className="muted">This shelf doesn&apos;t exist or may have been removed.</p>
          <div className="profile-actions" style={{ justifyContent: "center", marginBottom: 0 }}>
            <Link href="/shelves" className="btn">Browse public shelves</Link>
            <Link href="/" className="btn secondary">Go home</Link>
          </div>
        </div>
      </div>
    );
  }

  if (status === "private") {
    return (
      <div className="detail-page">
        <nav className="breadcrumb" aria-label="Breadcrumb">
          <Link href="/">Home</Link>
          <span className="sep">/</span>
          <Link href="/shelves">Shelves</Link>
          <span className="sep">/</span>
          <span>Private shelf</span>
        </nav>
        <div className="panel shelf-state-card">
          <span className="empty-icon" aria-hidden="true">
            <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="11" width="18" height="10" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
          </span>
          <p className="eyebrow" style={{ justifyContent: "center" }}>Private shelf</p>
          <h1 className="shelf-state-title">This shelf is private</h1>
          <p className="muted" style={{ maxWidth: 460, margin: "0 auto" }}>
            Only the owner can see the books on this shelf. If it&apos;s yours, sign in to view and manage it.
          </p>
          <div className="profile-actions" style={{ justifyContent: "center", marginBottom: 0 }}>
            <Link href="/login" className="btn">Sign in</Link>
            <Link href="/shelves" className="btn secondary">Browse public shelves</Link>
          </div>
        </div>
      </div>
    );
  }

  if (status === "error" || !shelf) {
    return (
      <div className="detail-page">
        <div className="panel shelf-state-card">
          <span className="empty-icon" aria-hidden="true">!</span>
          <h1 className="shelf-state-title">Could not load shelf</h1>
          <p className="muted">Something went wrong while loading this shelf. Please try again.</p>
          <div className="profile-actions" style={{ justifyContent: "center", marginBottom: 0 }}>
            <button type="button" className="btn" onClick={() => window.location.reload()}>Try again</button>
            <Link href="/shelves" className="btn secondary">Browse shelves</Link>
          </div>
        </div>
      </div>
    );
  }

  const isOwner = !!user && user.id === shelf.user_id;
  const isPublic = shelf.visibility === "public";

  const shelfCardParams = new URLSearchParams();
  shelfCardParams.set("title", shelf.name);
  if (owner) {
    shelfCardParams.set("username", owner.username);
    if (owner.avatar_url) shelfCardParams.set("avatarUrl", owner.avatar_url);
  }
  shelfCardParams.set("count", String(total));
  shelfCardParams.set("visibility", shelf.visibility);
  const shelfCardHref = `/share/shelf?${shelfCardParams.toString()}`;

  const shelfOgParams = new URLSearchParams();
  shelfOgParams.set("type", "shelf");
  shelfOgParams.set("shelf", shelf.name);
  if (owner) {
    shelfOgParams.set("username", owner.username);
    if (owner.avatar_url) shelfOgParams.set("avatarUrl", owner.avatar_url);
  }
  shelfOgParams.set("count", String(total));
  shelfOgParams.set("visibility", shelf.visibility);
  const shelfCardOgUrl = typeof window !== "undefined"
    ? `${window.location.origin}/api/og/reading-card?${shelfOgParams.toString()}`
    : `/api/og/reading-card?${shelfOgParams.toString()}`;

  return (
    <div className="detail-page">
      <nav className="breadcrumb" aria-label="Breadcrumb">
        <Link href="/">Home</Link>
        <span className="sep">/</span>
        <Link href="/shelves">Shelves</Link>
        <span className="sep">/</span>
        <span>{shelf.name}</span>
      </nav>

      <header className="panel shelf-hero">
        <div className="shelf-hero-main">
          <div className="shelf-hero-icon" aria-hidden="true">
            <span className="shelf-hero-initial">{shelf.name.trim().slice(0, 1).toUpperCase() || "S"}</span>
          </div>

          <div className="shelf-hero-body">
            <div className="shelf-hero-topline">
              <p className="eyebrow" style={{ margin: 0 }}>Shelf</p>
              <span className={`shelf-visibility-badge ${isPublic ? "is-public" : "is-private"}`}>
                <span className="shelf-visibility-dot" aria-hidden="true" />
                {isPublic ? "Public" : "Private"}
              </span>
            </div>

            <h1 className="shelf-hero-title">{shelf.name}</h1>

            {shelf.description && (
              <p className="shelf-hero-description">{shelf.description}</p>
            )}

            {isOwner && (
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => {
                  setEditingDescription(true);
                  setDescriptionDraft(shelf.description ?? "");
                }}
                disabled={descriptionBusy}
                aria-label={editingDescription ? "Cancel editing description" : "Edit shelf description"}
              >
                {editingDescription ? "Cancel" : "Edit description"}
              </button>
            )}

            <p className="shelf-hero-meta">
              <span className="shelf-hero-meta-item">
                <strong>{total}</strong> {total === 1 ? "book" : "books"}
              </span>
              <span className="shelf-hero-meta-sep" aria-hidden="true">·</span>
              <span className="shelf-hero-meta-item">Created {formatDate(shelf.created_at)}</span>
              {owner ? (
                <>
                  <span className="shelf-hero-meta-sep" aria-hidden="true">·</span>
                  <Link href={`/users/${owner.username}`} className="shelf-hero-owner">
                    {owner.avatar_url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={owner.avatar_url} alt="" className="shelf-hero-owner-avatar" />
                    ) : (
                      <span className="shelf-hero-owner-avatar shelf-hero-owner-avatar-fallback" aria-hidden="true">
                        {(owner.full_name || owner.username || "?").slice(0, 1).toUpperCase()}
                      </span>
                    )}
                    <span>@{owner.username}</span>
                  </Link>
                </>
              ) : null}
            </p>

            <div className="shelf-hero-actions">
              {isPublic ? <ShareMenu cardHref={shelfCardHref} ogUrl={shelfCardOgUrl} label="Share shelf" /> : null}
              {owner ? (
                <Link href={`/users/${owner.username}`} className="btn secondary btn-sm">
                  View profile
                </Link>
              ) : null}
              {isOwner && !isPublic ? (
                <span className="muted" style={{ fontSize: 13 }}>Make this shelf public to share it.</span>
              ) : null}
            </div>
          </div>
        </div>

        {isOwner ? (
          <div className="shelf-owner-panel">
            <div className="shelf-owner-panel-copy">
              <p className="shelf-owner-panel-title">Visibility</p>
              <p className="muted shelf-owner-panel-desc">
                {isPublic
                  ? "This shelf is public. Anyone with the link can see it."
                  : "This shelf is private. Only you can see it."}
              </p>
            </div>
            <div className="shelf-owner-panel-controls">
              <div className="shelf-visibility-toggle" role="group" aria-label="Shelf visibility">
                <button
                  type="button"
                  className={`shelf-visibility-option${!isPublic ? " is-active" : ""}`}
                  aria-pressed={!isPublic}
                  disabled={visibilityBusy}
                  onClick={() => setVisibility("private")}
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="11" width="18" height="10" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
                  Private
                </button>
                <button
                  type="button"
                  className={`shelf-visibility-option${isPublic ? " is-active" : ""}`}
                  aria-pressed={isPublic}
                  disabled={visibilityBusy}
                  onClick={() => setVisibility("public")}
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M2 12h20"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>
                  Public
                </button>
              </div>
              <span className={`shelf-visibility-status${visibilityError ? " is-error" : ""}`} aria-live="polite">
                {visibilityBusy ? "Saving…" : visibilityError}
              </span>
            </div>
          </div>
        ) : null}

        {isOwner ? (
          <div className="shelf-owner-panel">
            <div className="shelf-owner-panel-copy">
              <p className="shelf-owner-panel-title">Description</p>
              <p className="muted shelf-owner-panel-desc">
                Add a short description to help others understand this shelf.
              </p>
            </div>
            <div className="shelf-owner-panel-controls">
              {editingDescription ? (
                <>
                  <textarea
                    className="form-input"
                    value={descriptionDraft}
                    onChange={(e) => setDescriptionDraft(e.target.value)}
                    maxLength={500}
                    rows={3}
                    placeholder="Describe this shelf…"
                    disabled={descriptionBusy}
                    autoFocus
                  />
                  <div className="shelf-description-actions" style={{ display: "flex", gap: 8, marginTop: 8 }}>
                    <button
                      type="button"
                      className="btn btn-sm"
                      disabled={descriptionBusy}
                      onClick={() => setDescription(descriptionDraft)}
                    >
                      {descriptionBusy ? "Saving…" : "Save"}
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => setEditingDescription(false)}
                    >
                      Cancel
                    </button>
                  </div>
                  <span className={`shelf-visibility-status${descriptionError ? " is-error" : ""}`} aria-live="polite">
                    {descriptionBusy ? "Saving…" : descriptionError}
                  </span>
                </>
              ) : (
                <p className="shelf-description-current">
                  {shelf.description || "No description yet."}
                </p>
              )}
            </div>
          </div>
        ) : null}
      </header>

      <section className="panel shelf-books-panel">
        <div className="panel-head shelf-books-head">
          <div>
            <p className="eyebrow">Books in this shelf</p>
            <h2 className="panel-title shelf-books-title">
              {total} {total === 1 ? "book" : "books"}
            </h2>
          </div>
        </div>

        {books.length > 0 ? (
          <div className="book-grid shelf-book-grid">
            {books.map((book, index) => {
              const cover = bookCover(book);
              const label = book.title || book.isbn;
              return (
                <Link
                  key={`${book.id}-${book.isbn}`}
                  href={`/books/${encodeURIComponent(book.isbn)}`}
                  className="book-card shelf-book-card"
                  aria-label={label}
                >
                  <div className="shelf-book-cover-wrap">
                    {cover ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={cover} alt="" className="shelf-book-cover" loading="lazy" />
                    ) : (
                      <div className="cover-fallback shelf-book-cover-fallback">
                        <span className="cover-initial" aria-hidden="true">
                          {(book.title || "?").trim().slice(0, 1).toUpperCase() || "?"}
                        </span>
                        <span className="shelf-book-fallback-title">{label}</span>
                      </div>
                    )}
                    <span className="shelf-book-index" aria-hidden="true">{index + 1}</span>
                  </div>
                  <div className="book-info">
                    <h3 className="book-title">{label}</h3>
                    {book.author_name ? <p className="book-author">{book.author_name}</p> : null}
                    <div className="shelf-book-meta">
                      {book.year ? <span className="book-year">{book.year}</span> : <span className="book-year">Book</span>}
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        ) : (
          <div className="shelf-empty-books">
            <div className="shelf-empty-books-icon" aria-hidden="true">
              <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"/></svg>
            </div>
            <h3 className="shelf-empty-books-title">No books on this shelf yet</h3>
            <p className="muted" style={{ margin: 0, maxWidth: 420 }}>
              {isOwner
                ? "Save books to this shelf from any book page. Your picks will show up here."
                : "This shelf doesn't have any books yet."}
            </p>
            {isOwner ? (
              <Link href="/books" className="btn" style={{ marginTop: 18 }}>Browse books</Link>
            ) : null}
          </div>
        )}
      </section>
    </div>
  );
}
