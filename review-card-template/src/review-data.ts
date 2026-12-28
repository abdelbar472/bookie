/** Single source of truth for everything rendered in the review card. */
export type Review = {
  reviewer: string;
  handle?: string;
  /** Optional avatar URL; when missing or broken, the reviewer's initials are shown. */
  avatar?: string | null;
  quote: string;
  bookTitle: string;
  author: string;
  volume?: string;
  cover: string;
  /** Rating out of 5; supports fractional values such as 4.5. */
  rating: number;
  /** ISO date (YYYY-MM-DD) or any display-ready date string. */
  date: string;
  likes: number;
  replies: number;
  badge?: string;
};

export const sampleReview: Review = {
  reviewer: "Alice Reader",
  handle: "alice_reader",
  avatar: null,
  quote: "Totally agree — this one stayed with me after finishing.",
  bookTitle: "Batgirl",
  author: "Cameron Stewart",
  volume: "Vol. 1 · Batgirl of Burnside",
  cover: "/batgirl-cover.webp",
  rating: 4.5,
  date: "2026-12-24",
  likes: 12,
  replies: 3,
};
