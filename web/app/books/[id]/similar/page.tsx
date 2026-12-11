import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getBook } from "@/lib/catalogue";
import { searchSimilarBooks } from "@/lib/discovery";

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
      <p className="meta"><Link href={`/books/${encodeURIComponent(book.slug || book.id)}`}>&larr; Back to {book.title}</Link></p>
      <h1>Books like {book.title}</h1>
      <p className="muted">Similar books based on title, author, and subjects.</p>
      {!similar ? (
        <section className="empty">
          <h2>Recommendations unavailable</h2>
          <p>The discovery service is offline right now.</p>
        </section>
      ) : items.length === 0 ? (
        <section className="empty">
          <h2>No similar books found</h2>
          <p>We couldn't find similar books for this title yet.</p>
        </section>
      ) : (
        <div className="grid">
          {items.map((m) => (
            <article key={m.book_id} className="card" role="listitem">
              {m.cover_url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img className="cover" src={m.cover_url} alt={m.title} loading="lazy" />
              ) : (
                <div className="cover" />
              )}
              <h2 style={{ fontSize: 18, margin: "10px 0 4px" }}>
                <Link href={`/books/${encodeURIComponent(m.book_id)}`}>{m.title}</Link>
              </h2>
              <p className="meta">{m.authors?.slice(0, 2).join(", ") || "Unknown author"}</p>
              <span className="pill">{m.language || "en"}</span>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
