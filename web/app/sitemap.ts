import type { MetadataRoute } from "next";
import { getSitemapAuthors, getSitemapBooks, getSitemapSeries } from "@/lib/catalogue";

const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000").replace(/\/$/, "");

async function fetchAllBooks() {
  const items = [] as Awaited<ReturnType<typeof getSitemapBooks>>["items"];
  let skip = 0;
  const limit = 1000;
  for (;;) {
    const page = await getSitemapBooks({ limit, skip }).catch(() => null);
    if (!page || page.items.length === 0) break;
    items.push(...page.items);
    skip += page.items.length;
    if (items.length >= page.total || page.items.length < limit) break;
  }
  return items;
}

async function fetchAllAuthors() {
  const items = [] as Awaited<ReturnType<typeof getSitemapAuthors>>["items"];
  let skip = 0;
  const limit = 1000;
  for (;;) {
    const page = await getSitemapAuthors({ limit, skip }).catch(() => null);
    if (!page || page.items.length === 0) break;
    items.push(...page.items);
    skip += page.items.length;
    if (items.length >= page.total || page.items.length < limit) break;
  }
  return items;
}

async function fetchAllSeries() {
  const items = [] as Awaited<ReturnType<typeof getSitemapSeries>>["items"];
  let skip = 0;
  const limit = 1000;
  for (;;) {
    const page = await getSitemapSeries({ limit, skip }).catch(() => null);
    if (!page || page.items.length === 0) break;
    items.push(...page.items);
    skip += page.items.length;
    if (items.length >= page.total || page.items.length < limit) break;
  }
  return items;
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [books, authors, series] = await Promise.all([
    fetchAllBooks(),
    fetchAllAuthors(),
    fetchAllSeries(),
  ]);

  const now = new Date();
  const staticEntries: MetadataRoute.Sitemap = [
    { url: `${SITE_URL}/`, lastModified: now, changeFrequency: "daily", priority: 1 },
    { url: `${SITE_URL}/books`, lastModified: now, changeFrequency: "daily", priority: 0.9 },
  ];

  const bookEntries: MetadataRoute.Sitemap = books.flatMap((b) => {
    const loc = `${SITE_URL}/books/${encodeURIComponent(b.slug || b.id)}`;
    const lastModified = new Date(b.updated_at);
    return [
      { url: loc, lastModified, changeFrequency: "weekly" as const, priority: 0.8 },
      { url: `${loc}/similar`, lastModified, changeFrequency: "weekly" as const, priority: 0.6 },
    ];
  });

  const authorEntries: MetadataRoute.Sitemap = authors.map((a) => ({
    url: `${SITE_URL}/authors/${encodeURIComponent(a.slug || a.id)}`,
    lastModified: new Date(a.updated_at),
    changeFrequency: "weekly",
    priority: 0.6,
  }));

  const seriesEntries: MetadataRoute.Sitemap = series.map((s) => ({
    url: `${SITE_URL}/series/${encodeURIComponent(s.slug || s.id)}`,
    lastModified: new Date(s.updated_at),
    changeFrequency: "weekly",
    priority: 0.6,
  }));

  return [...staticEntries, ...bookEntries, ...authorEntries, ...seriesEntries];
}
