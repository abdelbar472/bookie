"use client";

import { useCallback, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/app/auth-context";

export default async function ShareCardPage({
  searchParams,
}: {
  searchParams: Promise<{
    type?: string;
    title?: string;
    author?: string;
    username?: string;
    rating?: string;
    shelf?: string;
    count?: string;
    cover?: string;
  }>;
}) {
  const { user } = useAuth();
  const sp = await searchParams;
  const type = sp.type || "book-finish";
  const title = sp.title || "";
  const author = sp.author || "";
  const username = sp.username || "";
  const rating = sp.rating || "";
  const shelf = sp.shelf || "";
  const count = sp.count || "";
  const cover = sp.cover || "";

  const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000").replace(/\/$/, "");
  const ogUrl = new URL(`${siteUrl}/api/og/reading-card`);
  ogUrl.searchParams.set("type", type);
  if (title) ogUrl.searchParams.set("title", title);
  if (author) ogUrl.searchParams.set("author", author);
  if (username) ogUrl.searchParams.set("username", username);
  if (rating) ogUrl.searchParams.set("rating", rating);
  if (shelf) ogUrl.searchParams.set("shelf", shelf);
  if (count) ogUrl.searchParams.set("count", count);
  if (cover) ogUrl.searchParams.set("cover", cover);

  const downloadCard = useCallback(() => {
    const link = document.createElement("a");
    link.href = ogUrl.toString();
    link.download = `${type}-${title.replace(/\s+/g, "-")}.svg`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }, [ogUrl, type, title]);

  if (!user) {
    return (
      <div className="panel">
        <h1>Shareable Reading Card</h1>
        <p className="muted">
          Sign in to create and share reading cards.
        </p>
        <div className="profile-actions">
          <Link href="/login" className="btn">
            Sign in
          </Link>
        </div>
      </div>
    );
  }

  const isBookFinish = type === "book-finish";
  const isShelf = type === "shelf";
  const isGoal = type === "goal";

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
          Generate a beautiful image to share your reading progress on
          Instagram, TikTok, X, or Reddit.
        </p>
      </div>

      <div className="panel share-card-preview">
        <div className="share-card-head">
          <h2>Preview</h2>
          <button
            className="btn btn-sm"
            onClick={downloadCard}
            disabled={!title && !shelf}
          >
            📥 Download image
          </button>
        </div>
        <div className="share-card-preview-img">
          <img src={ogUrl.toString()} alt="Reading card" style={{ maxWidth: "100%", height: "auto", borderRadius: 12 }} />
        </div>
      </div>

      <div className="panel">
        <h2>Card options</h2>
        <div className="share-options">
          <button
            className={`btn btn-ghost${isBookFinish ? " active" : ""}`}
            onClick={() => {
              const params = new URLSearchParams();
              params.set("type", "book-finish");
              if (title) params.set("title", title);
              if (author) params.set("author", author);
              if (username) params.set("username", username);
              if (rating) params.set("rating", rating);
              window.history.replaceState({}, "", `?${params.toString()}`);
              window.location.reload();
            }}
          >
            Book finished
          </button>
          <button
            className={`btn btn-ghost${isShelf ? " active" : ""}`}
            onClick={() => {
              const params = new URLSearchParams();
              params.set("type", "shelf");
              if (shelf) params.set("shelf", shelf);
              if (count) params.set("count", count);
              if (username) params.set("username", username);
              window.history.replaceState({}, "", `?${params.toString()}`);
              window.location.reload();
            }}
          >
            Shelf created
          </button>
          <button
            className={`btn btn-ghost${isGoal ? " active" : ""}`}
            onClick={() => {
              const params = new URLSearchParams();
              params.set("type", "goal");
              if (count) params.set("count", count);
              if (username) params.set("username", username);
              window.history.replaceState({}, "", `?${params.toString()}`);
              window.location.reload();
            }}
          >
            Reading goal
          </button>
        </div>
      </div>

      {isBookFinish && title && (
        <div className="panel">
          <h2>Share this card</h2>
          <div className="share-buttons">
            <a
              href={`https://twitter.com/intent/tweet?text=Just finished "${title}" by ${author}!&url=${encodeURIComponent(ogUrl.toString())}`}
              target="_blank"
              rel="noreferrer"
              className="btn btn-ghost"
            >
              Share on X
            </a>
            <a
              href={`https://www.instagram.com?url=${encodeURIComponent(ogUrl.toString())}`}
              target="_blank"
              rel="noreferrer"
              className="btn btn-ghost"
            >
              Share on Instagram
            </a>
            <a
              href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(ogUrl.toString())}`}
              target="_blank"
              rel="noreferrer"
              className="btn btn-ghost"
            >
              Share on Facebook
            </a>
            <a
              href={`https://www.reddit.com/submit?url=${encodeURIComponent(ogUrl.toString())}&title=Just finished "${title}"`}
              target="_blank"
              rel="noreferrer"
              className="btn btn-ghost"
            >
              Share on Reddit
            </a>
          </div>
        </div>
      )}

      {!title && !shelf && (
        <div className="panel empty-state">
          <span className="empty-icon" aria-hidden="true">📖</span>
          <h2>No card configured yet</h2>
          <p>
            Navigate from a book page or shelf to auto-generate a shareable
            card, or manually enter details above.
          </p>
        </div>
      )}
    </div>
  );
}
