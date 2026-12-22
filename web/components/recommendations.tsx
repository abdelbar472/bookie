"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/app/auth-context";
import BookCard from "@/components/book-card";

type RecommendationItem = {
  book_id: string;
  score: number;
  title: string;
  authors: string[];
  description?: string | null;
  language: string;
  cover_url?: string | null;
  url?: string | null;
  reason?: string;
};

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
  const [items, setItems] = useState<RecommendationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    (async () => {
      setLoading(true);
      try {
        if (!user) {
          // Not signed in – use semantic search by title/authors instead
          const res = await fetch(
            `/api/bff/discovery/vectors/books/search?q=${encodeURIComponent(title)}&limit=12`,
            { cache: "no-store" },
          );
          if (res.ok) {
            const data = await res.json();
            setItems((data.items || []).map((item: any) => ({
              ...item,
              isbn: item.book_id,
            })));
          }
          setLoading(false);
          return;
        }

        // Signed in – get personalized recommendations from discovery service
        const res = await authenticatedFetch(
          `/api/bff/discovery/vectors/recommendations?user_id=${user.id}&limit=12`,
        );
        if (res.ok) {
          const data = await res.json();
          setItems((data.items || []).map((item: any) => ({
            ...item,
            isbn: item.book_id,
          })));
        }
      } catch {
        setError("Unable to load recommendations");
      } finally {
        setLoading(false);
      }
    })();
  }, [user, authenticatedFetch, title]);

  // Track view of this book
  useEffect(() => {
    if (typeof window === "undefined") return;
    (async () => {
      if (!user) return;
      try {
        await authenticatedFetch(
          `/api/bff/core/reading/view/${encodeURIComponent(isbn)}`,
          { method: "POST" },
        );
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
      ) : !user && items.length === 0 ? (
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
          {items.map((item) => (
            <div key={item.book_id} className="rec-card">
              <BookCard
                key={item.book_id}
                book={{
                  id: item.book_id,
                  title: item.title,
                  authors: item.authors,
                  language: item.language,
                  cover_url: item.cover_url,
                  rating: item.score,
                }}
              />
              <div className="rec-reason">{item.reason || "Recommended for you"}</div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
