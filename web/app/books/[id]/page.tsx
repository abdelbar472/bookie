import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getBook, listAuthors, listSeries } from "@/lib/catalogue";
import type { Shelf } from "@/lib/social";
import { BookCover } from "@/components/book-card";
import BookInteractions from "@/components/book-interactions";
import { EditionBadge } from "@/components/edition-badge";
import { QuoteEditor } from "@/components/quote-editor";
import { ReadingProgressTracker } from "@/components/reading-progress-tracker";
import { Recommendations } from "@/components/recommendations";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  try {
    const book = await getBook(id);
    const title = book.title;
    const description =
      book.description?.slice(0, 160) ||
      `${book.title}${book.authors?.length ? ` by ${book.authors.join(", ")}` : ""}`;
    const url = `/books/${book.slug || book.id}`;
    return {
      title,
      description,
      alternates: { canonical: url },
      openGraph: {
        title,
        description,
        type: "book",
        url,
        images: book.cover_url ? [{ url: book.cover_url }] : [],
        locale: book.language === "ar" ? "ar" : "en_US",
      },
      twitter: {
        card: book.cover_url ? "summary_large_image" : "summary",
        title,
        description,
        images: book.cover_url ? [book.cover_url] : [],
      },
    };
  } catch {
    return { title: "Book not found" };
  }
}

function formatDate(value?: string | null) {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat("en", {
    year: "numeric",
    month: "short",
    day: "numeric",
  }).format(date);
}

