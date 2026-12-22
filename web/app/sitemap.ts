import type { MetadataRoute } from "next";
import { getSitemapAuthors, getSitemapBooks, getSitemapSeries } from "@/lib/catalogue";

const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000").replace(/\/$/, "");
const CORE_API_URL = (process.env.CORE_API_URL || "http://127.0.0.1:8000").replace(/\/$/, "");

async function fetchJson(path: string, init?: RequestInit) {
  const res = await fetch(`${CORE_API_URL}${path}`, {
    ...init,
    headers: { Accept: "application/json", ...(init?.headers || {}) },
    cache: "no-store",
  });
  if (!res.ok) return null;
  return res.json();
}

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

async function fetchAllPublicShelves() {
  const items = [] as Array<{ id: number; name: string; updated_at: string }>;
  let skip = 0;
  const limit = 100;
  for (;;) {
    const page = await fetchJson(`/api/v1/social/shelves/public?skip=${skip}&limit=${limit}`);
    if (!page || !Array.isArray(page) || page.length === 0) break;
    items.push(...page);
    skip += page.length;
    if (page.length < limit) break;
  }
  return items;
}

type ShelfWithBooks = {
  id: number;
  name: string;
  updated_at: string;
  book_count?: number;
};

async function fetchAllShelvesWithBooks() {
  const shelves = await fetchAllPublicShelves();
  // Enrich shelves with book counts for better sitemap entries
  const enriched: ShelfWithBooks[] = [];
  for (const shelf of shelves) {
    const books = await fetchJson(
      `/api/v1/social/shelves/${shelf.id}/books?limit=1`,
    );
    enriched.push({
      ...shelf,
      book_count: books?.total ?? 0,
    });
  }
  return enriched;
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [books, authors, series, shelves] = await Promise.all([
    fetchAllBooks(),
    fetchAllAuthors(),
    fetchAllSeries(),
    fetchAllShelvesWithBooks(),
  ]);

  const now = new Date();
  const staticEntries: MetadataRoute.Sitemap = [
    { url: `${SITE_URL}/`, lastModified: now, changeFrequency: "daily", priority: 1 },
    { url: `${SITE_URL}/books`, lastModified: now, changeFrequency: "daily", priority: 0.9 },
    { url: `${SITE_URL}/authors`, lastModified: now, changeFrequency: "daily", priority: 0.8 },
    { url: `${SITE_URL}/series`, lastModified: now, changeFrequency: "daily", priority: 0.8 },
    { url: `${SITE_URL}/import/goodreads`, lastModified: now, changeFrequency: "monthly", priority: 0.5 },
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

  const shelfEntries: MetadataRoute.Sitemap = shelves.map((s) => ({
    url: `${SITE_URL}/shelves/${s.id}`,
    lastModified: new Date(s.updated_at),
    changeFrequency: "weekly",
    priority: s.book_count ? 0.5 : 0.3,
  }));

  return [...staticEntries, ...bookEntries, ...authorEntries, ...seriesEntries, ...shelfEntries];
}
