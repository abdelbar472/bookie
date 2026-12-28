import type { Metadata } from "next";
import EntityCardView, { type EntityShareParams } from "../entity-card-view";

type ProfileShareParams = {
  title?: string;
  username?: string;
  bio?: string;
  avatarUrl?: string | null;
  booksRead?: string;
  readingNow?: string;
  pages?: string;
  reviews?: string;
  coverUrls?: string;
  coverTitles?: string;
};

function ogPath(params: ProfileShareParams): string {
  const search = new URLSearchParams();
  search.set("type", "profile");
  if (params.title) search.set("title", params.title);
  if (params.username) search.set("username", params.username);
  if (params.bio) search.set("quote", params.bio);
  if (params.avatarUrl) search.set("avatarUrl", params.avatarUrl);
  if (params.booksRead) search.set("booksRead", params.booksRead);
  if (params.readingNow) search.set("readingNow", params.readingNow);
  if (params.pages) search.set("pages", params.pages);
  if (params.reviews) search.set("count", params.reviews);
  if (params.coverUrls) search.set("coverUrls", params.coverUrls);
  return `/api/og/reading-card?${search.toString()}`;
}

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<ProfileShareParams>;
}): Promise<Metadata> {
  const params = await searchParams;
  const title = params.username
    ? `@${params.username.replace(/^@/, "")} — Bookie reader`
    : "Bookie reader profile";
  const description = params.bio
    ? params.bio.slice(0, 180)
    : "A reader profile shared from Bookie.";
  const image = ogPath(params);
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

export default async function ShareProfilePage({
  searchParams,
}: {
  searchParams: Promise<ProfileShareParams>;
}) {
  const sp = await searchParams;
  const view: EntityShareParams = { variant: "profile", ...sp };
  return <EntityCardView params={view} />;
}
