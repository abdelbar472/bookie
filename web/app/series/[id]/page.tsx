import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { catalogueFetch, getBook } from "@/lib/catalogue";
import BookCard from "@/components/book-card";

type Series = {
  id: string;
  slug: string;
  name: string;
  language: string;
  description?: string | null;
  cover_url?: string | null;
  book_ids: string[];
};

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
    const series = await catalogueFetch<Series>(
      `/api/v1/catalogue/series/${encodeURIComponent(id)}`,
    );
    return {
      title: series.name,
      description:
        series.description?.slice(0, 160) || `${series.name} book series on Bookie.`,
      alternates: { canonical: `/series/${series.slug || series.id}` },
    };
  } catch {
    return { title: "Series not found" };
  }
}

export default async function SeriesPage({ params }: Props) {
  const { id } = await params;
  const series = await catalogueFetch<Series>(
    `/api/v1/catalogue/series/${encodeURIComponent(id)}`,
  ).catch(() => null);
  if (!series) notFound();

  const bookIds = (series.book_ids || []).slice(0, 24);
  const fetched = await Promise.all(
    bookIds.map((bookId) => getBook(bookId).catch(() => null)),
  );
  const books = fetched.filter((book): book is NonNullable<typeof book> => Boolean(book));

  return (
    <div>
      <nav className="breadcrumb" aria-label="Breadcrumb">
        <Link href="/">Home</Link>
        <span className="sep">/</span>
        <Link href="/series">Series</Link>
        <span className="sep">/</span>
        <span>{series.name}</span>
      </nav>

      <header className="profile-hero">
        <div className="profile-avatar" aria-hidden="true">
          {initials(series.name) || "?"}
        </div>
        <div className="profile-info">
          <span className="eyebrow">
            Series ? {series.language === "ar" ? "???????" : "English"}
          </span>
          <h1>{series.name}</h1>
          <p className="muted">
            {series.book_ids?.length
              ? `${series.book_ids.length} ${series.book_ids.length === 1 ? "book" : "books"} in this series`
              : "Book series in the catalogue"}
          </p>
        </div>
      </header>

      <div className="detail-actions" style={{ marginTop: 0 }}>
        <Link
          href={`/books?search=${encodeURIComponent(series.name)}`}
          className="btn"
        >
          Search this series
        </Link>
        <Link href="/books" className="btn secondary">
          Browse catalogue
        </Link>
      </div>

      <section className="panel">
        <h2 className="panel-title">About this series</h2>
        <p className="prose">
          {series.description || "No description is available for this series yet."}
        </p>
      </section>

      {books.length > 0 ? (
        <section className="section" aria-labelledby="series-books">
          <div className="section-head">
            <div>
              <h2 id="series-books" className="section-title">
                Books in this series
              </h2>
              <p className="section-sub">Read in order, or jump right in.</p>
            </div>
          </div>
          <div className="book-grid">
            {books.map((book) => (
              <BookCard key={book.id} book={book} />
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}
