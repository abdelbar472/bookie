import Link from "next/link";
import CoverImage from "@/components/cover-image";

export type BookCardData = {
  id?: string | null;
  slug?: string | null;
  title: string;
  authors?: string[] | null;
  language?: string | null;
  cover_url?: string | null;
  published_year?: number | null;
  rating?: number | null;
  description?: string | null;
};

function StarRatingDisplay({ rating }: { rating: number | null }) {
  if (rating == null) return null;
  const fullStars = Math.floor(rating);
  const hasHalfStar = rating % 1 >= 0.5;
  const emptyStars = 5 - Math.ceil(rating);

  return (
    <div className="star-rating-display" aria-label={`Rating: ${rating} / 5`}>
      {[...Array(fullStars)].map((_, i) => (
        <span key={i} className="star-full">★</span>
      ))}
      {hasHalfStar && <span className="star-half">★</span>}
      {[...Array(emptyStars)].map((_, i) => (
        <span key={emptyStars + i} className="star-empty">☆</span>
      ))}
      <span className="star-value">{rating.toFixed(1)}</span>
    </div>
  );
}

const TONES = ["tone-0", "tone-1", "tone-2", "tone-3", "tone-4", "tone-5"];

function toneFor(title: string) {
  let sum = 0;
  for (let i = 0; i < title.length; i += 1) {
    sum = (sum + title.charCodeAt(i)) % 997;
  }
  return TONES[sum % TONES.length];
}

function languageLabel(language?: string | null) {
  if (language === "ar") return "العربية";
  if (language === "en") return "English";
  return language ? language.toUpperCase() : null;
}

function CoverFallback({ title }: { title: string }) {
  return (
    <div className="cover-fallback">
      <span className="cover-kicker">Bookie • no cover</span>
      <span className="cover-initial" aria-hidden="true">
        {title.trim().slice(0, 1).toUpperCase() || "?"}
      </span>
      <span className="cover-title">{title}</span>
    </div>
  );
}

export function BookCover({
  book,
  badge,
}: {
  book: BookCardData;
  badge?: string | null;
}) {
  const lang = languageLabel(book.language);
  const label = badge ?? lang;
  const fallback = <CoverFallback title={book.title} />;

  return (
    <div className={`book-cover ${toneFor(book.title)}`}>
      {book.cover_url ? (
        <CoverImage
          src={book.cover_url}
          alt={`Cover of ${book.title}`}
          fallback={fallback}
        />
      ) : (
        fallback
      )}
      {label ? <span className="cover-badge">{label}</span> : null}
    </div>
  );
}

export default function BookCard({
  book,
  badge,
  rank,
}: {
  book: BookCardData;
  badge?: string | null;
  rank?: number;
}) {
  const href = `/books/${encodeURIComponent(book.slug || book.id || "")}`;
  const ranked = typeof rank === "number";

  return (
    <Link
      className={`book-card${ranked ? " ranked" : ""}`}
      href={href}
      aria-label={ranked ? `${rank}. ${book.title}` : book.title}
    >
      {ranked ? <span className="rank-badge">{rank}</span> : null}
      <BookCover book={book} badge={badge} />
      <div className="book-info">
        <h3 className="book-title">{book.title}</h3>
        <p className="book-author">
          {(book.authors?.slice(0, 2) || []).join(", ") || "Unknown author"}
        </p>
        {book.rating && (
          <div className="book-rating">
            <StarRatingDisplay rating={book.rating} />
            <span className="book-rating-count">{book.rating.toFixed(1)}</span>
          </div>
        )}
        {book.description ? <p className="book-desc">{book.description}</p> : null}
        {book.published_year ? <span className="book-year">{book.published_year}</span> : null}
      </div>
    </Link>
  );
}
