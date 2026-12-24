"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/app/auth-context";
import {
  type Shelf,
  type ShelfBookItem,
  getShelfBooks,
} from "@/lib/social";

type CardState = {
  type: string;
  title: string;
  bookId: string;
  author: string;
  bookAuthor: string;
  username: string;
  usernameUrl: string;
  bookUrl: string;
  authorUrl: string;
  avatarUrl: string | null;
  rating: string;
  shelf: string;
  count: string;
  cover: string;
  coverUrls: string;
  isbn: string;
  quote: string;
  date: string;
  replies: string;
  likes: string;
  reply: string;
  liked: string;
};

type CardType = {
  id: string;
  label: string;
  icon: string;
  description: string;
};

const CARD_TYPES: CardType[] = [
  {
    id: "book-finish",
    label: "Book finished",
    icon: "✅",
    description: "Share that you finished reading a book.",
  },
  {
    id: "comment",
    label: "Comment / reply",
    icon: "💬",
    description: "Share a review quote or comment on a book.",
  },
  {
    id: "shelf",
    label: "Shelf",
    icon: "📚",
    description: "Share a shelf and the books inside it.",
  },
  {
    id: "goal",
    label: "Reading goal",
    icon: "🎯",
    description: "Share a reading goal milestone.",
  },
];

function coverFromIsbn(isbn: string | null | undefined): string {
  if (!isbn) return "";
  return `https://covers.openlibrary.org/b/isbn/${encodeURIComponent(isbn)}-M.jpg?default=false`;
}

