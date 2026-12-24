import type { Metadata } from "next";
import ShareCardClient from "./share-card-client";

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

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<ShareCardParams>;
}): Promise<Metadata> {
  const params = await searchParams;
  const title = params.title
    ? `${params.title} — Bookie reading card`
    : "Bookie reading card";
  const description = params.quote
    ? params.quote.slice(0, 180)
    : "A reading card shared from Bookie.";
  const imageParams = new URLSearchParams();

  for (const [key, value] of Object.entries(params)) {
    if (value) imageParams.set(key, value);
  }
  if (!imageParams.has("type")) imageParams.set("type", "book-finish");

  const image = `/api/og/reading-card?${imageParams.toString()}`;
  return {
    title,
    description,
    openGraph: {
      title,
      description,
      type: "website",
      images: [{ url: image, width: 1200, height: 630, alt: title }],
    },
    twitter: {
      card: "summary_large_image",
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
  return <ShareCardClient initial={sp} />;
}
