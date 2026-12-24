import ShareCardClient from "./share-card-client";

type ShareCardParams = {
  type?: string;
  title?: string;
  author?: string;
  bookAuthor?: string;
  username?: string;
  rating?: string;
  shelf?: string;
  count?: string;
  cover?: string;
  quote?: string;
  date?: string;
  reply?: string;
  liked?: string;
};

export default async function ShareCardPage({
  searchParams,
}: {
  searchParams: Promise<ShareCardParams>;
}) {
  const sp = await searchParams;
  return <ShareCardClient initial={sp} />;
}
