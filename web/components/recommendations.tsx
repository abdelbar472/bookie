"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/app/auth-context";
import BookCard from "@/components/book-card";
import {
  formatPercent,
  formatStatus,
  readingApi,
  type RecommendationResponse,
} from "@/lib/reading";

export function Recommendations({
  isbn,
  title,
  className,
}: {
  isbn: string;
  title: string;
  className?: string;
}) {
  const { user, authenticatedFetch } = useAuth();
  const [items, setItems] = useState<Array<RecommendationResponse & { book: any }>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    (async () => {
      setLoading(true);
      try {
        if (!user) {
          setItems([]);
          setLoading(false);
          return;
        }
        const recs = await readingApi.getRecommendations(authenticatedFetch, 12);
        // Fetch book details for each recommended ISBN in parallel
        const enriched = await Promise.all(
          recs.map(async (rec) => {
            try {
              const res = await fetch(
                `/api/bff/catalogue/books/${encodeURIComponent(rec.isbn)}`,
              );
              const book = res.ok ? (await res.json()) : null;
              return { ...rec, book };
            } catch {
              return { ...rec, book: null };
            }
          }),
        );
        setItems(enriched);
      } catch {
        setError("Unable to load recommendations");
      } finally {
        setLoading(false);
      }
    })();
  }, [user, authenticatedFetch]);

  // Track view of this book
  useEffect(() => {
    if (typeof window === "undefined") return;
    (async () => {
      if (!user) return;
      try {
        await readingApi.recordView(isbn, authenticatedFetch);
      } catch {
        // View tracking is non-critical; ignore failures
      }
    })();
  }, [isbn, user, authenticatedFetch]);

  return (
    <section className={["panel", className].filter(Boolean).join(" ")} aria-label="Recommendations">
      <div className="profile-section-head">
        <h2 className="profile-section-title">Because you read {title}</h2>
      </div>

      {loading ? (
        <p className="muted">Loading recommendations…</p>
      ) : !user ? (
        <p className="muted">
          Sign in to get personalized recommendations based on what you read.
        </p>
      ) : items.length === 0 ? (
        <div className="empty-state">
          <span className="empty-icon" aria-hidden="true">✨</span>
          <h3>No recommendations yet</h3>
          <p>
            Read a few books and we'll suggest titles based on what readers like you enjoy.
          </p>
          <Link href="/books" className="btn">
            Browse books →
          </Link>
        </div>
      ) : (
        <div className="book-grid">
          {items.map((rec) => (
            <div key={rec.isbn} className="rec-card">
              {rec.book ? (
                <BookCard key={rec.isbn} book={rec.book} />
              ) : (
                <div className="book-card skeleton">
                  <div className="skeleton-cover" />
                  <div className="skeleton-text" style={{ width: "70%" }} />
                  <div className="skeleton-text short" />
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
