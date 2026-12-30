import type { Metadata } from "next";
import Link from "next/link";
import type { Shelf } from "@/lib/social";

const CORE_API_URL = (process.env.CORE_API_URL || "http://127.0.0.1:8000").replace(/\/$/, "");

export const metadata: Metadata = {
  title: "Public shelves",
  description: "Browse public book shelves shared by Bookie readers.",
};

function formatDate(value: string): string {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat("en", { year: "numeric", month: "short", day: "numeric" }).format(d);
}

export default async function ShelvesPage() {
  let shelves: Shelf[] = [];
  try {
    const res = await fetch(`${CORE_API_URL}/api/v1/social/shelves/public?limit=50`, {
      cache: "no-store",
    });
    if (res.ok) shelves = (await res.json()) as Shelf[];
  } catch {
    // keep an empty list on upstream failure
  }

  return (
    <div className="detail-page">
      <nav className="breadcrumb" aria-label="Breadcrumb">
        <Link href="/">Home</Link>
        <span className="sep">/</span>
        <span>Shelves</span>
      </nav>

      <header className="page-head">
        <p className="eyebrow">Community</p>
        <h1>Public shelves</h1>
        <p className="muted">
          Reading lists shared by Bookie readers. Create your own shelf and make it public to show up here.
        </p>
      </header>

      {shelves.length ? (
        <div className="shelves-list">
          {shelves.map((shelf) => {
            const initial = shelf.name.trim().slice(0, 1).toUpperCase() || "S";
            return (
              <Link key={shelf.id} href={`/shelves/${shelf.id}`} className="shelf-card shelf-card-link">
                <div className="shelf-card-icon" aria-hidden="true">
                  <span>{initial}</span>
                </div>
                <div className="shelf-info">
                  <div className="shelf-header">
                    <h3 className="shelf-title">{shelf.name}</h3>
                    <span className="shelf-pill">Public</span>
                  </div>
                  <div className="shelf-meta">
                    Created {formatDate(shelf.created_at)}
                  </div>
                </div>
                <div className="shelf-actions">
                  <span className="btn btn-ghost btn-sm shelf-card-cta">
                    View shelf
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></svg>
                  </span>
                </div>
              </Link>
            );
          })}
        </div>
      ) : (
        <section className="panel shelf-state-card">
          <span className="empty-icon" aria-hidden="true">
            <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="m16 6 4 14"/><path d="M12 6v14"/><path d="M8 8v12"/><path d="M4 4v16"/></svg>
          </span>
          <h2 className="shelf-state-title">No public shelves yet</h2>
          <p className="muted" style={{ maxWidth: 420, margin: "0 auto" }}>
            When readers make their shelves public, they&apos;ll appear here for everyone to explore.
          </p>
          <div className="profile-actions" style={{ justifyContent: "center", marginBottom: 0 }}>
            <Link href="/profile" className="btn">Go to your profile</Link>
            <Link href="/books" className="btn secondary">Browse books</Link>
          </div>
        </section>
      )}
    </div>
  );
}
