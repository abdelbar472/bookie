import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getBook } from "@/lib/catalogue";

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

export default async function BookPage({ params }: Props) {
  const { id } = await params;
  const book = await getBook(id).catch(() => null);
  if (!book) notFound();

  const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000").replace(/\/$/, "");
  const bookUrl = `${siteUrl}/books/${encodeURIComponent(book.slug || book.id)}`;
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Book",
    name: book.title,
    description: book.description || undefined,
    image: book.cover_url || undefined,
    inLanguage: book.language,
    isbn: book.isbn13 || book.isbn10 || undefined,
    datePublished: book.published_year ? String(book.published_year) : undefined,
    author: (book.authors || []).map((name) => ({ "@type": "Person", name })),
    url: bookUrl,
  };

  return (
    <div className="detail">
      <div>
        {book.cover_url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img className="cover" src={book.cover_url} alt={book.title} />
        ) : (
          <div className="cover" />
        )}
      </div>
      <div>
        <p className="meta">
          <span className="pill">{book.language === "ar" ? "Arabic" : "English"}</span>
          {book.published_year ? <span className="pill">{book.published_year}</span> : null}
        </p>
        <h1>{book.title}</h1>
        <p className="muted">{book.authors?.length ? book.authors.join(", ") : "Unknown author"}</p>
        <p
          className="description"
          style={{ maxHeight: book.description && book.description.length > 300 ? 200 : "auto", overflow: "hidden", position: "relative" }}
        >
          {book.description ? book.description : "No description available."}
        </p>
        <p className="meta">
          {book.isbn13 ? <>ISBN-13: {book.isbn13} · </> : null}
          {book.isbn10 ? <>ISBN-10: {book.isbn10}</> : null}
        </p>
        {book.subjects?.length ? (
          <p className="meta">Subjects: {book.subjects.slice(0, 8).join(", ")}</p>
        ) : null}
        <p style={{ marginTop: 24 }}>
          <Link href={`/books/${encodeURIComponent(book.slug || book.id)}/similar`} className="btn">See books like this →</Link>
        </p>
      </div>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
    </div>
  );
}
