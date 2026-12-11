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

  const totalPages = Math.ceil(data.total / limit);
  const hasPrev = page > 1;
  const hasNext = page < totalPages;

  return (
    <div>
      <h1>Books</h1>
      <p className="muted">Browse the catalogue. Filter by language:{' '}
        <Link href="/books?language=en">English</Link>{' '}·{' '}
        <Link href="/books?language=ar">Arabic</Link>{' '}·{' '}
        <Link href="/books">All</Link>
      </p>

      {data.items.length === 0 ? (
        <section className="empty">
          <h2>No books found</h2>
          <p>{language ? `No {language === "ar" ? "Arabic" : "English"} books in the catalogue yet.` : "The catalogue is empty."}</p>
          <p><Link href="/books">Browse all books</Link></p>
        </section>
      ) : (
        <>
          <div className="grid">
            {data.items.map((book) => (
              <article key={book.id} className="card" role="listitem">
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
                <span className="pill">{book.language === "ar" ? "Arabic" : "English"}</span>
              </article>
            ))}
          </div>
          <div className="pagination">
            <span className="muted">Showing {data.skip + 1}–{Math.min(data.skip + data.items.length, data.total)} of {data.total}</span>
            <div style={{ display: "flex", gap: 8 }}>
              {hasPrev ? (
                <Link href={`/books?language=${language || ""}&page=${page - 1}`} className="btn secondary">← Prev</Link>
              ) : (
                <span className="btn secondary disabled">← Prev</span>
              )}
              {hasNext ? (
                <Link href={`/books?language=${language || ""}&page=${page + 1}`} className="btn secondary">Next →</Link>
              ) : (
                <span className="btn secondary disabled">Next →</span>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
