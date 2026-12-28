"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";

/** Single source of truth for everything rendered in the review card. */
export type Review = {
  reviewer: string;
  handle?: string;
  /** Optional avatar URL; when missing or broken, the reviewer's initials are shown. */
  avatar?: string | null;
  quote: string;
  bookTitle: string;
  author?: string;
  volume?: string;
  cover?: string;
  /** Rating out of 5; supports fractional values such as 4.5. */
  rating?: number | null;
  /** ISO date (YYYY-MM-DD) or any display-ready date string. */
  date?: string;
  /** Likes without the current user's like; the Like button adds/removes 1. */
  likes?: number;
  replies?: number;
  badge?: string;
  /** Whether the current user's like is active initially (defaults to false). */
  initialLiked?: boolean;
};

/** First and last word initials, e.g. "Alice Reader" -> "AR". */
export function getInitials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "R";
  const first = words[0][0];
  const last = words.length > 1 ? words[words.length - 1][0] : "";
  return (first + last).toUpperCase();
}

/** Format ISO dates nicely while leaving already-formatted date strings untouched. */
export function formatReviewDate(date: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return date;
  const parsed = new Date(`${date}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return date;
  return new Intl.DateTimeFormat("en-US", {
    dateStyle: "medium",
    timeZone: "UTC",
  }).format(parsed);
}

/** Plain-text snippet used by the Copy review button. */
export function formatCopyText(review: Review): string {
  const attribution = review.handle
    ? `${review.reviewer} (@${review.handle})`
    : review.reviewer;
  const rating = review.rating != null ? ` · ${review.rating}/5` : "";
  return `“${review.quote}” — ${attribution}\n${review.bookTitle}${review.author ? ` by ${review.author}` : ""}${rating}`;
}

async function copyToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall back to the legacy copy path below (e.g. insecure origin).
  }

  try {
    const field = document.createElement("textarea");
    field.value = text;
    field.setAttribute("readonly", "");
    field.style.position = "fixed";
    field.style.opacity = "0";
    document.body.appendChild(field);
    field.select();
    const copied = document.execCommand("copy");
    document.body.removeChild(field);
    return copied;
  } catch {
    return false;
  }
}

function Icon({
  name,
  filled = false,
  className = "rc-icon",
}: {
  name: "book" | "heart" | "comment" | "copy" | "check" | "star";
  filled?: boolean;
  className?: string;
}) {
  const paths: Record<typeof name, ReactNode> = {
    book: (
      <>
        <path d="M12 6.5C9 4.5 6 4 3 5v13c3-1 6-.5 9 1.5 3-2 6-2.5 9-1.5V5c-3-1-6-.5-9 1.5Z" />
        <path d="M12 6.5v13" />
      </>
    ),
    heart: (
      <path d="M20.8 8.7c0 4-8.8 9.2-8.8 9.2S3.2 12.7 3.2 8.7A4.3 4.3 0 0 1 12 7.3a4.3 4.3 0 0 1 8.8 1.4Z" />
    ),
    comment: (
      <path d="M20 11.5a8 8 0 0 1-8 8 8.4 8.4 0 0 1-3.8-.9L4 20l1.4-4.2a8 8 0 1 1 14.6-4.3Z" />
    ),
    copy: (
      <>
        <rect x="8" y="8" width="12" height="12" rx="2" />
        <path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" />
      </>
    ),
    check: <path d="m5 12 4 4L19 6" />,
    star: (
      <path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-3-5.6 3 1.1-6.2L3 9.6l6.2-.9L12 3Z" />
    ),
  };

  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className={className}
      fill={filled ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {paths[name]}
    </svg>
  );
}

function Avatar({ reviewer, avatar }: { reviewer: string; avatar?: string | null }) {
  const [failed, setFailed] = useState(false);
  const imgRef = useRef<HTMLImageElement>(null);
  useEffect(() => {
    setFailed(false);
    // The image may have failed before hydration attached onError.
    if (imgRef.current?.complete && imgRef.current.naturalWidth === 0) setFailed(true);
  }, [avatar]);

  return (
    <span aria-hidden="true" className="rc-avatar">
      {avatar && !failed ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img ref={imgRef} src={avatar} alt="" onError={() => setFailed(true)} />
      ) : (
        getInitials(reviewer)
      )}
    </span>
  );
}

function Rating({ value }: { value: number }) {
  const rating = Math.max(0, Math.min(5, value));

  return (
    <div className="rc-rating" aria-label={`Rated ${rating} out of 5`}>
      <div className="rc-stars" aria-hidden="true">
        {Array.from({ length: 5 }, (_, i) => (
          <span key={i} className="rc-star-slot">
            <Icon name="star" className="rc-star" />
            <span
              className="rc-star-fill"
              style={{ width: `${Math.max(0, Math.min(1, rating - i)) * 100}%` }}
            >
              <Icon name="star" className="rc-star" filled />
            </span>
          </span>
        ))}
      </div>
      <span aria-hidden="true" className="rc-rating-value">
        {rating}
        <span className="rc-rating-total"> / 5</span>
      </span>
    </div>
  );
}

function Cover({ review }: { review: Review }) {
  const [failed, setFailed] = useState(false);
  const imgRef = useRef<HTMLImageElement>(null);
  useEffect(() => {
    setFailed(false);
    if (imgRef.current?.complete && imgRef.current.naturalWidth === 0) setFailed(true);
  }, [review.cover]);

  return (
    <figure className="rc-cover-wrap">
      <div className="rc-cover-frame">
        {failed || !review.cover ? (
          <div
            role="img"
            aria-label={`Cover unavailable for ${review.bookTitle}`}
            className="rc-cover-placeholder"
          >
            <Icon name="book" className="rc-cover-icon" />
            <span>{review.bookTitle}</span>
          </div>
        ) : (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            ref={imgRef}
            src={review.cover}
            alt={`${review.bookTitle} book cover`}
            className="rc-cover-img"
            onError={() => setFailed(true)}
          />
        )}
      </div>
      {review.volume ? <figcaption className="rc-volume">{review.volume}</figcaption> : null}
    </figure>
  );
}

export default function ReviewCard({ review }: { review: Review }) {
  const titleId = useId();
  const [liked, setLiked] = useState(review.initialLiked ?? false);
  const [copyStatus, setCopyStatus] = useState<"idle" | "copied" | "failed">("idle");
  const baseLikes = Math.max(0, review.likes ?? 0);
  const likeCount = baseLikes + (liked ? 1 : 0);
  const replies = Math.max(0, review.replies ?? 0);
  const date = review.date || "";

  useEffect(() => {
    if (copyStatus === "idle") return;
    const timeout = window.setTimeout(() => setCopyStatus("idle"), 2600);
    return () => window.clearTimeout(timeout);
  }, [copyStatus]);

  const copyReview = async () => {
    const copied = await copyToClipboard(formatCopyText(review));
    setCopyStatus(copied ? "copied" : "failed");
  };

  return (
    <article className="rc-card" aria-labelledby={titleId}>
      <div className="rc-main">
        <div className="rc-content">
          <header className="rc-header">
            <Avatar reviewer={review.reviewer} avatar={review.avatar} />
            <div className="rc-person">
              <p className="rc-name">{review.reviewer}</p>
              {review.handle ? <p className="rc-handle">@{review.handle.replace(/^@/, "")}</p> : null}
            </div>
            <span className="rc-badge">{review.badge ?? "Review"}</span>
          </header>

          <div className="rc-quote-block">
            {/* Decorative mark stays in normal flow so it never overlaps the quote. */}
            <span aria-hidden="true" className="rc-quote-mark">
              “
            </span>
            <blockquote>
              <h2 id={titleId} className="rc-quote">
                {review.quote || review.bookTitle}
              </h2>
            </blockquote>
            <p className="rc-attribution">
              On <cite className="rc-book-title">{review.bookTitle}</cite>
              {review.author ? (
                <>
                  {" "}
                  by <span className="rc-book-author">{review.author}</span>
                </>
              ) : null}
            </p>
            {review.rating != null && Number.isFinite(review.rating) ? (
              <div className="rc-rating-wrap">
                <Rating value={review.rating} />
              </div>
            ) : null}
          </div>
        </div>

        <Cover review={review} />
      </div>

      <footer className="rc-footer">
        <div className="rc-stats">
          <span className="rc-stat">
            <Icon name="comment" /> {replies} replies
          </span>
          <span className="rc-stat" aria-live="polite">
            <Icon name="heart" /> {likeCount} likes
          </span>
        </div>
        <div className="rc-footer-right">
          {date ? (
            <time className="rc-date" dateTime={date}>
              {formatReviewDate(date)}
            </time>
          ) : null}
          <button
            type="button"
            className="rc-action-btn"
            aria-label="Copy review"
            onClick={() => void copyReview()}
          >
            <Icon name={copyStatus === "copied" ? "check" : "copy"} />
            {copyStatus === "copied" ? "Copied" : copyStatus === "failed" ? "Try again" : "Copy review"}
          </button>
          <button
            type="button"
            className={`rc-like-btn${liked ? " liked" : ""}`}
            aria-label="Like review"
            aria-pressed={liked}
            onClick={() => setLiked((current) => !current)}
          >
            <Icon name="heart" filled={liked} />
            {liked ? "Liked" : "Like"}
          </button>
        </div>
        <span className="rc-sr-status" role="status">
          {copyStatus === "copied"
            ? "Review copied to clipboard."
            : copyStatus === "failed"
              ? "Could not copy the review. You can select and copy the text."
              : ""}
        </span>
      </footer>
    </article>
  );
}