export default async function BookPage({ params }: Props) {
  const { id } = await params;
  const book = await getBook(id).catch(() => null);
  if (!book) notFound();

  const [bookAuthors, bookSeries, publicShelves] = await Promise.all([
    listAuthors({ limit: 10, bookId: book.id }).catch(() => ({
      total: 0,
      skip: 0,
      limit: 10,
      items: [],
    })),
    listSeries({ limit: 10, bookId: book.id }).catch(() => ({
      total: 0,
      skip: 0,
      limit: 10,
      items: [],
    })),
    (async () => {
      const isbn = book.isbn13 || book.isbn10 || book.id;
      try {
        const res = await fetch(
          `${process.env.CORE_API_URL || "http://127.0.0.1:8000"}/api/v1/social/books/${encodeURIComponent(isbn)}/shelves/public`,
          { cache: "no-store" },
        );
        if (res.ok) return (await res.json()) as Shelf[];
      } catch {}
      return [] as Shelf[];
    })(),
  ]);
  const authorByName = new Map(
    bookAuthors.items.map((author) => [author.name.toLowerCase(), author] as const),
  );
  // Fallback: resolve author names not matched by bookId
  const unresolved = (book.authors || []).filter((name) => !authorByName.has(name.toLowerCase()));
  if (unresolved.length > 0) {
    const lookups = await Promise.all(
      unresolved.map((name) =>
        listAuthors({ limit: 5, search: name }).catch(() => ({ total: 0, skip: 0, limit: 5, items: [] })),
      ),
    );
    for (const res of lookups) {
      for (const a of res.items) {
        authorByName.set(a.name.toLowerCase(), a);
      }
    }
  }
  const matchedSeries = bookSeries.items[0];

  const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000").replace(/\/$/, "");
  const bookUrl = `${siteUrl}/books/${encodeURIComponent(book.slug || book.id)}`;
  const isbn = book.isbn13 || book.isbn10 || book.id;

  // Fetch social stats for AggregateRating schema
  let avgRating: number | null = null;
  let ratingCount: number | null = null;
  try {
    const statsRes = await fetch(
      `${process.env.CORE_API_URL || "http://127.0.0.1:8000"}/api/v1/social/books/${encodeURIComponent(isbn)}/stats`,
      { cache: "no-store" },
    );
    if (statsRes.ok) {
      const stats = await statsRes.json();
      avgRating = stats.avg_rating ?? null;
      ratingCount = stats.rating_count ?? null;
    }
  } catch {}

  // Build author JSON-LD with links to author pages
  const authorJsonLd = (book.authors || []).map((name, index) => {
    const author = authorByName.get(name.toLowerCase());
    const authorUrl = author
      ? `${siteUrl}/authors/${encodeURIComponent(author.slug || author.id)}`
      : `${siteUrl}/authors/${encodeURIComponent(name)}`;
    return {
      "@type": "Person",
      name,
      url: authorUrl,
    };
  });

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Book",
    name: book.title,
    description: book.description || undefined,
    image: book.cover_url || undefined,
    inLanguage: book.language,
    isbn: book.isbn13 || book.isbn10 || undefined,
    datePublished: book.published_year ? String(book.published_year) : undefined,
    author: authorJsonLd,
    url: bookUrl,
    ...(avgRating != null && {
      aggregateRating: {
        "@type": "AggregateRating",
        ratingValue: avgRating,
        ratingCount: ratingCount ?? 0,
        bestRating: 5,
        worstRating: 0.5,
      },
    }),
    ...(matchedSeries && {
      isPartOf: {
        "@type": "BookSeries",
        name: matchedSeries.name,
      },
    }),
  };

  const added = formatDate(book.created_at);

  return (
    <div className="detail-page">
      {book.cover_url ? (
        <div
          className="detail-backdrop"
          aria-hidden="true"
          style={{ backgroundImage: `url(${book.cover_url})` }}
        />
      ) : null}

      <nav className="breadcrumb" aria-label="Breadcrumb">
        <Link href="/">Home</Link>
        <span className="sep">/</span>
        <Link href="/books">Books</Link>
        <span className="sep">/</span>
        <span>{book.title}</span>
      </nav>

      <div className="detail-grid">
        <div className="detail-cover">
          <BookCover book={book} />
        </div>

        <div className="detail-body">
          <div className="detail-badges">
            <span className="pill">{book.language === "ar" ? "العربية" : "English"}</span>
            {book.published_year ? <span className="pill">{book.published_year}</span> : null}
            <EditionBadge isbn={book.isbn13 || book.isbn10 || book.id} />
            {book.subjects?.length ? (
              <span className="pill">
                {book.subjects.length} {book.subjects.length === 1 ? "subject" : "subjects"}
              </span>
            ) : null}
          </div>

          <h1 className="detail-title">{book.title}</h1>
          <p className="detail-authors">
            {book.authors?.length
              ? book.authors.map((name, index) => {
                  const author = authorByName.get(name.toLowerCase());
                  const href = author
                    ? `/authors/${encodeURIComponent(author.slug || author.id)}`
                    : `/authors/${encodeURIComponent(name)}`;
                  return (
                    <span key={`${name}-${index}`}>
                      {index > 0 ? ", " : ""}
                      <Link href={href} className="author-link">
                        {name}
                      </Link>
                    </span>
                  );
                })
              : "Unknown author"}
          </p>
          {matchedSeries ? (
            <p className="detail-authors">
              Series:{" "}
              <Link
                href={`/series/${encodeURIComponent(matchedSeries.slug || matchedSeries.id)}`}
              >
                {matchedSeries.name}
              </Link>
            </p>
          ) : book.series?.name ? (
            <p className="detail-authors">Series: {book.series.name}</p>
          ) : null}

          <div className="detail-actions">
            <Link
              href={`/books/${encodeURIComponent(book.slug || book.id)}/similar`}
              className="btn"
            >
              Books like this →
            </Link>
            <a href="#book-interactions" className="btn secondary">
              Rate &amp; review
            </a>
            <a
              href={`/share/reading-card?type=book-finish&title=${encodeURIComponent(book.title)}&bookId=${encodeURIComponent(book.slug || book.id)}&author=${encodeURIComponent(book.authors?.join(", ") || "")}&cover=${encodeURIComponent(book.cover_url || "")}&isbn=${encodeURIComponent(book.isbn13 || book.isbn10 || "")}&rating=${book.rating ?? ""}`}
              className="btn secondary"
            >
              Share card →
            </a>
            <Link href="/books" className="btn secondary">
              Browse catalogue
            </Link>
          </div>

          <section className="panel">
            <h2 className="panel-title">About this book</h2>
            <p className="prose">
              {book.description || "No description is available for this title yet."}
            </p>
          </section>

          {book.subjects?.length ? (
            <section className="panel">
              <h2 className="panel-title">Subjects</h2>
              <div className="chip-list">
                {book.subjects.slice(0, 12).map((subject) => (
                  <Link
                    key={subject}
                    href={`/books?search=${encodeURIComponent(subject)}`}
                    className="chip"
                  >
                    {subject}
                  </Link>
                ))}
              </div>
            </section>
          ) : null}

          <section className="panel">
            <h2 className="panel-title">Details</h2>
            <div className="meta-grid">
              <div className="meta-item">
                <span className="meta-label">Language</span>
                <span className="meta-value">
                  {book.language === "ar" ? "Arabic" : "English"}
                </span>
              </div>
              {book.publisher ? (
                <div className="meta-item">
                  <span className="meta-label">Publisher</span>
                  <span className="meta-value">{book.publisher}</span>
                </div>
              ) : null}
              {book.published_year ? (
                <div className="meta-item">
                  <span className="meta-label">Published</span>
                  <span className="meta-value">{book.published_year}</span>
                </div>
              ) : null}
              {book.page_count ? (
                <div className="meta-item">
                  <span className="meta-label">Pages</span>
                  <span className="meta-value">{book.page_count}</span>
                </div>
              ) : null}
              {book.isbn13 ? (
                <div className="meta-item">
                  <span className="meta-label">ISBN-13</span>
                  <span className="meta-value">{book.isbn13}</span>
                </div>
              ) : null}
              {book.isbn10 ? (
                <div className="meta-item">
                  <span className="meta-label">ISBN-10</span>
                  <span className="meta-value">{book.isbn10}</span>
                </div>
              ) : null}
              {added ? (
                <div className="meta-item">
                  <span className="meta-label">Added</span>
                  <span className="meta-value">{added}</span>
                </div>
              ) : null}
            </div>
          </section>

          {publicShelves.length > 0 ? (
            <section className="panel">
              <h2 className="panel-title">Public shelves</h2>
              <p className="section-sub">
                Other readers have added this book to {publicShelves.length} public shelf{
                  publicShelves.length === 1 ? "" : "s"
                }.
              </p>
              <div className="book-grid" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(180px, 1fr))" }}>
                {publicShelves.map((shelf) => (
                  <a
                    key={shelf.id}
                    href={`/shelves/${shelf.id}`}
                    className="book-card"
                    aria-label={shelf.name}
                  >
                    <div className="book-info">
                      <h3 className="book-title">{shelf.name}</h3>
                      <span className="book-author">
                        {shelf.visibility === "public" ? "Public" : "Private"}
                      </span>
                    </div>
                  </a>
                ))}
              </div>
            </section>
          ) : null}

          <ReadingProgressTracker isbn={book.isbn13 || book.isbn10 || book.id} />

          <BookInteractions
            bookRef={book.isbn13 || book.isbn10 || book.id}
            bookTitle={book.title}
            bookId={book.slug || book.id}
            bookIsbn={book.isbn13 || book.isbn10 || ""}
            bookAuthor={book.authors?.join(", ") || ""}
            bookCover={book.cover_url || ""}
          />

          <QuoteEditor isbn={book.isbn13 || book.isbn10 || book.id} />

          <Recommendations
            isbn={book.isbn13 || book.isbn10 || book.id}
            title={book.title}
          />

          {book.url ? (
            <p style={{ marginTop: 18 }}>
              <a href={book.url} target="_blank" rel="noreferrer" className="section-link">
                View original source →
              </a>
            </p>
          ) : null}
        </div>
      </div>

      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
    </div>
  );
}
