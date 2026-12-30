import type { Metadata } from "next";
import { headers } from "next/headers";
import ReadingCardView from "./reading-card-view";

type ShareCardParams = {
  type?: string;
  title?: string;
  bookId?: string;
  author?: string;
  bookAuthor?: string;
  username?: string;
  usernameUrl?: string;
  bookUrl?: string;
  authorUrl?: string;
  avatarUrl?: string | null;
  rating?: string;
  shelf?: string;
  count?: string;
  cover?: string;
  isbn?: string;
  quote?: string;
  date?: string;
  replies?: string;
  likes?: string;
  reply?: string;
  liked?: string;
};

function getBaseUrl(host: string | null, proto: string | null): string {
  const env = process.env.NEXT_PUBLIC_SITE_URL;
  if (env) return env.replace(/\/$/, "");
  if (host) return `${proto || "https"}://${host}`;
  return "https://bookie.app";
}

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<ShareCardParams>;
}): Promise<Metadata> {
  const params = await searchParams;
  const h = await headers();
  const host = h.get("x-forwarded-host") || h.get("host");
  const proto = h.get("x-forwarded-proto");
  const baseUrl = getBaseUrl(host, proto);

  const bookTitle = (params.title || "").trim();
  const quote = (params.quote || "").trim();
  const author = (params.bookAuthor || params.author || "").trim();
  const rating = (params.rating || "").trim();

  const title = bookTitle
    ? quote
      ? `${quote.slice(0, 60)}${quote.length > 60 ? "..." : ""} — ${bookTitle}`
      : bookTitle
    : "Bookie reading card";

  const descParts = [
    author ? `by ${author}` : null,
    rating ? `${rating}/5` : null,
    "bookie.app",
  ].filter(Boolean) as string[];
  const description = descParts.join(" · ");

  const imageParams = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value) imageParams.set(key, String(value));
  }
  if (!imageParams.has("type")) imageParams.set("type", "book-finish");
  imageParams.set("format", "png");
  imageParams.set("thumbnail", "1");

  const image = `${baseUrl}/api/og/reading-card?${imageParams.toString()}`;

  return {
    title,
    description,
    openGraph: {
      title,
      description,
      type: "website",
      siteName: "bookie.app",
      images: [{ url: image, width: 500, height: 500, alt: bookTitle || "Book cover" }],
    },
    twitter: {
      card: "summary",
      title,
      description,
      images: [image],
    },
  };
}

export default async function ShareCardPage({
  searchParams,
}: {
  searchParams: Promise<ShareCardParams>;
}) {
  const sp = await searchParams;
  return <ReadingCardView initial={sp} />;
}
