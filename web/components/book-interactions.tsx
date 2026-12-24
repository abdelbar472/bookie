"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type MutableRefObject,
} from "react";
import Link from "next/link";
import { useAuth } from "@/app/auth-context";
import {
  displayName,
  formatDate,
  initials,
  readError,
  type Review,
  type ReviewList,
} from "@/lib/social";

type BookStats = {
  isbn: string;
  likes_count: number;
  ratings_count: number;
  avg_rating: number | null;
  liked_by_me: boolean;
  my_rating: number | null;
};

type Shelf = {
  id: number;
  user_id: number;
  name: string;
  visibility: string;
  created_at: string;
  updated_at: string;
};

type ShelfItem = {
  id: number;
  shelf_id: number;
  isbn: string;
  position: number;
  created_at: string;
};

type ShelfItemList = { items: ShelfItem[]; total: number };

type AuthFetch = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

function avatarStyle(avatarUrl?: string | null): CSSProperties | undefined {
  return avatarUrl
    ? {
        backgroundImage: `url(${avatarUrl})`,
        backgroundSize: "cover",
        backgroundPosition: "center",
        color: "transparent",
      }
    : undefined;
}

type ShareParams = {
  type?: string;
  title?: string;
  bookId?: string;
  author?: string;
  bookAuthor?: string;
  username?: string;
  usernameUrl?: string;
  bookUrl?: string;
  authorUrl?: string;
  avatarUrl?: string | null;
  quote?: string;
  date?: string;
  cover?: string;
  isbn?: string;
  replies?: string;
  likes?: string;
  reply?: string;
  rating?: string;
  liked?: string;
};

function shareCardHref(params: ShareParams): string {
  const search = new URLSearchParams();
  search.set("type", params.type || "comment");
  if (params.title) search.set("title", params.title);
  if (params.bookId) search.set("bookId", params.bookId);
  if (params.author) search.set("author", params.author);
  if (params.bookAuthor) search.set("bookAuthor", params.bookAuthor);
  if (params.username) search.set("username", params.username);
  if (params.usernameUrl) search.set("usernameUrl", params.usernameUrl);
  if (params.bookUrl) search.set("bookUrl", params.bookUrl);
  if (params.authorUrl) search.set("authorUrl", params.authorUrl);
  if (params.avatarUrl) search.set("avatarUrl", params.avatarUrl);
  if (params.quote) search.set("quote", params.quote);
  if (params.date) search.set("date", params.date);
  if (params.cover) search.set("cover", params.cover);
  if (params.isbn) search.set("isbn", params.isbn);
  if (params.replies) search.set("replies", params.replies);
  if (params.likes) search.set("likes", params.likes);
  if (params.reply) search.set("reply", params.reply);
  if (params.rating) search.set("rating", params.rating);
  if (params.liked) search.set("liked", params.liked);
  return `/share/reading-card?${search.toString()}`;
}

function CommentByline({
  comment,
  currentUserId,
  onDelete,
  bookTitle,
  bookId,
  bookIsbn,
  bookAuthor,
  bookCover,
  myRating,
  likedByMe,
}: {
  comment: Review;
  currentUserId: number | null;
  onDelete: (commentId: number) => void;
  bookTitle: string;
  bookId: string;
  bookIsbn: string;
  bookAuthor: string;
  bookCover: string;
  myRating: number | null;
  likedByMe: boolean;
}) {
  const author = comment.author;
  const name = displayName(author ?? { id: comment.user_id });
  const avatar = (
    <span className="comment-avatar" aria-hidden="true" style={avatarStyle(author?.avatar_url)}>
      {initials(author?.full_name || author?.username || name)}
    </span>
  );

  return (
    <li className="comment-item">
      <div className="comment-head">
        {author ? (
          <Link href={`/users/${author.username}`} className="comment-author">
            {avatar}
            <span>{name}</span>
          </Link>
        ) : (
          <span className="comment-author">
            {avatar}
            <span>{name}</span>
          </span>
        )}
        <span className="comment-meta">{formatDate(comment.created_at)}</span>
      </div>
      <p className="comment-content">{comment.content}</p>
      <div className="review-stats">
        <Link
          href={shareCardHref({
            type: "comment",
            title: bookTitle,
            bookId,
            author: name,
            bookAuthor,
            username: author?.username || `reader-${comment.user_id}`,
            usernameUrl: author ? `/users/${encodeURIComponent(author.username)}` : undefined,
            bookUrl: `/books/${encodeURIComponent(bookId)}`,
            authorUrl: bookAuthor ? `/authors/${encodeURIComponent(bookAuthor)}` : undefined,
            avatarUrl: author?.avatar_url,
            quote: comment.content,
            date: formatDate(comment.created_at),
            cover: bookCover,
            isbn: bookIsbn,
            replies: String(comment.replies_count ?? 0),
            likes: String(comment.likes_count ?? 0),
            rating: myRating != null ? String(myRating) : "",
            liked: likedByMe ? "1" : "",
          })}
          target="_blank"
          rel="noreferrer"
          className="btn btn-ghost btn-sm"
        >
          🔗 Share comment
        </Link>
        {currentUserId === comment.user_id ? (
          <button
            type="button"
            className="btn btn-ghost btn-sm comment-delete"
            onClick={() => onDelete(comment.id)}
          >
            Delete
          </button>
        ) : null}
      </div>
    </li>
  );
}

