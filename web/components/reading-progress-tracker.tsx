"use client";

import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/app/auth-context";
import {
  formatDate,
  formatStatus,
  readingApi,
  type BookProgress,
  type ProgressStatus,
} from "@/lib/reading";

type StatusOption = { value: ProgressStatus; label: string };

const STATUS_OPTIONS: StatusOption[] = [
  { value: "reading", label: "Currently reading" },
  { value: "read", label: "Finished" },
  { value: "paused", label: "Paused" },
  { value: "dropped", label: "Dropped" },
];

export function ReadingProgressTracker({
  isbn,
  className,
}: {
  isbn: string;
  className?: string;
}) {
  const { user, authenticatedFetch } = useAuth();
  const [progress, setProgress] = useState<BookProgress | null>(null);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const currentUserId = user?.id;

  const load = useCallback(async () => {
    if (!currentUserId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const row = await readingApi.getProgress(isbn, authenticatedFetch);
      setProgress(row);
    } catch {
      setProgress(null);
    } finally {
      setLoading(false);
    }
  }, [isbn, currentUserId, authenticatedFetch]);

  useEffect(() => {
    load();
  }, [load]);

  const handleSave = async (values: {
    current_page: number;
    total_pages: number | null;
    percent: number;
    status: ProgressStatus;
    read_count: number;
  }) => {
    if (!currentUserId) return;
    setError(null);
    try {
      const row = await readingApi.upsertProgress(isbn, values, authenticatedFetch);
      setProgress(row);
      setEditing(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save progress");
    }
  };

  if (loading) {
    return (
      <div className={className}>
        <p className="muted">Loading reading progress…</p>
      </div>
    );
  }

  if (!currentUserId) {
    return (
      <div className={className}>
        <p className="muted">Sign in to track your reading progress.</p>
      </div>
    );
  }

  return (
    <div className={["panel", className].filter(Boolean).join(" ")}>
      <div className="panel-title">Reading progress</div>

      {progress ? (
        <>
          <div className="progress-summary">
            <div className="progress-meta">
              <span className="muted">
                {progress.current_page.toLocaleString()} page{progress.current_page !== 1 ? "s" : ""}
              </span>
              {progress.total_pages && (
                <span className="muted">of {progress.total_pages.toLocaleString()}</span>
              )}
              <span className="muted">· {formatStatus(progress.status)}</span>
              {progress.read_count > 1 && (
                <span className="muted">· re-read #{progress.read_count}</span>
              )}
            </div>
            <div className="progress-dates">
              {progress.started_at && (
                <span className="muted">Started {formatDate(progress.started_at)}</span>
              )}
              {progress.finished_at && (
                <span className="muted">Finished {formatDate(progress.finished_at)}</span>
              )}
            </div>
            <button
              className="btn btn-ghost btn-sm"
              onClick={() => setEditing(true)}
            >
              Edit progress
            </button>
          </div>
        </>
      ) : (
        <div className="progress-empty">
          <span className="empty-icon" aria-hidden="true">📖</span>
          <h3>No reading progress yet</h3>
          <p>
            Open any book and add your first page count to start tracking your
            reading journey.
          </p>
          <button className="btn btn-sm" onClick={() => setEditing(true)}>
            Start tracking
          </button>
        </div>
      )}

      {editing && (
        <ProgressEditor
          initial={progress ?? undefined}
          onSave={handleSave}
          onCancel={() => setEditing(false)}
        />
      )}

      {error && <p className="muted" style={{ color: "#B8473D" }}>{error}</p>}
    </div>
  );
}

function ProgressEditor({
  initial,
  onSave,
  onCancel,
}: {
  initial?: BookProgress;
  onSave: (values: {
    current_page: number;
    total_pages: number | null;
    percent: number;
    status: ProgressStatus;
    read_count: number;
  }) => Promise<void>;
  onCancel: () => void;
}) {
  const [currentPage, setCurrentPage] = useState(String(initial?.current_page ?? 0));
  const [totalPages, setTotalPages] = useState(initial?.total_pages != null ? String(initial.total_pages) : "");
  const [status, setStatus] = useState<ProgressStatus>(initial?.status ?? "reading");
  const [readCount, setReadCount] = useState(String(initial?.read_count ?? 1));
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const tp = totalPages.trim() === "" ? null : Math.max(1, Number(totalPages) || 1);
    const cp = Math.max(0, Number(currentPage) || 0);
    const rc = Math.max(1, Number(readCount) || 1);
    const percent = tp && tp > 0 ? Math.round((cp / tp) * 100) : 0;
    await onSave({
      current_page: cp,
      total_pages: tp,
      percent,
      status,
      read_count: rc,
    });
  };

  return (
    <div className="progress-form">
      <form onSubmit={handleSubmit} className="form">
        <div className="field">
          <span>Progress</span>
          <input
            type="range"
            min="0"
            max={totalPages ? Number(totalPages) : 100}
            step="1"
            value={currentPage}
            onChange={(e) => setCurrentPage(e.target.value)}
            className="range-slider"
          />
          <div className="progress-range-labels">
            <span className="muted">0 pages</span>
            <span className="muted percent-center">
              {currentPage} / {totalPages || "—"} pages
            </span>
            <span className="muted">
              {totalPages ? `${totalPages} pages` : "— pages"}
            </span>
          </div>
        </div>

        <div className="field">
          <span>Status</span>
          <div className="status-chips">
            {STATUS_OPTIONS.map((o) => (
              <button
                key={o.value}
                type="button"
                className={`status-chip${status === o.value ? " active" : ""}`}
                onClick={() => setStatus(o.value)}
                aria-pressed={status === o.value}
              >
                {o.label}
              </button>
            ))}
          </div>
        </div>

        <div className="field">
          <span>Re-read #</span>
          <input
            type="number"
            min="1"
            value={readCount}
            onChange={(e) => setReadCount(e.target.value)}
            className="input"
          />
        </div>

        <div className="review-form-foot">
          <button type="button" className="btn btn-ghost btn-sm" onClick={onCancel}>
            Cancel
          </button>
          <button
            type="submit"
            className="btn btn-sm"
            disabled={saving}
          >
            {saving ? "Saving…" : "Save progress"}
          </button>
        </div>
      </form>
    </div>
  );
}
