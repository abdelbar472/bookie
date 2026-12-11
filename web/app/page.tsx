import Link from "next/link";
import { listBooks } from "@/lib/catalogue";

export const revalidate = 300;

export default async function HomePage() {
  const data = await listBooks({ limit: 6 }).catch(() => ({
    total: 0,
    skip: 0,
    limit: 6,
    items: [],
  }));

  return (
    <div>
      <section className="hero">
        <h1>Find your next book</h1>
        <p className="muted">
          Bookie is a social book discovery platform for global English and Arabic/MENA readers.
        </p>
        <div style={{ marginTop: 20 }}>
          <Link href="/books" className="btn">Browse all books</Link>
          <Link href="/books?language=ar" className="btn secondary">Arabic catalog</Link>
        </div>
      </section>

      {data.items.length > 0 ? (
        <section style={{ marginTop: 40 }}>
          <h2>Recently added</h2>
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
          <p className="muted" style={{ marginTop: 12 }}>
            {data.items.length} of {data.total} books
          </p>
        </section>
      ) : (
        <section className="empty">
          <h2>No books yet</h2>
          <p>Catalogue is empty. Check back soon or contact the administrator.</p>
        </section>
      )}
    </div>
  );
}