function ReviewComments({
  review,
  open,
  currentUserId,
  authFetch,
  onCountChange,
  bookTitle,
  bookId,
  bookIsbn,
  bookAuthor,
  bookCover,
  myRating,
  likedByMe,
}: {
  review: Review;
  open: boolean;
  currentUserId: number | null;
  authFetch: MutableRefObject<AuthFetch>;
  onCountChange: (reviewId: number, delta: number) => void;
  bookTitle: string;
  bookId: string;
  bookIsbn: string;
  bookAuthor: string;
  bookCover: string;
  myRating: number | null;
  likedByMe: boolean;
}) {
  const [comments, setComments] = useState<Review[]>([]);
  const [loading, setLoading] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [content, setContent] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadComments = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await authFetch.current(
        `/api/bff/core/social/reviews/${review.id}/replies?limit=50`,
      );
      if (!res.ok) throw new Error(await readError(res, "Could not load comments."));
      const data = (await res.json()) as ReviewList;
      setComments(data.items);
      setLoaded(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load comments.");
    } finally {
      setLoading(false);
    }
  }, [authFetch, review.id]);

  useEffect(() => {
    if (open && !loaded) void loadComments();
  }, [open, loaded, loadComments]);

  const submitComment = async (event: React.FormEvent) => {
    event.preventDefault();
    const text = content.trim();
    if (text.length < 2) {
      setError("Write at least 2 characters in your comment.");
      return;
    }

    setBusy(true);
    setError("");
    setNotice("");
    try {
      const res = await authFetch.current(
        `/api/bff/core/social/reviews/${review.id}/replies`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ content: text }),
        },
      );
      if (!res.ok) throw new Error(await readError(res, "Could not post your comment."));
      const comment = (await res.json()) as Review;
      setComments((current) => [...current, comment]);
      setContent("");
      setNotice("Comment posted.");
      onCountChange(review.id, 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not post your comment.");
    } finally {
      setBusy(false);
    }
  };

  const deleteComment = async (commentId: number) => {
    if (!window.confirm("Delete this comment?")) return;
    setError("");
    setNotice("");
    try {
      const res = await authFetch.current(`/api/bff/core/social/reviews/${commentId}`, {
        method: "DELETE",
      });
      if (!res.ok && res.status !== 404) {
        throw new Error(await readError(res, "Could not delete the comment."));
      }
      setComments((current) => current.filter((comment) => comment.id !== commentId));
      onCountChange(review.id, -1);
      setNotice("Comment deleted.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete the comment.");
    }
  };

  if (!open) return null;

  return (
    <div className="comment-thread">
      {loading ? <p className="muted comment-loading">Loading comments…</p> : null}
      {error ? (
        <div className="alert alert-error" role="alert">
          {error}
        </div>
      ) : null}
      {!loading && comments.length === 0 ? (
        <p className="muted comment-empty">No comments yet. Start the conversation.</p>
      ) : null}
      {comments.length ? (
        <ul className="comment-list">
          {comments.map((comment) => (
            <CommentByline
              key={comment.id}
              comment={comment}
              currentUserId={currentUserId}
              onDelete={deleteComment}
              bookTitle={bookTitle}
              bookId={bookId}
              bookIsbn={bookIsbn}
              bookAuthor={bookAuthor}
              bookCover={bookCover}
              myRating={myRating}
              likedByMe={likedByMe}
            />
          ))}
        </ul>
      ) : null}

      {currentUserId ? (
        <form className="comment-form" onSubmit={submitComment}>
          <textarea
            className="input comment-textarea"
            value={content}
            onChange={(event) => setContent(event.target.value)}
            maxLength={4000}
            rows={2}
            placeholder={`Reply to ${displayName(review.author ?? { id: review.user_id })}…`}
            aria-label="Write a comment"
            required
          />
          <div className="comment-form-foot">
            <span className="form-help">{content.trim().length}/4000</span>
            <button type="submit" className="btn btn-sm" disabled={busy}>
              {busy ? "Posting…" : "Post comment"}
            </button>
          </div>
        </form>
      ) : (
        <p className="muted comment-signin">
          <Link href="/login">Sign in</Link> to join the conversation.
        </p>
      )}
      {notice ? (
        <div className="alert alert-success" role="status">
          {notice}
        </div>
      ) : null}
    </div>
  );
}

