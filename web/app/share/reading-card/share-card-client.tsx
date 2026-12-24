"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";

type CardState = {
  type: string;
  title: string;
  author: string;
  bookAuthor: string;
  username: string;
  rating: string;
  shelf: string;
  count: string;
  cover: string;
  quote: string;
  date: string;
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
    author: initial.author || "",
    bookAuthor: initial.bookAuthor || "",
    username: initial.username || "",
    rating: initial.rating || "",
    shelf: initial.shelf || "",
    count: initial.count || "",
    cover: initial.cover || "",
    quote: initial.quote || "",
    date: initial.date || "",
    reply: initial.reply || "",
    liked: initial.liked || "",
  });
  const [origin, setOrigin] = useState(
    process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "") || ""
  );
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);

  const ogPath = useMemo(() => {
    const params = new URLSearchParams();
    params.set("type", card.type);
    if (card.title) params.set("title", card.title);
    if (card.author) params.set("author", card.author);
    if (card.bookAuthor) params.set("bookAuthor", card.bookAuthor);
    if (card.username) params.set("username", card.username);
    if (card.rating) params.set("rating", card.rating);
    if (card.shelf) params.set("shelf", card.shelf);
    if (card.count) params.set("count", card.count);
    if (card.cover) params.set("cover", card.cover);
    if (card.quote) params.set("quote", card.quote);
    if (card.date) params.set("date", card.date);
    if (card.reply) params.set("reply", card.reply);
    if (card.liked) params.set("liked", card.liked);
    return `/api/og/reading-card?${params.toString()}`;
  }, [card]);

  const pagePath = useMemo(() => {
    const params = new URLSearchParams();
    params.set("type", card.type);
    if (card.title) params.set("title", card.title);
    if (card.author) params.set("author", card.author);
    if (card.bookAuthor) params.set("bookAuthor", card.bookAuthor);
    if (card.username) params.set("username", card.username);
    if (card.rating) params.set("rating", card.rating);
    if (card.shelf) params.set("shelf", card.shelf);
    if (card.count) params.set("count", card.count);
    if (card.cover) params.set("cover", card.cover);
    if (card.quote) params.set("quote", card.quote);
    if (card.date) params.set("date", card.date);
    if (card.reply) params.set("reply", card.reply);
    if (card.liked) params.set("liked", card.liked);
    return `/share/reading-card?${params.toString()}`;
  }, [card]);

  const ogUrl = `${origin}${ogPath}`;
  const shareUrl = `${origin}${pagePath}`;
  const canShare = Boolean(card.title || card.shelf || card.quote);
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
    link.download = `${card.type}-${(card.title || card.shelf || "card").replace(/\s+/g, "-")}.svg`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }, [ogPath, card.type, card.title, card.shelf]);

  const copyLink = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }, [shareUrl]);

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
          Generate a beautiful image to share your reading progress, reviews,
          comments, and replies on Instagram, TikTok, X, or Reddit.
        </p>
      </div>

      <div className="panel share-card-preview">
        <div className="share-card-head">
          <h2>Preview</h2>
          <div className="profile-actions">
            <button
              type="button"
              className="btn btn-sm btn-ghost"
              onClick={copyLink}
              disabled={!canShare}
            >
              {copied ? "✓ Link copied" : "🔗 Copy share link"}
            </button>
            <button
              type="button"
              className="btn btn-sm"
              onClick={downloadCard}
              disabled={!canShare}
            >
              📥 Download image
            </button>
          </div>
        </div>
        <div className="share-card-preview-img">
          <img
            src={ogPath}
            alt="Reading card"
            style={{ maxWidth: "100%", height: "auto", borderRadius: 12 }}
          />
        </div>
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
          <h2>Share this card</h2>
          <div className="share-buttons">
            <a
              href={`https://twitter.com/intent/tweet?text=${encodeURIComponent(shareText)}&url=${encodeURIComponent(shareUrl)}`}
              target="_blank"
              rel="noreferrer"
              className="btn btn-ghost"
            >
              Share on X
            </a>
            <a
              href={`https://www.instagram.com?url=${encodeURIComponent(shareUrl)}`}
              target="_blank"
              rel="noreferrer"
              className="btn btn-ghost"
            >
              Share on Instagram
            </a>
            <a
              href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(shareUrl)}`}
              target="_blank"
              rel="noreferrer"
              className="btn btn-ghost"
            >
              Share on Facebook
            </a>
            <a
              href={`https://www.reddit.com/submit?url=${encodeURIComponent(shareUrl)}&title=${encodeURIComponent(shareText)}`}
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
