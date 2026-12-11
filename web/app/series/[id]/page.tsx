import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { catalogueFetch } from "@/lib/catalogue";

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

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  try {
    const series = await catalogueFetch<Series>(`/api/v1/catalogue/series/${encodeURIComponent(id)}`);
    return {
      title: series.name,
      description: series.description?.slice(0, 160) || `${series.name} book series on Bookie.`,
      alternates: { canonical: `/series/${series.slug || series.id}` },
    };
  } catch {
    return { title: "Series not found" };
  }
}

export default async function SeriesPage({ params }: Props) {
  const { id } = await params;
  const series = await catalogueFetch<Series>(`/api/v1/catalogue/series/${encodeURIComponent(id)}`).catch(() => null);
  if (!series) notFound();

  return (
    <div>
      <p className="meta"><span className="pill">{series.language === "ar" ? "Arabic" : "English"}</span></p>
      <h1>{series.name}</h1>
      {series.description ? <p>{series.description}</p> : <p className="muted">No description available.</p>}
      <p className="meta">{series.book_ids?.length || 0} books in this series.</p>
      <p style={{ marginTop: 24 }}>
        <Link href={`/books?search=${encodeURIComponent(series.name)}`} className="btn">Books in this series →</Link>
      </p>
    </div>
  );
}
