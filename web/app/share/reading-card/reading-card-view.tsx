"use client";

import ReviewCard, { type Review } from "@/components/review-card";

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

  return (
    <div className="rc-only-shell">
      <link
        rel="stylesheet"
        href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700;800&family=Fraunces:opsz,wght@9..144,600&display=swap"
      />
      <ReviewCard review={review} />
    </div>
  );
}
