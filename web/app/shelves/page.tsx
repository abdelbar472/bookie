import type { Metadata } from "next";
import Link from "next/link";
import type { Shelf } from "@/lib/social";

const CORE_API_URL = (process.env.CORE_API_URL || "http://127.0.0.1:8000").replace(/\/$/, "");

export const metadata: Metadata = {
  title: "Public shelves",
  description: "Browse public book shelves shared by Bookie readers.",
};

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
        <h1>Public shelves</h1>
        <p className="muted">
          Curated reading lists shared by the Bookie community. Sign in to manage your own shelves.
        </p>
      </header>

      {shelves.length ? (
        <div className="shelves-list">
          {shelves.map((shelf) => (
            <div key={shelf.id} className="shelf-card">
              <div className="shelf-info">
                <div className="shelf-header">
                  <h3 className="shelf-title">{shelf.name}</h3>
                  <span className="shelf-pill">Public</span>
                </div>
                <div className="shelf-meta">
                  Created {new Intl.DateTimeFormat("en", { year: "numeric", month: "short", day: "numeric" }).format(new Date(shelf.created_at))}
                </div>
              </div>
              <div className="shelf-actions">
                <Link href={`/shelves/${shelf.id}`} className="btn btn-ghost btn-sm">
                  View shelf →
                </Link>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <section className="panel">
          <span className="empty-icon" aria-hidden="true">📚</span>
          <h2>No public shelves yet</h2>
          <p className="muted">
            Readers can make shelves public from their profile to share them here.
          </p>
          <div className="profile-actions">
            <Link href="/profile" className="btn">Your profile</Link>
            <Link href="/books" className="btn secondary">Browse books</Link>
          </div>
        </section>
      )}
    </div>
  );
}
