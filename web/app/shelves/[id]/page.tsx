import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getBook } from "@/lib/catalogue";
import type { Shelf, ShelfBookItem, UserProfile } from "@/lib/social";
import ShareMenu from "@/components/share-menu";

const CORE_API_URL = (process.env.CORE_API_URL || "http://127.0.0.1:8000").replace(/\/$/, "");

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  try {
    const shelfId = Number(id);
    const res = await fetch(`${CORE_API_URL}/api/v1/social/shelves/${shelfId}`, {
      cache: "no-store",
    });
    if (res.status === 403) return { title: "Private shelf" };
    if (!res.ok) return { title: "Shelf not found" };
    const shelf = (await res.json()) as Shelf;
    return {
      title: shelf.name,
      description: `${shelf.name} shelf on Bookie`,
    };
  } catch {
    return { title: "Shelf not found" };
  }
}

export default async function ShelfPage({ params }: Props) {
  const { id } = await params;
  const shelfId = Number(id);

  const shelfRes = await fetch(`${CORE_API_URL}/api/v1/social/shelves/${shelfId}`, {
    cache: "no-store",
  });
  if (shelfRes.status === 403) {
    return (
      <div className="detail-page">
        <nav className="breadcrumb" aria-label="Breadcrumb">
          <Link href="/">Home</Link>
          <span className="sep">/</span>
          <Link href="/shelves">Shelves</Link>
          <span className="sep">/</span>
          <span>Private shelf</span>
        </nav>
        <section className="panel">
          <span className="empty-icon" aria-hidden="true">🔒</span>
          <h1>This shelf is private</h1>
          <p className="muted">
            Only the owner can see the books on this shelf. Sign in as the shelf owner
            to view it, or explore public shelves and reader profiles instead.
          </p>
          <div className="profile-actions">
            <Link href="/login" className="btn">Sign in</Link>
            <Link href="/shelves" className="btn secondary">Browse public shelves</Link>
          </div>
        </section>
      </div>
    );
  }
  if (!shelfRes.ok) notFound();
  const shelf = (await shelfRes.json()) as Shelf;

  const booksRes = await fetch(
    `${CORE_API_URL}/api/v1/social/shelves/${shelfId}/books?limit=50`,
    { cache: "no-store" },
  );
  if (!booksRes.ok) notFound();
  const { items: shelfBooks, total } = (await booksRes.json()) as {
    items: ShelfBookItem[];
    total: number;
  };

  // Enrich each shelf book with cover_url from catalogue
  const books = await Promise.all(
    shelfBooks.map(async (item) => {
      let cover_url: string | null = null;
      let title = item.title;
      let author_name = item.author_name;
      let published_year = item.year;
      try {
        const book = await getBook(item.isbn);
        cover_url = book.cover_url ?? null;
        title = book.title ?? item.title;
        author_name = (book.authors?.[0] ?? item.author_name) ?? null;
        published_year = book.published_year ?? item.year;
      } catch {}
      return {
        ...item,
        cover_url,
        title,
        author_name,
        published_year,
      };
    }),
  );

  let owner: UserProfile | null = null;
  try {
    const ownerRes = await fetch(`${CORE_API_URL}/api/v1/users/by-id/${shelf.user_id}`, {
      cache: "no-store",
    });
    if (ownerRes.ok) owner = (await ownerRes.json()) as UserProfile;
  } catch {
    // owner attribution is optional
  }

  const shelfCardParams = new URLSearchParams();
  shelfCardParams.set("title", shelf.name);
  if (owner) {
    shelfCardParams.set("username", owner.username);
    if (owner.avatar_url) shelfCardParams.set("avatarUrl", owner.avatar_url);
  }
  shelfCardParams.set("count", String(total));
  shelfCardParams.set("visibility", shelf.visibility);
  const shownCovers = books.filter((book) => book.cover_url).slice(0, 6);
  if (shownCovers.length) {
    shelfCardParams.set("coverUrls", shownCovers.map((book) => book.cover_url || "").join(","));
    shelfCardParams.set("coverTitles", shownCovers.map((book) => book.title || "Untitled").join(","));
  }
  const shelfCardHref = `/share/shelf?${shelfCardParams.toString()}`;

  return (
    <div className="detail-page">
      <nav className="breadcrumb" aria-label="Breadcrumb">
        <Link href="/">Home</Link>
        <span className="sep">/</span>
        <Link href="/shelves">Shelves</Link>
        <span className="sep">/</span>
        <span>{shelf.name}</span>
      </nav>

      <header className="profile-hero">
        <div className="profile-avatar" aria-hidden="true">
          {shelf.name.trim().slice(0, 1).toUpperCase()}
        </div>
        <div className="profile-info">
          <span className="eyebrow">
            Shelf · {shelf.visibility === "public" ? "Public" : "Private"}
          </span>
          <h1>{shelf.name}</h1>
          <p className="muted">
            {total} {total === 1 ? "book" : "books"} · {new Intl.DateTimeFormat("en", {
              year: "numeric",
              month: "short",
              day: "numeric",
            }).format(new Date(shelf.created_at))}
            {owner ? ` · by @${owner.username}` : ""}
          </p>
          <div className="shelf-share-row">
            <ShareMenu cardHref={shelfCardHref} label="Share shelf" />
            {owner ? (
              <Link href={`/users/${owner.username}`} className="lp-link-btn">
                View reader profile →
              </Link>
            ) : null}
          </div>
        </div>
      </header>

      {books.length > 0 ? (
        <section className="section" aria-labelledby="shelf-books">
          <div className="section-head">
            <div>
              <h2 id="shelf-books" className="section-title">
                {shelf.name} ({total})
              </h2>
              <p className="section-sub">Books on this shelf.</p>
            </div>
          </div>
          <div className="book-grid">
            {books.map((book) => (
              <Link
                key={book.isbn}
                href={`/books/${encodeURIComponent(book.isbn)}`}
                className="book-card"
                aria-label={book.title ?? undefined}
              >
                {book.cover_url ? (
                  <div className="book-cover" style={{ backgroundImage: `url(${book.cover_url})` }} />
                ) : (
                  <div className="cover-fallback">
                    <span className="cover-initial" aria-hidden="true">
                      {book.title?.trim().slice(0, 1).toUpperCase() || "?"}
                    </span>
                  </div>
                )}
                <div className="book-info">
                  <h3 className="book-title">{book.title}</h3>
                  {book.author_name ? (
                    <p className="book-author">{book.author_name}</p>
                  ) : null}
                  {book.published_year ? (
                    <span className="book-year">{book.published_year}</span>
                  ) : null}
                </div>
              </Link>
            ))}
          </div>
        </section>
      ) : (
        <section className="panel">
          <h2 className="panel-title">Shelf contents</h2>
          <p className="muted">This shelf is empty. Add books to it from any book detail page.</p>
        </section>
      )}
    </div>
  );
}
