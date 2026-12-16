"use client";

import Link from "next/link";

export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="empty-state" style={{ marginTop: 24 }}>
      <span className="empty-icon" aria-hidden="true">
        !
      </span>
      <h2>Something went wrong</h2>
      <p>
        We hit an unexpected problem while loading this page. You can try again,
        or head back to the catalogue.
      </p>
      <div className="empty-actions">
        <button type="button" className="btn" onClick={reset}>
          Try again
        </button>
        <Link href="/books" className="btn secondary">
          Browse books
        </Link>
      </div>
      {error.digest ? (
        <p className="muted" style={{ marginTop: 18, fontSize: 12 }}>
          Reference: {error.digest}
        </p>
      ) : null}
    </div>
  );
}
