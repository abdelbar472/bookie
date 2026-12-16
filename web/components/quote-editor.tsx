"use client";

import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/app/auth-context";
import {
  formatDate,
  readingApi,
  type BookQuote,
} from "@/lib/reading";

export function QuoteEditor({
  isbn,
  className,
}: {
  isbn: string;
  className?: string;
}) {
  const { user, authenticatedFetch } = useAuth();
  const [quotes, setQuotes] = useState<BookQuote[]>([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [content, setContent] = useState("");
  const [page, setPage] = useState("");
  const [location, setLocation] = useState("");
  const [note, setNote] = useState("");
  const [isPublic, setIsPublic] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const currentUserId = user?.id;

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await readingApi.listBookQuotes(isbn, 0, 20);
      setQuotes(data.items);
    } catch {
      setQuotes([]);
    } finally {
      setLoading(false);
    }
  }, [isbn]);

  useEffect(() => {
    load();
  }, [load]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUserId) return;
    setError(null);
    setSaving(true);
    try {
      const created = await readingApi.createQuote(
        {
          isbn,
          content,
          page: page.trim() === "" ? null : Math.max(1, Number(page) || 1),
          location: location.trim() || null,
          note: note.trim() || null,
          is_public: isPublic,
        },
        authenticatedFetch,
      );
      setQuotes([created, ...quotes]);
      setContent("");
      setPage("");
      setLocation("");
      setNote("");
      setIsPublic(false);
      setOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save quote");
    } finally {
      setSaving(false);
    }
  };

  if (!currentUserId) {
    return (
      <div className={["panel", className].filter(Boolean).join(" ")}>
        <div className="panel-title">Quotes &amp; highlights</div>
        <p className="muted">Sign in to save and share quotes from this book.</p>
      </div>
    );
  }

  return (
    <div className={["panel", className].filter(Boolean).join(" ")}>
      <div className="panel-title">Quotes &amp; highlights</div>

      {loading ? (
        <p className="muted">Loading quotes…</p>
      ) : quotes.length === 0 ? (
        <p className="muted">No quotes saved for this book yet.</p>
      ) : (
        <ul className="quote-list">
          {quotes.map((q) => (
            <li key={q.id} className="quote-item">
              <blockquote className="quote-content">
                “{q.content}”
                {q.page && <span className="quote-page"> p. {q.page}</span>}
              </blockquote>
              {q.note && <p className="quote-note">{q.note}</p>}
              <div className="quote-meta">
                <span className="muted">{formatDate(q.shared_at)}</span>
                {q.is_public && <span className="muted"> · public</span>}
              </div>
            </li>
          ))}
        </ul>
      )}

      <button
        className="btn btn-ghost btn-sm"
        onClick={() => setOpen(true)}
      >
        {open ? "Cancel" : "Add quote"}
      </button>

      {open && (
        <div className="quote-form">
          <form onSubmit={handleCreate} className="form">
            <div className="field">
              <span>Quote</span>
              <textarea
                value={content}
                onChange={(e) => setContent(e.target.value)}
                className="input review-textarea"
                placeholder="Paste a memorable passage…"
                rows={4}
                required
              />
            </div>
            <div className="form-row">
              <div className="field">
                <span>Page</span>
                <input
                  type="number"
                  min="1"
                  value={page}
                  onChange={(e) => setPage(e.target.value)}
                  className="input"
                />
              </div>
              <div className="field">
                <span>Location</span>
                <input
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  className="input"
                  placeholder="Chapter, section…"
                />
              </div>
            </div>
            <div className="field">
              <span>Note</span>
              <textarea
                value={note}
                onChange={(e) => setNote(e.target.value)}
                className="input review-textarea"
                placeholder="Your thoughts on this passage…"
                rows={2}
              />
            </div>
            <div className="field">
              <label style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                <input
                  type="checkbox"
                  checked={isPublic}
                  onChange={(e) => setIsPublic(e.target.checked)}
                />
                Share publicly
              </label>
            </div>
            <div className="review-form-foot">
              {error && (
                <span className="muted" style={{ color: "#B8473D" }}>
                  {error}
                </span>
              )}
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpen(false)}>
                Cancel
              </button>
              <button type="submit" className="btn btn-sm" disabled={saving}>
                {saving ? "Saving…" : "Save quote"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
