import Link from "next/link";

export default function HomePage() {
  return (
    <div>
      <h1>Find your next book</h1>
      <p className="muted">
        Bookie is a social book discovery platform for global English and Arabic/MENA readers.
      </p>
      <p>
        <Link href="/books">Browse books</Link>
      </p>
    </div>
  );
}
