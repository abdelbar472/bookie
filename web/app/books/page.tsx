import Link from "next/link";
import type { Metadata } from "next";
import { listBooks, searchBooks } from "@/lib/catalogue";
import BookCard from "@/components/book-card";
import SearchForm from "@/components/search-form";

export const revalidate = 300;

export const metadata: Metadata = {
  title: "Browse books",
  description:
    "Browse the full Bookie catalogue. Filter by English or Arabic and search by title, author or ISBN.",
  alternates: { canonical: "/books" },
};

const LANGUAGES = [
  { key: "", label: "All books" },
  { key: "en", label: "English" },
  { key: "ar", label: "العربية" },
];

export default async function BooksPage({
  searchParams,
}: {
  searchParams: Promise<{ language?: string; page?: string; search?: string }>;
}) {
  const sp = await searchParams;
  const language = sp.language || undefined;
  const search = sp.search?.trim() || "";
  const page = Math.max(1, Number(sp.page || "1") || 1);
  const limit = 24;
  const skip = (page - 1) * limit;

  const [listData, searchData] = await Promise.all([
    search
      ? Promise.resolve(null)
      : listBooks({ limit, skip, language }).catch(() => ({
          total: 0,
          skip,
          limit,
          items: [],
        })),
    search ? searchBooks(search, limit).catch(() => null) : Promise.resolve(null),
  ]);

  const items = search ? searchData?.items ?? [] : listData?.items ?? [];
  const total = search ? searchData?.total ?? 0 : listData?.total ?? 0;
  const totalPages = search ? 1 : Math.ceil(total / limit);
  const hasPrev = page > 1;
  const hasNext = page < totalPages;

  function pageHref(target: number) {
    const q = new URLSearchParams();
    if (language) q.set("language", language);
    if (target > 1) q.set("page", String(target));
    const qs = q.toString();
    return qs ? `/books?${qs}` : "/books";
  }

  const showError = search && !searchData;

  return (
    <div>
      <div className="page-head">
        <div className="page-head-row">
          <div>
            <span className="eyebrow">Catalogue</span>
            <h1>{search ? "Search results" : "All books"}</h1>
            <p className="muted">
              {search
                ? `Looking for “${search}” across the catalogue.`
                : "Browse every title, filtered by language."}
            </p>
          </div>
          {search ? (
            <Link href="/books" className="btn secondary btn-sm">
              Clear search
            </Link>
          ) : null}
        </div>
      </div>

      <div className="filter-bar">
        <div className="filter-search">
          <SearchForm
            defaultValue={search}
            placeholder="Search by title, author or ISBN…"
          />
        </div>

        <div className="chip-row" role="group" aria-label="Filter by language">
          {LANGUAGES.map((option) => {
            const active = (language || "") === option.key && !search;
            const href = option.key
              ? `/books?language=${option.key}`
              : "/books";
            return (
              <Link
                key={option.key || "all"}
                href={href}
                className={`chip${active ? " active" : ""}`}
              >
                {option.label}
              </Link>
            );
          })}
        </div>
      </div>

      {showError ? (
        <div className="empty-state">
          <span className="empty-icon" aria-hidden="true">
            !
          </span>
          <h2>Search is unavailable right now</h2>
          <p>
            The catalogue service could not complete this search. Please try again in a
            moment, or browse the collection instead.
          </p>
          <div className="empty-actions">
            <Link href="/books" className="btn">
              Browse all books
            </Link>
          </div>
        </div>
      ) : items.length === 0 ? (
        <div className="empty-state">
          <span className="empty-icon" aria-hidden="true">
            ◇
          </span>
          <h2>{search ? "No matches found" : "No books here yet"}</h2>
          <p>
            {search
              ? `We could not find anything for “${search}”. Try a different title, author or ISBN.`
              : language
                ? `No ${language === "ar" ? "Arabic" : "English"} books in the catalogue yet.`
                : "The catalogue is empty. Check back soon."}
          </p>
          <div className="empty-actions">
            {search ? (
              <Link href="/books" className="btn secondary">
                Browse all books
              </Link>
            ) : (
              <Link href="/books" className="btn">
                Refresh catalogue
              </Link>
            )}
          </div>
        </div>
      ) : (
        <>
          <p className="count-label" style={{ marginBottom: 18 }}>
            {search
              ? `${total.toLocaleString()} ${total === 1 ? "result" : "results"} for “${search}”`
              : `Showing ${listData!.skip + 1}–${Math.min(
                  listData!.skip + items.length,
                  total,
                )} of ${total.toLocaleString()} books`}
          </p>

          <div className="book-grid">
            {items.map((book) => (
              <BookCard key={book.id || book.slug} book={book} />
            ))}
          </div>

          {!search && totalPages > 1 ? (
            <div className="pagination">
              <span className="pagination-info">
                Page {page} of {totalPages}
              </span>
              <div className="pagination-controls">
                {hasPrev ? (
                  <Link href={pageHref(page - 1)} className="btn secondary btn-sm">
                    ← Prev
                  </Link>
                ) : (
                  <span className="btn secondary btn-sm disabled">← Prev</span>
                )}
                {hasNext ? (
                  <Link href={pageHref(page + 1)} className="btn secondary btn-sm">
                    Next →
                  </Link>
                ) : (
                  <span className="btn secondary btn-sm disabled">Next →</span>
                )}
              </div>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}
