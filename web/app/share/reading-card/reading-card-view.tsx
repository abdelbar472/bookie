"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import ReviewCard, { type Review } from "@/components/review-card";
import { Icon } from "@/components/icons";

export type ReadingCardParams = {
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
  rating?: string;
  shelf?: string;
  count?: string;
  cover?: string;
  coverUrls?: string;
  isbn?: string;
  quote?: string;
  date?: string;
  replies?: string;
  likes?: string;
  reply?: string;
  liked?: string;
};

export default function ReadingCardView({ initial }: { initial: ReadingCardParams }) {
  const [status, setStatus] = useState("");
  const ratingValue = Number(initial.rating);
  const review: Review = {
    reviewer: initial.author || initial.username || "Reader",
    handle: initial.username?.replace(/^@/, "") || "",
    avatar: initial.avatarUrl,
    quote: initial.quote || "",
    bookTitle: initial.title || "Untitled book",
    author: initial.bookAuthor || "",
    cover: initial.cover || initial.coverUrls?.split(",")[0] || "",
    rating:
      initial.rating && Number.isFinite(ratingValue)
        ? Math.max(0, Math.min(5, ratingValue))
        : null,
    date: initial.date || "",
    likes: Math.max(0, Number.parseInt(initial.likes || "0", 10) || 0),
    replies: Math.max(0, Number.parseInt(initial.replies || "0", 10) || 0),
    initialLiked: initial.liked === "true" || initial.liked === "1",
    badge: "Review",
  };

  const ogParams = useMemo(() => {
    const p = new URLSearchParams();
    p.set("type", initial.type || "book-review");
    if (initial.title) p.set("title", initial.title);
    if (initial.author) p.set("author", initial.author);
    if (initial.bookAuthor) p.set("bookAuthor", initial.bookAuthor);
    if (initial.username) p.set("username", initial.username);
    if (initial.usernameUrl) p.set("usernameUrl", initial.usernameUrl);
    if (initial.bookUrl) p.set("bookUrl", initial.bookUrl);
    if (initial.authorUrl) p.set("authorUrl", initial.authorUrl);
    if (initial.avatarUrl) p.set("avatarUrl", initial.avatarUrl);
    if (initial.rating) p.set("rating", initial.rating);
    if (initial.shelf) p.set("shelf", initial.shelf);
    if (initial.count) p.set("count", initial.count);
    if (initial.cover) p.set("cover", initial.cover);
    if (initial.coverUrls) p.set("coverUrls", initial.coverUrls);
    if (initial.isbn) p.set("isbn", initial.isbn);
    if (initial.quote) p.set("quote", initial.quote);
    if (initial.date) p.set("date", initial.date);
    if (initial.replies) p.set("replies", initial.replies);
    if (initial.likes) p.set("likes", initial.likes);
    if (initial.reply) p.set("reply", initial.reply);
    if (initial.liked) p.set("liked", initial.liked);
    return p.toString();
  }, [initial]);

  const bookHref = initial.bookUrl || "/";
  const ogUrl = `/api/og/reading-card?${ogParams}`;

  const flash = (message: string) => {
    setStatus(message);
    window.setTimeout(() => setStatus(""), 2400);
  };

  const copyBookLink = async () => {
    try {
      const absolute = new URL(bookHref, window.location.origin).toString();
      await navigator.clipboard.writeText(absolute);
      flash("Book link copied.");
    } catch {
      flash("Could not copy link.");
    }
  };

  const downloadSvg = async () => {
    try {
      const res = await fetch(ogUrl);
      if (!res.ok) throw new Error("failed");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "bookie-review-card.svg";
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      flash("SVG downloaded.");
    } catch {
      flash("Could not download SVG.");
    }
  };

  return (
    <div className="rc-only-shell">
      <link
        rel="stylesheet"
        href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700;800&family=Fraunces:opsz,wght@9..144,600&display=swap"
      />
      <ReviewCard review={review} />

      <div className="rc-share-panel" aria-label="Share this card">
        <p className="rc-share-label">Share this review</p>
        <div className="rc-share-actions">
          <Link href={bookHref} className="rc-share-btn rc-share-btn-primary">
            <Icon name="book-open" className="rc-share-icon" />
            <span>Open book page</span>
          </Link>
          <button type="button" className="rc-share-btn" onClick={() => void downloadSvg()}>
            <Icon name="download" className="rc-share-icon" />
            <span>Download SVG</span>
          </button>
          <button type="button" className="rc-share-btn rc-share-btn-ghost" onClick={() => void copyBookLink()}>
            <Icon name="link" className="rc-share-icon" />
            <span>Copy book link</span>
          </button>
        </div>
        <p className="rc-share-status" role="status" aria-live="polite">{status}</p>
      </div>
    </div>
  );
}