export default function ShareCardClient({
  initial,
}: {
  initial: Partial<CardState>;
}) {
  const { user, authenticatedFetch, isReady } = useAuth();
  const authFetchRef = useRef(authenticatedFetch);
  useEffect(() => {
    authFetchRef.current = authenticatedFetch;
  }, [authenticatedFetch]);

  const [card, setCard] = useState<CardState>({
    type: initial.type || (initial.quote ? "comment" : "book-finish"),
    title: initial.title || "",
    bookId: initial.bookId || "",
    author: initial.author || "",
    bookAuthor: initial.bookAuthor || "",
    username: initial.username || user?.username || "",
    usernameUrl: initial.usernameUrl || "",
    bookUrl: initial.bookUrl || "",
    authorUrl: initial.authorUrl || "",
    avatarUrl: initial.avatarUrl || user?.avatar_url || null,
    rating: initial.rating || "",
    shelf: initial.shelf || "",
    count: initial.count || "",
    cover: initial.cover || "",
    coverUrls: "",
    isbn: initial.isbn || "",
    quote: initial.quote || "",
    date: initial.date || "",
    replies: initial.replies || "",
    likes: initial.likes || "",
    reply: initial.reply || "",
    liked: initial.liked || "",
  });
  const [origin, setOrigin] = useState(
    process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "") || "",
  );
  const [copied, setCopied] = useState<"image" | "page" | null>(null);
  const [shareStatus, setShareStatus] = useState("");

  const [shelves, setShelves] = useState<Shelf[]>([]);
  const [selectedShelf, setSelectedShelf] = useState<Shelf | null>(null);
  const [shelfBooks, setShelfBooks] = useState<ShelfBookItem[]>([]);
  const [selectedBookIds, setSelectedBookIds] = useState<Set<number>>(new Set());
  const [shelfLoading, setShelfLoading] = useState(false);
  const [shelfError, setShelfError] = useState("");

  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);

  useEffect(() => {
    if (card.type !== "shelf" || !isReady || !user) return;
    let cancelled = false;
    (async () => {
      setShelfLoading(true);
      setShelfError("");
      try {
        const res = await authFetchRef.current(
          `/api/bff/core/social/shelves/me?limit=50`,
        );
        if (!res.ok) throw new Error("Could not load shelves.");
        const data = (await res.json()) as Shelf[];
        if (cancelled) return;
        setShelves(data);
        if (data.length > 0) {
          setSelectedShelf((prev) => prev ?? data[0]);
        }
      } catch (err) {
        if (cancelled) return;
        setShelfError(
          err instanceof Error ? err.message : "Could not load shelves.",
        );
      } finally {
        if (!cancelled) setShelfLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [card.type, isReady, user]);

  useEffect(() => {
    if (!selectedShelf || !isReady) return;
    let cancelled = false;
    (async () => {
      try {
        const data = await getShelfBooks(
          authFetchRef.current,
          selectedShelf.id,
          0,
          20,
        );
        if (cancelled) return;
        setShelfBooks(data.items);
        const defaultIds = new Set(data.items.slice(0, 6).map((b) => b.id));
        setSelectedBookIds(defaultIds);
        const covers = data.items
          .slice(0, 6)
          .map((b) => coverFromIsbn(b.isbn))
          .filter(Boolean)
          .join(",");
        setCard((prev) => ({
          ...prev,
          shelf: selectedShelf.name,
          count: String(data.total || data.items.length),
          coverUrls: covers,
        }));
      } catch {
        // ignore
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [selectedShelf, isReady]);

  const rebuildCoverUrls = useCallback(
    (ids: Set<number>, books: ShelfBookItem[]) => {
      return books
        .filter((b) => ids.has(b.id) && b.isbn)
        .map((b) => coverFromIsbn(b.isbn))
        .filter(Boolean)
        .join(",");
    },
    [],
  );

  const toggleBook = useCallback(
    (id: number) => {
      setSelectedBookIds((prev) => {
        const next = new Set(prev);
        if (next.has(id)) next.delete(id);
        else if (next.size < 6) next.add(id);
        const covers = rebuildCoverUrls(next, shelfBooks);
        setCard((c) => ({
          ...c,
          coverUrls: covers,
          count: String(next.size || c.count),
        }));
        return next;
      });
    },
    [rebuildCoverUrls, shelfBooks],
  );

  const buildParams = useCallback(() => {
    const params = new URLSearchParams();
    params.set("type", card.type);
    if (card.title) params.set("title", card.title);
    if (card.bookId) params.set("bookId", card.bookId);
    if (card.author) params.set("author", card.author);
    if (card.bookAuthor) params.set("bookAuthor", card.bookAuthor);
    if (card.username) params.set("username", card.username);
    if (card.usernameUrl) params.set("usernameUrl", card.usernameUrl);
    if (card.bookUrl) params.set("bookUrl", card.bookUrl);
    if (card.authorUrl) params.set("authorUrl", card.authorUrl);
    if (card.avatarUrl) params.set("avatarUrl", card.avatarUrl);
    if (card.rating) params.set("rating", card.rating);
    if (card.shelf) params.set("shelf", card.shelf);
    if (card.count) params.set("count", card.count);
    if (card.cover) params.set("cover", card.cover);
    if (card.coverUrls) params.set("coverUrls", card.coverUrls);
    if (card.isbn) params.set("isbn", card.isbn);
    if (card.replies) params.set("replies", card.replies);
    if (card.likes) params.set("likes", card.likes);
    if (card.quote) params.set("quote", card.quote);
    if (card.date) params.set("date", card.date);
    if (card.reply) params.set("reply", card.reply);
    if (card.liked) params.set("liked", card.liked);
    return params;
  }, [card]);

  const ogPath = `/api/og/reading-card?${buildParams().toString()}`;
  const pagePath = `/share/reading-card?${buildParams().toString()}`;
  const ogUrl = `${origin}${ogPath}`;
  const pageUrl = `${origin}${pagePath}`;
  const canShare = Boolean(card.title || card.shelf || card.quote);
  const downloadName = `${card.type}-${(card.title || card.shelf || "card").replace(/\s+/g, "-")}.svg`;
  const isComment =
    card.type === "comment" || card.type === "quote" || card.type === "reply";
  const isBookFinish = card.type === "book-finish";
  const isShelf = card.type === "shelf";
  const isGoal = card.type === "goal";
  const shareText = isComment
    ? card.quote
      ? `"${card.quote.slice(0, 140)}" — on ${card.title || "Bookie"}`
      : `A comment on ${card.title || "Bookie"}`
    : isShelf
      ? `My shelf "${card.shelf}" — ${card.count || "0"} books on Bookie`
      : `Just finished "${card.title}" by ${card.author}!`;

  const setType = useCallback((type: string) => {
    setCard((prev) => ({ ...prev, type }));
  }, []);

  const downloadCard = useCallback(() => {
    const link = document.createElement("a");
    link.href = ogPath;
    link.download = downloadName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }, [ogPath, downloadName]);

  const shareImage = useCallback(async () => {
    setShareStatus("");
    try {
      const res = await fetch(ogPath);
      if (!res.ok) throw new Error("Could not build the card image.");
      const blob = await res.blob();
      const file = new File([blob], downloadName, { type: "image/svg+xml" });
      const payload = {
        files: [file],
        title: card.title || "Bookie reading card",
        text: shareText,
      };
      if (
        navigator.share &&
        (!navigator.canShare || navigator.canShare(payload))
      ) {
        await navigator.share(payload);
        return;
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
    }
    try {
      await navigator.clipboard.writeText(ogUrl);
      setCopied("image");
      setShareStatus("Image link copied — paste it anywhere to share the card.");
    } catch {
      downloadCard();
      setShareStatus("Card image downloaded — attach it to any post or chat.");
    }
  }, [ogPath, downloadName, card.title, shareText, ogUrl, downloadCard]);

  const copyLink = useCallback(async (value: string, kind: "image" | "page") => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(kind);
      window.setTimeout(() => setCopied(null), 2000);
    } catch {
      setShareStatus("Could not copy the link.");
    }
  }, []);

  const field = (
    id: keyof CardState,
    label: string,
    placeholder?: string,
    type: "text" | "textarea" | "number" = "text",
  ) => {
    if (type === "textarea") {
      return (
        <div className="form-field" key={id}>
          <label className="form-label">{label}</label>
          <textarea
            className="form-input"
            value={card[id] ?? ""}
            placeholder={placeholder}
            rows={3}
            onChange={(e) =>
              setCard((prev) => ({ ...prev, [id]: e.target.value }))
            }
          />
        </div>
      );
    }
    return (
      <div className="form-field" key={id}>
        <label className="form-label">{label}</label>
        <input
          type={type}
          className="form-input"
          value={card[id] ?? ""}
          placeholder={placeholder}
          onChange={(e) =>
            setCard((prev) => ({ ...prev, [id]: e.target.value }))
          }
        />
      </div>
    );
  };

  return (
    <div className="share-card-page">
      <nav className="breadcrumb" aria-label="Breadcrumb">
        <Link href="/">Home</Link>
        <span className="sep">/</span>
        <span>Shareable Reading Card</span>
      </nav>

      <div className="page-head">
        <h1>Shareable Reading Card</h1>
        <p className="muted">
          Design a card image with your book cover, rating, and note — share it
          on Instagram, TikTok, X, or Reddit.
        </p>
      </div>

      <div className="share-layout">
        <div className="preview-column">
          <div className="panel share-card-preview">
            <div className="share-card-head">
              <h2>Preview</h2>
              <div className="share-card-actions">
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={shareImage}
                  disabled={!canShare}
                >
                  📤 Share card image
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-ghost"
                  onClick={downloadCard}
                  disabled={!canShare}
                >
                  📥 Download image
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-ghost"
                  onClick={() => copyLink(ogUrl, "image")}
                  disabled={!canShare}
                >
                  {copied === "image" ? "✓ Image link copied" : "🔗 Copy image link"}
                </button>
              </div>
            </div>
            <a
              href={ogPath}
              download={downloadName}
              className="share-card-image-link"
              title="Click to download the card image"
            >
              <img
                src={ogPath}
                alt="Reading card"
                style={{ maxWidth: "100%", height: "auto", borderRadius: 12 }}
              />
            </a>
            {shareStatus ? (
              <p className="form-help" role="status">
                {shareStatus}
              </p>
            ) : null}
          </div>

          {canShare && (
            <div className="panel">
              <div className="share-card-head">
                <h2>Share the card</h2>
                <button
                  type="button"
                  className="btn btn-sm btn-ghost"
                  onClick={() => copyLink(pageUrl, "page")}
                >
                  {copied === "page" ? "✓ Page link copied" : "🔗 Copy page link"}
                </button>
              </div>
              <div className="share-buttons">
                <a
                  href={`https://twitter.com/intent/tweet?text=${encodeURIComponent(shareText)}&url=${encodeURIComponent(ogUrl)}`}
                  target="_blank"
                  rel="noreferrer"
                  className="btn btn-ghost"
                >
                  Share on X
                </a>
                <a
                  href={`https://www.instagram.com?url=${encodeURIComponent(ogUrl)}`}
                  target="_blank"
                  rel="noreferrer"
                  className="btn btn-ghost"
                >
                  Share on Instagram
                </a>
                <a
                  href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(ogUrl)}`}
                  target="_blank"
                  rel="noreferrer"
                  className="btn btn-ghost"
                >
                  Share on Facebook
                </a>
                <a
                  href={`https://www.reddit.com/submit?url=${encodeURIComponent(ogUrl)}&title=${encodeURIComponent(shareText)}`}
                  target="_blank"
                  rel="noreferrer"
                  className="btn btn-ghost"
                >
                  Share on Reddit
                </a>
              </div>
            </div>
          )}
        </div>

        <div className="options-column">
          {!canShare && (
            <div className="panel empty-state">
              <span className="empty-icon" aria-hidden="true">
                📖
              </span>
              <h2>No card configured yet</h2>
              <p>
                Choose a card type below and fill in the details to generate a
                shareable card.
              </p>
            </div>
          )}

          <div className="panel">
            <h2>Card type</h2>
            <div className="card-type-grid">
              {CARD_TYPES.map((t) => {
                const active = card.type === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    className={`card-type-btn${active ? " active" : ""}`}
                    onClick={() => setType(t.id)}
                    title={t.description}
                  >
                    <span className="card-type-icon">{t.icon}</span>
                    <div className="card-type-info">
                      <span className="card-type-label">{t.label}</span>
                      <span className="card-type-desc">{t.description}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {isComment && (
            <div className="panel">
              <h2>Comment / reply</h2>
              <p className="form-hint" style={{ marginTop: 0 }}>
                Quote + book details become the share image. Keep the quote short
                (1–3 lines) for a clean card.
              </p>
              {field(
                "quote",
                "Quote / review text",
                "A thematic reference by Paul Parsons…",
                "textarea",
              )}
              <div className="form-row-2">
                {field("title", "Book title", "Science in 100 Key Breakthroughs")}
                {field("bookAuthor", "Book author", "Paul Parsons")}
              </div>
              <div className="form-row-2">
                {field("author", "Your display name", "Bob Booklover")}
                {field("username", "Username", "bob_booklover")}
              </div>
              <div className="form-row-2">
                {field("date", "Date", "Dec 24, 2026")}
                <div className="form-field">
                  <label className="form-label">Rating</label>
                  <div className="star-picker" role="group" aria-label="Rating">
                    {[1, 2, 3, 4, 5].map((n) => (
                      <button
                        key={n}
                        type="button"
                        className={`star-btn${Number(card.rating) >= n ? " on" : ""}`}
                        onClick={() =>
                          setCard((p) => ({ ...p, rating: String(n) }))
                        }
                        aria-label={`${n} star${n > 1 ? "s" : ""}`}
                      >
                        ★
                      </button>
                    ))}
                    {card.rating ? (
                      <button
                        type="button"
                        className="btn btn-sm btn-ghost"
                        onClick={() => setCard((p) => ({ ...p, rating: "" }))}
                      >
                        Clear
                      </button>
                    ) : null}
                  </div>
                </div>
              </div>
              <div className="form-row-2">
                <div className="form-field">
                  <label className="form-label">Replies</label>
                  <input
                    className="form-input"
                    type="number"
                    min={0}
                    value={card.replies}
                    onChange={(e) =>
                      setCard((prev) => ({ ...prev, replies: e.target.value }))
                    }
                  />
                </div>
                <div className="form-field">
                  <label className="form-label">Likes</label>
                  <input
                    className="form-input"
                    type="number"
                    min={0}
                    value={card.likes}
                    onChange={(e) =>
                      setCard((prev) => ({ ...prev, likes: e.target.value }))
                    }
                  />
                </div>
              </div>
              <p className="form-hint">
                Tip: clean up the author name and remove long subtitles from the
                title for a cleaner card.
              </p>
            </div>
          )}

          {isShelf && (
            <div className="panel">
              <h2>Shelf</h2>
              {shelfLoading ? (
                <div className="shelf-loading">Loading your shelves…</div>
              ) : shelfError ? (
                <div className="shelf-error">{shelfError}</div>
              ) : shelves.length === 0 ? (
                <div className="shelf-empty">
                  <p>You don&apos;t have any shelves yet.</p>
                  <p className="form-hint">
                    Create a shelf from a book page or your profile, then come
                    back here to share it.
                  </p>
                </div>
              ) : (
                <>
                  <div className="form-field">
                    <label className="form-label">Choose a shelf</label>
                    <div className="shelf-picker">
                      {shelves.map((s) => {
                        const active = selectedShelf?.id === s.id;
                        return (
                          <button
                            key={s.id}
                            type="button"
                            className={`shelf-picker-item${active ? " active" : ""}`}
                            onClick={() => setSelectedShelf(s)}
                          >
                            <div className="shelf-picker-name">{s.name}</div>
                            <div className="shelf-picker-meta">
                              {s.visibility} ·{" "}
                              {new Date(s.created_at).toLocaleDateString()}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  {selectedShelf && (
                    <div className="shelf-books-preview">
                      <h3>
                        Books in “{selectedShelf.name}”
                        <span
                          className="form-hint"
                          style={{ display: "block", fontWeight: 400 }}
                        >
                          Select up to 6 books to show on the card (
                          {selectedBookIds.size}/6)
                        </span>
                      </h3>
                      <div className="shelf-book-grid">
                        {shelfBooks.length === 0 ? (
                          <p className="form-hint">No books in this shelf yet.</p>
                        ) : (
                          shelfBooks.map((b) => {
                            const selected = selectedBookIds.has(b.id);
                            return (
                              <button
                                key={b.id}
                                type="button"
                                className={`shelf-book-item selectable${selected ? " selected" : ""}`}
                                onClick={() => toggleBook(b.id)}
                              >
                                <div className="shelf-book-cover-empty">
                                  {selected ? "✓" : "📖"}
                                </div>
                                <div className="shelf-book-info">
                                  <div className="shelf-book-title">
                                    {b.title || "Unknown title"}
                                  </div>
                                  <div className="shelf-book-author">
                                    {b.author_name || "Unknown author"}
                                  </div>
                                </div>
                              </button>
                            );
                          })
                        )}
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {isBookFinish && (
            <div className="panel">
              <h2>Book finished</h2>
              {field("title", "Book title", "Science in 100 Key Breakthroughs")}
              {field("author", "Book author", "Paul Parsons")}
              <div className="form-field">
                <label className="form-label">Rating</label>
                <div className="star-picker" role="group" aria-label="Rating">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <button
                      key={n}
                      type="button"
                      className={`star-btn${Number(card.rating) >= n ? " on" : ""}`}
                      onClick={() =>
                        setCard((p) => ({ ...p, rating: String(n) }))
                      }
                      aria-label={`${n} star${n > 1 ? "s" : ""}`}
                    >
                      ★
                    </button>
                  ))}
                  {card.rating ? (
                    <button
                      type="button"
                      className="btn btn-sm btn-ghost"
                      onClick={() => setCard((p) => ({ ...p, rating: "" }))}
                    >
                      Clear
                    </button>
                  ) : null}
                </div>
              </div>
              {field("username", "Your username", "bob_booklover")}
              {field("date", "Date", "Dec 24, 2026")}
            </div>
          )}

          {isGoal && (
            <div className="panel">
              <h2>Reading goal</h2>
              {field("count", "Number of books", "12", "number")}
              {field("username", "Your username", "bob_booklover")}
            </div>
          )}
        </div>
      </div>

      {!canShare ? null : (
        <div className="panel share-meta">
          <h3>Card link</h3>
          <div className="link-copy">
            <input className="form-input" readOnly value={pageUrl} />
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => copyLink(pageUrl, "page")}
            >
              Copy page link
            </button>
          </div>
          <div className="link-copy">
            <input className="form-input" readOnly value={ogUrl} />
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => copyLink(ogUrl, "image")}
            >
              Copy image URL
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
