import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { catalogueFetch, getBook, searchBooks, type Author } from "@/lib/catalogue";
import { coreFetch } from "@/lib/core";
import BookCard from "@/components/book-card";

type Props = { params: Promise<{ id: string }> };

function initials(name: string) {
  return name
    .split(/[\s._-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  try {
    const author = await catalogueFetch<Author>(
      `/api/v1/catalogue/authors/${encodeURIComponent(id)}`,
    );
    return {
      title: author.name,
      description:
        author.bio?.slice(0, 160) || `Books and profile for ${author.name} on Bookie.`,
      alternates: { canonical: `/authors/${author.slug || author.id}` },
    };
  } catch {
    return { title: "Author not found" };
  }
}

export default async function AuthorPage({ params }: Props) {
  const { id } = await params;
  const decoded = decodeURIComponent(id);
  const author = await catalogueFetch<Author>(
    `/api/v1/catalogue/authors/${encodeURIComponent(decoded)}`,
  ).catch(() => null);

  // Synthetic fallback: if no author record exists, build a profile from books by name.
  if (!author) {
    // The route id is a slug like "louise-ross-05fb5712". Strip the trailing
    // 8-char hex id tail to recover the author name for matching books.
    const slugName = decoded.replace(/-[0-9a-f]{8}$/, '');
    const displayName = slugName
      .split("-")
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
      .join(" ");
    const byName = await searchBooks(slugName, 24).catch(() => ({ total: 0, items: [] as any[] }));
    const books = (byName.items || []).filter((b: any) =>
      (b.authors || []).some(
        (n: string) =>
          n.toLowerCase() === slugName.toLowerCase() ||
          n.toLowerCase().includes(slugName.toLowerCase()) ||
          n.toLowerCase().replace(/-/g, " ").includes(slugName.replace(/-/g, " ")),
      ),
    );
    const name = displayName;
    const bookRatings = await Promise.all(
      books.map(async (book: any) => {
        const isbn = book.isbn13 || book.isbn10 || book.id;
        try {
          const stats = await coreFetch<any>(`/api/v1/social/books/${encodeURIComponent(isbn)}/stats`);
          return { isbn, rating: stats.avg_rating ?? null };
        } catch {}
        return { isbn, rating: null };
      }),
    );
    const ratingByIsbn = new Map(bookRatings.map((r: any) => [r.isbn, r.rating]));
    return (
      <div>
        <nav className="breadcrumb" aria-label="Breadcrumb">
          <Link href="/">Home</Link>
          <span className="sep">/</span>
          <Link href="/authors">Authors</Link>
          <span className="sep">/</span>
          <span>{name}</span>
        </nav>

        <header className="profile-hero">
          <div className="profile-avatar" aria-hidden="true">
            {initials(name) || "?"}
          </div>
          <div className="profile-info">
            <span className="eyebrow">Author</span>
            <h1>{name}</h1>
            <p className="muted">
              {books.length
                ? `${books.length} ${books.length === 1 ? "book" : "books"} in the catalogue`
                : "Profile from the global catalogue"}
            </p>
          </div>
        </header>

        <div className="detail-actions" style={{ marginTop: 0 }}>
          <Link href={`/books?search=${encodeURIComponent(name)}`} className="btn">
            Find more by {name}
          </Link>
        </div>

        <section className="panel">
          <h2 className="panel-title">Biography</h2>
          <p className="prose">No biography is available for this author yet.</p>
        </section>

        {books.length > 0 ? (
          <section className="section" aria-labelledby="author-books">
            <div className="section-head">
              <div>
                <h2 id="author-books" className="section-title">Books by {name}</h2>
                <p className="section-sub">From the Bookie catalogue.</p>
              </div>
            </div>
            <div className="book-grid">
              {books.map((book: any) => {
                const isbn = book.isbn13 || book.isbn10 || book.id;
                const rating = ratingByIsbn.get(isbn);
                return <BookCard key={book.id} book={{ ...book, rating }} />;
              })}
            </div>
          </section>
        ) : null}

        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify({
              "@context": "https://schema.org",
              "@type": "Person",
              name,
              url: `${(process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000").replace(/\/$/, "")}/authors/${encodeURIComponent(decoded)}`,
              ...(books.length > 0 && {
                works: books.map((book: any) => ({
                  "@type": "Book",
                  url: `${(process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000").replace(/\/$/, "")}/books/${encodeURIComponent(book.slug || book.id)}`,
                })),
              }),
            }),
          }}
        />
      </div>
    );
  }

  const bookIds = (author.book_ids || []).slice(0, 24);
  const fetched = await Promise.all(
    bookIds.map((bookId) => getBook(bookId).catch(() => null)),
  );
  const books = fetched.filter((book): book is NonNullable<typeof book> => Boolean(book));

  // Fetch ratings for each book
  const bookRatings = await Promise.all(
    books.map(async (book) => {
      const isbn = book.isbn13 || book.isbn10 || book.id;
      try {
        const stats = await coreFetch<any>(`/api/v1/social/books/${encodeURIComponent(isbn)}/stats`);
        return { isbn, rating: stats.avg_rating ?? null };
      } catch {
        // ignore errors
      }
      return { isbn, rating: null };
    }),
  );
  const ratingByIsbn = new Map(bookRatings.map((r) => [r.isbn, r.rating]));

  return (
    <div>
      <nav className="breadcrumb" aria-label="Breadcrumb">
        <Link href="/">Home</Link>
        <span className="sep">/</span>
        <Link href="/authors">Authors</Link>
        <span className="sep">/</span>
        <span>{author.name}</span>
      </nav>

      <header className="profile-hero">
        {author.cover_url ? (
          <img
            src={author.cover_url}
            alt={`${author.name} portrait`}
            className="profile-avatar"
            loading="lazy"
          />
        ) : (
          <div className="profile-avatar" aria-hidden="true">
            {initials(author.name) || "?"}
          </div>
        )}
        <div className="profile-info">
          <span className="eyebrow">
            Author · {author.language === "ar" ? "العربية" : "English"}
          </span>
          <h1>{author.name}</h1>
          <div className="profile-meta">
            {(author.birth_date || author.death_date) && (
              <span className="profile-dates">
                {author.birth_date && <span>{author.birth_date}</span>}
                {author.birth_date && author.death_date && " – "}
                {author.death_date && <span>{author.death_date}</span>}
              </span>
            )}
          </div>
          <p className="muted">
            {author.book_ids?.length
              ? `${author.book_ids.length} ${author.book_ids.length === 1 ? "book" : "books"} in the catalogue`
              : "Profile from the global catalogue"}
          </p>
        </div>
      </header>

      <div className="detail-actions" style={{ marginTop: 0 }}>
        <Link
          href={`/books?search=${encodeURIComponent(author.name)}`}
          className="btn"
        >
          Find more by {author.name}
        </Link>
        {author.wikipedia_url ? (
          <a
            href={author.wikipedia_url}
            target="_blank"
            rel="noreferrer"
            className="btn secondary"
          >
            Wikipedia ↗
          </a>
        ) : null}
        {author.openlibrary_url ? (
          <a
            href={author.openlibrary_url}
            target="_blank"
            rel="noreferrer"
            className="btn secondary"
          >
            Open Library ↗
          </a>
        ) : null}
      </div>

      {author.bio ? (
        <section className="panel">
          <h2 className="panel-title">Biography</h2>
          <p className="profile-bio">{author.bio}</p>
          <p className="muted" style={{ fontSize: 12, marginTop: 10 }}>
            Biography sourced from external references.{" "}
            {author.wikipedia_url && (
              <a
                href={author.wikipedia_url}
                target="_blank"
                rel="noreferrer"
                className="author-link"
              >
                View on Wikipedia ↗
              </a>
            )}
            {author.wikipedia_url && author.openlibrary_url && " · "}
            {author.openlibrary_url && (
              <a
                href={author.openlibrary_url}
                target="_blank"
                rel="noreferrer"
                className="author-link"
              >
                View on Open Library ↗
              </a>
            )}
          </p>
        </section>
      ) : (
        <section className="panel">
          <h2 className="panel-title">Biography</h2>
          <p className="prose">No biography is available for this author yet.</p>
        </section>
      )}

      {books.length > 0 ? (
        <section className="section" aria-labelledby="author-books">
          <div className="section-head">
            <div>
              <h2 id="author-books" className="section-title">
                Books by {author.name}
              </h2>
              <p className="section-sub">From the Bookie catalogue.</p>
            </div>
          </div>
          <div className="book-grid">
            {books.map((book) => {
              const isbn = book.isbn13 || book.isbn10 || book.id;
              const rating = ratingByIsbn.get(isbn);
              return (
                <BookCard key={book.id} book={{ ...book, rating }} />
              );
            })}
          </div>
        </section>
      ) : null}

      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify({
            "@context": "https://schema.org",
            "@type": "Person",
            name: author.name,
            url: `${(process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000").replace(/\/$/, "")}/authors/${encodeURIComponent(author.slug || author.id)}`,
            ...(author.bio && { description: author.bio }),
            ...(author.birth_date && { birthDate: author.birth_date }),
            ...(author.death_date && { deathDate: author.death_date }),
            ...(author.wikipedia_url && { sameAs: [author.wikipedia_url] }),
            ...(author.openlibrary_url && {
              sameAs: [
                ...(author.wikipedia_url ? [author.wikipedia_url] : []),
                author.openlibrary_url,
              ],
            }),
            ...(author.book_ids?.length && {
              works: author.book_ids.map((bid: string) => ({
                "@type": "Book",
                url: `${(process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000").replace(/\/$/, "")}/books/${encodeURIComponent(bid)}`,
              })),
            }),
          }),
        }}
      />
    </div>
  );
}
