import Link from "next/link";

export default function NotFound() {
  return (
    <div className="empty-state" style={{ marginTop: 24 }}>
      <span className="empty-icon" aria-hidden="true">
        ◇
      </span>
      <h2>We couldn&apos;t find that page</h2>
      <p>
        The page you are looking for may have moved, or the book is no longer in
        the catalogue.
      </p>
      <div className="empty-actions">
        <Link href="/books" className="btn">
          Browse books
        </Link>
        <Link href="/" className="btn secondary">
          Go home
        </Link>
      </div>
    </div>
  );
}
