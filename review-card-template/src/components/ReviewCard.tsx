import { useEffect, useId, useState } from "react";
import type { Review } from "../review-data";
import { formatReviewDate, getInitials } from "../lib/review";
import { Icon } from "./icons";

function Avatar({ reviewer, avatar }: { reviewer: string; avatar?: string | null }) {
  const [failed, setFailed] = useState(false);

  useEffect(() => setFailed(false), [avatar]);

  return (
    <span
      aria-hidden="true"
      className="grid size-[52px] shrink-0 place-items-center overflow-hidden rounded-full border border-amber-200/50 bg-[#292441] text-base font-bold text-amber-100"
    >
      {avatar && !failed ? (
        <img
          src={avatar}
          alt=""
          className="size-full object-cover"
          onError={() => setFailed(true)}
        />
      ) : (
        getInitials(reviewer)
      )}
    </span>
  );
}

function Rating({ value }: { value: number }) {
  const rating = Math.max(0, Math.min(5, value));

  return (
    <div className="flex items-center gap-3" aria-label={`Rated ${rating} out of 5`}>
      <div className="flex gap-0.5 text-amber-300" aria-hidden="true">
        {Array.from({ length: 5 }, (_, i) => (
          <span key={i} className="relative block">
            <Icon name="star" className="size-5" />
            <span
              className="absolute inset-0 overflow-hidden"
              style={{ width: `${Math.max(0, Math.min(1, rating - i)) * 100}%` }}
            >
              <Icon name="star" className="size-5 max-w-none" filled />
            </span>
          </span>
        ))}
      </div>
      <span aria-hidden="true" className="text-sm font-semibold text-slate-200">
        {rating}
        <span className="font-normal text-slate-400"> / 5</span>
      </span>
    </div>
  );
}

function Cover({ review }: { review: Review }) {
  const [failed, setFailed] = useState(false);

  useEffect(() => setFailed(false), [review.cover]);

  return (
    <figure className="mx-auto flex w-full max-w-[266px] flex-col gap-4 md:max-w-none">
      <div className="rounded-2xl border border-white/10 bg-[#0c1220] p-2.5 shadow-2xl shadow-black/35">
        {failed || !review.cover ? (
          <div
            role="img"
            aria-label={`Cover unavailable for ${review.bookTitle}`}
            className="grid aspect-[291/395] place-content-center justify-items-center gap-3 rounded-lg bg-slate-800 p-4 text-center text-amber-200"
          >
            <Icon name="book" className="size-10" />
            <span className="font-display text-2xl [overflow-wrap:anywhere]">
              {review.bookTitle}
            </span>
          </div>
        ) : (
          <img
            className="aspect-[291/395] w-full rounded-lg object-cover"
            src={review.cover}
            alt={`${review.bookTitle} book cover`}
            onError={() => setFailed(true)}
          />
        )}
      </div>
      {review.volume && (
        <figcaption className="text-center text-sm font-medium text-slate-300">
          {review.volume}
        </figcaption>
      )}
    </figure>
  );
}

export function ReviewCard({ review }: { review: Review }) {
  const titleId = useId();
  const [liked, setLiked] = useState(true);
  const likeCount = Math.max(0, review.likes - (liked ? 0 : 1));
  const date = formatReviewDate(review.date);

  return (
    <article
      aria-labelledby={titleId}
      className="overflow-hidden rounded-[28px] border border-[#2a3448] bg-[#111929] shadow-[0_28px_80px_-36px_#02040d]"
    >
      <div className="grid grid-cols-1 items-center gap-9 px-6 py-8 sm:px-10 sm:py-11 md:grid-cols-[minmax(0,1fr)_minmax(180px,28%)] md:gap-10 lg:px-14 lg:py-12">
        <div className="min-w-0">
          <header className="flex flex-wrap items-center gap-x-4 gap-y-3">
            <Avatar reviewer={review.reviewer} avatar={review.avatar} />
            <div className="min-w-0">
              <p className="text-base font-bold leading-snug text-slate-50">
                {review.reviewer}
              </p>
              {review.handle && (
                <p className="text-sm text-slate-400">@{review.handle}</p>
              )}
            </div>
            <span className="rounded-full border border-[#703b46] bg-[#401f2c] px-3 py-1 text-xs font-bold tracking-[0.15em] text-[#ffc1c8] uppercase sm:ml-2">
              {review.badge ?? "Review"}
            </span>
          </header>

          <div className="mt-7 sm:mt-9">
            {/* Decorative mark stays in normal flow so it never overlaps the quote. */}
            <span
              aria-hidden="true"
              className="block font-display text-[clamp(3.5rem,6vw,5rem)] leading-[1] text-amber-300"
            >
              “
            </span>
            <blockquote className="mt-2">
              <h2
                id={titleId}
                className="font-display text-[clamp(1.75rem,3.6vw,3.25rem)] leading-[1.16] font-semibold tracking-[-0.035em] text-[#faf7f1] [overflow-wrap:anywhere]"
              >
                {review.quote}
              </h2>
            </blockquote>
            <p className="mt-4 text-base text-slate-400 [overflow-wrap:anywhere]">
              On{" "}
              <cite className="font-semibold text-[#a9d9ff] not-italic">
                {review.bookTitle}
              </cite>{" "}
              by <span className="font-medium text-slate-200">{review.author}</span>
            </p>
            <div className="mt-6">
              <Rating value={review.rating} />
            </div>
          </div>
        </div>

        <Cover review={review} />
      </div>

      <footer className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-t border-[#283246] bg-[#0f1726] px-6 py-3.5 text-sm sm:px-10 lg:px-14">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <span className="inline-flex items-center gap-2 text-slate-300">
            <Icon name="comment" /> {review.replies} replies
          </span>
          <span className="inline-flex items-center gap-2 text-slate-300" aria-live="polite">
            <Icon name="heart" /> {likeCount} likes
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-4 sm:gap-6">
          <time className="text-slate-400" dateTime={review.date}>
            {date}
          </time>
          <button
            type="button"
            aria-label="Like review"
            aria-pressed={liked}
            onClick={() => setLiked((current) => !current)}
            className={`inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full border px-4 font-semibold transition-colors ${
              liked
                ? "border-[#854451] bg-[#4f2330] text-[#ffd0d6] hover:bg-[#642c3d]"
                : "border-[#39465d] text-slate-200 hover:bg-slate-800"
            }`}
          >
            <Icon name="heart" filled={liked} />
            {liked ? "Liked" : "Like"}
          </button>
        </div>
      </footer>
    </article>
  );
}
