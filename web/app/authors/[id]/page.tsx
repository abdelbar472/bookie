import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { catalogueFetch, type Author } from "@/lib/catalogue";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  try {
    const author = await catalogueFetch<Author>(`/api/v1/catalogue/authors/${encodeURIComponent(id)}`);
    return {
      title: author.name,
      description: author.bio?.slice(0, 160) || `Books and profile for ${author.name} on Bookie.`,
      alternates: { canonical: `/authors/${author.slug || author.id}` },
    };
  } catch {
    return { title: "Author not found" };
  }
}

export default async function AuthorPage({ params }: Props) {
  const { id } = await params;
  const author = await catalogueFetch<Author>(`/api/v1/catalogue/authors/${encodeURIComponent(id)}`).catch(() => null);
  if (!author) notFound();

  return (
    <div>
      <p className="meta"><span className="pill">{author.language === "ar" ? "Arabic" : "English"}</span></p>
      <h1>{author.name}</h1>
      {author.bio ? <p>{author.bio}</p> : <p className="muted">No biography available.</p>}
      {author.wikipedia_url ? (
        <p><a href={author.wikipedia_url} target="_blank" rel="noreferrer">Wikipedia →</a></p>
      ) : null}
      <p style={{ marginTop: 24 }}>
        <Link href={`/books?search=${encodeURIComponent(author.name)}`} className="btn">Books by {author.name} →</Link>
      </p>
    </div>
  );
}
