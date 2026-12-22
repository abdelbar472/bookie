"use client";

import { useCallback, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/app/auth-context";

export default function GoodreadsImportPage() {
  const { user, authenticatedFetch } = useAuth();
  const [file, setFile] = useState<File | null>(null);
  const [importing, setImporting] = useState(false);
  const [imported, setImported] = useState<{
    total: number;
    imported: number;
    skipped: number;
    results: Array<{
      title: string;
      author: string;
      isbn: string | null;
      status: "imported" | "skipped" | "error";
      detail?: string;
    }>;
  } | null>(null);
  const [error, setError] = useState("");

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFile = event.target.files?.[0] || null;
    setFile(selectedFile);
    setError("");
    setImported(null);
  };

  const handleImport = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!file) return;
    setImporting(true);
    setError("");

    try {
      const formData = new FormData();
      formData.append("file", file);

      const res = await authenticatedFetch("/api/bff/core/import/goodreads", {
        method: "POST",
        body: formData,
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "Import failed");
      }

      const data = await res.json();
      setImported(data);
    } catch (err: any) {
      setError(err.message || "Import failed");
    } finally {
      setImporting(false);
    }
  };

  if (!user) {
    return (
      <div className="panel">
        <h1>Goodreads Import</h1>
        <p className="muted">
          Sign in to import your Goodreads library into Bookie.
        </p>
        <div className="profile-actions">
          <Link href="/login" className="btn">
            Sign in
          </Link>
          <Link href="/register" className="btn secondary">
            Create account
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div>
      <nav className="breadcrumb" aria-label="Breadcrumb">
        <Link href="/">Home</Link>
        <span className="sep">/</span>
        <span>Import</span>
        <span className="sep">/</span>
        <span>Goodreads</span>
      </nav>

      <div className="page-head">
        <h1>Import from Goodreads</h1>
        <p className="muted">
          Export your library from Goodreads (My Books → Import/export → Export
          library) and upload the CSV here. We’ll match books to our catalogue,
          add them to a “Goodreads Import” shelf, and carry over your ratings
          and reviews.
        </p>
      </div>

      {error ? (
        <div className="alert alert-error" role="alert">{error}</div>
      ) : null}

      <form className="panel profile-form" onSubmit={handleImport}>
        <label className="field">
          <span>Goodreads library CSV</span>
          <input
            type="file"
            accept=".csv"
            onChange={handleFileChange}
            disabled={importing}
          />
          {file && (
            <p className="form-help">
              {file.name} ({Math.round(file.size / 1024)} KB)
            </p>
          )}
        </label>
        <div className="review-form-foot">
          <button type="submit" className="btn" disabled={importing || !file}>
            {importing ? "Importing…" : "Import library"}
          </button>
        </div>
      </form>

      {imported && (
        <div className="panel">
          <h2>Import complete</h2>
          <p className="muted">
            {imported.imported} of {imported.total} books imported.
            {imported.skipped > 0 && ` ${imported.skipped} skipped.`}
          </p>

          <h3>Imported books</h3>
          <ul className="import-list">
            {imported.results
              .filter((r) => r.status === "imported")
              .map((r) => (
                <li key={`${r.title}-${r.author}`}>
                  <strong>{r.title}</strong> by {r.author}
                  {r.isbn ? ` (ISBN: {r.isbn})` : null}
                </li>
              ))}
          </ul>

          {imported.results.some((r) => r.status === "skipped") && (
            <div>
              <h3>Skipped books</h3>
              <ul className="import-list">
                {imported.results
                  .filter((r) => r.status === "skipped")
                  .map((r) => (
                    <li key={`${r.title}-${r.author}`}>
                      <strong>{r.title}</strong> by {r.author}{" "}
                      <span className="muted">— {r.detail}</span>
                    </li>
                  ))}
              </ul>
            </div>
          )}

          <div className="review-form-foot">
            <Link href="/books" className="btn">
              Browse catalogue
            </Link>
            <Link href="/profile" className="btn secondary">
              Go to your profile
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
