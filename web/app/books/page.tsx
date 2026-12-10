import Link from "next/link";
import { listBooks } from "@/lib/catalogue";

export const revalidate = 300;

export default async function BooksPage({
  searchParams,
}: {
  searchParams: Promise<{ language?: string; page?: string }>;
}) {
  const sp = await searchParams;
  const language = sp.language;
  const page = Math.max(1, Number(sp.page || "1"));
  const limit = 24;
  const skip = (page - 1) * limit;
  const data = await listBooks({ limit, skip, language }).catch(() => ({
    total: 0,
    skip,
    limit,
    items: [],
  }));

  return (
    <div>
      <h1>Books</h1>
      <p className="muted">Browse the catalogue. Filter by language: <Link href="/books?language=en">English</Link> · <Link href="/books?language=ar">Arabic</Link> · <Link href="/books">All</Link></p>
      <div className="grid">
        {data.items.map((book) => (
          <article key={book.id} className="card">
            {book.cover_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img className="cover" src={book.cover_url} alt={book.title} loading="lazy" />
            ) : (
              <div className="cover" />
            )}
            <h2 style={{ fontSize: 18, margin: "10px 0 4px" }}>
              <Link href={`/books/${encodeURIComponent(book.slug || book.id)}`}>{book.title}</Link>
            </h2>
            <p className="meta">{book.authors?.slice(0, 2).join(", ") || "Unknown author"}</p>
            <span className="pill">{book.language || "en"}</span>
          </article>
        ))}
      </div>
      <p className="muted" style={{ marginTop: 20 }}>
        Showing {data.items.length} of {data.total} books.
      </p>
    </div>
  );
}