function StarRating({
  value,
  onRate,
  disabled,
}: {
  value: number | null;
  onRate: (rating: number) => void;
  disabled?: boolean;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const shown = hover ?? value ?? 0;
  const stars = [1, 2, 3, 4, 5];

  return (
    <div className="star-rating">
      <div
        className="star-row star-row-5"
        onMouseLeave={() => setHover(null)}
        role="group"
        aria-label="Rate this book"
      >
        {stars.map((star) => {
          const full = shown >= star;
          const half = !full && shown >= star - 0.5;
          return (
            <span key={star} className="star-wrap">
              <span className={`star-icon${full ? " on" : half ? " half" : ""}`} aria-hidden="true">★</span>
              <button
                type="button"
                className="star-hit star-hit-left"
                onMouseEnter={() => setHover(star - 0.5)}
                onFocus={() => setHover(star - 0.5)}
                onBlur={() => setHover(null)}
                onClick={() => onRate(star - 0.5)}
                disabled={disabled}
                aria-label={`Rate ${star - 0.5} stars`}
                aria-pressed={value === star - 0.5}
              />
              <button
                type="button"
                className="star-hit star-hit-right"
                onMouseEnter={() => setHover(star)}
                onFocus={() => setHover(star)}
                onBlur={() => setHover(null)}
                onClick={() => onRate(star)}
                disabled={disabled}
                aria-label={`Rate ${star} star${star === 1 ? "" : "s"}`}
                aria-pressed={value === star}
              />
            </span>
          );
        })}
      </div>
      <span className="star-caption">
        {value ? `Your rating: ${value.toFixed(1)} / 5` : "Tap a star to rate"}
      </span>
    </div>
  );
}

export default function BookInteractions({
  bookRef,
  bookTitle,
  bookId,
  bookIsbn = "",
  bookAuthor = "",
  bookCover = "",
}: {
  bookRef: string;
  bookTitle: string;
  bookId: string;
  bookIsbn?: string;
  bookAuthor?: string;
  bookCover?: string;
}) {
  const { user, authenticatedFetch } = useAuth();
  const authFetch = useRef(authenticatedFetch);
  useEffect(() => {
    authFetch.current = authenticatedFetch;
  }, [authenticatedFetch]);

  const encodedRef = encodeURIComponent(bookRef);
  const signedIn = Boolean(user);

  const [stats, setStats] = useState<BookStats | null>(null);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [shelves, setShelves] = useState<Shelf[]>([]);
  const [membership, setMembership] = useState<Record<number, boolean>>({});
  const [selectedShelfId, setSelectedShelfId] = useState<number | null>(null);
  const [showNewShelf, setShowNewShelf] = useState(false);
  const [newShelfName, setNewShelfName] = useState("");
  const [newShelfVisibility, setNewShelfVisibility] = useState<"private" | "public">("private");

  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [actionError, setActionError] = useState("");
  const [likeBusy, setLikeBusy] = useState(false);
  const [ratingBusy, setRatingBusy] = useState(false);
  const [shelfBusy, setShelfBusy] = useState(false);

  const [reviewContent, setReviewContent] = useState("");
  const [reviewBusy, setReviewBusy] = useState(false);
  const [reviewError, setReviewError] = useState("");
  const [reviewNotice, setReviewNotice] = useState("");
  const [openComments, setOpenComments] = useState<Record<number, boolean>>({});

  const updateReplyCount = useCallback((reviewId: number, delta: number) => {
    setReviews((current) =>
      current.map((review) =>
        review.id === reviewId
          ? { ...review, replies_count: Math.max(0, review.replies_count + delta) }
          : review,
      ),
    );
  }, []);

  const refreshStats = useCallback(async () => {
    const res = await authFetch.current(`/api/bff/core/social/books/${encodedRef}/stats`);
    if (res.ok) setStats((await res.json()) as BookStats);
  }, [encodedRef]);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      setLoading(true);
      setLoadError("");
      try {
        const [statsRes, reviewsRes] = await Promise.all([
          authFetch.current(`/api/bff/core/social/books/${encodedRef}/stats`),
          authFetch.current(`/api/bff/core/social/books/${encodedRef}/reviews?limit=20`),
        ]);

        if (!statsRes.ok && statsRes.status !== 404) {
          throw new Error(await readError(statsRes, "Could not load book activity."));
        }

        const nextStats = statsRes.ok ? ((await statsRes.json()) as BookStats) : null;
        const nextReviews = reviewsRes.ok ? ((await reviewsRes.json()) as ReviewList).items : [];

        let nextShelves: Shelf[] = [];
        const nextMembership: Record<number, boolean> = {};
        if (signedIn) {
          const shelvesRes = await authFetch.current(`/api/bff/core/social/shelves/me?limit=100`);
          nextShelves = shelvesRes.ok ? ((await shelvesRes.json()) as Shelf[]) : [];
          await Promise.all(
            nextShelves.map(async (shelf) => {
              const itemsRes = await authFetch.current(
                `/api/bff/core/social/shelves/${shelf.id}/items?limit=100`,
              );
              if (!itemsRes.ok) return;
              const data = (await itemsRes.json()) as ShelfItemList;
              nextMembership[shelf.id] = data.items.some((item) => item.isbn === bookRef);
            }),
          );
        }

        if (cancelled) return;
        setStats(nextStats);
        setReviews(nextReviews);
        setShelves(nextShelves);
        setMembership(nextMembership);
        setSelectedShelfId((current) => current ?? nextShelves[0]?.id ?? null);
        setShowNewShelf(signedIn && nextShelves.length === 0);
      } catch (err) {
        if (!cancelled) {
          setLoadError(err instanceof Error ? err.message : "Could not load book activity.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [signedIn, user?.id, bookRef, encodedRef]);

  const toggleLike = async () => {
    if (!stats) return;
    setLikeBusy(true);
    setActionError("");
    try {
      const res = stats.liked_by_me
        ? await authFetch.current(`/api/bff/core/social/likes/${encodedRef}`, { method: "DELETE" })
        : await authFetch.current(`/api/bff/core/social/likes/${encodedRef}`, { method: "POST" });

      if (!res.ok && res.status !== 404) {
        throw new Error(await readError(res, "Could not update like."));
      }
      await refreshStats();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Could not update like.");
    } finally {
      setLikeBusy(false);
    }
  };

  const rateBook = async (rating: number) => {
    setRatingBusy(true);
    setActionError("");
    try {
      const res = await authFetch.current(`/api/bff/core/social/ratings/${encodedRef}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rating }),
      });
      if (!res.ok) throw new Error(await readError(res, "Could not save rating."));
      const row = (await res.json()) as { rating: number };
      setStats((current) => (current ? { ...current, my_rating: row.rating } : current));
      await refreshStats();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Could not save rating.");
    } finally {
      setRatingBusy(false);
    }
  };

  const addToShelf = async (shelfId: number) => {
    setShelfBusy(true);
    setActionError("");
    try {
      const res = await authFetch.current(`/api/bff/core/social/shelves/${shelfId}/items`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isbn: bookRef, position: 1 }),
      });
      if (!res.ok) throw new Error(await readError(res, "Could not add this book to the shelf."));
      setMembership((current) => ({ ...current, [shelfId]: true }));
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Could not add this book to the shelf.");
    } finally {
      setShelfBusy(false);
    }
  };

  const removeFromShelf = async (shelfId: number) => {
    setShelfBusy(true);
    setActionError("");
    try {
      const res = await authFetch.current(
        `/api/bff/core/social/shelves/${shelfId}/items/${encodedRef}`,
        { method: "DELETE" },
      );
      if (!res.ok && res.status !== 404) {
        throw new Error(await readError(res, "Could not remove this book from the shelf."));
      }
      setMembership((current) => ({ ...current, [shelfId]: false }));
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "Could not remove this book from the shelf.",
      );
    } finally {
      setShelfBusy(false);
    }
  };

  const createShelf = async (event: React.FormEvent) => {
    event.preventDefault();
    const name = newShelfName.trim();
    if (name.length < 2) {
      setActionError("Shelf name must be at least 2 characters.");
      return;
    }

    setShelfBusy(true);
    setActionError("");
    try {
      const res = await authFetch.current("/api/bff/core/social/shelves", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, visibility: newShelfVisibility }),
      });
      if (!res.ok) {
        throw new Error(
          await readError(
            res,
            res.status === 409 ? "You already have a shelf with that name." : "Could not create shelf.",
          ),
        );
      }
      const shelf = (await res.json()) as Shelf;
      setShelves((current) => [shelf, ...current]);
      setSelectedShelfId(shelf.id);
      setNewShelfName("");
      setShowNewShelf(false);
      await addToShelf(shelf.id);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Could not create shelf.");
    } finally {
      setShelfBusy(false);
    }
  };

  const submitReview = async (event: React.FormEvent) => {
    event.preventDefault();
    const content = reviewContent.trim();

    if (content.length < 10) {
      setReviewError("Write at least 10 characters in your review.");
      return;
    }

    setReviewBusy(true);
    setReviewError("");
    setReviewNotice("");
    try {
      const res = await authFetch.current("/api/bff/core/social/reviews", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isbn: bookRef, title: "", content }),
      });
      if (!res.ok) throw new Error(await readError(res, "Could not publish your review."));
      const review = (await res.json()) as Review;
      setReviews((current) => [review, ...current.filter((item) => item.id !== review.id)]);
      setReviewContent("");
      setReviewNotice("Your review is live.");
    } catch (err) {
      setReviewError(err instanceof Error ? err.message : "Could not publish your review.");
    } finally {
      setReviewBusy(false);
    }
  };

  const deleteReview = async (reviewId: number) => {
    if (!window.confirm("Delete this review?")) return;
    setReviewError("");
    setReviewNotice("");
    try {
      const res = await authFetch.current(`/api/bff/core/social/reviews/${reviewId}`, {
        method: "DELETE",
      });
      if (!res.ok && res.status !== 404) {
        throw new Error(await readError(res, "Could not delete the review."));
      }
      setReviews((current) => current.filter((item) => item.id !== reviewId));
      setReviewNotice("Review deleted.");
    } catch (err) {
      setReviewError(err instanceof Error ? err.message : "Could not delete the review.");
    }
  };

  const shelvesOn = shelves.filter((shelf) => membership[shelf.id]);
  const selectedOnShelf = selectedShelfId ? membership[selectedShelfId] : false;

  return (
    <>
      <section
        id="book-interactions"
        className="panel"
        aria-label="Rate, like and save this book"
      >
        <h2 className="panel-title">Rate, like &amp; save</h2>

        {!signedIn ? (
          <div className="auth-prompt">
            <p className="muted">
              Sign in to rate <strong>{bookTitle}</strong>, like it, and add it to a shelf.
            </p>
            <div className="interaction-actions">
              <Link href="/login" className="btn btn-sm">
                Sign in
              </Link>
              <Link href="/register" className="btn secondary btn-sm">
                Create account
              </Link>
            </div>
          </div>
        ) : loading ? (
          <p className="muted">Loading your activity…</p>
        ) : (
          <>
            {loadError ? (
              <div className="alert alert-error" role="alert">
                {loadError}
              </div>
            ) : null}

            <div className="social-stats">
              <span className="pill">♥ {stats?.likes_count ?? 0} likes</span>
              <span className="pill">
                ★ {stats?.avg_rating ? stats.avg_rating.toFixed(1) : "—"} ·{" "}
                {stats?.ratings_count ?? 0} {stats?.ratings_count === 1 ? "rating" : "ratings"}
              </span>
              {shelvesOn.length ? (
                <span className="pill">
                  On {shelvesOn.length} {shelvesOn.length === 1 ? "shelf" : "shelves"}
                </span>
              ) : null}
            </div>

            {actionError ? (
              <div className="alert alert-error" role="alert" style={{ marginTop: 14 }}>
                {actionError}
              </div>
            ) : null}

            <div className="interaction-grid">
              <div className="interaction-block">
                <span className="interaction-label">Your rating</span>
                <StarRating value={stats?.my_rating ?? null} onRate={rateBook} disabled={ratingBusy} />
              </div>

              <div className="interaction-block">
                <span className="interaction-label">Like</span>
                <button
                  type="button"
                  className={`btn btn-sm${stats?.liked_by_me ? "" : " secondary"}`}
                  onClick={toggleLike}
                  disabled={likeBusy || !stats}
                  aria-pressed={stats?.liked_by_me ?? false}
                >
                  {stats?.liked_by_me ? "♥ Liked" : "♡ Like this book"}
                </button>
              </div>
            </div>

            <div className="interaction-block shelf-block">
              <span className="interaction-label">Shelves</span>

              <div className="shelf-grid">
                {shelves.map((shelf) => {
                  const onShelf = membership[shelf.id] ?? false;
                  return (
                    <div
                      key={shelf.id}
                      className={`shelf-card ${onShelf ? "on" : ""}`}
                    >
                      <div className="shelf-info">
                        <h4 className="shelf-name">{shelf.name}</h4>
                        <span className={`shelf-pill ${shelf.visibility === "public" ? "shelf-pill-public" : "shelf-pill-private"}`}>
                          {shelf.visibility === "public" ? "Public" : "Private"}
                        </span>
                      </div>
                      <button
                        type="button"
                        className={`btn btn-sm ${onShelf ? "secondary" : ""}`}
                        onClick={() => (onShelf ? removeFromShelf(shelf.id) : addToShelf(shelf.id))}
                        disabled={shelfBusy}
                        aria-pressed={onShelf}
                      >
                        {shelfBusy ? "Saving…" : onShelf ? "Added" : "Add"}
                      </button>
                    </div>
                  );
                })}
              </div>

              <div className="shelf-create-head">
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => setShowNewShelf((current) => !current)}
                  aria-expanded={showNewShelf}
                >
                  {showNewShelf ? "Cancel new shelf" : "+ New shelf"}
                </button>
              </div>

              {showNewShelf ? (
                <form className="shelf-create" onSubmit={createShelf}>
                  <input
                    className="input"
                    value={newShelfName}
                    onChange={(event) => setNewShelfName(event.target.value)}
                    maxLength={120}
                    placeholder="Shelf name, e.g. Want to read"
                    aria-label="New shelf name"
                    required
                  />
                  <select
                    className="input"
                    value={newShelfVisibility}
                    onChange={(event) =>
                      setNewShelfVisibility(event.target.value === "public" ? "public" : "private")}
                    aria-label="Shelf visibility"
                  >
                    <option value="private">Private</option>
                    <option value="public">Public</option>
                  </select>
                  <button type="submit" className="btn btn-sm" disabled={shelfBusy}>
                    {shelfBusy ? "Creating…" : "Create & add"}
                  </button>
                </form>
              ) : null}
            </div>
          </>
        )}
      </section>

      <section className="panel" aria-label="Reader reviews">
        <div className="reviews-head">
          <h2 className="panel-title" style={{ marginBottom: 0 }}>
            Reader reviews
          </h2>
          {reviews.length ? (
            <span className="muted">
              {reviews.length} {reviews.length === 1 ? "review" : "reviews"}
            </span>
          ) : null}
        </div>

        {signedIn ? (
          <form className="review-form" onSubmit={submitReview}>
            <label className="field">
              <span>Your review</span>
              <textarea
                className="input review-textarea"
                value={reviewContent}
                onChange={(event) => setReviewContent(event.target.value)}
                maxLength={4000}
                rows={4}
                placeholder="Share the moments, ideas, or characters that stayed with you."
                required
              />
            </label>
            <div className="review-form-foot">
              <span className="form-help">Write at least 10 characters in your review.</span>
              <button type="submit" className="btn btn-sm" disabled={reviewBusy}>
                {reviewBusy ? "Publishing…" : "Publish review"}
              </button>
            </div>
            {reviewError ? (
              <div className="alert alert-error" role="alert">
                {reviewError}
              </div>
            ) : null}
            {reviewNotice ? (
              <div className="alert alert-success" role="status">
                {reviewNotice}
              </div>
            ) : null}
          </form>
        ) : (
          <p className="muted">
            <Link href="/login">Sign in</Link> to write a review.
          </p>
        )}

        {loading ? <p className="muted">Loading reviews…</p> : null}
        {!loading && reviews.length === 0 ? (
          <p className="muted">No reviews yet. Be the first to share your thoughts.</p>
        ) : null}

        {reviews.length ? (
          <ul className="review-list">
            {reviews.map((review) => (
              <li key={review.id} className="review-item">
                <div className="review-head">
                  <div className="review-byline">
                    <h3 className="review-title">{review.title}</h3>
                    {review.author ? (
                      <Link href={`/users/${review.author.username}`} className="review-author">
                        <span
                          className="byline-avatar"
                          aria-hidden="true"
                          style={avatarStyle(review.author.avatar_url)}
                        >
                          {initials(review.author.full_name || review.author.username)}
                        </span>
                        <span>{displayName(review.author)}</span>
                      </Link>
                    ) : (
                      <span className="review-author">
                        <span className="byline-avatar" aria-hidden="true">?</span>
                        <span>Reader #{review.user_id}</span>
                      </span>
                    )}
                  </div>
                  <span className="review-meta">{formatDate(review.created_at)}</span>
                </div>
                <p className="review-content">{review.content}</p>
                <div className="review-stats">
                  <span className="pill">♥ {review.likes_count}</span>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm comment-toggle"
                    onClick={() =>
                      setOpenComments((current) => ({
                        ...current,
                        [review.id]: !current[review.id],
                      }))
                    }
                    aria-expanded={Boolean(openComments[review.id])}
                  >
                    💬 {review.replies_count}{" "}
                    {review.replies_count === 1 ? "comment" : "comments"}
                  </button>
                  <Link
                    href={shareCardHref({
                      type: "comment",
                      title: bookTitle,
                      bookId,
                      author: displayName(review.author ?? { id: review.user_id }),
                      bookAuthor,
                      username: review.author?.username || `reader-${review.user_id}`,
                      usernameUrl: review.author
                        ? `/users/${encodeURIComponent(review.author.username)}`
                        : undefined,
                      bookUrl: `/books/${encodeURIComponent(bookId)}`,
                      authorUrl: bookAuthor
                        ? `/authors/${encodeURIComponent(bookAuthor)}`
                        : undefined,
                      avatarUrl: review.author?.avatar_url,
                      quote: review.content,
                      date: formatDate(review.created_at),
                      cover: bookCover,
                      isbn: bookIsbn,
                      replies: String(review.replies_count ?? 0),
                      likes: String(review.likes_count ?? 0),
                      rating: stats?.my_rating != null ? String(stats.my_rating) : "",
                      liked: stats?.liked_by_me ? "1" : "",
                    })}
                    target="_blank"
                    rel="noreferrer"
                    className="btn btn-ghost btn-sm"
                  >
                    🔗 Share review
                  </Link>
                  {user?.id === review.user_id ? (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm review-delete"
                      onClick={() => deleteReview(review.id)}
                    >
                      Delete
                    </button>
                  ) : null}
                </div>
                <ReviewComments
                  review={review}
                  open={Boolean(openComments[review.id])}
                  currentUserId={user?.id ?? null}
                  authFetch={authFetch}
                  onCountChange={updateReplyCount}
                  bookTitle={bookTitle}
                  bookId={bookId}
                  bookIsbn={bookIsbn}
                  bookAuthor={bookAuthor}
                  bookCover={bookCover}
                  myRating={stats?.my_rating ?? null}
                  likedByMe={Boolean(stats?.liked_by_me)}
                />
              </li>
            ))}
          </ul>
        ) : null}
      </section>
    </>
  );
}
