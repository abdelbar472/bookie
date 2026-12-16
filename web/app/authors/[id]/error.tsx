"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

export default function AuthorError({
  error,
  reset,
}: {
  error: Error;
  reset: () => void;
}) {
  const [attempted, setAttempted] = useState(false);

  useEffect(() => {
    if (!attempted) {
      setAttempted(true);
      reset();
    }
  }, [attempted, reset]);

  return (
    <div className="panel">
      <h2>Something went wrong</h2>
      <p className="muted">
        We hit an unexpected problem while loading this author page.{" "}
        {attempted ? "Retrying…" : "You can try again, or head back to the catalogue."}
      </p>
      {!attempted ? (
        <div className="profile-actions">
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => reset()}
          >
            Try again
          </button>
          <Link href="/books" className="btn btn-sm secondary">
            Browse books
          </Link>
        </div>
      ) : null}
    </div>
  );
}
