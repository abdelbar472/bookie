import Link from "next/link";
import { listAuthors, listBooks, listSeries } from "@/lib/catalogue";
import BookCard, { BookCover } from "@/components/book-card";
import SearchForm from "@/components/search-form";
import { Recommendations } from "@/components/recommendations";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const [recent, arabic, english, authors, series] = await Promise.all([
    listBooks({ limit: 12 }).catch(() => ({ total: 0, skip: 0, limit: 12, items: [] })),
    listBooks({ limit: 6, language: "ar" }).catch(() => ({ total: 0, skip: 0, limit: 6, items: [] })),
    listBooks({ limit: 1, language: "en" }).catch(() => ({ total: 0, skip: 0, limit: 1, items: [] })),
    listAuthors({ limit: 1 }).catch(() => ({ total: 0, skip: 0, limit: 1, items: [] })),
    listSeries({ limit: 1 }).catch(() => ({ total: 0, skip: 0, limit: 1, items: [] })),
  ]);

  const popular = recent.items.slice(0, 10);
  const collage = recent.items.slice(0, 6);

  return (
    <div>
      <section className="home-hero">
        <div className="hero-content">
          <span className="eyebrow">Track books · Share reviews · Find your next read</span>
          <h1>
            Your life in <span className="text-gradient">books.</span>
          </h1>
          <p className="hero-lead">
            A social catalogue for English and Arabic readers. Rate what you read,
            build shelves, follow authors, and discover the books everyone is talking
            about.
          </p>

          <SearchForm />

          <div className="hero-tags">
            <span>Try:</span>
            {[
              { label: "Science fiction", q: "science fiction" },
              { label: "Arabic literature", q: "الأدب العربي" },
              { label: "Mystery", q: "mystery" },
              { label: "History", q: "history" },
            ].map((tag) => (
              <Link
                key={tag.q}
                className="chip"
                href={`/books?search=${encodeURIComponent(tag.q)}`}
              >
                {tag.label}
              </Link>
            ))}
          </div>
        </div>

        {collage.length > 0 ? (
          <div className="hero-collage" aria-hidden="true">
            {collage.map((book, index) => (
              <div className="hero-poster" key={book.id || book.slug || index}>
                <BookCover book={book} badge={null} />
              </div>
            ))}
          </div>
        ) : null}
      </section>

      <section className="home-stats" aria-label="Platform statistics">
        <div className="home-stat">
          <span className="stat-value">{recent.total.toLocaleString()}</span>
          <span className="stat-label">Books</span>
        </div>
        <div className="home-stat">
          <span className="stat-value">{authors.total.toLocaleString()}</span>
          <span className="stat-label">Authors</span>
        </div>
        <div className="home-stat">
          <span className="stat-value">{series.total.toLocaleString()}</span>
          <span className="stat-label">Series</span>
        </div>
        <div className="home-stat">
          <span className="stat-value">2</span>
          <span className="stat-label">Reading languages</span>
        </div>
      </section>

      {popular.length > 0 ? (
        <section className="section" aria-labelledby="popular-title">
          <div className="section-head">
            <div>
              <h2 id="popular-title" className="section-title">
                Popular this week
              </h2>
              <p className="section-sub">The titles readers are opening right now.</p>
            </div>
            <Link href="/books" className="section-link">
              Browse all →
            </Link>
          </div>

          <div className="book-grid">
            {popular.map((book, index) => (
              <BookCard key={book.id || book.slug || index} book={book} rank={index + 1} />
            ))}
          </div>
        </section>
      ) : (
        <section className="section">
          <div className="empty-state">
            <span className="empty-icon" aria-hidden="true">
              ◇
            </span>
            <h2>The catalogue is warming up</h2>
            <p>
              No books have been added yet. Once the catalogue service ingests titles,
              they will appear here automatically.
            </p>
            <div className="empty-actions">
              <Link href="/books" className="btn">
                Open the catalogue
              </Link>
            </div>
          </div>
        </section>
      )}

      <section className="section" aria-labelledby="recommended-title">
        <div className="section-head">
          <div>
            <h2 id="recommended-title" className="section-title">
              Recommended for you
            </h2>
            <p className="section-sub">
              Personalized suggestions based on your reading profile.
            </p>
          </div>
          <Link href="/books" className="section-link">
            Browse all →
          </Link>
        </div>

        <Recommendations isbn="" title="books" className="home-recommendations" />
      </section>

      {arabic.items.length > 0 ? (
        <section className="section" aria-labelledby="arabic-title">
          <div className="section-head">
            <div>
              <h2 id="arabic-title" className="section-title">
                From the Arabic shelf
              </h2>
              <p className="section-sub">Selected titles in Arabic.</p>
            </div>
            <Link href="/books?language=ar" className="section-link">
              Browse Arabic →
            </Link>
          </div>

          <div className="book-grid">
            {arabic.items.map((book, index) => (
              <BookCard key={book.id || book.slug || index} book={book} />
            ))}
          </div>
        </section>
      ) : null}

      <section className="section" aria-labelledby="explore-title">
        <div className="section-head">
          <div>
            <h2 id="explore-title" className="section-title">
              Explore
            </h2>
            <p className="section-sub">Go beyond the title page.</p>
          </div>
        </div>

        <div className="explore-grid">
          <Link href="/authors" className="explore-card">
            <div>
              <span className="eyebrow">Authors</span>
              <p className="explore-title">Writers worth following</p>
              <p className="explore-meta">
                {authors.total.toLocaleString()} {authors.total === 1 ? "author" : "authors"} with
                profiles and their collected works.
              </p>
            </div>
            <span className="explore-arrow">Browse authors →</span>
          </Link>

          <Link href="/series" className="explore-card">
            <div>
              <span className="eyebrow">Series</span>
              <p className="explore-title">Worlds to read in order</p>
              <p className="explore-meta">
                {series.total.toLocaleString()} {series.total === 1 ? "series" : "series"} with
                every instalment grouped together.
              </p>
            </div>
            <span className="explore-arrow">Browse series →</span>
          </Link>

          <Link href="/books?language=en" className="explore-card">
            <div>
              <span className="eyebrow">English</span>
              <p className="explore-title">Stories in English</p>
              <p className="explore-meta">
                {english.total.toLocaleString()} titles across fiction, history and more.
              </p>
            </div>
            <span className="explore-arrow">Explore English →</span>
          </Link>

          <Link href="/books?language=ar" className="explore-card ar" dir="rtl">
            <div>
              <span className="eyebrow">العربية</span>
              <p className="explore-title">كتب بالعربية</p>
              <p className="explore-meta">
                {arabic.total.toLocaleString()} كتاباً من الأدب والفكر والعلوم.
              </p>
            </div>
            <span className="explore-arrow">تصفّح الكتب العربية →</span>
          </Link>
        </div>
      </section>

      <section className="cta-band">
        <div>
          <h2>Looking for something like what you loved?</h2>
          <p>
            Open any book and choose <strong>Books like this</strong> for semantic
            recommendations from the discovery engine.
          </p>
        </div>
        <Link href="/books" className="btn">
          Start browsing
        </Link>
      </section>
    </div>
  );
}
