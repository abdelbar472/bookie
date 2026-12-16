import type { Metadata } from "next";
import Link from "next/link";
import { listAuthors } from "@/lib/catalogue";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Authors",
  description:
    "Browse authors in the Bookie catalogue and explore the books they wrote in English and Arabic.",
  alternates: { canonical: "/authors" },
};

function initials(name: string) {
  return name
    .split(/[\s._-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

export default async function AuthorsPage() {
  const authors = await listAuthors({ limit: 48 }).catch(() => ({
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
        <span>Authors</span>
      </nav>

      <div className="page-head">
        <h1>Authors</h1>
        <p className="muted">
          {authors.total.toLocaleString()} {authors.total === 1 ? "author" : "authors"} in the
          catalogue. Follow the people behind the books you love.
        </p>
      </div>

      {authors.items.length > 0 ? (
        <div className="entity-grid">
          {authors.items.map((author) => (
            <Link
              key={author.id}
              className="entity-card"
              href={`/authors/${encodeURIComponent(author.slug || author.id)}`}
            >
              <span className="entity-avatar" aria-hidden="true">
                {initials(author.name) || "?"}
              </span>
              <span className="entity-body">
                <span className="entity-name">{author.name}</span>
                <span className="entity-meta">
                  {author.book_ids?.length
                    ? `${author.book_ids.length} ${author.book_ids.length === 1 ? "book" : "books"}`
                    : "Author profile"}
                  {" · "}
                  {author.language === "ar" ? "العربية" : "English"}
                </span>
                {author.bio ? <span className="entity-bio">{author.bio}</span> : null}
              </span>
            </Link>
          ))}
        </div>
      ) : (
        <div className="empty-state">
          <span className="empty-icon" aria-hidden="true">
            ◇
          </span>
          <h2>No authors yet</h2>
          <p>Author profiles appear here as soon as the catalogue resolves them.</p>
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
