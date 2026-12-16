"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/app/auth-context";
import {
  formatDate,
  readingApi,
  type BookQuote,
} from "@/lib/reading";

export default function ReadingQuotesPage() {
  const { user, authenticatedFetch } = useAuth();
  const [items, setItems] = useState<BookQuote[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      setLoading(true);
      try {
        const data = await readingApi.listMyQuotes(authenticatedFetch, 0, 50);
        setItems(data.items);
      } catch {
        setError("Failed to load your quotes");
      } finally {
        setLoading(false);
      }
    })();
  }, [authenticatedFetch]);

  const currentUserId = user?.id;

  if (!currentUserId) {
    return (
      <div className="page-main container">
        <div className="page-head">
          <h1>Commonplace book</h1>
          <p className="muted">Save and share your favorite quotes and highlights.</p>
        </div>
        <div className="panel">
          <p className="muted">Sign in to view your commonplace book.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="page-main container">
      <div className="page-head">
        <h1>Commonplace book</h1>
        <p className="muted">
          {items.length} quote{items.length !== 1 ? "s" : ""} saved — your literary scrapbook.
        </p>
      </div>

      {loading ? (
        <div className="panel">
          <p className="muted">Loading your quotes…</p>
        </div>
      ) : error ? (
        <div className="panel alert alert-error">{error}</div>
      ) : items.length === 0 ? (
        <div className="panel">
          <p className="muted">No quotes saved yet.</p>
          <p className="muted">
            Open any book and add your first quote to start your commonplace book.
          </p>
        </div>
      ) : (
        <div className="book-grid quote-list">
          {items.map((q) => (
            <div key={q.id} className="book-card quote-card">
              <div className="book-info">
                <blockquote className="quote-content">“{q.content}”</blockquote>
                {q.page && (
                  <div className="book-author">p. {q.page}</div>
                )}
                {q.location && (
                  <div className="book-meta">{q.location}</div>
                )}
                {q.note && <div className="book-meta">{q.note}</div>}
                <div className="book-meta">
                  {formatDate(q.shared_at)} · {q.is_public ? "public" : "private"}
                </div>
              </div>
              <div className="book-actions">
                <Link
                  href={`/books/${encodeURIComponent(q.isbn)}`}
                  className="btn btn-ghost btn-sm"
                >
                  Open book →
                </Link>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
