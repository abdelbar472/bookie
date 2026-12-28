import type { Metadata } from "next";
import EntityCardView, { type EntityShareParams } from "../entity-card-view";

type ShelfShareParams = {
  title?: string;
  username?: string;
  avatarUrl?: string | null;
  count?: string;
  coverUrls?: string;
  coverTitles?: string;
  visibility?: string;
};

function ogPath(params: ShelfShareParams): string {
  const search = new URLSearchParams();
  search.set("type", "shelf");
  if (params.title) search.set("shelf", params.title);
  if (params.username) search.set("username", params.username);
  if (params.count) search.set("count", params.count);
  if (params.coverUrls) search.set("coverUrls", params.coverUrls);
  if (params.avatarUrl) search.set("avatarUrl", params.avatarUrl);
  return `/api/og/reading-card?${search.toString()}`;
}

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<ShelfShareParams>;
}): Promise<Metadata> {
  const params = await searchParams;
  const title = params.title ? `${params.title} — Bookie shelf` : "Bookie shelf";
  const description = params.username
    ? `${params.count || "0"} books on @${params.username}'s shelf on Bookie.`
    : "A curated shelf shared from Bookie.";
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

export default async function ShareShelfPage({
  searchParams,
}: {
  searchParams: Promise<ShelfShareParams>;
}) {
  const sp = await searchParams;
  const view: EntityShareParams = { variant: "shelf", ...sp };
  return <EntityCardView params={view} />;
}
