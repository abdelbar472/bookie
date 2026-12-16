import type { Metadata } from "next";
import Link from "next/link";
import { listSeries } from "@/lib/catalogue";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Series",
  description:
    "Browse book series in the Bookie catalogue and read every instalment in order.",
  alternates: { canonical: "/series" },
};

function initials(name: string) {
  return name
    .split(/[\s._-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

export default async function SeriesIndexPage() {
  const series = await listSeries({ limit: 48 }).catch(() => ({
    total: 0,
    skip: 0,
    limit: 48,
    items: [],
  }));

  return (
    <div>
      <nav className="breadcrumb" aria-label="Breadcrumb">
        <Link href="/">Home</Link>
        <span className="sep">/</span>
        <span>Series</span>
      </nav>

      <div className="page-head">
        <h1>Series</h1>
        <p className="muted">
          {series.total.toLocaleString()} {series.total === 1 ? "series" : "series"} in the
          catalogue. Pick a world and read it in order.
        </p>
      </div>

      {series.items.length > 0 ? (
        <div className="entity-grid">
          {series.items.map((item) => (
            <Link
              key={item.id}
              className="entity-card"
              href={`/series/${encodeURIComponent(item.slug || item.id)}`}
            >
              <span className="entity-avatar series" aria-hidden="true">
                {initials(item.name) || "?"}
              </span>
              <span className="entity-body">
                <span className="entity-name">{item.name}</span>
                <span className="entity-meta">
                  {item.book_ids?.length
                    ? `${item.book_ids.length} ${item.book_ids.length === 1 ? "book" : "books"}`
                    : "Series profile"}
                  {" · "}
                  {item.language === "ar" ? "العربية" : "English"}
                </span>
                {item.description ? (
                  <span className="entity-bio">{item.description}</span>
                ) : null}
              </span>
            </Link>
          ))}
        </div>
      ) : (
        <div className="empty-state">
          <span className="empty-icon" aria-hidden="true">
            ◇
          </span>
          <h2>No series yet</h2>
          <p>Series appear here as soon as the catalogue resolves them.</p>
          <div className="empty-actions">
            <Link href="/books" className="btn">
              Browse books
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
