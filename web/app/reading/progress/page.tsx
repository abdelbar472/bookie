"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/app/auth-context";
import {
  formatDate,
  formatPercent,
  formatStatus,
  readingApi,
  type BookProgress,
} from "@/lib/reading";

export default function ReadingProgressPage() {
  const { user, authenticatedFetch } = useAuth();
  const [items, setItems] = useState<BookProgress[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      setLoading(true);
      try {
        const data = await readingApi.listMyProgress(authenticatedFetch, 0, 50);
        setItems(data);
      } catch {
        setError("Failed to load reading progress");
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
          <h1>Reading diary</h1>
          <p className="muted">Track your reading progress, page by page.</p>
        </div>
        <div className="panel">
          <p className="muted">Sign in to view your reading diary.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="page-main container">
      <div className="page-head">
        <h1>Reading diary</h1>
        <p className="muted">
          {items.length} book{items.length !== 1 ? "s" : ""} tracked — update pages, dates, and
          status as you read.
        </p>
      </div>

      {loading ? (
        <div className="panel">
          <p className="muted">Loading your reading diary…</p>
        </div>
      ) : error ? (
        <div className="panel alert alert-error">{error}</div>
      ) : items.length === 0 ? (
        <div className="panel">
          <p className="muted">No reading progress tracked yet.</p>
          <p className="muted">
            Open any book and add your first page count to start tracking.
          </p>
        </div>
      ) : (
        <div className="book-grid reading-list">
          {items.map((p) => (
            <div key={p.id} className="book-card reading-card">
              <div className="book-info">
                <h3 className="book-title">#{p.isbn}</h3>
                <div className="book-author">
                  {formatStatus(p.status)} · {formatPercent(p.percent)}
                </div>
                <div className="book-meta">
                  {p.current_page} page{p.current_page !== 1 ? "s" : ""}
                  {p.total_pages && ` of ${p.total_pages}`}
                  {p.read_count > 1 && ` · re-read #${p.read_count}`}
                </div>
                <div className="book-meta">
                  {p.started_at && `Started ${formatDate(p.started_at)}`}
                  {p.finished_at && ` · Finished ${formatDate(p.finished_at)}`}
                </div>
              </div>
              <div className="book-actions">
                <Link
                  href={`/books/${encodeURIComponent(p.isbn)}`}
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
