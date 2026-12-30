import type { Metadata } from "next";
import ShelfView from "@/components/shelf-view";
import type { Shelf } from "@/lib/social";

const CORE_API_URL = (process.env.CORE_API_URL || "http://127.0.0.1:8000").replace(/\/$/, "");

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  try {
    const shelfId = id;
    const res = await fetch(`${CORE_API_URL}/api/v1/social/shelves/${shelfId}`, {
      cache: "no-store",
    });
    if (res.status === 403) return { title: "Private shelf" };
    if (!res.ok) return { title: "Shelf not found" };
    const shelf = (await res.json()) as Shelf;
    return {
      title: shelf.name,
      description: `${shelf.name} shelf on Bookie`,
    };
  } catch {
    return { title: "Shelf not found" };
  }
}

export default async function ShelfPage({ params }: Props) {
  const { id } = await params;
  const shelfId = id;
  return <ShelfView shelfId={shelfId} />;
}
