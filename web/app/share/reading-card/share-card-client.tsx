"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";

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
  isbn: string;
  quote: string;
  date: string;
  replies: string;
  likes: string;
  reply: string;
  liked: string;
};

export default function ShareCardClient({
  initial,
}: {
  initial: Partial<CardState>;
}) {
  const [card, setCard] = useState<CardState>({
    type: initial.type || (initial.quote ? "comment" : "book-finish"),
    title: initial.title || "",
    bookId: initial.bookId || "",
    author: initial.author || "",
    bookAuthor: initial.bookAuthor || "",
    username: initial.username || "",
    usernameUrl: initial.usernameUrl || "",
    bookUrl: initial.bookUrl || "",
    authorUrl: initial.authorUrl || "",
    avatarUrl: initial.avatarUrl || "",
    rating: initial.rating || "",
    shelf: initial.shelf || "",
    count: initial.count || "",
    cover: initial.cover || "",
    isbn: initial.isbn || "",
    quote: initial.quote || "",
    date: initial.date || "",
    replies: initial.replies || "",
    likes: initial.likes || "",
    reply: initial.reply || "",
    liked: initial.liked || "",
  });
  const [origin, setOrigin] = useState(
    process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "") || ""
  );
  const [copied, setCopied] = useState<"image" | "page" | null>(null);
  const [shareStatus, setShareStatus] = useState("");

  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);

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
  const isComment = card.type === "comment" || card.type === "quote" || card.type === "reply";
  const isBookFinish = card.type === "book-finish";
  const isShelf = card.type === "shelf";
  const isGoal = card.type === "goal";
  const shareText = isComment
    ? card.quote
      ? `“${card.quote.slice(0, 140)}” — on ${card.title || "Bookie"}`
      : `A comment on ${card.title || "Bookie"}`
    : `Just finished "${card.title}" by ${card.author}!`;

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
      const payload = { files: [file], title: card.title || "Bookie reading card", text: shareText };
      if (navigator.share && (!navigator.canShare || navigator.canShare(payload))) {
        await navigator.share(payload);
        return;
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
    }
    // Fallback: copy the direct self-contained SVG image URL.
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

  return (
    <div>
      <nav className="breadcrumb" aria-label="Breadcrumb">
        <Link href="/">Home</Link>
        <span className="sep">/</span>
        <span>Share</span>
      </nav>

      <div className="page-head">
        <h1>Shareable Reading Card</h1>
        <p className="muted">
          A complete image with the book cover, your rating, like, and note —
          share the card itself on Instagram, TikTok, X, or Reddit.
        </p>
      </div>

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
        {shareStatus ? <p className="form-help" role="status">{shareStatus}</p> : null}
      </div>

      <div className="panel">
        <h2>Card options</h2>
        <div className="share-options">
          <button
            type="button"
            className={`btn btn-ghost${isBookFinish ? " active" : ""}`}
            onClick={() => setCard((prev) => ({ ...prev, type: "book-finish" }))}
          >
            Book finished
          </button>
          <button
            type="button"
            className={`btn btn-ghost${isComment ? " active" : ""}`}
            onClick={() =>
              setCard((prev) => ({
                ...prev,
                type: prev.reply === "1" || prev.reply === "true" ? "reply" : "comment",
              }))
            }
            disabled={!card.quote}
          >
            Comment / reply
          </button>
          <button
            type="button"
            className={`btn btn-ghost${isShelf ? " active" : ""}`}
            onClick={() => setCard((prev) => ({ ...prev, type: "shelf" }))}
          >
            Shelf created
          </button>
          <button
            type="button"
            className={`btn btn-ghost${isGoal ? " active" : ""}`}
            onClick={() => setCard((prev) => ({ ...prev, type: "goal" }))}
          >
            Reading goal
          </button>
        </div>
      </div>

      {canShare ? (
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
      ) : null}

      {!canShare ? (
        <div className="panel empty-state">
          <span className="empty-icon" aria-hidden="true">📖</span>
          <h2>No card configured yet</h2>
          <p>
            Navigate from a book page, review, comment, or reply to auto-generate
            a shareable card.
          </p>
        </div>
      ) : null}
    </div>
  );
}
