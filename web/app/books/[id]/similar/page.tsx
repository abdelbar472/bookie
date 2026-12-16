import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getBook } from "@/lib/catalogue";
import { searchSimilarBooks } from "@/lib/discovery";
import BookCard from "@/components/book-card";

type SimilarItem = {
  score: number;
  book_id: string;
  title: string;
  authors: string[];
  description?: string | null;
  language: string;
  cover_url?: string | null;
};

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const book = await getBook(id).catch(() => null);
  if (!book) return { title: "Books not found" };
  const title = `Books like ${book.title}`;
  const description = `Discover books similar to ${book.title}${book.authors?.length ? ` by ${book.authors.join(", ")}` : ""}.`;
  return {
    title,
    description,
    alternates: { canonical: `/books/${book.slug || book.id}/similar` },
    openGraph: { title, description, type: "website" },
  };
}

export default async function SimilarBooksPage({ params }: Props) {
  const { id } = await params;
  const book = await getBook(id).catch(() => null);
  if (!book) notFound();

  const query = [book.title, ...(book.authors || []).slice(0, 2), ...(book.subjects || []).slice(0, 3)]
    .filter(Boolean)
    .join(" ");
  const similar = await searchSimilarBooks(query, 12, book.language).catch(() => null);
  const items = (similar?.items || []).filter((m: SimilarItem) => m.book_id !== book.id);

  return (
    <div>
      <nav className="breadcrumb" aria-label="Breadcrumb">
        <Link href="/books">Books</Link>
        <span className="sep">/</span>
        <Link href={`/books/${encodeURIComponent(book.slug || book.id)}`}>{book.title}</Link>
        <span className="sep">/</span>
        <span>Similar books</span>
      </nav>

      <div className="page-head">
        <span className="eyebrow">Recommendations</span>
        <h1>Books like {book.title}</h1>
        <p className="muted">
          Matched by title, author and subjects using the discovery engine.
        </p>
      </div>

      {!similar ? (
        <div className="empty-state">
          <span className="empty-icon" aria-hidden="true">
            ◇
          </span>
          <h2>Recommendations are unavailable</h2>
          <p>
            The discovery service is offline right now, so we cannot compute similar
            titles. The rest of the catalogue still works.
          </p>
          <div className="empty-actions">
            <Link href={`/books/${encodeURIComponent(book.slug || book.id)}`} className="btn">
              Back to the book
            </Link>
            <Link href="/books" className="btn secondary">
              Browse all books
            </Link>
          </div>
        </div>
      ) : items.length === 0 ? (
        <div className="empty-state">
          <span className="empty-icon" aria-hidden="true">
            ◇
          </span>
          <h2>No similar books yet</h2>
          <p>
            We could not find close matches for this title. As the catalogue grows,
            recommendations will improve.
          </p>
          <div className="empty-actions">
            <Link href="/books" className="btn">
              Browse all books
            </Link>
          </div>
        </div>
      ) : (
        <div className="book-grid">
          {items.map((m) => (
            <BookCard
              key={m.book_id}
              book={{
                id: m.book_id,
                title: m.title,
                authors: m.authors,
                language: m.language,
                cover_url: m.cover_url,
              }}
            />
          ))}
        </div>
      )}
    </div>
  );
}
