import type { Review } from "../review-data";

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
  return `“${review.quote}” — ${attribution}\n${review.bookTitle} by ${review.author} · ${review.rating}/5`;
}
