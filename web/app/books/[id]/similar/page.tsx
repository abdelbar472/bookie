import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getBook } from "@/lib/catalogue";
import { searchSimilarBooks } from "@/lib/discovery";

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
  const items = (similar?.items || []).filter((m) => m.book?.id !== book.id);

  return (
    <div>
      <p className="meta"><Link href={`/books/${encodeURIComponent(book.slug || book.id)}`}>← Back to {book.title}</Link></p>
      <h1>Books like {book.title}</h1>
      <p className="muted">Similar books based on title, author, and subjects.</p>
      {!similar ? (
        <p className="muted">Recommendations are unavailable right now (discovery service offline).</p>
      ) : items.length === 0 ? (
        <p className="muted">No similar books found yet.</p>
      ) : (
        <div className="grid">
          {items.map((m) => (
            <article key={m.book.id} className="card">
              {m.book.cover_url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img className="cover" src={m.book.cover_url} alt={m.book.title} loading="lazy" />
              ) : <div className="cover" />}
              <h2 style={{ fontSize: 18, margin: "10px 0 4px" }}>
                <Link href={`/books/${encodeURIComponent(m.book.id)}`}>{m.book.title}</Link>
              </h2>
              <p className="meta">{m.book.authors?.slice(0, 2).join(", ") || "Unknown author"}</p>
              <span className="pill">{m.book.language || "en"}</span>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
